import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { impact } from "../../src/index.js";
import { EDIT_ONE_ROOM_SAMPLE } from "../src/samples.js";
import { srcFromHash } from "../src/share.js";
import { expectPlanNamed, pickPlan, shareHash, waitForPlan } from "./fixtures.js";

/**
 * Exact input and area readout on the knobs (card RM9.49): a number input beside each slider with
 * its `min`/`max`/`step` (a refused value shows the bounds and changes nothing), and, once a
 * gesture ends, the rooms' area change against the version it started from (RM-D195: knob-flat,
 * LIVING 4500 -> 5000), which must agree with `arch impact --set`. Untagged (no `@prod`).
 */

const flat = readFileSync(new URL("../../examples/knob-flat.arch", import.meta.url), "utf8").replace(/\r\n?/g, "\n");
const panel = (page: Page) => page.locator("details.knobs");
const range = (page: Page, name: string) => page.locator(`details.knobs input[type="range"][data-knob="${name}"]`);
const num = (page: Page, name: string) => page.locator(`details.knobs input[data-knob-num="${name}"]`);
const refusal = (page: Page, name: string) => page.locator(`details.knobs [data-knob-err="${name}"]`);
const readout = (page: Page) => page.locator("details.knobs .knobs-delta");
const planSvg = (page: Page) => page.locator(".pz-stage svg").evaluate((svg) => svg.outerHTML);
const hashSource = async (page: Page) => srcFromHash(await page.evaluate(() => location.hash));

async function open(page: Page) {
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
    await open(page);
    for (const attr of ["min", "max", "step"] as const)
      await expect(num(page, "LIVING")).toHaveAttribute(attr, (await range(page, "LIVING").getAttribute(attr))!);
    await expect(num(page, "LIVING")).toHaveValue("4500");
  });

  test("typing 5000 gives the plan bytes dragging to 5000 gives", async ({ page, browser }) => {
    await open(page);
    await range(page, "LIVING").fill("5000");
    await expect(range(page, "LIVING")).toHaveValue("5000");
    await expect(readout(page)).toBeVisible();
    await waitForPlan(page);
    const dragged = { svg: await planSvg(page), src: await hashSource(page) };

    const other = await (await browser.newContext()).newPage();
    await open(other);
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
    await open(page);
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
    await open(page);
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
    expect(text).toContain("2 rooms unchanged.");
    expect(text).toMatch(/axis area/i);
  });

  test("a new gesture clears the old readout, and switching plans leaves none", async ({ page }) => {
    await open(page);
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
  });

  test("a value that does not compile leaves no readout, and the old figures are not kept", async ({ page }) => {
    await open(page);
    await typeValue(page, "LIVING", "5000");
    await expect(readout(page)).toBeVisible();
    await range(page, "DEPTH").focus();
    await page.keyboard.press("ArrowRight");
    await expect(range(page, "DEPTH")).toHaveValue("5450");
    // The previous gesture's figures went when this one started; the new ones are about DEPTH.
    await expect(readout(page)).not.toContainText("(24.30 → 27.00)");
  });

  test("the keyboard reaches the input, and a phone sheet shows input and readout inside the screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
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

  test("release to a readable result: timed and reported (no bound asserted)", async ({ page }) => {
    await open(page);
    const t0 = Date.now();
    await typeValue(page, "LIVING", "5000");
    await expect(readout(page)).toContainText("62.25");
    test.info().annotations.push({ type: "release-to-readout-ms", description: String(Date.now() - t0) });
  });
});
