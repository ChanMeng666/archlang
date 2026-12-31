import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { impact } from "../../src/index.js";
import { EDIT_ONE_ROOM_SAMPLE, sampleSource } from "../src/samples.js";
import { srcFromHash } from "../src/share.js";
import {
  AUTOSAVE_KEY,
  countCompiles,
  emulateConnection,
  expectPlanNamed,
  gotoEdit,
  pickPlan,
  SAVE_DATA,
  setEditorSource,
  shareHash,
  waitForPlan,
} from "./fixtures.js";

/**
 * Knobs (card P4): a slider per top-level numeric `let` of the plan on screen, in the drawing's
 * lower-left corner. Moving one rewrites that one literal, recompiles, and keeps the result like an
 * edit (the drawing, the facts line, the `#z=` hash); a value that does not compile snaps back and
 * leaves the last good drawing. Not `@prod`: a deploy lag on the live site is no bug. The case judged
 * by the clock is `@alone` (ci.yml runs those one at a time).
 */

const example = (name: string) =>
  readFileSync(new URL(`../../examples/${name}.arch`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");
const panel = (page: Page) => page.locator("details.knobs");
const knob = (page: Page, name: string) => page.locator(`details.knobs input[type="range"][data-knob="${name}"]`);
const viewBoxWidth = (page: Page) =>
  page.locator(".pz-stage svg").evaluate((svg) => Number(svg.getAttribute("viewBox")?.split(/\s+/)[2]));
/** The page's `#z=` hash, decoded by the playground's own codec. */
const hashSource = async (page: Page) => srcFromHash(await page.evaluate(() => location.hash));

async function tabThroughTools(page: Page) {
  const tools = page.locator(".pz-toolbar button:visible");
  await expect(tools).toHaveCount(6);
  await page.locator("#knobsTipDismiss").focus();
  for (const button of await tools.all()) {
    await page.keyboard.press("Tab");
    const [state] = await Promise.all([
      button.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const t = document.getElementById("knobsTip")!.getBoundingClientRect();
        const style = getComputedStyle(el);
        const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
        return {
          title: el.getAttribute("title"),
          focused: document.activeElement === el && el.matches(":focus-visible"),
          clear: t.right <= b.left - ring || t.bottom <= b.top - ring,
          onTop: el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)),
        };
      }),
      expect(button).toBeInViewport({ ratio: 1 }),
    ]);
    expect(state, state.title ?? "toolbar button").toMatchObject({ focused: true, clear: true, onTop: true });
  }
}

/** Empty when the tip is hidden or shares no pixel with the switch, the toolbar or Walk. */
async function tipHits(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const tip = document.getElementById("knobsTip")!;
    const style = getComputedStyle(tip);
    if (tip.hidden || style.display === "none" || style.visibility === "hidden") return [];
    const t = tip.getBoundingClientRect();
    if (t.width === 0 || t.height === 0) return [];
    const hits: string[] = [];
    for (const sel of [".stage-switch", ".pz-toolbar", "#walkFromPlan"]) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden") continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (!(t.right <= b.left || t.left >= b.right || t.bottom <= b.top || t.top >= b.bottom)) hits.push(sel);
    }
    return hits;
  });
}

async function setKnobsOpen(page: Page, open: boolean) {
  const panelEl = panel(page);
  const isOpen = await panelEl.evaluate((el) => (el as HTMLDetailsElement).open);
  if (isOpen !== open) await panelEl.locator("summary").click();
  if (open) await expect(panelEl).toHaveAttribute("open", "");
  else await expect(panelEl).not.toHaveAttribute("open", "");
}

