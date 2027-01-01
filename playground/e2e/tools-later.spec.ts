/**
 * The chunk a plan's tables, ground layers, keeps and edit checks come in (card RM9.926, tools-page.ts) is not on
 * the first use's path. A plan that needs it and cannot have it is said not to be drawn, never drawn in part. The
 * client's side is held in playground/test/tools-on-demand.test.ts, the built chunk in preview3d.spec.ts.
 */
import { expect, test } from "@playwright/test";
import type * as Core from "../../dist/index.js";
import { downloadFromShare, gotoEdit, setEditorSource, shareHash, SIMPLE_PLAN, waitForPlan } from "./fixtures.js";

const TOOLS_CHUNK = /\/assets\/keep-measures-[\w-]+\.js(?:\?.*)?$/;
const LIBRARY = /\/assets\/bundled-libs-[\w-]+\.js(?:\?.*)?$/;
const TABLE = SIMPLE_PLAN.replace("grid 100", "grid 100\n  schedule rooms");

test("a shared plan with a table is refused without its code, and whole after the reload it asks for", async ({
  page,
}) => {
  await page.route(TOOLS_CHUNK, (route) => route.abort());
  await page.goto(`/${await shareHash(TABLE)}`);
  const text = page.locator("#statusText");
  await expect(text).toHaveText("Part of this drawing did not load. Reload the page to try again.", {
    timeout: 15_000,
  });
  // What stays on screen is the page's own plan, not this one short of its table.
  await expect(page.locator(".pz-stage svg")).not.toContainText("Main");
  await page.unroute(TOOLS_CHUNK);
  await page.reload();
  await waitForPlan(page);
  await expect(text).not.toContainText("did not load");
  await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
  // Every text and every element of `compile()`'s drawing, in its order.
  const core = (await import(new URL("../../dist/index.js", import.meta.url).href)) as typeof Core;
  const read = (svg: string | null) => {
    const root =
      svg === null
        ? document.querySelector(".pz-stage svg")!
        : new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
    return {
      texts: [...root.querySelectorAll("text")].map((t) => t.textContent),
      shapes: [...root.querySelectorAll("*")].map((e) => e.tagName).join(" "),
    };
  };
  const want = await page.evaluate(read, core.compile(TABLE, { annotate: true }).svg);
  expect(want.texts.join(" ")).toContain("TOTAL");
  expect(await page.evaluate(read, null)).toEqual(want);
});

test("a download is of the drawing on screen, whatever is half typed", async ({ page }) => {
  // The text being typed waits for a library that does not come. The drawing on screen needs none.
  await page.route(LIBRARY, () => {});
  await gotoEdit(page, await shareHash(SIMPLE_PLAN));
  await waitForPlan(page);
  const asked = page.waitForRequest(LIBRARY);
  await setEditorSource(page, SIMPLE_PLAN.replace("grid 100", 'grid 100\n  import "lib/'));
  await asked;
  expect((await downloadFromShare(page, "dxf")).suggestedFilename()).toBe("floorplan.dxf");
});
