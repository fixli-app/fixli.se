import { expect, test } from "@playwright/test";
import { newcomer, person, publish } from "./helpers";

test("från svar till omdömen mellan två personer", async ({ browser }) => {
  test.setTimeout(240_000);
  const title = `Bära soffa ${Date.now() % 1_000_000}`;
  const note = `Jag har verktyg och kan på lördag. Nummer ${Date.now()}`;
  const owner = await newcomer(browser, "Harald");
  const url = await publish(owner, title);
  const helper = await newcomer(browser, "Vera");
  await helper.goto(url);
  await helper.getByRole("button", { name: "Jag kan hjälpa" }).click();
  await helper.getByLabel("Hälsning till Harald").fill(note);
  await helper.getByLabel("Ditt förslag").fill("1600");
  await helper.getByRole("button", { name: "Skicka", exact: true }).click();
  await expect(helper.getByText("Harald har fått ditt svar")).toBeVisible();

  // Ägaren jämför svaren och väljer Vera.
  await owner.goto("/aviseringar");
  await owner.getByRole("link", { name: /Någon är intresserad/ }).first().click();
  await owner.waitForURL("**/mina-annonser/**");
  const card = owner.getByRole("listitem").filter({ hasText: note });
  await expect(card).toContainText("1 600 kr".replace(" ", "\u00a0"));
  await card.getByRole("button", { name: "Välj Vera" }).click();
  await owner.waitForURL("**/meddelanden/**");

  const box = owner.getByRole("textbox", { name: "Meddelande" });
  await box.fill("Toppen, välkommen klockan tio!");
  await box.press("Enter");
  await expect(owner.getByRole("log")).toContainText("Toppen, välkommen klockan tio!");

  await helper.goto("/meddelanden");
  await helper.getByRole("link", { name: /Harald/ }).first().click();
  await expect(helper.getByRole("log")).toContainText("Toppen, välkommen klockan tio!");

  // Filtret gäller i chatten, och texten går inte förlorad.
  const reply = helper.getByRole("textbox", { name: "Meddelande" });
  await reply.fill("Har du k-n-a-r-k");
  await reply.press("Enter");
  await expect(helper.getByText("bryter mot våra regler")).toBeVisible();
  await expect(reply).toHaveValue("Har du k-n-a-r-k");

  await reply.fill("Perfekt! Kan du skicka 100 kr i förskott?");
  await helper.getByRole("button", { name: "Skicka", exact: true }).click();
  await expect(owner.getByText("försöker ofta lura dig")).toBeVisible({ timeout: 15_000 });

  // En utomstående kommer inte åt chatten.
  const outsider = await person(browser, "ali@example.com");
  expect((await outsider.goto(owner.url()))!.status()).toBe(404);

  // Uppdraget pågår: andra ser att det finns, men inte vad det gäller. De två ser allt.
  const nearby = "/sok?plats=%C3%96rebro&radie=10&typ=soker";
  await outsider.goto(nearby);
  const ongoing = outsider.getByRole("region", { name: /^Pågående/ });
  await expect(ongoing.getByText("Pågående", { exact: true }).first()).toBeVisible();
  await expect(ongoing.getByRole("link")).toHaveCount(0);
  expect(await outsider.content()).not.toContain(title);
  await outsider.goto(url);
  await expect(outsider.getByRole("heading", { level: 1 })).toHaveText("Någon är redan vald");
  expect(await outsider.locator("main").innerText()).not.toContain(title);
  for (const page of [owner, helper]) {
    const chat = page.url();
    // Chatten kan vara mitt i en uppdatering.
    await page.goto(nearby).catch(() => page.goto(nearby));
    await expect(page.getByRole("region", { name: /^Pågående/ })).toContainText(title);
    await page.goto(url);
    await expect(page.getByText("Bara ni som är med ser innehållet.")).toBeVisible();
    await page.goto(chat);
  }

  for (const page of [owner, helper]) {
    await page.reload();
    await page.getByRole("button", { name: "Markera som klart" }).click();
    await page.getByRole("button", { name: "Ja, det är klart" }).click();
    await expect(page.getByRole("button", { name: "Markera som klart" })).toHaveCount(0);
  }
  await expect(helper.getByRole("link", { name: "Lämna omdöme" })).toBeVisible();
  // Klart från båda håll: borta från kartan, kvar som anonymt exempel.
  expect((await outsider.goto(url))!.status()).toBe(200);
  await expect(outsider.getByText("Avslutat", { exact: true }).first()).toBeVisible();
  expect(await outsider.locator("main").innerText()).not.toMatch(/Harald|Vera/);
  await owner.goto(nearby);
  await expect(owner.getByText(title)).toHaveCount(0);
  await owner.goBack();
  for (const page of [owner, helper]) {
    await page.getByRole("link", { name: "Lämna omdöme" }).click();
    await page.getByText("5 av 5, Mycket bra").click({ force: true });
    await page.getByLabel("Berätta för andra").fill("Allt gick precis som vi sa.");
    await page.getByRole("button", { name: "Skicka omdöme" }).click();
    await expect(page.getByText("Tack för ditt omdöme")).toBeVisible();
  }
  await helper.goto("/konto");
  await helper.getByRole("link", { name: "Så ser andra dig" }).click();
  await expect(helper.getByRole("main")).toContainText("Allt gick precis som vi sa.");
});

