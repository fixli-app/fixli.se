import { beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db, type Row } from "./harness";

let db: Db;
let owner: string;
let helper: string;
let outsider: string;
let listing: string;
let chat: string;

const value = async (rows: Promise<Row[]>) => Object.values((await rows)[0]!)[0];
const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

async function publish(user: string, title: string) {
  const [cat] = await db.admin("select id from public.categories where slug = 'flytt-transport'");
  const saved = await value(db.as(user, "select public.save_listing($1)", [JSON.stringify({
    kind: "seek", title, description: "Soffan ska från tredje våningen ner till gatan.", category_id: cat!.id,
    price_type: "fixed", price_amount: 400, timing: "flexible", city: "Örebro", lat: 59.27, lng: 15.2,
  })]));
  await db.as(user, "select public.set_listing_status($1, 'publish')", [saved.id]);
  return saved.id as string;
}

beforeAll(async () => {
  db = await createDb();
  owner = await db.user("Anna");
  helper = await db.user("Bertil");
  outsider = await db.user("Cecilia");
  listing = await publish(owner, "Hjälp att bära en soffa");
  const sent = await value(db.as(helper, "select public.send_interest($1, 'Jag kan i morgon', 350)", [listing]));
  const answer = await value(db.as(owner, "select public.answer_interest($1, true)", [sent.id]));
  chat = answer.conversation_id;
  for (const user of [owner, helper]) await db.as(user, "select public.confirm_done($1)", [sent.id]);
}, 120_000);

describe("profilbilder", () => {
  const add = (user: string, kind: string, path: string, caption = "") =>
    value(db.as(user, "select public.add_profile_image($1, $2, $3)", [kind, path, caption]));

  it("visas först när de är godkända, och försvinner från profilen när de tas bort", async () => {
    const { id } = await add(helper, "avatar", `${helper}/a`);
    const avatar = () => value(db.as(outsider, "select public.get_profile($1) ->> 'avatar'", [helper]));
    expect(await db.as(outsider, "select 1 from public.profile_images")).toEqual([]);
    await db.server("update public.profile_images set media_path = upload_path, review_state = 'clear' where id = $1", [id]);
    expect(await avatar()).toBe(`${helper}/a`);
    await db.as(outsider, "delete from public.profile_images where id = $1", [id]);
    expect(await avatar()).toBe(`${helper}/a`);
    await db.as(helper, "delete from public.profile_images where id = $1", [id]);
    expect(await avatar()).toBeNull();
  });

  it("stoppar andras mappar, förbjuden text och direkta skrivningar", async () => {
    await expect(add(helper, "portfolio", `${owner}/b`)).rejects.toThrow("wrong_path");
    expect(await add(helper, "portfolio", `${helper}/b`, "Säljer kokain")).toMatchObject({ ok: false, field: "caption" });
    await expect(db.as(helper, "update public.profile_images set review_state = 'clear'")).rejects.toThrow(/permission denied/);
  });

  it("nekas av personal och tas bort från profilen", async () => {
    const boss = await db.user("Eva");
    await db.admin("insert into public.user_roles values ($1, 'moderator')", [boss]);
    const { id } = await add(helper, "avatar", `${helper}/c`);
    const queue = await value(db.as(boss, "select public.admin_queue()", [], "aal2"));
    expect(queue.content).toMatchObject([{ type: "image", heading: "Bertil, profilbild", path: `${helper}/c` }]);
    await db.server("update public.profile_images set media_path = upload_path, review_state = 'clear' where id = $1", [id]);
    await db.as(boss, "select public.moderate('image', $1, 'reject', 'Visar någon annan')", [id], "aal2");
    expect(await value(db.as(outsider, "select public.get_profile($1) ->> 'avatar'", [helper]))).toBeNull();
  });
});

describe("ledig tid", () => {
  const save = (availability: unknown) =>
    db.as(helper, "select public.update_profile($1)", [JSON.stringify({ availability })]);
  it("tar bara emot kända dagar och tider", async () => {
    await save({ mon: ["evening"], sat: ["morning", "afternoon"] });
    expect(await value(db.as(outsider, "select public.get_profile($1) -> 'availability'", [helper]))).toEqual({ mon: ["evening"], sat: ["morning", "afternoon"] });
    for (const bad of [{ mon: ["ring 0701234567"] }, { fri: "evening" }, { hej: ["morning"] }, ["mon"]]) {
      await expect(save(bad), JSON.stringify(bad)).rejects.toThrow(/availability_check/);
    }
  });
});

