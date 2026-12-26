import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import type * as Core from "../../dist/index.js";
import type { buildReviewSheet as BuildReviewSheet } from "../../src/cli/review.js";
import { CHECKS_SAMPLE, SAMPLE_GROUP, SAMPLES, sampleSource } from "../src/samples.js";
import {
  BROKEN_PLAN,
  countCompiles,
  downloadFromShare,
  enterEdit,
  expectPlanNamed,
  gotoEdit,
  openGallery,
  openShare,
  pickPlan,
  planCard,
  setEditorSource,
  SIMPLE_PLAN,
  shareHash,
  waitForPlan,
  watchStatus,
} from "./fixtures.js";

/**
 * Checks (card P6): the drawing toolbar's layer toggle (PG-D3) draws the review rings `arch preview
 * --review` draws, from the same function (`buildReviewSheet`, built as `dist/cli/review.js`), and
 * lists one finding per compile or lint warning, with its fix hint. Every expectation below is
 * computed here by that function and by the core, never typed in. Untagged (no `@prod`): a deploy
 * lag on the live site is no bug.
 */

/** A deliberate, fixable plan: a 600 mm entrance door (two findings) and a store with no door. Every
 *  value is on its `grid 100` (the exterior wall is written 200, as the grid draws it), so no
 *  finding is a `W_GRID_SNAPPED` (RM1.4). */
const CHECKS_PLAN = `plan "Checks" {
  units mm
  grid 100
  wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall interior thickness 100 { (4000,0) (4000,4000) }
  room id=main at (0,0) size 4000x4000 label "Living" uses living
  room id=store at (4000,0) size 2000x4000 label "Store" uses storage
  door at (2000,4000) width 600 wall exterior hinge left swing in
  window at (0,2000) width 1500 wall exterior
}`;
/** Its fixed twin: the door widened, and a door into the store. */
const CHECKS_FIXED = CHECKS_PLAN.replace("width 600", "width 900").replace(
  "  window at",
  "  door at (4000,2000) width 900 wall interior hinge left swing in\n  window at",
);

/** The built core, loaded when a case runs, never at collection: the nightly `@prod` job builds nothing
 *  and Playwright loads every spec file before it applies `--grep`. */
const loadCore = async (): Promise<typeof Core> =>
  (await import(new URL("../../dist/index.js", import.meta.url).href)) as typeof Core;

const review = async (): Promise<typeof BuildReviewSheet> =>
  (
    (await import(new URL("../../dist/cli/review.js", import.meta.url).href)) as {
      buildReviewSheet: typeof BuildReviewSheet;
    }
  ).buildReviewSheet;

const checksBtn = (page: Page) => page.locator("#checks");
const items = (page: Page) => page.locator(".checks-list button[data-n]");
const overlay = (page: Page) => page.locator(".pz-stage svg g.pg-checks");

/** One group of the review sheet, as markup. */
function sheetGroup(svg: string, id: string): string {
  const open = `<g id="${id}">`;
  const from = svg.indexOf(open) + open.length;
  return svg.slice(from, svg.indexOf("</g>", from));
}

