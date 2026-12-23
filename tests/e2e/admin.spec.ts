import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { admin, newcomer, next, PASSWORD, person, staff } from "./helpers";

test("bilder rensas, granskas och visas först efter godkännande", async ({ browser }) => {
  test.setTimeout(120_000);
  const title = `Måla ett staket ${Date.now() % 1_000_000}`;
  const photo = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#3a7d6b" } })
    .withExif({ IFD0: { Copyright: "hemlig-exif" } }).jpeg().toBuffer();
  const page = await newcomer(browser, "Maja");
  await page.getByText("Jag söker hjälp").click();
  await page.getByLabel("Rubrik").fill(title);
  await next(page);
  await page.getByRole("radio", { name: "Måleri & Tapetsering" }).check({ force: true });
  await next(page);
  await page.getByLabel("Beskrivning").fill("Staketet är tolv meter långt och behöver två lager.");
  await next(page);
  await page.getByLabel("Välj bilder").setInputFiles([
    { name: "staket.jpg", mimeType: "image/jpeg", buffer: photo },
    { name: "lurig.jpg", mimeType: "image/jpeg", buffer: Buffer.from("<script>alert(1)</script>") },
  ]);
  await expect(page.getByText("En fil gick inte att läsa som bild.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Bild 1" })).toBeVisible();
  await next(page);
  await page.getByLabel("Belopp").fill("1500");
  await next(page);
  await next(page);
  await page.getByRole("combobox").fill("Visby");
  await page.getByRole("option", { name: /^Visby/ }).first().click();
  await next(page);
  await page.getByRole("checkbox", { name: "E-post" }).check();
  await page.getByRole("textbox", { name: "E-post" }).fill("maja@example.com");
  await next(page);
  await page.getByRole("button", { name: "Publicera" }).click();
  await expect(page.getByText("Bilderna granskas först")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Visa annonsen" }).click();
  await expect(page.getByText("Dina bilder granskas")).toBeVisible();
  const url = page.url();

  const guest = await browser.newPage();
  await guest.goto(url);
  await expect(guest.getByText("Bilden visar kategorin")).toBeVisible();

  const boss = await admin(browser);
  await boss.goto("/admin/ko");
  const item = boss.getByRole("listitem").filter({ hasText: title });
  const source = await item.getByRole("img").getAttribute("src");
  expect((await guest.request.get(source!)).status()).toBe(404);
  const file = await (await boss.request.get(source!)).body();
  const meta = await sharp(file).metadata();
  expect(meta).toMatchObject({ format: "webp", width: 1600 });
  expect(meta.exif).toBeUndefined();
  await item.getByRole("button", { name: "Godkänn" }).click();
  await expect(item).toHaveCount(0);

  await guest.reload();
  await guest.getByRole("button", { name: /^Visa / }).first().click();
  await expect(guest.getByRole("dialog").getByRole("img")).toBeVisible();
});

async function publish(page: Page, title: string) {
  await page.goto(`/skapa?text=${encodeURIComponent(`${title} i Örebro på lördag, 400 kr. Ring 070-174 06 99`)}`);
  await expect(page.getByText(/1 sak kvar/)).toBeVisible({ timeout: 15_000 });
  if (await page.getByRole("heading", { name: "Var är det?" }).isVisible()) await next(page);
  await page.getByRole("checkbox", { name: "Telefon" }).check();
  await next(page);
  await page.getByRole("button", { name: "Publicera" }).click();
  await page.getByRole("link", { name: "Visa annonsen" }).click();
  await page.waitForURL("**/uppdrag/**");
  return page.url();
}

