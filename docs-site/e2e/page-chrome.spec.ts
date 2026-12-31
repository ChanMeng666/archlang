/**
 * Two things about the site's chrome that only a running browser can see.
 *
 * 1. THE OUTLINE STOPS WHERE THE ARTICLE STOPS. VitePress ships the "On this page"
 *    aside as `position: fixed` with `height: 100vh`, so it has no bottom bound at
 *    any scroll offset; our title-block footer is injected through `layout-bottom`,
 *    OUTSIDE the `.VPDoc` flex row, and carried none of the `position/z-index`
 *    defence VitePress's own `VPFooter` has. At the foot of a long page the outline
 *    links and the 32px curtain painted straight over PROJECT / DRAWN BY / LICENSE.
 *    `doc-pages.css` §8 re-bounds the aside with `position: sticky`; nothing in the
 *    build, the typecheck or the unit suite can tell whether that still holds, because
 *    the fault is entirely a matter of where boxes land at one scroll position.
 *
 *    The assertion is at PAINT level, not rect level: the aside is a scroll container,
 *    so a clipped link's layout rect legitimately sits below the box. `elementFromPoint`
 *    over the title block answers the only question that matters — is anything from the
 *    aside on top of it?
 *
 * 2. THE HERO'S PLAN MOVES WHEN A VISITOR MOVES IT, AND ONLY THEN. `CompileSeam.vue` draws a small
 *    plan with the real compile() from the text under it. Two controls change that text; the page
 *    marks what changed, says the compiler's own message, and keeps every box where it was. With no
 *    JavaScript the same plan is there, complete, without the controls.
 *
 * Deliberately UNTAGGED (no `@prod`): both assert the state of the LOCAL build, and
 * against a lagging production deploy a red here would mean nothing.
 */
import { expect, type Page, test } from "@playwright/test";
import { srcFromHash } from "../../playground/src/share.js";
import { type HomeHero, homeHero, hydrated } from "./fixtures.js";

