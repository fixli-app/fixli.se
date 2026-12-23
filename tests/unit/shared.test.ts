import { describe, expect, it } from "vitest";
import { parseFilters, searchHref, slugify, stockholmTime, suggestCategories, type Category } from "../../src/lib/shared";

describe("filter i adressen", () => {
  it("överlever en vända genom URL:en", () => {
    const href = "/sok?q=flytt&typ=soker&kategori=montering,smafix&plats=%C3%96rebro&lat=59.27&lng=15.21&radie=20&ersattning=fixed,swap&maxpris=500&nar=asap&bild=1&konto=1&sort=narmast";
    const params = Object.fromEntries(new URL(href, "http://x").searchParams);
    expect(searchHref(parseFilters(params))).toBe(href);
  });

  it("kastar bort ogiltiga värden", () => {
    const f = parseFilters({ typ: "allt", lat: "999", lng: "15", radie: "7", omrade: "1,2,3", ersattning: "gratis,fixed", maxpris: "-4", nar: "toString", sort: "x" });
    expect(f).toMatchObject({ typ: "", lat: null, lng: null, radie: 10, omrade: null, ersattning: ["fixed"], maxpris: null, nar: [], sort: "nyast" });
    expect(parseFilters({ omrade: "18,60,17,59" }).omrade).toBeNull();
  });
});

describe("kategoriförslag", () => {
  const make = (id: number, slug: string, name: string, keywords: string[] = [], parent_id: number | null = null): Category =>
    ({ id, slug, name, keywords, parent_id, description: "", image: null, requires_license: false });
  const categories = [
    make(1, "flytt", "Flytt & Transport", ["flytt", "soffa", "bära"]), make(2, "djur", "Djur", ["hund", "rasta"]),
    make(3, "hundpromenad", "Hundpromenad", [], 2), make(4, "smafix", "Småfix", ["tavla"]),
  ];
  it.each([["Bära en soffa", "flytt"], ["Hundpromenad på vardagar", "hundpromenad"], ["Hänga upp tavlor", "smafix"]])("%s", (title, slug) => {
    expect(suggestCategories(title, categories)[0]?.slug).toBe(slug);
  });
  it("gissar inte utan träff", () => expect(suggestCategories("Något helt okänt", categories)).toEqual([]));
});

it("gör svenska ortnamn till adresser", () => expect(slugify("Åmål & Östra Ö")).toBe("amal-ostra-o"));
it("tolkar klockslag som svensk tid, vinter och sommar", () => {
  expect(stockholmTime("2027-01-15", "17:30")).toBe("2027-01-15T16:30:00.000Z");
  expect(stockholmTime("2027-07-15", "17:30")).toBe("2027-07-15T15:30:00.000Z");
  expect(stockholmTime("", "17:30")).toBeNull();
});
