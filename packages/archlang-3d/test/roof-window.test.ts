/** A roof window in the mesh (card RM9.282): its hole, frame and pane against the declared slope. */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, drawView, KIND_PALETTE, type Mesh3D, type Pt, type RoofPlane } from "../src/index.js";
import { writeGlb } from "../src/glb.js";
import { checkShells } from "../src/node.js";
import { collectMesh } from "../src/mesh/build.js";
import * as slab from "../src/mesh/slab.js";
import { RoofCuts } from "../src/mesh/roof.js";
import { replayPayload } from "../src/replay/payload.js";
import { sectionView } from "../src/section/view.js";
import { area, facing } from "./probe.js";
import { measureRoof } from "./roof-opening-probe.js";

/**
 * A dormer's sides, a slab's sloping edge and roof windows are drawn (card RM9.453), and a view with too many sloping
 * parts for that is drawn without them and says so. `plain.on` takes that path for a small plan.
 */
const plain = vi.hoisted(() => ({ on: false }));
vi.mock("../src/section/view.js", async (original) => {
  const real = await original<typeof import("../src/section/view.js")>();
  return {
    ...real,
    withDetails: (of: Parameters<typeof real.withDetails>[0]) => (plain.on ? undefined : real.withDetails(of)),
  };
});
afterEach(() => {
  plain.on = false;
});

