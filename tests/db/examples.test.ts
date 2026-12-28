import { beforeAll, describe, expect, it } from "vitest";
import { hasContact } from "../../src/lib/contact-text";
import { createDb, type Db } from "./harness";

let db: Db;
let owner: string;
let helper: string;
let category: number;

const one = async (rows: Promise<Record<string, any>[]>) => Object.values((await rows)[0]!)[0];
const example = (code: string) => one(db.anon("select public.get_example($1)", [code]));
const state = async (code: string) => (await one(db.anon("select public.listing_state($1)", [code])))?.state;
const status = (id: string, action: string) => db.as(owner, "select public.set_listing_status($1, $2)", [id, action]);
const long = "Soffan väger ungefär 60 kilo och ska bäras nedför tre trappor. Bilen står redan utanför porten så det går fort.";

async function publish(extra: object = {}) {
  const saved = await one(db.as(owner, "select public.save_listing($1)", [JSON.stringify({
    kind: "seek", title: "Bära en soffa", description: long, category_id: category, price_type: "fixed", price_amount: 400, timing: "flexible",
    city: "Örebro", lat: 59.27, lng: 15.2, address: "Storgatan 1", contact: { phone: "0701234567", show_phone: true }, ...extra,
  })]));
  await status(saved.id, "publish");
  return saved as { id: string; short_id: string };
}

beforeAll(async () => {
  db = await createDb();
  [owner, helper] = [await db.user("Annika"), await db.user("Zlatko")];
  category = (await db.admin("select id from public.categories where slug = 'barhjalp'"))[0]!.id;
}, 120_000);

describe("kontaktuppgifter i texten", () => {
  const cases: [string, boolean][] = [
    ["Ring 070-123 45 67 så bestämmer vi", true], ["Nås på +46 70 123 45 67", true], ["Nummer 08-123 456 78", true], ["Sms 0701.23.45.67", true],
    ["Mejla anna.b@example.com", true], ["Skriv till @anna_b på insta", true], ["Se mer på minsida.se", true], ["https://exempel.nu/hej", true],
    ["Porten är på Storgatan 12", true], ["Vi bor på Gamla vägen 3B", true], ["263 31 Höganäs", true], ["Portkod: 1234", true], ["19900101-1234", true],
    ["Klippa 400 kvm gräs för 500 kr på lördag kl 08.30-12.30", false], ["Det tar 1 500 000 år", false], ["Storgatan är avstängd", false],
    ["Trädgården 40 kvm och uppfarten 12 meter", false], ["Den 28 december 2026 klockan 10", false], ["En tv på 55 tum, 0-100 mm fäste", false], ["Köra till Svinvägen 3 km bort", false],
  ];
  it("känns igen lika i formuläret och databasen", async () => {
    for (const [text, hit] of cases) {
      expect(hasContact(text), text).toBe(hit);
      expect(await one(db.admin("select private.contact_in_text($1)", [text])), text).toBe(hit);
    }
  });
  it("stoppas innan annonsen sparas", async () => {
    await expect(publish({ description: `${long} Ring 070-123 45 67.` })).rejects.toThrow("contact_in_text");
    await expect(publish({ title: "Bära soffa Storgatan 12" })).rejects.toThrow("contact_in_text");
  });
});

describe("utloggade", () => {
  it("får veta omdöme men aldrig vem, varken på sidan eller direkt ur databasen", async () => {
    const { id, short_id } = await publish();
    const open = await one(db.anon("select public.get_listing($1)", [short_id]));
    expect(open).toMatchObject({ owner: null, poster: { rating: null, reviews: 0 }, indexable: true });
    expect(JSON.stringify(open)).not.toMatch(/Annika|0701234567|Storgatan/);
    for (const table of ["listings", "listing_images", "profiles", "profile_images", "reviews", "listing_contacts", "listing_private", "listing_examples"]) {
      await expect(db.anon(`select * from public.${table}`), table).rejects.toThrow(/permission denied/);
    }
    await expect(db.anon("select display_name from public.profiles")).rejects.toThrow(/permission denied/);
    // Sökningen går ändå, men utan något som pekar på ägaren.
    const found = await db.anon("select * from public.search_listings(p_verified => true)");
    expect(found.map((l) => l.short_id)).toContain(short_id);
    expect(JSON.stringify([found, open])).not.toContain(owner);
    for (const call of ["get_profile", "profile_listings"]) await expect(db.anon(`select public.${call}($1)`, [owner]), call).rejects.toThrow(/permission denied/);
    expect((await one(db.as(helper, "select public.get_listing($1)", [short_id]))).owner).toMatchObject({ display_name: "Annika" });
    await status(id, "remove");
  });
});

