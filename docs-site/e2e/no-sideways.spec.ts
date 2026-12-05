/**
 * NO PUBLISHED PAGE SCROLLS SIDEWAYS, AND A LONG CODE LINE SCROLLS INSIDE ITS COLUMN (card SR6.2).
 *
 * A four-space-indented code block reached the page as a bare `<pre><code>`, which no VitePress
 * style contains: on ADRs 0027–0029 a 390px phone scrolled the whole page sideways (497, 1042 and
 * 754px wide), and at 1440 a line ran under the "On this page" aside (ADR 0028's to x=1402, its
 * column ending at 1072). `docs-site/indented-code.mjs` now renders such a block as a fenced one,
 * whose `<pre>` is a horizontal scroll container; `test/docs-indented-code.test.ts` pins the rule.
 *
 * Two metrics, because each is blind where the other sees: at 390 the page's own `scrollWidth`,
 * and at 1440, where the text column is narrower than the viewport and an overrun paints under
 * the aside without widening the document, every `.vp-doc pre` whose content is wider than its
 * box must scroll (`overflow-x` not `visible`). Every page the site publishes is swept, derived
 * from sync-docs.mjs (`DOC_PAGES`), so a future page is covered the day it lands. Verified
 * non-vacuous on the build without the rule: the three ADRs fail both metrics.
 *
 * One navigation per page: it loads at 390, is measured, then the viewport widens to 1440 and it
 * is measured again. Nothing is measured before the page has settled (`settle` below): Vue has
 * hydrated, every live `arch` widget near the viewport has mounted, and the web fonts are in, so a
 * late layout change cannot race the measurement.
 *
 * Each test gets a fresh page, but every page of one worker opens in the same browser context, so
 * the site's hashed (immutable) assets load once per worker rather than once per page: a cold
 * context per page cost ~3.5 s a route locally, a warm one ~1 s. The pages only navigate and read,
 * so sharing the HTTP cache is all they share. The price: Playwright's per-test trace and
 * failure screenshot belong to its own `context` fixture and are not taken here, so each assertion
 * message carries the numbers instead.
 *
 * Own spec file so ci.yml can place its cost by measured seconds (gotchas: `--shard` splits by
 * count, not time). UNTAGGED: it measures the LOCAL build's layout.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, test as base, expect, type Page } from "@playwright/test";
import { DOC_PAGES, ROOT } from "./fixtures.js";

/** `page` from one context per worker (see above), made with the project's own options. */
const test = base.extend<{ page: Page }, { warmContext: BrowserContext }>({
  warmContext: [
    async ({ browser }, use, workerInfo) => {
      const { baseURL, userAgent, viewport, deviceScaleFactor, isMobile, hasTouch } = workerInfo.project.use;
      const context = await browser.newContext({ baseURL, userAgent, viewport, deviceScaleFactor, isMobile, hasTouch });
      await use(context);
      await context.close();
    },
    { scope: "worker" },
  ],
  page: async ({ warmContext }, use) => {
    const page = await warmContext.newPage();
    await use(page);
    await page.close();
  },
});

/**
 * Live widgets a page holds, read from its source: each `arch` fence that is not `static`, and
 * each explicit `<ArchLive>`. A page with many is heavy to load: /examples (~50) took 22–23 s for
 * its navigation alone in CI against Playwright's 30 s default (#1187's first run), and 48.9 s for
 * this whole test (two settles, each mounting the widgets the viewport reaches) on the second. A
 * fixed budget, as homepage-links.spec.ts's `SHEET_TEST_TIMEOUT_MS` for the same page, set near
 * twice the measured time rather than 60 s, which left 11 s of margin.
 */
const liveWidgets = (source: string | null): number => {
  if (!source) return 0;
  const text = readFileSync(join(ROOT, source), "utf8");
  const fences = text.split("\n").filter((l) => /^\s*```arch(\s|$)/.test(l) && !/\bstatic\b/.test(l)).length;
  return fences + (text.match(/<ArchLive\b/g) ?? []).length;
};
const HEAVY_WIDGETS = 10;
const HEAVY_TIMEOUT_MS = 90_000;

/**
 * How far outside the viewport a live widget hydrates (`hydrateOnVisible({ rootMargin })` in the
 * theme's `index.ts`, U11), read from the theme so the wait below follows it.
 */
const HYDRATE_MARGIN_PX = (() => {
  const theme = readFileSync(join(ROOT, "docs-site", ".vitepress", "theme", "index.ts"), "utf8");
  const m = /hydrateOnVisible\(\{ rootMargin: "(\d+)px" \}\)/.exec(theme);
  if (!m)
    throw new Error('theme/index.ts no longer hydrates <ArchLive> with hydrateOnVisible({ rootMargin: "<n>px" })');
  return Number(m[1]);
})();

/**
 * Wait until nothing near the viewport can still move the layout: the Vue app has hydrated, every
 * live widget within its hydration margin has swapped its fallback for the editor, and the web
 * fonts are in. A widget further down stays its server-rendered fallback (a highlighted `<pre>`)
 * until a reader scrolls to it, and is measured as that; the mounted widget's own layout is
 * archlive.spec.ts's.
 */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction((margin) => {
    const app = document.getElementById("app") as (HTMLElement & { __vue_app__?: unknown }) | null;
    if (!app?.__vue_app__) return false;
    const reach = window.innerHeight + margin;
    return [...document.querySelectorAll(".archlive-fallback")].every((el) => el.getBoundingClientRect().top > reach);
  }, HYDRATE_MARGIN_PX);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** Page overflow, and every code block whose content overruns its box without scrolling. */
const sideways = () => {
  const de = document.documentElement;
  const escaped = [...document.querySelectorAll<HTMLElement>(".vp-doc pre")]
    .filter((pre) => pre.scrollWidth > pre.clientWidth + 1 && getComputedStyle(pre).overflowX === "visible")
    .map(
      (pre) =>
        `${pre.scrollWidth}px of code in a ${pre.clientWidth}px <pre> that does not scroll: ` +
        `"${(pre.textContent ?? "").trim().slice(0, 48)}…"`,
    );
  return { over: de.scrollWidth - de.clientWidth, escaped };
};

test("the sweep covers every page the site publishes", () => {
  const routes = DOC_PAGES.map((p) => p.route);
  expect(routes.length).toBeGreaterThan(60);
  expect(new Set(routes).size, "a route is listed twice").toBe(routes.length);
  expect(
    DOC_PAGES.filter((p) => liveWidgets(p.source) >= HEAVY_WIDGETS).map((p) => p.route),
    "the widget count no longer finds /examples, so the heavy-page budget reaches nothing",
  ).toContain("/examples");
});

for (const { route, source } of DOC_PAGES) {
  test(`${route}: no sideways scroll at 390px, code scrolls in its column at 1440px`, async ({ page }) => {
    if (liveWidgets(source) >= HEAVY_WIDGETS) test.setTimeout(HEAVY_TIMEOUT_MS);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route);
    await settle(page);
    const phone = await page.evaluate(sideways);
    expect(phone.over, `${route} is ${phone.over}px wider than a 390px phone`).toBeLessThanOrEqual(0);
    expect(phone.escaped, `${route} at 390px`).toEqual([]);

    // Taller too, so a widget can enter the hydration margin: settle again before measuring.
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle(page);
    const desk = await page.evaluate(sideways);
    expect(desk.over, `${route} overflows a 1440px window by ${desk.over}px`).toBeLessThanOrEqual(0);
    expect(desk.escaped, `${route} at 1440px: code runs out of the text column`).toEqual([]);
  });
}
