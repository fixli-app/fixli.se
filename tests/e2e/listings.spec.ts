import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, till = "") {
  await page.goto(`/logga-in${till && `?till=${till}`}`);
  await page.getByLabel("E-post").fill("demo@fixli.se");
  await page.getByLabel("Lösenord").fill("demo-losenord");
  await page.locator("main").getByRole("button", { name: "Logga in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/logga-in"));
}
const next = (page: Page) => page.getByRole("button", { name: "Fortsätt" }).click();

test("skapa, visa, kontakta och avsluta en annons", async ({ page, browser }) => {
  const title = `Bära ett piano ${Date.now() % 100000}`;
  await page.goto("/skapa");
  await page.getByText("Jag söker hjälp").click();
  await page.getByLabel("Rubrik").fill(title);
  await next(page);
  await page.getByRole("button", { name: "Flytt & Transport" }).click();
  await page.getByRole("button", { name: "Bärhjälp" }).click();
  await next(page);
  // Kontaktuppgifter får inte stå i texten som alla kan läsa.
  await page.getByLabel("Beskrivning").fill("Pianot ska bäras nedför trappan. Ring 070-174 06 99.");
  await next(page);
  await expect(page.locator("form [role=alert]")).toContainText("Ta bort telefonnummer");
  await page.getByLabel("Beskrivning").fill("Säljer kokain medan pianot bärs nedför trappan.");
  await next(page);
  await next(page);
  await page.getByLabel("Belopp").fill("900");
  await next(page);
  await next(page);
  await page.getByRole("combobox").fill("Storgatan 1 Örebro");
  await page.getByRole("option", { name: /Storgatan 1.*Örebro/ }).first().click();
  await next(page);
  await page.getByRole("checkbox", { name: "Telefon" }).check();
  await page.getByRole("textbox", { name: "Telefon" }).fill("070-174 06 99");
  await next(page);

  // Utkastet finns kvar när man skapat konto. Nytt konto, eftersom stoppade ord räknas per konto och dygn.
  await page.locator("main").getByRole("link", { name: "Skapa konto" }).click();
  await page.getByLabel("Namn").fill("Signe");
  await page.getByLabel("E-post").fill(`signe${Date.now()}@example.com`);
  await page.getByLabel("Lösenord").fill("ett-langt-losenord");
  await page.getByLabel("Jag är minst 18 år").check();
  await page.getByRole("button", { name: "Skapa konto" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  // Innehållsfiltret stoppar och leder till rätt steg.
  await page.getByRole("button", { name: "Publicera" }).click();
  await expect(page.locator("form [role=alert]")).toContainText("bryter mot våra regler");
  await page.getByLabel("Beskrivning").fill("Pianot ska bäras nedför en rak trappa. Vi behöver vara tre personer.");
  for (let i = 0; i < 6; i++) await next(page);
  await page.getByRole("button", { name: "Publicera" }).click();
  await expect(page.getByRole("heading", { name: "Annonsen är publicerad" })).toBeVisible();
  await page.getByRole("link", { name: "Visa annonsen" }).click();
  await page.waitForURL(/\/uppdrag\/barhjalp\/orebro\/bara-ett-piano/);
  const url = page.url();

  // Utloggad: sidan syns, men varken telefonnummer eller exakt adress finns i svaret.
  const guest = await browser.newPage();
  const html = await (await guest.goto(url))!.text();
  expect(html).toContain(title);
  expect(html).not.toMatch(/070-174 06 99|Storgatan|Signe/);
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText(`${title} i Örebro`);
  await expect(guest).toHaveTitle(`${title} i Örebro | Bärhjälp | Fixli`);
  await expect(guest.getByText("Privatperson i Örebro")).toBeVisible();
  // Kort text ska inte in i Google.
  await expect(guest.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(guest.getByRole("link", { name: "Logga in för att kontakta" })).toBeVisible();
  await guest.goto(`/sok?q=${encodeURIComponent(title)}`);
  await expect(guest.getByRole("heading", { name: "1 annons" })).toBeVisible();

  await page.goto("/mina-annonser");
  const row = page.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("button", { name: "Klart" }).click();
  await row.getByRole("button", { name: "Ja, det är klart" }).click();
  await expect(row.getByText("Klar", { exact: true })).toBeVisible();
  // Vem någon är ser bara den som är inloggad.
  await guest.goto("/profil/00000000-0000-0000-0000-000000000000");
  await guest.waitForURL("**/logga-in?till=**");

  // Avslutat: kvar som exempel som inte går att svara på, tills ägaren tar bort det.
  const ended = await guest.goto(url);
  expect(ended!.status()).toBe(200);
  expect(await ended!.text()).not.toMatch(/070-174 06 99|Storgatan|Signe/);
  await expect(guest.getByText("Avslutat", { exact: true }).first()).toBeVisible();
  await expect(guest.getByRole("link", { name: /Logga in för att kontakta/ })).toHaveCount(0);
  await expect(guest.getByRole("region", { name: "Liknande uppdrag som är lediga nu" }).getByRole("article").first()).toBeVisible();
  await expect(row.getByText("Visas som anonymt exempel")).toBeVisible();
  await row.getByRole("button", { name: "Ta bort" }).click();
  await row.getByRole("button", { name: "Ja, ta bort" }).click();
  await expect(row).toHaveCount(0);
  expect((await guest.goto(url))!.status()).toBe(410);
  await expect(guest.getByRole("heading", { name: "Den här annonsen är avslutad" })).toBeVisible();
});

test("inloggad ser kontaktuppgifter", async ({ page }) => {
  await signIn(page);
  await page.goto("/sok?q=soffa");
  await page.getByRole("article").first().getByRole("link").click();
  await page.getByRole("button", { name: "Visa kontaktuppgifter" }).click();
  await expect(page.getByRole("link", { name: /070-174 06/ })).toBeVisible();
});

test("kartan filtrerar och följer med", async ({ page }) => {
  await page.goto("/sok?plats=Stockholm&radie=5");
  const count = page.getByRole("heading", { level: 1 });
  await expect(count).toHaveText("34 annonser");
  const pins = page.locator(".maplibregl-marker button");
  await expect(pins.first()).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Erbjuder hjälp", exact: true }).click();
  await expect(page).toHaveURL(/typ=erbjuder/);
  await expect(count).not.toHaveText("34 annonser");

  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("dialog").getByText("Timpris").click();
  await page.getByRole("button", { name: "Visa annonser" }).click();
  await expect(page).toHaveURL(/ersattning=hourly/);
  await expect(page.getByRole("article").first()).toContainText("kr/tim");

  // Platserna slumpas, så ibland ligger alla annonser i grupper. Då zoomar man in först.
  const pin = page.locator(".maplibregl-marker button[aria-pressed]").first();
  for (let i = 0; i < 5 && !(await pin.isVisible()); i++) {
    await pins.first().click();
    await page.waitForTimeout(1200);
  }
  await pin.click();
  await expect(page.getByRole("button", { name: "Stäng" })).toBeVisible();

  const box = (await page.locator(".maplibregl-canvas").boundingBox())!;
  await page.mouse.move(box.x + 80, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 330, box.y + 380, { steps: 8 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Sök i det här området" }).click();
  await expect(page).toHaveURL(/omrade=/);
  await expect(page.getByRole("button", { name: "Ta bort Valt område på kartan" })).toBeVisible();
});

test.describe("på mobilen", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("listan går att söka, filtrera och bläddra i, och byta till kartan", async ({ page }) => {
    await page.goto("/sok");
    const views = page.getByRole("group", { name: "Visa som" });
    const map = page.locator(".maplibregl-canvas");
    await expect(map).toBeVisible({ timeout: 20_000 });
    await views.getByRole("button", { name: "Lista" }).click();
    await expect(page).toHaveURL(/vy=lista/);
    await expect(map).toHaveCount(0);

    await page.getByLabel("Sökord").fill("soffa");
    await page.getByLabel("Sökord").press("Enter");
    await expect(page).toHaveURL(/q=soffa.*vy=lista/);
    await expect(page.getByRole("article").first()).toContainText(/soffa/i);
    await page.goto("/sok?vy=lista");

    // Den som går tillbaka från en annons ska hamna där den var, även långt ner.
    await page.getByRole("button", { name: "Visa fler" }).click();
    const deep = page.getByRole("article").nth(45);
    await deep.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => scrollY);
    await deep.getByRole("link").click();
    await page.waitForURL(/\/(uppdrag|erbjuds)\//);
    await page.goBack();
    await expect(deep).toBeInViewport();
    expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThan(200);

    // Långt ner i listan finns knapparna kvar.
    await page.getByRole("button", { name: "Filter" }).last().click();
    await page.getByRole("dialog").getByText("Timpris").click();
    await page.getByRole("button", { name: "Visa annonser" }).click();
    await expect(page).toHaveURL(/ersattning=hourly.*vy=lista/);
    await expect(page.getByRole("article").first()).toContainText("kr/tim");
    await expect(page.getByRole("article").first()).toBeInViewport();
    await page.getByRole("article").nth(8).scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Visa karta" }).click();
    await expect(map).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/ersattning=hourly$/);
  });
});

test("ingen sida går att rulla i sidled", async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page);
  await page.goto("/sok");
  const listing = await page.getByRole("article").first().getByRole("link").getAttribute("href");
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 850 });
    for (const path of ["/", "/smajobb", "/tjana-extra-pengar", "/sok", "/sok?vy=lista", "/skapa", "/mina-annonser", "/konto", "/meddelanden", "/mina-intressen", "/aviseringar", "/sakerhet", "/sparade", "/valkommen", listing!]) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} i ${width} px`).toBeLessThanOrEqual(0);
    }
  }
});

test("inloggningen leder aldrig till en annan webbplats", async ({ page }) => {
  await signIn(page, "//example.com");
  await expect(page).toHaveURL("http://localhost:3001/konto");
});