test("rapport, borttagning, överklagan och admins överblick", async ({ browser }) => {
  test.setTimeout(240_000);
  const seller = await newcomer(browser, "Siri");
  const title = `Bära byrå ${Date.now() % 1_000_000}`;
  const url = await publish(seller, title);

  // Någon rapporterar och väljer varför.
  const reporter = await newcomer(browser, "Ture");
  await reporter.goto(url);
  await reporter.getByRole("button", { name: "Rapportera" }).click();
  await reporter.getByText("Bedrägeri eller förskott").click();
  await reporter.getByLabel("Berätta mer, om du vill").fill("Ville ha betalt i förväg.");
  await reporter.getByRole("button", { name: "Skicka rapport" }).click();
  await expect(reporter.getByText("Tack. En av oss tittar på det")).toBeVisible();
  await expect(reporter.getByRole("region", { name: "Moderering" })).toHaveCount(0);

  // En moderator ser rapporten och tar bort annonsen, men kommer inte åt det som bara är för admin.
  const mod = await staff(browser, "moderator@fixli.se");
  await expect(mod.getByRole("heading", { name: "Moderatorpanel" })).toBeVisible();
  await expect(mod.getByRole("link", { name: "Logg", exact: true })).toHaveCount(0);
  for (const path of ["logg", "ord", "kategorier", "installningar"]) expect((await mod.goto(`/admin/${path}`))!.status(), path).toBe(404);
  await mod.goto("/admin/anvandare");
  await expect(mod.getByText("@example.com")).toHaveCount(0);
  await mod.goto("/admin/ko");
  const item = mod.getByRole("listitem").filter({ has: mod.getByRole("heading", { name: title }) });
  await expect(item).toContainText("Bedrägeri");
  await expect(item).toContainText("Ville ha betalt i förväg.");
  await item.getByRole("button", { name: "Ta bort annonsen" }).click();
  await item.getByLabel(/^Motivering/).fill("Annonsen ber om betalning i förskott.");
  await item.getByRole("button", { name: "Ta bort annonsen" }).click();
  await expect(item).toHaveCount(0);
  expect((await reporter.goto(url))!.status()).toBe(410);
  await reporter.goto("/aviseringar");
  await expect(reporter.getByText("Vi har granskat det du rapporterade och åtgärdat det.")).toBeVisible();

  // Ägaren ser varför och överklagar.
  await seller.goto("/mina-annonser");
  await expect(seller.getByText("Annonsen ber om betalning i förskott.")).toBeVisible();
  await seller.getByRole("link", { name: "Läs mer och överklaga" }).click();
  await seller.getByLabel("Din överklagan").fill("Det var ett missförstånd, jag vill inte ha något i förväg.");
  await seller.getByRole("button", { name: "Skicka överklagan" }).click();
  await expect(seller.getByText("Vi har fått din överklagan")).toBeVisible();

  // Moderatorn får inte pröva sitt eget beslut. Admin ser vem som fattade det och ändrar.
  await mod.goto("/admin/ko");
  await expect(mod.getByRole("listitem").filter({ hasText: "Det var ett missförstånd" })).toContainText("Du fattade beslutet");
  const boss = await admin(browser);
  await boss.goto("/admin/ko");
  const appeal = boss.getByRole("listitem").filter({ hasText: "Det var ett missförstånd" });
  await expect(appeal).toContainText("av Moa");
  await appeal.getByLabel(/^Svar/).fill("Du har rätt, annonsen är tillbaka.");
  await appeal.getByRole("button", { name: "Ge rätt och återställ" }).click();
  await expect(appeal).toHaveCount(0);
  expect((await reporter.goto(url))!.status()).toBe(200);
  await seller.reload();
  await expect(seller.getByRole("heading", { name: "Du fick rätt" })).toBeVisible();

  // Loggen visar vad moderatorn har gjort.
  await boss.goto("/admin/anvandare");
  await boss.getByRole("link", { name: "Se allt Moa har gjort" }).click();
  await expect(boss.getByRole("listitem").filter({ hasText: title }).first()).toContainText(`Moa tog bort annons: ${title}`);
});

