import { expect, test } from "@playwright/test";
import { newcomer, next, person } from "./helpers";

test("gäst publicerar, ändrar och tar bort utan konto", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const title = `Hämta en byrå ${Date.now() % 1_000_000}`;
  await page.goto("/skapa");
  await page.getByText("Jag söker hjälp").click();
  await page.getByLabel("Rubrik").fill(title);
  await next(page);
  await page.getByRole("radio", { name: "Flytt & Transport" }).check({ force: true });
  await next(page);
  await page.getByLabel("Beskrivning").fill("Byrån väger trettio kilo och ska köras två kilometer.");
  await next(page);
  await next(page);
  await page.getByLabel("Belopp").fill("300");
  await next(page);
  await next(page);
  await page.getByRole("combobox").fill("Kiruna");
  await page.getByRole("option", { name: /^Kiruna/ }).first().click();
  await next(page);
  await page.getByRole("checkbox", { name: "Telefon" }).check();
  await page.getByRole("textbox", { name: "Telefon" }).fill("070-174 06 50");
  await next(page);
  await page.getByLabel("Din e-post").fill(`gast${Date.now()}@example.com`);
  await page.getByRole("button", { name: "Skicka länk" }).click();
  await page.getByRole("link", { name: /Öppna länken/ }).click();
  await page.waitForURL("**/bekrafta/**");
  const confirm = page.url();
  await page.getByRole("button", { name: "Publicera annonsen" }).click();
  await expect(page.getByText("Annonsen är publicerad.")).toBeVisible();
  await page.waitForURL("**/hantera/**");
  const manage = page.url().split("?")[0]!;

  // Bekräftelselänken går bara att använda en gång.
  const again = await browser.newPage();
  await again.goto(confirm);
  await again.getByRole("button", { name: "Publicera annonsen" }).click();
  await expect(again.getByText("redan använts")).toBeVisible();

  await page.getByRole("link", { name: "Redigera" }).click();
  await page.getByRole("button", { name: "Ändra ersättning" }).click();
  await page.getByLabel("Belopp").fill("450");
  for (let i = 0; i < 4; i++) await next(page);
  await page.getByRole("button", { name: "Spara ändringar" }).click();
  await expect(page.getByRole("heading", { name: "Ändringarna är sparade" })).toBeVisible();
  await page.getByRole("link", { name: "Visa annonsen" }).click();
  await expect(page.getByRole("complementary")).toContainText("450 kr");
  await expect(page.getByText("Privatperson utan konto")).toBeVisible();
  const url = page.url();
  await page.goto(manage);
  await page.getByRole("button", { name: "Ta bort" }).click();
  await page.getByRole("button", { name: "Ja, ta bort" }).click();
  await expect(page.getByText("Annonsen är borttagen")).toBeVisible();
  expect((await again.goto(url))!.status()).toBe(410);
});

test("bevakning med ritat område ger avisering", async ({ browser }) => {
  test.setTimeout(120_000);
  const watcher = await newcomer(browser, "Ines");
  await watcher.goto("/bevakningar/ny?plats=Karlstad&lat=59.379&lng=13.503");
  await watcher.getByLabel("Namn").fill("Min stadsdel");
  await watcher.getByText("Rita på kartan").click();
  const map = watcher.locator(".maplibregl-canvas");
  await expect(map).toBeVisible();
  await watcher.waitForTimeout(3500);
  const box = (await map.boundingBox())!;
  // Kartan visar hela Sverige, så rutan täcker landet.
  for (const [x, y] of [[0.08, 0.04], [0.8, 0.04], [0.8, 0.88], [0.08, 0.88]] as const) {
    await map.click({ position: { x: box.width * x, y: box.height * y } });
    await watcher.waitForTimeout(400);
  }
  await expect(watcher.getByText("Området har 4 hörn.")).toBeVisible();
  await watcher.getByRole("button", { name: "Spara bevakning" }).click();
  await watcher.waitForURL("**/bevakningar");
  await expect(watcher.getByText("Ritat område")).toBeVisible();

  const owner = await person(browser, "demo@fixli.se");
  await owner.goto("/mina-annonser");
  await owner.getByRole("link", { name: "Gör om" }).first().click();
  await owner.getByRole("button", { name: "Publicera" }).click();
  await expect(owner.getByRole("heading", { name: "Annonsen är publicerad" })).toBeVisible();
  await watcher.goto("/aviseringar");
  await expect(watcher.getByText('som passar "Min stadsdel"')).toBeVisible();
  await owner.goto("/mina-annonser");
  await owner.getByRole("link", { name: "Skriv ut affisch" }).first().click();
  await expect(owner.getByRole("img", { name: "QR-kod till annonsen" })).toBeVisible();
});

