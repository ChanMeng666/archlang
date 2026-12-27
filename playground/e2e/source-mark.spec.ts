import { expect, type Page, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { DEFAULT_PLAN, downloadFromShare, gotoEdit, pickPlan, shareHash, waitForPlan } from "./fixtures.js";

/**
 * Card RM9.64: one marked statement, banded in the source and outlined on the drawing. The caret
 * names a statement (source → drawing); a click on a shape names the statement that drew it,
 * banded and scrolled to the editor's middle (drawing → source). The outline is a class on the live
 * drawing only (`.pg-mark`): no download and no link carries it.
 */

const SOFA = "furniture sofa at (1000,1000) size 2000x900 in main";
const BED = "furniture bed at (3500,1500) size 1600x2000 in main";
const COMMENT = "# the furniture, in the order it was bought";
/** Lines of comment around the statements, so the editor scrolls and centring is observable. */
const filler = (n: number, what: string) => Array.from({ length: n }, (_, i) => `  # ${what} ${i + 1}`).join("\n");
const PLAN = `plan "Mark" {
  units mm
  grid 100
${filler(40, "before")}
  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=main at (0,0) size 6000x4000 label "Main"
  ${COMMENT}
  ${SOFA}
  ${BED}
${filler(40, "after")}
}`;
/** The span (`start:end`, the drawing's `data-span`) of a statement of PLAN. */
const spanOf = (stmt: string) => {
  const start = PLAN.indexOf(stmt);
  return `${start}:${start + stmt.length}`;
};

const marked = (page: Page) => page.locator(".pz-stage svg .pg-mark");
const band = (page: Page) => page.locator(".cm-line.pg-mark-line");

/**
 * Put the caret at the start of PLAN's line holding `text`, with the keys: the editor draws only the
 * lines near its viewport, so a line far down is not in the DOM to click until the caret scrolls it
 * in. The caret lands in the line's indentation, which counts as on its statement.
 */
async function caretOn(page: Page, text: string) {
  const index = PLAN.split("\n").findIndex((l) => l.includes(text));
  expect(index, text).toBeGreaterThanOrEqual(0);
  await page.locator(".cm-content").focus();
  await page.keyboard.press("ControlOrMeta+Home");
  for (let i = 0; i < index; i++) await page.keyboard.press("ArrowDown");
  await expect(page.locator(".cm-activeLine")).toContainText(text);
}

/** The first outlined shape's stroke, the token's plum, and its width in screen px. */
async function outlineLook(page: Page) {
  return marked(page)
    .first()
    .evaluate((el) => {
      const probe = document.createElement("span");
      probe.style.color = "var(--plum-deep)";
      document.body.appendChild(probe);
      const plum = getComputedStyle(probe).color;
      probe.remove();
      const s = getComputedStyle(el);
      const scale = (el as SVGGraphicsElement).ownerSVGElement?.getScreenCTM()?.a ?? Number.NaN;
      // Chromium computes the `calc()` width as `calc(59.8px)`: read the number inside.
      const width = Number(/[\d.]+/.exec(s.strokeWidth)?.[0] ?? Number.NaN);
      return { stroke: s.stroke, plum, px: width * scale };
    });
}

/** Whether the drawing's screen scale holds still over 150 ms: no glide is running. */
const atRest = (page: Page) =>
  page.evaluate(async () => {
    const scale = () => document.querySelector<SVGSVGElement>(".pz-stage svg")?.getScreenCTM()?.a;
    const before = scale();
    await new Promise((r) => setTimeout(r, 150));
    return before !== undefined && before === scale();
  });

/**
 * The outline is 3 screen px where a zoom comes to rest, not where its glide began: wait until the
 * drawing's scale stops changing and the width is 3 px. (A glide is a CSS transition; a press that
 * changes nothing runs none, so its class is no signal. At a glide's start the width is right
 * whatever the scale, so a read then would prove nothing.)
 */
async function expectThreePxAtRest(page: Page) {
  await expect
    .poll(async () => ((await atRest(page)) ? Number((await outlineLook(page)).px.toFixed(1)) : "gliding"))
    .toBe(3);
}

/** Every outlined shape is one of `span`'s, and all of them are outlined. */
async function expectOutlined(page: Page, span: string) {
  const all = page.locator(`.pz-stage svg [data-span="${span}"]`);
  await expect(marked(page).first()).toBeVisible();
  const n = await all.count();
  expect(n).toBeGreaterThan(0);
  await expect(marked(page)).toHaveCount(n);
  for (const el of await marked(page).all()) await expect(el).toHaveAttribute("data-span", span);
}

test.describe("the marked statement (RM9.64)", () => {
  test.beforeEach(async ({ page }) => {
    await gotoEdit(page, await shareHash(PLAN));
    await expect(page.locator("#status")).not.toHaveClass(/err/);
  });

  test("a caret on a furniture line outlines that piece, and only it", async ({ page }) => {
    await expect(marked(page)).toHaveCount(0);
    await caretOn(page, SOFA);
    await expectOutlined(page, spanOf(SOFA));
    await expect(band(page)).toHaveCount(1);
    await expect(band(page)).toContainText(SOFA);
    // The caret moved; the focus stayed in the editor (nothing moves it by itself).
    await expect(page.locator(".cm-content")).toBeFocused();

    await caretOn(page, BED);
    await expectOutlined(page, spanOf(BED));
    await expect(band(page)).toContainText(BED);
  });

  test("a caret on a comment outlines nothing", async ({ page }) => {
    await caretOn(page, SOFA);
    await expectOutlined(page, spanOf(SOFA));
    await caretOn(page, COMMENT);
    await expect(marked(page)).toHaveCount(0);
    await expect(band(page)).toHaveCount(0);
  });

  test("a click on a shape marks its statement, centred, and the shape looks selected", async ({ page }) => {
    // Start at the top, so the statement is off screen until the click brings it.
    await caretOn(page, "units mm");
    await page.keyboard.press("ControlOrMeta+Home");
    const span = spanOf(BED);
    await page.locator(`.pz-stage svg [data-span="${span}"][data-arch-primary]`).click({ force: true });

    await expect(band(page)).toHaveCount(1);
    await expect(band(page)).toContainText(BED);
    await expect(page.locator(".cm-content")).toBeFocused();
    // The marked line sits in the middle third of the editor's scroller.
    await expect
      .poll(async () => {
        const line = await band(page).boundingBox();
        const box = await page.locator(".cm-scroller").boundingBox();
        if (!line || !box) return "unmeasured";
        const mid = line.y + line.height / 2;
        return mid > box.y + box.height / 3 && mid < box.y + (2 * box.height) / 3
          ? "centred"
          : `${mid} in ${box.y}+${box.height}`;
      })
      .toBe("centred");

    await expectOutlined(page, span);
    // The selected look: an outline in the token's plum, 3 screen px wide at whatever zoom (its
    // width in the drawing's user units times their screen scale).
    const look = await outlineLook(page);
    expect(look.stroke).toBe(look.plum);
    expect(look.px).toBeCloseTo(3, 1);
    // Zoom in, out and fit: the outline is 3 px where each comes to rest.
    for (const control of ["in", "out", "fit"]) {
      await page.locator(`[data-pz="${control}"]`).click();
      await expectThreePxAtRest(page);
    }
  });

  test("an edit that puts the drawn text back marks the caret's statement again", async ({ page }) => {
    await caretOn(page, SOFA);
    await expectOutlined(page, spanOf(SOFA));
    // A typo and its undo, inside one render's wait: the text drawn is back, and no new drawing comes.
    await page.keyboard.press("End");
    await page.keyboard.type("x");
    await expect(band(page)).toHaveCount(0);
    await page.keyboard.press("Backspace");
    await expect(band(page)).toHaveCount(1);
    await expect(band(page)).toContainText(SOFA);
    await expectOutlined(page, spanOf(SOFA));
  });

  test("a broken source leaves nothing highlighted", async ({ page }) => {
    await caretOn(page, SOFA);
    await expectOutlined(page, spanOf(SOFA));
    // Break the statement under the caret: the last good drawing stays, of a text that is gone.
    await page.keyboard.press("End");
    await page.keyboard.type(" (((");
    await expect(page.locator("#status")).toHaveClass(/err/);
    await expect(page.locator("html[data-rendering]")).toHaveCount(0);
    await expect(marked(page)).toHaveCount(0);
    await expect(band(page)).toHaveCount(0);
  });

  test("a downloaded SVG and the link carry no trace of the mark", async ({ page }) => {
    const hash = await page.evaluate(() => location.hash);
    await caretOn(page, SOFA);
    await expectOutlined(page, spanOf(SOFA));
    expect(await page.evaluate(() => location.hash)).toBe(hash);
    const download = await downloadFromShare(page, "svg");
    const text = (await readFile(await download.path())).toString("utf8");
    expect(text).toContain("</svg>");
    expect(text).not.toContain("pg-mark");
    expect(text).not.toContain("data-span");
  });
});

// The same library statement draws both beds. Its offset is in range even in the importer,
// where it points to an unrelated line of comment.
const IMPORTED = `plan "导入 🏠" {
  units mm
  import "lib/furniture-sets.arch": single_bed_set
  room id=main at (0,0) size 6000x4000 label "Bedroom"
  place single_bed_set() as left_bed at (500,1000)
  place single_bed_set() as right_bed at (5500,1000) mirror x
${filler(90, "unrelated")}
}`;

test("an imported shape neither queues a jump nor moves an open editor's caret", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/${await shareHash(IMPORTED)}`);
  await waitForPlan(page);
  const beds = page.locator('.pz-stage svg [data-arch-label="bed"][data-arch-primary][data-span]');
  await expect(beds).toHaveCount(2);
  const span = (await beds.first().getAttribute("data-span"))!;
  await expect(beds.last()).toHaveAttribute("data-span", span);
  const start = Number(span.split(":")[0]);
  expect(start).toBeGreaterThan(IMPORTED.indexOf("# unrelated"));
  expect(start).toBeLessThan(IMPORTED.length);
  const loaded = page.waitForResponse(/mark-live-/);
  await beds.first().click({ force: true });
  await loaded;
  const card = page.getByRole("dialog", { name: "Bedroom" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Close" }).click();
  await page.locator("#sourceToggle").click();
  const active = page.locator(".cm-activeLine");
  await expect(active).toContainText('plan "导入 🏠"');
  await waitForPlan(page);
  await page.locator(".cm-content").focus();
  await page.keyboard.press("ArrowDown");
  await expect(active).toContainText("units mm");
  await beds.last().click({ force: true });
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: "Jump to source" })).toHaveCount(0);
  await expect(active).toContainText("units mm");
  await expect(marked(page)).toHaveCount(0);
  await expect(band(page)).toHaveCount(0);
});

test("import in a comment or label leaves local click-to-source working", async ({ page }) => {
  const local = PLAN.replace('label "Main"', 'label "import" # import');
  await gotoEdit(page, await shareHash(local));
  await page.locator('.pz-stage svg [data-arch-label="bed"][data-arch-primary]').click({ force: true });
  await expect(page.locator(".cm-activeLine")).toContainText(BED);
  await expect(band(page)).toContainText(BED);
  await expect(page.locator(".room-card .rc-jump")).toBeVisible();
});

test.describe("the marked statement in view mode (RM9.64)", () => {
  test("a click marks the shape; opening Source shows its statement banded", async ({ page }) => {
    await page.goto(`/${await shareHash(PLAN)}`);
    await waitForPlan(page);
    const span = spanOf(SOFA);
    await page.locator(`.pz-stage svg [data-span="${span}"][data-arch-primary]`).click({ force: true });
    await expectOutlined(page, span);
    await page.locator("#sourceToggle").click();
    await expect(band(page)).toHaveCount(1);
    await expect(band(page)).toContainText(SOFA);
    await expectOutlined(page, span);
    // Opening Source shrinks the stage and the drawing glides into its new fit.
    await expectThreePxAtRest(page);
  });

  test("a click whose code arrives after another plan was drawn marks nothing", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    // Hold the mark's code (loaded by the first click) until another plan is on screen.
    let release = () => {};
    const held = new Promise<void>((r) => {
      release = r;
    });
    await page.route("**/mark-live-*.js", async (route) => {
      await held;
      await route.continue();
    });
    const sofa = page.locator('.pz-stage svg [data-arch-kind="furniture"][data-arch-primary][data-arch-id^="sofa"]');
    const asked = page.waitForRequest(/mark-live-/);
    await sofa.click({ force: true });
    await asked;
    await pickPlan(page, "Studio (1BR)");
    const arrived = page.waitForResponse(/mark-live-/);
    release();
    await arrived;
    await page.locator("#sourceToggle").click();
    await expect(page.locator(".cm-content")).toBeVisible();
    await expect(page.locator("html[data-rendering]")).toHaveCount(0);
    await expect(band(page)).toHaveCount(0);
    await expect(marked(page)).toHaveCount(0);
  });

  test("a click whose code fails to load marks nothing, and the next click marks", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`/${await shareHash(PLAN)}`);
    await waitForPlan(page);
    await page.route("**/mark-live-*.js", (route) => route.abort());
    const shape = page.locator(`.pz-stage svg [data-span="${spanOf(SOFA)}"][data-arch-primary]`);
    const failed = page.waitForEvent("requestfailed", (r) => r.url().includes("mark-live-"));
    await shape.click({ force: true });
    await failed;
    await expect(marked(page)).toHaveCount(0);
    await page.unroute("**/mark-live-*.js");
    await shape.click({ force: true });
    await expectOutlined(page, spanOf(SOFA));
    expect(errors).toEqual([]);
  });

  test("a plan opened by a link with CRLF line ends: Source bands the statement clicked", async ({ page }) => {
    // A `#z=` link keeps `\r\n`, so the drawing's spans index the CRLF text; the editor holds `\n`.
    const crlf = PLAN.replace(/\n/g, "\r\n");
    await page.goto(`/${await shareHash(crlf)}`);
    await waitForPlan(page);
    const start = crlf.indexOf(BED);
    const span = `${start}:${start + BED.length}`;
    expect(span).not.toBe(spanOf(BED)); // the bed is lines down: its CRLF span is later
    await page.locator(`.pz-stage svg [data-span="${span}"][data-arch-primary]`).click({ force: true });
    await expectOutlined(page, span);
    await page.locator("#sourceToggle").click();
    await expect(page.locator(".cm-content")).toBeVisible();
    await expect(page.locator("html[data-rendering]")).toHaveCount(0);
    await expect(band(page)).toHaveCount(1);
    await expect(band(page)).toContainText(BED);
    await expect(page.locator(".cm-activeLine")).toContainText(BED);
    await expectOutlined(page, spanOf(BED));
  });

  test("another plan drops the mark: back on the first, nothing is marked", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    const sofa = page.locator('.pz-stage svg [data-arch-kind="furniture"][data-arch-primary][data-arch-id^="sofa"]');
    await expect(sofa).toHaveCount(1);
    await sofa.click({ force: true });
    await expect(marked(page).first()).toBeVisible();
    await pickPlan(page, "Studio (1BR)");
    await expect(marked(page)).toHaveCount(0);
    await pickPlan(page, DEFAULT_PLAN.label);
    await expect(marked(page)).toHaveCount(0);
    await page.locator("#sourceToggle").click();
    await expect(page.locator(".cm-content")).toBeVisible();
    await expect(page.locator("html[data-rendering]")).toHaveCount(0);
    await expect(band(page)).toHaveCount(0);
    await expect(marked(page)).toHaveCount(0);
  });
});
