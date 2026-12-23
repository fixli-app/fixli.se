import { beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./harness";

let db: Db;
let owner: string;
let helper: string;
let outsider: string;
let unconfirmed: string;
let listing: string;
let shortId: string;

const base = {
  kind: "seek",
  title: "Hjälp att bära en soffa",
  description: "Soffan ska från tredje våningen ner till gatan.",
  price_type: "fixed",
  price_amount: 400,
  timing: "flexible",
  city: "Örebro",
  lat: 59.2741,
  lng: 15.2066,
  address: "Storgatan 1",
  contact: { phone: "0701234567", email: "hemlig@example.com", show_phone: true, show_email: false },
};

const json = (value: unknown) => JSON.stringify(value);
const hash = (char: string) => char.repeat(64);

async function publish(user: string, extra: object = {}) {
  const [cat] = await db.admin("select id from public.categories where slug = 'flytt-transport'");
  const [row] = await db.as(user, "select public.save_listing($1) as r", [json({ ...base, category_id: cat!.id, ...extra })]);
  await db.as(user, "select public.set_listing_status($1, 'publish')", [row!.r.id]);
  return row!.r as { id: string; short_id: string; slug: string };
}

beforeAll(async () => {
  db = await createDb();
  owner = await db.user("Anna");
  helper = await db.user("Bertil");
  outsider = await db.user("Cecilia");
  unconfirmed = await db.user("David", false);
  ({ id: listing, short_id: shortId } = await publish(owner));
}, 120_000);

describe("åtkomst", () => {
  it("har RLS på alla tabeller", async () => {
    const rows = await db.admin(
      "select relname from pg_class where relnamespace in ('public'::regnamespace, 'private'::regnamespace) and relkind = 'r' and not relrowsecurity",
    );
    expect(rows).toEqual([]);
  });

  it("låter utloggade läsa annonsen men inget skyddat", async () => {
    expect(await db.anon("select title from public.listings")).toHaveLength(1);
    for (const table of ["listing_contacts", "listing_private", "messages", "guest_tokens", "filter_terms", "reports"]) {
      await expect(db.anon(`select * from public.${table}`), table).rejects.toThrow(/permission denied/);
    }
    await expect(db.anon("select public.get_listing_contacts($1)", [listing])).rejects.toThrow(/permission denied/);
  });

  it("nekar obekräftade konton kontaktuppgifter och plats", async () => {
    await expect(db.as(unconfirmed, "select public.get_listing_contacts($1)", [listing])).rejects.toThrow("not_verified");
    expect(await db.as(unconfirmed, "select * from public.listing_contacts")).toEqual([]);
    expect(await db.as(unconfirmed, "select * from public.listing_private")).toEqual([]);
  });

  it("visar verifierade bara det ägaren valt", async () => {
    const [row] = await db.as(helper, "select public.get_listing_contacts($1) as c", [listing]);
    expect(row!.c).toEqual({ phone: "0701234567" });
    expect(await db.as(helper, "select * from public.listing_contacts")).toEqual([]);
    expect(await db.as(helper, "select * from public.listing_private")).toEqual([]);
    expect(await db.as(owner, "select * from public.listing_private")).toHaveLength(1);
  });

  it("begränsar antal kontaktuppgifter per dygn", async () => {
    await db.admin("update public.app_settings set value = '1' where key = 'contact_views_per_day'");
    const second = await publish(owner, { title: "Hjälp att bära ett piano" });
    await db.as(helper, "select public.get_listing_contacts($1)", [listing]);
    await expect(db.as(helper, "select public.get_listing_contacts($1)", [second.id])).rejects.toThrow("contact_limit");
    await db.admin("update public.app_settings set value = '20' where key = 'contact_views_per_day'");
    await db.as(owner, "select public.set_listing_status($1, 'remove')", [second.id]);
  });

  it("stoppar direkta skrivningar och andras annonser", async () => {
    await expect(db.as(owner, "update public.listings set title = 'x'")).rejects.toThrow(/permission denied/);
    await expect(db.as(helper, "update public.profiles set confirmed_at = now()")).rejects.toThrow(/permission denied/);
    await expect(db.as(helper, "select public.save_listing($1, $2)", [json({ title: "Kapad annons" }), listing])).rejects.toThrow("not_found");
    await expect(db.as(helper, "select public.guest_get($1)", [hash("a")])).rejects.toThrow(/permission denied/);
    await expect(db.as(helper, "insert into public.user_roles values ($1, 'admin')", [helper])).rejects.toThrow(/row-level security/);
  });

  it("kräver tvåstegsinloggning för personal", async () => {
    const boss = await db.user("Eva");
    await db.admin("insert into public.user_roles values ($1, 'admin')", [boss]);
    const call = "select public.moderate('listing', $1, 'approve', 'Granskad')";
    await expect(db.as(boss, call, [listing])).rejects.toThrow("forbidden");
    expect(await db.as(boss, call, [listing], "aal2")).toHaveLength(1);
  });
});

describe("adminpanelen", () => {
  it("är stängd utan roll och utan tvåstegsinloggning", async () => {
    const boss = await db.user("Frida");
    await db.admin("insert into public.user_roles values ($1, 'admin')", [boss]);
    for (const call of ["admin_overview()", "admin_queue()", "admin_users()"]) {
      await expect(db.as(helper, `select public.${call}`, [], "aal2"), call).rejects.toThrow("forbidden");
      await expect(db.as(boss, `select public.${call}`), call).rejects.toThrow("forbidden");
      expect(await db.as(boss, `select public.${call}`, [], "aal2")).toHaveLength(1);
    }
    await expect(db.as(helper, "select public.image_trusted($1)", [helper])).rejects.toThrow(/permission denied/);
  });

  it("godkänner granskat innehåll och aviserar mottagaren", async () => {
    const boss = await db.user("Gustav");
    await db.admin("insert into public.user_roles values ($1, 'moderator')", [boss]);
    const l = await publish(owner, { title: "Rensa ett vindsförråd" });
    await db.as(outsider, "select public.send_interest($1, 'Jag kan ta hand om gamla vapen också')", [l.id]);
    const queue = async () => (await db.as(boss, "select public.admin_queue() as q", [], "aal2"))[0]!.q.content;
    const [item] = await queue();
    expect(item).toMatchObject({ type: "interest", user_id: outsider });
    const notes = () => db.admin("select 1 from public.notifications where user_id = $1 and dedupe_key = $2", [owner, `interest:${item.id}`]);
    expect(await notes()).toHaveLength(0);
    await db.as(boss, "select public.moderate('interest', $1, 'approve', 'Gäller antika föremål')", [item.id], "aal2");
    expect(await queue()).toEqual([]);
    expect(await notes()).toHaveLength(1);
    await db.as(owner, "select public.set_listing_status($1, 'remove')", [l.id]);
  });
});

describe("plats", () => {
  it("förskjuter 300 till 500 meter och ligger still", async () => {
    const read = () =>
      db.admin(
        `select extensions.st_astext(l.public_point) as pt, extensions.st_distance(l.public_point, p.exact_point) as d
         from public.listings l join public.listing_private p on p.listing_id = l.id where l.id = $1`, [listing]);
    const [before] = await read();
    expect(before!.d).toBeGreaterThan(299);
    expect(before!.d).toBeLessThan(501);
    await db.as(owner, "select public.save_listing($1, $2)", [json({ lat: base.lat, lng: base.lng, urgent: false }), listing]);
    expect((await read())[0]!.pt).toBe(before!.pt);
  });
});

describe("annonser", () => {
  it("stoppar förbjuden text i API:et och loggar försöket", async () => {
    const [row] = await db.as(owner, "select public.save_listing($1, $2) as r", [json({ title: "Säljer kokain" }), listing]);
    expect(row!.r).toEqual({ ok: false, error: "content_blocked", field: "title" });
    expect(await db.admin("select 1 from public.filter_hits where user_id = $1", [owner])).toHaveLength(1);
    await expect(db.admin("update public.listings set title = 'Säljer kokain' where id = $1", [listing])).rejects.toThrow("content_blocked");
  });

  it("döljer tvetydig text tills den godkänts", async () => {
    const l = await publish(outsider, { description: "Jag vill bli av med ett gammalt vapen från vinden." });
    expect(await db.anon("select 1 from public.listings where id = $1", [l.id])).toEqual([]);
    await db.as(outsider, "select public.set_listing_status($1, 'remove')", [l.id]);
  });

  it("söker med stavfel, böjning och radie", async () => {
    const search = (args: string) => db.anon(`select short_id, total from public.search_listings(${args})`);
    expect(await search("p_q => 'soffor'")).toHaveLength(1);
    expect(await search("p_q => 'soffaa'")).toHaveLength(1);
    expect(await search("p_q => 'gräsklippning'")).toHaveLength(0);
    expect(await search("p_lat => 59.27, p_lng => 15.21, p_radius_m => 5000, p_sort => 'nearest'")).toHaveLength(1);
    expect(await search("p_lat => 59.33, p_lng => 18.07, p_radius_m => 5000")).toHaveLength(0);
    expect(await search("p_bbox => array[15.0, 59.0, 15.5, 59.5]")).toHaveLength(1);
  });

  it("aviserar bevakare en gång och aldrig ägaren", async () => {
    const watch = json({ name: "Örebro", lat: 59.27, lng: 15.21, radius_m: 5000 });
    const area = json({ name: "Ritat", area: { type: "Polygon", coordinates: [[[15, 59], [15.5, 59], [15.5, 59.5], [15, 59.5], [15, 59]]] } });
    for (const user of [owner, helper]) await db.as(user, "select public.save_watch($1)", [watch]);
    await db.as(helper, "select public.save_watch($1)", [area]);
    const l = await publish(owner, { title: "Kan någon hämta ett bord" });
    await db.as(owner, "select public.set_listing_status($1, 'pause')", [l.id]);
    await db.as(owner, "select public.set_listing_status($1, 'publish')", [l.id]);
    const rows = await db.admin("select user_id, link from public.notifications where type = 'watch'");
    expect(rows).toEqual([{ user_id: helper, link: `/uppdrag/flytt-transport/orebro/kan-nagon-hamta-ett-bord-${l.short_id}` }]);
    await db.as(owner, "select public.set_listing_status($1, 'remove')", [l.id]);
  });
});

describe("gästflöde", () => {
  it("bekräftar, hanterar och avslutar via hashad länk", async () => {
    const [cat] = await db.admin("select id from public.categories where slug = 'flytt-transport'");
    const guest = json({ ...base, title: "Gäst behöver bärhjälp", category_id: cat!.id });
    const [made] = await db.server("select public.guest_create_listing($1, 'Cecilia@example.com', $2) as r", [guest, hash("a")]);
    const { id, short_id } = made!.r;
    const visible = async () => (await db.anon("select 1 from public.listings where id = $1", [id])).length;
    expect(await visible()).toBe(0);
    await db.server("select public.guest_confirm($1, $2)", [hash("a"), hash("b")]);
    expect(await visible()).toBe(1);
    await expect(db.server("select public.guest_confirm($1, $2)", [hash("a"), hash("c")])).rejects.toThrow("invalid_token");
    const [renewed] = await db.server("select public.guest_renew_token($1, 'cecilia@example.com', $2) as ok", [short_id, hash("d")]);
    expect(renewed!.ok).toBe(true);
    await expect(db.server("select public.guest_get($1)", [hash("b")])).rejects.toThrow("invalid_token");
    await db.server("select public.guest_set_status($1, 'complete')", [hash("d")]);
    expect(await visible()).toBe(0);
    const [state] = await db.anon("select public.listing_state($1) as s", [short_id]);
    expect(state!.s.state).toBe("gone");
    const [claimed] = await db.as(outsider, "select public.claim_guest_listings() as n");
    expect(claimed!.n).toBe(1);
  });
});

describe("intresse, chatt och omdömen", () => {
  it("går från intresse till omdömen som publiceras samtidigt", async () => {
    const [sent] = await db.as(helper, "select public.send_interest($1, 'Jag kan i morgon', 350) as r", [listing]);
    const interest = sent!.r.id;
    expect(await db.as(outsider, "select 1 from public.interests where id = $1", [interest])).toEqual([]);
    const [answer] = await db.as(owner, "select public.answer_interest($1, true) as r", [interest]);
    const chat = answer!.r.conversation_id;
    await db.as(owner, "select public.send_message($1, 'Vad bra, välkommen')", [chat]);
    expect(await db.as(helper, "select body from public.messages")).toHaveLength(1);
    expect(await db.as(outsider, "select body from public.messages")).toEqual([]);
    await expect(db.as(outsider, "select public.send_message($1, 'Hej')", [chat])).rejects.toThrow("not_found");
    const [bad] = await db.as(helper, "select public.send_message($1, 'k-n-a-r-k') as r", [chat]);
    expect(bad!.r.ok).toBe(false);

    const review = "select public.write_review($1, 5, 'Trevlig och snabb')";
    await expect(db.as(owner, review, [interest])).rejects.toThrow("not_done");
    await db.as(owner, "select public.confirm_done($1)", [interest]);
    await db.as(helper, "select public.confirm_done($1)", [interest]);
    await db.as(owner, review, [interest]);
    expect(await db.anon("select 1 from public.reviews")).toHaveLength(0);
    await db.as(helper, review, [interest]);
    expect(await db.anon("select 1 from public.reviews")).toHaveLength(2);

    const [inbox] = await db.as(helper, "select public.my_conversations() as c");
    expect(inbox!.c).toMatchObject([{ id: chat, unread: 1, other: { display_name: "Anna", rating: 5, reviews: 1 } }]);
    const [detail] = await db.as(owner, "select public.get_conversation($1) as c", [chat]);
    expect(detail!.c.interest).toMatchObject({ role: "owner", status: "accepted", my_done: true, other_done: true, reviewed: true });
    for (const call of ["public.get_conversation($1)", "public.get_interest($1)"]) {
      const [none] = await db.as(outsider, `select ${call} as c`, [call.includes("conversation") ? chat : interest]);
      expect(none!.c).toBeNull();
    }
    await expect(db.as(helper, "select public.listing_interests($1)", [listing])).rejects.toThrow("not_found");
    await db.as(helper, "select public.mark_conversation_read($1)", [chat]);
    const [unread] = await db.as(helper, "select public.unread_counts() as c");
    expect(unread!.c.messages).toBe(0);
    const [profile] = await db.anon("select public.get_profile($1) as p", [owner]);
    expect(profile!.p).toMatchObject({ display_name: "Anna", latest: [{ rating: 5, author: "Bertil" }] });
    expect(JSON.stringify(profile!.p)).not.toContain("confirmed");
    await db.as(helper, "insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)", [helper, owner]);
    await expect(db.as(owner, "select public.send_message($1, 'Hallå')", [chat])).rejects.toThrow("blocked");
  });
});

describe("underhåll", () => {
  it("låter annonser gå ut och kör alla schemalagda jobb", async () => {
    await db.admin("update public.listings set expires_at = now() - interval '1 minute' where id = $1", [listing]);
    expect(await db.anon("select 1 from public.listings where id = $1", [listing])).toEqual([]);
    for (const job of ["expire_listings", "remind_owners", "publish_reviews", "purge_old_data"]) {
      await db.admin(`select private.${job}()`);
    }
    const [state] = await db.anon("select public.listing_state($1) as s", [shortId]);
    expect(state!.s.state).toBe("gone");
  });

  it("lämnar ut varje utskick en gång och bara till servern", async () => {
    await expect(db.as(owner, "select public.claim_deliveries('email')")).rejects.toThrow(/permission denied/);
    const claim = async () => (await db.server("select public.claim_deliveries('email') as r"))[0]!.r;
    const first = await claim();
    expect(first.length).toBeGreaterThan(0);
    expect(first[0].email).toContain("@example.com");
    expect(await claim()).toEqual([]);
    await db.server("select public.finish_deliveries($1::bigint[])", [first.map((d: { id: number }) => d.id)]);
    expect(await db.admin("select 1 from public.notification_deliveries where sent_at is null and send_after <= now()")).toEqual([]);
  });

  it("begränsar per nyckel", async () => {
    const take = async () => (await db.server("select public.take_limit('ip:test', 2, 60) as ok"))[0]!.ok;
    expect([await take(), await take(), await take()]).toEqual([true, true, false]);
  });

  it("raderar ett konto med allt som hör till", async () => {
    const [review] = await db.admin("select id from public.reviews where reviewer_id = $1", [helper]);
    await db.admin("delete from auth.users where id = $1", [helper]);
    expect(await db.admin("select 1 from public.interests where sender_id = $1", [helper])).toEqual([]);
    expect(await db.admin("select 1 from public.messages where sender_id = $1", [helper])).toEqual([]);
    const [kept] = await db.admin("select reviewer_id from public.reviews where id = $1", [review!.id]);
    expect(kept).toEqual({ reviewer_id: null });
  });

  it("exporterar egna data", async () => {
    const [row] = await db.as(owner, "select public.export_my_data() as d");
    expect(row!.d.account.email).toBe("anna@example.com");
    expect(row!.d.listings.length).toBeGreaterThan(0);
  });
});

it("ett konto från Google kan inget göra förrän åldern är intygad", async () => {
  const [row] = await db.admin("insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ('extern@example.com', now(), $1) returning id", [json({ full_name: "Vera Lind" })]);
  const id = row!.id as string;
  await expect(db.as(id, "select public.update_profile($1)", [json({ display_name: "Vera" })])).rejects.toThrow("not_verified");
  await db.as(id, "select public.confirm_age()");
  await db.as(id, "select public.update_profile($1)", [json({ display_name: "Vera" })]);
  expect(await db.admin("select display_name from public.profiles where id = $1", [id])).toEqual([{ display_name: "Vera" }]);
});
