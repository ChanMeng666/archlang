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
 * is measured again. It must first answer 200 and not be the site's 404 page
 * (`openUnpublished` below): a missing page is laid out fine, so a lost route would otherwise
 * pass. Nothing is measured before the page has settled (`settle` below): Vue has hydrated, every
 * live `arch` widget near the viewport has mounted, and the web fonts are in, so a late layout
 * change cannot race the measurement.
 *
 * Each test gets a fresh page, but every page of one worker opens in the same browser context, so
 * the site's hashed (immutable) assets load once per worker rather than once per page: a cold
 * context per page cost ~3.5 s a route locally, a warm one ~1 s. Reuse both settled layouts to check
 * control text contrast. The state replay is confined to that page and restores its styles before
 * the next resize. A failure still keeps its trace and screenshot as
 * playwright.config.ts asks (`trace: "retain-on-failure"`, `screenshot: "only-on-failure"`): the
 * runner's artifact recorder starts a trace chunk at each test on EVERY open context, a
 * worker-scoped one included, stops it when the test ends, and on a failure screenshots every
 * open page. So the trace holds this test's actions only, and each assertion message also
 * carries the numbers.
 *
 * Own spec file so ci.yml can place its cost by measured seconds (gotchas: `--shard` splits by
 * count, not time). UNTAGGED: it measures the LOCAL build's layout.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type BrowserContext, test as base, expect, type Page } from "@playwright/test";
import { expectReadableAtBothWidths, expectReadableControls } from "../../e2e/control-contrast.js";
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
 * each explicit `<ArchLive>`. /examples has many but ships compact previews (DE.2).
 * Keep the existing budget for other long pages of highlighted fences.
 */
