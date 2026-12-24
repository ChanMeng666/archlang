/**
 * Overlapping site surfaces on a large site, drawn (card RM9.437; `npm run check:3d`). A road, a pond, a yard
 * and a path lie over a lawn of 200 × 120 m, each 0.5 mm above what it covers. From the free camera, from an
 * upper storey at eye level and in the replay's end frame every one of them shows its own colour wherever it
 * is on top. Before the card the lawn covered them, whole or in part, in most of these views.
 *
 * Playwright's Chromium on SwiftShader. Its depth buffer says 24 bits and keeps a 32-bit float, so this shows
 * the rasteriser's error, which a graphics card has too, and not the rounding of a 24-bit buffer.
 */
import type {} from "./fixtures/site-depth-entry.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compile } from "@chanmeng666/archlang";
import { type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, END_FOV, type Vec3, walkBuilding } from "../src/index.js";
import { replayPayload } from "../src/node.js";
import { cameraPosition } from "../src/replay/camera.js";
import type { ViewState } from "../src/replay/mount.js";
import { SWIFTSHADER_ARGS } from "../src/replay/swiftshader.js";
import { bundleViewer } from "../src/replay/viewer-bundle.js";
import { WORLD } from "../test/corpus.js";
import { LARGE_SITE } from "../test/large-site.js";

const ENTRY = fileURLToPath(new URL("./fixtures/site-depth-entry.ts", import.meta.url));

/** Points (m, plan) where each surface is on top, clear of the outlines and of the house from 30° up. */
const ON_TOP: Record<string, Array<[x: number, y: number]>> = {
  lawn: [
    [10, 50],
    [25, 40],
    [70, 30],
    [115, 80],
    [170, 70],
  ],
  road: [
    [10, 101.5],
    [35, 100.25],
    [70, 98.5],
    [130, 95.5],
    [190, 92.5],
  ],
  pond: [
    [123, 23],
    [140, 32],
    [157, 23],
    [123, 36],
    [157, 41],
  ],
  yard: [
    [33, 69],
    [45, 75],
    [33, 81],
    [60, 69],
    [77, 81],
  ],
  path: [
    [52.5, 5],
    [52.5, 40],
    [52.5, 75],
    [52.5, 99.375],
    [52.5, 115],
  ],
};

describe("overlapping site surfaces on a site of 200 × 120 m", () => {
  let dir: string;
  let browser: Browser;
  let page: Page;
  const plan = adaptPlan(LARGE_SITE, { world: WORLD });
  if (!plan.ok) throw new Error(plan.refusal.message);

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "archlang3d-site-"));
    const { chromium } = await import("playwright-core");
    browser = await chromium.launch({ args: SWIFTSHADER_ARGS });
    const file = join(dir, "site.html");
    const script = await bundleViewer(ENTRY);
    writeFileSync(file, `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas><script>${script}</script>`);
    page = await browser.newPage({ viewport: { width: 1320, height: 760 }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(file).href);
    const svg = compile(LARGE_SITE, { world: WORLD }).svg;
    const p = replayPayload(buildMesh(plan.scene), { title: "site", svg, width: 1280, height: 720 });
    await page.evaluate((x) => window.__mountSite(x), p);
  });
  afterAll(async () => {
    await browser?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /** Every surface's points that `state` sees: one colour a surface, and no two alike. Returns how many it saw. */
  async function see(name: string, state: ViewState | null): Promise<number> {
    const all = Object.entries(ON_TOP).flatMap(([id, at]) => at.map(([x, y]) => ({ id, at: [x * 1000, 1, y * 1000] })));
    const colours = await page.evaluate(([s, points]) => window.__coloursFrom(s, points), [
      state,
      all.map((q) => q.at as Vec3),
    ] as const);
    const seen = new Map<string, Set<string>>();
    for (const [i, { id }] of all.entries()) {
      const colour = colours[i];
      if (colour) seen.set(id, (seen.get(id) ?? new Set()).add(colour));
    }
    for (const [id, set] of seen) expect([...set], `${name}: ${id} is one colour`).toHaveLength(1);
    const each = [...seen.values()].flatMap((set) => [...set]);
    expect(new Set(each).size, `${name}: ${[...seen.keys()]} differ`).toBe(each.length);
    return colours.filter(Boolean).length;
  }

  it("from the free camera, all round and at every distance", async () => {
    const target: Vec3 = [100_000, 0, 60_000];
    let points = 0;
    for (const dist of [60_000, 100_000, 170_000, 250_000, 400_000])
      for (const elevation of [30, 60])
        for (const azimuth of [30, 117, 211, 300]) {
          const position = cameraPosition(target, dist, { elevation, azimuth });
          points += await see(`${dist / 1000} m, ${elevation}° up, ${azimuth}°`, {
            camera: "free",
            position,
            target,
            fov: END_FOV,
            storeys: "all",
          });
        }
    expect(points).toBeGreaterThan(500);
  });

  it("walking upstairs, looking out over it", async () => {
    const upstairs = walkBuilding(plan.scene.levels)[1];
    for (const pitch of [-0.05, -0.15]) {
      const pose = upstairs?.place(91_000, 56_000, -Math.PI / 2, pitch);
      if (!pose) throw new Error("nowhere to stand");
      expect(pose.position[1]).toBe(4600);
      expect(await see(`upstairs, pitch ${pitch}`, { camera: "walk", pose, storeys: "all" })).toBeGreaterThan(8);
    }
  });

  it("in the replay's end frame", async () => {
    expect(await see("the end frame", null)).toBe(25);
  });
});
