import assert from "node:assert/strict";
import { run, single, lines, ready } from "./lab.mjs";
await run(async (open) => {
  const p = await open(single);
  const l = (s) => p.locator(s);
  const press = (k) => p.keyboard.press(k);
  const focus = () => p.evaluate(() => document.activeElement.id || document.activeElement.className);
  await l("#tab-preview").focus();
  await press("ArrowRight");
  console.log(
    "Right",
    await focus(),
    "tab indices",
    await l(".tabs [role=tab]").evaluateAll((a) => a.map((b) => b.tabIndex)),
  );
  await l("#tab-preview").focus();
  await press("Tab");
  console.log("Tab", await focus());
  await l("#planPicker").focus();
  await press("Enter");
  await l(".gal-card:focus").waitFor();
  await press("End");
  console.log("End", await focus());
  await press("Home");
  console.log("Home", await focus());
  await press("ArrowRight");
  await press("ArrowLeft");
  await press("Escape");
  console.log("Escape", await focus());
  await l(".ri-toggle").press("Enter");
  await press("Tab");
  await press("Enter");
  await l(".room-card").waitFor();
  console.log("room", await focus());
  await press("Escape");
  console.log("Escape", await focus());
  await p.setViewportSize({ width: 390, height: 844 });
  await l("button[data-mview=plan]").click();
  const dismiss = l(".shared-notice-dismiss");
  console.log("Dismiss", await dismiss.evaluate((b) => [b.offsetWidth, b.offsetHeight]));
  await dismiss.click();
  await l("button[data-mview=code]").click();
  assert.equal((await lines(p)).join("\n"), single);
  await p.setViewportSize({ width: 1360, height: 860 });
  await ready(p);
});
