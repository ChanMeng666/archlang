/**
 * What only a real browser shows of the viewer: layout, a mouse, a selection, the SDK's own clock and a
 * page with no secure context (cards RM9.165, RM9.163, RM9.166). The rules themselves are held by
 * `test/viewer-*.test.ts`; these cases drive the page the Worker serves, through its own handshake.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, type Locator, test } from "@playwright/test";
import { callTool, type Host, openHost, payloadOf } from "./host.js";

const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** No finding, compile or lint, so its files are not drafts. */
const PLAN = [
  'plan "Clean" {',
  '  room id=hall at (0,0) size 2000x3000 label "Hall"',
  '  room id=living right-of hall size 4000x3000 label "Living"',
  "  wall exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }",
  "  wall partition thickness 100 { (2000,0) (2000,3000) }",
  "  door on exterior at 1000 width 900",
  "  door between hall and living at center width 900",
  "  window on exterior at 3500 width 1200",
  "  window on exterior at 5000 width 1200",
  "}",
  "",
].join("\n");
/** The same plan on an A3 sheet, far larger than the plan drawn on it. */
const SHEET = PLAN.replace("{\n", "{\n  paper A3 landscape\n  scale 1:100\n");

async function box(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error("not laid out");
  return b;
}
const transform = (h: Host) => h.viewer.locator("#canvas").evaluate((e) => (e as HTMLElement).style.transform);
const selected = (h: Host) => h.viewer.locator("body").evaluate(() => String(getSelection()));

/** The drawing's box sits in the stage, centred, and fills 95% of it one way: what Fit promises. */
async function expectFitted(h: Host, drawn: Locator) {
  const stage = await box(h.viewer.locator("#stage"));
  const d = await box(drawn);
  expect(Math.max(d.width / stage.width, d.height / stage.height)).toBeGreaterThan(0.93);
  expect(Math.max(d.width / stage.width, d.height / stage.height)).toBeLessThan(0.97);
  expect(Math.abs(d.x + d.width / 2 - (stage.x + stage.width / 2))).toBeLessThan(2);
  expect(Math.abs(d.y + d.height / 2 - (stage.y + stage.height / 2))).toBeLessThan(2);
}

test("a drag pans by the mouse's own distance and selects nothing; Fit frames the drawing again", async ({ page }) => {
  const h = await openHost(page);
  await h.show({ source: PLAN });
  const svg = h.viewer.locator("#canvas svg");
  await expectFitted(h, svg);
  const fitted = await transform(h);

  // Press on a label, the place where a browser would start to select text.
  const label = await box(h.viewer.locator("#canvas text", { hasText: "Living" }).first());
  const before = await box(svg);
  const from = { x: label.x + label.width / 2, y: label.y + label.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 25, { steps: 4 });
  // The pointer is captured: the drag goes on past the edge of the stage.
  const stage = await box(h.viewer.locator("#stage"));
  await page.mouse.move(from.x + 90, stage.y + stage.height + 40, { steps: 4 });
  await page.mouse.up();
  const after = await box(svg);
  expect(after.x - before.x).toBeCloseTo(90, 0);
  expect(after.y - before.y).toBeCloseTo(stage.y + stage.height + 40 - from.y, 0);
  expect(await selected(h)).toBe("");
  // The button is up: moving on does nothing more.
  await page.mouse.move(from.x, from.y);
  expect(await box(svg)).toEqual(after);

  await h.viewer.getByRole("button", { name: "Fit to view" }).click();
  expect(await transform(h)).toBe(fitted);
  await expectFitted(h, svg);
});

test("the wheel zooms about the pointer; a resized card refits only while the person has not moved the view", async ({
  page,
}) => {
  const h = await openHost(page);
  await h.show({ source: PLAN });
  const svg = h.viewer.locator("#canvas svg");
  const frame = page.locator("iframe");
  const resize = (px: number) => frame.evaluate((e, w) => (e.style.width = `${w}px`), px);

  await resize(500);
  await expect.poll(async () => (await box(svg)).width).toBeLessThan(500);
  await expectFitted(h, svg);

  const b = await box(svg);
  const at = { x: b.x + b.width * 0.25, y: b.y + b.height * 0.5 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, -400);
  await expect.poll(async () => (await box(svg)).width).toBeGreaterThan(b.width * 1.5);
  const z = await box(svg);
  expect((at.x - z.x) / z.width).toBeCloseTo(0.25, 2);
  expect((at.y - z.y) / z.height).toBeCloseTo(0.5, 2);

  const kept = await transform(h);
  await resize(800);
  await expect.poll(async () => (await box(h.viewer.locator("#stage"))).width).toBeGreaterThan(700);
  expect(await transform(h)).toBe(kept);
});

