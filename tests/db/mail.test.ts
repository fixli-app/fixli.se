import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "./harness";

let db: Db;
let owner: string;
let helper: string;
let category: number;

type Mail = { email: string; ids: number[]; items: { type: string; title: string; link: string }[] };
const claim = async (max = 30) => (await db.server("select public.claim_mail($1) as m", [max]))[0]!.m as Mail[];
const finish = (mail: Mail, error: string | null = null) => db.server("select public.finish_mail($1::bigint[], $2)", [mail.ids, error]);
const later = (time: string) => db.admin(`update public.notification_deliveries set send_after = send_after - interval '${time}' where sent_at is null`);
const notify = (user: string, type: string, key: string, link = "/konto") =>
  db.admin("select private.notify($1, $2, $3, 'Text', $4, $5)", [user, type, `Rubrik ${key}`, link, key]);

async function publish(user: string, title: string) {
  const [row] = await db.as(user, "select public.save_listing($1) as r", [JSON.stringify({
    kind: "seek", title, description: "Soffan ska från tredje våningen ner till gatan.", price_type: "offers", timing: "flexible", category_id: category,
    city: "Örebro", lat: 59.27, lng: 15.2, contact: { phone: "0701234567", show_phone: true },
  })]);
  await db.as(user, "select public.set_listing_status($1, 'publish')", [row!.r.id]);
  return row!.r.id as string;
}

beforeAll(async () => {
  db = await createDb();
  category = (await db.admin("select id from public.categories where slug = 'flytt-transport'"))[0]!.id;
  [owner, helper] = [await db.user("Anna"), await db.user("Bertil")];
}, 120_000);
beforeEach(async () => {
  await db.admin("delete from public.notifications");
  await db.admin("delete from private.mail_log");
  await db.admin("delete from net.calls");
});

describe("utskick", () => {
  it("samlar allt till samma person i ett mejl och lämnar ut det en gång", async () => {
    await notify(owner, "watch", "a", "/uppdrag/x/y/finns-inte-abcdefgh");
    await notify(owner, "interest", "b");
    await notify(owner, "moderation", "c");
    await notify(helper, "interest", "d");
    const mails = await claim();
    // Annonsen i bevakningen finns inte, så den följer inte med.
    expect(mails.find((m) => m.email === "anna@example.com")!.items.map((i) => i.title)).toEqual(["Rubrik c", "Rubrik b"]);
    expect(mails).toHaveLength(2);
    expect(await claim()).toEqual([]);
    await finish(mails[0]!);
    expect(await db.admin("select kind from private.mail_log")).toEqual([{ kind: "notis" }]);
    // Det som misslyckades provas igen, men först senare.
    await finish(mails[1]!, "Resend 500");
    await later("6 minutes");
    expect(await claim()).toMatchObject([{ email: mails[1]!.email }]);
  });

  it("håller mejltjänstens gräns och tar det viktigaste först", async () => {
    await db.admin("insert into private.mail_log (kind) select 'konto' from generate_series(1, 79)");
    await notify(owner, "done", "a");
    await notify(helper, "interest", "b");
    expect(await claim()).toMatchObject([{ email: "bertil@example.com" }]);
    await db.admin("insert into private.mail_log (kind) values ('notis')");
    expect(await claim()).toEqual([]);
    expect((await db.admin("select private.dispatch_mail() as d"))[0]!.d).toBe(false);
    await db.admin("update private.mail_log set created_at = now() - interval '25 hours'");
    expect(await claim()).toMatchObject([{ email: "anna@example.com" }]);
  });

  it("räknar inte en full gräns som ett misslyckat försök", async () => {
    await notify(owner, "interest", "a");
    for (let i = 0; i < 8; i++) {
      const [mail] = await claim();
      await finish(mail!, "quota");
      await later("61 minutes");
    }
    expect(await claim()).toHaveLength(1);
  });

  it("anropar bara webbplatsen när något väntar, med en nyckel som bara servern kan pröva", async () => {
    const dispatch = async () => (await db.admin("select private.dispatch_mail() as d"))[0]!.d;
    expect(await dispatch()).toBe(false);
    await notify(owner, "interest", "a");
    expect(await dispatch()).toBe(true);
    const calls = await db.admin("select url, headers ->> 'Authorization' as auth from net.calls");
    expect(calls.map((c) => c.url)).toEqual(["https://fixli.se/api/utskick", "https://www.fixli.se/api/utskick"]);
    const token = calls[0]!.auth.replace("Bearer ", "");
    const ok = async (value: string) => (await db.server("select public.site_token_ok($1) as ok", [value]))[0]!.ok;
    expect([await ok(token), await ok("f".repeat(64))]).toEqual([true, false]);
    for (const call of ["claim_mail()", "site_token_ok('x')", "log_mail('x')", "old_images()"]) {
      await expect(db.as(owner, `select public.${call}`), call).rejects.toThrow(/permission denied/);
    }
    await expect(db.as(owner, "select public.admin_mail()", [], "aal2")).rejects.toThrow("forbidden");
  });
});

