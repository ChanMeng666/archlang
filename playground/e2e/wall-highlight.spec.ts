import { expect, type Page, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { gotoEdit, shareHash } from "./fixtures.js";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

/** Read the sheet's transform independently of the selection layer. */
async function screen(page: Page, x: number, y: number) {
  return page.locator(".pz-stage svg").evaluate(
    (svg, [x, y]) => {
      const p = new DOMPoint(x, y).matrixTransform((svg as SVGSVGElement).getScreenCTM()!);
      return { x: Math.floor(p.x), y: Math.floor(p.y) };
    },
    [x, y],
  );
}

test("the #2607 corner gains ink past the source dot and keeps both marks at screen scale", async ({ page }) => {
  const plan = await readFile(new URL("../test/wall-2607.arch", import.meta.url), "utf8");
  await gotoEdit(page, await shareHash(plan));
  const layer = page.locator(".pg-wall-mark");
  await expect(layer).toHaveCount(0);
  // Compare actual pixels before and after selection on this browser, without
  // a font- or platform-dependent golden. Coordinates come from the sheet.
  const cap = await screen(page, 7340, 180);
  const dot = await screen(page, 7160, 360);
  const mid = await screen(page, 4000, 360);
  const capture = async () => PNG.sync.read(await page.screenshot({ scale: "css" }));
  const before = await capture();
  await page.locator(".cm-line").filter({ hasText: "id=aussenflur " }).click();
  await expect(layer.locator(".pg-wall-line")).toHaveAttribute("d", "M360 360L7160 360");
  await expect(layer.locator(".pg-wall-dots")).toHaveAttribute("d", "M360 360h0M7160 360h0");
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
  await page.mouse.click(cap.x, cap.y);
  await expect(page.locator(".cm-activeLine")).toContainText("id=aussenflur ");
  for (const zoom of ["in", "fit"]) {
    await page.locator(`[data-pz="${zoom}"]`).click();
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

test("a mitre beyond both square caps belongs to the wall on that side of the joint", async ({ page }) => {
  await gotoEdit(
    page,
    await shareHash(`plan "Mitre" {
      units mm
      wall id=top exterior thickness 800 { (0,0) (8000,0) }
      wall id=side exterior thickness 800 { (8000,0) (2000,8000) }
    }`),
  );
  // The mitre runs from (8800,-400) to (7200,400).
  const top = await screen(page, 8500, -320);
  await page.mouse.click(top.x, top.y);
  await expect(page.locator(".cm-line.pg-mark-line")).toContainText("id=top");
  const side = await screen(page, 8500, -180);
  await page.mouse.click(side.x, side.y);
  await expect(page.locator(".cm-line.pg-mark-line")).toContainText("id=side");
});
