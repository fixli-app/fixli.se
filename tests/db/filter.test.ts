import { beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./harness";

let db: Db;
beforeAll(async () => {
  db = await createDb();
}, 120_000);

const level = async (text: string) =>
  (await db.admin("select private.text_level($1) as l", [text]))[0]!.l;

describe("innehållsfilter", () => {
  it.each([
    "Säljer kokain billigt",
    "k o k a i n finns",
    "k.o.k.a.i.n",
    "ko.kain hemkört",
    "K0KA1N",
    "kokaaaiiin",
    "kоkаin", // kyrilliskt о och а
    "ｋｏｋａｉｎ",
    "koka\u200Bin",
    "s-e-x",
    "s3x",
    "sexxx ikväll",
    "sex mot betalning",
    "Massage med happy ending",
    "Någon som kan slå ihjäl honom",
    "röka gräs ihop",
    "KNARK",
  ])("blockerar %s", async (text) => {
    expect(await level(text)).toBe("block");
  });

  it.each(["sex med mig", "Söker sex", "Har du vapen", "döda honom", "inga frågor, droger finns"])(
    "granskar %s",
    async (text) => {
      expect(await level(text)).toBe("review");
    },
  );

  it.each([
    "Knivslipning av köksknivar",
    "Behöver skjutsning till Arlanda",
    "Slå in paket till jul",
    "Gräsklippning och ogräsrensning",
    "Montera sex stolar och ett bord",
    "Kom klockan sex",
    "Vi är sex personer, ta med spikpistol",
    "Döda grenar ska bort från äppelträdet",
    "Byta kamrem på Ford Escort",
    "Höra av dig när du kan höja häcken",
    "Skjuta upp flytten en vecka",
    "Rökfritt hem, inga droger",
    "Behöver hjälp med 3 st 4x4 plankor, 500 kr/h, ring 070 123 45 67",
    "Storlek s, m eller l. A4 papper och e-post",
    "Poor English is fine, bring a book",
    "Massage av stel nacke",
    "Skotta snö och hacka is",
  ])("släpper igenom %s", async (text) => {
    expect(await level(text)).toBe("allow");
  });
});
