import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { FACTS_LINE, servedFacts } from "../scripts/check-facts.mjs";
import { splitLabel } from "../src/plan-label.js";
import { paperHouse } from "./built-in.js";
import {
  BROKEN_PLAN,
  DEFAULT_PLAN,
  emulateConnection,
  enterEdit,
  pickPlan,
  SAVE_DATA,
  shareHash,
  waitForPlan,
  watchForProblems,
} from "./fixtures.js";

/** The canonical line (PS-D1), the page's lede (ruling PG-D6), read from doors.json, never retyped. */
const CANONICAL_LINE: string = JSON.parse(
  readFileSync(new URL("../../site-shared/doors.json", import.meta.url), "utf8"),
).canonicalLine;

/**
 * Ruling PG-D6: exactly one H1, the header's brand, "ArchLang Playground" as real, visible text; no
 * intro band; the lede is the canonical line, word for word, small and visible at the right of the
 * stage's foot (the facts row), not in the facts themselves.
 */
async function expectHeadingAndLede(page: Page, styled = true): Promise<void> {
  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);
  await expect(page.locator("header > h1.tb-brand")).toHaveCount(1);
  await expect(h1).toHaveText(/^\s*ArchLang\s+Playground\s*$/);
  await expect(h1).toHaveAccessibleName("ArchLang Playground");
  await expect(h1).toBeVisible();
  await expect(page.locator(".intro, section.intro")).toHaveCount(0);
  const lede = page.locator(".lede");
  await expect(lede).toHaveCount(1);
  await expect(page.locator(".facts-row > p.lede")).toHaveCount(1);
  await expect(page.locator("#facts .lede")).toHaveCount(0);
  await expect(lede).toHaveText(CANONICAL_LINE);
  // Visible, not hidden text: a lede that is display:none is a cloaking pattern, not content.
  await expect(lede).toBeVisible();
  // Small, muted text (once the page's styles are in: the pre-hydration read may beat them).
  if (styled)
    await expect
      .poll(() => lede.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), { message: "small text" })
      .toBeLessThan(13);
}

/**
 * The cold-start contract: an untouched visit shows the default example's drawing before any
 * JavaScript, then compiles it in the browser (on first use or when idle, card MP5), with a clean
 * console and no missing assets.
 *
 * This is the spec that would have caught a broken asset path, a bundler
 * externalisation mistake, or a module-scope throw — none of which the unit
 * suite or `vite build` can see, because both succeed on a page that then dies
 * in the browser.
 *
 * TAG `@prod` — WHOLE FILE. `.github/workflows/nightly.yml` re-runs the tagged
 * subset against the LIVE https://playground.archlang.uk (`E2E_BASE_URL` +
 * `--grep @prod`), so a tag here is a promise about production, not just about a
 * preview server. Every case below keeps it: they navigate, read the DOM and
 * assert — nothing downloads, writes to the clipboard, or depends on state
 * surviving a reload. (`pickPlan` on the plan gallery and the Source button
 * mutate only this throwaway browser context.) Do NOT tag a case that downloads a file,
 * reads or writes the clipboard, or asserts on localStorage persistence.
 */
