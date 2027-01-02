import { expect, type Locator, type Page, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { DEFAULT_PLAN, downloadFromShare, gotoEdit, openMore, pickPlan, shareHash, waitForPlan } from "./fixtures.js";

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

  test("a caret on a furniture line outlines that piece, and only it", { tag: "@engines" }, async ({ page }) => {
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

  // At a phone's width too (RM9.240 (11)). Not in Firefox yet: the width reads 0 px there, and nobody has found out why.
  test("a tap on a shape at 390 px outlines it at 3 px, and bands its statement in Code", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.mview[data-mview="plan"]').click();
    const span = spanOf(BED);
    await page.locator(`.pz-stage svg [data-span="${span}"][data-arch-primary]`).click({ force: true });
    await expectOutlined(page, span);
    const look = await outlineLook(page);
    expect(look.stroke).toBe(look.plum);
    await expectThreePxAtRest(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.locator('.mview[data-mview="code"]').click();
    await expect(band(page)).toBeVisible();
    await expect(band(page)).toContainText(BED);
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
  await expect(page.locator(".cm-content")).toBeFocused();
  await expect(active).toContainText("units mm");
  await expect(marked(page)).toHaveCount(0);
  await expect(band(page)).toHaveCount(0);
  // The bed comes from the library, the room it is in belongs to this document.
  await card.getByRole("button", { name: "Jump to source" }).click();
  await expect(active).toContainText("room id=main");
  await expect(band(page)).toContainText("room id=main");
  await page.locator("#sourceToggle").click();
  await expect(card).toBeVisible();
  await expect(card.getByRole("button", { name: "Jump to source" })).toHaveCount(0);
  await page.locator("#sourceToggle").click();
  await expect(card.getByRole("button", { name: "Jump to source" })).toBeVisible();
});

for (const [name, declaration, room] of [
  ["id", "", "room id=import at (0,0) size 3000x2000"],
  ["variable", "  let import = 3000\n", "room id=a at (0,0) size import x 2000"],
] as const) {
  test(`a local ${name} named import keeps both directions of room navigation`, async ({ page }) => {
    const src = `plan "I" {\n${declaration}  ${room}\n}`;
    await gotoEdit(page, await shareHash(src));
    const floor = page.locator('.pz-stage svg [data-arch-kind="room"][data-arch-primary]');
    await page.locator(".cm-content").focus();
    await page.keyboard.press("ControlOrMeta+Home");
    if (declaration) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(floor).toHaveClass(/pg-mark/);
    await page.keyboard.press("ControlOrMeta+Home");
    await expect(marked(page)).toHaveCount(0);
    await floor.click({ force: true });
    await expect(band(page)).toHaveText(room);
    await expect(page.locator(".cm-activeLine")).toHaveText(room);
    await expect(page.getByRole("button", { name: "Jump to source" })).toBeVisible();
  });
}

test("a plan with imports still reveals its own room and auto-numbered furniture", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const sofa = 'furniture sofa at (2000,2800) size 2000x800 in main label "沙发"';
  const src = IMPORTED.replace("  # unrelated 1\n", `  ${sofa}\n`).replaceAll("\n", "\r\n");
  await page.goto(`/${await shareHash(src)}`);
  await waitForPlan(page);
  const seat = page.locator('.pz-stage svg [data-arch-id^="sofa_"][data-arch-primary]');
  await seat.click({ force: true });
  await expect(seat).toHaveClass(/pg-mark/);
  await page.locator("#sourceToggle").click();
  await waitForPlan(page);
  await expect(band(page)).toContainText(sofa);
  await expect(page.locator(".cm-activeLine")).toContainText(sofa);
  await page.locator('.pz-stage svg [data-arch-id="main"][data-arch-primary]').click({ force: true });
  await expect(band(page)).toContainText("room id=main");
  await expect(page.locator(".cm-content")).toBeFocused();
});

const BED_IN_LIB = "furniture bed at (0, 0) size 2000x900 rotate 270";

// The bare call does not prefix ids. Make both floors draw the very same id, kind and
// range, down to the last character. Only L2 actually declares the shape here.
async function collision(statement: string) {
  const lib = await readFile(new URL("../../examples/showcase/lib/furniture-sets.arch", import.meta.url), "utf8");
  const start = lib.indexOf(BED_IN_LIB);
  const head = `plan "Same span" {
  units mm
  import "lib/furniture-sets.arch": single_bed_set
  level 1 { single_bed_set() }
  level 2 {
    #`;
  expect(start).toBeGreaterThan(head.length + 5);
  const source = `${head.padEnd(start - 5, ".")}\n    ${statement}\n  }\n}`;
  expect(source.indexOf(statement)).toBe(start);
  return { source, span: `${start}:${start + statement.length}` };
}

test("matching auto id, keyword and offsets on another floor cannot impersonate a local bed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { source, span } = await collision(BED_IN_LIB);
  await gotoEdit(page, await shareHash(source));
  const bed = page.locator('.pz-stage svg [data-arch-id="bed_1"][data-arch-primary]');
  await expect(bed).toHaveAttribute("data-span", span);
  await page.locator(".cm-content").focus();
  await bed.click({ force: true });
  await expect(page.locator(".cm-activeLine")).toContainText('plan "Same span"');
  await expect(marked(page)).toHaveCount(0);
  await page.locator("#storeys button").nth(1).click();
  await waitForPlan(page);
  await expect(bed).toHaveAttribute("data-span", span);
  await bed.click({ force: true });
  await expect(band(page)).toContainText(BED_IN_LIB);
  await expectOutlined(page, span);
  await page.locator("#storeys button").first().click();
  await waitForPlan(page);
  await expect(bed).toHaveAttribute("data-span", span);
  await expect(band(page)).toHaveCount(0);
  await expect(marked(page)).toHaveCount(0);
});

const STALE_NOTE = "The drawing is out of date. It will update when the source compiles.";
const IMPORT_NOTE = "This room comes from an imported file.";

async function expectRoomNote(card: Locator, text: string) {
  const note = card.locator(".rc-note");
  await expect(note).toHaveText(text);
  await expect(card).toHaveAccessibleDescription(text);
  const rowStyle = (el: Element) => {
    const style = getComputedStyle(el);
    return [style.fontSize, style.lineHeight, style.color];
  };
  expect(await note.evaluate(rowStyle)).toEqual(await card.locator("dd").first().evaluate(rowStyle));
  await expect(note).toHaveCSS("margin-top", "8px");
}

// Leave the room intact and break a different statement. Wait for the actual error so
// a click during the debounce alone cannot satisfy the test.
async function breakLastLine(page: Page) {
  await page.locator(".cm-content").focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Home");
  await page.keyboard.insertText("  room id=unfinished at (");
  await expect(page.locator("#status")).toHaveClass(/err/);
  await waitForPlan(page);
  await expect(page.locator("html[data-stale]")).toHaveCount(1);
  await expect(page.locator(".cm-activeLine")).toContainText("room id=unfinished");
}

test("a stale drawing explains why a local room cannot jump until the edit is fixed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gotoEdit(page, await shareHash(IMPORTED));
  await openMore(page);
  await page.locator("#theme").selectOption("blueprint");
  await page.keyboard.press("Escape");
  await waitForPlan(page);
  await breakLastLine(page);
  await page.locator('.pz-stage svg [data-arch-id="main"][data-arch-primary]').click({ force: true });
  const card = page.getByRole("dialog", { name: "Bedroom" });
  const jump = card.getByRole("button", { name: "Jump to source" });
  await expectRoomNote(card, STALE_NOTE);
  await expect(card).not.toContainText(IMPORT_NOTE);
  await expect(jump).toHaveCount(0);
  await expect(page.locator(".cm-content")).toBeFocused();
  await expect(page.locator(".cm-activeLine")).toContainText("room id=unfinished");
  await expect(band(page)).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator("html[data-stale]")).toHaveCount(0);
  await waitForPlan(page);
  await expect(card).toHaveAccessibleDescription("");
  await expect(card.locator(".rc-note")).toHaveCount(0);
  await jump.click();
  await expect(band(page)).toContainText("room id=main");
});

