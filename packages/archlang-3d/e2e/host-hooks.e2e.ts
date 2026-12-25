/**
 * What a host that embeds the 3D preview can recover (card RM9.14, `npm run check:3d`), through
 * `./browser`'s exports alone: a lost WebGL context, the storeys shown and a camera it names.
 *
 * The laws, in Playwright's Chromium on SwiftShader:
 * - a lost context is heard once (`onContextLost`), the canvas keeps its frame and its size, from
 *   the moment the context goes (before the event), and calls made meanwhile are remembered, a new
 *   size among them; when the context is back the handle has drawn before `onContextRestored` is
 *   heard, and the frame is the one a mount that never lost it draws, at the size last asked for;
 * - a held view (a camera by position, target and lens, the storeys shown) comes back the same,
 *   and the same view restored on a fresh mount draws the same frame, so a host can also recover
 *   by mounting again;
 * - the settled scene's lighting (`presentation`: a shadow map, an ambient pass) comes back too;
 * - `dispose` is not a loss;
 * - the canvas is an ordinary 2D canvas, so the frame of a chosen camera is a PNG by `toDataURL`.
 */
import type {} from "./fixtures/host-hooks-entry.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compile } from "@chanmeng666/archlang";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";
import { replayPayload } from "../src/node.js";
import type { ViewState } from "../src/replay/mount.js";
import type { ReplayPayload } from "../src/replay/payload.js";
import type { PresentationOptions } from "../src/replay/presentation.js";
import { SWIFTSHADER_ARGS } from "../src/replay/swiftshader.js";
import { bundleViewer } from "../src/replay/viewer-bundle.js";
import { EXAMPLES_LIST, WORLD } from "../test/corpus.js";

const ENTRY = fileURLToPath(new URL("./fixtures/host-hooks-entry.ts", import.meta.url));

const SIZE = { width: 480, height: 270 };
/** Another size and another shape, for a `resize` while the context is away. */
const OTHER = { width: 300, height: 320 };