test.describe("boot", { tag: "@prod" }, () => {
  test("renders the default example into the stage", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    const svg = page.locator(".pz-stage svg");
    await expect(svg).toBeVisible();
    // A real compiled plan, not an empty shell: it carries a viewBox and drawn geometry.
    await expect(svg).toHaveAttribute("viewBox", /^[\d.\-\s]+$/);
    expect(await svg.locator("path, rect, line, polyline, polygon").count()).toBeGreaterThan(0);
    // …annotated for click-to-source, as the live compile draws it (since card MP5 the drawing
    // built into the page is that same compile's: "boot without compiling" below pins the two equal).
    expect(await svg.locator("[data-span]").count()).toBeGreaterThan(0);
  });

  test("boots with no console errors and no failed or 4xx requests", async ({ page }) => {
    const problems = watchForProblems(page);
    await page.goto("/", { waitUntil: "networkidle" });
    await waitForPlan(page);

    expect(problems.pageErrors, "uncaught exceptions").toEqual([]);
    expect(problems.consoleErrors, "console.error output").toEqual([]);
    expect(problems.badResponses, "4xx/5xx responses").toEqual([]);
    expect(problems.failedRequests, "failed requests").toEqual([]);
  });

  test("shows no status when the plan is fine, and real plan facts", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    // Never an error state on the shipped default, and nothing on screen says so (ruling PG-D3):
    // no notice on the stage, no dot on Source; the live region keeps "ready" (or a warnings count).
    await expect(page.locator("#status")).not.toHaveClass(/err/);
    await expect(page.locator("#status")).not.toHaveClass(/\bshow\b/);
    await expect(page.locator("#statusText")).toHaveText(/^(ready|\d+ warnings?)$/);
    // Hidden, not removed: invisible (visibility: hidden, so no box to see or to reach).
    await expect(page.locator("#status"), "the status is visually hidden").toBeHidden();
    await expect(page.locator("#sourceToggle")).not.toHaveAttribute("data-status");
    // The facts line is describe()'s totals, so a positive count and an area with its
    // convention prove the analysis layer ran in the browser too, not just the renderer.
    await expect(page.locator("#facts")).toHaveText(FACTS_LINE);
  });

  // Card PG.3: the facts line is in the served page (scripts/gen-static.mjs) and the stage's foot
  // keeps its row (ruling PG-D6), so the first compile moves nothing: the stage box a plain visit
  // opens on is the one the first compiled plan is drawn in, at a desktop and at a phone width.
  for (const size of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    test(`the first compile leaves the stage where it was (${size.width}×${size.height})`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("/");
      await expect(page.locator("#viewPlan")).toBeVisible();
      const served = await page.locator("#facts").textContent();
      const stage = page.locator(".pz-viewport");
      const before = await stage.boundingBox();
      await pickPlan(page, "Two-bed flat");
      await waitForPlan(page);
      // The facts line was written again, for the plan the compile drew…
      await expect(page.locator("#facts")).not.toHaveText(served ?? "");
      await expect(page.locator("#facts")).toHaveText(
        "74 lines of ArchLang → 4 rooms · 1 other space (hall) · floor area 72.48 m² (net, all spaces) · floor area 80 m² (to wall centre lines, all spaces)",
      );
      const line = page.locator("#facts .facts-line");
      if (size.width === 390) {
        expect(await line.evaluate((el) => el.childNodes[1]?.textContent)).toBe("4 rooms · 1 other space");
        expect(await line.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await line.click();
        await expect(line).toBeFocused();
        expect(
          await line.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
        ).toBe(true);
        await expect(line.locator("span").last()).toBeInViewport({ ratio: 1 });
        await expect(line).toBeInViewport({ ratio: 1 });
      }
      // …and the stage did not move or change size.
      expect(await stage.boundingBox(), "the stage box after the first compile").toEqual(before);
    });
  }

  // Card SR4c (ruling on M2): a plan on `paper` opens framed on its drawing (`drawingOnly`'s
  // viewBox), so the default's room labels are readable at first sight; FIT still fits the sheet.
  test("a plan on paper opens framed on its drawing, and FIT shows the whole sheet", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    /** The drawing's on-screen size over the stage's, on its limiting side: about 0.94 when whole. */
    const sheetOverStage = () =>
      page.evaluate(() => {
        const s = document.querySelector(".pz-stage svg")!.getBoundingClientRect();
        const v = document.querySelector(".pz-viewport")!.getBoundingClientRect();
        return Math.max(s.width / v.width, s.height / v.height);
      });
    /** The median on-screen height of the room labels (layer A-ANNO-TEXT), px. */
    const roomLabelPx = () =>
      page.evaluate(() => {
        const hs = [...document.querySelectorAll(".pz-stage svg #A-ANNO-TEXT text")]
          .map((t) => t.getBoundingClientRect().height)
          .sort((a, b) => a - b);
        return hs[Math.floor(hs.length / 2)] ?? 0;
      });
    await paperHouse(page);
    // Hold the entry module so the first measurement really is the CSS fit, before adoption.
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/assets/index-*.js", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/", { waitUntil: "commit" });
    const built = page.locator(".pz-stage svg[data-prerendered][data-frame]");
    await expect(built).toBeVisible();
    await expect(built).toHaveAttribute("role", "img");
    await expect(built).toHaveAccessibleName(/House/);
    await expect(built).toHaveAttribute("width", "8192");
    await expect.poll(() => built.evaluate((el) => getComputedStyle(el).getPropertyValue("--s"))).not.toBe("");
    await expect.poll(sheetOverStage).toBeGreaterThan(1.05);
    await page.evaluate(() => document.fonts.ready);
    const before = await roomLabelPx();
    expect(before, "room labels readable at first sight").toBeGreaterThanOrEqual(8);
    release();
    await expect(page.locator("#viewPlan")).toBeVisible();
    await expect(page.locator(".pz-stage svg[data-prerendered]")).toHaveCount(0);
    await waitForPlan(page);
    expect(await sheetOverStage(), "adopted sheet still frames the drawing").toBeGreaterThan(1.05);
    expect(await roomLabelPx()).toBeCloseTo(before, 0);
    // FIT: the whole sheet, as ever.
    await page.locator('button[data-pz="fit"]').click();
    await expect.poll(sheetOverStage).toBeLessThan(0.95);
  });

  // A gallery pick frames the drawing once measured. FIT shows the sheet. A later pick without
  // paper must get its own fit even after the visitor has changed the view.
  test("a plan on paper picked from the gallery opens framed on its drawing, and FIT shows the whole sheet", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const sheetOverStage = () =>
      page.evaluate(() => {
        const s = document.querySelector(".pz-stage svg")!.getBoundingClientRect();
        const v = document.querySelector(".pz-viewport")!.getBoundingClientRect();
        return Math.max(s.width / v.width, s.height / v.height);
      });
    await page.goto("/");
    await waitForPlan(page);
    await pickPlan(page, "Courtyard Home");
    await waitForPlan(page);
    await expect.poll(sheetOverStage, { timeout: 10_000 }).toBeGreaterThan(1.05);
    await page.locator('button[data-pz="fit"]').click();
    await expect.poll(sheetOverStage).toBeLessThan(0.95);
    await page.locator('button[data-pz="in"]').click();
    await expect.poll(sheetOverStage).toBeGreaterThan(1.05);
    await pickPlan(page, "Two-bed flat");
    await waitForPlan(page);
    await expect(page.locator('.pz-stage svg [data-arch-id="r_bed2"]').first()).toBeAttached();
    await expect(page.locator(".pz-stage.pz-glide-fast, .pz-stage.pz-glide-base")).toHaveCount(0);
    await expect.poll(sheetOverStage).toBeLessThan(0.95);
    expect(await sheetOverStage()).toBeGreaterThan(0.93);
    const offset = await page.locator(".pz-stage svg").evaluate((el) => {
      const s = el.getBoundingClientRect();
      const v = el.closest(".pz-viewport")!.getBoundingClientRect();
      return Math.max(Math.abs(s.left + s.right - v.left - v.right), Math.abs(s.top + s.bottom - v.top - v.bottom)) / 2;
    });
    expect(offset, "centred on both axes").toBeLessThan(2);
  });

  test("a broken plan shows a status on the stage and a dot on Source", async ({ page }) => {
    // Pure navigation: the plan rides in the hash, which no server sees.
    await page.goto(`/${await shareHash(BROKEN_PLAN)}`);
    await expect(page.locator("html[data-booting]")).toHaveCount(0);
    await expect(page.locator("#status")).toHaveClass(/\berr\b/);
    await expect(page.locator("#status")).toBeVisible();
    await expect(page.locator("#statusText")).toHaveText(/^\d+ errors?$/);
    // View mode: the notice goes to the errors (audit U2), rather than saying where they are.
    await expect(page.locator("#statusAction")).toHaveText("Show in source");
    await expect(page.locator("#statusAction")).toBeVisible();
    await expect(page.locator("#sourceToggle")).toHaveAttribute("data-status", "err");
  });

  test("serves one H1 in the header and the lede in the facts line before any JavaScript runs", async ({ page }) => {
    // `waitUntil: "commit"` returns as soon as the response's first bytes are committed —
    // before the module script has loaded, let alone executed. Anything asserted here is
    // therefore in the SERVED HTML, which is all a search or answer crawler ever sees
    // (no AI crawler executes JavaScript). Asserting it after hydration would prove
    // nothing: the app could be painting the prose itself and every crawler would still
    // read an empty body.
    await page.goto("/", { waitUntil: "commit" });
    await expectHeadingAndLede(page, false);
  });

  test("the H1 and the lede are the same after the app is up, and the intro band is gone", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await expectHeadingAndLede(page);
    // The lede sits at the right of the facts line, beside the facts, on one row at this width.
    const [facts, lede] = await Promise.all([
      page.locator("#facts").boundingBox(),
      page.locator(".facts-row .lede").boundingBox(),
    ]);
    if (!facts || !lede) throw new Error("missing a box");
    expect(lede.x, "the lede is right of the facts").toBeGreaterThanOrEqual(facts.x + facts.width);
    expect(Math.abs(lede.y + lede.height / 2 - (facts.y + facts.height / 2)), "on the facts' row").toBeLessThan(8);
  });
  test("the facts and the lede are the stage's foot under the 3D preview too, not the drawing's alone", async ({
    page,
  }) => {
    await page.goto("/#3d");
    await expect(page.locator("html[data-booting]")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator("#preview3d")).toHaveClass(/\bactive\b/);
    await expect(page.locator(".pz-viewport")).toBeHidden();
    await expectHeadingAndLede(page);
    await expect(page.locator("#facts")).toBeVisible();
    // Under the 3D view, outside both views: the switch flips the view above it, not the foot.
    const [stage, foot] = await Promise.all([
      page.locator("#preview3d").boundingBox(),
      page.locator("#factsRow").boundingBox(),
    ]);
    if (!stage || !foot) throw new Error("missing a box");
    expect(foot.y, "the foot is under the 3D view").toBeGreaterThanOrEqual(stage.y + stage.height - 1);
    await expect(page.locator("#preview3d #factsRow, #preview #factsRow")).toHaveCount(0);
    // Edit mode's Facts tab says the facts itself: the foot steps aside there, and comes back on Plan.
    await enterEdit(page);
    await page.locator("#tab-facts").click();
    await expect(page.locator("#factsRow")).toBeHidden();
    await page.locator("#tab-preview").click();
    await expect(page.locator(".facts-row .lede")).toBeVisible();
  });

  test("populates the plan gallery and the lint-profile selector", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    expect(await page.locator("#gallery .gal-card").count()).toBeGreaterThan(1);
    // The lint profiles belong to the Checks tab, which is edit mode's.
    await enterEdit(page);
    await expect.poll(() => page.locator("#lintProfile option").count()).toBeGreaterThan(0);
  });

  test("switching examples loads a different plan", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    const before = await page.locator(".pz-stage svg").innerHTML();
    await pickPlan(page, "Two-bed flat");
    await expect
      .poll(async () => (await page.locator(".pz-stage svg").innerHTML()) !== before, { timeout: 5000 })
      .toBe(true);
  });
});