describe("avslutade uppdrag", () => {
  it("släpper bara igenom meningar som inte pekar ut någon", async () => {
    const cases: [string, boolean][] = [
      ["Greta är 82 år och bor ensam.", false], ["Ragnhild öppnar porten.", false], ["Dragica har hund.", false], ["Hjälp RAGNHILD med gräset.", false],
      ["Fråga efter Dragica på plats.", false], ["Łukasz visar vägen.", false], ["Maten till Annas hund står framme.", false],
      ["Soffan är tung.", true], ["Vi har verktyg.", true], ["Gräset ska klippas varje vecka.", true], ["Hiss finns i huset.", true], ["Fönstren är höga.", true],
      ["Två personer behövs.", true], ["Tv och ljud ska kopplas in.", true], ["Garderoben är från IKEA.", true], ["Det gäller en lägenhet i Örebro.", true],
    ];
    for (const [text, fine] of cases) expect(await one(db.admin("select private.is_anonymous($1, 'Örebro', '{}')", [text])), text).toBe(fine);
  });
  it("blir ett exempel utan personuppgifter och går inte att svara på", async () => {
    const { id, short_id } = await publish({
      title: "Bära soffa åt Annika",
      description: `Hej! ${long} Jag heter Annika och bor med min mamma Greta. Hon har cancer. Zlatkos bil är för liten. Hör av dig till Bosse. Garderoben är från Ikea i Örebro.\nMvh A`,
    });
    const sent = await one(db.as(helper, "select public.send_interest($1, 'Jag kan')", [id]));
    await db.as(owner, "select public.answer_interest($1, true)", [sent.id]);
    for (const who of [owner, helper]) await db.as(who, "select public.confirm_done($1)", [sent.id]);

    expect(await state(short_id)).toBe("ended");
    const shown = await example(short_id);
    expect(shown).toMatchObject({ title: "Bärhjälp", slug: "barhjalp", description: `Hej! ${long} Garderoben är från Ikea i Örebro.`, price_amount: 400, city: "Örebro", indexable: true });
    expect(shown.ended_month).toMatch(/^\d{4}-\d{2}$/);
    expect(Object.keys(shown)).not.toEqual(expect.arrayContaining(["listing_id", "lat", "lng", "owner", "images"]));
    expect(await one(db.anon("select public.get_listing($1)", [short_id]))).toBeNull();
    const other = await db.user("Cissi");
    await expect(db.as(other, "select public.send_interest($1, 'Jag kan')", [id])).rejects.toThrow("not_found");
    await expect(db.as(other, "select public.get_listing_contacts($1)", [id])).rejects.toThrow("not_found");
    await expect(db.as(other, "select public.start_conversation($1, 'Hej')", [id])).rejects.toThrow("not_found");
    expect(JSON.stringify(await one(db.server("select public.sitemap_examples()")))).toContain(short_id);
  });

  it("försvinner efter sex månader och svarar sedan att det är borta", async () => {
    const { id, short_id } = await publish();
    await status(id, "complete");
    await db.admin("update public.listing_examples set ended_at = now() - interval '7 months' where listing_id = $1", [id]);
    expect(await state(short_id)).toBe("gone");
    expect(await example(short_id)).toBeNull();
    expect(JSON.stringify(await one(db.server("select public.sitemap_examples()")))).not.toContain(short_id);
    await db.admin("select private.purge_old_data()");
    expect(await db.admin("select 1 from public.listing_examples where listing_id = $1", [id])).toEqual([]);
    // Även när hela annonsen är raderad.
    await db.admin("delete from public.listings where id = $1", [id]);
    expect(await state(short_id)).toBe("gone");
  });

  it("visas inte när ägaren tar bort det, när någon erbjuder hjälp eller när annonsen läggs upp igen", async () => {
    const done = await publish();
    await status(done.id, "complete");
    expect(await state(done.short_id)).toBe("ended");
    await status(done.id, "remove");
    expect([await state(done.short_id), await example(done.short_id)]).toEqual(["gone", null]);

    const offer = await publish({ kind: "offer" });
    await status(offer.id, "complete");
    expect(await state(offer.short_id)).toBe("gone");

    const again = await publish();
    await db.admin("update public.listings set expires_at = now() - interval '1 minute' where id = $1", [again.id]);
    await db.admin("select private.expire_listings()");
    expect(await state(again.short_id)).toBe("ended");
    await status(again.id, "extend");
    expect([await state(again.short_id), await example(again.short_id)]).toEqual(["active", null]);
  });

  it("hålls utanför sökmotorerna när texten är kort", async () => {
    const { id, short_id } = await publish({ description: "Soffan ska bäras ner till gatan." });
    expect((await one(db.anon("select public.get_listing($1)", [short_id]))).indexable).toBe(false);
    await status(id, "complete");
    expect((await example(short_id)).indexable).toBe(false);
    expect(JSON.stringify(await one(db.server("select public.sitemap_examples()")))).not.toContain(short_id);
  });
});