test("admin stänger av, personen får veta det, överklagar och återställs", async ({ browser }) => {
  test.setTimeout(180_000);
  const user = await newcomer(browser, "Nils");
  const url = await publish(user, `Bära hylla ${Date.now() % 1_000_000}`);
  const boss = await admin(browser);
  // Verktygen finns direkt på annonsen.
  await boss.goto(url);
  await boss.getByRole("button", { name: "Stäng av kontot" }).click();
  await boss.getByRole("button", { name: "Stäng av kontot" }).click();
  await expect(boss.getByRole("heading", { name: "Den här annonsen är avslutad" }).or(boss.getByRole("heading", { name: "Sidan finns inte" }))).toBeVisible();

  await user.goto("/");
  await expect(user.getByText("Ditt konto är avstängt.")).toBeVisible();
  await user.getByRole("link", { name: "Läs varför och överklaga" }).click();
  await user.getByLabel("Din överklagan").fill("Jag har inte gjort något av det här, titta gärna igen.");
  await user.getByRole("button", { name: "Skicka överklagan" }).click();
  await expect(user.getByText("Vi har fått din överklagan")).toBeVisible();

  await boss.goto("/admin/ko");
  const appeal = boss.getByRole("listitem").filter({ hasText: "titta gärna igen" });
  await appeal.getByLabel(/^Svar/).fill("Du har rätt, det blev fel.");
  await appeal.getByRole("button", { name: "Ge rätt och återställ" }).click();
  await expect(appeal).toHaveCount(0);
  await user.reload();
  await expect(user.getByText("Du har rätt, det blev fel.")).toBeVisible();
  await expect(user.getByText("Ditt konto är avstängt.")).toHaveCount(0);
  expect((await user.goto(url))!.status()).toBe(200);
});

test("admin gör någon till moderator och tar tillbaka rollen", async ({ browser }) => {
  test.setTimeout(120_000);
  const user = await newcomer(browser, "Vilma");
  const boss = await admin(browser);
  await boss.goto(`/admin/anvandare?q=${encodeURIComponent(user.email)}`);
  await boss.getByRole("button", { name: "Gör till moderator" }).click();
  await boss.getByRole("button", { name: "Ja, gör till moderator" }).click();
  await expect(boss.getByText("Moderator", { exact: true })).toBeVisible();
  await user.goto("/aviseringar");
  await expect(user.getByText("Du är nu moderator")).toBeVisible();
  await user.goto("/admin");
  await user.getByRole("button", { name: "Slå på tvåstegsinloggning" }).click();
  await user.getByLabel("Kod från appen").fill("123456");
  await user.getByRole("button", { name: "Bekräfta" }).click();
  await expect(user.getByRole("heading", { name: "Moderatorpanel" })).toBeVisible();
  await boss.getByRole("button", { name: "Ta bort som moderator" }).click();
  await boss.getByRole("button", { name: "Ta bort rollen" }).click();
  await expect(boss.getByText("Moderator", { exact: true })).toHaveCount(0);
  expect((await user.goto("/admin"))!.status()).toBe(404);
});

