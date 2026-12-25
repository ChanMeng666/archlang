import { defineConfig, devices } from "@playwright/test";

/**
 * The hosted MCP viewer in a real Chromium (card RM9.165): the page the built Worker serves, in a
 * sandboxed frame of a small MCP Apps host. The unit tests (`test/viewer-*.test.ts`) run it in jsdom,
 * which has no layout, no pointer capture, no selection by dragging and no secure contexts.
 *
 * PREREQUISITE: the built Worker, `dist/worker.js`, which bundles the core and the viewer page:
 *
 *     npm run build                   # the core, into dist/
 *     npm run mcp-worker:build:only   # the Worker and its viewer, into packages/mcp-worker/dist/
 *     npm run e2e:mcp-viewer
 *
 * There is no server: `e2e/host.ts` calls the Worker's own `fetch` and answers the browser's requests
 * from it, so no port is opened and nothing leaves the machine. CI runs this in the Playground E2E
 * Chromium job, which has the browser and the built core.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  // The `json` report is what scripts/playwright-flaky.mjs reads (as in playground/playwright.config.ts).
  reporter: process.env.CI
    ? [
        ["html", { open: "never" }],
        ["json", { outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT_NAME ?? "test-results/results.json" }],
        ["list"],
      ]
    : [["list"]],
  use: { trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