/** Markup re-serialised by the browser's own SVG parser, so two spellings of one tree compare equal. */
const canonical = (page: Page, markup: string) =>
  page.evaluate(
    (m) =>
      new XMLSerializer().serializeToString(
        new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${m}</svg>`, "image/svg+xml")
          .documentElement,
      ),
    markup,
  );

async function download(page: Page, format: string): Promise<Buffer> {
  const d = await downloadFromShare(page, format);
  return (await import("node:fs/promises")).readFile((await d.path())!);
}

async function copySvg(page: Page): Promise<string> {
  const status = await watchStatus(page);
  await openShare(page);
  await page.locator("#copySvg").click();
  await status.expectFlash("SVG copied");
  return page.evaluate(() => navigator.clipboard.readText());
}

async function turnOn(page: Page) {
  await checksBtn(page).click();
  await expect(checksBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".checks")).toBeVisible();
}

/**
 * `waitForPlan` for a visit whose plan does not compile: no drawing comes, so the app is waited for,
 * and its verdict (and, in edit mode, the editor).
 */
async function gotoBroken(page: Page, hash: string, mode: "view" | "edit" = "view") {
  await page.goto(`/${hash}${mode === "edit" ? "&edit" : ""}`);
  await expect(page.locator("html[data-booting]")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator("html[data-rendering]")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator("#status")).toHaveClass(/err/);
  if (mode === "edit") await expect(page.locator(".cm-content")).toBeVisible();
}

test.describe("checks", () => {
  test("off by default, a layer toggle on the drawing's toolbar beside Paths, and not remembered", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await expect(checksBtn(page)).toBeVisible();
    // On the stage's floating toolbar (ruling PG-D3), next to Paths; no longer in the header.
    await expect(page.locator(".pz-toolbar #checks")).toHaveCount(1);
    await expect(page.locator("header #checks")).toHaveCount(0);
    expect(await checksBtn(page).evaluate((b) => (b.nextElementSibling as HTMLElement | null)?.dataset.pz)).toBe(
      "paths",
    );
    await expect(checksBtn(page)).toHaveAttribute("aria-pressed", "false");
    await expect(overlay(page)).toHaveCount(0);
    await turnOn(page);
    // The default plan is clean: nothing found, and the rules read are named.
    await expect(page.locator(".checks-head")).toHaveText("Checks · default rules: nothing found");
    await page.reload();
    await waitForPlan(page);
    await expect(checksBtn(page)).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(".checks")).toHaveCount(0);
  });

  test("a clean plan points at the sample with one thing to fix, which the gallery offers", async ({ page }) => {
    const sheet = (await review())(sampleSource(CHECKS_SAMPLE)!);
    if ("kind" in sheet) throw new Error(sheet.kind);
    expect(sheet.marks).toHaveLength(1);
    await page.goto("/");
    await waitForPlan(page);
    // The gallery lists it under its own group, the last, after the examples; as a button, since
    // it has no static page, so no crawlable link points at it.
    const sampleGroup = page.locator("#gallery .gal-group").last();
    await expect(sampleGroup).toHaveAttribute("data-group", SAMPLE_GROUP);
    await expect(sampleGroup).toHaveAttribute("data-sample", "");
    await expect(sampleGroup.locator(".gal-card")).toHaveCount(SAMPLES.length);
    expect(
      await sampleGroup.locator("button.gal-card").evaluateAll((els) => els.map((e) => e.getAttribute("data-label"))),
    ).toEqual(SAMPLES.map((s) => s.label));
    await expect(page.locator(`#gallery a.gal-card[data-label="${CHECKS_SAMPLE}"]`)).toHaveCount(0);
    await turnOn(page);
    await page.getByRole("button", { name: `Try “${CHECKS_SAMPLE}” →` }).click();
    await expectPlanNamed(page, CHECKS_SAMPLE);
    // Exactly the one finding the review sheet makes of it, ringed, with its hint.
    await expect(items(page)).toHaveCount(1);
    await expect(items(page).locator("code")).toHaveText(sheet.marks[0]!.code);
    await expect(items(page).locator(".checks-fix")).toHaveText(/^Fix: .*window/);
    const shown = await page.locator(".pz-stage svg g.pg-checks-rings").innerHTML();
    expect(await canonical(page, shown)).toBe(await canonical(page, sheetGroup(sheet.svg, "rv-rings")));
  });

  test("the rings are the review sheet's, one finding per compile or lint warning", async ({ page }) => {
    const buildReviewSheet = await review();
    const core = await loadCore();
    const sheet = buildReviewSheet(CHECKS_PLAN);
    if ("kind" in sheet) throw new Error(`the fixture has no review sheet: ${sheet.kind}`);
    const warnings = [...(core.compile(CHECKS_PLAN).diagnostics ?? []), ...core.lint(CHECKS_PLAN)].filter(
      (d) => d.severity === "warning",
    );
    // One finding per warning, and the fixture really has some, of both kinds of ring.
    expect(sheet.marks).toHaveLength(warnings.length);
    expect(warnings.length).toBeGreaterThanOrEqual(2);
    expect(sheet.marks.map((m) => m.code).sort()).toEqual(warnings.map((d) => d.code).sort());

    await page.goto(`/${await shareHash(CHECKS_PLAN)}`);
    await waitForPlan(page);
    await turnOn(page);
    await expect(items(page)).toHaveCount(sheet.marks.length);
    for (const [i, m] of sheet.marks.entries()) {
      const item = items(page).nth(i);
      await expect(item).toHaveAttribute("data-n", String(m.n));
      await expect(item.locator("code")).toHaveText(m.code);
      // The list sets the words in Markdown backticks in the source's type (card RM9.522).
      const plain = (s: string) => s.replaceAll("`", "");
      await expect(item).toContainText(plain(m.message));
      // The fix hint the diagnostic carries: its first hint, else its code's catalogued fix.
      const d = warnings.find((w) => w.code === m.code && w.message === m.message)!;
      const j = core.diagnosticToJson(CHECKS_PLAN, d);
      const fix = j.hints?.[0] ?? j.fix;
      if (fix) await expect(item.locator(".checks-fix").first()).toHaveText(`Fix: ${plain(fix)}`);
    }
    // The rings and their numbered tags on screen are the sheet's own groups, element for element.
    const shown = await page.evaluate(() => ({
      rings: document.querySelector(".pz-stage svg g.pg-checks-rings")!.innerHTML,
      tags: document.querySelector(".pz-stage svg g.pg-checks-tags")!.innerHTML,
    }));
    expect(await canonical(page, shown.rings)).toBe(await canonical(page, sheetGroup(sheet.svg, "rv-rings")));
    expect(await canonical(page, shown.tags)).toBe(await canonical(page, sheetGroup(sheet.svg, "rv-tags")));
    // One tag badge per ringed finding: each finding on the list is numbered on the drawing.
    const ringedMarks = sheet.marks.reduce((k, m) => k + m.ringed.length, 0);
    await expect(page.locator(".pz-stage svg g.pg-checks-tags circle")).toHaveCount(ringedMarks);

    // Its fixed twin clears: no finding, no ring.
    await page.goto("about:blank");
    await page.goto(`/${await shareHash(CHECKS_FIXED)}`);
    await waitForPlan(page);
    await turnOn(page);
    await expect(page.locator(".checks-head")).toHaveText("Checks · default rules: nothing found");
    await expect(page.locator(".pz-stage svg g.pg-checks-rings > *")).toHaveCount(0);
  });

  test("toggling Checks changes the drawing on screen, never an export", async ({ page }) => {
    // The PDF is a pure function of the Scene (a fixed date and so a fixed file id); the clock
    // stays fixed and the id masked, as when jsPDF stamped both.
    await page.clock.setFixedTime(new Date("2026-01-01T00:00:00Z"));
    await page.goto(`/${await shareHash(CHECKS_PLAN)}`);
    await waitForPlan(page);
    const pdfBody = (b: Buffer) => b.toString("latin1").replace(/\/ID \[[^\]]*\]/, "/ID []");
    const before = {
      svg: await copySvg(page),
      dxf: await download(page, "dxf"),
      png: await download(page, "png"),
      pdf: pdfBody(await download(page, "pdf")),
    };
    const displayed = await page.locator(".pz-stage svg").innerHTML();
    await turnOn(page);
    await expect(overlay(page)).toHaveCount(1);
    expect(await page.locator(".pz-stage svg").innerHTML()).not.toBe(displayed);
    expect(await copySvg(page)).toBe(before.svg);
    expect((await download(page, "dxf")).equals(before.dxf), "DXF").toBe(true);
    expect((await download(page, "png")).equals(before.png), "PNG").toBe(true);
    expect(pdfBody(await download(page, "pdf"))).toBe(before.pdf);
    // And off again: the overlay is gone.
    await checksBtn(page).click();
    await expect(checksBtn(page)).toHaveAttribute("aria-pressed", "false");
    await expect(overlay(page)).toHaveCount(0);
    await expect(page.locator(".checks")).toBeHidden();
  });

  test("the list is keyboard reachable; a finding highlights its ring, and in edit mode its statement", async ({
    page,
  }) => {
    const sheet = (await review())(CHECKS_PLAN);
    if ("kind" in sheet) throw new Error(sheet.kind);
    await page.goto(`/${await shareHash(CHECKS_PLAN)}`);
    await waitForPlan(page);
    await turnOn(page);
    // From the toggle, Tab reaches the list.
    await checksBtn(page).focus();
    let reached = false;
    for (let i = 0; i < 30 && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = await page.evaluate(() => !!document.activeElement?.closest(".checks-list"));
    }
    expect(reached, "Tab never reached the Checks list").toBe(true);
    await page.keyboard.press("Enter");
    const chosen = page.locator(".checks-list button[aria-current='true']");
    await expect(chosen).toHaveCount(1);
    const n = Number(await chosen.getAttribute("data-n"));
    const mark = sheet.marks.find((m) => m.n === n)!;
    await expect(page.locator(".pz-stage svg g.pg-checks-hl rect")).toHaveCount(mark.ringed.length);
    // Enter again lets it go.
    await page.keyboard.press("Enter");
    await expect(chosen).toHaveCount(0);
    await expect(page.locator(".pz-stage svg g.pg-checks-hl rect")).toHaveCount(0);

    // In edit mode the list is the Checks tab's first section, listed whether or not the rings are
    // drawn, and a finding puts the caret on its statement.
    await page.goto("about:blank");
    await gotoEdit(page, await shareHash(CHECKS_PLAN));
    await page.locator("#tab-checks").click();
    await expect(page.locator("#checksView .checks")).toBeVisible();
    await expect(page.locator("#checksView .checks-list button[data-n]")).toHaveCount(sheet.marks.length);
    await expect(checksBtn(page)).toHaveAttribute("aria-pressed", "false");
    await expect(overlay(page)).toHaveCount(0);
    const door = sheet.marks.find((m) => m.code === "W_DOOR_CLEARANCE")!;
    await items(page)
      .filter({ has: page.locator("code", { hasText: door.code }) })
      .click();
    const line = CHECKS_PLAN.slice(0, door.span![0]).split("\n").length;
    await expect(page.locator(".cm-activeLine")).toHaveText(CHECKS_PLAN.split("\n")[line - 1]!);
  });

  test("in edit mode the toggle rings the drawing, and its list stays in the Checks tab", async ({ page }) => {
    const sheet = (await review())(CHECKS_PLAN);
    if ("kind" in sheet) throw new Error(sheet.kind);
    await gotoEdit(page, await shareHash(CHECKS_PLAN));
    await checksBtn(page).click();
    await expect(checksBtn(page)).toHaveAttribute("aria-pressed", "true");
    await expect(overlay(page)).toHaveCount(1);
    // No list floating over the drawing in edit mode: it is the Checks tab's.
    await expect(page.locator(".pz-viewport .checks")).toHaveCount(0);
    await page.locator("#tab-checks").click();
    await expect(page.locator("#checksView .checks-list button[data-n]")).toHaveCount(sheet.marks.length);
    // Back to view mode: the list floats over the drawing again, beside the rings.
    await page.locator("#tab-preview").click();
    await page.locator("#sourceToggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "view");
    await expect(page.locator(".pz-viewport .checks")).toBeVisible();
    await expect(overlay(page)).toHaveCount(1);
  });

  // Card RM9.356: the review reads the library the drawing read. It used to compile without one, so
  // every import of this plan was E_IMPORT_NOT_FOUND and Checks said the plan does not compile.
  const readExample = (name: string) =>
    readFileSync(new URL(`../../examples/${name}.arch`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");
  const KIT = readExample("showcase/kit-of-parts");
  const KIT_LABEL = "Kit of Parts (components)";
  const FOUND_NOTHING = "Checks · default rules: nothing found";

  test("a plan that imports its parts is checked in both modes, and its exports stay as they were", async ({
    page,
  }) => {
    await page.goto(`/${await shareHash(KIT)}`);
    await waitForPlan(page);
    const before = await copySvg(page);
    await turnOn(page);
    await expect(page.locator(".checks-head")).toHaveText(FOUND_NOTHING);
    await expect(overlay(page)).toHaveCount(1);
    expect(await copySvg(page)).toBe(before);
    await page.goto("about:blank");
    await gotoEdit(page, await shareHash(KIT));
    await page.locator("#tab-checks").click();
    await expect(page.locator("#checksView .checks-head")).toHaveText(FOUND_NOTHING);
  });

  test("an imported plan's one missing window is ringed and listed; an import that is not there is named", async ({
    page,
  }) => {
    const missing = KIT.replace(/^ *window casement on r_bed2\.top.*\n/m, "");
    expect(missing).not.toBe(KIT);
    await gotoEdit(page, await shareHash(missing));
    await checksBtn(page).click();
    await expect(page.locator(".pz-stage svg g.pg-checks-tags circle")).toHaveCount(1);
    await page.locator("#tab-checks").click();
    await expect(items(page)).toHaveCount(1);
    await expect(items(page).locator("code")).toHaveText("W_BEDROOM_NO_WINDOW");
    await expect(items(page)).toContainText("Bedroom 2");
    await setEditorSource(page, KIT);
    await expect(page.locator(".checks-head")).toHaveText(FOUND_NOTHING);
    // A real import error stays one: named, and never "nothing found".
    await setEditorSource(page, KIT.replace("lib/bathrooms.arch", "lib/nope.arch"));
    await expect(page.locator(".checks-list")).toContainText("lib/nope.arch");
    await expect(page.locator(".checks-head")).toHaveText("Checks · default rules");
    await setEditorSource(page, KIT);
    await expect(page.locator(".checks-head")).toHaveText(FOUND_NOTHING);
  });

  const LIBRARY = /\/assets\/bundled-libs-[\w-]+\.js$/;
  const LIBRARY_FAILED = "The parts library did not load, so the plan is not checked.";
  test("a library that fails to load leaves no old verdict, and the same plan recovers when asked again", async ({
    page,
  }) => {
    let down = true;
    await page.route(LIBRARY, (r) => (down ? r.abort() : r.continue()));
    await page.goto("/");
    await waitForPlan(page);
    await turnOn(page);
    await expect(page.locator(".checks-head")).toHaveText(FOUND_NOTHING);
    await pickPlan(page, KIT_LABEL);
    await expect(page.locator(".checks-list")).toContainText("not checked");
    await expect(page.locator(".checks-head")).toHaveText("Checks · default rules");
    await expect(page.locator(".checks-list")).toHaveText(LIBRARY_FAILED);
    down = false;
    await checksBtn(page).click();
    await checksBtn(page).click();
    await expect(page.locator(".checks-head")).toHaveText(FOUND_NOTHING);
    await expect(page.locator('.pz-stage svg [data-arch-kind="furniture"]').first()).toBeAttached();
  });

  // Card RM9.357: choosing a finding brings its ring, its number and the walls round it clear of the
  // panels over the drawing. Seen as a visitor would: what is topmost at the ring's own edge.
  const COPIES = `plan "Copies" {
  units mm
  for i in 0..2 {
    room at (i * 4000, 0) size 4000x4000 label "Bedroom" uses bedroom
  }
  walls from rooms exterior 200 partition 100
}`;
  /** Whether the chosen finding's every ring, and its badge, are on screen with nothing over them, and
   *  the view has come to rest: a drag in the middle of a glide would keep a place on the way. */
  const seen = (page: Page) =>
    page.evaluate(() => {
      const view = document.querySelector(".pz-viewport")!;
      if (document.querySelector(".pz-stage.pz-glide-fast, .pz-stage.pz-glide-base")) return false;
      const n = document.querySelector(".checks-list button[aria-current='true'] .checks-n")?.textContent;
      const rings = [...document.querySelectorAll(".pz-stage svg g.pg-checks-hl rect")];
      const badges = [...document.querySelectorAll(".pz-stage svg g.pg-checks-tags circle")].filter(
        (c) => c.nextElementSibling?.textContent === n,
      );
      const clear = (el: Element) => {
        const r = el.getBoundingClientRect();
        return [0.02, 0.5, 0.98].every((x) =>
          [0.02, 0.5, 0.98].every((y) => {
            const top = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
            return !!top && view.contains(top) && !top.closest(".checks, .pz-toolbar, .knobs, .knobs-tip, .room-card");
          }),
        );
      };
      return rings.length > 0 && badges.length > 0 && [...rings, ...badges].every(clear);
    });
  const viewOf = (page: Page) => page.locator(".pz-stage").evaluate((s) => (s as HTMLElement).style.transform);
  const scaleOf = (transform: string) => Number(/scale\(([^)]+)\)/.exec(transform)![1]);
  /** Drag the drawing by hand, from a point of the stage no panel covers. */
  async function dragDrawing(page: Page, dx: number, dy: number) {
    const from = await page.evaluate(() => {
      const r = document.querySelector(".pz-viewport")!.getBoundingClientRect();
      for (let y = r.bottom - 8; y > r.top; y -= 12)
        for (let x = r.left + 8; x < r.right; x += 12)
          if (
            document.elementFromPoint(x, y)?.closest(".pz-viewport") &&
            !document.elementFromPoint(x, y)?.closest("button, .checks, .pz-toolbar, .knobs, .knobs-tip, .room-card")
          )
            return { x, y };
      throw new Error("the drawing is covered");
    });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx / 2, from.y + dy / 2);
    await page.mouse.move(from.x + dx, from.y + dy);
    await page.mouse.up();
  }

  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [320, 640],
  ] as const)
    for (const reducedMotion of ["no-preference", "reduce"] as const)
      test(`a chosen finding is brought into view at ${width} px, motion ${reducedMotion}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ reducedMotion });
        await page.goto(`/${await shareHash(sampleSource(CHECKS_SAMPLE)!)}`);
        await waitForPlan(page);
        await turnOn(page);
        // The number on the drawing is part of the entry's name.
        const entry = page.getByRole("button", { name: /^1 W_BEDROOM_NO_WINDOW/ });
        await expect(entry).toBeVisible();
        // The bedroom dragged off the stage: chosen, by keyboard, it comes back at the same scale or,
        // where the stage is too small for it, smaller.
        await dragDrawing(page, width, 0);
        const left = await viewOf(page);
        await entry.focus();
        await page.keyboard.press("Enter");
        await expect.poll(() => seen(page)).toBe(true);
        await expect(entry).toBeFocused();
        const shown = await viewOf(page);
        expect(shown).not.toBe(left);
        expect(scaleOf(shown)).toBeLessThanOrEqual(scaleOf(left));
        if (width === 1280) expect(scaleOf(shown)).toBe(scaleOf(left));
        // Let go: the view the visitor had.
        await page.keyboard.press("Enter");
        await expect(page.locator(".checks-list button[aria-current='true']")).toHaveCount(0);
        await expect.poll(() => viewOf(page)).toBe(left);
        // Chosen with a pointer, then moved by hand: the view is the visitor's, and letting go keeps it.
        await entry.click();
        await expect.poll(() => seen(page)).toBe(true);
        await dragDrawing(page, 4, 0);
        const own = await viewOf(page);
        await entry.click();
        await expect(page.locator(".checks-list button[aria-current='true']")).toHaveCount(0);
        expect(await viewOf(page)).toBe(own);
        // Already in view: choosing it moves nothing.
        await entry.click();
        await expect.poll(() => seen(page)).toBe(true);
        expect(await viewOf(page)).toBe(own);
      });

  test("a finding chosen while the panel still fades in stands clear of the panel", async ({ page }) => {
    await page.goto(`/${await shareHash(sampleSource(CHECKS_SAMPLE)!)}`);
    await waitForPlan(page);
    await turnOn(page);
    await expect(items(page).first()).toBeVisible();
    await dragDrawing(page, 900, 0);
    // Shown again and chosen in one task: the panel stands at opacity 0, its fade begun, the rings drawn.
    const at = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>(".checks")!;
      panel.hidden = true;
      void getComputedStyle(panel).display;
      panel.hidden = false;
      const opacity = getComputedStyle(panel).opacity;
      const rings = document.querySelectorAll(".pz-stage svg g.pg-checks-hl").length;
      panel.querySelector<HTMLElement>(".checks-list button[data-n]")!.click();
      return { opacity, rings };
    });
    expect(at).toEqual({ opacity: "0", rings: 1 });
    await expect(items(page).first()).toHaveAttribute("aria-current", "true");
    await expect.poll(() => seen(page)).toBe(true);
  });

  test("a drawing dragged aside never scrolls its box, so a finding stands clear of the panel", async ({ page }) => {
    await page.goto(`/${await shareHash(sampleSource(CHECKS_SAMPLE)!)}`);
    await waitForPlan(page);
    await turnOn(page);
    await dragDrawing(page, 900, 0);
    // What a browser does to bring something into view: a box that is only `hidden` scrolls.
    const scrolled = await page.evaluate(() => {
      const box = document.querySelector(".pz-viewport")!;
      box.scrollLeft = 600;
      document.querySelector(".pz-stage svg g.pg-checks-tags circle")!.scrollIntoView({ inline: "nearest" });
      return box.scrollLeft;
    });
    expect(scrolled).toBe(0);
    await items(page).first().click();
    await expect.poll(() => seen(page)).toBe(true);
  });

  test("a finding let go as soon as it is chosen leaves the view at rest, with no glide behind", async ({ page }) => {
    await page.goto(`/${await shareHash(sampleSource(CHECKS_SAMPLE)!)}`);
    await waitForPlan(page);
    await turnOn(page);
    await dragDrawing(page, 900, 0);
    const left = await viewOf(page);
    // Both in one task: the browser cancels the transition as it begins, and says no `transitionend`.
    await items(page)
      .first()
      .evaluate((b) => {
        (b as HTMLElement).click();
        (b as HTMLElement).click();
      });
    await expect(page.locator(".checks-list button[aria-current='true']")).toHaveCount(0);
    await expect(page.locator(".pz-stage.pz-glide-fast, .pz-stage.pz-glide-base")).toHaveCount(0);
    expect(await viewOf(page)).toBe(left);
  });

  test("closing Checks goes back to the view; another plan never does, and starts unchosen", async ({ page }) => {
    await page.goto(`/${await shareHash(sampleSource(CHECKS_SAMPLE)!)}`);
    await waitForPlan(page);
    await turnOn(page);
    await dragDrawing(page, 900, 0);
    const left = await viewOf(page);
    await items(page).first().click();
    await expect.poll(() => seen(page)).toBe(true);
    await checksBtn(page).click();
    await expect.poll(() => viewOf(page)).toBe(left);
    await checksBtn(page).click();
    await expect(page.locator(".checks-list button[aria-current='true']")).toHaveCount(0);
    await items(page).first().click();
    await expect.poll(() => seen(page)).toBe(true);
    await pickPlan(page, "Studio (1BR)");
    await expect(items(page).locator("code")).toHaveText("W_SCALE_WITHOUT_PAPER");
    const fitted = await viewOf(page);
    await checksBtn(page).click();
    await expect(overlay(page)).toHaveCount(0);
    expect(await viewOf(page)).toBe(fitted);
  });

  test("a finding on one of several copies rings exactly its own copy and moves the view to it", async ({ page }) => {
    const { resolvePlan } = await loadCore();
    const sheet = (await review())(COPIES);
    if ("kind" in sheet) throw new Error(sheet.kind);
    const rooms = resolvePlan(COPIES).ir!.elements.filter((e) => e.kind === "room");
    // Rooms of one statement, a finding on each, and none that cannot say its room.
    expect(sheet.marks.filter((m) => m.unringed?.reason === "repeated")).toEqual([]);
    const own = sheet.marks.filter((m) => m.code === "W_BEDROOM_NO_WINDOW");
    expect(new Set(own.map((m) => m.ringed.map((r) => r.id).join())).size).toBe(rooms.length);
    await page.goto(`/${await shareHash(COPIES)}`);
    await waitForPlan(page);
    await turnOn(page);
    const more = page.locator(".checks-more");
    if (await more.count()) await more.click();
    for (const m of own) {
      const item = page.locator(`.checks-list button[data-n="${m.n}"]`);
      await expect(item).not.toContainText("Not ringed");
      await dragDrawing(page, 900, 0);
      const before = await viewOf(page);
      await item.click();
      await expect(item).toHaveAttribute("aria-current", "true");
      const ring = page.locator(".pz-stage svg g.pg-checks-hl rect");
      await expect(ring).toHaveCount(1);
      await expect.poll(() => seen(page)).toBe(true);
      expect(await viewOf(page)).not.toBe(before);
      // The ring on the page stands round the very room its finding names, and round no other.
      const [x, w] = [Number(await ring.getAttribute("x")), Number(await ring.getAttribute("width"))];
      const room = rooms.find((r) => r.id === m.ringed[0]!.id) as { at: { x: number }; size: { w: number } };
      expect(Math.abs(x + w / 2 - (room.at.x + room.size.w / 2))).toBeLessThan(500);
    }
  });

  test("over the drawing the list leads with one finding and how many more; the Checks tab lists all", async ({
    page,
  }) => {
    const sheet = (await review())(CHECKS_PLAN);
    if ("kind" in sheet) throw new Error(sheet.kind);
    const total = sheet.marks.length;
    await page.goto(`/${await shareHash(CHECKS_PLAN)}`);
    await waitForPlan(page);
    await turnOn(page);
    const shown = page.locator(".checks-list button[data-n]:visible");
    await expect(page.locator(".checks-head")).toContainText(`${total} findings`);
    await expect(shown).toHaveCount(1);
    const more = page.locator(".checks-more");
    await expect(more).toHaveText(`Show ${total - 1} more`);
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(shown).toHaveCount(total);
    await page.goto("about:blank");
    await gotoEdit(page, await shareHash(CHECKS_PLAN));
    await page.locator("#tab-checks").click();
    await expect(shown).toHaveCount(total);
    await expect(more).toBeHidden();
  });

  test("a finding chosen in edit mode's Checks tab is in view when the drawing is opened again", async ({ page }) => {
    await gotoEdit(page, await shareHash(sampleSource(CHECKS_SAMPLE)!));
    await checksBtn(page).click();
    await expect(overlay(page)).toHaveCount(1);
    await dragDrawing(page, 900, 0);
    await page.locator("#tab-checks").click();
    await items(page).first().click();
    await expect(page.locator(".cm-activeLine")).toContainText("r_bed");
    await page.locator("#tab-preview").click();
    await expect.poll(() => seen(page)).toBe(true);
  });

  test("the open Checks tab, pressed again, asks for a library that failed to load", async ({ page }) => {
    let down = true;
    await page.route(LIBRARY, (r) => (down ? r.abort() : r.continue()));
    await gotoBroken(page, await shareHash(KIT), "edit");
    await page.locator("#tab-checks").click();
    await expect(page.locator(".checks-list")).toHaveText(LIBRARY_FAILED);
    await expect(page.locator("html[data-rendering]")).toHaveCount(0);
    down = false;
    // Nothing has changed but the library: the very same request is not answered from the screen.
    await page.locator("#tab-checks").click();
    await expect(page.locator(".checks-head")).toHaveText(FOUND_NOTHING);
  });

  test("a plan whose library failed to load is fitted when it is drawn at last", async ({ page }) => {
    let down = true;
    await page.route(LIBRARY, (r) => (down ? r.abort() : r.continue()));
    const place = () => page.locator(".pz-stage").evaluate((s) => (s as HTMLElement).style.transform);
    await page.goto("/");
    await waitForPlan(page);
    const first = await place();
    await turnOn(page);
    await pickPlan(page, KIT_LABEL);
    await expect(page.locator(".checks-list")).toHaveText(LIBRARY_FAILED);
    down = false;
    await checksBtn(page).click();
    await expect(page.locator('.pz-stage svg [data-arch-kind="furniture"]').first()).toBeAttached();
    await expect.poll(place).not.toBe(first);
    await expect(page.locator(".pz-stage.pz-glide-base")).toHaveCount(0);
    const recovered = await place();
    // Picked again with the library in, it is fitted as any plan is: to the same place.
    await pickPlan(page, "Studio (1BR)");
    await expect.poll(place).not.toBe(recovered);
    await pickPlan(page, KIT_LABEL);
    await expect.poll(place).toBe(recovered);
  });

  test("the Checks tab left before a plan lands reviews it when it is opened again", async ({ page }) => {
    let letGo = () => {};
    const held = new Promise<void>((resolve) => {
      letGo = resolve;
    });
    await page.route(LIBRARY, async (r) => {
      await held;
      await r.continue();
    });
    // From a plan with a finding, so its verdict cannot pass for the next one's.
    await gotoEdit(page, await shareHash(sampleSource(CHECKS_SAMPLE)!));
    await page.locator("#tab-checks").click();
    await expect(items(page)).toHaveCount(1);
    await openGallery(page);
    await planCard(page, KIT_LABEL).click();
    await expect(page.locator("html[data-rendering]")).toHaveCount(1);
    // The debounced render of the same pick rides on it, so nothing else is asked for.
    await page.waitForTimeout(400);
    await page.locator("#tab-preview").click();
    letGo();
    await waitForPlan(page);
    await expect(page.locator('.pz-stage svg [data-arch-kind="furniture"]').first()).toBeAttached();
    await page.locator("#tab-checks").click();
    await expect(page.locator(".checks-head")).toHaveText(FOUND_NOTHING);
  });

  test("a knob value that is refused leaves the plan checked, in edit mode too", async ({ page }) => {
    // parametric indexes `names[i]` for i < COUNT, and names has three entries: COUNT = 4 fails.
    await gotoEdit(page, await shareHash(readExample("parametric")));
    await checksBtn(page).click();
    await expect(overlay(page)).toHaveCount(1);
    await page.locator("#tab-checks").click();
    await expect(page.locator(".checks-head")).toHaveText(/: (nothing found|\d+ findings?)$/);
    const verdict = (await page.locator(".checks-head").textContent())!;
    await page.locator("#tab-preview").click();
    const count = page.locator('details.knobs input[type="range"][data-knob="COUNT"]');
    await count.fill("4");
    await expect(count).toHaveValue("3");
    await expect(overlay(page)).toHaveCount(1);
    await expect(page.locator(".checks")).not.toHaveClass(/checks-pending/);
    await expect(page.locator(".checks-head")).toHaveText(verdict);
  });

  test("a finding of a text undone since moves no caret", async ({ page }) => {
    await gotoBroken(page, await shareHash(BROKEN_PLAN), "edit");
    await pickPlan(page, CHECKS_SAMPLE);
    await page.locator("#tab-checks").click();
    await expect(items(page)).toHaveCount(1);
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.locator(".checks")).toHaveClass(/checks-pending/);
    await page.keyboard.press("ControlOrMeta+Home");
    await expect(page.locator(".cm-activeLine")).toContainText("plan");
    await items(page).click();
    await expect(items(page)).toHaveAttribute("aria-current", "true");
    await expect(page.locator(".cm-activeLine")).toContainText("plan");
  });

  test("a library that arrives after another plan was picked changes nothing", async ({ page }) => {
    let letGo = () => {};
    const held = new Promise<void>((resolve) => {
      letGo = resolve;
    });
    await page.route(LIBRARY, async (r) => {
      await held;
      await r.continue();
    });
    const compiles = await countCompiles(page);
    await page.goto("/");
    await waitForPlan(page);
    await turnOn(page);
    await openGallery(page);
    await planCard(page, KIT_LABEL).click();
    await expect(page.locator("html[data-rendering]")).toHaveCount(1);
    await pickPlan(page, CHECKS_SAMPLE);
    await expect(items(page).locator("code")).toHaveText("W_BEDROOM_NO_WINDOW");
    // Past the pick's own debounced render, so any compile from here is the late plan's.
    await page.waitForTimeout(400);
    await compiles.reset();
    const arrived = page.waitForResponse(LIBRARY);
    letGo();
    // Imported here too, the module is in for the page, and whoever waited for it has run.
    const url = (await arrived).url();
    await page.evaluate(async (u) => {
      await import(u);
      await new Promise((done) => setTimeout(done, 100));
    }, url);
    expect(await compiles()).toBe(0);
    await expect(items(page).locator("code")).toHaveText("W_BEDROOM_NO_WINDOW");
    await expect(page.locator(".pz-stage svg g.pg-checks-tags circle")).toHaveCount(1);
    await pickPlan(page, KIT_LABEL);
    await expect(page.locator(".checks-head")).toHaveText(FOUND_NOTHING);
  });

  /** `src` with a statement half typed at its end. */
  const halfTyped = (src: string) => src.replace(/\}\s*$/, "  room at (\n}");
  /** Edit mode's Checks tab, once what it asked for has landed: nothing listed, and it says why. */
  async function expectNotChecked(page: Page) {
    await page.locator("#tab-checks").click();
    await expect(page.locator("#checksView .checks-list")).toContainText("does not compile, so it is not checked");
    await expect(items(page)).toHaveCount(0);
  }

  test("findings of a plan drawn before are never listed beside a half-typed edit of another", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await turnOn(page);
    await pickPlan(page, CHECKS_SAMPLE);
    await expect(items(page)).toHaveCount(1);
    await checksBtn(page).click();
    await pickPlan(page, "Studio (1BR)");
    await enterEdit(page);
    await setEditorSource(page, halfTyped(readExample("studio")));
    await expectNotChecked(page);
  });

  test("a finding fixed on the Plan tab, or of another storey, is not listed beside a half-typed edit", async ({
    page,
  }) => {
    await gotoEdit(page, await shareHash(sampleSource(CHECKS_SAMPLE)!));
    await page.locator("#tab-checks").click();
    await expect(items(page)).toHaveCount(1);
    await page.locator("#tab-preview").click();
    await setEditorSource(page, SIMPLE_PLAN);
    await setEditorSource(page, halfTyped(SIMPLE_PLAN));
    await expectNotChecked(page);

    const storey = (n: number, label: string) => `  level ${n} "S${n}" {
    wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000 label "${label}" uses bedroom
    door at (2000,4000) width 900 wall exterior
  }
`;
    const two = `plan "Two" {\n  units mm\n${storey(1, "Lower bed")}${storey(2, "Upper bed")}}`;
    await setEditorSource(page, two);
    await expect(items(page)).toContainText("Lower bed");
    // Each storey has its own finding, listed when it is on screen.
    await page.locator("#storeys button").filter({ hasText: "L2" }).click();
    await expect(items(page)).toContainText("Upper bed");
    await expect(items(page)).toHaveCount(1);
    await page.locator("#tab-preview").click();
    await page.locator("#storeys button").filter({ hasText: "L1" }).click();
    await waitForPlan(page);
    await setEditorSource(page, halfTyped(two));
    await expectNotChecked(page);
  });

  test("another plan that does not compile, put back by Undo, does not keep the findings on screen", async ({
    page,
  }) => {
    await gotoBroken(page, await shareHash(BROKEN_PLAN));
    await turnOn(page);
    await pickPlan(page, CHECKS_SAMPLE);
    await expect(items(page)).toHaveCount(1);
    await page.locator("#statusAction").click();
    await expect(page.locator(".checks-list")).toContainText("does not compile, so it is not checked");
    await expect(items(page)).toHaveCount(0);
  });

  test("a render that throws leaves no old verdict", async ({ page }) => {
    // With no worker the page compiles, and what stops the compiler stops the render.
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, "Worker");
    });
    await page.goto(`/${await shareHash(sampleSource(CHECKS_SAMPLE)!)}`);
    await waitForPlan(page);
    await turnOn(page);
    await expect(items(page)).toHaveCount(1);
    await page.evaluate(() => {
      Math.hypot = () => {
        throw new Error("stopped by the test");
      };
    });
    await pickPlan(page, "Studio (1BR)");
    await expect(page.locator("#statusText")).toContainText("The compiler failed on this plan");
    await expect(page.locator(".checks-list")).toHaveText("The compiler failed on this plan, so it is not checked.");
    await expect(items(page)).toHaveCount(0);
  });

  /** The view once it is still: no glide left on the stage. */
  async function restingView(page: Page): Promise<string> {
    await expect(page.locator(".pz-stage:not(.pz-glide-base):not(.pz-glide-fast)")).toHaveCount(1);
    return viewOf(page);
  }
  /** Two views that draw the same to a twentieth of a pixel. */
  function expectSameView(a: string, b: string) {
    const numbers = (t: string) => (t.match(/-?[\d.]+/g) ?? []).map(Number);
    const want = numbers(b);
    expect(want).toHaveLength(3);
    for (const [i, v] of numbers(a).entries()) expect(v).toBeCloseTo(want[i]!, 1);
  }

  test("a plan picked while the drawing is hidden is fitted before its finding is shown", async ({ page }) => {
    await gotoEdit(page, await shareHash(sampleSource(CHECKS_SAMPLE)!));
    await checksBtn(page).click();
    await expect(overlay(page)).toHaveCount(1);
    const fit = await restingView(page);
    await pickPlan(page, "Riverside House (2 levels)");
    expect(await restingView(page)).not.toBe(fit);
    await page.locator("#tab-checks").click();
    await pickPlan(page, CHECKS_SAMPLE);
    await items(page).click();
    await page.locator("#tab-preview").click();
    await expect.poll(() => seen(page)).toBe(true);
    // At its fit the bedroom is in view already, so the fit is where the plan stands.
    expectSameView(await restingView(page), fit);
  });

  test("the window resized while the drawing is hidden: the plan is fitted before its finding is shown", async ({
    page,
  }) => {
    await gotoEdit(page, await shareHash(sampleSource(CHECKS_SAMPLE)!));
    await checksBtn(page).click();
    await expect(overlay(page)).toHaveCount(1);
    const chosen = page.locator(".checks-list button[aria-current='true']");
    await page.locator("#tab-checks").click();
    await page.setViewportSize({ width: 960, height: 520 });
    await items(page).click();
    await page.locator("#tab-preview").click();
    await expect.poll(() => seen(page)).toBe(true);
    const shown = await restingView(page);
    // The view it has when chosen from the plan's fit at this size: that fit's scale, moved clear.
    await page.locator("#tab-checks").click();
    await items(page).click();
    await expect(chosen).toHaveCount(0);
    await page.locator("#tab-preview").click();
    await page.locator("[data-pz='fit']").click();
    const fit = await restingView(page);
    expect(scaleOf(shown)).toBeCloseTo(scaleOf(fit), 6);
    await page.locator("#tab-checks").click();
    await items(page).click();
    await expect(chosen).toHaveCount(1);
    await page.locator("#tab-preview").click();
    expectSameView(await restingView(page), shown);
  });

  test("turning Checks off in edit mode gives the view back", async ({ page }) => {
    await gotoEdit(page, await shareHash(sampleSource(CHECKS_SAMPLE)!));
    await checksBtn(page).click();
    await expect(overlay(page)).toHaveCount(1);
    await dragDrawing(page, 900, 0);
    const left = await viewOf(page);
    await page.locator("#tab-checks").click();
    await items(page).click();
    await page.locator("#tab-preview").click();
    await expect.poll(() => seen(page)).toBe(true);
    await checksBtn(page).click();
    await expect.poll(() => viewOf(page)).toBe(left);
  });

  test("a phone turned on its side shows the chosen finding still, and letting go fits the plan", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${await shareHash(sampleSource(CHECKS_SAMPLE)!)}`);
    await waitForPlan(page);
    await turnOn(page);
    const fit = await restingView(page);
    await items(page).click();
    await expect.poll(() => seen(page)).toBe(true);
    const upright = await restingView(page);
    expect(upright).not.toBe(fit);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(() => viewOf(page)).not.toBe(upright);
    await expect.poll(() => seen(page)).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => viewOf(page)).toBe(upright);
    await items(page).click();
    await expect.poll(() => viewOf(page)).toBe(fit);
  });

  test("an overlap of two rooms one loop made rings both and does not say otherwise", async ({ page }) => {
    const loop = `plan "Loop" {
  units mm
  for i in 0..2 {
    room at (i * 3000, 0) size 4000x4000 label "Bay {i}" uses storage
  }
  wall exterior thickness 200 { (0,0) (7000,0) (7000,4000) (0,4000) close }
}`;
    await page.goto(`/${await shareHash(loop)}`);
    await waitForPlan(page);
    await turnOn(page);
    const more = page.locator(".checks-more");
    if (await more.isVisible()) await more.click();
    const item = items(page).filter({ hasText: "W_ROOM_OVERLAP" });
    await item.click();
    await expect(page.locator(".pz-stage svg g.pg-checks-hl rect")).toHaveCount(2);
    await expect(item).not.toContainText("not ringed");
  });
});
