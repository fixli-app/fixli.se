import { beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./harness";

let db: Db;
let admin: string;
let mod: string;
let other: string;
let seller: string;
let reporter: string;
let category: number;

const staff = (id: string, sql: string, params: unknown[] = []) => db.as(id, sql, params, "aal2");
const moderate = (who: string, type: string, target: string, action: string, reason = "Bryter mot reglerna") =>
  staff(who, "select public.moderate($1, $2, $3, $4) as id", [type, target, action, reason]).then((r) => r[0]!.id as string);
const queue = async (who: string) => (await staff(who, "select public.admin_queue() as q"))[0]!.q;
const log = async (actor: string | null = null) => (await staff(admin, "select public.admin_log($1) as l", [actor]))[0]!.l as Record<string, any>[];
const statusOf = async (id: string) => (await db.admin("select status, review_state from public.listings where id = $1", [id]))[0];
const notes = (id: string) => db.admin("select type, title, body, link from public.notifications where user_id = $1 order by created_at desc, id", [id]);

const fields = (title: string) => JSON.stringify({
  kind: "seek", title, description: "Soffan ska från tredje våningen ner till gatan.", price_type: "offers", timing: "flexible", category_id: category,
  city: "Örebro", lat: 59.27, lng: 15.2, contact: { phone: "0701234567", show_phone: true },
});
async function publish(user: string, title: string) {
  const [row] = await db.as(user, "select public.save_listing($1) as r", [fields(title)]);
  await db.as(user, "select public.set_listing_status($1, 'publish')", [row!.r.id]);
  return row!.r.id as string;
}

beforeAll(async () => {
  db = await createDb();
  category = (await db.admin("select id from public.categories where slug = 'flytt-transport'"))[0]!.id;
  [admin, mod, other, seller, reporter] = await Promise.all(["Admin", "Moa", "Oskar", "Saga", "Rolf"].map((name) => db.user(name))) as [string, string, string, string, string];
  await db.admin("insert into public.user_roles values ($1, 'admin')", [admin]);
  await staff(admin, "insert into public.user_roles (user_id, role) values ($1, 'moderator'), ($2, 'moderator')", [mod, other]);
}, 120_000);

describe("rapporter", () => {
  it("samlas per annons, når personalen och besvaras", async () => {
    const id = await publish(seller, "Skumt upplägg");
    const report = (who: string, reason: string) => db.as(who, "select public.report_content('listing', $1, $2, 'Vill ha pengar i förskott')", [id, reason]);
    await report(reporter, "spam");
    await report(reporter, "fraud");
    await report(other, "fraud");
    await expect(report(seller, "fraud")).rejects.toThrow("own_report");
    await expect(db.as(reporter, "select public.report_content('listing', gen_random_uuid(), 'fraud')")).rejects.toThrow("not_found");

    const { reports } = await queue(mod);
    expect(reports).toMatchObject([{ type: "listing", target_id: id, user_name: "Saga", locked: null, target: { heading: "Skumt upplägg" } }]);
    expect(reports[0].reports.map((r: any) => [r.by, r.reason])).toEqual([["Rolf", "fraud"], ["Oskar", "fraud"]]);
    expect((await notes(mod)).filter((n) => n.title === "Ny rapport")).toHaveLength(1);

    await moderate(mod, "listing", id, "reject");
    expect((await queue(mod)).reports).toEqual([]);
    expect((await notes(reporter))[0]).toMatchObject({ type: "report", body: "Vi har granskat det du rapporterade och åtgärdat det." });
    expect((await notes(seller))[0]).toMatchObject({ title: "Din annons är borttagen", body: "Bryter mot reglerna" });
    await expect(db.as(seller, "select public.set_listing_status($1, 'publish')", [id])).rejects.toThrow("invalid_transition");
  });

  it("släpper inte in den som inte kan läsa meddelandet", async () => {
    const id = await publish(seller, "Bära en byrå");
    const [sent] = await db.as(reporter, "select public.start_conversation($1, 'Hej, gäller den än?') as r", [id]);
    const message = sent!.r.id;
    await expect(db.as(other, "select public.report_content('message', $1, 'harassment')", [message])).rejects.toThrow("not_found");
    await db.as(seller, "select public.report_content('message', $1, 'harassment')", [message]);
    const [item] = (await queue(admin)).reports;
    await staff(mod, "select public.close_report($1)", [item.reports[0].id]);
    expect((await queue(admin)).reports).toEqual([]);
    expect((await notes(seller))[0]!.body).toContain("bryter inte mot våra regler");
  });
});

describe("behörighet", () => {
  it("moderatorer kan inte röra personal, sig själva eller admins beslut", async () => {
    const own = await publish(mod, "Moas egen annons");
    await expect(moderate(mod, "listing", own, "reject")).rejects.toThrow("own_content");
    await expect(moderate(mod, "profile", other, "suspend")).rejects.toThrow("staff_protected");
    await expect(moderate(mod, "profile", admin, "suspend")).rejects.toThrow("staff_protected");
    await expect(moderate(admin, "profile", admin, "suspend")).rejects.toThrow("own_content");
    const id = await publish(seller, "Admin tog bort den");
    await moderate(admin, "listing", id, "reject");
    await expect(moderate(mod, "listing", id, "restore")).rejects.toThrow("admin_decision");
    await expect(staff(mod, "insert into public.user_roles (user_id, role) values ($1, 'moderator')", [reporter])).rejects.toThrow(/row-level security/);
    for (const call of ["admin_log()", "admin_staff()"]) await expect(staff(mod, `select public.${call}`), call).rejects.toThrow("forbidden");
    expect(await staff(mod, "select * from public.audit_log")).toEqual([]);
    // Utan tvåstegsinloggning gäller rollen inte alls.
    await expect(db.as(mod, "select public.moderate('listing', $1, 'reject', 'Nej')", [id])).rejects.toThrow("forbidden");
  });

  it("e-postadresser visas bara för admin", async () => {
    const find = async (who: string, q: string) => (await staff(who, "select public.admin_users($1) as u", [q]))[0]!.u;
    expect(await find(admin, "saga@example.com")).toMatchObject([{ email: "saga@example.com" }]);
    expect(await find(mod, "saga@example.com")).toEqual([]);
    expect(await find(mod, "Saga")).toMatchObject([{ display_name: "Saga", email: null, locked: null }]);
  });

  it("admin ser allt en moderator gjort och kan ändra det", async () => {
    const id = await publish(seller, "Moa tar bort den här");
    await moderate(mod, "listing", id, "reject", "Reklam");
    const [row] = await log(mod);
    expect(row).toMatchObject({ actor: "Moa", action: "moderate:reject", undo: true, data: { heading: "Moa tar bort den här", reason: "Reklam", user_name: "Saga" } });
    await moderate(admin, "listing", id, "restore", "Det var ingen reklam");
    expect(await statusOf(id)).toEqual({ status: "published", review_state: "clear" });
    expect((await log(mod))[0]!.undo).toBe(false);
    const [team] = await staff(admin, "select public.admin_staff() as s");
    expect(team!.s.find((s: any) => s.id === mod)).toMatchObject({ role: "moderator", email: "moa@example.com" });
    expect((await log()).some((r) => r.target === "user_roles" && r.actor === "Admin" && r.user_name === "Moa")).toBe(true);
  });

  it("den som blir moderator får veta det, och kräver ett fungerande konto", async () => {
    expect((await notes(mod)).some((n) => n.type === "role" && n.link === "/admin")).toBe(true);
    const unconfirmed = await db.user("Ulla", false);
    await expect(staff(admin, "insert into public.user_roles (user_id, role) values ($1, 'moderator')", [unconfirmed])).rejects.toThrow("role_needs_account");
  });
});

describe("avstängning och överklagan", () => {
  it("döljer annonserna, förklarar varför och återställer rätt", async () => {
    const user = await db.user("Bosse");
    const [live, paused, removed] = [await publish(user, "Synlig annons"), await publish(user, "Pausad annons"), await publish(user, "Olämplig annons")];
    await db.as(user, "select public.set_listing_status($1, 'pause')", [paused]);
    await moderate(mod, "listing", removed, "reject");
    const decision = await moderate(mod, "profile", user, "suspend", "Upprepade brott mot reglerna");
    expect(await statusOf(live)).toMatchObject({ status: "hidden" });
    await expect(db.as(user, "select public.save_listing($1)", [fields("Nytt försök")])).rejects.toThrow("suspended");
    const [state] = await db.as(user, "select public.unread_counts() as c");
    expect(state!.c).toMatchObject({ suspended: true, suspension: decision });

    await expect(db.as(user, "select public.appeal_decision($1, 'Nej')", [decision])).rejects.toThrow("appeal_length");
    await expect(db.as(seller, "select public.appeal_decision($1, 'Det här är inte mitt beslut')", [decision])).rejects.toThrow("not_found");
    await db.as(user, "select public.appeal_decision($1, 'Jag har läst reglerna nu')", [decision]);
    await expect(db.as(user, "select public.appeal_decision($1, 'En gång till, snälla')", [decision])).rejects.toThrow("not_found");
    expect((await queue(admin)).appeals).toMatchObject([{ id: decision, decided_by: "Moa", locked: null }]);
    expect((await queue(mod)).appeals).toMatchObject([{ id: decision, decided_by: null, locked: "own_decision" }]);
    const answer = "select public.answer_appeal($1, 'Du får en ny chans', true)";
    await expect(staff(mod, answer, [decision])).rejects.toThrow("own_decision");
    await staff(other, answer, [decision]);

    expect(await statusOf(live)).toMatchObject({ status: "published" });
    expect(await statusOf(paused)).toMatchObject({ status: "paused" });
    expect(await statusOf(removed)).toEqual({ status: "hidden", review_state: "rejected" });
    expect((await notes(user))[0]).toMatchObject({ title: "Du fick rätt", link: `/beslut/${decision}` });
    expect((await log(other))[0]).toMatchObject({ action: "appeal:granted", actor: "Oskar", data: { appeal: "Jag har läst reglerna nu" } });
    expect(await db.as(user, "select heading, appeal_granted from public.my_decisions() where id = $1", [decision])).toEqual([{ heading: "Bosse", appeal_granted: true }]);
  });

  it("går inte att kringgå genom att radera kontot eller lägga upp utan konto", async () => {
    const user = await db.user("Fuskis");
    await moderate(admin, "profile", user, "suspend");
    await db.admin("delete from auth.users where id = $1", [user]);
    const again = (await db.admin("insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ('Fuskis+ny@example.com', now(), $1) returning id",
      [JSON.stringify({ display_name: "Ny person", age_confirmed: "true" })]))[0]!.id as string;
    await expect(db.as(again, "select public.save_listing($1)", [fields("Tillbaka igen")])).rejects.toThrow("suspended");
    await expect(db.server("select public.guest_create_listing($1, 'fuskis@example.com', $2)", [fields("Utan konto"), "e".repeat(64)])).rejects.toThrow("suspended");
    const [decision] = await db.as(again, "select id, reason from public.my_decisions()");
    await db.as(again, "select public.appeal_decision($1, 'Det måste vara ett misstag')", [decision!.id]);
    await staff(admin, "select public.answer_appeal($1, 'Vi släpper in dig igen', true)", [decision!.id]);
    await expect(db.as(again, "select public.save_listing($1)", [fields("Nu går det bra")])).resolves.toHaveLength(1);
  });

  it("den som saknar konto kan överklaga via sin länk", async () => {
    const [confirm, manage] = ["f".repeat(64), "9".repeat(64)];
    const [made] = await db.server("select public.guest_create_listing($1, 'gast@example.com', $2) as r", [fields("Gästens annons"), confirm]);
    await db.server("select public.guest_confirm($1, $2)", [confirm, manage]);
    await moderate(mod, "listing", made!.r.id, "reject", "Fel kategori");
    const read = async () => (await db.server("select public.guest_decision($1) as d", [manage]))[0]!.d;
    expect(await read()).toMatchObject({ reason: "Fel kategori", appeal: null });
    await db.server("select public.guest_appeal($1, 'Den var i rätt kategori')", [manage]);
    await expect(db.as(seller, "select public.guest_appeal($1, 'Försöker utifrån')", [manage])).rejects.toThrow(/permission denied/);
    await staff(admin, "select public.answer_appeal($1, 'Du har rätt', true)", [(await read()).id]);
    expect(await read()).toMatchObject({ granted: true, appeal_answer: "Du har rätt" });
    expect(await statusOf(made!.r.id)).toMatchObject({ status: "published" });
  });
});