/** Desktop widths where the aside is displayed at all (VitePress shows it from 1280). */
const WIDE = [
  { width: 1280, height: 900 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

/**
 * Sample a grid over the title block, inside the aside's own column, and report every
 * point where an element belonging to the aside is the topmost one.
 */
const asidePaintOverTitleBlock = () => {
  const ac = document.querySelector(".VPDoc .aside-container");
  const tb = document.querySelector(".tblock");
  if (!ac || !tb) return ["no .aside-container / .tblock on this page"];
  const a = ac.getBoundingClientRect();
  const t = tb.getBoundingClientRect();
  const hits: string[] = [];
  for (let x = Math.max(t.left + 1, a.left); x <= Math.min(t.right - 1, a.right); x += 8) {
    for (let y = t.top + 1; y < Math.min(t.bottom, window.innerHeight) - 1; y += 6) {
      const el = document.elementFromPoint(x, y);
      if (el?.closest(".VPDoc .aside")) hits.push(`(${Math.round(x)},${Math.round(y)}) → ${el.className}`);
    }
  }
  return hits;
};

test.describe("the On this page outline is bounded by its own column", () => {
  // /reference and /cli include third-level headings. /errors also scrolls internally,
  // while /showcase is short enough that the outline is nowhere near the fold.
  for (const route of ["/reference", "/cli", "/errors", "/showcase"]) {
    for (const viewport of WIDE) {
      test(`nothing from the aside paints over the title block — ${route} @ ${viewport.width}`, async ({ page }) => {
        await page.setViewportSize({ ...viewport });
        await page.goto(route);
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(300);

        const hits = await page.evaluate(asidePaintOverTitleBlock);
        expect(
          hits,
          "the outline is painting on top of the title-block footer — doc-pages.css §8 " +
            "re-bounds `.aside-container` with `position: sticky`; a revert to VitePress's " +
            "`fixed` default (or a lost `.aside-content { min-height: 0 }`) brings this back",
        ).toEqual([]);

        const { asideBottom, titleTop } = await page.evaluate(() => ({
          asideBottom: document.querySelector(".VPDoc .aside-container")!.getBoundingClientRect().bottom,
          titleTop: document.querySelector(".tblock")!.getBoundingClientRect().top,
        }));
        expect(asideBottom, "the aside's box must end at or above the title block").toBeLessThanOrEqual(titleTop + 1);
      });
    }
  }

  test("the outline of /reference links to each element", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/reference");
    for (const id of ["wall", "room", "door"])
      await expect(page.locator(`.VPDocAside a.outline-link[href="#${id}"]`)).toHaveCount(1);
  });

  test("the /cli outline takes a reader straight to a command", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/cli");
    const target = page.locator("h3#archlang-watch");
    await page.locator('.VPDocAside a.outline-link[href="#archlang-watch"]').click();
    await expect(page).toHaveURL(/#archlang-watch$/);
    await expect(target).toBeInViewport();
  });

  test("a taller-than-the-viewport outline still scrolls inside the aside", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/errors");
    const scrollable = await page.evaluate(() => {
      const ac = document.querySelector(".VPDoc .aside-container") as HTMLElement;
      return { over: ac.scrollHeight - ac.clientHeight, pos: getComputedStyle(ac).position };
    });
    expect(scrollable.pos).toBe("sticky");
    expect(scrollable.over, "/errors' 130-entry outline must overflow the aside and stay scrollable").toBeGreaterThan(
      0,
    );
  });

  test("the outline does not jump between its unstuck and stuck states", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/reference");
    const topAt = async (y: number) => {
      await page.evaluate((yy) => window.scrollTo(0, yy), y);
      await page.waitForTimeout(150);
      return page.evaluate(() =>
        Math.round(document.querySelector(".VPDocAside .outline-title")!.getBoundingClientRect().top),
      );
    };
    const atRest = await topAt(0);
    expect(await topAt(2000), "sticky `top` and the old fixed `padding-top` must place the outline identically").toBe(
      atRest,
    );
    expect(await topAt(8000)).toBe(atRest);
  });

  test("the title block carries the footer's own stacking guard", async ({ page }) => {
    await page.goto("/reference");
    const s = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector(".tblock")!);
      return { position: cs.position, zIndex: cs.zIndex };
    });
    expect(s).toEqual({ position: "relative", zIndex: "10" });
  });
});