const liveWidgets = (source: string | null): number => {
  if (!source) return 0;
  const text = readFileSync(join(ROOT, source), "utf8");
  const fences = text.split("\n").filter((l) => /^\s*```arch(\s|$)/.test(l) && !/\bstatic\b/.test(l)).length;
  return fences + (text.match(/<ArchLive\b/g) ?? []).length;
};
const HEAVY_WIDGETS = 10;
const HEAVY_TIMEOUT_MS = 90_000;
const needsHeavyBudget = ({ route, source }: (typeof DOC_PAGES)[number]) =>
  route !== "/examples" && liveWidgets(source) >= HEAVY_WIDGETS;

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

type Unsettled = { hydrated: boolean; pending: string[] };

/** In the page: has Vue hydrated, and which rendered live-widget fallbacks within `margin` px of the viewport remain. */
const unsettled = (margin: number): Unsettled => {
  const app = document.getElementById("app") as (HTMLElement & { __vue_app__?: unknown }) | null;
  const reach = window.innerHeight + margin;
  const fallbacks = document.querySelectorAll<HTMLElement>(".archlive-fallback, .archlive:has(.archlive-plain)");
  const pending = [...fallbacks]
    .filter((el) => el.checkVisibility() && el.getBoundingClientRect().top <= reach)
    .map((el) => `y=${Math.round(el.getBoundingClientRect().top)} "${(el.textContent ?? "").trim().slice(0, 40)}…"`);
  return { hydrated: !!app?.__vue_app__, pending };
};

/**
 * Wait until nothing near the viewport can still move the layout: the Vue app has hydrated, every
 * live widget within its hydration margin has swapped its fallback for the editor, and the web
 * fonts are in. A widget further down keeps its server-rendered fence or gallery preview
 * until a reader scrolls to it, and is measured as that; the mounted widget's own layout is
 * archlive.spec.ts's.
 *
 * A fallback that is not rendered at all (`checkVisibility()` false: under `display: none`, or in
 * a closed `<details>`) is not waited for: its hydration observer never sees it intersect, so it
 * stays a fallback until a reader opens it, and waiting on it ran to the test's timeout. It takes
 * no room, so it cannot move what is measured. Every rendered fallback in reach is waited for as
 * before. Each settle is bounded at a third of the test's budget, so the test's two settles leave
 * at least a third for the navigation (`page.goto` has no bound of its own: no `navigationTimeout`
 * is set, so it runs under the test's timeout). A page that does not settle in its bound fails
 * showing what it still waits for (`hydrated: false`, or each widget in reach that never
 * mounted), rather than as a bare test timeout.
 *
 * A probe whose `page.evaluate` throws (a navigation in flight destroys the execution context) is
 * polled again rather than ending the poll: `expect.poll` (Playwright 1.64.1, `invokePollMatcher`)
 * awaits the polled function OUTSIDE the try/catch that turns a failed match into another round,
 * so a rejection would end the poll at once with only that error. The probe catches it and reports
 * "not settled" with the error's first line, so a page whose evaluate keeps throwing fails at the
 * bound, its message carrying that line. A page that throws and then settles fails too, once
 * settled: by then `page.goto` has resolved, so a destroyed context means the page navigated,
 * reloaded or closed itself, and what the sweep measures would be another load than the one it
 * checked for a 200 and the 404 page. Polling on first is what lets that failure say whether the
 * page came back. Before this assertion, four CI runs on main (2026-12-06, three docs E2E shards
 * each, 218 `[timing]` lines a run) polled past no error, so it fails on no transient seen so far.
 *
 * The timing record times the poll, the part the bound governs, apart from the `fonts.ready` wait
 * after it, which has no bound of its own and runs under the test's timeout, and lists every
 * error polled past.
 *
 * `read` is how one poll reads the page; only the case "a page that reloads itself while settling"
 * below passes another, to make the reload happen during a read.
 */
async function settle(
  page: Page,
  route: string,
  read: (margin: number) => Promise<Unsettled> = (margin) => page.evaluate(unsettled, margin),
): Promise<void> {
  const caught: string[] = [];
  const probe = async (): Promise<Unsettled & { error: string | null }> => {
    try {
      return { ...(await read(HYDRATE_MARGIN_PX)), error: null };
    } catch (e) {
      const error = firstLine(e);
      caught.push(error);
      return { hydrated: false, pending: [], error };
    }
  };
  const timeout = Math.floor(test.info().timeout / 3);
  const width = page.viewportSize()?.width;
  const start = performance.now();
  let pollMs: number | null = null;
  let fontsStart: number | null = null;
  try {
    await expect
      .poll(probe, { message: `${page.url()} settles within ${timeout} ms`, timeout, intervals: [100] })
      .toEqual({ hydrated: true, pending: [], error: null });
    pollMs = elapsed(start);
    fontsStart = performance.now();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
  } finally {
    const poll = `poll ${pollMs ?? elapsed(start)} ms of a ${timeout} ms bound${pollMs === null ? " (not settled)" : ""}`;
    const fonts = fontsStart === null ? "fonts not reached" : `fonts ${elapsed(fontsStart)} ms (no bound of its own)`;
    const errors = caught.length === 0 ? "" : `; ${caught.length} evaluate error(s) polled past, first: ${caught[0]}`;
    record(route, `settle at ${width}px: ${poll}, ${fonts}${errors}`);
  }
  expect(
    caught,
    `${route} at ${width}px: page.evaluate threw while settling, after page.goto had resolved, so the page navigated, reloaded or closed itself`,
  ).toEqual([]);
}

/** A thrown value's first line, for a one-line record or message. */
const firstLine = (e: unknown): string => String(e instanceof Error ? e.message : e).split("\n")[0] ?? "";

/** Whole milliseconds since `start` (a `performance.now()` reading). */
const elapsed = (start: number): number => Math.round(performance.now() - start);

/**
 * One timing record of the test running: a `timing` annotation (the html and json reports carry
 * it) and the same line on stdout, which the list reporter prints in the CI job log on a pass too.
 * Each test records its navigation and each settle with the bound it ran under, so a CI log shows
 * how much of a page's budget each stage used (card SR6.2f).
 */
function record(route: string, what: string): void {
  const description = `${route} ${what}`;
  test.info().annotations.push({ type: "timing", description });
  console.log(`[timing] ${description}`);
}

/** What VitePress's default theme renders for a route it has no page for (its `NotFound.vue`). */
const NOT_FOUND = ".NotFound";

/**
 * Open `route` and settle it; return why it is NOT a published page, empty when it is: the server
 * did not answer 200 (a missing route answers `vitepress preview`'s 404, whose page is laid out
 * fine and would pass every measurement), or the client rendered the 404 page in its place. The
 * sweep requires the list empty; the case after it runs this same function on a missing route
 * and requires both reasons, so dropping either check fails that case.
 */
async function openUnpublished(page: Page, route: string): Promise<string[]> {
  const start = performance.now();
  let res: Awaited<ReturnType<Page["goto"]>>;
  try {
    res = await page.goto(route);
  } finally {
    record(route, `navigation: ${elapsed(start)} ms of the test's ${test.info().timeout} ms`);
  }
  const why = res?.status() === 200 ? [] : [`answered ${res?.status()}, not 200`];
  await settle(page, route);
  if ((await page.locator(NOT_FOUND).count()) > 0) why.push("rendered the site's 404 page");
  return why;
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
    "the widget count must still cover the large /examples gallery at the default timeout",
  ).toContain("/examples");
  const heavy = DOC_PAGES.filter(needsHeavyBudget).map((p) => p.route);
  expect(heavy).toContain("/reference");
  expect(heavy).not.toContain("/examples");
});

test("a route the site does not publish trips both of the sweep's page checks", async ({ page }) => {
  expect(
    await openUnpublished(page, "/no-sideways-not-a-page"),
    `a check in openUnpublished no longer fires on a missing page (or ${NOT_FOUND} no longer marks the 404 page)`,
  ).toEqual(["answered 404, not 200", "rendered the site's 404 page"]);
  await expectReadableAtBothWidths(page);
});