function planOf(name: string) {
  const src = EXAMPLES_LIST.find(([n]) => n === name)?.[1] ?? "";
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${name}: ${r.refusal.code}`);
  const mesh = buildMesh(r.scene);
  const sized = (size: typeof SIZE): ReplayPayload =>
    replayPayload(mesh, { title: name, svg: compile(src, { world: WORLD }).svg, ...size });
  const payload = sized(SIZE);
  // What `presentation` reads, as plain data for the page.
  const studio = JSON.parse(JSON.stringify({ mesh, levels: r.scene.levels, storeys: r.storeys })) as Omit<
    PresentationOptions,
    "reduced"
  >;
  return { payload, studio, other: sized(OTHER) };
}

/** A camera the host names: no preset, no drag. */
const HELD: ViewState = {
  camera: "free",
  position: [21000, 9000, 16000],
  target: [5000, 1500, 4000],
  fov: 35,
  storeys: 1,
};

describe("a host's hooks on the mounted replay (card RM9.14)", () => {
  let dir = "";
  let browser: Browser;
  let page: Page;
  const { payload: two, studio, other } = planOf("two-storey.arch");

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "archlang3d-hooks-"));
    const { chromium } = await import("playwright-core");
    browser = await chromium.launch({ args: SWIFTSHADER_ARGS });
    const file = join(dir, "host.html");
    const script = await bundleViewer(ENTRY);
    writeFileSync(file, `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas><script>${script}</script>`);
    page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(pathToFileURL(file).href);
  });
  afterAll(async () => {
    await browser?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const mount = (interactive: boolean) => page.evaluate(([p, i]) => window.__host(p, i), [two, interactive] as const);
  const at = (t: number) =>
    page.evaluate(async (x) => {
      window.__hosted?.seek(x);
      return window.__hosted?.frameHash();
    }, t);
  const now = () => page.evaluate(() => window.__hosted?.frameHash());
  const heard = () => page.evaluate(() => window.__heard);
  /** Do `act` in the page and wait until the host has heard `word` once more than before it. */
  const hearing = async (word: string, act: () => Promise<unknown>) => {
    const count = (w: string) => window.__heard.filter((h) => h.startsWith(w)).length;
    const before = await page.evaluate(count, word);
    await act();
    await page.waitForFunction(([w, n]) => window.__heard.filter((h) => h.startsWith(w)).length > n, [
      word,
      before,
    ] as const);
  };
  const lose = () => hearing("lost", () => page.evaluate(() => window.__lose()));
  const giveBack = () => hearing("restored", () => page.evaluate(() => window.__giveBack()));

  it("a lost context holds the frame, and its return draws what a mount that never lost it draws", async () => {
    await mount(false);
    const end = await at(1);
    const mid = await at(0.4);
    expect(mid).not.toBe(end);
    expect(await at(1)).toBe(end);

    // The context is gone at once and the event comes on a later task. A frame asked for in
    // between is not drawn either: at t = 0.5 the core's drawing would be laid over the frame that
    // stays, with nothing of the replay under it.
    const between = await page.evaluate(async () => {
      window.__lose();
      window.__hosted?.seek(0.5);
      return { heard: window.__heard.length, frame: await window.__hosted?.frameHash() };
    });
    expect(between).toEqual({ heard: 0, frame: end });
    await page.waitForFunction(() => window.__heard.length > 0);
    expect(await heard()).toEqual(["lost:true"]);
    expect(await now(), "the canvas keeps its frame").toBe(end);
    // Asked for while there is no context: nothing is drawn, and the last time asked for is remembered.
    expect(await at(0.5), "not even the drawing is laid over the frame").toBe(end);
    expect(await at(0.4), "nothing is drawn without a context").toBe(end);

    await giveBack();
    expect(await heard()).toEqual(["lost:true", "restored:false"]);
    expect(await page.evaluate(() => window.__restoredHash), "drawn before the host hears of it").toBe(mid);
    expect(await now()).toBe(mid);
    expect(await at(1), "every buffer is uploaded again").toBe(end);

    // A second loss is heard again, and comes back the same.
    await page.evaluate(() => {
      window.__heard = [];
    });
    await lose();
    await giveBack();
    expect(await heard()).toEqual(["lost:true", "restored:false"]);
    expect(await now()).toBe(end);
  });

  it("a new size asked for without a context leaves the frame, and is the size drawn on its return", async () => {
    const size = () =>
      page.evaluate(() => {
        const canvas = document.getElementById("c") as HTMLCanvasElement;
        return [canvas.width, canvas.height];
      });
    // What a mount that never lost its context draws at the other size.
    await page.evaluate((p) => window.__host(p, false), other);
    const freshEnd = await at(1);
    const freshMid = await at(0.4);

    await mount(false);
    const end = await at(1);
    expect(end).not.toBe(freshEnd);
    await lose();
    // Setting a canvas's size clears it, and nothing could be drawn to fill it.
    await page.evaluate((o) => window.__hosted?.resize(o.width, o.height), OTHER);
    expect(await size(), "the canvas keeps its size").toEqual([SIZE.width, SIZE.height]);
    expect(await now(), "and its frame").toBe(end);
    // The last size asked for is the one taken, with the last time asked for.
    await page.evaluate(() => window.__hosted?.resize(77, 55));
    await page.evaluate((o) => window.__hosted?.resize(o.width, o.height), OTHER);
    expect(await at(0.4)).toBe(end);

    await giveBack();
    expect(await size()).toEqual([OTHER.width, OTHER.height]);
    expect(await page.evaluate(() => window.__restoredHash), "drawn at the new size before the host hears").toBe(
      freshMid,
    );
    expect(await at(1), "as a fresh mount at that size draws it").toBe(freshEnd);
    // A size that is the canvas's own still gets its frame back.
    await lose();
    await page.evaluate((o) => window.__hosted?.resize(o.width, o.height), OTHER);
    await page.evaluate(() => {
      window.__heard = [];
    });
    await giveBack();
    expect(await now()).toBe(freshEnd);
  });

  it("a held camera and the storeys shown come back, and restore the same on a fresh mount", async () => {
    await mount(true);
    const end = await at(1);
    const hold = (s: ViewState) =>
      page.evaluate((state) => {
        const view = window.__hosted?.view;
        view?.restore(state);
        view?.at(1);
      }, s);
    await hold(HELD);
    const held = await now();
    expect(held).not.toBe(end);
    // The storeys are part of the view: the same camera over both storeys is another frame.
    await hold({ ...HELD, storeys: "all" });
    const both = await now();
    expect(both).not.toBe(held);
    await hold(HELD);
    expect(await now()).toBe(held);
    const state = await page.evaluate(() => window.__hosted?.view?.state());
    expect(state).toMatchObject({ camera: "free", storeys: 1, fov: 35, position: HELD.position });

    await lose();
    // Asked for without a context, drawn on its return.
    await page.evaluate(() => window.__hosted?.view?.showStoreys(2));
    expect(await now()).toBe(held);
    await giveBack();
    expect(await now(), "the camera stayed and the storeys asked for are shown").toBe(both);
    expect(await page.evaluate(() => window.__hosted?.view?.camera)).toBe("free");
    await page.evaluate(() => window.__hosted?.view?.showStoreys(1));
    expect(await now()).toBe(held);

    // The other way back: a fresh mount, the state carried over.
    await mount(true);
    await page.evaluate((s) => {
      const view = window.__hosted?.view;
      if (s) view?.restore(s);
      view?.at(1);
    }, state);
    expect(await now(), "a fresh mount restores the same frame").toBe(held);
    expect(await heard(), "a restored held view is taken, as a drag is").toEqual(["take"]);

    // The frame of the camera the host named, as a picture.
    const png = await page.evaluate(() => (document.getElementById("c") as HTMLCanvasElement).toDataURL("image/png"));
    const bytes = Buffer.from(png.slice("data:image/png;base64,".length), "base64");
    expect(png.startsWith("data:image/png;base64,")).toBe(true);
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([480, 270]);

    await page.evaluate(() => window.__hosted?.view?.reset());
    expect(await now(), "Reset is the end frame").toBe(end);
  });

  it("the settled scene's shadows come back with the context", async () => {
    await page.evaluate(([p, s]) => window.__host(p, true, s), [two, studio] as const);
    const lit = async () => {
      await page.evaluate(() => window.__hosted?.view?.at(1));
      return now();
    };
    await page.evaluate(() => window.__hosted?.view?.preset("iso"));
    const plain = await lit();
    await page.evaluate(() => window.__hosted?.presentation?.light({ mode: "Presentation", bearing: 140, hour: 15 }));
    const shaded = await lit();
    expect(shaded, "the light changes the frame").not.toBe(plain);
    expect(await lit(), "the lit frame is stable").toBe(shaded);
    await lose();
    // A picture asked for now fails for the reason it fails.
    expect(
      await page.evaluate(() =>
        window.__hosted?.presentation?.snapshot(1920).then(
          () => "a picture",
          (e: Error) => e.message,
        ),
      ),
    ).toContain("WebGL context is lost");
    await giveBack();
    // The shadow map is drawn on demand, and the lost context took it: a frame drawn without
    // asking for it again has no shadows.
    expect(await now(), "drawn again with its shadows").toBe(shaded);
    expect(await lit()).toBe(shaded);
  });

  it("dispose is not a loss", async () => {
    await mount(true);
    await at(1);
    await page.evaluate(() => {
      window.__heard = [];
      window.__hosted?.dispose();
    });
    // `dispose` forces the context away; the event comes on a later task.
    await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
    expect(await heard()).toEqual([]);
    expect(await page.evaluate(() => window.__hosted?.contextLost)).toBe(false);
  });
});
