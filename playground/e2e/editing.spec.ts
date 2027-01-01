import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { srcFromHash } from "../src/share.js";
import {
  ARC_RADIUS_ERROR_PLAN,
  AUTOSAVE_KEY,
  BROKEN_PLAN,
  enterEdit,
  gotoEdit,
  openMore,
  RESIZED_PLAN,
  SIMPLE_PLAN,
  setEditorSource,
  shareHash,
  waitForPlan,
} from "./fixtures.js";

const example = (name: string) =>
  readFileSync(new URL(`../../examples/${name}.arch`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");

/**
 * The authoring loop, end to end in the browser: type → debounced recompile →
 * diagnostics as data → apply the machine-applicable fix → clean again. In edit mode
 * (`gotoEdit`), where the editor and the diagnostics drawer are.
 *
 * The fix button routes through the same `rankFixes` → `applyFixes` pair that
 * `arch fix` uses, so this is also the assertion that the page and the CLI make
 * the identical edit.
 */
test.describe("editing", () => {
  test("accepting room at ro|om keeps the original source", async ({ page }) => {
    const room = "room id=a at (0,0) size 3000x2000";
    await gotoEdit(page, await shareHash(`plan "A" {\n  ${room}\n}`));
    await page.locator(".cm-content").focus();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("ArrowDown");
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Control+Space");
    await page
      .locator(".cm-completionLabel")
      .filter({ hasText: /^room$/ })
      .click();
    await expect(page.locator(".cm-tooltip-autocomplete")).toBeHidden();
    await expect(page.locator(".cm-activeLine")).toHaveText(room);
    await waitForPlan(page);
    await expect(page.locator("#status")).not.toHaveClass(/err/);
  });

  test("a typed edit recompiles the preview after the debounce", async ({ page }) => {
    await gotoEdit(page);

    await setEditorSource(page, SIMPLE_PLAN);
    await expect.poll(() => page.locator(".pz-stage svg").getAttribute("viewBox")).toBeTruthy();
    const first = await page.locator(".pz-stage svg").getAttribute("viewBox");

    // Same plan, 1.5x wider — the viewBox must move, which only a real recompile does.
    await setEditorSource(page, RESIZED_PLAN);
    await expect.poll(() => page.locator(".pz-stage svg").getAttribute("viewBox")).not.toBe(first);
    await expect(page.locator("#status")).not.toHaveClass(/err/);
  });

  test("phone Code wraps a long unbroken line and follows the 900px breakpoint", async ({ page }) => {
    const line = `# ${"LongWord".repeat(24)}`;
    const source = `${SIMPLE_PLAN}\n${line}`;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${await shareHash(source)}&edit`);
    await waitForPlan(page);
    await page.locator(".mview[data-mview=code]").click();
    const comment = page.locator(".cm-line").filter({ hasText: "LongWord" });
    const rows = () =>
      comment.evaluate((el) =>
        Math.round(el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight)),
      );
    const overflow = () => page.locator(".cm-scroller").evaluate((el) => el.scrollWidth - el.clientWidth);
    await expect(comment).toHaveText(line);
    await expect.poll(rows).toBeGreaterThan(1);
    await expect.poll(overflow).toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 901, height: 844 });
    await expect.poll(rows).toBe(1);
    await expect.poll(overflow).toBeGreaterThan(0);
    await page.setViewportSize({ width: 900, height: 844 });
    await expect.poll(rows).toBeGreaterThan(1);
    await expect.poll(overflow).toBeLessThanOrEqual(1);
    // Only the presentation changed. No hard breaks were inserted in the document.
    await expect(comment).toHaveText(line);
    expect(await srcFromHash(await page.evaluate(() => location.hash))).toBe(source);
  });

  test("a plan that opens with a misspelt id gets its suggestion, with no edit in between", async ({ page }) => {
    // The suggestion's code loads after the first drawing, which does not wait for it.
    const plan =
      'plan "P" {\n  room id=hall at (0,0) size 4000x3000\n  furniture chair at (1000,1000) size 500x500 in hal\n}';
    // No drawing comes of it, so there is none to wait for.
    await page.goto(`/${await shareHash(plan)}&edit`);
    const row = page.locator("#errors .diagrow", { has: page.locator("code", { hasText: "E_FURN_ROOM" }) });
    await expect(row.locator(".diag-next")).toContainText("did you mean hall?");
  });

  test("surfaces an E_ code in the diagnostics panel and applies its fix", async ({ page }) => {
    await gotoEdit(page);

    await setEditorSource(page, ARC_RADIUS_ERROR_PLAN);

    // Diagnostics are data, not a toast: the panel shows the catalogued code.
    const errors = page.locator("#errors");
    await expect(errors).toHaveClass(/show/);
    const row = errors.locator(".diagrow", { has: page.locator("code", { hasText: "E_ARC_RADIUS" }) });
    await expect(row).toBeVisible();
    await expect(page.locator("#status")).toHaveClass(/err/);
    // Written for a person (card RM9.232): the message and the buttons show; the code, the place and
    // the remedy's words wait behind the row's closed Details.
    await expect(row.locator(".diag-msg")).toBeVisible();
    await expect(row.locator(".diag-fix")).toBeHidden();
    await row.locator(".diag-more > summary").click();
    await expect(row.locator(".diag-fix")).toBeVisible();
    await expect(row.locator(".diag-more code")).toHaveText("E_ARC_RADIUS");

    // Apply it for real — the same edit `arch fix` would make.
    const apply = row.locator(".diag-apply");
    await expect(apply).toHaveAttribute("title", /minimum radius 2000/);
    await apply.click();

    // Source updated…
    await expect(page.locator(".cm-content")).toContainText("radius 2000");
    // …and the plan is clean: panel hidden, status recovered, plan drawn.
    await expect(errors).not.toHaveClass(/show/);
    await expect(errors.locator(".diagrow")).toHaveCount(0);
    await expect(page.locator("#status")).not.toHaveClass(/err/);
    await expect(page.locator(".pz-stage svg")).toBeVisible();
  });

  test("keeps the last good preview while the source is broken", async ({ page }) => {
    await gotoEdit(page);
    await setEditorSource(page, SIMPLE_PLAN);
    await expect(page.locator("#status")).not.toHaveClass(/err/);
    const good = await page.locator(".pz-stage svg").getAttribute("viewBox");

    await setEditorSource(page, `plan "E2E" {\n  units mm\n  romo at (0,0) size 4000x3000\n}`);
    await expect(page.locator("#status")).toHaveClass(/err/);
    // main.ts returns early on an error — the stage still shows the last good plan.
    await expect(page.locator(".pz-stage svg")).toBeVisible();
    expect(await page.locator(".pz-stage svg").getAttribute("viewBox")).toBe(good);
  });

  test("a diagnostic row jumps the editor caret to its source span", async ({ page }) => {
    await gotoEdit(page);
    await setEditorSource(page, ARC_RADIUS_ERROR_PLAN);

    const row = page.locator("#errors .diagrow").first();
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute("data-offset", /^\d+$/);
    // Its message, not the row's middle: the row now holds buttons (Undo my last change, Apply fix).
    await row.locator(".diag-msg").click();
    // The row discloses its Details (the code, the remedy, the catalogued cause/example)…
    await expect(row).toHaveClass(/open/);
    await expect(row.locator(".diag-more")).toHaveAttribute("open", "");
    // …and focus lands back in the editor at the offending span.
    await expect(page.locator(".cm-content")).toBeFocused();
  });

  test("the keyboard goes from a diagnostic to its place in the source, on a desktop and on a phone", async ({
    page,
  }) => {
    // Card RM9.522: the message and the line:col are buttons, not a click on a `div`.
    await gotoEdit(page);
    await setEditorSource(page, ARC_RADIUS_ERROR_PLAN);
    const row = page.locator("#errors .diagrow").first();
    const offset = Number(await row.getAttribute("data-offset"));
    const editor = page.locator(".cm-content");
    const message = row.getByRole("button", { name: (await row.locator(".diag-msg").textContent())! });
    // Typed over the selection, an X says where the caret is.
    const typed = async () => {
      await page.keyboard.type("X");
      await expect
        .poll(() => page.evaluate((k) => localStorage.getItem(k)?.indexOf("X"), AUTOSAVE_KEY), "the caret's place")
        .toBe(offset);
    };
    // It is a tab stop: Shift+Tab from the row's next control comes back to it.
    await message.focus();
    await page.keyboard.press("Tab");
    await expect(row.locator(".diag-undo")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(message).toBeFocused();
    await expect(message).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Enter");
    await expect(row.locator(".diag-more")).toHaveAttribute("open", "");
    await expect(message).toHaveAttribute("aria-expanded", "true");
    await expect(editor).toBeFocused();
    await typed();

    // A phone's Checks view hides the editor: the line:col, in Details, switches to Code and goes there.
    await setEditorSource(page, ARC_RADIUS_ERROR_PLAN);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.locator('.mview[data-mview="checks"]').click();
    if ((await row.locator(".diag-more").getAttribute("open")) === null) {
      await message.press("Enter");
      await expect(message, "a hidden editor takes no focus").toBeFocused();
    }
    await row.locator(".diag-more > summary").focus();
    await page.keyboard.press("Tab");
    await expect(row.locator(".diag-loc")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator('.mview[data-mview="code"]')).toHaveAttribute("aria-pressed", "true");
    await expect(editor).toBeFocused();
    await typed();
  });

  test("the editor's tooltip sets backticked words in the source's type", async ({ page }) => {
    await gotoEdit(page);
    await setEditorSource(
      page,
      'plan "P" {\n  wall w thickness 100 { (0,0) (4000,0) }\n  opening on w at 500 widthh 900\n}\n',
    );
    await page.locator(".cm-lintRange").last().hover();
    const tip = page.locator(".cm-diagnosticText", { hasText: "This opening has no" });
    await expect(tip.locator(".lang-word")).toHaveText("width <mm>");
    await expect(tip).not.toContainText("`");
  });

  test("a diagnostic's words can be selected with the mouse: the drag does not jump", async ({ page }) => {
    await gotoEdit(page);
    await setEditorSource(page, ARC_RADIUS_ERROR_PLAN);
    const message = page.locator("#errors .diag-msg").first();
    const box = (await message.boundingBox())!;
    await page.mouse.move(box.x + 1, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + 8, { steps: 5 });
    await page.mouse.up();
    expect(await page.evaluate(() => String(getSelection()))).toContain("Wall");
    await expect(message).toHaveAttribute("aria-expanded", "false");
    // A plain press still opens the row and goes to the source.
    await message.click();
    await expect(message).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".cm-content")).toBeFocused();

    // Words selected in Details stay selected, and do not take the next press on the line:col with them.
    const fix = (await page.locator("#errors .diag-fix").first().boundingBox())!;
    await page.mouse.move(fix.x + 40, fix.y + 8);
    await page.mouse.down();
    await page.mouse.move(fix.x + 160, fix.y + 8, { steps: 5 });
    await page.mouse.up();
    expect(await page.evaluate(() => String(getSelection())), "the fix's words").not.toBe("");
    await expect(page.locator(".cm-content")).not.toBeFocused();
    await page.locator("#errors .diag-loc").first().click();
    await expect(page.locator(".cm-content")).toBeFocused();
  });

  test("a compile that throws replaces the old rows with the ways back, and the next one clears them", async ({
    page,
  }) => {
    // Card RM9.522, main.ts `renderFailed` to the drawer. With no worker the page compiles, and what
    // stops the compiler stops the render.
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, "Worker");
    });
    await gotoEdit(page);
    await setEditorSource(page, SIMPLE_PLAN);
    await waitForPlan(page);
    await setEditorSource(page, ARC_RADIUS_ERROR_PLAN);
    const errors = page.locator("#errors");
    await expect(errors.locator(".diag-error")).toHaveCount(1);
    await page.evaluate(() => {
      const w = window as unknown as { __hypot: typeof Math.hypot };
      w.__hypot = Math.hypot;
      Math.hypot = () => {
        throw new Error("stopped by the test");
      };
    });
    // Not `setEditorSource`: it waits for the autosave, which a render that failed does not make.
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(RESIZED_PLAN);
    await expect(page.locator("#statusText")).toContainText("The compiler failed on this plan");
    // The rows of the text before are gone: no fix, no code, and the way back in their place.
    await expect(errors.locator(".diagrow")).toHaveCount(0);
    await expect(errors.locator(".diag-next")).toHaveText("The compiler stopped on this text and gave no reason.");
    await expect(errors.locator(".diag-steps li")).toHaveCount(2);
    await expect(errors.locator(".diag-drawn")).toContainText("still your last version without errors");
    await expect(page.locator("html")).toHaveAttribute("data-stale", "");
    await expect(page.locator("#mviewCount")).toHaveText("1");

    // The compiler works again: Undo my last change draws the plan and clears the drawer's failure.
    await page.evaluate(() => {
      Math.hypot = (window as unknown as { __hypot: typeof Math.hypot }).__hypot;
    });
    await errors.getByRole("button", { name: "Undo my last change" }).click();
    await waitForPlan(page);
    await expect(errors.locator(".diag-steps")).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-stale");
    await expect(page.locator(".cm-content")).toContainText("6000x4000");
  });

  test("Undo my last change puts back the last plan without errors, as one undo step", async ({ page }) => {
    await gotoEdit(page);
    await setEditorSource(page, SIMPLE_PLAN);
    await expect(page.locator("#status")).not.toHaveClass(/err/);
    const broken = `${SIMPLE_PLAN.slice(0, -1)}  romo at (0,0) size 4000x3000\n}`;
    await setEditorSource(page, broken);
    const errors = page.locator("#errors");
    await expect(errors.locator(".diagrow").first()).toBeVisible();
    // The first line is the compiler's own message; the one button after it is the way back.
    const undo = errors.locator(".diagrow").first().getByRole("button", { name: "Undo my last change" });
    await expect(undo).toBeVisible();
    await expect(errors.getByRole("button", { name: "Undo my last change" })).toHaveCount(1);
    await undo.click();
    // Through the editor's own change path: the text, the drawing, the draft and the link follow.
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), AUTOSAVE_KEY)).toBe(SIMPLE_PLAN);
    // The error and its button are gone. The drawer may stay: this plan has a warning of its own
    // (its wall thickness is snapped to the grid), and a warning offers no Undo.
    await expect(errors.locator(".diag-error")).toHaveCount(0);
    await expect(errors.getByRole("button", { name: "Undo my last change" })).toHaveCount(0);
    await expect(page.locator("#status")).not.toHaveClass(/err/);
    await expect.poll(async () => srcFromHash(await page.evaluate(() => location.hash))).toBe(SIMPLE_PLAN);
    // The button is gone: the focus is in the editor, not on the page.
    await expect(page.locator(".cm-content")).toBeFocused();
    // One undo step: Ctrl+Z brings the broken text back.
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), AUTOSAVE_KEY)).toBe(broken);
  });

  test("a re-fitted snapshot forgets the previous plan's Undo point even if it cannot draw", async ({ page }) => {
    // A clean replacement would set its own restore point, hiding a missing refit → planReplaced.
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await setEditorSource(page, BROKEN_PLAN);
    const undo = page.locator("#errors").getByRole("button", { name: "Undo my last change" });
    await expect(undo).toBeVisible(); // the same text as an ordinary edit can be undone
    await openMore(page);
    await page.locator("#saved").click();
    await page.locator(".snap-pop .snap-save").click();
    await expect(page.locator(".snap-pop .snap-row")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await setEditorSource(page, RESIZED_PLAN);
    await expect(page.locator("#errors .diag-error")).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-stale");
    await openMore(page);
    await page.locator("#saved").click();
    await page.locator(".snap-pop .snap-restore").click();
    await expect(page.locator(".cm-content")).toContainText("romo");
    await expect(page.locator("html")).toHaveAttribute("data-stale", "");
    await expect(page.locator("#errors .diag-error").first()).toBeVisible();
    await expect(undo).toHaveCount(0);
  });

  test("no Undo my last change before any plan has drawn without errors", async ({ page }) => {
    // No drawing to wait for (the plan does not compile): wait for the app instead.
    await page.goto(`/${await shareHash(BROKEN_PLAN)}&edit`);
    await expect(page.locator("html[data-booting]")).toHaveCount(0);
    await expect(page.locator("#errors .diagrow").first()).toBeVisible();
    await expect(page.locator("#errors .diag-msg").first()).toBeVisible();
    await expect(page.locator("#errors .diag-undo")).toHaveCount(0);
  });

  // Card RM9.212: from a failed edit back to a drawing.
  const R_LIVING = `plan "E2E" {
  units mm
  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r_living at (0,0) size 6000x4000 label "Private Study"
}`;
  const NO_EQUALS = R_LIVING.replace("id=r_living", "id r_living");
  const NOT_ADJACENT = `plan "E2E" {
  units mm
  room id=r_a at (0,0) size 3000x3000 label "Private Study"
  room id=r_b at (5000,0) size 3000x3000
  opening between r_a and r_b width 900
}`;

  /** Hold the worker's replies while `__hold` is set: a late reply, at a moment the test chooses. */
  const holdReplies = async (page: Page) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __hold: boolean; __held: (() => void)[] };
      w.__hold = false;
      w.__held = [];
      const add = Worker.prototype.addEventListener;
      Worker.prototype.addEventListener = function (this: Worker, type: string, fn: (e: Event) => void) {
        const late = (e: Event) => (w.__hold ? void w.__held.push(() => fn(e)) : fn(e));
        return add.call(this, type, type === "message" ? late : fn);
      } as Worker["addEventListener"];
    });
  };
  const hold = (page: Page) =>
    page.evaluate(() => {
      (window as unknown as { __hold: boolean }).__hold = true;
    });
  const release = (page: Page) =>
    page.evaluate(() => {
      const w = window as unknown as { __hold: boolean; __held: (() => void)[] };
      w.__hold = false;
      for (const run of w.__held.splice(0)) run();
    });

  test("a failed edit says which text is drawn, and the fix brings text and drawing back together", async ({
    page,
  }) => {
    await holdReplies(page);
    await gotoEdit(page);
    await setEditorSource(page, R_LIVING);
    await waitForPlan(page);
    await setEditorSource(page, NO_EQUALS);
    const errors = page.locator("#errors");
    const note = errors.locator(".diag-drawn");
    await expect(note).toContainText("still your last version without errors");
    await expect(page.locator("html")).toHaveAttribute("data-stale", "");

    // The fix is in the text, its compile still on the way: nothing on screen claims to be its result.
    await hold(page);
    await errors.locator(".diag-apply").click();
    await expect(page.locator(".cm-content")).toContainText("id=r_living");
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __held: unknown[] }).__held.length))
      .not.toBe(0);
    await expect(page.locator("html")).toHaveAttribute("data-stale", "");
    await expect(errors.locator(".diag-error")).toHaveCount(1);
    // Its button is of the text before the fix: pressed again, it changes nothing.
    await errors.locator(".diag-apply").click();
    await expect(page.locator("#statusText")).toContainText("The plan changed");
    await expect(page.locator(".cm-content")).toContainText("room id=r_living at");

    // The reply lands: the error, the note and the dimming go in the one step that draws the plan.
    await release(page);
    await waitForPlan(page);
    await expect(errors.locator(".diag-error")).toHaveCount(0);
    await expect(note).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-stale");
    await expect(page.locator(".pz-stage svg")).toContainText("Private Study");
    // The button pressed is gone with its error: the keyboard is in the editor, not on the page.
    await expect(page.locator(".cm-content")).toBeFocused();

    // Ctrl+Z over the fix: the drawing is the fixed text's, the newest good one, and is called no older.
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.locator(".cm-content")).toContainText("room id r_living at");
    await expect(note).toContainText("still the last plan drawn without errors");
  });

  test("a press on an old list keeps the keyboard on its button, and the second press applies", async ({ page }) => {
    await holdReplies(page);
    await gotoEdit(page);
    await setEditorSource(page, NO_EQUALS);
    const apply = page.locator("#errors .diag-apply");
    await expect(apply).toBeVisible();
    await hold(page);
    // Not `setEditorSource`: it waits for the autosave, which waits for the reply held here.
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(`# a note\n${NO_EQUALS}`);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __held: unknown[] }).__held.length))
      .not.toBe(0);
    await apply.press("Enter");
    await expect(page.locator("#statusText")).toContainText("The plan changed");
    await release(page);
    await waitForPlan(page);
    await expect(apply).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator(".cm-content")).toContainText("room id=r_living at");
    await expect(page.locator(".cm-content")).toContainText("# a note");
  });

  test("Copy for a report, from the keyboard: codes, version and page only; a refusal selects the line", async ({
    page,
  }) => {
    await gotoEdit(page);
    await setEditorSource(page, NOT_ADJACENT);
    const errors = page.locator("#errors");
    const row = errors.locator(".diag-error");
    await expect(row.locator(".diag-next")).toContainText("No automatic fix. Name two rooms that meet along an edge");
    await expect(row.locator(".diag-apply")).toHaveCount(0);
    const LINE = /^E_WALL_BETWEEN_NOT_ADJACENT · ArchLang \d+\.\d+\.\d+\S* · playground editor$/;
    // Tab reaches it from the row before it, and Enter presses it.
    const copy = errors.locator(".diag-copy");
    await row.locator(".diag-more > summary").focus();
    await page.keyboard.press("Tab");
    await expect(copy).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#statusText")).toContainText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(LINE);
    await expect(errors.locator(".diag-report")).toHaveAttribute(
      "href",
      "https://github.com/ChanMeng666/archlang/issues/new/choose",
    );

    // The list drawn again under the keyboard (another lint profile) leaves it on the same control.
    for (const [control, profile] of [
      [copy, "accessibility-advisory"],
      [errors.locator(".diag-report"), "residential-basic"],
    ] as const) {
      await control.focus();
      await control.evaluate((el) => el.setAttribute("data-old", ""));
      await page.locator("#lintProfile").evaluate((el, value) => {
        (el as HTMLSelectElement).value = value;
        el.dispatchEvent(new Event("change"));
      }, profile);
      await expect(errors.locator("[data-old]")).toHaveCount(0);
      await expect(control).toBeFocused();
    }

    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new DOMException("refused", "NotAllowedError"));
    });
    await copy.press("Enter");
    await expect(page.locator("#statusText")).toContainText("Couldn't copy");
    expect(await page.evaluate(() => String(getSelection()))).toMatch(LINE);
  });

  test("the Checks tab's Lint section reports soundness separately from compile errors", async ({ page }) => {
    await gotoEdit(page);
    // A room with no door: reachable-room lint fires, but the plan still COMPILES.
    await setEditorSource(
      page,
      `plan "E2E" {\n  units mm\n  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=a at (0,0) size 6000x4000 label "Bedroom"\n}`,
    );
    await page.locator("#tab-checks").click();
    await expect(page.locator("#checksView")).toHaveClass(/active/);
    await expect(page.locator("#lint")).toBeVisible();
    await expect(page.locator("#lintOutput .lintrow, #lintOutput .ok")).not.toHaveCount(0);
    // Compiling cleanly and being architecturally sound are different questions.
    await expect(page.locator("#status")).not.toHaveClass(/err/);
  });
});

