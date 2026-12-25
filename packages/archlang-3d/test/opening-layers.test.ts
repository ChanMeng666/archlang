/**
 * A window and a door of Riverside House through the layers before the picture (card RM9.225,
 * backlog UF.3: "windows/doors show as flat void floating in space"; not reproduced). The source,
 * the storey's scene, the Mesh3D and the GLB agree on both, part by part, and a synthetic plan
 * that lacks a piece is told apart at the layer that loses it. Whether a camera shows them is the
 * browser's to say: `e2e/opening-visible.e2e.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KIND_PALETTE } from "../src/materials.js";
import { REPO } from "./corpus.js";
import { meshOf, openingLayers } from "./opening-layers.js";

const SOURCE = readFileSync(join(REPO, "examples/showcase/riverside-house.arch"), "utf8");
/** The study's window, the ground storey's first (`window tilt_turn on r_study.top width 1600`). */
const WINDOW = "window_1";
const WINDOW_LINE = "    window tilt_turn on r_study.top width 1600\n";
/** The front door (`door id=d_front on r_hall.top …`), on the same wall face. */
const DOOR = "d_front";

describe("a window and a door, layer by layer (card RM9.225)", () => {
  it("the source, the scene, the Mesh3D and the GLB agree on Riverside House's window and front door", {
    timeout: 60_000,
  }, async () => {
    expect(SOURCE).toContain(WINDOW_LINE);
    expect(SOURCE).toContain(`door id=${DOOR} on r_hall.top`);
    const { scene, mesh } = meshOf(SOURCE);

    const w = await openingLayers(scene, mesh, 1, WINDOW);
    expect(w.scene).toEqual({ kind: "window", widthMm: 1600, sillMm: 900, headMm: 2100 });
    // The frame round the glass, the glass, and the reveal, sill and board that line the hole.
    expect(w.mesh.map((n) => n.part).sort()).toEqual(["board", "frame", "glass", "reveal", "sill"]);
    for (const n of w.mesh) expect(n.triangles, n.key).toBeGreaterThanOrEqual(12);
    expect(w.glb.sort()).toEqual(w.mesh.map((n) => n.key).sort());
    // The glass is translucent, never clear: a pane with nothing behind it still tints what it covers.
    expect(w.translucent).toEqual({ "window:glass": KIND_PALETTE["window:glass"].alpha });
    expect(KIND_PALETTE["window:glass"].alpha).toBeGreaterThanOrEqual(0.3);
    expect(KIND_PALETTE["window:glass"].alpha).toBeLessThan(1);

    const d = await openingLayers(scene, mesh, 1, DOOR);
    expect(d.scene).toEqual({ kind: "door", widthMm: 1000, sillMm: 0, headMm: 2100 });
    // The leaf (the body), and the lining and casing round it.
    expect(d.mesh.map((n) => n.part).sort()).toEqual(["", "casing", "lining"]);
    for (const n of d.mesh) expect(n.triangles, n.key).toBeGreaterThanOrEqual(12);
    expect(d.glb.sort()).toEqual(d.mesh.map((n) => n.key).sort());
    // A door's leaf is opaque.
    expect(d.translucent).toEqual({});
  });

  it("synthetic: a piece the scene lacks is missed at the scene, and a piece the mesh lost at the mesh", {
    timeout: 60_000,
  }, async () => {
    // The window's line taken out of the plan: no layer has it, the scene before any other.
    const cut = SOURCE.replace(WINDOW_LINE, "");
    expect(cut).not.toBe(SOURCE);
    const without = meshOf(cut);
    // Ids are counted per storey: with its line gone, `window_1` is the next window, the hall's
    // 800 mm one, so the id alone does not say the piece is there.
    const moved = await openingLayers(without.scene, without.mesh, 1, WINDOW);
    expect(moved.scene).toMatchObject({ kind: "window", widthMm: 800 });
    const windows = (s: typeof without.scene) => s.levels[0]?.openings.filter((o) => o.kind === "window").length;
    const { scene, mesh } = meshOf(SOURCE);
    expect(windows(without.scene)).toBe((windows(scene) ?? 0) - 1);
    // The door, on the same wall, is untouched.
    expect(await openingLayers(without.scene, without.mesh, 1, DOOR)).toEqual(
      await openingLayers(scene, mesh, 1, DOOR),
    );

    // The scene has it and the mesh lost the glass: the mesh's list is the first to differ, and the
    // GLB written from that mesh follows it.
    const lost = {
      ...mesh,
      nodes: mesh.nodes.filter((n) => !(n.id === WINDOW && n.level === 1 && n.part === "glass")),
    };
    const l = await openingLayers(scene, lost, 1, WINDOW);
    expect(l.scene).toEqual({ kind: "window", widthMm: 1600, sillMm: 900, headMm: 2100 });
    expect(l.mesh.map((n) => n.part).sort()).toEqual(["board", "frame", "reveal", "sill"]);
    expect(l.glb.sort()).toEqual(l.mesh.map((n) => n.key).sort());
    expect(l.translucent).toEqual({});
  });
});