test("Fit and Zoom out show a wide plan in a narrow card and keep the usual limit on the next plan", async ({
  page,
}) => {
  const h = await openHost(page, { width: 320 });
  const stage = h.viewer.locator("#stage");
  const svg = h.viewer.locator("#canvas svg");
  const zoomOut = h.viewer.getByRole("button", { name: "Zoom out" });
  const toLimit = () => stage.dispatchEvent("wheel", { deltaY: 1e6 });

  expect((await h.show({ source: 'plan "W" { room id=r at (0,0) size 800000x400000 }' })).ok).toBe(true);
  await h.viewer.getByRole("button", { name: "Zoom in" }).click();
  await h.viewer.getByRole("button", { name: "Fit to view" }).click();
  await expectFitted(h, svg);
  const fit = await box(svg);
  await zoomOut.click();
  const out = await box(svg);
  expect(out.width).toBeCloseTo(fit.width * 0.8, 1);
  expect(out.x + out.width / 2).toBeCloseTo(fit.x + fit.width / 2, 1);
  expect(out.y + out.height / 2).toBeCloseTo(fit.y + fit.height / 2, 1);
  await toLimit();
  expect((await box(svg)).width).toBeCloseTo(out.width, 1);

  expect((await h.show({ source: PLAN })).ok).toBe(true);
  await expectFitted(h, svg);
  await toLimit();
  const width = await svg.evaluate((e) => (e as SVGSVGElement).viewBox.baseVal.width);
  expect((await box(svg)).width).toBeCloseTo(width * 0.0005, 2);
});

test("Fit frames the plan on a paper sheet, not the sheet", async ({ page }) => {
  const h = await openHost(page);
  await h.show({ source: SHEET });
  const stage = await box(h.viewer.locator("#stage"));
  const sheet = await box(h.viewer.locator("#canvas svg"));
  expect(sheet.width).toBeGreaterThan(stage.width);
  // What the walls paint, in the frame's pixels: their geometry (`getBBox`) and half the pen on each side,
  // since their corners are square and mitred. Not `boundingBox()`: for a stroked shape Chromium pads its
  // client rect by half the pen times the mitre limit (4), so it reaches past ink that is well inside.
  const { walls, view } = await h.viewer.locator("#canvas #A-WALL").evaluate((e) => {
    const g = e as unknown as SVGGElement;
    const m = g.getScreenCTM()!;
    const b = g.getBBox();
    const pens = [...g.querySelectorAll("*")].map((x) => getComputedStyle(x));
    const pen = Math.max(...pens.map((c) => (c.stroke === "none" ? 0 : Number.parseFloat(c.strokeWidth)))) / 2;
    const s = document.getElementById("stage")!.getBoundingClientRect();
    return {
      walls: {
        left: m.e + (b.x - pen) * m.a,
        right: m.e + (b.x + b.width + pen) * m.a,
        top: m.f + (b.y - pen) * m.d,
        bottom: m.f + (b.y + b.height + pen) * m.d,
        pen: pen * m.a,
      },
      view: { left: s.left, right: s.right, top: s.top, bottom: s.bottom },
    };
  });
  expect(walls.pen).toBeGreaterThan(0);
  expect(walls.left).toBeGreaterThanOrEqual(view.left);
  expect(walls.right).toBeLessThanOrEqual(view.right);
  expect(walls.top).toBeGreaterThanOrEqual(view.top);
  expect(walls.bottom).toBeLessThanOrEqual(view.bottom);
  // The walls, not the sheet, fill the card: at least 85% of it one way.
  expect(
    Math.max(
      (walls.right - walls.left) / (view.right - view.left),
      (walls.bottom - walls.top) / (view.bottom - view.top),
    ),
  ).toBeGreaterThan(0.85);
});

test("in text mode the same drag selects a label and leaves the view alone", async ({ page }) => {
  const h = await openHost(page);
  await h.show({ source: PLAN });
  await h.viewer.getByRole("button", { name: "Select text on the drawing" }).click();
  const still = await transform(h);
  const label = await box(h.viewer.locator("#canvas text", { hasText: "Living" }).first());
  await page.mouse.move(label.x + 1, label.y + label.height / 2);
  await page.mouse.down();
  await page.mouse.move(label.x + label.width - 1, label.y + label.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await selected(h)).toContain("ivin");
  expect(await transform(h)).toBe(still);
});