/**
 * Card MP6 (ruling MP-D6): the render's compile, describe and lint run in a Web Worker
 * (compile-worker.ts), so typing never freezes the page; the newest edit's drawing always wins; the
 * worker draws what the page drew, byte for byte; and a browser where the worker cannot run
 * compiles on the page, as before. `html[data-compiler]` says where the last render compiled.
 */
test.describe("compiling in a worker", () => {
  /** The start offset of the drawing's first annotated element (`data-span="start:end"`). */
  const firstSpan = async (page: Page) =>
    Number(((await page.locator(".pz-stage svg [data-span]").first().getAttribute("data-span")) ?? "").split(":")[0]);

  test("typing 20 characters into Hillside Villa holds the page for no task over 100 ms, and the last edit's drawing wins", {
    tag: "@alone",
  }, async ({ page }) => {
    test.setTimeout(120_000);
    const villa = example("hillside-villa");
    await gotoEdit(page);
    // A comment line first: every character typed into it moves every span after it by one.
    await setEditorSource(page, `#\n${villa}`);
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    const before = await firstSpan(page);
    expect(before).toBeGreaterThan(1);
    await page.evaluate(() => {
      const w = window as unknown as { __longTasks: number[]; __drawn: number[] };
      w.__longTasks = [];
      w.__drawn = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__longTasks.push(e.duration);
      }).observe({ type: "longtask" });
      // Every drawing put on the stage, by its first span: an older result never lands after a newer one.
      const stage = document.querySelector(".pz-stage")!;
      new MutationObserver(() => {
        const span = stage.querySelector("svg [data-span]")?.getAttribute("data-span");
        if (span) w.__drawn.push(Number(span.split(":")[0]));
      }).observe(stage, { childList: true });
    });
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("End");
    const typed = "abcdefghijklmnopqrst";
    // Slower than the 250 ms debounce, so every character asks for a compile of its own.
    await page.keyboard.type(typed, { delay: 300 });
    const final = `#${typed}\n${villa}`;
    await expect
      .poll(() => page.evaluate((k) => localStorage.getItem(k), AUTOSAVE_KEY), { timeout: 60_000 })
      .toBe(final);
    // The drawing on screen is the final source's.
    expect(await firstSpan(page)).toBe(before + typed.length);
    const { longTasks, drawn } = await page.evaluate(() => {
      const w = window as unknown as { __longTasks: number[]; __drawn: number[] };
      return { longTasks: w.__longTasks, drawn: w.__drawn };
    });
    expect(drawn.length, "the drawing followed the typing").toBeGreaterThan(0);
    expect(drawn.at(-1)).toBe(before + typed.length);
    for (let i = 1; i < drawn.length; i++)
      expect(drawn[i]!, `drawing ${i} is no older than the one before it: ${drawn.join(", ")}`).toBeGreaterThanOrEqual(
        drawn[i - 1]!,
      );
    expect(
      Math.max(0, ...longTasks),
      `main-thread long tasks while typing: ${longTasks.map(Math.round).join(", ")} ms`,
    ).toBeLessThanOrEqual(100);
  });

  test("a first use in view mode fetches no lint; entering edit mode does, and the worker lints", {
    tag: "@engines",
  }, async ({ page }) => {
    // Card 3.19b: `lint` is the `lint` chunk, which edit mode imports and the worker imports by its
    // URL for the editor's first request (lint-core.ts); the startup-chunks gate in
    // preview3d.spec.ts reads the build, and this reads the network and the page. `@engines`: a
    // module worker's import of a URL is what Firefox and WebKit may differ on.
    const LINT_CHUNK = /\/assets\/lint-[\w-]{8}\.js$/;
    const fetched: string[] = [];
    page.on("request", (r) => {
      if (LINT_CHUNK.test(new URL(r.url()).pathname)) fetched.push(r.url());
    });
    // A first use: a shared plan, which the view opens and compiles in the worker, with no lint. A
    // doorless, windowless bedroom, so its lint rows below are lint's own, never an empty verdict.
    // (Not a gallery pick: WebKit's run never saw the gallery card as stable enough to click.)
    const BEDROOM = `plan "E2E" {\n  units mm\n  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=a at (0,0) size 6000x4000 label "Bedroom"\n}`;
    await page.goto(`/${await shareHash(BEDROOM)}`);
    await waitForPlan(page);
    await expect(page.locator("html")).toHaveAttribute("data-mode", "view");
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    expect(fetched, "a view-mode first use fetches no lint chunk").toEqual([]);
    await enterEdit(page);
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lint")).toBeVisible();
    await expect(page.locator("#lintOutput .lintrow")).not.toHaveCount(0);
    await expect(page.locator("#lintOutput")).toContainText("W_BEDROOM_NO_WINDOW");
    await expect(page.locator("html[data-rendering]")).toHaveCount(0, { timeout: 30_000 });
    // The editor's render was answered by the worker (a worker that could not load lint would have
    // handed it to the page, and `data-compiler` would say so).
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    expect(fetched.length, "entering edit mode fetched the lint chunk").toBeGreaterThan(0);
  });

  test("the worker draws what the page draws, byte for byte", async ({ browser }) => {
    test.setTimeout(120_000);
    const capture = async (page: Page, source: string) => {
      await setEditorSource(page, source);
      // Another plan fades in (`pg-fade-in`, playground/src/preview.ts), and the class stays on the
      // drawing until the animation ends: read the drawing only after it has, or one page is caught
      // mid-fade and the two differ by that class alone (card RM9.249).
      await expect(page.locator(".pz-stage svg.pg-fade-in")).toHaveCount(0, { timeout: 15_000 });
      return page.evaluate(() => ({
        svg: document.querySelector(".pz-stage svg")?.outerHTML,
        facts: document.getElementById("facts")?.innerHTML,
        describe: document.getElementById("describe")?.innerHTML,
        lint: document.getElementById("lintOutput")?.innerHTML,
        errors: document.getElementById("errors")?.innerHTML,
        status: document.getElementById("statusText")?.textContent,
      }));
    };
    const inWorker = await browser.newPage();
    const onPage = await browser.newPage();
    // No Worker in this page: every render compiles on the page, as before card MP6.
    await onPage.addInitScript(() => {
      Object.defineProperty(window, "Worker", { value: undefined });
    });
    await gotoEdit(inWorker);
    await gotoEdit(onPage);
    // Never the boot plan (`DEFAULT_PLAN`) first: typing a document over itself is no edit, so no
    // draft is saved and `setEditorSource` waits for ever (issue #570). Each plan differs from the last.
    for (const name of ["townhouse", "hillside-villa", "laneway-house"]) {
      const source = example(name);
      const a = await capture(inWorker, source);
      const b = await capture(onPage, source);
      expect(a.svg, `${name} is drawn`).toContain("<svg");
      expect(a, `${name}: the worker's render is the page's`).toEqual(b);
    }
    // A plan that does not compile reports the same errors either way.
    expect(await capture(inWorker, BROKEN_PLAN)).toEqual(await capture(onPage, BROKEN_PLAN));
    await expect(inWorker.locator("html")).toHaveAttribute("data-compiler", "worker");
    await expect(onPage.locator("html")).toHaveAttribute("data-compiler", "page");
    await inWorker.close();
    await onPage.close();
  });

  const failures: [string, () => void][] = [
    [
      "cannot be made",
      () => {
        (window as unknown as { Worker: unknown }).Worker = class {
          constructor() {
            throw new Error("Workers are blocked here");
          }
        };
      },
    ],
    [
      "fails to load",
      () => {
        (window as unknown as { Worker: unknown }).Worker = class extends EventTarget {
          constructor() {
            super();
            setTimeout(() => this.dispatchEvent(new Event("error")), 0);
          }
          postMessage() {}
          terminate() {}
        };
      },
    ],
    [
      // Stuck: loads, takes every request, answers none. The watchdog (WORKER_TIMEOUT_MS) stops it.
      "never answers",
      () => {
        (window as unknown as { Worker: unknown }).Worker = class extends EventTarget {
          postMessage() {}
          terminate() {}
        };
      },
    ],
  ];
  for (const [what, stub] of failures) {
    test(`a worker that ${what} falls back to compiling on the page, and editing still works`, async ({ page }) => {
      if (what === "never answers") test.slow(); // the first render waits out the watchdog
      await page.addInitScript(stub);
      await gotoEdit(page);
      await setEditorSource(page, SIMPLE_PLAN);
      await expect(page.locator("html")).toHaveAttribute("data-compiler", "page");
      const first = await page.locator(".pz-stage svg").getAttribute("viewBox");
      await setEditorSource(page, RESIZED_PLAN);
      await expect.poll(() => page.locator(".pz-stage svg").getAttribute("viewBox")).not.toBe(first);
      await expect(page.locator("#status")).not.toHaveClass(/err/);
      await setEditorSource(page, BROKEN_PLAN);
      await expect(page.locator("#status")).toHaveClass(/err/);
      await expect(page.locator("#errors .diagrow")).not.toHaveCount(0);
    });
  }
});