test.describe("knobs", () => {
  test("absent for a plan without top-level number lets (Laneway House)", async ({ page }) => {
    await page.goto(`/${await shareHash(example("laneway-house"))}`);
    await waitForPlan(page);
    await expect(panel(page)).toBeHidden();
  });

  // RM9.875: a first visit opens on the knobs example; the tip names one action on a control on screen.
  test("first visit opens the knobs plan; the tip names one action, and dragging a knob changes the drawing without Source", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForPlan(page);
    await expectPlanNamed(page, "Resizable Flat (adjustable)");
    await expect(panel(page)).toBeVisible();
    await expect(knob(page, "LIVING")).toBeVisible();
    const tip = page.locator("#knobsTip");
    await expect(tip).toBeVisible();
    await expect(tip.locator(".knobs-tip-drag")).toBeVisible();
    const firstLabel = await panel(page).locator(".knob-text").first().innerText();
    await expect(tip.locator(".knobs-tip-drag")).toHaveText(`Drag “${firstLabel}” to change this plan.`);
    await expect(tip.locator(".knobs-tip-open")).toBeHidden();
    await expect(tip.getByRole("button", { name: "Try Resizable Flat" })).toHaveCount(0);
    await expect(page.locator("#sourceToggle")).toHaveAttribute("aria-pressed", "false");
    const width = await viewBoxWidth(page);
    await knob(page, "LIVING").fill("6000");
    await expect.poll(() => viewBoxWidth(page)).toBeGreaterThan(width);
    await expect(page.locator("#sourceToggle")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => tip.isHidden()).toBe(true);
    await page.reload();
    await waitForPlan(page);
    await expect(page.locator("#knobsTip")).toBeHidden();
  });

  test("on a phone the first tip names the panel, the control on screen, and opening it shows the slider", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForPlan(page);
    const tip = page.locator("#knobsTip");
    await expect(tip).toBeVisible();
    await expect(tip.locator(".knobs-tip-open")).toBeVisible();
    await expect(tip.locator(".knobs-tip-open")).toHaveText("Open “Change a number” to change this plan.");
    await expect(tip.locator(".knobs-tip-drag")).toBeHidden();
    await expect(panel(page)).not.toHaveAttribute("open", "");
    await panel(page).locator("summary").click();
    await expect(knob(page, "LIVING")).toBeVisible();
    await expect(tip.locator(".knobs-tip-drag")).toBeVisible();
    await expect(tip.locator(".knobs-tip-open")).toBeHidden();
  });

  test("the first-visit tip leaves each focused drawing tool in view at 200% zoom", async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 400 }); // 1280 × 800 at 200%
    await page.goto("/");
    await waitForPlan(page);
    await page.evaluate(() => document.fonts.ready);
    const tip = page.locator("#knobsTip");
    const toolbar = page.locator(".pz-toolbar");
    const buttons = toolbar.locator("button:visible");
    await expect(tip).toBeInViewport({ ratio: 1 });
    const clear = await toolbar.evaluate((bar) => {
      const t = document.getElementById("knobsTip")!.getBoundingClientRect();
      const b = bar.getBoundingClientRect();
      return t.right <= b.left || t.bottom <= b.top || t.left >= b.right || t.top >= b.bottom;
    });
    expect(clear, "the tip does not cover the toolbar at 200% zoom").toBe(true);

    await tabThroughTools(page);
    await expect(tip).toBeVisible();

    // A short landscape stage cannot hold the tip between the switch and the toolbar: it stays hidden.
    await page.setViewportSize({ width: 568, height: 320 });
    await expect(tip).toBeHidden();
    // Tall enough for that row: the tip sits below the switch and above the toolbar.
    await page.setViewportSize({ width: 512, height: 360 });
    await expect(tip).toBeVisible();
    const box = (await tip.boundingBox())!;
    const view = (await page.locator(".stage-switch").boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(view.y + view.height);
    expect(box.y + box.height).toBeLessThanOrEqual((await toolbar.boundingBox())!.y);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#knobsTipDismiss").press("Tab");
    await expect(buttons.first()).toBeFocused();
    const phone = (await tip.boundingBox())!;
    expect(phone.y + phone.height).toBeLessThan((await toolbar.boundingBox())!.y);
  });

  test("the raised tip stays under the pointer through mouse release", async ({ page }) => {
    await page.setViewportSize({ width: 512, height: 360 });
    await page.goto("/");
    await waitForPlan(page);
    const dismiss = page.locator("#knobsTipDismiss");
    await dismiss.press("Tab");
    await expect(page.getByRole("button", { name: "Zoom out" })).toBeFocused();
    const box = (await dismiss.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator("#knobsTip")).toBeHidden();
  });

  test("the tip clears Walk and focused tools on a short screen", async ({ page }) => {
    await page.setViewportSize({ width: 512, height: 360 });
    await page.goto("/");
    await waitForPlan(page);
    const tip = page.locator("#knobsTip");
    const dismiss = page.locator("#knobsTipDismiss");
    const dismissOnTop = () =>
      dismiss.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === el;
      });
    await expect(tip).toBeInViewport({ ratio: 1 });
    expect(await dismissOnTop()).toBe(true);
    await tabThroughTools(page);
    await expect(tip).toBeInViewport({ ratio: 1 });
    expect(await dismissOnTop()).toBe(true);
    await dismiss.click();
    await expect(tip).toBeHidden();
  });

  // RM9.847: a screen too small for the tip does not show a clipped chip.
  for (const [width, height] of [
    [390, 260],
    [427, 217],
  ] as const) {
    test(`a ${width}×${height} screen does not show the first-visit tip`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await waitForPlan(page);
      await expect(page.locator("#knobsTip")).toBeHidden();
    });
  }

  // Dropping the phone placement (`right: 336px` from 600 to 900, or the row above the
  // toolbar under 600) lets the tip cover Zoom out, and this case fails.
  for (const [width, height] of [
    [640, 400],
    [390, 844],
  ] as const) {
    test(`focus already on the toolbar before the tip loads stays there at ${width}×${height}, and the tip does not cover it`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      let release = () => {};
      const held = new Promise<void>((r) => {
        release = r;
      });
      await page.route("**/knobs-tip-*.js", async (route) => {
        await held;
        await route.continue();
      });
      const asked = page.waitForRequest(/knobs-tip-/);
      await page.goto("/");
      await expect(page.locator(".pz-stage svg")).toBeVisible();
      const zoomOut = page.getByRole("button", { name: "Zoom out" });
      await zoomOut.focus();
      await expect(zoomOut).toBeFocused();
      release();
      await asked;
      await expect(page.locator("#knobsTip")).toBeVisible();
      await expect(zoomOut).toBeFocused();
      const covered = await zoomOut.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) !== el;
      });
      expect(covered, "the tip does not cover the focused toolbar button").toBe(false);
      expect(await tipHits(page), "the tip clears the switch, the toolbar and Walk").toEqual([]);
    });
  }

  // RM9.847: folded and open panels each have their own stage-height floor.
  for (const [width, height] of [
    [427, 300],
    [568, 320],
    [640, 400],
    [390, 844],
  ] as const) {
    for (const open of [false, true]) {
      test(`at ${width}×${height} with the Knobs panel ${open ? "open" : "folded"}, the first tip is hidden or clears the switch, toolbar and Walk`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await page.goto("/");
        await waitForPlan(page);
        await page.evaluate(() => document.fonts.ready);
        await setKnobsOpen(page, open);
        expect(await tipHits(page)).toEqual([]);
      });
    }
  }

  // A stage from 170 to 240 px tall: room for the folded panel's tip, none above an open panel.
  test("at 700×330 the first tip shows beside the folded Knobs panel and goes when it opens", async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 330 });
    await page.goto("/");
    await waitForPlan(page);
    const stage = (await page.locator(".pz-viewport").boundingBox())!;
    expect(stage.height).toBeGreaterThanOrEqual(170);
    expect(stage.height).toBeLessThan(240);
    await setKnobsOpen(page, false);
    await expect(page.locator("#knobsTip")).toBeVisible();
    expect(await tipHits(page)).toEqual([]);
    await setKnobsOpen(page, true);
    await expect(page.locator("#knobsTip")).toBeHidden();
  });

  test("under Save-Data the first knob drag loads the compiler and changes the drawing", async ({ page }) => {
    await emulateConnection(page, SAVE_DATA);
    await page.goto("/");
    await expect(page.locator("#viewPlan")).toBeVisible();
    await expect(page.locator("html[data-booting]")).toHaveCount(1);
    const slider = knob(page, "LIVING");
    await expect(slider).toBeVisible();
    const width = await viewBoxWidth(page);
    await slider.fill("6000");
    await expect.poll(() => viewBoxWidth(page)).toBeGreaterThan(width);
    await expect(page.locator("html[data-booting]")).toHaveCount(0);
    await expect(page.locator("#sourceToggle")).toHaveAttribute("aria-pressed", "false");
  });

  test("parametric gets a slider per plain-number let, each with its label", async ({ page }) => {
    await page.goto(`/${await shareHash(example("parametric"))}`);
    await waitForPlan(page);
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator("summary")).toHaveText("Change a number (6)");
    // A native range input, named by its label (the `let`'s trailing comment).
    await expect(page.getByRole("slider", { name: /unit width/ })).toHaveAttribute("data-knob", "W");
    await expect(knob(page, "COUNT")).toHaveAttribute("step", "1");
    // `aream2(w, h)` and `names = [...]` are no knobs.
    await expect(panel(page).locator('input[type="range"]')).toHaveCount(6);
  });

  test("the knobs example: moving a knob changes the drawing, the facts line and the hash", async ({ page }) => {
    const src = example("knob-flat");
    await page.goto(`/${await shareHash(src)}`);
    await waitForPlan(page);
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator("summary")).toHaveText("Change a number (3)");
    const width = await viewBoxWidth(page);
    const facts = await page.locator("#facts").innerText();

    await knob(page, "LIVING").fill("6000");
    await expect(panel(page).locator("output").first()).toHaveText("6000 mm");
    // A wider living room: a wider drawing and a bigger plan.
    await expect.poll(() => viewBoxWidth(page)).toBeGreaterThan(width);
    await expect(page.locator("#facts")).not.toHaveText(facts);
    // Only the literal moved, and the hash carries the new source, as an edit does.
    const want = src.replace("let LIVING = 4500", "let LIVING = 6000");
    await expect.poll(() => hashSource(page)).toBe(want);
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), AUTOSAVE_KEY)).toBe(want);
  });

  test("the edit-one-room sample opens from the gallery clean, with the split knob", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await pickPlan(page, EDIT_ONE_ROOM_SAMPLE);
    await expectPlanNamed(page, EDIT_ONE_ROOM_SAMPLE);
    // No diagnostics: the status chip is neither an error nor a warning count.
    await expect(page.locator("#status")).not.toHaveClass(/err/);
    await expect(page.locator("#statusText")).toHaveText("ready");
    const src = sampleSource(EDIT_ONE_ROOM_SAMPLE)!;
    await expect(knob(page, "split")).toHaveValue("3000");
    await knob(page, "split").fill("3200");
    const moved = src.replace("let split = 3000", "let split = 3200");
    await expect.poll(() => hashSource(page)).toBe(moved);
    // Wait past the 250 ms debounce a plan pick schedules (`onDocChanged`): it is the window the bug
    // lived in (that stale render of the sample reset the knob and the hash), not a flake retry.
    await page.waitForTimeout(400);
    await expect.poll(() => hashSource(page)).toBe(moved);
    await expect(knob(page, "split")).toHaveValue("3200");
  });

  test("a moved knob makes the plan an edited one in the gallery, and a reload agrees", async ({ page }) => {
    const src = example("knob-flat");
    await page.goto(`/${await shareHash(src)}`);
    await waitForPlan(page);
    // Opened word for word, it is the example.
    await expectPlanNamed(page, "Resizable Flat (adjustable)");
    await expect(page.locator("#planName")).toHaveText("Resizable Flat");
    await knob(page, "DEPTH").fill("6000");
    await expectPlanNamed(page, { neutral: "Edited plan" });
    // The hash holds the moved plan: a reload opens it as a shared plan, still no example.
    await expect.poll(() => hashSource(page)).toBe(src.replace("let DEPTH = 5400", "let DEPTH = 6000"));
    await page.reload();
    await waitForPlan(page);
    await expectPlanNamed(page, { neutral: "Shared plan" });
    await expect(knob(page, "DEPTH")).toHaveValue("6000");
  });

  for (const mode of ["view", "edit"] as const) {
    test(`a reload before a knob is let go, just after a plan was picked, opens that plan (${mode} mode, card RM2.1b)`, async ({
      page,
    }) => {
      // The window: the picked plan's save waits 250 ms (main.ts `onDocChanged`), and a knob moved
      // before then cancels it. The page's 250 ms timers are held, so the save cannot fire by itself
      // and the knob always moves inside the window, however slow the machine is.
      await page.addInitScript(() => {
        const set = window.setTimeout.bind(window);
        window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) =>
          set(fn, ms === 250 ? 600_000 : ms, ...args)) as typeof window.setTimeout;
      });
      const draft = () => page.evaluate((k) => localStorage.getItem(k), AUTOSAVE_KEY);
      const src = example("knob-flat");
      if (mode === "edit") await gotoEdit(page);
      else {
        await page.goto("/");
        await waitForPlan(page);
      }
      // A first visit already opens on knob-flat (RM9.875): pick another plan first so this pick is a change.
      await pickPlan(page, "Laneway House");
      await waitForPlan(page);
      await pickPlan(page, "Resizable Flat (adjustable)");
      expect(await draft(), "the picked plan is not saved yet").not.toBe(src);
      // Press the slider's right end and hold: the plan is drawn at that value, the knob not let go.
      const width = await viewBoxWidth(page);
      const slider = (await knob(page, "LIVING").boundingBox())!;
      await page.mouse.move(slider.x + slider.width - 2, slider.y + slider.height / 2);
      await page.mouse.down();
      await expect.poll(() => viewBoxWidth(page)).toBeGreaterThan(width);
      await expect.poll(draft).toBe(src);
      await expect.poll(() => hashSource(page)).toBe(src);
      await page.reload();
      await waitForPlan(page);
      await expect(knob(page, "LIVING")).toHaveValue("4500");
    });
  }

  test("the keyboard steps a knob by one grid step", async ({ page }) => {
    const src = example("knob-flat");
    await page.goto(`/${await shareHash(src)}`);
    await waitForPlan(page);
    await knob(page, "DEPTH").focus();
    await page.keyboard.press("ArrowRight");
    await expect(knob(page, "DEPTH")).toHaveValue("5450");
    await expect.poll(() => hashSource(page)).toBe(src.replace("let DEPTH = 5400", "let DEPTH = 5450"));
  });

  test("Reset puts every knob back to the value the plan arrived with, in one compile (audit U23)", async ({
    page,
  }) => {
    const src = example("knob-flat");
    await page.goto(`/${await shareHash(src)}`);
    await waitForPlan(page);
    const reset = panel(page).locator(".knobs-reset");
    // Nothing to put back on arrival.
    await expect(reset).toBeHidden();
    await knob(page, "DEPTH").focus();
    await page.keyboard.press("ArrowRight");
    await expect(knob(page, "DEPTH")).toHaveValue("5450");
    await expect(reset).toBeVisible();
    await reset.click();
    await expect(knob(page, "DEPTH")).toHaveValue("5400");
    await expect.poll(() => hashSource(page)).toBe(src);
    await expect(reset).toBeHidden();
  });

  test("a value that does not compile snaps back and keeps the last good drawing", async ({ page }) => {
    // parametric indexes `names[i]` for i < COUNT, and names has three entries: COUNT = 4 fails.
    const src = example("parametric");
    await page.goto(`/${await shareHash(src)}`);
    await waitForPlan(page);
    const drawing = await page.locator(".pz-stage svg").innerHTML();
    await knob(page, "COUNT").fill("4");
    await expect(knob(page, "COUNT")).toHaveValue("3");
    await expect(page.locator(".pz-stage svg")).toBeVisible();
    expect(await page.locator(".pz-stage svg").innerHTML()).toBe(drawing);
    await expect(page.locator("#status")).not.toHaveClass(/err/);
    // The source never took the bad value.
    expect(await hashSource(page)).not.toContain("let COUNT = 4");
  });

  test("in edit mode the editor takes the new number, as one undo step", async ({ page }) => {
    const src = example("knob-flat");
    await gotoEdit(page, await shareHash(src));
    await knob(page, "BEDROOM").fill("4000");
    await expect(page.locator(".cm-content")).toContainText("let BEDROOM = 4000");
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.locator(".cm-content")).toContainText("let BEDROOM = 3300");
  });

  test("while the editor's source does not compile the knobs are disabled, and come back when it does", async ({
    page,
  }) => {
    const src = example("knob-flat");
    await gotoEdit(page, await shareHash(src));
    await expect(knob(page, "LIVING")).toBeEnabled();
    await expect(panel(page).locator(".knobs-note")).toBeHidden();
    // An unfinished expression: the drawing stays, the knobs cannot write over the edit.
    const broken = src.replace("let LIVING = 4500", "let LIVING = 4500 +");
    await setEditorSource(page, broken);
    await expect(knob(page, "LIVING")).toBeDisabled();
    await expect(panel(page).locator(".knobs-note")).toHaveText("Fix the source to change these numbers");
    await expect(page.locator(".cm-content")).toContainText("let LIVING = 4500 +");
    await setEditorSource(page, src);
    await expect(knob(page, "LIVING")).toBeEnabled();
    await expect(panel(page).locator(".knobs-note")).toBeHidden();
    await knob(page, "LIVING").fill("5000");
    await expect(page.locator(".cm-content")).toContainText("let LIVING = 5000");
  });

  test("dragging a knob on Hillside Villa at 4× CPU holds the page for no task over 100 ms, and the last value's drawing wins", {
    tag: "@alone",
  }, async ({ page, browser }) => {
    // Card MP8: a moving knob's compile runs in the worker, as an edit's does (card MP6).
    test.setTimeout(180_000);
    // Hillside Villa names no number of its own: one `let` for its front door's width makes a knob
    // whose every move compiles the whole two-storey sheet.
    const villa = example("hillside-villa");
    const door = "door id=d_front         at (6000,0) width 1200";
    expect(villa).toContain(door);
    const src = villa
      .replace("  legend\n", "  legend\n  let FRONT = 1200 # front door width\n")
      .replace(door, door.replace("width 1200", "width FRONT"));
    const compiles = await countCompiles(page);
    await page.goto(`/${await shareHash(src)}`);
    await waitForPlan(page);
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    const slider = knob(page, "FRONT");
    await expect(slider).toBeVisible();
    const box = (await slider.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.evaluate(() => {
      const w = window as unknown as { __longTasks: number[] };
      w.__longTasks = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__longTasks.push(e.duration);
      }).observe({ type: "longtask" });
    });
    // Press at the middle and drag right in steps slower than the panel's 120 ms debounce, so the
    // moving slider asks for a compile at most of its steps, then let go.
    await compiles.reset();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(box.x + box.width / 2 + (i * box.width) / 20, y);
      await page.waitForTimeout(200);
    }
    // The moving slider's compiles are posted to the worker, not run on the page: one at a time,
    // the newest waiting move sent when the one in the worker answers, all before the release.
    await expect
      .poll(compiles, { message: "the drag compiled in the worker", timeout: 30_000 })
      .toBeGreaterThanOrEqual(2);
    await page.mouse.up();
    const last = Number(await slider.inputValue());
    expect(last, "the drag moved the knob").toBeGreaterThan(1200);
    const want = src.replace("let FRONT = 1200", `let FRONT = ${last}`);
    // Let go, the plan the knob left is kept: the hash holds the last value's source.
    await expect.poll(() => hashSource(page), { timeout: 60_000 }).toBe(want);
    await expect(page.locator("html[data-rendering]")).toHaveCount(0, { timeout: 30_000 });
    await expect(slider).toHaveValue(String(last));
    const longTasks = await page.evaluate(() => (window as unknown as { __longTasks: number[] }).__longTasks);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    // The drawing on screen is the one the last value's source makes, as a fresh visit draws it.
    const drawn = await page.locator(".pz-stage svg").innerHTML();
    const fresh = await browser.newPage();
    await fresh.goto(`/${await shareHash(want)}`);
    await waitForPlan(fresh);
    expect(drawn === (await fresh.locator(".pz-stage svg").innerHTML()), "the last value's drawing is on screen").toBe(
      true,
    );
    await fresh.close();
    expect(
      Math.max(0, ...longTasks),
      `main-thread long tasks while dragging: ${longTasks.map(Math.round).join(", ")} ms`,
    ).toBeLessThanOrEqual(100);
  });

  test("a phone gets the knobs as a sheet across the bottom of the drawing", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${await shareHash(example("knob-flat"))}`);
    await waitForPlan(page);
    const p = panel(page);
    await expect(p).toBeVisible();
    // Folded to its heading until opened.
    await expect(p).not.toHaveAttribute("open", "");
    await p.locator("summary").click();
    await expect(knob(page, "LIVING")).toBeVisible();
    const vp = (await page.locator(".pz-viewport").boundingBox())!;
    const sheet = (await p.boundingBox())!;
    expect(Math.round(sheet.width)).toBe(Math.round(vp.width));
    expect(Math.round(sheet.y + sheet.height)).toBe(Math.round(vp.y + vp.height));
  });
});

// Exact value and area readout (card RM9.49), in the sharded spec file so CI runs it.
const flat = example("knob-flat");
const range = knob;
const num = (page: Page, name: string) => page.locator(`details.knobs input[data-knob-num="${name}"]`);
const refusal = (page: Page, name: string) => page.locator(`details.knobs [data-knob-err="${name}"]`);
const readout = (page: Page) => page.locator("details.knobs .knobs-delta");
const planSvg = (page: Page) => page.locator(".pz-stage svg").evaluate((svg) => svg.outerHTML);

async function openFlat(page: Page) {
  await page.goto(`/${await shareHash(flat)}`);
  await waitForPlan(page);
  await expect(panel(page)).toBeVisible();
}
/** Type `text` in the number input and confirm it. */
async function typeValue(page: Page, name: string, text: string) {
  await num(page, name).fill(text);
  await num(page, name).press("Enter");
}

test.describe("knobs: exact value and area readout", () => {
  test("the number input carries the slider's min, max and step", async ({ page }) => {
    await openFlat(page);
    for (const attr of ["min", "max", "step"] as const)
      await expect(num(page, "LIVING")).toHaveAttribute(attr, (await range(page, "LIVING").getAttribute(attr))!);
    await expect(num(page, "LIVING")).toHaveValue("4500");
  });

  // RM9.884: the value is on screen once, in the box that changes it, on the slider's own line.
  for (const width of [1280, 390, 320]) {
    test(`one number beside each slider at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openFlat(page);
      if (width <= 900) await panel(page).locator("summary").click();
      for (const name of ["LIVING", "BEDROOM", "DEPTH"]) {
        await expect(num(page, name)).toBeVisible();
        const row = panel(page).locator(".knob", { has: range(page, name) });
        await expect(row.locator(".knob-value")).toBeHidden();
        const [slider, box] = [(await range(page, name).boundingBox())!, (await num(page, name).boundingBox())!];
        expect(slider.width, `${name} slider`).toBeGreaterThan(100);
        expect(box.x, `${name} box is right of the slider`).toBeGreaterThanOrEqual(slider.x + slider.width);
        expect(Math.abs(box.y + box.height / 2 - slider.y - slider.height / 2), name).toBeLessThan(6);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  // The box is the only place the number shows, so a cut digit would be a wrong number.
  test("a five-digit value shows whole in its box", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await openFlat(page);
    const widths = await num(page, "LIVING").evaluate((el: HTMLInputElement) => {
      const style = getComputedStyle(el);
      const pen = document.createElement("canvas").getContext("2d")!;
      pen.font = style.font;
      return {
        look: style.appearance,
        text: pen.measureText("12300").width,
        room: el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      };
    });
    expect(widths.look, "no spin buttons, which would take a digit's room").toBe("textfield");
    expect(widths.room).toBeGreaterThanOrEqual(widths.text);
  });

  test("typing 5000 gives the plan bytes dragging to 5000 gives", async ({ page, browser }) => {
    await openFlat(page);
    await range(page, "LIVING").fill("5000");
    await expect(range(page, "LIVING")).toHaveValue("5000");
    await expect(readout(page)).toBeVisible();
    await waitForPlan(page);
    const dragged = { svg: await planSvg(page), src: await hashSource(page) };

    const other = await (await browser.newContext()).newPage();
    await openFlat(other);
    await typeValue(other, "LIVING", "5000");
    await expect(range(other, "LIVING")).toHaveValue("5000");
    await expect(readout(other)).toBeVisible();
    await waitForPlan(other);
    expect(await hashSource(other)).toBe(dragged.src);
    expect(dragged.src).toBe(flat.replace("let LIVING = 4500", "let LIVING = 5000"));
    expect(await planSvg(other)).toBe(dragged.svg);
    await other.context().close();
  });

  test("a value outside the range or between steps is refused with its bounds, never clamped", async ({ page }) => {
    await openFlat(page);
    const before = await planSvg(page);
    await typeValue(page, "LIVING", "9000");
    await expect(refusal(page, "LIVING")).toBeVisible();
    await expect(refusal(page, "LIVING")).toContainText("2700–6300 mm");
    await expect(num(page, "LIVING")).toHaveValue("9000"); // what was typed stays, not a clamped 6300
    await expect(range(page, "LIVING")).toHaveValue("4500");
    await typeValue(page, "LIVING", "4525");
    await expect(refusal(page, "LIVING")).toContainText("between steps");
    await expect(range(page, "LIVING")).toHaveValue("4500");
    await waitForPlan(page);
    expect(await planSvg(page)).toBe(before);
    expect(await hashSource(page)).not.toBe(flat.replace("let LIVING = 4500", "let LIVING = 6300"));
    await expect(readout(page)).toBeHidden();
    // A good value clears the refusal.
    await typeValue(page, "LIVING", "4550");
    await expect(refusal(page, "LIVING")).toBeHidden();
    await expect(range(page, "LIVING")).toHaveValue("4550");
  });

  test("the readout agrees with `impact --set` (LIVING 4500 -> 5000), and names its convention", async ({ page }) => {
    await openFlat(page);
    await typeValue(page, "LIVING", "5000");
    await expect(readout(page)).toBeVisible();
    const r = impact(flat, flat.replace("let LIVING = 4500", "let LIVING = 5000"));
    const text = await readout(page).innerText();
    const sign = (n: number) => (n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));
    for (const c of r.changed.filter((x) => x.area_m2 && x.area_m2.delta !== 0)) {
      const a = c.area_m2!;
      expect(text).toContain(`axis ${sign(a.delta)} m² (${a.before!.toFixed(2)} → ${a.after!.toFixed(2)})`);
      const n = c.net_area_m2!;
      expect(text).toContain(`net ${sign(n.delta)} m² (${n.before!.toFixed(2)} → ${n.after!.toFixed(2)})`);
    }
    const t = r.totals!;
    expect(text).toContain(`axis ${sign(t.area_m2.delta)} m² (58.50 → 62.25)`);
    expect(text).toContain(`net ${sign(t.net_area_m2!.delta)} m² (54.00 → 57.60)`);
    expect(text).toContain("+2.70");
    expect(text).toContain("+1.05");
    expect(text).toContain("Unchanged (axis m²): Bedroom 17.82, Bath 6.93.");
    expect(text).toMatch(/axis area/i);
  });

  test("a new gesture clears the old readout, and switching plans leaves none", async ({ page }) => {
    await openFlat(page);
    await typeValue(page, "LIVING", "5000");
    await expect(readout(page)).toBeVisible();
    // The next gesture is measured from the version this one ended on.
    await typeValue(page, "LIVING", "5500");
    await expect(readout(page)).toContainText("(27.00 → 29.70)");
    await expect(readout(page)).not.toContainText("(24.30 → 27.00)");
    // Back to the start: from 5500 to 4500, not from the first arrival.
    await typeValue(page, "LIVING", "4500");
    await expect(readout(page)).toContainText("(29.70 → 24.30)");
    await pickPlan(page, EDIT_ONE_ROOM_SAMPLE);
    await expectPlanNamed(page, EDIT_ONE_ROOM_SAMPLE);
    await waitForPlan(page);
    await expect(readout(page)).toBeHidden();
    // One exact input per knob after the switch, and back (the rows were rebuilt twice).
    await expect(page.locator('details.knobs input[type="number"]')).toHaveCount(
      await page.locator('details.knobs input[type="range"]').count(),
    );
    await expect(page.locator("details.knobs [id^='knob-num-']")).toHaveCount(
      await page.locator('details.knobs input[type="range"]').count(),
    );
  });

  test("a value that does not compile leaves no readout, and the old figures are not kept", async ({ page }) => {
    // parametric indexes `names[i]` for i < COUNT, and names has three entries: COUNT = 4 fails.
    await page.goto(`/${await shareHash(example("parametric"))}`);
    await waitForPlan(page);
    await typeValue(page, "COUNT", "2");
    await expect(range(page, "COUNT")).toHaveValue("2");
    await expect(readout(page)).toBeVisible();
    await typeValue(page, "COUNT", "4");
    await expect(range(page, "COUNT")).toHaveValue("2"); // snapped back: it did not compile
    await expect(readout(page)).toBeHidden();
    expect(await hashSource(page)).not.toContain("let COUNT = 4");
  });

  test("a refusal waits for the value to be confirmed, never while it is typed", async ({ page }) => {
    await openFlat(page);
    await num(page, "LIVING").pressSequentially("9000");
    await expect(refusal(page, "LIVING")).toBeHidden();
    await num(page, "LIVING").press("Enter");
    await expect(refusal(page, "LIVING")).toBeVisible();
    await num(page, "LIVING").fill("4500.00004");
    await num(page, "LIVING").press("Enter");
    await expect(refusal(page, "LIVING")).toContainText("between steps");
  });

  test("the keyboard reaches the input, and a phone sheet shows input and readout inside the screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openFlat(page);
    await panel(page).locator("summary").click();
    await num(page, "LIVING").focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("5000");
    await page.keyboard.press("Enter");
    await expect(readout(page)).toBeVisible();
    for (const loc of [num(page, "LIVING"), readout(page)]) {
      const box = (await loc.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390 + 1);
    }
  });

  test("a phone's open knobs panel: text at least 12px, the number field at least 16px (no iOS zoom)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openFlat(page);
    // Folded on a phone: open it, so the computed styles are those of what is on screen.
    await panel(page).locator("summary").click();
    await num(page, "LIVING").focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("5000");
    await page.keyboard.press("Enter");
    await expect(readout(page)).toBeVisible();
    const px = (loc: ReturnType<typeof panel>) =>
      loc.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(await px(num(page, "LIVING"))).toBeGreaterThanOrEqual(16);
    // `.knob-name` is 10.5px on a desktop and reaches 12px only through the phone rules.
    for (const sel of [".knob-text", ".knob-name", ".knob-unit", ".knobs-delta-head", ".knobs-delta li"]) {
      const all = panel(page).locator(sel);
      expect(await all.count(), sel).toBeGreaterThan(0);
      for (let i = 0; i < (await all.count()); i++) {
        // Measured only where it is on screen: visible, with a box.
        await expect(all.nth(i), `${sel} #${i}`).toBeVisible();
        const box = (await all.nth(i).boundingBox())!;
        expect(box.width * box.height, `${sel} #${i} box`).toBeGreaterThan(0);
        expect(await px(all.nth(i)), `${sel} #${i}`).toBeGreaterThanOrEqual(12);
      }
    }
  });

  // RM9.227: at 320 px the changed size must be page text (RM9.49 readout), keyboard-reachable.
  test("320 px: after a width change the new size is page text at body size", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openFlat(page);
    await panel(page).locator("summary").click();
    await num(page, "LIVING").focus();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("5000");
    await page.keyboard.press("Enter");
    await expect(readout(page)).toBeVisible();
    await expect(readout(page)).toContainText("62.25");
    const box = (await readout(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320 + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(568 + 1);
    const px = await readout(page).evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(px).toBeGreaterThanOrEqual(14);
    expect(
      await num(page, "LIVING").evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize)),
    ).toBeGreaterThanOrEqual(16);
  });

  test("release to a readable result: timed and reported (no bound asserted)", async ({ page }) => {
    await openFlat(page);
    const t0 = Date.now();
    await typeValue(page, "LIVING", "5000");
    await expect(readout(page)).toContainText("62.25");
    test.info().annotations.push({ type: "release-to-readout-ms", description: String(Date.now() - t0) });
  });
});