test("a page that reloads itself while settling fails the settle, though it then settles", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  // The first read hangs until the reload it schedules destroys the page's execution context, so
  // that read throws mid-poll for certain; every later read is the sweep's own, on the reloaded page.
  let first = true;
  const reloadOnce = async (margin: number): Promise<Unsettled> => {
    if (first) {
      first = false;
      await page.evaluate(() => new Promise<never>(() => setTimeout(() => location.reload(), 50)));
    }
    return page.evaluate(unsettled, margin);
  };
  await expect(settle(page, "/", reloadOnce), "the settle no longer fails on an error it polled past").rejects.toThrow(
    "page.evaluate threw while settling",
  );
  // It failed after settling (its record has the fonts wait), not at the poll's bound.
  const notes = test.info().annotations;
  expect(notes[notes.length - 1]?.description).toMatch(
    /^\/ settle at 390px: poll \d+ ms of a \d+ ms bound, fonts \d+ ms \(no bound of its own\); [1-9]\d* evaluate error\(s\) polled past, first: /,
  );
});

/**
 * The symbol catalogue on /furniture: its pictures keep their 240 x 90 size, so each of its tables
 * is wider than the text column at every width and must be its own scrolling box (doc-pages.css),
 * not only on a phone as the other tables are. At 1024 and 1440 the page does not widen and no
 * catalogue table reaches past the column into the "On this page" aside. Only the catalogue's
 * tables are checked: the sweep above does not judge other pages' tables at these widths.
 */
test("/furniture: the catalogue tables scroll in their column at 1024px and 1440px", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  expect(await openUnpublished(page, "/furniture"), "/furniture is not a published page").toEqual([]);
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await settle(page, "/furniture");
    const got = await page.evaluate(() => {
      const column = document.querySelector(".vp-doc")?.getBoundingClientRect();
      const tables = [...document.querySelectorAll<HTMLElement>(".vp-doc table")].filter((t) =>
        t.querySelector('img[src^="/catalogue/"]'),
      );
      return {
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        tables: tables.length,
        bad: tables
          .filter(
            (t) =>
              getComputedStyle(t).overflowX === "visible" ||
              (column !== undefined && t.getBoundingClientRect().right > column.right + 1),
          )
          .map((t) => `${Math.round(t.getBoundingClientRect().right)} > ${Math.round(column?.right ?? 0)}`),
        shrunk: [...document.querySelectorAll<HTMLImageElement>('.vp-doc img[src^="/catalogue/"]')].filter(
          (i) => Math.round(i.getBoundingClientRect().width) !== 240,
        ).length,
      };
    });
    expect(got.over, `/furniture overflows a ${width}px window by ${got.over}px`).toBeLessThanOrEqual(0);
    expect(got.tables, "/furniture has no catalogue table, so this checks nothing").toBeGreaterThan(0);
    expect(got.bad, `/furniture at ${width}px: a catalogue table runs past the text column`).toEqual([]);
    expect(got.shrunk, `/furniture at ${width}px: catalogue pictures not drawn 240px wide`).toBe(0);
  }
});

// Longest lines of source, widest sheet proportions, largest viewBox and the
// last plan. Focus without scrolling through (and compiling) all their neighbours.
async function activateWideExamples(page: Page) {
  for (const name of ["health-centre", "cafe-bakery", "tiny-house", "attached", "museum", "materials"]) {
    const widget = page.locator(`#example-${name}`);
    await widget.evaluate((el) => el.querySelector<HTMLElement>(".archlive-plain")?.focus({ preventScroll: true }));
    await expect(widget.locator("textarea")).toBeVisible();
    await expect(widget.locator(".archlive-svg svg")).toBeVisible();
  }
}

for (const entry of DOC_PAGES) {
  const { route } = entry;
  test(`${route}: readable controls and contained code at 390px and 1440px`, async ({ page }) => {
    if (needsHeavyBudget(entry)) test.setTimeout(HEAVY_TIMEOUT_MS);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await openUnpublished(page, route), `${route} is not a published page`).toEqual([]);
    if (route === "/examples") await activateWideExamples(page);
    const phone = await page.evaluate(sideways);
    expect(phone.over, `${route} is ${phone.over}px wider than a 390px phone`).toBeLessThanOrEqual(0);
    expect(phone.escaped, `${route} at 390px`).toEqual([]);
    await expectReadableControls(page);

    // Taller too, so a widget can enter the hydration margin: settle again before measuring.
    await page.setViewportSize({ width: 1440, height: 900 });
    await settle(page, route);
    const desk = await page.evaluate(sideways);
    expect(desk.over, `${route} overflows a 1440px window by ${desk.over}px`).toBeLessThanOrEqual(0);
    expect(desk.escaped, `${route} at 1440px: code runs out of the text column`).toEqual([]);
    await expectReadableControls(page);
  });
}