describe("vad som mejlas", () => {
  it("ett chattmejl tills mottagaren tittat, och inget om det redan är läst", async () => {
    const id = await publish(owner, "Bära en byrå");
    const [first] = await db.as(helper, "select public.start_conversation($1, 'Hej, gäller den än?') as r", [id]);
    const chat = first!.r.conversation_id;
    const say = (user: string, text: string) => db.as(user, "select public.send_message($1, $2)", [chat, text]);
    await say(helper, "Jag kan i kväll");
    expect(await claim()).toEqual([]);
    await later("3 minutes");
    const mails = await claim();
    expect(mails).toMatchObject([{ email: "anna@example.com", items: [{ type: "message", link: `/meddelanden/${chat}` }] }]);
    await finish(mails[0]!);
    await say(helper, "Hör av dig");
    await later("3 minutes");
    expect(await claim()).toEqual([]);

    await db.as(owner, "select public.mark_conversation_read($1)", [chat]);
    await say(helper, "Är du där?");
    await db.as(owner, "select public.mark_conversation_read($1)", [chat]);
    await later("3 minutes");
    expect(await claim()).toEqual([]);
    await say(helper, "Hallå");
    await later("3 minutes");
    expect(await claim()).toHaveLength(1);
  });

  it("respekterar avstängda mejl, men beslut skickas alltid", async () => {
    await notify(owner, "interest", "före");
    await db.as(owner, "update public.notification_settings set email_enabled = false where user_id = $1", [owner]);
    await notify(owner, "interest", "efter");
    await notify(owner, "moderation", "beslut");
    expect((await claim())[0]!.items.map((i) => i.title)).toEqual(["Rubrik beslut"]);
    await db.as(owner, "update public.notification_settings set email_enabled = true where user_id = $1", [owner]);
  });

  it("personalen får veta om nya ärenden och det som väntar på granskning", async () => {
    const boss = await db.user("Eva");
    await db.admin("insert into public.user_roles values ($1, 'admin')", [boss]);
    await db.server("insert into public.support_tickets (email, subject, body) values ('fraga@example.com', 'Hur gör man?', 'Jag undrar en sak.')");
    await db.admin("select private.remind_staff()");
    await db.admin("update public.profiles set review_state = 'pending' where id = $1", [helper]);
    for (let i = 0; i < 2; i++) await db.admin("select private.remind_staff()");
    const items = (await claim()).find((m) => m.email === "eva@example.com")!.items;
    expect(items.map((i) => [i.title.replace(/\d{4}/, "N"), i.link])).toEqual(expect.arrayContaining([["Nytt ärende N", "/admin/arenden"], ["En sak väntar på granskning", "/admin/ko"]]));
    expect(items.filter((i) => i.link === "/admin/ko")).toHaveLength(1);
    await db.admin("update public.profiles set review_state = 'clear' where id = $1", [helper]);
    const [state] = await db.as(boss, "select public.admin_mail() as s", [], "aal2");
    expect(state!.s).toMatchObject({ per_day: 100, day: 0, left: 80 });
  });

  it("gallrar bilder när uppdraget är klart, men väntar om annonsen gått ut eller är rapporterad", async () => {
    const id = await publish(owner, "Hämta en soffa");
    await db.as(owner, "select public.add_listing_image($1, $2)", [id, `${owner}/bild`]);
    const old = () => db.server("select upload_path from public.old_images()");
    const gone = [{ upload_path: `${owner}/bild` }];
    expect(await old()).toEqual([]);
    await db.admin("update public.listings set status = 'expired', ended_at = now() - interval '13 days' where id = $1", [id]);
    expect(await old()).toEqual([]);
    await db.admin("update public.listings set ended_at = now() - interval '15 days' where id = $1", [id]);
    expect(await old()).toEqual(gone);
    await db.as(owner, "select public.set_listing_status($1, 'complete')", [id]);
    expect(await old()).toEqual(gone);
    await db.admin("insert into public.reports (target_type, target_id, reason) values ('listing', $1, 'fraud')", [id]);
    expect(await old()).toEqual([]);
  });
});