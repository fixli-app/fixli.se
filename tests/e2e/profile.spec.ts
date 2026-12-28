import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { admin, newcomer, person } from "./helpers";

const photo = (color: string) =>
  sharp({ create: { width: 1200, height: 900, channels: 3, background: color } }).withExif({ IFD0: { Copyright: "hemlig-exif" } }).jpeg().toBuffer();

test("introduktionen, profilbild med granskning och tidigare jobb", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await newcomer(browser, "Tyra");
  await page.goto("/valkommen");
  await page.getByRole("button", { name: "Fortsätt" }).click();
  await page.getByLabel("Välj profilbild").setInputFiles({ name: "jag.jpg", mimeType: "image/jpeg", buffer: await photo("#c95f50") });
  await expect(page.getByText("Bilden granskas.")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("combobox", { name: "Din ort" }).fill("Visby");
  await page.getByRole("option", { name: /^Visby/ }).first().click();
  await page.getByRole("button", { name: "Fortsätt" }).click();
  await expect(page.getByRole("heading", { name: "Vad vill du göra först?" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Jag vill hjälpa till/ })).toHaveAttribute("href", /plats=Visby.*typ=soker|typ=soker.*plats=Visby/);

  await page.goto("/konto");
  await expect(page.getByLabel("Ort")).toHaveValue("Visby");
  await page.getByLabel("Det här kan jag").fill("måla, snickra");
  await page.getByRole("checkbox", { name: "Lördag förmiddag" }).check({ force: true });
  await page.getByRole("button", { name: "Spara profil" }).click();
  await expect(page.getByText("Profilen är sparad.")).toBeVisible();
  await page.getByLabel("Välj bild på tidigare jobb").setInputFiles({ name: "altan.jpg", mimeType: "image/jpeg", buffer: await photo("#4c9ea0") });
  await page.getByLabel("Vad visar bilden?").fill("Altan i Visby");
  await page.getByRole("button", { name: "Spara bilden" }).click();
  await expect(page.getByRole("img", { name: "Altan i Visby" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("link", { name: "Så ser andra dig" }).click();
  await page.waitForURL("**/profil/**");
  await expect(page.getByText("snickra")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Brukar kunna" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tidigare jobb" })).toHaveCount(0);

  const boss = await admin(browser);
  await boss.goto("/admin/ko");
  for (const title of ["Tyra, profilbild", "Tyra, tidigare jobb"]) {
    const item = boss.getByRole("listitem").filter({ hasText: title }).first();
    await expect(item.getByRole("img")).toBeVisible();
    const before = await boss.getByText(title).count();
    await item.getByRole("button", { name: "Godkänn" }).click();
    await expect(boss.getByText(title)).toHaveCount(before - 1);
  }
  // Utan inloggning visas ingen profil. Inloggade ser de godkända bilderna.
  const stranger = await browser.newPage();
  await stranger.goto(page.url());
  await stranger.waitForURL("**/logga-in?till=**");
  const guest = await person(browser, "demo@fixli.se");
  await guest.goto(page.url());
  const avatar = guest.locator("header img[src*='/media/']").first();
  const file = await guest.request.get((await avatar.getAttribute("src"))!);
  expect((await sharp(await file.body()).metadata()).exif).toBeUndefined();
  await guest.getByRole("button", { name: /Altan i Visby/ }).click();
  await expect(guest.getByRole("dialog").getByRole("img", { name: "Altan i Visby" })).toBeVisible();
});

test("bilder och tidsförslag i chatten", async ({ browser }) => {
  test.setTimeout(120_000);
  const sender = await newcomer(browser, "Rut");
  await sender.goto("/sok?q=litet+f%C3%B6rr%C3%A5d");
  await sender.getByRole("article").first().getByRole("link").click();
  await sender.getByRole("button", { name: "Skriv ett meddelande" }).click();
  await sender.getByRole("dialog").getByLabel("Meddelande").fill("Hej, så här ser mina verktyg ut.");
  await sender.getByRole("button", { name: "Skicka", exact: true }).click();
  await sender.waitForURL("**/meddelanden/**");
  await sender.getByLabel("Välj bild att skicka").setInputFiles({ name: "verktyg.jpg", mimeType: "image/jpeg", buffer: await photo("#263238") });
  const image = sender.getByRole("img", { name: "Bild du har skickat" });
  await expect(image).toBeVisible({ timeout: 15_000 });
  const source = (await image.getAttribute("src"))!;

  const owner = await person(browser, "demo@fixli.se");
  await owner.goto(sender.url());
  await expect(owner.getByRole("img", { name: "Bild från Rut" })).toBeVisible();
  const outsider = await person(browser, "ali@example.com");
  expect((await outsider.request.get(source)).status()).toBe(404);
  const file = await owner.request.get(source);
  expect((await sharp(await file.body()).metadata()).exif).toBeUndefined();

  const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
  await owner.getByRole("button", { name: "Föreslå tid" }).click();
  await owner.getByLabel("Dag", { exact: true }).fill(tomorrow);
  await owner.getByLabel("Klockan").fill("17:30");
  await owner.getByLabel("Något att tänka på").fill("Porten är olåst");
  await owner.getByRole("button", { name: "Skicka förslag" }).click();
  await expect(owner.getByText("Du föreslog en tid.")).toBeVisible();

  await expect(sender.getByText("Haris föreslår en tid")).toBeVisible({ timeout: 15_000 });
  await expect(sender.getByRole("log")).toContainText("17:30");
  await sender.getByRole("button", { name: "Det passar" }).click();
  await expect(owner.getByText("Tiden är bestämd")).toBeVisible({ timeout: 15_000 });
  const link = (await owner.getByRole("link", { name: "Lägg i kalendern" }).getAttribute("href"))!;
  expect(await (await owner.request.get(link)).text()).toContain("BEGIN:VEVENT");
  expect((await outsider.request.get(link)).status()).toBe(404);
  await sender.getByRole("button", { name: "Avboka" }).click();
  await expect(owner.getByText("Tiden gäller inte längre")).toBeVisible({ timeout: 15_000 });

  await owner.getByRole("log").getByRole("button", { name: "Rapportera" }).first().click();
  await owner.getByText("Reklam eller spam").click();
  await owner.getByRole("button", { name: "Skicka rapport" }).click();
  await expect(owner.getByText("Tack. En av oss tittar på det")).toBeVisible();
});

test("spara annonser, även när man först måste logga in", async ({ page, browser }) => {
  await page.goto("/sok?plats=Ume%C3%A5");
  await page.getByRole("article").first().getByRole("button", { name: "Spara annonsen" }).click();
  await page.waitForURL("**/logga-in**");
  expect(new URL(page.url()).searchParams.get("till")).toBe("/sok?plats=Ume%C3%A5");

  const user = await newcomer(browser, "Siv");
  await user.goto("/sok?plats=Ume%C3%A5");
  const card = user.getByRole("article").first();
  const title = await card.getByRole("heading").innerText();
  const saved = user.waitForResponse((r) => r.request().method() === "POST");
  await card.getByRole("button", { name: "Spara annonsen" }).click();
  await expect(card.getByRole("button", { name: "Spara annonsen" })).toHaveAttribute("aria-pressed", "true");
  await saved;
  await user.goto("/sparade");
  await expect(user.getByRole("article")).toHaveCount(1);
  await expect(user.getByRole("article")).toContainText(title);
  const removed = user.waitForResponse((r) => r.request().method() === "POST");
  await user.getByRole("button", { name: "Spara annonsen" }).click();
  await removed;
  await user.reload();
  await expect(user.getByRole("heading", { name: "Inget sparat just nu" })).toBeVisible();
});

test("fråga samma hjälpare igen", async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await person(browser, "demo@fixli.se");
  await owner.goto("/meddelanden");
  await owner.getByRole("link", { name: /tvättmaskin/ }).first().click();
  await owner.getByRole("link", { name: "Fråga Johan igen" }).click();
  await expect(owner.getByText("frågar vi Johan direkt")).toBeVisible();
  await owner.getByRole("button", { name: "Publicera" }).click();
  await expect(owner.getByText("Vi har frågat Johan direkt.")).toBeVisible({ timeout: 15_000 });
  const helper = await person(browser, "johan@example.com");
  await helper.goto("/aviseringar");
  await helper.getByRole("link", { name: /Haris frågar dig igen/ }).first().click();
  await expect(helper.getByRole("heading", { name: "Bära upp en tvättmaskin" })).toBeVisible();
  await owner.goto("/mina-annonser");
  const row = owner.getByRole("listitem").filter({ hasText: "tvättmaskin" }).first();
  await row.getByRole("button", { name: "Ta bort" }).click();
  await row.getByRole("button", { name: "Ja, ta bort" }).click();
});

test("filter för egna bilder och verifierade konton", async ({ page }) => {
  await page.goto("/sok?plats=Stockholm&radie=5");
  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByText("Verifierade konton").click();
  await page.getByText("Annonser med egna bilder").click();
  await page.getByRole("button", { name: "Visa annonser" }).click();
  await expect(page).toHaveURL(/bild=1&konto=1/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("0 annonser");
  await page.getByRole("button", { name: "Ta bort Med egna bilder" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("34 annonser");
});