describe("tidsförslag", () => {
  const propose = (user: string, at: string, note = "") =>
    value(db.as(user, "select public.propose_time($1, $2, $3)", [chat, at, note]));
  const answer = (user: string, id: string, action: string) => db.as(user, "select public.answer_time($1, $2)", [id, action]);

  it("går från förslag till bestämd tid och påminner båda en gång", async () => {
    const first = await propose(owner, soon(20));
    const second = await propose(owner, soon(22), "Porten är olåst");
    await expect(answer(helper, first.id, "accept")).rejects.toThrow("invalid_transition");
    await expect(answer(owner, second.id, "accept")).rejects.toThrow("invalid_transition");
    await expect(answer(outsider, second.id, "accept")).rejects.toThrow("not_found");
    expect(await db.as(outsider, "select 1 from public.appointments")).toEqual([]);
    await answer(helper, second.id, "accept");

    await db.admin("update public.appointments set answered_at = now() - interval '3 hours' where id = $1", [second.id]);
    await db.admin("select private.remind_appointments()");
    await db.admin("select private.remind_appointments()");
    const reminders = await db.admin("select user_id from public.notifications where dedupe_key = $1", [`remind:${second.id}`]);
    expect(reminders.map((r) => r.user_id).sort()).toEqual([owner, helper].sort());
    await answer(owner, second.id, "cancel");
    expect(await db.admin("select title from public.notifications where dedupe_key = $1", [`time:${second.id}:cancel`])).toEqual([{ title: "Tiden är avbokad" }]);
  });

  it("stoppar tider som varit, förbjuden text och tveksam text", async () => {
    await expect(propose(owner, soon(-1))).rejects.toThrow("invalid_time");
    expect(await propose(owner, soon(5), "ta med knark")).toMatchObject({ ok: false });
    expect(await propose(owner, soon(5), "ta med ditt vapen")).toMatchObject({ ok: false });
  });
});

describe("spara och fråga igen", () => {
  it("skiljer på aktiva och avslutade sparade annonser", async () => {
    const open = await publish(owner, "Hjälp att bära en byrå");
    const other = await publish(owner, "Hjälp att bära ett piano");
    for (const id of [open, other]) await db.as(outsider, "insert into public.favorites (user_id, listing_id) values ($1, $2)", [outsider, id]);
    await db.as(owner, "select public.set_listing_status($1, 'complete')", [other]);
    const saved = await value(db.as(outsider, "select public.my_favorites()"));
    expect(saved.listings.map((l: Row) => l.id)).toEqual([open]);
    expect(saved.ended).toEqual([other]);
    expect(await value(db.as(outsider, "select jsonb_array_length(public.profile_listings($1))", [owner]))).toBe(1);
  });

  it("låter bara den som jobbat ihop med någon fråga igen", async () => {
    const again = await publish(owner, "Samma soffa åt andra hållet");
    const invite = (user: string, who: string) => db.as(user, "select public.invite_helper($1, $2)", [again, who]);
    await expect(invite(owner, outsider)).rejects.toThrow("not_worked_together");
    await expect(invite(helper, owner)).rejects.toThrow("not_found");
    await invite(owner, helper);
    expect(await db.admin("select title from public.notifications where user_id = $1 and type = 'invite'", [helper])).toEqual([{ title: "Anna frågar dig igen" }]);
  });

  it("räknar svarstid först efter tre konversationer, och obesvarade drar upp den", async () => {
    const minutes = () => value(db.as(outsider, "select public.get_profile($1) -> 'reply_minutes'", [owner]));
    expect(await minutes()).toBeNull();
    const open = await publish(owner, "Hjälp att bära ett skåp");
    for (const [i, name] of ["Frida", "Gustav", "Hedda"].entries()) {
      const user = await db.user(name);
      const { conversation_id: id } = await value(db.as(user, "select public.start_conversation($1, 'Hej, är den kvar?')", [open]));
      await db.admin("update public.messages set created_at = now() - interval '10 hours' where conversation_id = $1", [id]);
      if (i === 2) continue;
      await db.as(owner, "select public.send_message($1, 'Ja, det är den')", [id]);
      await db.admin("update public.messages set created_at = now() - interval '9 hours 30 minutes' where conversation_id = $1 and sender_id = $2", [id, owner]);
    }
    expect(await minutes()).toBe(30);
  });
});
