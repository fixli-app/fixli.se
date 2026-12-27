import { expect, test, type APIRequestContext } from "@playwright/test";
import { admin, newcomer, person } from "./helpers";

type Mail = { to: string; subject: string; text: string };
const inbox = async (request: APIRequestContext, to: string) =>
  ((await (await request.get("http://127.0.0.1:54321/mejl?json")).json()) as Mail[]).filter((m) => m.to === to);
const link = (mail: Mail) => new URL(/http\S+/.exec(mail.text)![0]);

test("glömt lösenord via mejl, i en annan webbläsare", async ({ browser, request }) => {
  const user = await newcomer(browser, "Greta");
  const other = await browser.newPage();
  await other.goto("/glomt-losenord");
  await other.getByLabel("E-post").fill(user.email);
  await other.getByRole("button", { name: "Skicka länk" }).click();
  await expect(other.getByText("har vi skickat en länk dit")).toBeVisible();
  const [mail] = await inbox(request, user.email);
  expect(mail!.subject).toBe("Välj ett nytt lösenord på Fixli");

  const phone = await browser.newPage();
  await phone.goto(link(mail!).href);
  await phone.getByRole("button", { name: "Fortsätt" }).click();
  await phone.waitForURL("**/nytt-losenord");
  await phone.getByLabel("Nytt lösenord").fill("ett-helt-nytt-losenord");
  await phone.getByRole("button", { name: "Byt lösenord" }).click();
  await expect(phone.getByText("Lösenordet är bytt")).toBeVisible();

  await other.goto(link(mail!).href);
  await other.getByRole("button", { name: "Fortsätt" }).click();
  await expect(other.getByText("Länken fungerar inte längre.")).toBeVisible();
});

test("svar på en annons mejlas, och går att stänga av från mejlet", async ({ browser, request }) => {
  test.setTimeout(120_000);
  const owner = await newcomer(browser, "Hedda");
  await owner.goto(`/skapa?text=${encodeURIComponent("Bära en bokhylla i Örebro på lördag, 400 kr. Ring 070-174 06 99")}`);
  await expect(owner.getByText(/1 sak kvar/)).toBeVisible({ timeout: 15_000 });
  if (await owner.getByRole("heading", { name: "Var är det?" }).isVisible()) await owner.getByRole("button", { name: "Fortsätt" }).click();
  await owner.getByRole("checkbox", { name: "Telefon" }).check();
  await owner.getByRole("button", { name: "Fortsätt" }).click();
  await owner.getByRole("button", { name: "Publicera" }).click();
  await owner.getByRole("link", { name: "Visa annonsen" }).click();
  await owner.waitForURL("**/uppdrag/**");

  const helper = await person(browser, "johan@example.com");
  await helper.goto(owner.url());
  await helper.getByRole("button", { name: "Jag kan hjälpa" }).click();
  await helper.getByLabel("Hälsning till Hedda").fill("Jag kan komma på lördag förmiddag.");
  await helper.getByRole("button", { name: "Skicka", exact: true }).click();

  await expect.poll(async () => (await inbox(request, owner.email)).map((m) => m.subject), { timeout: 20_000 }).toEqual(["Någon är intresserad"]);
  const [mail] = await inbox(request, owner.email);
  await owner.goto(link(mail!).href);
  await expect(owner.getByText("Jag kan komma på lördag förmiddag.")).toBeVisible();

  await owner.goto("/bevakningar");
  await owner.getByRole("button", { name: "Stäng av mejl" }).click();
  await expect(owner.getByRole("button", { name: "Slå på mejl" })).toBeVisible();
});

test("admin ser om mejlen fungerar och får veta om nya ärenden", async ({ browser, request, page }) => {
  await page.goto("/kontakt");
  await page.getByLabel("Din e-post").fill("undrar@example.com");
  await page.getByLabel("Vad gäller det?").fill("Fråga om mejl");
  await page.getByLabel("Meddelande").fill("Kommer det fram något till er?");
  await page.getByRole("button", { name: "Skicka" }).click();
  await expect(page.getByText("Vi har skickat en kopia till din e-post.")).toBeVisible();
  await expect.poll(async () => (await inbox(request, "admin@fixli.se")).some((m) => m.text.includes("Fråga om mejl")), { timeout: 20_000 }).toBe(true);

  const boss = await admin(browser);
  await boss.goto("/admin/mejl");
  await boss.getByRole("button", { name: "Skicka provmejl till mig" }).click();
  await expect(boss.getByText("Skickat till admin@fixli.se.")).toBeVisible();
  await expect(boss.getByLabel("Behöver åtgärdas")).toHaveCount(0);

  await boss.getByRole("button", { name: "Skicka provlarm" }).click();
  await expect(boss.getByText("Provlarmet är på väg till info@fixli.se.")).toBeVisible();
  await expect.poll(async () => (await inbox(request, "info@fixli.se")).some((m) => m.subject === "Provlarm från Fixli"), { timeout: 20_000 }).toBe(true);
});

test("en krasch i webbläsaren mejlas en gång, utan personuppgifter", async ({ page, request }) => {
  const name = Math.random().toString(36).replace(/[^a-z]/g, "");
  const secret = "a1".repeat(16);
  await page.goto("/hjalp");
  for (let i = 0; i < 2; i++) {
    const status = await page.evaluate(async ([text, path]) => (await fetch("/api/krasch", { method: "POST", body: JSON.stringify({ path, message: text }) })).status,
      [`TypeError: ${name} för anna@example.com på 070-174 06 05`, `/hantera/${secret}`]);
    expect(status).toBe(204);
  }
  const mine = async () => (await inbox(request, "info@fixli.se")).filter((m) => m.text.includes(name));
  await expect.poll(async () => (await mine()).length, { timeout: 20_000 }).toBe(1);
  await page.waitForTimeout(2000);
  const [mail, ...more] = await mine();
  expect(more).toEqual([]);
  expect(mail!.subject).toBe("Fel på Fixli: /hantera");
  for (const hidden of ["anna@example.com", "070-174", secret]) expect(mail!.text).not.toContain(hidden);
  // Andra webbplatser och program släpps inte in.
  expect((await request.post("/api/krasch", { data: { path: "/", message: "x" } })).status()).toBe(403);
});