test.describe("the hero's plan", () => {
  // Read when the block runs, not at collection: home-data.js exists only after a docs build, and
  // the nightly `@prod` job builds nothing yet Playwright loads this file before it applies `--grep`.
  let HERO!: HomeHero;
  test.beforeAll(() => {
    HERO = homeHero();
  });

  const hero = (page: Page) => {
    const at = page.locator(".seam-hero");
    return {
      size: at.getByRole("slider", { name: "Living width" }),
      door: at.locator(".door-toggle"),
      drawing: at.locator(".sheet__svg"),
      changed: at.locator(".sheet__svg text.is-changed"),
      flagged: at.locator(".sheet__svg .is-flagged"),
      message: at.locator(".verdict__text"),
      code: at.locator(".code code"),
      live: at.locator(".sheet__live [aria-live]"),
      open: at.locator(".sheet__open"),
    };
  };

  test("with no JavaScript the first screen is the whole plan, its text and no dead control", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto("/");
    const h = hero(page);
    await expect(h.drawing.locator("svg")).toBeVisible();
    await expect(h.drawing).toContainText("Bedroom");
    const text = (await h.code.textContent()) ?? "";
    expect(text.startsWith('plan "')).toBe(true);
    expect(HERO.source.endsWith(text), "the text shown is the file's, without its opening comment").toBe(true);
    await expect(h.message).toHaveText("No problems found.");
    await expect(page.locator(".seam-hero .controls")).toBeHidden();
    // "See it move" is a link to the plan it cannot move.
    await expect(page.locator(".action--main")).toHaveAttribute("href", "#hero-plan");
    await expect(page.locator("#hero-plan")).toBeVisible();
    await context.close();
  });

  test("the keyboard changes the size: the numbers are marked in the text and the drawing", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    const h = hero(page);
    await expect(h.changed).toHaveCount(0);
    const before = (await h.drawing.textContent()) ?? "";
    await h.size.focus();
    await page.keyboard.press("ArrowRight");
    const width = await h.size.inputValue();
    await expect(h.size).toHaveAttribute("aria-valuetext", `${width} mm`);
    await expect(h.code.locator(".knob.is-changed")).toHaveText(width);
    // The dimension and the room's area, and nothing else.
    await expect(h.changed).toHaveCount(2);
    const marked = await h.changed.allTextContents();
    expect(marked).toContain(width);
    for (const word of marked) expect(before).not.toContain(word);
    await expect(h.live).toContainText(`${width} mm wide`);
    // The link opens the plan as it stands.
    expect(await srcFromHash(new URL((await h.open.getAttribute("href"))!).hash)).toBe(await h.code.textContent());
    await page.keyboard.press("ArrowLeft");
    await expect(h.changed).toHaveCount(0);
    await expect(h.open).toHaveAttribute("href", HERO.link);
  });

  test("the door comes out and goes back, with the compiler's own message, and nothing moves", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    await page.evaluate(() => document.fonts.ready);
    const h = hero(page);
    const boxes = () =>
      page.evaluate(() =>
        [...document.querySelectorAll(".seam-hero :is(.sheet__svg, .controls, .door-toggle, .verdict, .code)")].map(
          (e) => {
            const r = e.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height].map(Math.round).join(" ");
          },
        ),
      );
    // Every line has the text's own line height, whatever face its words are set in.
    const lines = (await h.code.textContent())!.replace(/\n$/, "").split("\n").length;
    const { height, line } = await h.code.evaluate((e) => ({
      height: e.getBoundingClientRect().height,
      line: Number.parseFloat(getComputedStyle(e).lineHeight),
    }));
    expect(height).toBeCloseTo(lines * line, 1);
    const at = await boxes();
    await h.door.focus();
    await page.keyboard.press("Enter");
    await expect(h.message).toHaveText(HERO.finding.message);
    await expect(h.flagged).toHaveCount(1);
    await expect(h.code).toContainText("# door between");
    // Said once, and what changed comes first: the width did not.
    await expect(h.live).toHaveText(`The bedroom door is out. ${HERO.finding.message}`);
    await expect(page.getByRole("button", { name: "Put the bedroom door back" })).toBeFocused();
    expect(await boxes()).toEqual(at);
    await page.keyboard.press("Enter");
    await expect(h.message).toHaveText("No problems found.");
    await expect(h.flagged).toHaveCount(0);
  });

  test("nothing plays by itself; See it move plays once and leaves the focus on the size", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    const h = hero(page);
    const written = await h.size.inputValue();
    await page.waitForTimeout(1200);
    expect(await h.size.inputValue()).toBe(written);
    await page.getByRole("link", { name: "See it move" }).click();
    await expect(h.size).toBeFocused();
    const max = (await h.size.getAttribute("max"))!;
    await expect(h.size).toHaveValue(max);
    await page.waitForTimeout(800);
    expect(await h.size.inputValue(), "the demonstration ends where it arrives").toBe(max);
    await expect(h.live).toContainText(`${max} mm wide`);
  });

  test("See it move leaves the address and the history alone, and a phone keeps the headline", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await hydrated(page);
    const before = { url: page.url(), length: await page.evaluate(() => history.length) };
    await page.getByRole("link", { name: "See it move" }).click();
    const h = hero(page);
    await expect(h.size).toHaveValue((await h.size.getAttribute("max"))!);
    expect({ url: page.url(), length: await page.evaluate(() => history.length) }).toEqual(before);
    await expect(page.locator(".seam-hero h1")).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".action--main")).toBeInViewport({ ratio: 1 });
    await expect(h.drawing).toBeInViewport({ ratio: 1 });
  });

  test("pressed twice, See it move still goes to the end once", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    const h = hero(page);
    await page.getByRole("link", { name: "See it move" }).dblclick();
    const max = (await h.size.getAttribute("max"))!;
    await expect(h.size).toHaveValue(max);
    await page.waitForTimeout(800);
    expect(await h.size.inputValue()).toBe(max);
  });

  test("a change by hand stops the demonstration, also one that sends only an input event", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    const h = hero(page);
    const written = await h.size.inputValue();
    const min = (await h.size.getAttribute("min"))!;
    await page.getByRole("link", { name: "See it move" }).click();
    await expect(h.size).not.toHaveValue(written);
    // A screen reader sets the value with no pointer and no key.
    await h.size.evaluate((el: HTMLInputElement, value) => {
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, min);
    await page.waitForTimeout(800);
    expect(await h.size.inputValue()).toBe(min);
  });

  test("a new width with the door out: both are marked, and each is said when it changes", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    const h = hero(page);
    await h.door.click();
    await expect(h.live).toHaveText(`The bedroom door is out. ${HERO.finding.message}`);
    await h.size.press("End");
    const max = (await h.size.getAttribute("max"))!;
    await expect(h.message).toHaveText(HERO.finding.message);
    await expect(h.flagged).toHaveCount(1);
    await expect(h.changed).toHaveCount(2);
    await expect(h.live).toHaveText(new RegExp(`^Living ${max} mm wide, [\\d.]+ m²\\. Room "Bedroom"`));
    await h.door.click();
    await expect(h.live).toHaveText("The bedroom door is back. No problems found.");
    await expect(h.size).toHaveValue(max);
  });

  test("under reduced motion the change is one step", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await hydrated(page);
    const h = hero(page);
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __seen: string[] }).__seen = seen;
      const at = document.querySelector(".size__label strong")!;
      new MutationObserver(() => seen.push(at.textContent ?? "")).observe(at, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    await page.getByRole("link", { name: "See it move" }).click();
    const max = (await h.size.getAttribute("max"))!;
    await expect(h.size).toHaveValue(max);
    expect(await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen)).toEqual([`${max} mm`]);
  });
});

