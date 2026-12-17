/// <reference types="vitest/config" />
import { createLogger, defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { fileURLToPath } from "node:url";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// The Webex SDK pulls in Node-only packages. The SDK build itself maps "crypto" and "fs" to false
// for browsers. These warnings come from those packages and not from rustyex code.
const logger = createLogger();
const warn = logger.warn;
logger.warn = (msg, options) => {
  if (/externalized for browser compatibility/.test(msg) && /(jsonwebtoken|jwa|strtok3)/.test(msg)) return;
  warn(msg, options);
};

// The Webex SDK is optional. RUSTYEX_SDK=bundled keeps it in the bundle. A default build maps
// "virtual:rustyex-sdk" to the run time loader, so no SDK code reaches dist. The loader reads
// the file that the user installed. See docs/SDK.md.
const sdkBundled = process.env.RUSTYEX_SDK === "bundled";
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  define: { __RUSTYEX_SDK__: JSON.stringify(sdkBundled) },
  resolve: {
    alias: { "virtual:rustyex-sdk": here(sdkBundled ? "./src/lib/calls/sdk.ts" : "./src/lib/calls/sdkRuntime.ts") },
  },
  plugins: [
    svelte(),
    // The SDK needs these Node modules at runtime. "util" is the one a plain build lacked.
    nodePolyfills({
      include: ["util", "stream", "buffer", "events", "process", "url", "os", "querystring"],
      globals: { Buffer: true, global: true, process: true },
    }),
  ],
  customLogger: logger,
  // Pre-bundle the SDK at startup. Without this, the dev server finds it on the first call and reloads the page.
  optimizeDeps: { include: sdkBundled ? ["webex"] : [] },
  build: {
    // The SDK is one chunk of about 5.9 MB. It loads with import() when the app starts the call engine.
    chunkSizeWarningLimit: sdkBundled ? 6200 : 500,
    rolldownOptions: {
      onLog(level, log, handler) {
        const where = log.id ?? log.loc?.file ?? "";
        if ((log.code === "EVAL" || log.code === "COMMONJS_VARIABLE_IN_ESM") && where.includes("node_modules")) return;
        handler(level, log);
      },
    },
  },
  // Unit tests run in Node. Files end with .test.ts.
  test: { environment: "node", include: ["src/**/*.test.ts"], passWithNoTests: true },
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**", "**/target/**"] } },
});