test("errors and manual saves wrap in a 320 px card without changing copied text", async ({ page }) => {
  const h = await openHost(page, { width: 320 });
  const copy = h.viewer.getByRole("button", { name: "Copy as code" });
  const expectWrapped = async (block: Locator, text: string) => {
    await expect(block).toBeVisible();
    expect(await block.textContent()).toBe(text);
    expect(await block.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    await expect(copy).toBeVisible();
    const { width, viewport, right } = await copy.evaluate((button) => {
      const root = document.documentElement;
      return { width: root.scrollWidth, viewport: root.clientWidth, right: button.getBoundingClientRect().right };
    });
    expect(width).toBe(viewport);
    expect(right).toBeLessThanOrEqual(viewport - 12);
  };

  const contract = JSON.parse(readFileSync(new URL("../http-contract.openapi.json", import.meta.url), "utf8"));
  const cap = contract["x-archlang-limits"].SOURCE_CAP_BYTES.value as number;
  const prefix = PLAN + "#é  ";
  const source = prefix + "x".repeat(cap - Buffer.byteLength(prefix) - 1) + "\n";
  expect(Buffer.byteLength(source)).toBe(cap);
  expect((await h.show({ source })).ok).toBe(true);
  await h.viewer.getByRole("button", { name: "Show .arch original to save by hand" }).click();
  await expectWrapped(h.viewer.locator("#manual-text"), source);
  expect(await selected(h)).toBe(source);

  // Both the JSON hash and the unknown statement in the diagnostic are unbroken tokens.
  const bad = `plan "D" { ${"x".repeat(80)} }\n`;
  const result = await h.show({ source: bad });
  expect(result.ok).toBe(false);
  await expectWrapped(h.viewer.locator("#fallback"), JSON.stringify(result, null, 2));
  await copy.click();
  await expect(h.viewer.locator("#note")).toContainText("the source is selected below");
  expect(await selected(h)).toBe(bad);
});

test("manual save and Copy as code select every CRLF, including the last one", async ({ page }) => {
  const h = await openHost(page, { width: 320 });
  const source = 'plan "C" {\r\n  room id=r at (0,0) size 2000x2000\r\n}\r\n';
  expect((await h.show({ source })).ok).toBe(true);
  await h.viewer.getByRole("button", { name: "Show .arch original to save by hand" }).click();
  expect(await selected(h)).toBe(source);
  await h.viewer.getByRole("button", { name: "Copy as code" }).click();
  await expect(h.viewer.locator("#note")).toContainText("the source is selected below");
  expect(await selected(h)).toBe(source);
});

test("Copy Plan JSON gives the text whose SHA-256 the result carries, though the host reordered the keys", async ({
  page,
}) => {
  const h = await openHost(page);
  const plan = payloadOf(await callTool("compile", { source: PLAN, format: "json" })).output as object;
  const result = await h.show({ plan_json: plan }, { plan_json: Object.fromEntries(Object.entries(plan).reverse()) });
  await expect(h.viewer.locator("#source-title")).toHaveText("This call's Plan JSON");
  // This frame may not write to the clipboard, so the text is left selected, as a person would copy it.
  await h.viewer.getByRole("button", { name: "Copy Plan JSON" }).click();
  await expect(h.viewer.locator("#note")).toContainText("the Plan JSON is selected below");
  const text = await selected(h);
  expect(sha(text)).toBe(result.plan_json_hash);
  expect(JSON.parse(text)).toEqual(plan);
});

test("a download the person confirms after five minutes is not reported as unanswered; one never answered is", async ({
  page,
}) => {
  await page.clock.install();
  const h = await openHost(page, { capabilities: { downloadFile: {} } });
  const result = await h.show({ source: PLAN });
  const name = `archlang-plan-${sha(result.output as string).slice(0, 8)}.svg`;
  await expect(h.viewer.locator("#svg-name")).toHaveText(name);
  const log = h.viewer.locator("#save-log");

  await h.viewer.getByRole("button", { name: "Download SVG" }).click();
  const first = await h.asked("ui/download-file");
  expect(first.params).toEqual({
    contents: [
      { type: "resource", resource: { uri: `file:///${name}`, mimeType: "image/svg+xml", text: result.output } },
    ],
  });
  await page.clock.fastForward("05:00");
  await expect(log).toHaveText(`Asking the host to download ${name}…`);
  await h.answer(first.id, {});
  await expect(log).toContainText(`The host reported no error for ${name}`);
  await expect(h.viewer.locator("#manual")).toBeHidden();

  // From here the clock stands still but for the steps below, however slow the machine: the limit is ten
  // minutes (`DOWNLOAD_ANSWER_MS`), so it is still asking a second before it and has given up a second after.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);
  await h.viewer.getByRole("button", { name: "Download .arch original" }).click();
  await h.asked("ui/download-file");
  await page.clock.fastForward("09:59");
  await expect(log).toContainText("Asking the host to download archlang-plan-");
  await page.clock.fastForward("00:02");
  await expect(log).toContainText("No answer from the host for archlang-plan-");
  await expect(h.viewer.locator("#manual-text")).toHaveText(PLAN);
});

test("in a page with no Web Crypto a file is still named for its own bytes, and the source is confirmed", async ({
  page,
}) => {
  const h = await openHost(page, { secure: false, capabilities: { downloadFile: {} } });
  expect(await h.viewer.locator("body").evaluate(() => [isSecureContext, typeof crypto.subtle])).toEqual([
    false,
    "undefined",
  ]);
  const result = await h.show({ source: PLAN });
  await expect(h.viewer.locator("#svg-name")).toHaveText(
    `archlang-plan-${sha(result.output as string).slice(0, 8)}.svg`,
  );
  await expect(h.viewer.locator("#arch-name")).toHaveText(`archlang-plan-${sha(PLAN).slice(0, 8)}.arch`);
  await expect(h.viewer.locator("#source-title")).toHaveText("This call's .arch source");
});
