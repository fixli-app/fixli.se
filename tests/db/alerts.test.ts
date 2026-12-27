import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "./harness";

let db: Db;
beforeAll(async () => { db = await createDb(); }, 120_000);
beforeEach(async () => {
  await db.pg.exec("delete from net.calls; delete from net._http_response; delete from private.crashes; delete from private.site_watch; insert into private.site_watch default values;");
  await db.server("select public.save_alert_key('re_test')");
});

const up = { status: 200, content: '{"ok":true}' };
// Svaret på förra kontrollen kommer, och nästa kontroll görs.
async function tick(answer?: { status?: number; content?: string; timedOut?: boolean }) {
  const [w] = await db.admin("select request_id from private.site_watch");
  if (answer) await db.admin("insert into net._http_response values ($1, $2, $3, $4)", [w!.request_id, answer.status ?? null, answer.content ?? null, answer.timedOut ?? false]);
  await db.admin("select private.watch_site()");
}
const mails = async () => (await db.admin("select id, body, headers ->> 'Authorization' as auth from net.calls where url like '%resend%' order by id")) as { id: number; auth: string; body: { to: string[]; subject: string; text: string } }[];

describe("vakten", () => {
  it("larmar efter tre missar i rad, en gång, och säger till när sidan är tillbaka", async () => {
    await tick();
    await tick({ status: 500, content: "" });
    await tick(up);
    await tick({ status: 500, content: "" });
    await tick({ timedOut: true });
    expect(await mails()).toEqual([]);
    for (let i = 0; i < 4; i++) await tick({ status: 503, content: '{"ok":false}' });
    const [down, ...rest] = await mails();
    expect(rest).toEqual([]);
    expect(down).toMatchObject({ auth: "Bearer re_test", body: { to: ["info@fixli.se"], subject: "Fixli ligger nere" } });
    expect(down!.body.text).toContain("når inte databasen");
    await tick(up);
    await tick(up);
    expect((await mails()).map((m) => m.body.subject)).toEqual(["Fixli ligger nere", "Fixli är igång igen"]);
  });

  it("räknar inte ett uteblivet svar som att sidan är nere", async () => {
    for (let i = 0; i < 6; i++) await tick();
    expect(await db.admin("select fails from private.site_watch")).toEqual([{ fails: 0 }]);
  });

  it("försöker igen om larmet inte kom iväg, och när nyckeln har kommit på plats", async () => {
    await db.admin("delete from vault.decrypted_secrets");
    await tick();
    for (let i = 0; i < 4; i++) await tick({ status: 500, content: "" });
    expect(await mails()).toEqual([]);
    await db.server("select public.save_alert_key('')");
    await db.server("select public.save_alert_key('re_ny')");
    await tick({ status: 500, content: "" });
    const [first] = await mails();
    expect(first!.auth).toBe("Bearer re_ny");
    await db.admin("insert into net._http_response values ($1, 401, '', false)", [first!.id]);
    await tick({ status: 500, content: "" });
    expect(await mails()).toHaveLength(2);
  });
});

describe("krascher", () => {
  const crash = async (message: string, source = "server", place = "GET /sok") => (await db.server("select public.report_crash($1, $2, $3) as r", [source, place, message]))[0]!.r;

  it("mejlar samma fel en gång om dygnet, även när siffrorna i det skiljer", async () => {
    const first = await crash("Fel på rad 12");
    expect(first).toMatchObject({ mail: true, n: 1 });
    expect((await crash("Fel på rad 12")).mail).toBe(false);
    // Gick mejlet inte att skicka görs ett nytt försök senare.
    await db.admin("update private.crashes set tried_at = now() - interval '6 minutes'");
    expect((await crash("Fel på rad 12")).mail).toBe(true);
    await db.server("select public.crash_mailed($1)", [first.key]);
    expect(await crash("Fel på rad 99")).toMatchObject({ key: first.key, mail: false, n: 4 });
    await db.admin("update private.crashes set mailed_at = now() - interval '25 hours', tried_at = now() - interval '25 hours'");
    expect((await crash("Fel på rad 12")).mail).toBe(true);
  });

  it("låter inte webbläsare fylla inkorgen eller tränga undan fel på servern", async () => {
    for (const letter of ["a", "b", "c", "d"]) {
      const r = await crash(letter, "browser", "/");
      expect(r.mail, letter).toBe(letter !== "d");
      if (r.mail) await db.server("select public.crash_mailed($1)", [r.key]);
    }
    expect((await crash("a")).mail).toBe(true);
  });

  it("är stängt för alla utom servern och admin", async () => {
    const user = await db.user("Anna");
    for (const call of ["report_crash('server', 'x', 'y')", "save_alert_key('x')", "crash_mailed('x')"]) await expect(db.as(user, `select public.${call}`), call).rejects.toThrow(/permission denied/);
    for (const call of ["admin_alerts()", "admin_test_alert()"]) await expect(db.as(user, `select public.${call}`, [], "aal2"), call).rejects.toThrow("forbidden");
  });
});

describe("säkerhetskopior", () => {
  const reader = async (sql: string) => db.pg.transaction(async (tx) => { await tx.exec("set local role backup_reader"); return (await tx.query(sql)).rows; });

  it("larmar när kopiorna slutat komma, men inte innan den första", async () => {
    const check = () => db.admin("select private.check_backup()");
    await check();
    expect(await mails()).toEqual([]);
    await reader("select private.backup_done(1000)");
    await check();
    expect(await mails()).toEqual([]);
    await db.admin("update private.backup_state set last_backup = now() - interval '4 days'");
    await check();
    await check();
    expect((await mails()).map((m) => m.body.subject)).toEqual(["Säkerhetskopian av Fixli har slutat fungera"]);
  });

  it("kontot ser allt men kan inte ändra något", async () => {
    await db.user("Doris");
    expect(await reader("select 1 from public.profiles")).not.toEqual([]);
    for (const sql of ["delete from public.profiles", "update private.backup_state set bytes = 1", "select private.send_alert('a', 'b')", "select public.save_alert_key('x')"]) {
      await expect(reader(sql), sql).rejects.toThrow(/permission denied/);
    }
  });
});