test("landningssidor, sitemap och systemfiler svarar rätt", async ({ page, request }) => {
  await page.goto("/flytt-transport/stockholm");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Flytt & Transport i Stockholm");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/flytt-transport\/stockholm$/);
  expect((await page.goto("/finns-inte-alls"))!.status()).toBe(404);
  expect((await page.goto("/flytt-transport/atlantis"))!.status()).toBe(404);
  await page.goto("/orter/kiruna");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/Sitemap: \S+\/sitemap\.xml$/m);
  // Den enda adressen man behöver ge Google leder till alla delar.
  const index = await request.get("/sitemap.xml");
  expect(index.headers()["content-type"]).toContain("application/xml");
  const parts = [...(await index.text()).matchAll(/<sitemap><loc>([^<]+)<\/loc><\/sitemap>/g)].map((m) => new URL(m[1]!).pathname);
  expect(parts).toEqual(["/sitemap/0.xml", "/sitemap/1.xml"]);
  for (const part of parts) expect((await request.get(part)).status(), part).toBe(200);
  expect(robots).toContain("Disallow: /admin");
  const pages = await (await request.get("/sitemap/0.xml")).text();
  expect(pages).toContain("/flytt-transport/stockholm</loc>");
  expect(pages).not.toContain("/orter/kiruna<");
  const listings = await (await request.get("/sitemap/1.xml")).text();
  // På en ort utan grannannonser leder sidan ändå vidare till liknande uppdrag.
  await page.goto(new URL(/<loc>([^<]+\/uppdrag\/[^<]+\/visby\/[^<]+)</.exec(listings)![1]!).pathname);
  await expect(page.getByRole("heading", { name: /^Liknande annonser/ })).toBeVisible();
  const first = /<loc>([^<]+)<\/loc>/.exec(listings)![1]!;
  const share = await request.get(`/api/delning/${first.slice(-8)}`);
  expect(share.headers()["content-type"]).toBe("image/png");
  await page.goto(first);
  // Långa annonser får synas, och länkar till ortens och kategorins egna sidor.
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  for (const link of await page.getByRole("navigation", { name: "Brödsmulor" }).getByRole("link").all()) {
    expect((await request.get((await link.getAttribute("href"))!)).status()).toBe(200);
  }
  for (const json of await page.locator('script[type="application/ld+json"]').allTextContents()) {
    expect(["BreadcrumbList", "Service"]).toContain(JSON.parse(json)["@type"]);
  }

  const files: Record<string, RegExp> = {
    "/.well-known/security.txt": /^text\/plain; charset=utf-8$/, "/manifest.webmanifest": /manifest\+json/, "/favicon.ico": /icon/, "/icon.png": /png/, "/apple-icon.png": /png/,
    "/ikoner/192.png": /png/, "/ikoner/maskable-512.png": /png/, "/sw.js": /javascript/, "/offline.html": /html/, "/api/health": /json/,
  };
  for (const [path, type] of Object.entries(files)) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toMatch(type);
  }
  expect(await (await request.get("/security.txt")).text()).toMatch(/Expires: \d{4}-/);
  for (const path of ["/api/utskick", "/api/stadning", "/api/auth-mejl"]) expect((await request.post(path, { data: {} })).status(), path).toBe(401);
});

