import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

async function viaGoogle(page: Page, email: string, name = "Vera Lind") {
  await page.getByRole("link", { name: "Fortsätt med Google" }).click();
  await page.getByLabel("Namn").fill(name);
  await page.getByLabel("E-post").fill(email);
  await page.getByRole("button", { name: "Fortsätt" }).click();
}

test("skapa konto med Google, bekräfta ålder och logga in igen", async ({ browser }) => {
  const email = `vera${Date.now()}@example.com`;
  const page = await browser.newPage();
  await page.goto("/skapa-konto");
  await viaGoogle(page, email);
  await page.waitForURL("**/slutfor**");
  await expect(page.getByLabel("Namn")).toHaveValue("Vera");

  // Det sista steget går inte att hoppa över.
  for (const path of ["/", "/skapa", "/konto"]) {
    await page.goto(path);
    await page.waitForURL("**/slutfor**");
  }
  await page.getByLabel("Jag är minst 18 år").check();
  await page.getByRole("button", { name: "Klar" }).click();
  await page.waitForURL("**/konto");
  await expect(page.getByRole("heading", { name: "Hej Vera" })).toBeVisible();
  await page.goto("/sakerhet");
  await expect(page.getByText("Kontot är kopplat till Google.")).toBeVisible();
  await expect(page.getByLabel("Nuvarande lösenord")).toHaveCount(0);

  const again = await browser.newPage();
  await again.goto("/logga-in?till=/sparade");
  await viaGoogle(again, email);
  await again.waitForURL("**/sparade");
});

test("utkastet följer med när man skapar konto med Google", async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto(`/skapa?text=${encodeURIComponent("Bära en byrå i Örebro på lördag, 400 kr. Ring 070-174 06 99")}`);
  await expect(page.getByText(/1 sak kvar/)).toBeVisible({ timeout: 15_000 });
  await page.goto("/logga-in?till=/skapa");
  await viaGoogle(page, `utkast${Date.now()}@example.com`);
  await page.waitForURL("**/slutfor**");
  await page.getByLabel("Jag är minst 18 år").check();
  await page.getByRole("button", { name: "Klar" }).click();
  await page.waitForURL("**/skapa");
  await expect(page.getByText(/1 sak kvar/)).toBeVisible();
});

test("samma e-post ger samma konto, och avbrott förklaras", async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto("/logga-in?till=/sparade");
  await page.getByRole("link", { name: "Fortsätt med Microsoft" }).click();
  await page.getByRole("button", { name: "Avbryt" }).click();
  await expect(page.getByText("Inloggningen avbröts.")).toBeVisible();
  await page.getByRole("link", { name: "Fortsätt med Facebook" }).click();
  await page.getByLabel("E-post").fill("");
  await page.getByRole("button", { name: "Fortsätt" }).click();
  await expect(page.getByText("Vi fick ingen e-postadress därifrån")).toBeVisible();
  await viaGoogle(page, "karin@example.com");
  await page.waitForURL("**/sparade");
  await page.goto("/konto");
  await expect(page.getByRole("heading", { name: "Hej Karin" })).toBeVisible();
  // Lösenordet fungerar fortfarande.
  await expect((await person(browser, "karin@example.com")).getByRole("heading", { name: "Hej Karin" })).toBeVisible();
});

test("startlänken släpper bara igenom påslagna tjänster och egna adresser", async ({ request }) => {
  const off = await request.get("/auth/start?med=apple", { maxRedirects: 0 });
  expect(off.headers().location).toContain("/logga-in?fel=tjanst");
  const evil = await request.get(`/auth/start?med=google&till=${encodeURIComponent("https://ond.example")}`, { maxRedirects: 0 });
  expect(evil.status()).toBe(303);
  expect(evil.headers().location).not.toContain("ond.example");
});