test.describe("boot without JavaScript", { tag: "@prod" }, () => {
  test.use({ javaScriptEnabled: false });

  test("the page still shows the default drawing, the H1 in the header and the lede in the facts line", async ({
    page,
  }) => {
    // The drawing is written into index.html at build time (scripts/gen-static.mjs), so a
    // crawler, a reader with JavaScript off and the first paint all get it.
    await page.goto("/");
    const svg = page.locator(".pz-stage svg[data-prerendered]");
    await expect(svg).toHaveCount(1);
    await expect(svg).toBeVisible();
    await expect(svg).toHaveAttribute("viewBox", /^[\d.\-\s]+$/);
    await expect(svg).toHaveAttribute("role", "img");
    expect(await svg.locator("path, rect, line, polyline, polygon").count()).toBeGreaterThan(0);
    // The default example's own drawing: its title block names it.
    await expect(svg).toContainText(DEFAULT_PLAN.title);
    // Fitted to the stage by CSS alone, the way pan-zoom.ts's first fit fits it once the app runs:
    // centred, and filling the stage's LIMITING side to FIT_PAD (94 %). What is fitted is the frame:
    // a plan on `paper` frames its drawing (`data-frame`, card SR4c), any other its whole viewBox.
    // A width floor would be the wrong measure: a frame about as tall as it is wide fits a
    // 1280 px-wide stage by its height, and its width follows the stage's height.
    const [whole, stage, boxes] = await Promise.all([
      svg.boundingBox(),
      page.locator(".pz-viewport").boundingBox(),
      svg.evaluate((el) => [el.getAttribute("viewBox"), el.getAttribute("data-frame")]),
    ]);
    expect(whole && stage).toBeTruthy();
    const [vb, fr] = boxes.map((s) => (s ? s.trim().split(/\s+/).map(Number) : null));
    const k = whole!.width / vb![2]!;
    const box = fr
      ? {
          x: whole!.x + (fr[0]! - vb![0]!) * k,
          y: whole!.y + (fr[1]! - vb![1]!) * k,
          width: fr[2]! * k,
          height: fr[3]! * k,
        }
      : whole!;
    const fill = Math.max(box.width / stage!.width, box.height / stage!.height);
    expect(fill, "fills the stage's limiting side to 94 %").toBeGreaterThan(0.93);
    expect(fill).toBeLessThan(0.95);
    expect(Math.abs(box.x + box.width / 2 - (stage!.x + stage!.width / 2)), "centred across").toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - (stage!.y + stage!.height / 2)), "centred down").toBeLessThan(2);
    // …in a stage that is most of the page, as in view mode with JavaScript (PS-D5: >= 70 %).
    const view = page.viewportSize()!;
    expect((stage!.width * stage!.height) / (view.width * view.height), "the stage's share").toBeGreaterThanOrEqual(
      0.7,
    );
    await expectHeadingAndLede(page);
    // The gallery's trigger names the plan on screen, also with no script.
    await expect(page.locator("#planName")).toHaveText(splitLabel(DEFAULT_PLAN.label).name);
    await expect(page.locator('#gallery .gal-card[aria-current="true"]')).toHaveAttribute(
      "data-label",
      DEFAULT_PLAN.label,
    );
  });
});

