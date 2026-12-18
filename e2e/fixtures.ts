import { test as base, expect, type Page } from "@playwright/test";

// Every test fails when the page throws. The demo app gets a fresh context, so tests share no state.
export const test = base.extend<{ demo: (query?: string) => Promise<Page>; errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await use(errors);
      expect(errors, "errors on the page").toEqual([]);
    },
    { auto: true },
  ],
  demo: async ({ page }, use) => {
    await use(async (query = "") => {
      await page.goto("/?demo" + query);
      await expect(page.getByRole("navigation", { name: "Room list" })).toBeVisible();
      return page;
    });
  },
});

export { expect };