/**
 * 3. THE NAV BAR FITS THE VIEWPORT, MEASURED TWO WAYS BECAUSE ONE OF THEM IS BLIND.
 *
 *    VitePress reveals the whole desktop nav row the instant the hamburger is dismissed,
 *    at `min-width: 768px`. Our bar carries eight destinations — 684px of menu beside a
 *    105px title — and does not fit until 1152. `style.css` moves the reveal there.
 *
 *    The fault had two faces and only one of them scrolled, which is the reason this block
 *    asserts TWO metrics:
 *
 *    - Below 960 `.VPNav` is `position: relative`, so the overflowing row grows the
 *      document: `scrollWidth - clientWidth` was 272 at 768, 240 at 800, 140 at 900, on
 *      `/` and on every doc page alike.
 *    - At 960 VitePress makes `.VPNav` `position: fixed`, and **a fixed element's overflow
 *      never grows the document**. The row did not start fitting there — it started being
 *      CLIPPED at the viewport edge, silently, while `scrollWidth - clientWidth` read 0.
 *      The last item ("Ecosystem") overhung by +179 at 960, +139 at 1000, +115 at 1024 and
 *      +39 at 1100 on a doc page; its dropdown, anchored `right: 0` to a button half
 *      off-screen, opened where it could not be read.
 *
 *    So `scrollWidth` alone cannot gate this: it reports zero across the entire clipped
 *    band. The second metric — the last menu child's `getBoundingClientRect().right`
 *    against `clientWidth` — is the one that can see it, and a doc page is the tight case
 *    because `.content` reserves a 272px padding-left for the sidebar column.
 *
 *    Unlike the full-bleed-band gate in routes.spec.ts, neither metric here skips under
 *    overlay scrollbars: the overhang is hundreds of pixels, not one scrollbar. Both were
 *    verified non-vacuous by putting the breakpoint back and watching them go red.
 */
