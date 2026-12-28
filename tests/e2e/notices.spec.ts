import { expect, test } from "@playwright/test";

const ANDROID = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });

test("rutan om cookies visas en gång och leder till reglerna", async ({ page }) => {
  const notice = page.getByRole("region", { name: "Vi spårar dig inte" });
  await page.goto("/");
  await expect(notice).toBeVisible();
  await notice.getByRole("link", { name: "Om cookies" }).click();
  await page.waitForURL("**/cookies");
  await expect(page.getByText("fixli-cookies, fixli-app och fixli-besok")).toBeVisible();
  // Rutan ska inte täcka texten den hänvisar till.
  await expect(notice).toHaveCount(0);
  await page.goto("/hjalp");
  await notice.getByRole("button", { name: "Jag förstår" }).click();
  await expect(notice).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(notice).toHaveCount(0);
});

test.describe("på Android", () => {
  test.use({ userAgent: ANDROID });
  test("appen erbjuds först efter en stund, och ett nej gäller", async ({ page }) => {
    const offer = page.getByRole("region", { name: "Ha Fixli som app" }).filter({ has: page.getByRole("button", { name: "Inte nu" }) });
    await page.goto("/");
    await page.getByRole("button", { name: "Jag förstår" }).click();
    await expect(offer).toHaveCount(0);
    for (const [index, path] of ["/hjalp", "/om", "/regler", "/kontakt"].entries()) {
      await page.goto(path);
      // Besöket räknas när sidan har vaknat, inte när den har laddats.
      await expect.poll(() => page.evaluate(() => localStorage.getItem("fixli-besok"))).toBe(String(index + 2));
    }
    await expect(offer).toHaveCount(0);
    await page.goto("/");
    await expect(offer).toBeVisible();
    await offer.getByRole("button", { name: "Lägg till" }).click();
    const guide = page.getByRole("dialog", { name: "Lägg till Fixli som app" });
    await expect(guide.getByText("Tryck på de tre prickarna")).toBeVisible();
    await guide.getByRole("button", { name: "Stäng" }).click();
    await expect(offer).toHaveCount(0);
    await page.reload();
    await page.waitForTimeout(500);
    await expect(offer).toHaveCount(0);
  });

  test("knappen installerar direkt när webbläsaren kan", async ({ page }) => {
    await page.goto("/installera");
    await page.getByRole("button", { name: "Jag förstår" }).click();
    await page.evaluate(() => {
      const event = Object.assign(new Event("beforeinstallprompt"), { prompt: async () => { document.title = "Frågan visades"; }, userChoice: Promise.resolve({ outcome: "accepted" }) });
      window.dispatchEvent(event);
    });
    await page.getByRole("button", { name: "Installera nu" }).click();
    await expect(page).toHaveTitle("Frågan visades");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("på iPhone", () => {
  test.use({ userAgent: IPHONE });
  test("guiden visar rätt telefon och går att byta", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Jag förstår" }).click();
    await page.getByRole("button", { name: "Lägg till som app" }).click();
    const guide = page.getByRole("dialog", { name: "Lägg till Fixli som app" });
    await expect(guide.getByText("Tryck på dela-knappen")).toBeVisible();
    await guide.getByRole("button", { name: "Dator" }).click();
    await expect(guide.getByText("Öppna Fixli i Chrome eller Edge")).toBeVisible();
  });
});