test("blir det inget av syns uppdraget för alla igen", async ({ browser }) => {
  test.setTimeout(180_000);
  const title = `Bära bord ${Date.now() % 1_000_000}`;
  const owner = await newcomer(browser, "Ines");
  const url = await publish(owner, title);
  const helper = await newcomer(browser, "Nils");
  await helper.goto(url);
  await helper.getByRole("button", { name: "Jag kan hjälpa" }).click();
  await helper.getByLabel("Hälsning till Ines").fill("Jag kan komma i kväll.");
  await helper.getByRole("button", { name: "Skicka", exact: true }).click();
  await expect(helper.getByText("Ines har fått ditt svar")).toBeVisible();
  await owner.goto("/mina-annonser");
  await owner.getByRole("listitem").filter({ hasText: title }).getByRole("link", { name: /svar/ }).first().click();
  await owner.getByRole("button", { name: "Välj Nils" }).click();
  await owner.waitForURL("**/meddelanden/**");
  const guest = await browser.newPage();
  await guest.goto(url);
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText("Någon är redan vald");

  await owner.goto("/mina-annonser");
  const row = owner.getByRole("listitem").filter({ hasText: title });
  await expect(row).toContainText("Nils är vald");
  await expect(row.getByRole("button", { name: "Pausa" })).toHaveCount(0);
  await row.getByRole("button", { name: "Det blev inget av" }).click();
  await row.getByRole("button", { name: "Ja, det blir inget" }).click();
  await expect(row.getByRole("button", { name: "Pausa" })).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText(`${title} i Örebro`);
});

test("blockering stoppar chatten åt båda håll", async ({ browser }) => {
  const sender = await newcomer(browser, "Olle");
  await sender.goto("/sok?q=litet+f%C3%B6rr%C3%A5d");
  await sender.getByRole("article").first().getByRole("link").click();
  await sender.getByRole("button", { name: "Skriv ett meddelande" }).click();
  await sender.getByRole("dialog").getByLabel("Meddelande").fill("Hej, hur stort är förrådet?");
  await sender.getByRole("button", { name: "Skicka", exact: true }).click();
  await sender.waitForURL("**/meddelanden/**");
  const owner = await person(browser, "demo@fixli.se");
  await owner.goto(sender.url());
  await owner.getByRole("button", { name: "Fler val" }).click();
  await owner.getByRole("button", { name: "Blockera Olle" }).click();
  await expect(owner.getByText("Du har blockerat Olle.")).toBeVisible();
  await sender.reload();
  await expect(sender.getByText("Det går inte att skriva i den här chatten.")).toBeVisible();
});

test("profilen går att ändra och filtreras", async ({ browser }) => {
  const page = await newcomer(browser, "Lina");
  await page.goto("/konto");
  await page.getByLabel("Om mig").fill("Jag säljer kokain");
  await page.getByRole("button", { name: "Spara profil" }).click();
  await expect(page.getByText("bryter mot våra regler")).toBeVisible();
  await page.getByLabel("Om mig").fill("Gillar trädgård och har egen häcksax.");
  await page.getByRole("button", { name: "Spara profil" }).click();
  await expect(page.getByText("Profilen är sparad.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Om mig")).toHaveValue("Gillar trädgård och har egen häcksax.");
});
