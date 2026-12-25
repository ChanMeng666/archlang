/**
 * Whether a camera shows a window and a door of Riverside House (card RM9.225, backlog UF.3:
 * "windows/doors show as flat void floating in space"; `npm run check:3d`). The layers before the
 * picture are held by `test/opening-layers.test.ts`; here the last one, in Playwright's Chromium on
 * SwiftShader at fixed cameras, by what each part adds to the frame (`fixtures/opening-seen.ts`),
 * never by looking at a screenshot.
 *
 * The report was not reproduced: from the side the wall faces, the leaf, the frame and the glass
 * each add to the frame; from every camera that shows none of them, something stands in the way
 * (the wall itself, the storey above), and hiding that storey shows them again. Three synthetic
 * faults are told apart, each at its own step:
 * - a piece the mesh lacks: the node list says so before any frame is drawn;
 * - glass that is listed and not drawn: the lists agree, the frame is the frame without it, while
 *   the frame round it still adds its pixels, so the camera does see the place;
 * - no picture at all: `mountReplay` throws without WebGL, whatever the plan.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "@chanmeng666/archlang";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { replayPayload } from "../src/node.js";
import { SWIFTSHADER_ARGS } from "../src/replay/swiftshader.js";
import { REPO, WORLD } from "../test/corpus.js";
import { meshOf } from "../test/opening-layers.js";
import { type FixedView, hostPage, seenFrom, show, without } from "./fixtures/opening-seen.js";

const SOURCE = readFileSync(join(REPO, "examples/showcase/riverside-house.arch"), "utf8");
const LEAF = "L1/door:d_front";
const FRAME = "L1/window:window_1:frame";
const GLASS = "L1/window:window_1:glass";
/** Both stand in the ground storey's north wall (`r_hall.top`, `r_study.top`). */
const NORTH: FixedView = { name: "north", preset: "north" };
const VIEWS: FixedView[] = [
  NORTH,
  // From the other side the house is in the way.
  { name: "south", preset: "south" },
  // The replay's end camera and the Top preset look down on the storey above.
  { name: "iso", preset: "iso" },
  { name: "top", preset: "top" },
  // The storey above hidden: the end camera looks into the ground storey.
  { name: "iso, storey 1", preset: "iso", storeys: 1 },
];

describe("a window and a door in the frame (card RM9.225)", () => {
  let dir = "";
  let browser: Browser;
  let page: Page;
  const { mesh } = meshOf(SOURCE);
  const options = { title: "Riverside House", svg: compile(SOURCE, { world: WORLD }).svg, width: 480, height: 270 };
  const full = replayPayload(mesh, options);

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "archlang3d-seen-"));
    const { chromium } = await import("playwright-core");
    browser = await chromium.launch({ args: SWIFTSHADER_ARGS });
    page = await hostPage(browser, dir);
  });
  afterAll(async () => {
    await browser?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const frameOf = async (p: typeof full, view: FixedView): Promise<string | undefined> => {
    await page.evaluate((x) => window.__host(x, true), p);
    await show(page, view);
    return page.evaluate(() => window.__hosted?.frameHash());
  };

  it("the leaf, the frame and the glass add to the frame from the side their wall faces, and from no camera they are hidden from", async () => {
    const seen = await seenFrom(page, full, [LEAF, FRAME, GLASS], VIEWS);
    const at = (key: string, view: string) => seen[key]?.[view] ?? { pixels: -1, maxDelta: -1 };

    // Measured at 480×270 on Chromium 1243's SwiftShader: the leaf 510 px (widest gap 141), the
    // glass 450 px (58), the frame 44 px (67). The floors leave room for another build's rasteriser.
    expect(at(LEAF, "north").pixels).toBeGreaterThanOrEqual(250);
    expect(at(LEAF, "north").maxDelta).toBeGreaterThanOrEqual(60);
    expect(at(FRAME, "north").pixels).toBeGreaterThanOrEqual(10);
    // The glass is translucent and still reads: it changes what is seen through it by a clear step.
    expect(at(GLASS, "north").pixels).toBeGreaterThanOrEqual(200);
    expect(at(GLASS, "north").maxDelta).toBeGreaterThanOrEqual(30);

    // Having a mesh is not being seen: the same three parts add nothing where the house or the
    // storey above stands between them and the camera.
    for (const key of [LEAF, FRAME, GLASS])
      for (const view of ["south", "iso", "top"])
        expect(at(key, view), `${key} from ${view}`).toEqual({ pixels: 0, maxDelta: 0 });

    // The storey above hidden (measured: the leaf 64 px, the glass 64 px, seen from indoors).
    expect(at(LEAF, "iso, storey 1").pixels).toBeGreaterThanOrEqual(20);
    expect(at(GLASS, "iso, storey 1").pixels).toBeGreaterThanOrEqual(20);
  });

  it("synthetic: a piece the mesh lacks, glass that is listed but not drawn, and no WebGL are three different findings", async () => {
    const whole = await frameOf(full, NORTH);

    // 1. The mesh lost the glass: the replay's node list says so, and the frame agrees with the list.
    const lost = replayPayload({ ...mesh, nodes: mesh.nodes.filter((n) => n.key !== GLASS) }, options);
    expect(full.nodes.some((n) => n.key === GLASS)).toBe(true);
    expect(lost.nodes.some((n) => n.key === GLASS)).toBe(false);
    const gone = await frameOf(lost, NORTH);
    expect(gone).not.toBe(whole);

    // 2. The glass is listed and draws nothing: no list can tell, the frame can. It is the frame of
    //    the mesh without the glass, and the camera does see the place: the frame round it still
    //    adds its pixels there.
    const undrawn = without(full, [GLASS]);
    expect(undrawn.nodes.some((n) => n.key === GLASS)).toBe(true);
    expect(await frameOf(undrawn, NORTH)).toBe(gone);
    const round = await seenFrom(page, undrawn, [GLASS, FRAME], [NORTH]);
    expect(round[GLASS]?.north).toEqual({ pixels: 0, maxDelta: 0 });
    expect(round[FRAME]?.north?.pixels).toBeGreaterThanOrEqual(10);

    // 3. No WebGL: the mount throws before any frame, for this plan as for any other.
    await page.evaluate(() => {
      window.__hosted?.dispose();
      window.__noWebgl = true;
    });
    const failure = await page.evaluate(
      (x) =>
        window.__host(x, true).then(
          () => "mounted",
          (e: Error) => e.message,
        ),
      full,
    );
    expect(failure).toContain("Error creating WebGL context");
    await page.evaluate(() => {
      window.__noWebgl = false;
    });
    expect(await frameOf(full, NORTH), "with WebGL back the same plan draws the same frame").toBe(whole);
  });
});