test("sidan om småjobb går att hitta för sökmotorer, och filmen finns", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Småjobb nära dig" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Småjobb nära dig");
  // Sökmotorer läser sidan från början, inte efter ett klick inifrån Fixli.
  await page.reload();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/smajobb$/);
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  const video = data["@graph"].find((item: { "@type": string }) => item["@type"] === "VideoObject");
  for (const [url, type] of [[video.contentUrl, "video/mp4"], [video.thumbnailUrl, "image/jpeg"], [await page.locator('meta[property="og:image"]').getAttribute("content"), "image/jpeg"]]) {
    const response = await request.get(new URL(url).pathname);
    expect(response.status(), url).toBe(200);
    expect(response.headers()["content-type"], url).toBe(type);
  }
  expect(await (await request.get("/sitemap/0.xml")).text()).toMatch(/\/smajobb<\/loc>[^]*?<video:content_loc>[^<]+fixli-film\.mp4/);
});
test("sidan om att tjäna extra går att hitta och leder till uppdrag och skatteregler", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Tjäna extra pengar" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tjäna extra pengar genom att hjälpa andra");
  // Sökmotorer läser sidan från början, inte efter ett klick inifrån Fixli.
  await page.reload();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/tjana-extra-pengar$/);
  const article = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)["@graph"][0];
  expect(article["@type"]).toBe("Article");
  expect((await request.get(new URL(article.image).pathname)).status()).toBe(200);
  expect(await (await request.get("/sitemap/0.xml")).text()).toContain("/tjana-extra-pengar</loc>");
  await page.getByRole("link", { name: "Hela guiden om skatt" }).click();
  // Småuppdrag åt andra är inkomst av tjänst, inte hobby.
  await expect(page.getByText("Det räknas inte som hobby")).toBeVisible();
  await page.getByRole("link", { name: "Så kommer du igång med Frilans Finans" }).click();
  await expect(page.getByRole("heading", { name: "Slipp pappersarbetet med Frilans Finans" })).toBeInViewport();
});
test("informationssidor, hjälp och kontakt fungerar utan cookies", async ({ page, context }) => {
  for (const path of ["om", "regler", "villkor", "integritet", "radera-uppgifter", "cookies", "tjana-pengar-lagligt", "tillganglighet", "sakerhetsbrister"]) {
    expect((await page.goto(`/${path}`))!.status(), path).toBe(200);
  }
  await page.goto("/hjalp?q=bilder");
  await expect(page.getByText("Varför syns inte mina bilder?")).toBeVisible();
  await page.goto("/kontakt");
  await page.getByLabel("Din e-post").fill("fraga@example.com");
  await page.getByLabel("Vad gäller det?").fill("En fråga om annonser");
  await page.getByLabel("Meddelande").fill("Går det att ha två annonser uppe samtidigt?");
  await page.getByRole("button", { name: "Skicka" }).click();
  await expect(page.getByText("Ditt ärendenummer är")).toBeVisible();
  await page.goto("/sok");
  expect(await context.cookies()).toEqual([]);
});

test("inga fel eller stoppade resurser i webbläsaren", async ({ page, browserName }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
  for (const path of ["/", "/sok?plats=Stockholm", "/skapa", "/flytt-transport", "/hjalp", "/logga-in"]) {
    await page.goto(path);
    await page.waitForTimeout(1500);
  }
  // Safari kallar det ett fel när kartan avbryter hämtningar som inte längre behövs.
  const cancelled = browserName === "webkit" ? /Worker failed to load|AJAXError: Load failed|^(Error|\w{2})$/ : /^$/;
  expect(problems.filter((text) => !cancelled.test(text))).toEqual([]);
});