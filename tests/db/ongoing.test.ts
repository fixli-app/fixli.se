import { beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./harness";

let db: Db;
let owner: string;
let helper: string;
let second: string;
let category: number;

const rpc = async (who: string | null, call: string, params: unknown[] = []) =>
  (await (who ? db.as(who, `select public.${call} as r`, params) : db.anon(`select public.${call} as r`, params)))[0]!.r;
const ongoing = (who: string | null) => rpc(who, "ongoing_listings()") as Promise<{ key: string; city: string; listing: { title: string } | null }[]>;
const found = async (who: string | null, title: string) =>
  (who ? await db.as(who, "select title from public.search_listings(p_q => $1)", [title]) : await db.anon("select title from public.search_listings(p_q => $1)", [title])).length;
const status = async (id: string) => (await db.admin("select status, taken_at is not null as taken from public.listings where id = $1", [id]))[0];

async function publish(title: string, kind = "seek") {
  const { id, short_id } = await rpc(owner, "save_listing($1)", [JSON.stringify({
    kind, title, description: "En hemlig beskrivning som bara de två ska se.", price_type: "fixed", price_amount: 777, timing: "flexible", category_id: category,
    city: "Örebro", lat: 59.27, lng: 15.2, contact: { phone: "0701234567", show_phone: true },
  })]);
  await rpc(owner, "set_listing_status($1, 'publish')", [id]);
  return { id, short_id } as { id: string; short_id: string };
}
const offer = async (who: string, id: string) => (await rpc(who, "send_interest($1, 'Jag kan hjälpa till med det')", [id])).id as string;

beforeAll(async () => {
  db = await createDb();
  category = (await db.admin("select id from public.categories where slug = 'barhjalp'"))[0]!.id;
  [owner, helper, second] = [await db.user("Anna"), await db.user("Bertil"), await db.user("Cecilia")];
}, 120_000);

describe("pågående uppdrag", () => {
  it("döljer allt för andra men inte för de två det gäller, och försvinner när båda sagt klart", async () => {
    const { id, short_id } = await publish("Bära ett piano");
    const [chosen, waiting] = [await offer(helper, id), await offer(second, id)];
    await rpc(owner, "answer_interest($1, true)", [chosen]);

    for (const who of [null, second]) {
      expect(await found(who, "piano")).toBe(0);
      const cards = await ongoing(who);
      expect(cards).toMatchObject([{ city: "Örebro", listing: null }]);
      expect(JSON.stringify(cards)).not.toMatch(/piano|hemlig|777|Anna/i);
      expect(JSON.stringify(cards)).not.toContain(id);
      expect(await rpc(who, "get_listing($1)", [short_id])).toBeNull();
      expect(await (who ? db.as(who, "select 1 from public.listings where id = $1", [id]) : db.anon("select 1 from public.search_listings() where id = $1", [id]))).toEqual([]);
    }
    expect((await rpc(null, "listing_state($1)", [short_id])).state).toBe("taken");
    await expect(rpc(second, "get_listing_contacts($1)", [id])).rejects.toThrow("not_found");
    await expect(rpc(second, "start_conversation($1, 'Hej')", [id])).rejects.toThrow("not_found");
    for (const who of [owner, helper]) {
      expect((await ongoing(who))[0]!.listing!.title).toBe("Bära ett piano");
      expect(await rpc(who, "get_listing($1)", [short_id])).toMatchObject({ taken: true, title: "Bära ett piano" });
    }
    expect(await rpc(helper, "get_listing_contacts($1)", [id])).toEqual({ phone: "0701234567" });
    expect(await rpc(owner, "my_ongoing()")).toMatchObject([{ id: chosen, other: { display_name: "Bertil" } }]);

    await rpc(owner, "confirm_done($1)", [chosen]);
    expect(await status(id)).toEqual({ status: "published", taken: true });
    await rpc(helper, "confirm_done($1)", [chosen]);
    expect(await status(id)).toMatchObject({ status: "completed" });
    expect(await ongoing(null)).toEqual([]);
    expect(await db.admin("select status from public.interests where id = $1", [waiting])).toEqual([{ status: "declined" }]);
    // Omdömen går fortfarande att lämna.
    expect((await rpc(owner, "write_review($1, 5, 'Bra jobbat')", [chosen])).ok).toBe(true);
  });

  it("öppnas igen när någon av dem ångrar sig", async () => {
    const { id } = await publish("Hämta en byrå");
    const [chosen, waiting] = [await offer(helper, id), await offer(second, id)];
    const { conversation_id: chat } = await rpc(owner, "answer_interest($1, true)", [chosen]);
    await rpc(owner, "propose_time($1, now() + interval '2 days', '')", [chat]);
    await expect(rpc(second, "release_interest($1)", [chosen])).rejects.toThrow("not_found");
    await rpc(helper, "release_interest($1)", [chosen]);
    expect(await status(id)).toEqual({ status: "published", taken: false });
    expect(await found(null, "byrå")).toBe(1);
    expect(await db.admin("select status from public.appointments where conversation_id = $1", [chat])).toEqual([{ status: "cancelled" }]);
    expect(await db.admin("select title from public.notifications where dedupe_key = $1", [`release:${chosen}`])).toEqual([{ title: "Bertil kan inte hjälpa till" }]);

    await rpc(owner, "answer_interest($1, true)", [waiting]);
    await rpc(owner, "release_interest($1)", [waiting]);
    expect(await status(id)).toMatchObject({ taken: false });
    await rpc(owner, "set_listing_status($1, 'remove')", [id]);
  });

  it("väntar tills alla valda är klara", async () => {
    const { id } = await publish("Flytta ett kylskåp");
    const both = [await offer(helper, id), await offer(second, id)];
    for (const interest of both) await rpc(owner, "answer_interest($1, true)", [interest]);
    for (const who of [owner, helper]) await rpc(who, "confirm_done($1)", [both[0]]);
    expect(await status(id)).toMatchObject({ status: "published" });
    for (const who of [owner, second]) await rpc(who, "confirm_done($1)", [both[1]]);
    expect(await status(id)).toMatchObject({ status: "completed" });
  });

  it("rör inte den som erbjuder hjälp", async () => {
    const { id } = await publish("Putsar fönster", "offer");
    const interest = await offer(helper, id);
    await rpc(owner, "answer_interest($1, true)", [interest]);
    for (const who of [owner, helper]) await rpc(who, "confirm_done($1)", [interest]);
    expect(await status(id)).toEqual({ status: "published", taken: false });
    expect(await found(null, "fönster")).toBe(1);
  });

  it("frågar en gång om det är klart och städar bort det som glömts", async () => {
    const { id } = await publish("Montera en hylla");
    const chosen = await offer(helper, id);
    await rpc(owner, "answer_interest($1, true)", [chosen]);
    const asked = () => db.admin("select user_id from public.notifications where dedupe_key = $1", [`ask-done:${chosen}`]);
    await db.admin("select private.follow_up_taken()");
    expect(await asked()).toEqual([]);
    await db.admin("update public.listings set taken_at = now() - interval '8 days' where id = $1", [id]);
    for (let i = 0; i < 2; i++) await db.admin("select private.follow_up_taken()");
    expect(await asked()).toHaveLength(2);
    await db.admin("update public.interests set sender_done_at = now() - interval '8 days' where id = $1", [chosen]);
    await db.admin("select private.follow_up_taken()");
    expect(await status(id)).toMatchObject({ status: "completed" });
  });
});