test("utan konto går det att rapportera, och att överklaga sin egen annons", async ({ browser }) => {
  test.setTimeout(180_000);
  const guest = await browser.newPage();
  const title = `Bära bänk ${Date.now() % 1_000_000}`;
  await guest.goto(`/skapa?text=${encodeURIComponent(`${title} i Örebro på lördag, 400 kr. Ring 070-174 06 99`)}`);
  await expect(guest.getByText(/1 sak kvar/)).toBeVisible({ timeout: 15_000 });
  if (await guest.getByRole("heading", { name: "Var är det?" }).isVisible()) await next(guest);
  await guest.getByRole("checkbox", { name: "Telefon" }).check();
  await next(guest);
  await guest.getByLabel("Din e-post").fill(`gast${Date.now()}@example.com`);
  await guest.getByRole("button", { name: "Skicka länk" }).click();
  await guest.getByRole("link", { name: /Öppna länken/ }).click();
  await guest.getByRole("button", { name: "Publicera annonsen" }).click();
  await guest.waitForURL("**/hantera/**");
  const manage = guest.url();
  await guest.getByRole("link", { name: "Visa annonsen" }).click();
  await guest.waitForURL("**/uppdrag/**");

  const visitor = await browser.newPage();
  await visitor.goto(guest.url());
  await visitor.getByRole("link", { name: "Rapportera" }).click();
  await visitor.getByLabel("Din e-post").fill("besokare@example.com");
  await visitor.getByLabel("Vad är fel?").selectOption({ label: "Reklam eller spam" });
  await visitor.getByLabel("Berätta mer").fill("Det här verkar vara ett företag.");
  await visitor.getByRole("button", { name: "Skicka" }).click();
  await expect(visitor.getByText("Tack, vi har fått ditt ärende")).toBeVisible();

  const boss = await admin(browser);
  await boss.goto("/admin/arenden");
  await expect(boss.getByRole("listitem").filter({ hasText: guest.url() })).toContainText("Rapport: Reklam eller spam");
  await boss.goto(guest.url());
  await boss.getByRole("button", { name: "Ta bort annonsen" }).click();
  await boss.getByRole("button", { name: "Ta bort annonsen" }).click();
  await boss.waitForTimeout(1500);
  await guest.goto(manage);
  await expect(guest.getByText("Annonsen är borttagen av Fixli")).toBeVisible();
  await guest.getByLabel("Din överklagan").fill("Jag är privatperson och har inget företag.");
  await guest.getByRole("button", { name: "Skicka överklagan" }).click();
  await expect(guest.getByText("Vi har fått din överklagan")).toBeVisible();
});
test("adminpanelen finns inte för andra, och nya ord gäller direkt", async ({ browser }) => {
  const visitor = await person(browser, "demo@fixli.se");
  expect((await visitor.goto("/admin"))!.status()).toBe(404);
  const boss = await admin(browser);
  for (const path of ["annonser", "kategorier", "installningar", "logg"]) expect((await boss.goto(`/admin/${path}`))!.status(), path).toBe(200);
  await boss.goto("/admin/ord");
  const word = `testord${Date.now()}`.replace(/\d/g, (d) => "abcdefghij"[Number(d)]!);
  await boss.getByLabel("Ord eller fras").fill(word);
  await boss.getByRole("button", { name: "Lägg till" }).click();
  await expect(boss.getByLabel("Ord eller fras")).toHaveValue("");
  await boss.getByLabel("Text att prova").fill(`Hej ${word} hej`);
  await boss.getByRole("button", { name: "Prova" }).click();
  await expect(boss.getByText("Stoppas", { exact: true })).toBeVisible();
});

test("byta lösenord, hämta data och radera konto", async ({ browser }) => {
  const page = await newcomer(browser, "Otto");
  await page.goto("/sakerhet");
  await page.getByLabel("Nuvarande lösenord").fill("fel-losenord");
  await page.getByLabel("Nytt lösenord").fill("ett-helt-nytt-losenord");
  await page.getByRole("button", { name: "Byt lösenord" }).click();
  await expect(page.getByText("stämmer inte")).toBeVisible();
  await page.getByLabel("Nuvarande lösenord").fill(PASSWORD);
  await page.getByRole("button", { name: "Byt lösenord" }).click();
  await expect(page.getByText("Lösenordet är bytt")).toBeVisible();
  const data = await (await page.request.get("/api/mina-data")).json();
  expect(data.account.email).toBe(page.email);
  await page.getByRole("button", { name: "Radera mitt konto" }).click();
  await page.getByLabel("Skriv ordet radera").fill("radera");
  await page.getByRole("button", { name: "Radera för gott" }).click();
  await page.waitForURL((url) => url.search === "?konto=raderat");
  await expect(page.getByText("Ditt konto är raderat")).toBeVisible();
  await page.goto("/konto");
  await expect(page).toHaveURL(/logga-in/);
});
