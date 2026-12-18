import { test, expect } from "@playwright/test";

// A fresh checkout has no vite cache. The first load optimizes the dependencies and reloads the page.
// The second load makes sure that the reload is over before the tests start.
test("warm up the dev server", async ({ page }) => {
  test.setTimeout(90_000);
  for (let i = 0; i < 2; i++) {
    await page.goto("/?demo");
    await expect(page.getByRole("log", { name: "Messages" })).toBeVisible({ timeout: 60_000 });
    await page.waitForLoadState("networkidle");
  }
});
