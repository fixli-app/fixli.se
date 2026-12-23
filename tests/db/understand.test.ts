import { beforeAll, describe, expect, it } from "vitest";
import type { Category } from "../../src/lib/shared";
import { understand } from "../../src/lib/understand";
import { createDb } from "./harness";

let categories: Category[];
beforeAll(async () => {
  const db = await createDb();
  categories = (await db.admin("select id,parent_id,slug,name,description,keywords,image,requires_license from public.categories where active order by sort,id")) as unknown as Category[];
}, 60_000);

// Onsdag 23 december 2026.
const read = (text: string) => {
  const { category_id, ...rest } = understand(text, categories, "2026-12-23");
  return { ...rest, category: categories.find((c) => c.id === category_id)?.slug };
};

describe("från mening till annons", () => {
  it.each([
    ["Behöver hjälp att bära en soffa från tredje våningen i Örebro på lördag, 400 kr", { kind: "seek", title: "Bära en soffa från tredje våningen", category: "flytt-transport", price_type: "fixed", price_amount: 400, timing: "date", starts_on: "2026-12-26", place: "Örebro" }],
    ["Hej! Jag söker någon som kan klippa gräset varje vecka i Höganäs. Betalar 200 kr i timmen.", { title: "Klippa gräset", category: "tradgard-utemiljo", price_type: "hourly", price_amount: 200, timing: "recurring", recurrence: "Varje vecka", place: "Höganäs" }],
    ["Jag kan putsa fönster i Upplands Väsby, 600 kr", { kind: "offer", title: "Putsa fönster", category: "putsa-fonster", place: "Upplands Väsby" }],
    ["hjälp med matte två gånger i veckan i göteborg 250 kr/h", { title: "Matte", category: "laxhjalp-lektioner", price_type: "hourly", price_amount: 250, place: "Göteborg" }],
    ["Vi behöver hjälp med att flytta en trea den 14/3 i Malmö för ca 3 000 kr. Hiss finns.", { title: "Flytta en trea", price_amount: 3000, starts_on: "2027-03-14" }],
    ["Måla ett staket mot en god middag och hemkokt sylt", { title: "Måla ett staket", category: "maleri-tapetsering", price_type: "swap", swap_offer: "En god middag och hemkokt sylt" }],
    ["Passa två katter från 27 december till 2 januari i Lund", { title: "Passa två katter", starts_on: "2026-12-27", place: "Lund" }],
    ["Akut! Stopp i avloppet", { title: "Stopp i avloppet", category: "stopp-i-avlopp", timing: "asap", urgent: true }],
    ["Hjälp mig installera skrivaren idag tack", { title: "Installera skrivaren", starts_on: "2026-12-23" }],
    ["Städa på onsdag", { starts_on: "2026-12-30" }],
  ])("%s", (text, expected) => expect(read(text)).toMatchObject(expected));

  it("flyttar adress och telefonnummer ur den öppna texten", () => {
    const found = read("Montera ett skåp på Storgatan 12 i Lund imorgon för 350:-, ring mig på 070-174 06 99");
    expect(found).toMatchObject({ title: "Montera ett skåp", place: "Storgatan 12, Lund", phone: "070-174 06 99", price_amount: 350, starts_on: "2026-12-24" });
    expect(found.title + found.description).not.toMatch(/Storgatan|070|174/);
  });

  it("gissar inte det som inte står där", () => {
    expect(read("Sätta upp 3 tavlor i trappan på 4 meter")).toMatchObject({ price_amount: null, price_type: null, timing: null, place: "" });
    expect(read("Jag behöver hjälp")).toMatchObject({ title: "", category: undefined, description: "" });
  });
});