test.describe("the nav bar fits the viewport", () => {
  /** The six slots (PS-D6, value-first.md § 3), as config.ts's `nav` spells them. */
  const NAV_SLOTS = ["Try it", "What it's for", "Gallery", "Docs", "Playground", "GitHub"] as const;

  /** The last real child of the desktop menu, or `null` when the hamburger is up. */
  const lastItemOverhang = (page: import("@playwright/test").Page) =>
    page.evaluate(() => {
      const items = [...document.querySelectorAll(".VPNavBarMenu > *")].filter(
        (e) => e.getBoundingClientRect().width > 3,
      );
      if (items.length === 0) return null;
      const r = items[items.length - 1]!.getBoundingClientRect();
      return Math.round(r.right) - document.documentElement.clientWidth;
    });

  // The band VitePress used to open the desktop row in, its edges, and the first width
  // where the row is meant to be back.
  for (const width of [768, 800, 900, 959, 960, 1000, 1024, 1100, 1151, 1152]) {
    for (const route of ["/", "/guide"]) {
      test(`${route} at ${width}px: no page overflow, and no nav item off the edge`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        const m = await page.evaluate(() => {
          const de = document.documentElement;
          return { over: de.scrollWidth - de.clientWidth };
        });
        expect(m.over, `${route} overflows its client width by ${m.over}px at ${width}px`).toBe(0);
        // The metric `scrollWidth` cannot provide: above 960 the nav is `position: fixed`,
        // so a too-wide row is clipped rather than scrolled and `over` stays 0.
        const overhang = await lastItemOverhang(page);
        if (overhang !== null) {
          expect(
            overhang,
            `the last nav item hangs ${overhang}px past the viewport on ${route} at ${width}px — ` +
              `clipped, not scrolled, so page overflow is still 0`,
          ).toBeLessThanOrEqual(0);
        }
      });
    }
  }

  for (const width of [375, 1024]) {
    test(`below 1152 (${width}px) the hamburger reaches every nav destination`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await expect(page.locator(".VPNavBarHamburger")).toBeVisible();
      await expect(page.locator(".VPNavBarMenu")).toBeHidden();
      await page.locator(".VPNavBarHamburger").click();
      const screen = page.locator(".VPNavScreen");
      await expect(screen).toBeVisible();
      for (const item of NAV_SLOTS) {
        await expect(
          screen.getByText(item, { exact: true }).first(),
          `"${item}" is unreachable at ${width}px`,
        ).toBeVisible();
      }
    });
  }

  for (const width of [1152, 1440]) {
    test(`at ${width}px the desktop row is back, whole and on screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/guide");
      await expect(page.locator(".VPNavBarHamburger")).toBeHidden();
      const menu = page.locator(".VPNavBarMenu");
      await expect(menu).toBeVisible();
      for (const item of NAV_SLOTS) {
        await expect(menu.getByText(item, { exact: true }).first(), `"${item}" left the desktop bar`).toBeVisible();
      }
      expect(await lastItemOverhang(page), `the desktop row is clipped at ${width}px`).toBeLessThanOrEqual(0);
    });
  }
});

/**
 * A code block's language tab ("BASH", "ARCH") sits in the fence's top padding, above the
 * first line (SR6.14): it was 32px tall in a 20px padding and covered the end of any first
 * line long enough to reach it. The check is geometric, so it holds for a short first line
 * too: the tab's bottom edge is at or above the top of the first line's box. The pages are
 * the ones where long first lines were seen under the tab.
 */
test.describe("a code block's language tab never covers its first line", () => {
  for (const width of [1440, 390]) {
    for (const route of ["/agents", "/cli", "/spec", "/embed"]) {
      test(`${route} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        const tabs = await page.evaluate(() =>
          [...document.querySelectorAll('.vp-doc div[class*="language-"]')].flatMap((block) => {
            const tab = block.querySelector(":scope > span.lang");
            const pre = block.querySelector(":scope > pre");
            if (!tab || !pre || getComputedStyle(tab).display === "none") return [];
            const firstLineTop = pre.getBoundingClientRect().top + parseFloat(getComputedStyle(pre).paddingTop);
            const over = tab.getBoundingClientRect().bottom - firstLineTop;
            return [{ tab: tab.textContent, first: pre.textContent?.split("\n")[0]?.slice(0, 40), over }];
          }),
        );
        expect(tabs.length, `${route} has no tabbed code block to check`).toBeGreaterThan(0);
        expect(tabs.filter((t) => t.over > 0.5)).toEqual([]);
      });
    }
  }
});