test("a keyboard jump that has gone stale returns focus to the card and explains why", async ({ page }) => {
  await gotoEdit(page, await shareHash(PLAN));
  await page.locator('.pz-stage svg [data-arch-id="main"][data-arch-primary]').click({ force: true });
  const card = page.getByRole("dialog", { name: "Main" });
  const jump = card.getByRole("button", { name: "Jump to source" });
  await expect(jump).toBeVisible();
  await expect(band(page)).toContainText("room id=main");
  await breakLastLine(page);
  await jump.focus();
  await expect(jump).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(jump).toHaveCount(0);
  await expect(card).toBeFocused();
  await expect(card).toHaveAccessibleDescription(STALE_NOTE);
  await expect(page.locator(".cm-activeLine")).toContainText("room id=unfinished");
  await expect(band(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
});

async function openImportedRoom(page: Page) {
  // The bundled kits supply furniture only. Give the actual loader one room in place of the bed.
  const room = "room id=annex at (0,0) size 4000x3000";
  const { source, span } = await collision(room);
  await page.route(/\/assets\/bundled-libs-[\w-]+\.js$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    expect(body).toContain(BED_IN_LIB);
    await route.fulfill({ response, body: body.replace(BED_IN_LIB, room) });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gotoEdit(page, await shareHash(source));
  const floor = page.locator('.pz-stage svg [data-arch-id="annex"][data-arch-primary]');
  const card = page.getByRole("dialog", { name: "annex" });
  const jump = card.getByRole("button", { name: "Jump to source" });
  const editor = page.locator(".cm-content");
  await expect(floor).toHaveAttribute("data-span", span);
  return { floor, card, jump, editor, span, room };
}

test("after undo a stale room explains its import again", async ({ page }) => {
  const { floor, card, jump } = await openImportedRoom(page);
  await breakLastLine(page);
  await floor.click({ force: true });
  await expect(card).toHaveAccessibleDescription(STALE_NOTE);
  await expect(card).not.toContainText(IMPORT_NOTE);
  await expect(jump).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator("html[data-stale]")).toHaveCount(0);
  await waitForPlan(page);
  await expectRoomNote(card, IMPORT_NOTE);
  await expect(card).not.toContainText(STALE_NOTE);
  await expect(jump).toHaveCount(0);
});

test("an imported room explains the missing jump and leaves typing focus alone", async ({ page }) => {
  const { floor, card, jump, editor, span, room } = await openImportedRoom(page);
  await editor.focus();
  await floor.click({ force: true });
  await expectRoomNote(card, IMPORT_NOTE);
  await expect(card).not.toContainText(STALE_NOTE);
  await expect(jump).toHaveCount(0);
  await expect(editor).toBeFocused();
  await expect(page.locator(".cm-activeLine")).toContainText('plan "Same span"');
  await expect(band(page)).toHaveCount(0);
  // The open card refreshes in place. Same id and same span, but a local room this time.
  await page.locator("#storeys button").nth(1).click();
  await waitForPlan(page);
  await expect(floor).toHaveAttribute("data-span", span);
  await expect(card).not.toContainText(IMPORT_NOTE);
  await expect(card).toHaveAccessibleDescription("");
  await jump.click();
  await expect(editor).toBeFocused();
  await expect(band(page)).toContainText(room);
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

const CROSSING = `plan "Crossing" {
  units mm
  wall exterior thickness 200 { (0,2000) (6000,2000) }
  wall partition thickness 200 {
    (3000,0)
    (3000,4000)
  }
  window at (1000,2000) width 800 wall exterior
}`;

/** Click plan millimetres with a real pointer, including pointer capture during pan/zoom. */
async function clickPlan(page: Page, x: number, y: number) {
  const point = await page.locator(".pz-stage svg").evaluate(
    (el, [x, y]) => {
      const p = new DOMPoint(x, y).matrixTransform((el as SVGSVGElement).getScreenCTM()!);
      return { x: p.x, y: p.y };
    },
    [x, y],
  );
  await page.mouse.click(point.x, point.y);
}

test.describe("wall selection (RM9.692)", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("a multiline wall stays aligned without changing the accessible sheet or intercepting clicks", async ({
    page,
  }) => {
    await gotoEdit(page, await shareHash(CROSSING));
    await openMore(page);
    await page.locator("#accessible").check();
    await page.keyboard.press("Escape");
    const sheet = page.locator(".pz-stage svg");
    await expect(sheet).toHaveAttribute("role", "img");
    const before = await sheet.innerHTML();
    const viewport = page.locator(".pz-viewport");
    const reading = await viewport.ariaSnapshot();
    await page.locator(".cm-line").filter({ hasText: "(3000,0)" }).click();
    await expect(band(page)).toHaveCount(4);
    const layer = page.locator(".pg-wall-mark");
    await expect(layer).toBeVisible();
    await expect(layer).toHaveAttribute("aria-hidden", "true");
    await expect(layer).toHaveCSS("pointer-events", "none");
    await expect(layer.locator("[role],[tabindex]")).toHaveCount(0);
    expect(await viewport.ariaSnapshot()).toBe(reading);
    expect(await sheet.innerHTML()).toBe(before);
    await expect(layer.locator("path").last()).toHaveAttribute("d", "M3000 0L3000 4000");
    // At a free end the highlight stops at the authored point.
    const vertical = layer.locator("path").last();
    expect(
      await vertical.evaluate((el) => {
        const path = el as SVGPathElement;
        return [1, -1].map((y) => path.isPointInStroke(new DOMPoint(3000, y)));
      }),
    ).toEqual([true, false]);
    expect(
      await layer
        .locator(".pg-wall-body")
        .evaluate((el) => [1, -1].map((y) => (el as SVGPathElement).isPointInFill(new DOMPoint(3000, y)))),
    ).toEqual([true, false]);
    for (const zoom of ["in", "fit"]) {
      await page.locator(`[data-pz="${zoom}"]`).click();
      await expect
        .poll(() =>
          viewport.evaluate((el) => {
            const matrix = (selector: string) => {
              const { a, d, e, f } = el.querySelector<SVGSVGElement>(selector)!.getScreenCTM()!;
              return [a, d, e, f];
            };
            const expected = matrix(".pz-stage svg");
            return matrix(".pg-wall-mark").every((v, i) => Math.abs(v - expected[i]) < 0.01);
          }),
        )
        .toBe(true);
    }
    // An equal-thickness crossing chooses the first wall even with the other one selected.
    await clickPlan(page, 3000, 2000);
    await expect(page.locator(".cm-activeLine")).toContainText("wall exterior");
    await expect(layer.locator("path").last()).toHaveAttribute("d", "M0 2000L6000 2000");
    await clickPlan(page, 1000, 2000);
    await expect(band(page)).toContainText("window at");
    await expect(layer).toHaveCount(0);
    await clickPlan(page, 3000, 3100);
    await expect(page.locator(".cm-activeLine")).toContainText("wall partition");
    await expect(layer).toBeVisible();
    await page.keyboard.press("End");
    await page.keyboard.type(" (((");
    await expect(page.locator("html[data-stale]")).toHaveCount(1);
    await expect(layer).toHaveCount(0);
    await clickPlan(page, 3000, 2000);
    await expect(page.locator(".cm-activeLine")).toContainText("wall partition");
    await expect(band(page)).toHaveCount(0);
    await expect(layer).toHaveCount(0);
  });

  test("the #2607 corner gains ink past the source dot and keeps both marks at screen scale", async ({ page }) => {
    const plan = await readFile(new URL("../test/wall-2607.arch", import.meta.url), "utf8");
    await gotoEdit(page, await shareHash(plan));
    await expect.poll(() => atRest(page)).toBe(true);
    const layer = page.locator(".pg-wall-mark");
    await expect(layer).toHaveCount(0);
    // Compare actual pixels before and after selection on this browser, without
    // a font- or platform-dependent golden. Coordinates come from the sheet.
    const [cap, dot, mid] = await page.locator(".pz-stage svg").evaluate((svg) => {
      const m = (svg as SVGSVGElement).getScreenCTM()!;
      return [
        [7340, 180],
        [7160, 360],
        [4000, 360],
      ].map(([x, y]) => {
        const p = new DOMPoint(x, y).matrixTransform(m);
        return { x: Math.floor(p.x), y: Math.floor(p.y) };
      });
    });
    const capture = async () => PNG.sync.read(await page.screenshot({ scale: "css" }));
    const before = await capture();
    await page.locator(".cm-line").filter({ hasText: "id=aussenflur " }).click();
    await expect(layer.locator(".pg-wall-line")).toHaveAttribute("d", "M360 360L7160 360");
    await expect(layer.locator(".pg-wall-dots")).toHaveAttribute("d", "M360 360h0M7160 360h0");
    await expect(layer.locator(".pg-wall-body")).toBeVisible();
    const after = await capture();
    const blueMinusRed = (img: PNG) => {
      const i = 4 * (cap.y * img.width + cap.x);
      return img.data[i + 2] - img.data[i];
    };
    expect(blueMinusRed(after) - blueMinusRed(before)).toBeGreaterThan(60);
    const lightPixels = ({ x, y }: typeof dot) => {
      let n = 0;
      for (let dy = -4; dy <= 4; dy++) {
        const i = 4 * ((y + dy) * after.width + x);
        if (after.data[i] > 165 && after.data[i + 1] > 165) n++;
      }
      return n;
    };
    expect(lightPixels(dot)).toBeGreaterThanOrEqual(4);
    expect(lightPixels(mid)).toBeGreaterThan(0);
    expect(lightPixels(mid)).toBeLessThanOrEqual(2);

    // Clicking the part formerly left unmarked also selects the top wall.
    await page.locator(".cm-line").filter({ hasText: "id=aussenkuecheflur " }).click();
    await expect(layer.locator(".pg-wall-dots")).toHaveAttribute("d", "M7190 330h0M7190 7670h0");
    await clickPlan(page, 7340, 180);
    await expect(page.locator(".cm-activeLine")).toContainText("id=aussenflur ");
    for (const zoom of ["in", "fit"]) {
      await page.locator(`[data-pz="${zoom}"]`).click();
      await expect.poll(() => atRest(page)).toBe(true);
      await expect
        .poll(() =>
          layer.evaluate((svg) => {
            const scale = (svg as SVGSVGElement).getScreenCTM()!.a;
            return [".pg-wall-line", ".pg-wall-dots"].map((selector) => {
              const width = getComputedStyle(svg.querySelector(selector)!).strokeWidth;
              return Number((Number(/[\d.]+/.exec(width)?.[0]) * scale).toFixed(1));
            });
          }),
        )
        .toEqual([1.5, 5]);
    }
  });

  test("a 100 mm wall on a 60 m plan retains plum pixels at fit", async ({ page }) => {
    await gotoEdit(
      page,
      await shareHash(`plan "Long" {
      units mm
      wall id=thin partition thickness 100 { (0,0) (60000,0) }
    }`),
    );
    await expect.poll(() => atRest(page)).toBe(true);
    await page.locator(".cm-line").filter({ hasText: "id=thin" }).click();
    const line = page.locator(".pg-wall-line");
    await expect(line).toHaveAttribute("d", "M0 0L60000 0");
    const { x, y, thickness, core } = await line.evaluate((el) => {
      const m = (el as SVGPathElement).getScreenCTM()!;
      const p = new DOMPoint(30000, 0).matrixTransform(m);
      const stroke = Number(/[\d.]+/.exec(getComputedStyle(el).strokeWidth)?.[0]);
      return { x: Math.floor(p.x), y: Math.floor(p.y), thickness: 100 * m.a, core: stroke * m.a };
    });
    expect(thickness).toBeLessThan(1.5);
    expect(core).toBeLessThan(0.55);
    const image = PNG.sync.read(await page.screenshot({ scale: "css" }));
    let plum = 0;
    for (let dy = -3; dy <= 3; dy++) {
      const i = 4 * ((y + dy) * image.width + x);
      if (image.data[i + 2] - image.data[i] > 60) plum++;
    }
    expect(plum).toBeGreaterThanOrEqual(2);
  });

  test("a click inside the through wall at a remodel T selects part", async ({ page }) => {
    await gotoEdit(
      page,
      await shareHash(`plan "T" {
      units mm
      wall id=fresh partition thickness 100 status new { (0,2500) (4000,2500) }
      wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
      wall id=part partition thickness 100 { (4000,0) (4000,5000) }
    }`),
    );
    await clickPlan(page, 4020, 2500);
    await expect(band(page)).toContainText("id=part");
    await clickPlan(page, 3900, 2500);
    await expect(band(page)).toContainText("id=fresh");
  });

  test("a mitre beyond both square caps belongs to the wall on that side of the joint", async ({ page }) => {
    await gotoEdit(
      page,
      await shareHash(`plan "Mitre" {
      units mm
      wall id=base exterior thickness 800 { (0,0) (8000,0) }
      wall id=side exterior thickness 800 { (8000,0) (2000,-8000) }
    }`),
    );
    // The mitre runs from (8800,400) to (7200,-400).
    await clickPlan(page, 8500, 320);
    await expect(band(page)).toContainText("id=base");
    await clickPlan(page, 8500, 180);
    await expect(band(page)).toContainText("id=side");
  });

  test("a wall picked before Source opens is revealed there, including over CRLF", async ({ page }) => {
    const lint: string[] = [];
    page.on("request", (req) => {
      if (/\/lint-[^/]+\.js$/.test(req.url())) lint.push(req.url());
    });
    await page.goto(`/${await shareHash(CROSSING.replaceAll("\n", "\r\n"))}`);
    await waitForPlan(page);
    await clickPlan(page, 3000, 2000);
    await expect(page.locator(".pg-wall-mark")).toBeVisible();
    expect(lint).toEqual([]);
    await expect(page.locator(".cm-content")).toHaveCount(0);
    await page.locator("#sourceToggle").click();
    await waitForPlan(page);
    await expect(band(page)).toContainText("wall exterior thickness 200 { (0,2000) (6000,2000) }");
    await expect(page.locator(".pg-wall-mark")).toBeVisible();
  });

  test("opening Source while the view pick is waiting keeps the pending wall click", async ({ page }) => {
    await page.goto(`/${await shareHash(CROSSING)}`);
    await waitForPlan(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/wall-paths-*.js", async (route) => {
      await held;
      await route.continue();
    });
    const asked = page.waitForRequest(/wall-paths-/);
    try {
      await clickPlan(page, 3000, 3100);
      await asked;
      await page.locator("#sourceToggle").click();
      await expect(page.locator(".cm-content")).toBeVisible();
      await waitForPlan(page);
      await expect(band(page)).toHaveCount(0);
    } finally {
      release();
    }
    await expect(page.locator(".cm-activeLine")).toContainText("wall partition");
    await expect(band(page)).toHaveCount(4);
    await expect(page.locator(".pg-wall-mark path").last()).toHaveAttribute("d", "M3000 0L3000 4000");
  });

  test("a real wall lookup leaves the thin room leader clickable inside demolition", async ({ page }) => {
    let loaded = false;
    page.on("response", (response) => {
      if (response.ok() && /\/wall-paths-[^/]+\.js$/.test(response.url())) loaded = true;
    });
    await gotoEdit(
      page,
      await shareHash(`plan "Leader" {
  units mm
  room id=small at (0,0) size 1000x2000 label "Hauswirtschaftsraum" uses storage
  room id=hall at (0,2000) size 6000x4000 label "Hall" uses circulation
  wall partition thickness 1200 status demolish { (0,1500) (4000,1500) }
}`),
    );
    // Start outside both rooms so the room card cannot cover the leader.
    await clickPlan(page, 3000, 1500);
    await expect(band(page)).toContainText("wall partition");
    await expect(page.locator(".pg-wall-mark path").last()).toHaveAttribute("d", "M0 1500L4000 1500");
    expect(loaded).toBe(true);

    const leader = page.locator('.pz-stage line[data-arch-id="small"]');
    const point = await leader.evaluate((el) => {
      const line = el as SVGLineElement;
      const outline = line.ownerSVGElement!.querySelector<SVGPathElement>("#A-WALL path[stroke-dasharray]")!;
      const screen = line.getScreenCTM()!;
      const wall = outline.getScreenCTM()!.inverse();
      const length = line.getTotalLength();
      // Rounding can miss a subpixel stroke. Sample the middle half, away from the dot and text.
      for (let i = 16; i <= 48; i++) {
        const p = line.getPointAtLength((length * i) / 64).matrixTransform(screen);
        const x = Math.round(p.x);
        const y = Math.round(p.y);
        if (
          document.elementFromPoint(x, y) === line &&
          outline.isPointInFill(new DOMPoint(x, y).matrixTransform(wall))
        ) {
          return { x, y };
        }
      }
      throw new Error("No screen pixel hits the room leader inside the demolition outline");
    });
    await page.mouse.click(point.x, point.y);
    await expect(band(page)).toContainText("room id=small");
    await expect(leader).toHaveClass(/pg-mark/);
    await expect(page.locator(".pg-wall-mark")).toHaveCount(0);
  });

  test("a transparent demolition body over timber picks the wall and keeps the room card", async ({ page }) => {
    const wall = "wall partition thickness 200 status demolish { (500,2000) (5400,2000) }";
    await gotoEdit(
      page,
      await shareHash(`plan "Change" {
  units mm
  room id=a at (0,0) size 6000x5000 label "Hall" floor timber
  ${wall}
}`),
    );
    await expect(page.locator("#A-WALL path[stroke-dasharray]")).toHaveAttribute("fill", "none");
    await clickPlan(page, 4300, 2000);
    await expect(band(page)).toContainText(wall);
    await expect(page.locator(".pg-wall-mark path").last()).toHaveAttribute("d", "M500 2000L5400 2000");
    await expect(page.locator(".room-card")).toContainText("Hall");
    await clickPlan(page, 4300, 2900);
    await expect(band(page)).toContainText("room id=a");
    await expect(page.locator(".pg-wall-mark")).toHaveCount(0);
  });

  test("both demolition walls in the renovation example are selectable through the timber floor", async ({ page }) => {
    const plan = await readFile(new URL("../../examples/showcase/renovation.arch", import.meta.url), "utf8");
    await gotoEdit(page, await shareHash(plan));
    await clickPlan(page, 1700, 3400);
    await expect(band(page)).toContainText("wall id=x_kitchen");
    await expect(page.locator(".pg-wall-mark path").last()).toHaveAttribute("d", "M0 3400L3400 3400");
    await page.locator(".room-card .rc-close").click();
    await clickPlan(page, 3400, 6000);
    await expect(band(page)).toContainText("wall id=x_dining");
    await expect(page.locator(".pg-wall-mark path").last()).toHaveAttribute("d", "M3400 3900L3400 7500");
  });

  test("a curved wall is picked on its arc and marked only on its own storey", async ({ page }) => {
    const ring = "wall exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }";
    const arc = "wall partition thickness 200 { (1000,3000) arc (5000,3000) radius 2000 cw }";
    await gotoEdit(
      page,
      await shareHash(`plan "Arc" {
  units mm
  level 1 { ${ring} }
  level 2 {
    ${ring}
    ${arc}
  }
}`),
    );
    const storeys = page.locator("#storeys button");
    await storeys.nth(1).click();
    await waitForPlan(page);
    await clickPlan(page, 3000, 1000);
    const body = page.locator(".pg-wall-mark path").last();
    await expect(body).toHaveAttribute("d", "M1000 3000A2000 2000 0 0 1 5000 3000");
    await expect(band(page)).toContainText(arc);
    await storeys.first().click();
    await waitForPlan(page);
    await expect(body).toHaveCount(0);
    await expect(band(page)).toHaveCount(0);
    await storeys.nth(1).click();
    await waitForPlan(page);
    await expect(body).toBeVisible();
    await expect(band(page)).toContainText(arc);
  });
});

test("the wall stays on the sheet throughout both animated Source refits", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await gotoEdit(page, await shareHash(CROSSING));
  await page.locator(".cm-line").filter({ hasText: "(3000,0)" }).click();
  await expect(page.locator(".pg-wall-mark")).toBeVisible();
  await expect.poll(() => atRest(page)).toBe(true);
  for (const mode of ["view", "edit"]) {
    const sample = await page.evaluate(async () => {
      const sheet = document.querySelector<SVGSVGElement>(".pz-stage svg")!;
      const stage = sheet.parentElement!;
      const overlay = document.querySelector<HTMLElement>(".pz-overlay")!;
      stage.style.setProperty("--dur-base", "600ms");
      overlay.style.setProperty("--dur-base", "600ms");
      document.querySelector<HTMLButtonElement>("#sourceToggle")!.click();
      let frames = 0;
      let error = 0;
      const deadline = performance.now() + 2000;
      while (performance.now() < deadline) {
        await new Promise(requestAnimationFrame);
        const sliding = stage.getAnimations().some((a) => (a as CSSTransition).transitionProperty === "transform");
        if (!sliding && frames) break;
        if (!sliding) continue;
        const matrix = (selector: string) => {
          const { a, d, e, f } = document.querySelector<SVGSVGElement>(selector)!.getScreenCTM()!;
          return [a, d, e, f];
        };
        const plan = matrix(".pz-stage svg");
        matrix(".pg-wall-mark").forEach((v, i) => {
          error = Math.max(error, Math.abs(v - plan[i]));
        });
        frames++;
      }
      return { frames, error };
    });
    await expect(page.locator("html")).toHaveAttribute("data-mode", mode);
    expect(sample.frames).toBeGreaterThan(1);
    expect(sample.error).toBeLessThan(0.1);
  }
});