/**
 * Every request for the compiler's chunk, the example sources' (card MP5) or the header actions',
 * which the idle import warms (card RM0.7f), or the fix texts a copied prompt quotes (card RM9.447).
 */
function watchCompiler(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (/\/assets\/(?:compiler|examples|actions|fix-text)-[^/]+\.js(?:\?.*)?$/.test(r.url())) seen.push(r.url());
  });
  return seen;
}
const COMPILER_CHUNK = /\/assets\/compiler-[^/]+\.js(?:\?.*)?$/;
const ACTIONS_CHUNK = /\/assets\/actions-[^/]+\.js(?:\?.*)?$/;

/**
 * Card MP5 (ruling MP-D4): a visit on the built-in plan pays only for what it uses. The page holds
 * the drawing as the live render draws it, its facts line and its rooms' facts, so boot compiles
 * nothing; the compiler loads on the first use, or when the browser is idle, never on idle under
 * Save-Data or 2g. Navigation and DOM reads only, so the `@prod` tag holds.
 */
test.describe("boot without compiling (card MP5)", { tag: "@prod" }, () => {
  for (const [name, connection] of [
    ["Save-Data", SAVE_DATA],
    ["a 2g connection", { saveData: false, effectiveType: "2g" }],
  ] as const) {
    test(`a plain visit under ${name} requests no compiler before a use`, async ({ page }) => {
      await emulateConnection(page, connection);
      const seen = watchCompiler(page);
      await page.goto("/");
      // The module has run (it shows the Plan | 3D switch, `#viewPlan`) and the facts line is there, uncompiled.
      await expect(page.locator("#viewPlan")).toBeVisible();
      await expect(page.locator("#facts")).toHaveText(FACTS_LINE);
      await expect(page.locator(".pz-stage svg")).toBeVisible();
      // Well past the idle load's timeout (main.ts `IDLE_TIMEOUT_MS`, 4 s): it never came.
      await page.waitForTimeout(5000);
      expect(seen, "no compiler, example or actions chunk before a use").toEqual([]);
      await expect(page.locator("html[data-booting]")).toHaveCount(1);
      await expect(page.locator("#status")).not.toHaveClass(/\b(show|busy|err)\b/);
    });
  }

  test("with no Save-Data the compiler is imported when the browser is idle, and nothing is redrawn", async ({
    page,
  }) => {
    // Tag the built-in drawing as soon as the document is parsed (the module, which adopts it in
    // place, has run by then; the idle import waits for `load`).
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const el = document.querySelector(".pz-stage svg") as (Element & { __built?: boolean }) | null;
        if (el) el.__built = true;
      });
    });
    const seen = watchCompiler(page);
    await page.goto("/");
    await waitForPlan(page);
    expect(
      seen.some((u) => COMPILER_CHUNK.test(u)),
      "the idle import fetched the compiler",
    ).toBe(true);
    // …and the header actions (card RM0.7f), so the first
    // use after an idle visit renders without waiting on them.
    expect(
      seen.some((u) => ACTIONS_CHUNK.test(u)),
      "the idle import fetched the header actions",
    ).toBe(true);
    // Imported, not compiled: the drawing on screen is still the element built into the page.
    await page.waitForTimeout(500);
    expect(
      await page.locator(".pz-stage svg").evaluate((el) => (el as Element & { __built?: boolean }).__built === true),
      "the built-in drawing was not replaced",
    ).toBe(true);
    await expect(page.locator(".pz-stage svg")).toHaveCount(1);
    await expect(page.locator("#facts")).toHaveText(FACTS_LINE);
    await expect(page.locator("#statusText")).toHaveText(/^(ready|\d+ warnings?)$/);
  });

  test("under Save-Data a shape click marks the built-in drawing without fetching the compiler", async ({ page }) => {
    await emulateConnection(page, SAVE_DATA);
    const seen = watchCompiler(page);
    await page.goto("/");
    await expect(page.locator("#viewPlan")).toBeVisible();
    const sofa = page.locator('.pz-stage svg [data-arch-kind="furniture"][data-arch-primary][data-arch-id^="sofa"]');
    await sofa.click({ force: true });
    await expect(sofa).toHaveClass(/pg-mark/);
    expect(seen.filter((url) => COMPILER_CHUNK.test(url))).toEqual([]);

    // The same observer must see the compiler when Source actually needs it.
    await page.locator("#sourceToggle").click();
    await expect(page.locator(".cm-content")).toBeVisible();
    expect(seen.some((url) => COMPILER_CHUNK.test(url))).toBe(true);
  });

  test("a returning visitor whose draft is the built-in plan opens on it, with no compile", async ({ page }) => {
    await emulateConnection(page, SAVE_DATA);
    await page.goto("/");
    const html = await (await page.request.get("/")).text();
    const data = /<script type="application\/json" id="planData">([^<]*)<\/script>/.exec(html);
    const { source } = JSON.parse(data?.[1] ?? "{}") as { source: string };
    await page.evaluate((s) => localStorage.setItem("archlang.pg.source", s), source);
    const seen = watchCompiler(page);
    await page.reload();
    await expect(page.locator("#viewPlan")).toBeVisible();
    await expect(page.locator("html")).not.toHaveClass(/pg-other/);
    await expect(page.locator(".pz-stage svg")).toBeVisible();
    await expect(page.locator("#facts")).toHaveText(FACTS_LINE);
    await page.waitForTimeout(1000);
    expect(seen, "no compile at boot").toEqual([]);
    // A draft that differs from it is another plan, as before.
    await page.evaluate((s) => localStorage.setItem("archlang.pg.source", `${s}\n`), source);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/pg-other/);
    await expect(page.locator("html[data-booting]")).toHaveCount(0, { timeout: 15_000 });
  });

  const uses: [string, (page: Page) => Promise<void>, (page: Page) => Promise<void>][] = [
    [
      "the gallery's first open, and the plan picked in it",
      (page) => page.locator("#planPicker").click(),
      async (page) => {
        await expect(page.locator("#galleryPanel")).toBeVisible();
        const before = await page.locator(".pz-stage svg").innerHTML();
        await page.locator('#gallery .gal-card[data-label="Two-bed flat"]').click();
        await expect.poll(async () => (await page.locator(".pz-stage svg").innerHTML()) !== before).toBe(true);
      },
    ],
    [
      "the 3D switch",
      (page) => page.locator("#view3d").click(),
      async (page) => {
        await expect(page.locator("#preview3d")).toHaveClass(/\bactive\b/);
        await expect(page.locator("#preview3d :is(canvas, .p3d-message):visible").first()).toBeVisible({
          timeout: 15_000,
        });
      },
    ],
    [
      "Source (edit mode)",
      (page) => page.locator("#sourceToggle").click(),
      async (page) => {
        await expect(page.locator(".cm-content")).toBeVisible();
        await expect(page.locator(".cm-content")).toContainText(`plan "${DEFAULT_PLAN.title}"`);
      },
    ],
  ];
  for (const [use, act, works] of uses) {
    test(`under Save-Data, ${use} loads the compiler and works`, async ({ page }) => {
      await emulateConnection(page, SAVE_DATA);
      const seen = watchCompiler(page);
      await page.goto("/");
      await expect(page.locator("#viewPlan")).toBeVisible();
      expect(seen, "nothing before the use").toEqual([]);
      const request = page.waitForRequest(COMPILER_CHUNK);
      await act(page);
      await request;
      await expect(page.locator("html[data-booting]")).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator("html[data-boot-failed]")).toHaveCount(0);
      await works(page);
    });
  }

  test("the facts line and the plan's data are in the served HTML", async ({ page }) => {
    const html = await (await page.request.get("/")).text();
    const served = servedFacts(html);
    expect(served).toMatch(FACTS_LINE);
    const data = /<script type="application\/json" id="planData">([^<]*)<\/script>/.exec(html);
    expect(data, "the served page holds the plan's data").not.toBeNull();
    const { source, summary, warnings } = JSON.parse(data?.[1] ?? "{}") as {
      source: string;
      summary: { rooms: unknown[] };
      warnings: number;
    };
    expect(source).toContain(`plan "${DEFAULT_PLAN.title}"`);
    expect(summary.rooms.length).toBeGreaterThan(0);
    expect(Number.isInteger(warnings)).toBe(true);
    // The app says the same once it has compiled the plan itself (on a use: Share opened).
    await emulateConnection(page, SAVE_DATA);
    await page.goto("/");
    await page.locator("#share > summary").click();
    await expect(page.locator("html[data-booting]")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator("#copyLink")).toBeEnabled();
    await expect(page.locator("#facts")).toHaveText(served);
  });

  test("the built-in drawing is the one the live render draws, so nothing jumps when it lands", async ({ page }) => {
    await emulateConnection(page, SAVE_DATA);
    await page.goto("/");
    await expect(page.locator("#viewPlan")).toBeVisible();
    const svg = page.locator(".pz-stage svg");
    const read = () =>
      svg.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return {
          // The root's own attributes, by name (their order is the parser's, not the drawing's).
          attrs: Object.fromEntries([...el.attributes].map((a) => [a.name, a.value]).sort()),
          viewBox: el.getAttribute("viewBox"),
          inner: el.innerHTML,
          spans: el.querySelectorAll("[data-span]").length,
          box: [box.x, box.y, box.width, box.height].map((n) => Math.round(n)),
          built: (el as Element & { __built?: boolean }).__built === true,
        };
      });
    await svg.evaluate((el) => {
      (el as Element & { __built?: boolean }).__built = true;
    });
    const built = await read();
    expect(built.spans, "the built-in drawing is annotated as the live render is").toBeGreaterThan(0);
    // A use (Share opened) brings the compiler in, and its render replaces the element.
    await page.locator("#share > summary").click();
    await expect(page.locator("html[data-booting]")).toHaveCount(0, { timeout: 15_000 });
    const live = await read();
    expect(live.built, "the live render drew a new element").toBe(false);
    expect(live.viewBox).toBe(built.viewBox);
    expect(live.spans).toBe(built.spans);
    // The root's children, byte for byte, and the root's own attributes, every one: the adopted
    // root has dropped what only the no-script page carries (role, aria-label, style).
    expect(live.inner === built.inner, "the same children, byte for byte").toBe(true);
    expect(live.attrs, "the same root attributes").toEqual(built.attrs);
    expect(live.box, "in the same place, at the same size").toEqual(built.box);
  });

  // Card SR4c: a default with storeys is drawn at its lowest storey and shows its storey switcher
  // with the drawing, before any compile; a storey picked is a use, which compiles and draws it.
  test("a default with storeys shows its switcher before any compile, and a storey picked is drawn", async ({
    page,
  }) => {
    await paperHouse(page);
    const levels = [1, 2];
    await emulateConnection(page, SAVE_DATA);
    const seen = watchCompiler(page);
    await page.goto("/");
    const buttons = page.locator("#storeys button");
    await expect(page.locator("#storeys")).toBeVisible();
    await expect(buttons).toHaveText(levels.map((n) => `L${n}`));
    await expect(buttons.first()).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#facts")).toHaveText(new RegExp(` · level ${levels[0]}$`));
    await expect(page.locator(".pz-stage svg")).toContainText("Hall");
    expect(seen, "the switcher needs no compile").toEqual([]);
    const before = await page.locator(".pz-stage svg").innerHTML();
    await buttons.nth(1).click();
    await expect(page.locator("html[data-booting]")).toHaveCount(0, { timeout: 15_000 });
    await waitForPlan(page);
    await expect(buttons.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".pz-stage svg")).toContainText("Study");
    await expect.poll(() => page.locator(".pz-stage svg").innerHTML()).not.toBe(before);
    await expect(page.locator("#facts")).toHaveText(new RegExp(` · level ${levels[1]}$`));
  });
});
