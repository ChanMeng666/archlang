/**
 * EVERY PUBLIC PAGE SHOWS A PICTURE IN ITS FIRST SCREEN (card RM9.248).
 *
 * The pictures are counted in the running page by the size they are SHOWN at, because both other
 * ways of counting were wrong: the served HTML misses drawings that mount after load, and a file's
 * own size says nothing about how large a reader sees it. A picture is an `<img>` that has loaded
 * (on a page that must have none, a lazy one counts by the box its size reserves), a drawn `<svg>`, a `<canvas>` or a `<video>`, inside
 * the page's content, at least `MIN_WIDTH` by `MIN_HEIGHT`: smaller is an icon, a badge or a swatch.
 * It is in the first screen when its top edge is above `FIRST_SCREEN` at 1280 by 800.
 *
 * The pages are derived from sync-docs.mjs (`DOC_PAGES`), so a new page must have a picture the day
 * it lands. `NO_PICTURE` holds the pages that have none, each with its reason. The list only
 * shrinks (`MOST_WITHOUT`): a page named there that gains a picture fails until it is taken off. The decision
 * records (`/adr/…`) are text by nature and are left out as a class.
 *
 * Own spec file so ci.yml can place its cost. UNTAGGED: it checks the LOCAL build.
 */
import { expect, type Page, test } from "@playwright/test";
import { DOC_PAGES, hydrated } from "./fixtures.js";

/** The smallest box, in CSS pixels, that counts as a picture. */
const MIN_WIDTH = 120;
const MIN_HEIGHT = 60;
/** A picture is in the first screen when its top edge is above this, in a 1280 by 800 window. */
const FIRST_SCREEN = 800;

/** How many pages have no picture. Taking one off the list means lowering this too; never raise it. */
const MOST_WITHOUT = 4;
/** The pages that may have no picture, and why. Take a page off when it gets one; add none. */
const NO_PICTURE: Readonly<Record<string, string>> = {
  "/adr": "an index of decision records: a list of links",
  "/errors": "a lookup table of every error and warning code, reached from a message",
  "/privacy": "a legal text",
  "/terms": "a legal text",
};

const PAGES = DOC_PAGES.map((p) => p.route).filter((r) => !r.startsWith("/adr/"));

/**
 * The top edge, in page pixels, of every picture the page shows now. `pending` also counts a lazy
 * picture that has not loaded yet.
 */
const pictureTops = (page: Page, pending = false): Promise<number[]> =>
  page.evaluate(
    ({ w, h, pending }) => {
      const root = document.querySelector(".VPContent");
      if (!root) throw new Error("the page has no .VPContent");
      return [...root.querySelectorAll<HTMLElement | SVGElement>("img, svg, canvas, video")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const seen = el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
          if (r.width < w || r.height < h || !seen) return false;
          if (el instanceof HTMLImageElement)
            return el.naturalWidth > 0 || (pending && el.loading === "lazy" && !el.complete);
          return !el.closest("button, a.header-anchor");
        })
        .map((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));
    },
    { w: MIN_WIDTH, h: MIN_HEIGHT, pending },
  );

test.use({ viewport: { width: 1280, height: 800 } });

/**
 * /examples (7.3 MB of HTML, some 200,000 nodes) takes 20 to 27 s of Playwright's 30 s before this test
 * can look at it, and 35 s on a slow runner. The budget its sheet tests have, until card DE.2 cuts the page.
 */
const HEAVY_PAGE = "/examples";
const HEAVY_TIMEOUT_MS = 60_000;

test("the pages allowed to have no picture are published pages, each with a reason", () => {
  expect(PAGES.length).toBeGreaterThan(30);
  expect(Object.keys(NO_PICTURE).length).toBe(MOST_WITHOUT);
  for (const [route, why] of Object.entries(NO_PICTURE)) {
    expect(PAGES, `${route} is not a published page: take it off NO_PICTURE`).toContain(route);
    expect(why.length, route).toBeGreaterThan(10);
  }
});

for (const route of PAGES) {
  if (route in NO_PICTURE)
    test(`${route}: still has no picture`, async ({ page }) => {
      expect((await page.goto(route))?.status()).toBe(200);
      await hydrated(page);
      // A live plan far down the page draws itself only when scrolled near: its widget alone counts.
      expect(await page.locator(".archlive, .archlive-fallback").count(), `${route} has a live plan`).toBe(0);
      expect(await pictureTops(page, true), `${route} has a picture now: take it off NO_PICTURE`).toEqual([]);
    });
  else
    test(`${route}: a picture in the first screen`, async ({ page }) => {
      if (route === HEAVY_PAGE) test.setTimeout(HEAVY_TIMEOUT_MS);
      // Not "load": /examples fetches some fifty plans, and the first screen does not wait for them.
      expect((await page.goto(route, { waitUntil: "domcontentloaded" }))?.status()).toBe(200);
      await hydrated(page);
      await expect
        .poll(async () => (await pictureTops(page)).filter((top) => top < FIRST_SCREEN).length, {
          message:
            `${route} shows no picture of ${MIN_WIDTH} by ${MIN_HEIGHT} pixels or more in its first screen. ` +
            "Give it one near the top: a row of PAGE_PICTURES in docs-site/page-pictures.mjs",
          timeout: 15_000,
        })
        .toBeGreaterThan(0);
    });
}
