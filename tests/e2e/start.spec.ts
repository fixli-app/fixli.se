import { expect, test, type Page } from "@playwright/test";
import { next, newcomer, person } from "./helpers";

test("en mening blir en publicerad annons", async ({ browser }) => {
  const page = await newcomer(browser, "Mira");
  await page.goto("/");
  const box = page.getByLabel("Berätta med egna ord");
  await box.fill("Bära en byrå från Storgatan 1 i Örebro på lördag, 400 kr. Ring 070-174 06 99");
  for (const fact of ["Flytt & Transport", "400 kr", "Storgatan 1, Örebro"]) await expect(page.locator("#forstatt")).toContainText(fact);
  await box.press("Enter");
  await page.waitForURL("**/skapa");

  // Platsen slås upp ur texten. Sedan återstår bara hur man når personen.
  await expect(page.getByText(/1 sak kvar/)).toBeVisible({ timeout: 15_000 });
  if (await page.getByRole("heading", { name: "Var är det?" }).isVisible()) await next(page);
  await page.getByRole("checkbox", { name: "Telefon" }).check();
  await expect(page.getByRole("textbox", { name: "Telefon" })).toHaveValue("070-174 06 99");
  await next(page);

  await expect(page.getByRole("heading", { name: "Bära en byrå", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Berätta lite mer/ }).click();
  const description = page.getByLabel("Beskrivning");
  expect(await description.inputValue()).not.toMatch(/070|Storgatan/);
  await description.fill("Byrån är i ek och väger ungefär 40 kilo. Vi är två som bär, och bilen står utanför porten.");
  await next(page);
  await page.getByRole("button", { name: "Publicera" }).click();
  await expect(page.getByRole("heading", { name: "Annonsen är publicerad" })).toBeVisible();
  await page.getByRole("link", { name: "Visa annonsen" }).click();
  await page.waitForURL(/\/uppdrag\/flytt-transport\/orebro\/bara-en-byra/);
  await expect(page.locator("main")).toContainText("400 kr");
});

// Så blir det på en telefon med långsamt nät: sidan syns och går att skriva i innan skripten är hämtade.
async function slowScripts(page: Page) {
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue().catch(() => undefined);
  });
}

test("det man skriver och skickar innan sidan laddat klart går inte förlorat", async ({ page }) => {
  await slowScripts(page);
  await page.goto("/", { waitUntil: "commit" });
  await page.getByLabel("Berätta med egna ord").fill("Bära en byrå i Örebro på lördag, 400 kr");
  await expect(page.locator("#forstatt")).toContainText("Flytt & Transport", { timeout: 20_000 });

  await page.goto("/glomt-losenord", { waitUntil: "commit" });
  await page.getByLabel("E-post").fill("finns.inte@example.com");
  await page.getByRole("button", { name: "Skicka länk" }).click();
  await expect(page.getByText("Om finns.inte@example.com har ett konto")).toBeVisible({ timeout: 20_000 });
  expect(new URL(page.url()).search).toBe("");
});

test("för kort text ger ett begripligt fel", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Skapa annons gratis" }).click();
  await expect(page.getByText("Berätta kort vad det gäller.")).toBeVisible();
});

test("prisläget visas när det finns tillräckligt med annonser", async ({ page }) => {
  await page.goto(`/skapa?text=${encodeURIComponent("Bära en soffa från tredje våningen")}`);
  await expect(page.getByRole("heading", { name: "Vad får den som hjälper dig?" })).toBeVisible();
  await expect(page.getByText(/De flesta liknande annonser ligger mellan/)).toBeVisible();
});

test("startsidan visar det som väntar och annonser på orten", async ({ browser }) => {
  const page = await person(browser, "demo@fixli.se");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Nytt i Örebro" })).toBeVisible();
  await page.getByRole("link", { name: /Erik föreslår en tid/ }).click();
  await page.waitForURL("**/meddelanden/**");
  await expect(page.getByRole("button", { name: "Det passar" })).toBeVisible();
});