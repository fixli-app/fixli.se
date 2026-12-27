import { expect, type Browser, type Page } from "@playwright/test";

export const PASSWORD = "demo-losenord";

export async function person(browser: Browser, email: string) {
  const page = await browser.newPage();
  await page.goto("/logga-in");
  await page.getByLabel("E-post").fill(email);
  await page.getByLabel("Lösenord").fill(PASSWORD);
  await page.locator("main").getByRole("button", { name: "Logga in" }).click();
  await page.waitForURL("**/konto");
  return page;
}

// Nya konton gör att testerna går att köra om mot samma demo.
export async function newcomer(browser: Browser, name: string) {
  const page = await browser.newPage();
  const email = `${name.toLowerCase()}${Date.now()}@example.com`;
  await page.goto("/skapa-konto");
  await page.getByLabel("Namn").fill(name);
  await page.getByLabel("E-post").fill(email);
  await page.getByLabel("Lösenord").fill(PASSWORD);
  await page.getByLabel("Jag är minst 18 år").check();
  await page.getByRole("button", { name: "Skapa konto" }).click();
  await page.waitForURL("**/valkommen");
  await page.goto("/skapa");
  return Object.assign(page, { email });
}

export async function staff(browser: Browser, email = "admin@fixli.se") {
  const page = await person(browser, email);
  await page.goto("/admin");
  // Första gången slås tvåstegsinloggning på, sedan räcker koden.
  const start = page.getByRole("button", { name: "Slå på tvåstegsinloggning" });
  const code = page.getByLabel("Kod från appen");
  await start.or(code).waitFor();
  if (await start.isVisible()) await start.click();
  await code.fill("123456");
  await page.getByRole("button", { name: "Bekräfta" }).click();
  await page.waitForURL("**/admin");
  return page;
}
export const admin = (browser: Browser) => staff(browser);

export const next = (page: Page) => page.getByRole("button", { name: "Fortsätt" }).click();

export async function publish(page: Page, title: string) {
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