const MM = 1000;
const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/roofs/window-${name}.arch`, import.meta.url), "utf8");
const without = (source: string): string => source.replace(/^ *roof_window .*$/gm, "");
const nodesOf = (m: Mesh3D, part: string) => m.nodes.filter((n) => n.kind === "roof" && n.part === part);

function built(source: string) {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  for (const n of mesh.nodes) for (const s of n.shells) expect(s.positions.every(Number.isInteger), n.key).toBe(true);
  return { scene: r.scene, mesh };
}

/** The plane through three of its own corners, worked out here rather than read from the mesh. */
function slope({ ring, z }: RoofPlane) {
  const [a, b] = [ring[0] as Pt, ring[1] as Pt];
  const k = ring.findIndex((p) => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) > 1e9);
  const c = ring[k] as Pt;
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], (z[1] as number) - (z[0] as number)];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], (z[k] as number) - (z[0] as number)];
  const det = ux * vy - uy * vx;
  const [gx, gy] = [(uz * vy - vz * uy) / det, (ux * vz - vx * uz) / det];
  return { pitch: Math.hypot(gx, gy), at: (p: Pt) => (z[0] as number) + gx * (p[0] - a[0]) + gy * (p[1] - a[1]) };
}

describe("roof windows in the built roof", () => {
  for (const name of ["gable", "hip", "mono", "rotated"])
    it(`opens the slope at the declared corners: ${name}`, () => {
      const source = fixture(name);
      const { scene, mesh } = built(source);
      const plain = built(without(source));
      let holes = 0;
      let seen = 0;
      for (const lv of scene.levels)
        for (const w of lv.roofWindows ?? []) {
          seen++;
          const roof = lv.roofs.find((r) => r.id === w.roof);
          const plane = slope(roof?.planes?.[w.plane] as RoofPlane);
          holes += area(w.footprint as Pt[]);
          const slab = mesh.nodes.find((n) => n.key === `L${lv.level}/roof:${w.roof}:plane-${w.plane}`);
          const frame = nodesOf(mesh, "frame").find((n) => n.id === w.id);
          const glass = nodesOf(mesh, "glass").find((n) => n.id === w.id);
          for (const n of [slab, frame])
            for (const corner of w.footprint) {
              // Each corner is a vertex of the slab and of the frame, at the slope and 150 mm under it.
              const ys = (n?.shells ?? []).flatMap((s) =>
                s.positions.flatMap((x, i) =>
                  i % 3 === 0 && x === corner[0] && s.positions[i + 2] === corner[1]
                    ? [s.positions[i + 1] as number]
                    : [],
                ),
              );
              const top = lv.elevation + plane.at(corner);
              expect(Math.abs(Math.max(...ys) - top), `${n?.key} top`).toBeLessThanOrEqual(2);
              expect(Math.abs(Math.min(...ys) - (top - 150 * MM)), `${n?.key} foot`).toBeLessThanOrEqual(2);
            }
          // The pane's plan area is the window's less 40 mm of frame a side, measured in the slope.
          const [width, length] = (new RegExp(`id=${w.id} .*width (\\d+) length (\\d+)`).exec(source) ?? [])
            .slice(1)
            .map(Number) as [number, number];
          const pane = (glass?.shells ?? [])
            .flatMap((s) => facing(s, true))
            .reduce((s, f) => s + Math.abs(area(f.plan)), 0);
          expect(pane / 1e6).toBeCloseTo(((width - 80) * (length - 80)) / Math.hypot(1, plane.pitch), -2);
          for (const s of glass?.shells ?? [])
            for (let i = 0; i < s.positions.length; i += 3) {
              const p: Pt = [s.positions[i] as number, s.positions[i + 2] as number];
              const under = lv.elevation + plane.at(p) - (s.positions[i + 1] as number);
              expect(Math.min(Math.abs(under), Math.abs(under - 16 * MM))).toBeLessThanOrEqual(2);
            }
        }
      expect(seen).toBeGreaterThan(0);
      const roofOnly = (m: Mesh3D): Mesh3D => ({ ...m, nodes: m.nodes.filter((n) => n.extras.element === undefined) });
      const lost = measureRoof(roofOnly(plain.mesh)).area - measureRoof(roofOnly(mesh)).area;
      expect(lost).toBeCloseTo(Math.abs(holes) / 1e6, 1);
      // Nothing but the roof changes.
      const rest = (m: Mesh3D) => m.nodes.filter((n) => n.kind !== "roof");
      expect(rest(mesh)).toEqual(rest(plain.mesh));
    });

  it("builds windows that touch, and that reach the ridge or the eaves boards", () => {
    const next = (at: string) =>
      fixture("mono").replace(/}\s*$/, `roof_window id=next at (${at}) width 1000 length 1600 roof roof_1\n}`);
    const moved = (y: number) => fixture("gable").replace("2800,1900", `2800,${y}`);
    // The mono window is x 3700..4700, y 2900..3700; a window is 1000 × 800 in plan at 60°.
    for (const [source, open] of [
      [next("5200,3500"), 1.6e6],
      [moved(3600), 1.6e6],
      [moved(400), 1.6e6],
    ] as const) {
      const slab = (m: Mesh3D) =>
        measureRoof({ ...m, nodes: m.nodes.filter((n) => n.extras.element === undefined) }).area;
      const { mesh } = built(source);
      expect(slab(built(without(source).replace(/roof_window .*$/gm, "")).mesh) - slab(mesh)).toBeCloseTo(open, -1);
      expect(nodesOf(mesh, "glass")).toHaveLength(2);
    }
  });

  it("omits the later pane for any real corner overlap, in either order (RM9.644)", () => {
    for (const d of [0, 0.001, 1, 10, 10.001]) {
      for (const reverse of [false, true]) {
        const windows = [
          "roof_window id=a at (1000,1000) width 1000 length 1600",
          `roof_window id=b at (${2000 - d},${1800 - d}) width 1000 length 1600`,
        ];
        if (reverse) windows.reverse();
        const { mesh } = built(`plan "R" {
          wall exterior thickness 200 { (1000,3000) (3000,3000) }
          roof polygon (0,0) (4000,0) (4000,4000) (0,4000) rise up pitch 60 eaves 2800
          ${windows.join("\n")}
        }`);
        const [first, later] = reverse ? ["b", "a"] : ["a", "b"];
        for (const part of ["frame", "glass"])
          expect(nodesOf(mesh, part).map((n) => n.id)).toEqual(d ? [first] : ["a", "b"]);
        const roof = { ...mesh, nodes: mesh.nodes.filter((n) => !n.extras.element) };
        expect(measureRoof(roof).area).toBeCloseTo(4000 ** 2 - 1000 * 800 * (d ? 1 : 2), 1);
        expect(omitted(mesh)).toEqual(d ? [[later, { omitted: `overlaps roof window ${first}` }]] : []);
      }
    }
  });

  it("hides with the roof, and says what is a default", () => {
    const { mesh } = built(fixture("gable"));
    const parts = mesh.nodes.filter((n) => n.extras.element === "roof_window");
    expect(parts.map((n) => n.key).sort()).toEqual([
      "L1/roof:northLight:frame",
      "L1/roof:northLight:glass",
      "L1/roof:southLight:frame",
      "L1/roof:southLight:glass",
    ]);
    expect(parts.every((n) => n.hidden && n.extras.roof === "roof_1")).toBe(true);
    expect(mesh.assumptions.filter((a) => a.kind === "roof_window").map((a) => a.rule)).toEqual([
      "roof-window-frame-default",
    ]);
  });

  it("gives the replay the frame with the roofs and never the glass", () => {
    const { mesh } = built(fixture("gable"));
    const p = replayPayload(mesh, { title: "t", svg: '<svg viewBox="0 0 1 1"></svg>' });
    expect(p.nodes.some((n) => n.kind === "roof")).toBe(false);
    const parts = (p.roofs ?? []).map((n) => n.part);
    expect(parts.filter((x) => x === "frame")).toHaveLength(2);
    expect(parts).not.toContain("glass");
  });

  it("writes the frame in bronze and the pane in glass", async () => {
    const { mesh } = built(fixture("mono"));
    const bytes = await writeGlb(mesh);
    const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)));
    const names = json.materials.map((m: { name: string }) => m.name);
    expect(names).toEqual(expect.arrayContaining(["roof", "roof:frame", "roof:glass"]));
    expect(json.materials.find((m: { name: string }) => m.name === "roof:glass").alphaMode).toBe("BLEND");
    expect(KIND_PALETTE["roof:frame"]).toBe(KIND_PALETTE["window:frame"]);
  });

  it("keeps the hole when a chimney opens the same roof", () => {
    const flue =
      "wall id=ch partition thickness 120 height 9000 { (6000,1500) (6600,1500) (6600,2000) (6000,2000) close }\n}";
    const { mesh } = built(fixture("gable").replace(/}\s*$/, flue));
    expect(mesh.assumptions.some((a) => a.rule === "roof-opened-for-chimney")).toBe(true);
    const roof = measureRoof({ ...mesh, nodes: mesh.nodes.filter((n) => n.extras.element === undefined) });
    expect(roof.hit(2800, 1900)).toBeUndefined();
    expect(roof.hit(6300, 1750)).toBeUndefined();
    expect(roof.hit(5000, 1900)).toBeDefined();
    expect(nodesOf(mesh, "frame")).toHaveLength(2);
  });

  it("builds the first of two windows that overlap, and ledgers the other", () => {
    const { mesh } = built(
      fixture("mono").replace(/}\s*$/, "roof_window id=next at (4900,3300) width 1000 length 1600 roof roof_1\n}"),
    );
    expect(nodesOf(mesh, "frame").map((n) => n.id)).toEqual(["light"]);
    expect(mesh.assumptions.filter((a) => a.rule === "roof-window-omitted")).toMatchObject([
      { id: "next", value: { omitted: "overlaps roof window light" } },
    ]);
  });

  it("gives way to a chimney that passes through it", () => {
    const flue =
      "wall id=ch partition thickness 120 height 9000 { (3000,1600) (3600,1600) (3600,2100) (3000,2100) close }\n}";
    const source = fixture("gable").replace(/}\s*$/, flue);
    const { mesh } = built(source);
    expect(nodesOf(mesh, "frame").map((n) => n.id)).toEqual(["southLight"]);
    expect(nodesOf(mesh, "glass").map((n) => n.id)).toEqual(["southLight"]);
    expect(mesh.assumptions.filter((a) => a.rule === "roof-window-omitted")).toMatchObject([
      { id: "northLight", value: { omitted: "a chimney passes through it" } },
    ]);
    // The slope the window took and the chimney does not is roof again.
    const slope = (m: Mesh3D) => m.nodes.filter((n) => n.kind === "roof" && n.extras.element === undefined);
    expect(slope(mesh)).toEqual(slope(built(source.replace(/^ *roof_window id=northLight.*$/m, "")).mesh));
  });

  // Card RM9.440: what a window gives way to, and what comes back when it does.
  const omitted = (m: Mesh3D) =>
    m.assumptions.filter((a) => a.rule === "roof-window-omitted").map((a) => [a.id, a.value]);
  const frames = (m: Mesh3D) => m.assumptions.filter((a) => a.rule === "roof-window-frame-default").length;
  const roofs = (m: Mesh3D) => m.nodes.filter((n) => n.kind === "roof");
  /** A stack of two flights' width round (x, y), its walls `t` thick and `height` high. */
  const stack = (x: number, y: number, height: number, t = 120) =>
    `wall id=ch partition thickness ${t} height ${height} { (${x - 300},${y - 250}) (${x + 300},${y - 250}) (${x + 300},${y + 250}) (${x - 300},${y + 250}) close }\n`;
  const more = (source: string, lines: string) => source.replace(/}\s*$/, `${lines}}`);
  const lessWindow = (source: string, id: string) => source.replace(new RegExp(`^ *roof_window id=${id} .*$`, "m"), "");

  it("gives way to a chimney that stands in it and does not open the roof", () => {
    // The underside there climbs from 5100 to 6180 mm: a stack that ends between comes into the hole, and no further.
    for (const [x, y, id, stays] of [
      [2800, 1900, "northLight", "southLight"],
      [8700, 6100, "southLight", "northLight"],
    ] as const)
      for (const t of [80, 120, 200]) {
        const source = more(fixture("gable"), stack(x, y, 5500, t));
        const { mesh } = built(source);
        expect(mesh.assumptions.some((a) => a.rule === "roof-chimney-closed")).toBe(true);
        expect(omitted(mesh), `${id}, ${t}`).toEqual([[id, { omitted: "a chimney stands in it" }]]);
        expect(nodesOf(mesh, "frame").map((n) => n.id)).toEqual([stays]);
        expect(roofs(mesh)).toEqual(roofs(built(lessWindow(source, id)).mesh));
      }
    // One that ends under the slope there leaves the window.
    const low = built(more(fixture("gable"), stack(2800, 1900, 4900))).mesh;
    expect(omitted(low)).toEqual([]);
    expect(roofs(low)).toEqual(roofs(built(fixture("gable")).mesh));
  });

  it("pays for the flue coverage and window cut before testing the stack top (RM9.499)", () => {
    const src = more(fixture("gable"), stack(2800, 1900, 5500));
    const r = adaptPlan(src);
    if (!r.ok) throw new Error(r.refusal.message);
    const ring = r.scene.levels[0]!.roofs[0]!.ring;
    const coverage = vi.spyOn(slab, "coveredBy");
    const shared = vi.spyOn(RoofCuts.prototype, "shared");
    const split = vi.spyOn(RoofCuts.prototype, "divide");
    try {
      const m = buildMesh(r.scene);
      expect(coverage.mock.calls.some(([p, , pay]) => p === ring && !!pay)).toBe(true);
      // The north light meets the stack. The distant south light never needs an exact overlap check.
      const againstStack = shared.mock.calls.filter(([, q]) => q.outer.some(([x]) => x === 2440 * MM));
      expect(againstStack.some(([p]) => p.outer.some(([x]) => x === 2300 * MM))).toBe(true);
      expect(againstStack.some(([p]) => p.outer.some(([x]) => x === 8200 * MM))).toBe(false);
      expect(
        split.mock.calls.some(
          ([p, holes]) =>
            holes.length === 1 &&
            p.outer.length === 4 &&
            p.outer.some(([x]) => x === 2300 * MM) &&
            holes[0]!.outer.some(([x]) => x === 2440 * MM),
        ),
      ).toBe(true);
      expect(omitted(m)).toEqual([["northLight", { omitted: "a chimney stands in it" }]]);
    } finally {
      coverage.mockRestore();
      shared.mockRestore();
      split.mockRestore();
    }
  });

  it("says so where the roof with a closed chimney in its window cannot be built again", () => {
    const source = more(fixture("gable"), stack(2800, 1900, 5500));
    const r = adaptPlan(source);
    if (!r.ok) throw new Error(r.refusal.message);
    const real = RoofCuts.prototype.charge;
    let kept = 0;
    let calls = 0;
    const counting = vi.spyOn(RoofCuts.prototype, "charge").mockImplementation(function (this: RoofCuts, n) {
      calls++;
      return real.call(this, n);
    });
    buildMesh(r.scene);
    const all = calls;
    for (let stop = 1; stop <= all; stop += Math.max(1, Math.floor(all / 150))) {
      calls = 0;
      counting.mockImplementation(function (this: RoofCuts, n) {
        return ++calls <= stop ? real.call(this, n) : real.call(this, Number.POSITIVE_INFINITY);
      });
      const mesh = buildMesh(r.scene);
      const rows = mesh.assumptions.filter((a) => a.rule === "roof-chimney-cut-unresolved");
      if (rows.length) {
        kept++;
        expect(nodesOf(mesh, "glass").map((n) => n.id)).toContain("northLight");
        expect(rows).toMatchObject([{ id: "roof_1", value: { wall: "ch" } }]);
      }
    }
    counting.mockRestore();
    expect(kept).toBeGreaterThan(0);
  }, 30_000);

  it("keeps no default frame when no window is left", () => {
    const one = lessWindow(fixture("gable"), "southLight");
    expect(frames(built(one).mesh)).toBe(1);
    for (const height of [5500, 9000]) expect(frames(built(more(one, stack(2800, 1900, height))).mesh)).toBe(0);
    expect(frames(built(more(fixture("gable"), stack(2800, 1900, 9000))).mesh)).toBe(1);
  });

  it("brings back a window that overlapped only one that went, as if that one were not written", () => {
    const next = (id: string, x: number) => `roof_window id=${id} at (${x},1900) width 1000 length 1600 roof roof_1\n`;
    for (const height of [5500, 9000]) {
      const source = more(fixture("gable"), next("b", 3500) + next("c", 4300) + stack(2600, 1900, height));
      const { mesh } = built(source);
      expect(omitted(built(more(fixture("gable"), next("b", 3500) + next("c", 4300))).mesh)).toEqual([
        ["b", { omitted: "overlaps roof window northLight" }],
      ]);
      const alone = built(lessWindow(source, "northLight")).mesh;
      expect(roofs(mesh)).toEqual(roofs(alone));
      expect(nodesOf(mesh, "glass").map((n) => n.id)).toEqual(["b", "southLight"]);
      expect(new Map(omitted(mesh) as Array<[string, unknown]>)).toEqual(
        new Map<string, unknown>([
          ["northLight", { omitted: height > 5500 ? "a chimney passes through it" : "a chimney stands in it" }],
          ["c", { omitted: "overlaps roof window b" }],
        ]),
      );
      // One the chimney meets too does not come back, and says the chimney is why.
      const both = built(more(fixture("gable"), next("b", 3200) + stack(2900, 1900, height))).mesh;
      expect(nodesOf(both, "glass").map((n) => n.id)).toEqual(["southLight"]);
      expect(omitted(both).map(([id]) => id)).toEqual(["b", "northLight"]);
      expect(omitted(both)[0]?.[1]).toEqual(omitted(both)[1]?.[1]);
    }
  });

  it("separates a rotated shared edge from a 0.01 mm overlap", () => {
    for (const [centre, length, overlap] of [
      ["2860,4520", 1600, false],
      // Centres differ by exactly 1000 mm along (0.8, 0.6). With unequal
      // lengths the rounded seam endpoints project 0.6 µm into the neighbour.
      ["2860,4520", 1400.003, false],
      ["2859.992,4519.994", 1400.003, true],
      ["2859.992,4519.994", 1600, true],
    ] as const) {
      const { mesh } = built(
        more(fixture("rotated"), `roof_window id=b at (${centre}) width 1000 length ${length} roof roof_1\n`),
      );
      for (const part of ["frame", "glass"])
        expect(nodesOf(mesh, part).map((n) => n.id)).toEqual(overlap ? ["light"] : ["b", "light"]);
      expect(omitted(mesh)).toEqual(overlap ? [["b", { omitted: "overlaps roof window light" }]] : []);
    }
  });

  it("applies the same 1 mm corner test when a chimney displaces the first window", () => {
    const source = more(
      fixture("gable"),
      `roof_window id=b at (3500,1900) width 1000 length 1600 roof roof_1
       roof_window id=c at (4499,2699) width 1000 length 1600 roof roof_1
       ${stack(2600, 1900, 9000)}`,
    );
    const { mesh } = built(source);
    expect(nodesOf(mesh, "glass").map((n) => n.id)).toEqual(["b", "southLight"]);
    expect(omitted(mesh)).toContainEqual(["c", { omitted: "overlaps roof window b" }]);
    expect(roofs(mesh)).toEqual(roofs(built(lessWindow(source, "northLight")).mesh));
  });

  it("leaves the roof whole and names every window where the cut is past its limit", () => {
    const of = (n: number) => `plan "Many" { units mm
      wall id=shell exterior thickness 200 { (500,500) (61500,500) (61500,14500) (500,14500) close }
      roof polygon (0,0) (62000,0) (62000,15000) (0,15000) rise up pitch 30 eaves 2500
      ${Array.from({ length: n }, (_, i) => `roof_window id=w${i} at (${1000 + (i % 75) * 800},${1000 + Math.floor(i / 75) * 1100}) width 500 length 700 roof roof_1`).join("\n")}
    }`;
    const { mesh } = built(of(750));
    expect(roofs(mesh)).toEqual(roofs(built(of(0)).mesh));
    expect(omitted(mesh)).toEqual(
      Array.from({ length: 750 }, (_, i) => [`w${i}`, { omitted: "the roof could not be cut there" }]),
    );
    expect(frames(mesh)).toBe(0);
  }, 30_000);

  it("names a window that came back in what a section leaves out", () => {
    const source = more(
      fixture("gable"),
      `roof_window id=b at (3500,1900) width 1000 length 1600 roof roof_1\n${stack(2600, 1900, 9000)}`,
    );
    const left = (src: string) => {
      const r = adaptPlan(src);
      if (!r.ok) throw new Error(r.refusal.message);
      const { leftOut } = collectMesh(r.scene);
      return leftOut
        .filter((l) => l.kind === "roof")
        .map((l) => l.key)
        .sort();
    };
    expect(left(source)).toEqual(left(lessWindow(source, "northLight")));
  });

  it("leaves the roof closed where the frame leaves no glass", () => {
    const small = fixture("mono").replace(/width \d+ length \d+/, "width 80 length 900");
    const { mesh } = built(small);
    expect(mesh.nodes.filter((n) => n.kind === "roof")).toEqual(
      built(without(small)).mesh.nodes.filter((n) => n.kind === "roof"),
    );
    expect(mesh.assumptions.find((a) => a.rule === "roof-window-omitted")?.value).toEqual({
      omitted: "no glass between the frame's members",
    });
  });

  it("is counted on the sheet of every section and elevation, one the mesh cannot build too", () => {
    const notes = (source: string, side: "top" | "bottom" | "left" | "right"): string[] => {
      const r = drawView(source, { kind: "elevation", side });
      if (!r.ok) throw new Error(r.refusal.message);
      for (const n of r.notes) expect(r.svg).toContain(n.zh);
      return r.notes.filter((n) => /roof window|天窗/.test(n.en + n.zh)).flatMap((n) => [n.zh, n.en]);
    };
    const said = (n: number): string[] => [`未画天窗（${n} 个）。`, `Not drawn: roof windows (${n}).`];
    // Those built are drawn, and only the one the mesh cannot build is said (card RM9.453).
    for (const side of ["top", "bottom", "left", "right"] as const)
      for (const name of ["gable", "mono"]) expect(notes(fixture(name), side)).toEqual([]);
    const small = fixture("mono").replace(/width \d+ length \d+/, "width 80 length 900");
    expect(notes(small, "bottom")).toEqual(said(1));
    plain.on = true;
    for (const side of ["top", "bottom", "left", "right"] as const) {
      expect(notes(fixture("gable"), side)).toEqual(said(2));
      expect(notes(fixture("mono"), side)).toEqual(said(1));
      expect(notes(without(fixture("gable")), side)).toEqual([]);
    }
    expect(notes(small, "bottom")).toEqual(said(1));
    // One marked for demolition is not there to be missed: a sentence of its own says so, and the others are counted.
    const OUT = ["未画待拆除的天窗。", "Not drawn: roof windows to be demolished."];
    const gone = fixture("gable").replace("status new", "status demolish");
    expect(notes(gone, "bottom")).toEqual([...said(1), ...OUT]);
    expect(notes(gone.replace(/(roof_window id=northLight .*)$/m, "$1 status demolish"), "bottom")).toEqual(OUT);
    // Every storey's: two on the lower one, one on the upper.
    const body = (id: string, more = ""): string => `
      wall id=${id} exterior thickness 200 { (500,500) (11500,500) (11500,7500) (500,7500) close }
      roof polygon (0,0) (12000,0) (12000,8000) (0,8000) ridge x pitch 30 eaves 2500
      roof_window id=w at (2800,1900) width 1000 length 1600
      ${more}`;
    const storeys = `plan "Two" { units mm
      level 1 "G" height 5200 { ${body("a", "roof_window id=v at (5800,1900) width 1000 length 1600")} }
      level 2 "U" height 2600 { ${body("b")} }
    }`;
    expect(notes(storeys, "bottom")).toEqual(said(3));
    const cut = fixture("gable").replace("units mm", "units mm\n  section A (4000,-1000)->(4000,9000) look east");
    const r = drawView(cut, { kind: "section" });
    expect(r.ok && r.notes.map((n) => n.en)).toContain("Not drawn: roof windows (2).");
  }, 60_000);

  it("is named once in what a section leaves out", () => {
    const r = adaptPlan(fixture("gable"));
    if (!r.ok) throw new Error(r.refusal.message);
    const view = sectionView(collectMesh(r.scene), { kind: "section", look: "up", at: 4000 * MM });
    const rows = view.assumptions.filter((a) => a.rule === "section-omits-roof-window");
    expect(rows.map((a) => a.id)).toEqual(["northLight", "southLight"]);
    expect(view.assumptions.some((a) => a.rule === "section-glass-opaque")).toBe(false);
  });
});
