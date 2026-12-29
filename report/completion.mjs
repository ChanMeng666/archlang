import assert from "node:assert/strict";
import { completion } from "../dist/index.js";
import { run, single, caret, lines, ready } from "./lab.mjs";
await run(async (open) => {
  const page = await open(single);
  const pos = single.indexOf("room") + 2;
  completion(single, pos, undefined, (a, b) => console.log("word", a, b, single.slice(a, b), "caret", pos));
  await caret(page, 2, 4);
  await page.keyboard.press("Control+Space");
  const selected = page.locator("li[aria-selected=true] .cm-completionLabel");
  await page
    .locator(".cm-completionLabel")
    .filter({ hasText: /^room$/ })
    .first()
    .waitFor();
  await page.waitForTimeout(200); // CodeMirror's completion acceptance delay
  for (let i = 0; i < 12 && (await selected.textContent()) !== "room"; i++) await page.keyboard.press("ArrowDown");
  assert.equal(await selected.textContent(), "room");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600); // live compile debounce
  await ready(page);
  console.log("accept room ->", (await lines(page))[1].trim(), await page.locator("#statusText").textContent());
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(600);
  await ready(page);
  console.log("undo", (await lines(page))[1].trim(), "stale", await page.locator("html[data-stale]").count());
});
