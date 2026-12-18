import { defineConfig } from "@playwright/test";
import { createServer } from "node:net";

// End-to-end smoke tests of demo mode. Playwright starts the vite dev server on a free port.
// Workers load this file again, so the port goes into the environment once.
async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

if (!process.env.RUSTYEX_E2E_PORT) process.env.RUSTYEX_E2E_PORT = String(await freePort());
const port = Number(process.env.RUSTYEX_E2E_PORT);
const baseURL = "http://127.0.0.1:" + port;

export default defineConfig({
  testDir: "e2e",
  timeout: 10_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    // The UI follows the system language. The tests read English text, so the browser runs in English.
    locale: "en-US",
    trace: "on-first-retry",
  },
  projects: [
    // The first page load lets vite optimize its dependencies. Vite then reloads the page once.
    { name: "warmup", testMatch: /warmup\.setup\.ts/ },
    // The real user agent stays, so the app and ControlOrMeta agree on the platform.
    { name: "chromium", use: { browserName: "chromium" }, dependencies: ["warmup"], testMatch: /\.spec\.ts/ },
  ],
  webServer: {
    // A running pnpm dev holds the vite lock of the project. The test server runs beside it.
    command: "pnpm exec vite --port " + port + " --strictPort --host 127.0.0.1 --bypass-lock",
    url: baseURL + "/?demo",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
