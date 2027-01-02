/**
 * T0 furniture, visual-assets cards V1–V3, V5–V7: the shape primitives (V2) one by one — every
 * shell closed, outward-wound, integer micrometres, its extents the box asked for — then every
 * generator over a sweep of sizes: fitted exactly to its footprint, as tall as its ledgered
 * height (a wall-hung one from its mount), mirror-symmetric across its width unless the piece is
 * handed at that size (then built reflected when the plan reflects it), its material slots its
 * family's row (V1). Then the catalogue's names: every word of a built family's core row is
 * registered, every family of the batches is built, and since V7 no catalogued family is a grey
 * box. The palette both renderers read is checked last.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as core from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { THEMES } from "../src/materials.js";
import { mirroredIds } from "../src/adapter/adapt.js";
import {
  adaptPlan,
  assetFor,
  buildMesh,
  FINISH_PALETTE,
  finishColour,
  type Furniture,
  handedAt,
  KIND_PALETTE,
  linearRgb,
  MATERIAL_SLOTS,
  PALETTE,
  type Part,
  partShell,
  sectionRing,
  type Shell,
  slotColour,
  slotGroups,
  T0_FAMILIES,
  T0_HANDED,
  T0_HEIGHT_MM,
  T0_HUNG_FROM_TOP,
  T0_MATERIALS,
  T0_MOUNT_MM,
  t0LocalParts,
  t0Shells,
  validateScene3D,
} from "../src/index.js";
import { pair } from "../src/mesh/t0-kit.js";
import { openEdges, signedVolume } from "../src/node.js";
import { EXAMPLE_FILES, WORLD } from "./corpus.js";
import { facing, heightAt, inside, type V3 } from "./probe.js";

/** [min, max] of a shell's x, y and z, µm. */
function extents(s: Shell): [[number, number], [number, number], [number, number]] {
  const out: Array<[number, number]> = [
    [Infinity, -Infinity],
    [Infinity, -Infinity],
    [Infinity, -Infinity],
  ];
  for (let i = 0; i < s.positions.length; i++) {
    const e = out[i % 3] as [number, number];
    const v = s.positions[i] as number;
    e[0] = Math.min(e[0], v);
    e[1] = Math.max(e[1], v);
  }
  return out as [[number, number], [number, number], [number, number]];
}

/** The shell is closed, outward-wound and integer, and spans exactly `p`'s box. */
function expectSound(s: Shell | null, p: Part, what: string): asserts s is Shell {
  expect(s, what).not.toBeNull();
  if (!s) return;
  expect(openEdges(s), `${what}: open edges`).toBe(0);
  expect(signedVolume(s), `${what}: outward`).toBeGreaterThan(0);
  expect(
    s.positions.every((v) => Number.isInteger(v)),
    `${what}: integer µm`,
  ).toBe(true);
  const um = (v: number) => (v < 0 ? -Math.round(-v * 1000) : Math.round(v * 1000)) || 0;
  expect(
    s.positions.some((v) => Object.is(v, -0)),
    `${what}: no −0`,
  ).toBe(false);
  expect(extents(s), `${what}: extents`).toEqual([
    [um(p.x0), um(p.x1)],
    [um(p.y0), um(p.y1)],
    [um(p.z0), um(p.z1)],
  ]);
}

describe("V2 shape primitives", () => {
  const box: Part = { x0: -300, x1: 500, z0: -200, z1: 250, y0: 100, y1: 400 };
  const cases: Array<[string, Partial<Part>]> = [
    ["a box", {}],
    ["an ellipse", { round: true }],
    ["rounded corners", { radius: 60 }],
    ["rounded corners at full radius (a stadium)", { radius: 1000 }],
    [
      "a profile",
      {
        profile: [
          [0, 0],
          [1, 0],
          [0.7, 1],
          [0.2, 0.8],
        ],
      },
    ],
    ["a plate with a hole", { holes: [{ x0: -100, x1: 300, z0: -100, z1: 100, radius: 30 }] }],
    ["a ring", { round: true, holes: [{ x0: -100, x1: 300, z0: -100, z1: 100, round: true }] }],
  ];
  for (const axis of [undefined, "x", "z"] as const) {
    for (const [name, more] of cases) {
      if (axis && more.holes) continue;
      it(`${name}, ${axis ? `extruded along ${axis}` : "extruded up"}: closed, outward, integer, its box`, () => {
        const p: Part = { ...box, ...more, ...(axis ? { axis } : {}) };
        expectSound(partShell(p), p, `${name} ${axis ?? "y"}`);
      });
    }
  }

  it("rounds a corner with four quarter-arc steps from the exact table, and repeats no point", () => {
    const r = sectionRing(0, 1, 0, 1, { radius: 0.5 });
    // A circle of radius 0.5 mm: 16 distinct points (the four arcs share their end points).
    expect(r.length).toBe(16);
    expect(new Set(r.map((p) => p.join())).size).toBe(16);
    // The 45° point of the first quarter: centre + r·√½, rounded to the micrometre.
    expect(r).toContainEqual([
      Math.round((0.5 + 0.5 * Math.SQRT1_2) * 1000),
      Math.round((0.5 + 0.5 * Math.SQRT1_2) * 1000),
    ]);
    const rr = sectionRing(0, 2, 0, 1, { radius: 0.2 });
    expect(rr.length).toBe(20);
  });

  it("builds nothing for an empty or inverted box, and no ring for an inverted section", () => {
    expect(partShell({ ...box, x0: 500, x1: -300 })).toBeNull();
    expect(partShell({ ...box, y0: 400, y1: 400 })).toBeNull();
    expect(partShell({ ...box, z0: 250, z1: -200, axis: "x", radius: 30 })).toBeNull();
    expect(sectionRing(10, 0, 0, 10, { radius: 5 })).toEqual([]);
    expect(sectionRing(0, 10, 10, 10)).toEqual([]);
  });

  it("builds a part whole when a hole is inverted or touches its outline, and counts the holes left out", () => {
    const n = { holes: 0 };
    const inverted = { ...box, holes: [{ x0: 100, x1: -100, z0: -50, z1: 50 }] };
    expectSound(partShell(inverted, n), inverted, "inverted hole");
    expect(n.holes).toBe(1);
    const touching = {
      ...box,
      holes: [
        { x0: -300, x1: 0, z0: -50, z1: 50 },
        { x0: 100, x1: 200, z0: -50, z1: 50 },
      ],
    };
    expectSound(partShell(touching, n), touching, "touching hole");
    expect(n.holes).toBe(3);
    const ok = { ...box, holes: [{ x0: -100, x1: 100, z0: -50, z1: 50 }] };
    expectSound(partShell(ok, n), ok, "a hole that fits");
    expect(n.holes).toBe(3);
  });

  it("refuses holes on a sideways part and a profile point off its box, as programming errors", () => {
    expect(() => partShell({ ...box, axis: "x", holes: [{ x0: 0, x1: 10, z0: 0, z1: 10 }] })).toThrow(/sideways/);
    expect(() =>
      sectionRing(0, 1, 0, 1, {
        profile: [
          [0, 0],
          [1.2, 0],
          [0, 1],
        ],
      }),
    ).toThrow(RangeError);
  });

  it("carries the part's slot on its shell, and none for body", () => {
    expect(partShell({ ...box, mat: "wood" })?.slot).toBe("wood");
    expect(partShell({ ...box, mat: "body" })).not.toHaveProperty("slot");
    expect(partShell(box)).not.toHaveProperty("slot");
  });

  // Product-roadmap RM8.6 (backlog VA.1): a dome is one lofted shell, its rings joined by sloping
  // quads, where it was a stack of round tiers whose silhouette stepped.
  const LOFT = [
    [0.3, 0.8],
    [0.6, 1],
    [1, 0.4],
  ] as const;
  it("lofts a part: one closed shell through its rings, flat only at its bottom and its top", () => {
    for (const shape of [{ round: true }, { radius: 60 }, {}]) {
      const p: Part = { ...box, ...shape, loft: LOFT };
      const s = partShell(p);
      expectSound(s, p, `loft ${JSON.stringify(shape)}`);
      const ys = [...new Set(s.positions.filter((_, i) => i % 3 === 1))].sort((a, b) => a - b);
      expect(ys).toEqual([100_000, 190_000, 280_000, 400_000]);
      // No horizontal face but the two caps: the silhouette slopes ring to ring, never steps.
      for (let t = 0; t < s.indices.length; t += 3) {
        const y = [0, 1, 2].map((k) => s.positions[3 * (s.indices[t + k] as number) + 1]);
        if (y[0] === y[1] && y[1] === y[2]) expect([100_000, 400_000], `flat at ${y[0]}`).toContain(y[0]);
      }
    }
    expect(() => partShell({ ...box, axis: "x", loft: LOFT })).toThrow(/lofted/);
  });

  it("builds every dome of the crowns, mounds and bean bag as one lofted part (backlog VA.1)", () => {
    for (const family of ["tree", "plant", "shrub", "bean_bag"]) {
      const parts = t0LocalParts(family, 900, 900) ?? [];
      const foliage = parts.filter((p) => p.mat === "foliage" || p.mat === "fabric");
      expect(foliage.length, family).toBeGreaterThan(0);
      expect(
        foliage.every((p) => p.loft !== undefined),
        family,
      ).toBe(true);
    }
    // The conifer keeps its sixteen narrowing tiers: whorls of branches, a look of its own (RM8.6).
    expect((t0LocalParts("conifer", 900, 900) ?? []).filter((p) => p.mat === "foliage").length).toBe(16);
  });
});

describe("RM8.11 sections and lofts", () => {
  const box: Part = { x0: -320, x1: 320, z0: -160, z1: 160, y0: 50, y1: 250 };

  function sound(p: Part) {
    const dropped = { holes: 0 };
    const shell = partShell(p, dropped);
    expectSound(shell, p, JSON.stringify(p));
    expect(dropped.holes).toBe(0);
    return shell;
  }

  function vertices(shell: Shell, reflect = false) {
    const points: string[] = [];
    for (let i = 0; i < shell.positions.length; i += 3) {
      const [x, y, z] = shell.positions.slice(i, i + 3);
      points.push([reflect ? -(x as number) : x, y, z].join());
    }
    return points.sort();
  }

  function symmetric(p: Part) {
    const s = sound(p);
    expect(vertices(s)).toEqual(vertices(s, true));
    return s;
  }

  for (const squareness of [4, 6] as const) {
    it(`samples the n=${squareness} superellipse on the 1/64 grid and spans each extrusion axis`, () => {
      const ring = sectionRing(-32, 32, -32, 32, { squareness });
      const d = squareness === 4 ? 27_000 : 29_000;
      expect(ring).toHaveLength(16);
      expect(ring).toContainEqual([d, d]);
      for (const [u, v] of ring) {
        expect(Number.isInteger(u / 1000) && Number.isInteger(v / 1000)).toBe(true);
        expect(ring).toContainEqual([-v || 0, u]);
        expect(ring).toContainEqual([-u || 0, v]);
      }
      for (const axis of [undefined, "x", "z"] as const) {
        const s = symmetric({ ...box, squareness, axis });
        expect(s.positions).toHaveLength(2 * 16 * 3);
      }
    });

    it(`cuts a through hole with the n=${squareness} section`, () => {
      const hole = { x0: -160, x1: 160, z0: -80, z1: 80, squareness };
      const s = symmetric({ ...box, holes: [hole] });
      const points = vertices(s);
      for (const [x, z] of sectionRing(-160, 160, -80, 80, hole)) {
        for (const y of [50_000, 250_000]) expect(points).toContain([x, y, z].join());
      }
    });
  }

  it("tapers directly from the full section to just the specified top", () => {
    const s = symmetric({ ...box, loft: [{ width: 0.5 }] });
    expect(s.positions).toHaveLength(8 * 3);
    expect(extents({ ...s, positions: s.positions.slice(12) })).toEqual([
      [-160_000, 160_000],
      [250_000, 250_000],
      [-80_000, 80_000],
    ]);
  });

  it("lofts a superellipse with an independently narrowed and rearward crown", () => {
    const s = symmetric({
      ...box,
      squareness: 4,
      loft: [
        { height: 0.75, width: 1 },
        { width: 0.75, depth: 0.5, dz: -60 },
      ],
    });
    expect(s.positions).toHaveLength(3 * 16 * 3);
    expect(vertices(s)).toContain("320000,200000,0");
    expect(vertices(s)).toContain("240000,250000,-60000");
    expect(vertices(s)).toContain("0,250000,-140000");
    expect(vertices(s)).toContain("0,250000,20000");
  });

  it("scales a rounded corner on both axes, including for the original tuple rows", () => {
    const legacy = symmetric({
      ...box,
      radius: 40,
      loft: [
        [0.25, 1],
        [1, 0.5],
      ],
    });
    expect(vertices(legacy)).toContain("160000,250000,60000");
    const s = symmetric({ ...box, radius: 40, loft: [{ width: 0.5, depth: 0.75 }] });
    expect(vertices(s)).toContain("140000,250000,120000");
    expect(vertices(s)).toContain("160000,250000,90000");
    symmetric({ ...box, radius: 200, loft: [{ width: 0.25, depth: 0.75 }] });
  });

  it("winds rings beyond the original centre correctly and pairs opposite offsets", () => {
    const parts = pair({
      ...box,
      x0: -700,
      x1: -60,
      loft: [
        { height: 0.5, width: 0.25, depth: 0.5, dx: 200, dz: 80 },
        { width: 0.125, depth: 0.25, dx: 280, dz: 120 },
      ],
    });
    const [left, right] = parts.map(sound);
    expect(vertices(left as Shell)).toContain("-60000,250000,160000");
    expect(vertices(left as Shell, true)).toEqual(vertices(right as Shell));
  });

  it("rejects an escaping ring before rounding, and still rejects sideways, hollow and profile lofts", () => {
    for (const offset of [{ dx: 160.0001 }, { dx: -161 }, { dz: 81 }, { dz: -81 }, { width: 1.01 }]) {
      expect(() => partShell({ ...box, loft: [{ height: 0.5, width: 0.5, ...offset }, [1, 1]] })).toThrow(RangeError);
    }
    const p = { ...box, loft: [{ width: 0.5 }] };
    expect(() => partShell({ ...p, axis: "z" })).toThrow(/lofted/);
    expect(() => partShell({ ...p, holes: [box] })).toThrow(/lofted/);
    expect(() =>
      partShell({
        ...p,
        profile: [
          [0, 0],
          [1, 0],
          [0, 1],
        ],
      }),
    ).toThrow(/lofted/);
  });
});

describe("RM8.12 living and bedroom details", () => {
  // Read the emitted vertices: an annotation on the part alone cannot establish a taper.
  function section(p: Part, y: number) {
    const shell = partShell(p);
    expectSound(shell, p, JSON.stringify(p));
    const xs: number[] = [];
    const zs: number[] = [];
    for (let i = 0; i < shell.positions.length; i += 3) {
      if (shell.positions[i + 1] !== Math.round(y * 1000)) continue;
      xs.push(shell.positions[i] as number);
      zs.push(shell.positions[i + 2] as number);
    }
    expect(xs.length).toBeGreaterThanOrEqual(4);
    return [Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)] as const;
  }

  function insetTop(p: Part, [topW, topD] = section(p, p.y1)) {
    const [w, d] = section(p, p.y0);
    expect(topW).toBeLessThan(w);
    expect(topD).toBeLessThan(d);
  }

  function legs(parts: Part[]) {
    const feet = parts.filter((p) => p.y0 === 0);
    expect(feet).toHaveLength(4);
    for (const foot of feet) insetTop(foot);
  }

  function soft(p: Part) {
    expect(p.squareness).toBe(4);
    const s = partShell(p);
    expectSound(s, p, JSON.stringify(p));
    expect(s.positions).toHaveLength(2 * 16 * 3);
  }

  function seatedFeet(parts: Part[]) {
    const arms = parts.filter((p) => p.axis === "z" && p.mat === "fabric").map((p) => partShell(p)!);
    const feet = parts.filter((p) => p.mat === "wood_dark");
    expect(arms).toHaveLength(2);
    expect(feet).toHaveLength(4);
    for (const foot of feet) {
      // All four corners of the top face must be buried in the same convex arm.
      const { positions } = partShell(foot)!;
      const top: Array<[number, number]> = [];
      for (let i = 0; i < positions.length; i += 3) {
        if (positions[i + 1] === 90_000) top.push([positions[i]!, positions[i + 2]!]);
      }
      expect(top).toHaveLength(4);
      expect(arms.some((s) => top.every(([x, z]) => inside(s, [x, 89_000, z])))).toBe(true);
    }
  }

  for (const [family, w, d, seats] of [
    ["sofa", 2000, 900, 3],
    ["loveseat", 1500, 850, 2],
    ["armchair", 900, 850, 1],
  ] as const) {
    it(`${family} has tapered feet, two curved arms and ${seats} full-depth cushions`, () => {
      const parts = t0LocalParts(family, w, d)!;
      legs(parts);
      seatedFeet(parts);
      const pads = parts.filter((p) => p.y1 === 430 || p.y1 === 620);
      expect(pads).toHaveLength(seats + 2);
      pads.forEach(soft);
      expect(parts.filter((p) => p.profile && p.y1 === 760)).toHaveLength(seats);
    });
  }

  it("keeps the feet inside the arms on the narrow and wide sections", () => {
    seatedFeet(t0LocalParts("sofa", 900, 2000)!); // Laneway, 225 mm arms
    seatedFeet(t0LocalParts("armchair", 350, 450)!); // 56 mm arms
  });

  // Top sections can degenerate to a point (turn) or a line (straight run).
  function crown(p: Part) {
    const s = partShell(p);
    expectSound(s, p, p.mat ?? "seat");
    const top = extents(s)[1][1];
    const points: V3[] = [];
    for (let i = 0; i < s.positions.length; i += 3) {
      if (s.positions[i + 1] === top) points.push([s.positions[i]!, top, s.positions[i + 2]!]);
    }
    const span = (axis: number) => {
      const values = points.map((v) => v[axis]!);
      return Math.max(...values) - Math.min(...values);
    };
    return { points, span: [span(0), span(2)] as const };
  }

  for (const [width, arm] of [
    [400, 64],
    [512.5, 82],
    [625, 100],
  ] as const) {
    it(`buries every foot corner under a ${arm} mm arm`, () => {
      const parts = t0LocalParts("armchair", width, 650)!;
      const sides = parts.filter((p) => p.axis === "z" && p.mat === "fabric");
      expect(sides.map((p) => p.x1 - p.x0)).toEqual([arm, arm]);
      seatedFeet(parts);
    });
  }

  it("sofa_l meets the crowned corner at the same height on both runs", () => {
    const parts = t0LocalParts("sofa_l", 2600, 1600)!;
    const seats = parts.filter((p) => p.mat === "cushion" && !p.profile);
    const corner = seats.find((p) => !p.axis)!;
    expect(corner.y1).toBe(430);
    const peak = crown(corner);
    expect(peak.points).toHaveLength(1);
    expect(peak.span).toEqual([0, 0]);
    for (const axis of ["x", "z"]) {
      const run = seats.filter((p) => p.axis === axis);
      expect(run.length).toBeGreaterThan(0);
      run.forEach(soft);
      // Compare the three shoulders and then the actual ridge line on each run.
      const across = axis === "x" ? 1 : 0;
      for (const pad of run) {
        expect(pad.y1).toBe(corner.y1);
        const ridge = crown(pad);
        expect(ridge.points).toHaveLength(2);
        expect(ridge.span[across]).toBe(peak.span[across]);
        for (const point of ridge.points) {
          const axisIndex = axis === "x" ? 2 : 0;
          expect(point[axisIndex]).toBe(peak.points[0]![axisIndex]);
          expect(point[1]).toBe(peak.points[0]![1]);
        }
        for (const y of [396.25, 415.9375, 427.1875]) {
          expect(section(corner, y)[across]).toBe(section(pad, y)[across]);
        }
      }
    }
    insetTop(corner, peak.span);
    expect(section(corner, 340)).toEqual(section(corner, 250));
    const arms = parts.filter((p) => p.mat === "fabric" && p.y1 === 620);
    expect(arms).toHaveLength(2);
    arms.forEach(soft);
    for (const arm of arms) {
      // n=4 diagonal at 27/32 of both half-extents, on both orientations.
      expect(section(arm, 577.8125)[arm.axis === "x" ? 1 : 0]).toBe(136_080);
    }
  });

  it("bed crowns the mattress and rounds the duvet and both pillows", () => {
    const parts = t0LocalParts("bed", 1500, 2000)!;
    const linen = parts.filter((p) => p.mat === "linen");
    insetTop(linen.find((p) => p.y1 === 500)!);
    const bedding = linen.filter((p) => p.y1 === 540 || p.y1 === 620);
    expect(bedding).toHaveLength(3);
    bedding.forEach(soft);
    const pillows = linen.filter((p) => p.y0 === 500);
    expect(pillows.map((p) => p.y1)).toEqual([620, 620]);
    const blanket = parts.find((p) => p.mat === "wool")!;
    expect(blanket.squareness).toBe(6);
    // n=6 diagonal at 29/32 of both half-extents, rounded at each end to whole µm.
    expect(section(blanket, 544.40625)[1]).toBe(417_962);
  });

  it("chair has four tapered supports and a crowned upholstered seat", () => {
    const parts = t0LocalParts("chair", 450, 500)!;
    legs(parts);
    insetTop(parts.find((p) => p.mat === "fabric")!);
    const posts = parts.filter((p) => p.y0 === 0).map((p) => partShell(p)!);
    const stretchers = parts.filter((p) => p.axis === "z" && p.round);
    expect(stretchers).toHaveLength(2);
    for (const bar of stretchers) {
      const x = (bar.x0 + bar.x1) * 500;
      const y = (bar.y0 + bar.y1) * 500;
      for (const z of [bar.z0, bar.z1]) expect(posts.some((s) => inside(s, [x, y, z * 1000]))).toBe(true);
    }
    const rail = parts.find((p) => p.axis === "z" && !p.round)!;
    const y = (rail.y0 + rail.y1) * 500;
    const z = (rail.z0 + rail.z1) * 500;
    for (const x of [rail.x0, rail.x1]) expect(posts.some((s) => inside(s, [x * 1000, y, z]))).toBe(true);
  });

  for (const size of [280, 450, 600]) {
    it(`chair: both outside ends of each stretcher enter the posts at ${size} mm`, () => {
      const parts = t0LocalParts("chair", size, Math.max(500, size))!;
      const posts = parts.filter((p) => p.y0 === 0).map((p) => partShell(p)!);
      const bars = parts.filter((p) => p.axis === "z" && p.round);
      expect(bars).toHaveLength(2);
      for (const bar of bars) {
        const shell = partShell(bar)!;
        const [xs, , zs] = extents(shell);
        const outer = xs[1] < 0 ? xs[0] : xs[1];
        const ends: number[] = [];
        const v = shell.positions;
        for (let i = 0; i < v.length; i += 3) {
          if (v[i] !== outer) continue;
          const point: V3 = [outer, v[i + 1]!, v[i + 2]!];
          expect(posts.some((post) => inside(post, point))).toBe(true);
          ends.push(point[2]);
        }
        expect(ends.sort((a, b) => a - b)).toEqual(zs);
      }
    });
  }

  for (const depth of [300, 348, 349, 350, 446, 447, 448, 700]) {
    it(`desk: the flat slab supports the entire base and keyboard at depth ${depth} mm`, () => {
      const parts = t0LocalParts("desk", 1400, depth)!;
      const slab = partShell(parts.find((p) => p.mat === "wood" && p.loft)!)!;
      const top = extents(slab)[1][1];
      const flat = facing(slab, true).filter((face) => face.at.every((v) => v[1] === top));
      expect(flat.length).toBeGreaterThan(0);
      const base = parts.filter((p) => p.mat === "metal").sort((a, b) => a.y0 - b.y0)[0]!;
      const keys = parts.find((p) => p.mat === "appliance")!;
      for (const item of [base, keys]) {
        const shell = partShell(item)!;
        expect(extents(shell)[1][0]).toBe(top);
        // The slab's top is convex. Supporting every bottom vertex supports the entire sole.
        const sole = facing(shell, false).flatMap((face) => face.at);
        expect(sole.length).toBeGreaterThan(0);
        for (const [x, y, z] of sole) {
          const height = Math.max(...flat.map((face) => heightAt(face, [x, z], true)));
          expect(height).toBeCloseTo(y, 6);
        }
      }
    });
  }

  for (const [family, w, d, top] of [
    ["table", 1600, 900, 750],
    ["desk", 1400, 700, 750],
    ["bench", 1200, 400, 450],
  ] as const) {
    it(`${family} keeps full width until the last 7 mm of the slab`, () => {
      const parts = t0LocalParts(family, w, d)!;
      if (family === "table") legs(parts);
      const slab = parts.find((p) => p.mat === "wood" && p.y1 === top)!;
      expect(section(slab, top - 7)).toEqual([w * 1000, d * 1000]);
      expect(section(slab, top)).toEqual([(w - 14) * 1000, (d - 14) * 1000]);
    });
  }

  it("wardrobe recesses a rail under the cornice within the original height", () => {
    const parts = t0LocalParts("wardrobe", 1800, 600)!;
    const body = parts.find((p) => p.mat === "wood" && p.y0 === 80)!;
    const rail = parts.find((p) => p.mat === "wood_dark" && p.y0 > 0)!;
    const crown = parts.find((p) => p.mat === "wood" && p.loft)!;
    expect([body.y1, rail.y0]).toEqual([2064, 2064]);
    expect([rail.y1, crown.y0]).toEqual([2076, 2076]);
    expect(crown.y1).toBe(2100);
    const doors = parts.filter((p) => p.mat === "wood" && p.z0 === body.z1);
    expect(doors).toHaveLength(4);
    for (const door of doors) expect(door.y1).toBeLessThan(rail.y0);
    expect(section(rail, rail.y1)[0]).toBeLessThan(section(crown, crown.y0)[0]);
    expect(rail.z1).toBeLessThan(crown.z1);
    insetTop(crown);
  });
});

describe("RM8.13 kitchen and bathroom details", () => {
  function fixture(name: string, w: number, d: number) {
    const parts = t0LocalParts(name, w, d) ?? [];
    const dropped = { holes: 0 };
    const shells = parts.map((p) => {
      const shell = partShell(p, dropped);
      expectSound(shell, p, name);
      return shell;
    });
    expect(dropped.holes, name).toBe(0);
    return shells;
  }

  // Read the actual rings in µm. The expected section includes the inner ring if there is a cut.
  function at(shell: Shell, y: number) {
    const points: [number, number][] = [];
    for (let i = 0; i < shell.positions.length; i += 3) {
      if (shell.positions[i + 1] === y * 1000)
        points.push([shell.positions[i] as number, shell.positions[i + 2] as number]);
    }
    return points.sort();
  }

  it("wc flares from its foot into the rim, with a sixth-power cistern and lid", () => {
    const [tank, lid, button, bowl, rim] = fixture("wc", 400, 700);
    expect(at(tank!, 770)).toEqual(sectionRing(-188, 188, -350, -192, { squareness: 6 }).sort());
    expect(at(lid!, 770)).toEqual(sectionRing(-200, 200, -350, -182, { squareness: 6 }).sort());
    expect(extents(lid!)[1][1]).toBe(extents(button!)[1][0]);
    expect(extents(tank!)[1][0]).toBeLessThan(extents(rim!)[1][1]);
    expect(extents(tank!)[2][1]).toBeGreaterThan(extents(rim!)[2][0]);
    const span = (y: number, axis: 0 | 1) => {
      const values = at(bowl!, y).map((p) => p[axis]);
      expect(values).toHaveLength(16);
      return Math.max(...values) - Math.min(...values);
    };
    for (const axis of [0, 1] as const) {
      expect(span(72, axis)).toBeLessThan(span(0, axis));
      expect(span(0, axis)).toBeLessThan(span(222, axis));
      expect(span(222, axis)).toBeLessThan(span(300, axis));
    }
    expect(extents(bowl!)[1][1]).toBe(extents(rim!)[1][0]);
  });

  it("basin covers the entire fourth-power cut, extending 10 mm past all four sides", () => {
    const [top, bowl] = fixture("basin", 600, 450).filter((s) => s.slot === "ceramic");
    const outside = sectionRing(-300, 300, -225, 225, { radius: 22.5 });
    const hole = sectionRing(-186, 186, -90, 171, { squareness: 4 });
    expect(at(top!, 840)).toEqual([...outside, ...hole].sort());
    expect(at(bowl!, 790)).toEqual(sectionRing(-196, 196, -100, 181, { squareness: 4 }).sort());
    expect(extents(bowl!)[1][1] - extents(top!)[1][0]).toBe(10_000);
  });

  it("the 600 × 450 basin supports every opening vertex by at least 9.9 mm, including off axis", () => {
    const [top, bowl] = fixture("basin", 600, 450).filter((s) => s.slot === "ceramic");
    const [[x0, x1], [, y], [z0, z1]] = extents(bowl!);
    // The outside of the worktop is clear of the bowl's box. Count the whole
    // opening so a point that escaped that box cannot be skipped.
    const cut = at(top!, extents(top!)[1][1] / 1000).filter(([x, z]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
    expect(cut).toHaveLength(16);
    const angle = ([x, z]: [number, number]) => Math.atan2(2 * z - z0 - z1, 2 * x - x0 - x1);
    const rim = at(bowl!, y / 1000).sort((a, b) => angle(a) - angle(b));
    expect(rim).toHaveLength(16);
    // Signed distance to each supporting line of the convex, counter-clockwise rim.
    for (const [x, z] of cut) {
      const margins = rim.map(([a, b], i) => {
        const [c, d] = rim[(i + 1) % rim.length]!;
        return ((c - a) * (z - b) - (d - b) * (x - a)) / Math.hypot(c - a, d - b);
      });
      expect(Math.min(...margins), `opening vertex ${x},${z}`).toBeGreaterThanOrEqual(9900);
    }
  });

  for (const [short, limit] of [
    [700, 5600],
    [1250, 8000],
  ] as const) {
    it(`bathtub with a ${short} mm short side changes both outside walls just beyond ${limit} mm`, () => {
      for (const [long, rounded] of [
        [limit - 0.001, false],
        [limit, false],
        [limit + 0.001, true],
      ] as const) {
        for (const [w, d] of [
          [long, short],
          [short, long],
        ] as const) {
          const [base, wall] = fixture("bathtub", w, d);
          const [[, rx], [, joint], [, rz]] = extents(base!);
          const outline = at(base!, joint / 1000);
          const [low, high] = extents(wall!)[1];
          expect(low).toBe(joint);
          for (const y of [low, high]) expect(at(wall!, y / 1000)).toEqual(expect.arrayContaining(outline));
          // A sixth-power oval touches each side at its midpoint, with a
          // diagonal past 90% of both radii. A rounded box has straight runs.
          const east = outline.filter(([x]) => x === rx);
          const front = outline.filter(([, z]) => z === rz);
          if (rounded) {
            expect(outline).toHaveLength(20);
            expect(east).toHaveLength(2);
            expect(front).toHaveLength(2);
          } else {
            expect(outline).toHaveLength(16);
            expect(east).toEqual([[rx, 0]]);
            expect(front).toEqual([[0, rz]]);
            expect(outline.some(([x, z]) => x > 0.9 * rx && z > 0.9 * rz)).toBe(true);
          }
        }
      }
    });
  }

  it("bathtub has matching sixth-power walls at the joint and retains the rounded well", () => {
    const [base, wall] = fixture("bathtub", 1700, 700);
    const outer = sectionRing(-850, 850, -350, 350, { squareness: 6 });
    const well = sectionRing(-787, 787, -210, 287, { radius: 497 * 0.42 });
    expect(at(base!, 180)).toEqual(outer.sort());
    for (const y of [180, 560]) expect(at(wall!, y)).toEqual([...outer, ...well].sort());
    // A very long custom tub would cut right through a sixth-power wall.
    const [, longWall] = fixture("bathtub", 4200, 350);
    expect(at(longWall!, 560)).toEqual(
      expect.arrayContaining(sectionRing(-2068.5, 2068.5, -105, 143.5, { radius: 248.5 * 0.42 })),
    );
  });

  it("shower rounds the tray and rim together, leaving a square cut and a full seat for the glass", () => {
    const [tray, rim, , glass] = fixture("shower", 900, 900);
    const outer = sectionRing(-450, 450, -450, 450, { radius: 10 });
    const hole = sectionRing(-400, 400, -400, 400);
    expect(at(tray!, 30)).toEqual(outer.sort());
    for (const y of [30, 60]) expect(at(rim!, y)).toEqual([...outer, ...hole].sort());
    expect(at(glass!, 60)).toEqual(sectionRing(-440, 440, 440, 450).sort());
    for (const x of [-440_000, 440_000]) expect(at(rim!, 60)).toContainEqual([x, 450_000]);
  });

  for (const name of ["counter", "kitchen_sink", "stove", "cooktop", "dishwasher"]) {
    it(`${name} has a continuous stone surface with a 6 mm bevel on the front only`, () => {
      const hw = name === "kitchen_sink" ? 400 : 300;
      const stone = fixture(name, hw * 2, 600).filter((s) => s.slot === "stone");
      expect(stone).toHaveLength(2);
      const [slab, strip] = stone;
      const joint = extents(slab!)[2][1] / 1000;
      expect(joint).toBe(293.75);
      // Both flats meet the same plane. The exposed slope rises as far as it retreats.
      const heights = [...new Set(strip!.positions.filter((_, i) => i % 3 === 1))].sort((a, b) => a - b);
      const front = (y: number) => Math.max(...at(strip!, y / 1000).map(([, z]) => z));
      const [bottom, shoulder, top] = heights as [number, number, number];
      expect([bottom, top]).toEqual(extents(slab!)[1]);
      expect(front(bottom)).toBe(front(shoulder));
      expect(front(shoulder) - front(top)).toBe(top - shoulder);
      const sink = name === "kitchen_sink" ? sectionRing(-280, 280, -150, 210, { radius: 27 }) : [];
      const body = sectionRing(-hw, hw, -300, joint);
      for (const y of [870, 900]) expect(at(slab!, y)).toEqual([...body, ...sink].sort());
      for (const y of [870, 894]) expect(at(strip!, y)).toEqual(sectionRing(-hw, hw, joint, 300).sort());
      expect(at(strip!, 900)).toEqual(sectionRing(-hw, hw, joint, 294).sort());
    });
    it(`${name} has a full-width joint at every strip level at odd µm depths`, () => {
      for (const d of [350.001, 511.999, 599.999, 600.001, 600.003, 1024.001, 2250.003]) {
        const [slab, strip] = fixture(name, 800, d).filter((s) => s.slot === "stone");
        const [[left, right], heights, [, joint]] = extents(slab!);
        expect(extents(strip!)[1]).toEqual(heights);
        const levels = new Set(strip!.positions.filter((_, i) => i % 3 === 1));
        expect(levels.size).toBe(3);
        for (const y of levels) {
          const ring = at(strip!, y / 1000);
          expect(Math.min(...ring.map(([, z]) => z)), `${d} mm at ${y} µm`).toBe(joint);
          expect(ring.filter(([, z]) => z === joint)).toEqual([
            [left, joint],
            [right, joint],
          ]);
        }
      }
    });
  }

  // The review grid plus each catalogue specimen. Even a perfectly closed
  // shell can be missing a hole. For a triangulated closed surface 2E = 3F,
  // so Euler's V - E + F = 2 - 2g gives the number of through holes directly.
  for (const [name, w, d, holes] of [
    ["wc", 400, 700, 2],
    ["bathtub", 1700, 700, 1],
    ["basin", 600, 450, 1],
    ["shower", 900, 900, 1],
    ["counter", 600, 600, 0],
    ["kitchen_sink", 800, 600, 3],
    ["stove", 600, 600, 4],
    ["cooktop", 600, 600, 4],
    ["dishwasher", 600, 600, 0],
  ] as const) {
    it(`${name} keeps its ${holes} through holes and every solid across the review sizes`, () => {
      const sizes: [number, number][] = [[w, d]];
      for (const width of [350, 450, 600, 900, 1300, 2000, 2800])
        for (const depth of [350, 450, 500, 600, 900, 1500, 2000]) sizes.push([width, depth]);
      for (const [width, depth] of sizes) {
        const shells = fixture(name, width, depth);
        expect(shells.length).toBeGreaterThan(0);
        const genus = shells.map((s) => 1 + (s.indices.length / 6 - s.positions.length / 3) / 2);
        expect(
          genus.reduce((a, b) => a + b, 0),
          `${width} × ${depth}`,
        ).toBe(holes);
      }
    });
  }

  it("the two bevels meet diagonally at a full return, in either direction and every quarter turn", () => {
    const r = adaptPlan(
      'plan "L" { units mm wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,5000) (0,5000) close } }',
      { world: WORLD },
    );
    if (!r.ok) throw new Error(r.refusal.code);
    const build = (furniture: Furniture[]) =>
      buildMesh({ ...r.scene, levels: [{ ...r.scene.levels[0]!, furniture }] }).nodes.filter(
        (n) => n.kind === "furniture",
      );
    // A corner square behind two exposed fronts. Reflect the layout, not the
    // pieces. The return is longer than the corner is deep.
    for (const [turn, family] of [
      [0, "counter"],
      [90, "kitchen_sink"],
      [180, "stove"],
      [180, "cooktop"],
      [270, "dishwasher"],
    ] as const) {
      for (const hand of [1, -1]) {
        const point = (x: number, z: number): [number, number] => {
          let a = x * hand,
            b = z;
          for (let i = 0; i < turn; i += 90) [a, b] = [-b, a];
          return [2_000_000 + a * 1000, 2_000_000 + b * 1000];
        };
        const unit = (id: string, category: string, x: number, z: number, angle = 0): Furniture => ({
          id,
          source: { kind: "furniture", id },
          asset: `t0:${category}`,
          category,
          centre: point(x, z),
          size: { w: 600_000, d: 600_000 },
          yawDeg: -((turn + angle) % 360) || 0,
        });
        const corner = unit("corner", family, 300, -300);
        const next = unit("next", "counter", -300, -300);
        const mate = unit("return", "dishwasher", 300, 350, hand === 1 ? 90 : 270);
        if (turn % 180 === 0) mate.size.d = 700_000;
        else mate.size.w = 700_000;
        const nodes = build(hand === 1 ? [corner, next, mate] : [mate, next, corner]);
        const stone = (id: string) => nodes.find((n) => n.id === id)!.shells.filter((s) => s.slot === "stone");
        const [slab, strip] = stone("corner");
        expect(openEdges(strip!)).toBe(0);
        expect(signedVolume(strip!)).toBeGreaterThan(0);
        const standalone = t0Shells(corner, extents(slab!)[1][1] - 900_000)!.shells.filter((s) => s?.slot === "stone");
        expect(extents(strip!)).toEqual(extents(standalone[1]!));
        expect(slab).toEqual(standalone[0]);
        const top = extents(slab!)[1][1];
        const surface = (id: string) => {
          const faces = stone(id).flatMap((s) => facing(s, true));
          return (x: number, z: number) => Math.max(...faces.map((f) => heightAt(f, point(x, z), true)));
        };
        const cap = surface("corner"),
          side = surface("return"),
          front = surface("next");
        for (const t of [0, 1, 3, 5, 6, 6.25, 300, 600]) {
          expect(cap(t, 0)).toBeCloseTo(side(t, 0), 6);
          expect(cap(0, -t)).toBeCloseTo(front(0, -t), 6);
        }
        expect(cap(300, 0)).toBe(top);
        if (turn === 0 && hand === 1) {
          // With no room under the stone the front descends to the floor.
          // A cut as wide as that slope is tall would run outside the footprint.
          const tiny = unit("tiny", "counter", 300, -4);
          tiny.size.d = 8000;
          const alone = build([tiny]).find((n) => n.id === "tiny")!;
          const joined = build([mate, tiny]).find((n) => n.id === "tiny")!;
          expect(joined.shells).toEqual(alone.shells);
          for (const s of joined.shells) expect(extents(s)[2][0]).toBeGreaterThanOrEqual(point(0, -8)[1]);
          // A 1 µm gap, partial contact, a parallel front, and overlapping
          // candidates must not turn a freestanding bevel into a return.
          for (const neighbours of [
            [{ ...mate, centre: point(300, 350.001) }],
            [{ ...mate, centre: point(330, 350) }],
            [unit("parallel", "counter", 300, 300)],
            [mate, unit("other", "counter", 300, 300, 270)],
          ]) {
            const loose = build([corner, ...neighbours]).find((n) => n.id === "corner")!;
            expect(loose.shells.filter((s) => s.slot === "stone")).toEqual(standalone);
          }
        }
        // Both faces rise together at the diagonal. Off it each is level
        // with the exposed chamfer it continues.
        for (const t of [1, 3, 5]) {
          expect(cap(t, -t)).toBeCloseTo(side(t, 0), 6);
          expect(cap(t, -0.5)).toBeCloseTo(side(t, 0), 6);
          expect(cap(0.5, -t)).toBeCloseTo(front(0, -t), 6);
        }
      }
    }
  });
});

describe("phase G triangle ceilings shared by RM8.12–14", () => {
  // Both examples gained one 108-triangle counter on Nov 29. Fix the 1.25× ceilings once,
  // from the new totals of 8,100 and 7,776 (Nov 27: 7,992 and 7,668).
  for (const [name, limit] of [
    ["laneway-house.arch", 10_125],
    ["two-storey.arch", 9_720],
  ] as const) {
    it(`${name} uses at most ${limit} triangles`, () => {
      const result = adaptPlan(EXAMPLE_FILES[name] as string, { world: WORLD });
      if (!result.ok) throw new Error(result.refusal.code);
      const shells = buildMesh(result.scene).nodes.flatMap((node) => node.shells);
      expect(shells.reduce((sum, shell) => sum + shell.indices.length / 3, 0)).toBeLessThanOrEqual(limit);
    });
  }

  // Width, depth (mm), triangles measured before RM8.11. Fixed specimens even if the
  // catalogue changes. The first six have no catalogue size and use the card's dimensions.
  const specimens = {
    sofa: [2000, 900, 564],
    armchair: [900, 850, 380],
    chair: [450, 500, 652],
    table: [1600, 900, 412],
    desk: [1400, 700, 352],
    bench: [1200, 400, 112],
    bed: [1500, 2000, 640],
    wardrobe: [1800, 600, 344],
    loveseat: [1500, 850, 472],
    sofa_l: [2600, 1600, 820],
    wc: [400, 700, 588],
    bathtub: [1700, 700, 536],
    dishwasher: [600, 600, 184],
    basin: [600, 450, 392],
    counter: [600, 600, 108],
    kitchen_sink: [800, 600, 644],
    stove: [600, 600, 828],
    cooktop: [600, 600, 716],
    shower: [900, 900, 312],
  } as const;
  for (const [name, [w, d, initial]] of Object.entries(specimens)) {
    it(`${name} at ${w} × ${d} mm uses at most ${2 * initial} triangles`, () => {
      const parts = t0LocalParts(name, w, d) ?? [];
      expect(parts.length).toBeGreaterThan(0);
      let count = 0;
      const dropped = { holes: 0 };
      for (const part of parts) {
        const s = partShell(part, dropped);
        expectSound(s, part, name);
        count += s.indices.length / 3;
      }
      expect(dropped.holes).toBe(0);
      expect(count).toBeLessThanOrEqual(2 * initial);
    });
  }
});

/**
 * What a piece `W` × `D` spans in plan, µm: its footprint, or, for a symbol that draws its own seats, the box
 * of the top and the seats the core draws there (card RM9.934), a seat's part under the top being inside it.
 */
function planSpan(family: string, W: number, D: number): [x0: number, x1: number, z0: number, z1: number] {
  const um = (v: number) => (v < 0 ? -Math.round(-v * 1000) : Math.round(v * 1000)) || 0;
  const plan = core.symbolSeating(family, { w: W, h: D });
  if (!plan) return [-W * 500, W * 500, -D * 500, D * 500];
  const all = [plan.top, ...plan.seats];
  return [
    um(Math.min(...all.map((b) => b.at.x - b.w / 2))),
    um(Math.max(...all.map((b) => b.at.x + b.w / 2))),
    um(Math.min(...all.map((b) => b.at.y - b.h / 2))),
    um(Math.max(...all.map((b) => b.at.y + b.h / 2))),
  ];
}

describe("V3 generators", () => {
  const sizes: Array<[number, number]> = [];
  for (const W of [350, 450, 600, 900, 1300, 2000, 2800])
    for (const D of [350, 450, 600, 900, 1500, 2000]) sizes.push([W, D]);

  /** A shell's vertex set as a sorted string, optionally mirrored across the width (x → −x). */
  const sig = (s: Shell, mirror: boolean): string => {
    const pts: string[] = [];
    for (let i = 0; i < s.positions.length; i += 3) {
      const x = s.positions[i] as number;
      pts.push(`${mirror ? -x || 0 : x},${s.positions[i + 1]},${s.positions[i + 2]}`);
    }
    return `${s.slot ?? "body"}|${[...new Set(pts)].sort().join(";")}`;
  };

  for (const family of Object.keys(T0_FAMILIES)) {
    const mount = T0_MOUNT_MM[family];
    it(`${family}: every part sound, fitted to ${core.symbolSeating(family, { w: 2000, h: 1000 }) ? "what the plan draws" : "the footprint"}, ${T0_HEIGHT_MM[family]} mm tall${mount ? ` from ${mount} mm` : ""}, ${T0_HANDED.has(family) ? "handed" : "symmetric"}, its slots`, () => {
      for (const [W, D] of sizes) {
        const what = `${family} ${W}x${D}`;
        // A bicycle is handed laid along its width and symmetric stood along its depth (V7).
        const handed = handedAt(family, W, D);
        const parts = t0LocalParts(family, W, D) ?? [];
        expect(parts.length, what).toBeGreaterThan(1);
        expect(parts.length, `${what}: a modest part count`).toBeLessThanOrEqual(24);
        const dropped = { holes: 0 };
        const shells = parts.map((p, i) => {
          const s = partShell(p, dropped);
          expectSound(s, p, `${what} part ${i}`);
          return s;
        });
        expect(dropped.holes, `${what}: holes left out`).toBe(0);
        const all = shells.map(extents);
        const lo = (k: number) => Math.min(...all.map((e) => e[k]?.[0] as number));
        const hi = (k: number) => Math.max(...all.map((e) => e[k]?.[1] as number));
        expect([lo(0), hi(0), lo(2), hi(2)], `${what}: box`).toEqual(planSpan(family, W, D));
        expect(hi(1), `${what}: height`).toBe((T0_HEIGHT_MM[family] as number) * 1000);
        // A standing piece stands on the floor; a wall-hung one draws nothing below its mount, and
        // one hung by its top is off the floor.
        if (T0_HUNG_FROM_TOP.has(family)) expect(lo(1), `${what}: hung by its top`).toBeGreaterThan(0);
        else if (mount === undefined) expect(lo(1), `${what}: on the floor`).toBe(0);
        else expect(lo(1), `${what}: hung`).toBe(mount * 1000);
        const own = shells.map((s) => sig(s, false)).sort();
        const mirrored = shells.map((s) => sig(s, true)).sort();
        // A handed family really is handed (else the flag would be vacuous): see "handed" below.
        if (handed) expect(mirrored, `${what}: handed`).not.toEqual(own);
        else expect(mirrored, `${what}: mirror-symmetric`).toEqual(own);
        const slots = MATERIAL_SLOTS.filter((m) => shells.some((s) => (s.slot ?? "body") === m));
        expect(slots, `${what}: slots`).toEqual(T0_MATERIALS[family]);
      }
    });
  }

  it("hangs the wall cabinet, the hood, the mirror, the urinal, the towel rail, the whiteboard and the wall AC unit by their underside at every size", () => {
    for (const family of ["upper_cabinet", "range_hood", "mirror", "urinal", "towel_rail", "whiteboard", "wall_ac"]) {
      for (const [W, D] of sizes) {
        const ys = (t0LocalParts(family, W, D) ?? []).map((p) => p.y0);
        expect(Math.min(...ys), `${family} ${W}x${D}`).toBe(T0_MOUNT_MM[family]);
      }
    }
    expect(T0_MOUNT_MM.upper_cabinet).toBe(1400); // card V6
    // The core's two new `wallMounted` families (PR #462): a ladder rail 200 mm off the floor, a
    // board hung from 900 mm (`drawWhiteboard`: "from about 900 mm to about 2000 mm").
    expect([T0_MOUNT_MM.towel_rail, T0_MOUNT_MM.whiteboard]).toEqual([200, 900]);
    // RM8.9: the indoor AC unit's underside at a door head (`DOOR_HEAD`, 2100 mm), above the openings.
    expect(T0_MOUNT_MM.wall_ac).toBe(2100);
  });

  it("hangs a television by its top, 16:9 from its width, at most 760 mm tall", () => {
    // RM8.9 adds the picture, hung the same way (its own test below).
    expect([...T0_HUNG_FROM_TOP]).toEqual(["tv", "wall_art"]);
    expect(T0_MOUNT_MM).not.toHaveProperty("tv");
    for (const W of [700, 1000, 1200, 1351, 1352, 1600, 2400]) {
      const ys = (t0LocalParts("tv", W, 80) ?? []).map((p) => p.y0);
      const ph = Math.min(W * 0.5625, 760);
      expect(Math.min(...ys), `tv ${W}`).toBeCloseTo((T0_HEIGHT_MM.tv as number) - ph, 9);
    }
  });

  it("hangs a picture by its top at 1900 mm, three quarters as tall as it is wide, 300 to 1000 mm (RM8.9)", () => {
    expect(T0_MOUNT_MM).not.toHaveProperty("wall_art");
    expect(T0_HEIGHT_MM.wall_art).toBe(1900);
    for (const W of [200, 400, 900, 1333, 1334, 2000]) {
      const ys = (t0LocalParts("wall_art", W, 50) ?? []).map((p) => p.y0);
      expect(Math.min(...ys), `wall_art ${W}`).toBeCloseTo(1900 - Math.min(Math.max(W * 0.75, 300), 1000), 9);
    }
  });

  it("builds a pool's water at grade inside its coping, never dug, and ledgers it (RM8.9)", () => {
    const r = adaptPlan(
      `plan "t" { units mm grid 50 wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close } room id=r at (0,0) size 6000x4000 label "R" furniture pool at (7000,0) size 4000x2500 furniture pool at (7000,3000) size 3000x2000 }`,
      { world: WORLD },
    );
    if (!r.ok) throw new Error(r.refusal.code);
    const a = buildMesh(r.scene).assumptions.filter((x) => x.rule === "pool-water-at-grade");
    expect(a.map((x) => [x.field, x.value])).toEqual([["water_mm(pool)", 20]]);
    const water = (t0LocalParts("pool", 4000, 2500) ?? []).filter((p) => p.mat === "water");
    expect(water.map((p) => [p.y0, p.y1])).toEqual([[0, 20]]);
  });

  it("ledgers a 1000 mm television's own underside, as built (red-team S2, PR #461)", () => {
    const r = adaptPlan(
      `plan "t" { units mm grid 50 wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close } room id=r at (0,0) size 6000x4000 label "R" furniture tv at (1000,100) size 1000x80 furniture tv at (3000,100) size 1600x80 }`,
      { world: WORLD },
    );
    if (!r.ok) throw new Error(r.refusal.code);
    const mesh = buildMesh(r.scene);
    const under = mesh.assumptions.filter((a) => a.rule === "furniture-mount-from-top");
    // 1700 mm top, 1000 × 9 / 16 = 562.5 mm panel: 1137.5; a 1600 mm one is held to 760 mm: 940.
    expect(under.map((a) => [a.id, a.field, a.value])).toEqual([
      ["tv_1", "mount_mm", 1137.5],
      ["tv_2", "mount_mm", 940],
    ]);
    // What is ledgered is what is built: the node's lowest vertex, above the 5 mm floor finish.
    const node = mesh.nodes.find((n) => n.id === "tv_1");
    const low = Math.min(...(node?.shells ?? []).flatMap((s) => s.positions.filter((_, k) => k % 3 === 1)));
    expect(low - (r.scene.levels[0]?.elevation ?? 0) - 5000).toBe(1137500);
    // No single underside is stated for the family.
    expect(mesh.assumptions.some((a) => a.field === "mount_mm(tv)")).toBe(false);
  });

  it("ledgers a hung piece whose default top is above the storey's walls, and draws it there", () => {
    const low = adaptPlan(
      `plan "t" { units mm grid 50 wall id=w exterior thickness 200 height 1200 { (0,0) (6000,0) (6000,4000) (0,4000) close } room id=r at (0,0) size 6000x4000 label "R" furniture upper_cabinet at (1000,100) size 600x350 furniture counter at (2000,100) size 600x600 }`,
      { world: WORLD },
    );
    if (!low.ok) throw new Error(low.refusal.code);
    const a = buildMesh(low.scene).assumptions.filter((x) => x.rule === "furniture-hung-above-walls");
    expect(a.map((x) => [x.id, x.value])).toEqual([["upper_cabinet_1", 2100]]);
  });

  it("builds a tree at its default height above its storey's walls, ledgered, never clipped (card V7)", () => {
    const r = adaptPlan(
      `plan "t" { units mm grid 50 wall id=w exterior thickness 200 height 2700 { (0,0) (6000,0) (6000,4000) (0,4000) close } room id=r at (0,0) size 6000x4000 label "R" furniture tree at (8000,1000) size 2400x2400 furniture shrub at (8000,4000) size 900x900 furniture wardrobe at (1000,100) size 1200x600 }`,
      { world: WORLD },
    );
    if (!r.ok) throw new Error(r.refusal.code);
    const mesh = buildMesh(r.scene);
    const above = mesh.assumptions.filter((a) => a.rule === "furniture-above-walls");
    // The tree (5000 mm) rises over the 2700 mm walls; the shrub and the wardrobe do not.
    expect(above.map((a) => [a.id, a.field, a.value])).toEqual([["tree_1", "top_mm", T0_HEIGHT_MM.tree]]);
    const node = mesh.nodes.find((n) => n.id === "tree_1");
    const top = Math.max(...(node?.shells ?? []).flatMap((s) => s.positions.filter((_, k) => k % 3 === 1)));
    expect(top - (r.scene.levels[0]?.elevation ?? 0) - 5000).toBe((T0_HEIGHT_MM.tree as number) * 1000);
  });

  // Small and thin pieces (red-team round 1, PR #459): down to 50 mm, and long slivers both ways.
  const small: Array<[number, number]> = [];
  for (const W of [50, 80, 100, 150, 200, 250, 300])
    for (const D of [50, 80, 100, 150, 200, 250, 300]) small.push([W, D]);
  small.push([2000, 100], [100, 2000], [3000, 60], [60, 3000], [2000, 140], [600, 140], [600, 150], [100, 800]);
  for (const family of Object.keys(T0_FAMILIES)) {
    it(`${family}, small and thin: every part closed or left out, inside the footprint and its height, symmetric`, () => {
      for (const [W, D] of small) {
        const what = `${family} ${W}x${D}`;
        const parts = t0LocalParts(family, W, D) ?? [];
        expect(parts.length, what).toBeGreaterThan(0);
        const dropped = { holes: 0 };
        // A part with no room is left out by the generator; every part it keeps builds a sound shell.
        const shells = parts.map((p, i) => {
          const s = partShell(p, dropped);
          expectSound(s, p, `${what} part ${i}`);
          return s;
        });
        const all = shells.map(extents);
        const lo = (k: number) => Math.min(...all.map((e) => e[k]?.[0] as number));
        const hi = (k: number) => Math.max(...all.map((e) => e[k]?.[1] as number));
        expect(lo(0), `${what}: x`).toBeGreaterThanOrEqual(-W * 500);
        expect(hi(0), `${what}: x`).toBeLessThanOrEqual(W * 500);
        expect(lo(2), `${what}: z`).toBeGreaterThanOrEqual(-D * 500);
        expect(hi(2), `${what}: z`).toBeLessThanOrEqual(D * 500);
        const mount = T0_MOUNT_MM[family];
        if (T0_HUNG_FROM_TOP.has(family)) expect(lo(1), `${what}: hung by its top`).toBeGreaterThan(0);
        else if (mount === undefined) expect(lo(1), `${what}: on the floor`).toBe(0);
        else expect(lo(1), `${what}: hung`).toBeGreaterThanOrEqual(mount * 1000);
        expect(hi(1), `${what}: height`).toBeLessThanOrEqual((T0_HEIGHT_MM[family] as number) * 1000);
        if (!handedAt(family, W, D)) {
          const own = shells.map((s) => sig(s, false)).sort();
          expect(shells.map((s) => sig(s, true)).sort(), `${what}: mirror-symmetric`).toEqual(own);
        }
        for (const s of shells) expect(T0_MATERIALS[family], what).toContain(s.slot);
      }
    });
  }

  // Red-team S2/S3, PR #463: mirror symmetry held only at whole-millimetre sizes; a profile point
  // (from its box's low corner) and its partner could round apart at a half-micrometre tie (a
  // boulder 593.2 x 1034, a picnic table 182.2 x 1264.6, a swing 949.4 x 1028.8; the urinal's bowl
  // at 600 x 306). Points are now placed about the box's centre. A fixed list of one- and
  // two-decimal sizes, with the reported ones, every family symmetric wherever it is not handed.
  const decimal: Array<[number, number]> = [
    [593.2, 1034],
    [182.2, 1264.6],
    [1264.6, 182.2],
    [123.4, 567.8],
    [949.4, 1028.8],
    [600, 306],
    [307, 600],
    [600, 318],
    ...Array.from({ length: 44 }, (_, k): [number, number] => [
      Number((87.3 + 41.7 * k).toFixed(1)),
      Number((1264.6 - 23.45 * k).toFixed(2)),
    ]),
  ];
  for (const family of Object.keys(T0_FAMILIES)) {
    it(`${family}: mirror-symmetric at one- and two-decimal sizes wherever it is not handed (red-team S2)`, () => {
      for (const [W, D] of decimal) {
        if (handedAt(family, W, D)) continue;
        const shells = (t0LocalParts(family, W, D) ?? []).map((p) => partShell(p)).filter((s): s is Shell => !!s);
        const own = shells.map((s) => sig(s, false)).sort();
        expect(shells.map((s) => sig(s, true)).sort(), `${family} ${W}x${D}`).toEqual(own);
      }
    });
  }

  it("has no generator for a word outside the catalogue, which stays a grey box", () => {
    expect(t0LocalParts("lectern", 1200, 600)).toBeNull();
    expect(assetFor("lectern")).toBe("greybox");
  });
});

/**
 * The core's family → material table (`FIXTURE_FAMILY_MATERIALS`, a public export since the
 * `rendered` theme, PR #460), read off the root as a consumer would and feature-detected: a
 * published core older than that has no such export (the peer floor is 1.57).
 */
function familyTable(): Readonly<Record<string, { primary: string; secondary?: string }>> {
  const t = (core as unknown as { FIXTURE_FAMILY_MATERIALS?: Record<string, { primary: string; secondary?: string }> })
    .FIXTURE_FAMILY_MATERIALS;
  if (!t) throw new Error("the core exports no FIXTURE_FAMILY_MATERIALS");
  return t;
}

describe("V5, V6: the catalogue's names", () => {
  // Read the canonical name and all aliases from each typed drawer row. Material
  // strings belong to M(...) and must never enter the list of category names.
  const src = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "../../../src/elements/fixtures-glyphs.ts"),
    "utf8",
  );
  const tableStart = src.indexOf("const DRAW_BY_FAMILY = {");
  const tableEnd = src.indexOf("\n} as const satisfies", tableStart);
  if (tableStart < 0 || tableEnd < 0) throw new Error("cannot find DRAW_BY_FAMILY in the core source");
  const table = src.slice(tableStart, tableEnd);
  const row = /^ {2}([a-z0-9_]+): \[\w+, M\("[a-z0-9_]+"(?:, "[a-z0-9_]+")?\)((?:, "[a-z0-9_]+")*)\],\r?$/gm;
  const rows = [...table.matchAll(row)].map((m) => [
    m[1] as string,
    ...[...(m[2] as string).matchAll(/"([a-z0-9_]+)"/g)].map((w) => w[1] as string),
  ]);
  const builtBy = (word: string): string | undefined => {
    const a = assetFor(word);
    return a === "greybox" ? undefined : a;
  };

  it("reads the core's table, every row of it: one per family of the core's public material table", () => {
    // The family grouping is not exported, so the rows are read from source; their count and their
    // canonical names are held to the public `FIXTURE_FAMILY_MATERIALS` (one entry per family), so
    // a row the regex misses cannot pass unseen.
    expect(rows.map((r) => r[0])).toEqual(Object.keys(familyTable()));
    expect(rows.map((r) => r[0]).sort()).toEqual(Object.keys(familyTable()).sort());
    expect(rows).toHaveLength(Object.keys(familyTable()).length);
    expect(rows).toContainEqual(["sofa_l", "corner_sofa"]);
    expect(rows).toContainEqual(["bathtub", "tub", "bath"]);
  });

  // V-D2 (red-team S3, PR #461): a family's 2D tint and its 3D material name the same thing, so the
  // core's primary and secondary for every built family are among its T0 slots.
  it("builds every family with the core's primary and secondary material among its slots", () => {
    const bad: string[] = [];
    for (const [family, m] of Object.entries(familyTable())) {
      const asset = assetFor(family);
      if (asset === "greybox") continue;
      const slots: readonly string[] = T0_MATERIALS[asset.slice(3)] ?? [];
      for (const want of [m.primary, m.secondary]) {
        if (want !== undefined && !slots.includes(want)) bad.push(`${family} (${asset}) lacks ${want}`);
      }
    }
    expect(bad).toEqual([]);
  });

  // The core draws a hob and a cooktop with the stove's symbol; in 3D they have no oven (issue #2781).
  // So their `appliance` tint, the oven door, is on purpose not among the cooktop's slots.
  const SPLIT: Readonly<Record<string, readonly string[]>> = { stove: ["t0:stove", "t0:cooktop", "t0:cooktop"] };
  it("registers every word of a built family's row, all to one generator but a split row's, and no word the catalogue lacks", () => {
    for (const f of Object.keys(SPLIT)) expect(rows.map((r) => r[0])).toContain(f);
    for (const row of rows) {
      const split = SPLIT[row[0] as string];
      if (split) {
        expect(row.map(builtBy), row.join(",")).toEqual(split);
        continue;
      }
      const assets = new Set(row.map(builtBy));
      if (!row.some((w) => builtBy(w))) continue;
      expect([...assets], row.join(",")).toHaveLength(1);
      expect(assets.has(undefined), row.join(",")).toBe(false);
    }
    const words = new Set(rows.flat());
    for (const names of Object.values(T0_FAMILIES)) for (const n of names) expect(words.has(n), n).toBe(true);
  });

  // The cards' lists (archlang-lab/plans/visual-assets/cards.md): no grey box for a family of these batches.
  const BATCHES: Record<string, string[]> = {
    V3: [
      "bed",
      "sofa",
      "table",
      "dining_table",
      "rug",
      "wardrobe",
      "fridge",
      "counter",
      "kitchen_sink",
      "stove",
      "shower",
      "wc",
      "basin",
    ],
    V5: [
      "double_bed",
      "nightstand",
      "armchair",
      "coffee_table",
      "tv_unit",
      "chair",
      "stool",
      "bench",
      "desk",
      "office_chair",
      "bookshelf",
      "sofa_l",
      "piano",
      "bunk_bed",
      "crib",
      "dresser",
      "vanity",
      "fireplace",
      "radiator",
      "sideboard",
      "loveseat",
      "chaise",
      "tv",
      "coat_rack",
      "shoe_cabinet",
      "mirror",
    ],
    V6: [
      "bathtub",
      "oven",
      "dishwasher",
      "island",
      "upper_cabinet",
      "washer",
      "dryer",
      "bidet",
      "urinal",
      "laundry_sink",
      "water_heater",
      "range_hood",
      "microwave",
      "bar_counter",
    ],
    V7: [
      "plant",
      "tree",
      "conifer",
      "shrub",
      "hedge",
      "car",
      "bicycle",
      "motorcycle",
      "bbq",
      "outdoor_table",
      "outdoor_chair",
      "umbrella",
      "sun_lounger",
      "hot_tub",
      "swing",
      "trampoline",
      "bin",
      "mailbox",
      "ev_charger",
      "pergola",
      "sandpit",
      "fire_pit",
      "shed",
      "clothesline",
      "meeting_table",
      "reception_desk",
      "filing_cabinet",
      "locker",
      "pool_table",
      "treadmill",
    ],
    // The twenty new core families (PR #462), built in the same card (V-D6).
    V8: [
      "floor_lamp",
      "side_table",
      "console_table",
      "ottoman",
      "bean_bag",
      "pantry",
      "towel_rail",
      "palm",
      "flower_bed",
      "boulder",
      "picnic_table",
      "slide",
      "bollard",
      "bike_rack",
      "raised_bed",
      "whiteboard",
      "printer",
      "server_rack",
      "hospital_bed",
      "workstation",
    ],
    // The sixteen families of product-roadmap RM8.9, built in the same card (V-D6).
    "RM8.9": [
      "wall_ac",
      "condenser",
      "chest_freezer",
      "wine_fridge",
      "display_cabinet",
      "folding_screen",
      "daybed",
      "pool",
      "garden_gate",
      "gazebo",
      "greenhouse",
      "wall_art",
      "climber",
      "bamboo",
      "potted_tree",
      "stepping_stones",
    ],
    "RM9.1031": ["squat_wc"],
  };
  for (const [card, families] of Object.entries(BATCHES)) {
    it(`builds every family of ${card}, and every alias of each, from a T0 generator`, () => {
      for (const f of families) {
        const row = rows.find((r) => r[0] === f);
        expect(row, f).toBeDefined();
        for (const w of row ?? []) expect(assetFor(w), w).toMatch(/^t0:/);
      }
    });
  }

  // V7 built the last catalogued families (the twenty new ones of PR #462 with them): a word the
  // core can draw is never a grey box, and a new family ships its generator with it (V-D6). The
  // cards' lists are the whole catalogue, and every word of it, alias or canonical, is built.
  it("builds every catalogued family: no word of the core's table is a grey box", () => {
    expect(rows.flat().filter((w) => assetFor(w) === "greybox")).toEqual([]);
    expect(Object.values(BATCHES).flat().sort()).toEqual(rows.map((r) => r[0]).sort());
    // Every canonical family of the core's public material table has a generator.
    expect(Object.keys(familyTable()).filter((f) => assetFor(f) === "greybox")).toEqual([]);
    // And every word the core's public manifest lists (`buildManifest().fixtureCategories`, the
    // flattened family table) — red-team N6.
    const words = core.buildManifest("test").fixtureCategories;
    expect(words.length).toBe(rows.flat().length);
    expect(words.filter((w) => assetFor(w) === "greybox")).toEqual([]);
  });
});

describe("V5: a handed family is built as the plan draws it", () => {
  /** A piece at the origin, `w` × `d` mm on the plan, turned `rotate`, reflected or not. */
  const piece = (family: string, w: number, d: number, rotate: number, mirror: boolean): Furniture => ({
    id: "p",
    source: { kind: "furniture", id: "p" },
    category: family,
    centre: [0, 0],
    size: { w: w * 1000, d: d * 1000 },
    yawDeg: rotate === 0 ? 0 : -rotate,
    asset: `t0:${family}`,
    ...(mirror ? { mirror: true as const } : {}),
  });
  /** Every vertex of the built piece in plan (x, up, y), optionally reflected across plan x or y. */
  const cloud = (shells: Array<Shell | null>, flip?: 0 | 2): string[] =>
    shells
      .flatMap((s) => {
        const out: string[] = [];
        for (let i = 0; s && i < s.positions.length; i += 3) {
          const p = [s.positions[i], s.positions[i + 1], s.positions[i + 2]] as number[];
          if (flip !== undefined) p[flip] = -(p[flip] as number) || 0;
          out.push(`${s.slot}|${p.join(",")}`);
        }
        return out;
      })
      .sort();

  it("lists exactly the families the core draws handed in their shape", () => {
    // `test/glyph-chirality.test.ts`'s survey also finds the mailbox, the charge point (and the
    // bed, the desk …) handed: by a detail (a flag, a plug), which the model leaves out (V5–V7).
    expect([...T0_HANDED].sort()).toEqual(["bicycle", "chaise", "motorcycle", "piano", "reception_desk", "sofa_l"]);
  });

  // A bicycle and a motorcycle are read off their own long axis (`axisPt`, glyphs-outdoor.ts):
  // laid along the width the front (the handlebar, the front wheel) is at the RIGHT, +x; stood
  // along the depth the front is at +z and the drawing is symmetric across the width (V7).
  for (const family of ["bicycle", "motorcycle"]) {
    it(`${family}: the front is at +x laid along the width, and nothing is handed stood along the depth (\`draw${family === "bicycle" ? "Bicycle" : "Motorcycle"}\`, glyphs-outdoor.ts)`, () => {
      for (const [W, D] of [
        [1800, 600],
        [2200, 900],
        [600, 600],
      ] as const) {
        expect(handedAt(family, W, D), `${W}x${D}`).toBe(true);
        const parts = t0LocalParts(family, W, D) ?? [];
        // The handlebar: the widest part across, high up.
        const bar = parts.filter((p) => p.y0 >= 990).reduce((a, b) => (b.z1 - b.z0 > a.z1 - a.z0 ? b : a));
        expect((bar.x0 + bar.x1) / 2, `${W}x${D}: bar at the front, +x`).toBeGreaterThan(0);
      }
      for (const [W, D] of [
        [600, 1800],
        [900, 2200],
      ] as const) {
        expect(handedAt(family, W, D), `${W}x${D}`).toBe(false);
        const parts = t0LocalParts(family, W, D) ?? [];
        const bar = parts.filter((p) => p.y0 >= 990).reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
        expect((bar.z0 + bar.z1) / 2, `${W}x${D}: bar at the front, +z`).toBeGreaterThan(0);
      }
    });
  }

  it("reception_desk: the return is on the LEFT and the staff chair in the open front-right quadrant (`drawReceptionDesk`, glyphs-misc.ts: the return at `x0`, the chair at 0.62 of the width)", () => {
    for (const [W, D] of sizesOf) {
      const parts = t0LocalParts("reception_desk", W, D) ?? [];
      const runZ = -D / 2 + D * 0.42;
      // Everything raised along the outer faces (the fascia, the ledge) that reaches in front of
      // the back run: the return's.
      const front = parts.filter((p) => p.y0 >= 770 && p.z1 > runZ + 1 && (p.mat === "wood" || p.mat === "stone"));
      expect(front.length, `${W}x${D}`).toBeGreaterThan(0);
      for (const p of front) expect(p.x1, `${W}x${D}: the return at the left`).toBeLessThan(0);
      const seat = parts.find((p) => p.mat === "fabric" && p.y0 === 430);
      expect(((seat?.x0 ?? 0) + (seat?.x1 ?? 0)) / 2, `${W}x${D}: chair right of centre`).toBeGreaterThan(0);
      expect(((seat?.z0 ?? 0) + (seat?.z1 ?? 0)) / 2, `${W}x${D}: chair in front of the run`).toBeGreaterThan(runZ);
    }
  });

  // Each handed generator's own hand IS the core drawing's hand (red-team S4, PR #461): local +x is
  // the symbol frame's +x (right on the page), local −z its top (the back).
  const sizesOf: Array<[number, number]> = [
    [2600, 1600],
    [1600, 800],
    [1400, 1400],
    [1500, 2100],
    [3200, 1800],
  ];
  it("sofa_l: the return is on the LEFT, the front-right quadrant open (`drawSofaL`, glyphs-living.ts:594-595: the second arm at `x0`, the foot of the return)", () => {
    for (const [W, D] of sizesOf) {
      const R = Math.min(D * 0.56, W * 0.35);
      const parts = t0LocalParts("sofa_l", W, D) ?? [];
      // Everything in front of the back run: the return's seats, back cushions and arm.
      const front = parts.filter((p) => p.z0 >= -D / 2 + R);
      expect(front.length, `${W}x${D}`).toBeGreaterThan(1);
      const area = front.reduce((s, p) => s + (p.x1 - p.x0) * (p.z1 - p.z0), 0);
      const cx = front.reduce((s, p) => s + ((p.x0 + p.x1) / 2) * (p.x1 - p.x0) * (p.z1 - p.z0), 0) / area;
      expect(cx, `${W}x${D}: return's x-centroid`).toBeLessThan(0);
      expect(Math.max(...front.map((p) => p.x1)), `${W}x${D}: nothing in the open quadrant`).toBeLessThanOrEqual(
        -W / 2 + R,
      );
    }
  });

  it("chaise: the one arm is on the LEFT and the right end open (`drawChaise`, glyphs-living.ts:978: the arm at `r.x`)", () => {
    for (const [W, D] of sizesOf) {
      const parts = t0LocalParts("chaise", W, D) ?? [];
      const arms = parts.filter((p) => p.mat === "fabric" && p.y1 === 620);
      expect(arms, `${W}x${D}`).toHaveLength(1);
      expect(arms[0]?.x0, `${W}x${D}: arm at the left edge`).toBe(-W / 2);
      expect((arms[0]?.x1 ?? 0) < 0, `${W}x${D}: arm left of centre`).toBe(true);
    }
  });

  it("piano: the straight bass side is at +x and the tail on the right (`grandCase`, glyphs-living.ts:689: the tail circle at `x1 - rt`)", () => {
    for (const [W, D] of sizesOf) {
      const parts = t0LocalParts("piano", W, D) ?? [];
      const body = parts.find((p) => p.y0 === 600 && p.y1 === 700);
      if (!body) throw new Error("no case");
      const ring = sectionRing(body.x0, body.x1, body.z0, body.z1, body);
      const right = ring.filter(([x]) => x === Math.round((W / 2) * 1000)).map(([, z]) => z);
      const len = (body.z1 - body.z0) * 1000;
      // The bass side runs straight at +x from the keyboard to 80% of the case's length.
      expect(Math.max(...right) - Math.min(...right), `${W}x${D}: straight +x side`).toBeGreaterThanOrEqual(0.8 * len);
      const left = ring.filter(([x]) => x === Math.round((-W / 2) * 1000)).map(([, z]) => z);
      expect(Math.max(...left) - Math.min(...left), `${W}x${D}: short cheek at −x`).toBeLessThan(0.4 * len);
      const tail = ring.reduce((a, b) => (b[1] > a[1] ? b : a));
      expect(tail[0], `${W}x${D}: tail on the right`).toBeGreaterThan(0);
    }
  });

  it("reads each storey's reflections from its own Plan JSON page (a multi-storey plan)", () => {
    const two = `plan "t" { units mm grid 50
  level 1 { wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close } room id=r at (0,0) size 6000x4000 label "A" furniture chaise at (500,500) size 1600x800 }
  level 2 { wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close } room id=r at (0,0) size 6000x4000 label "B" furniture chaise at (500,500) size 1600x800 mirror furniture chaise at (500,2000) size 1600x800 }
}`;
    const r = adaptPlan(two, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    expect(validateScene3D(r.scene)).toEqual([]);
    expect(r.scene.levels.map((lv) => lv.furniture.map((f) => [f.id, f.asset, f.mirror ?? false]))).toEqual([
      [["chaise_1", "t0:chaise", false]],
      [
        ["chaise_1", "t0:chaise", true],
        ["chaise_2", "t0:chaise", false],
      ],
    ]);
  });

  it("calls a reflection unknown on every storey when Plan JSON's pages do not match the storeys", () => {
    const one = plan("furniture chaise at (500,500) size 1600x800 mirror");
    expect(mirroredIds(one, WORLD, 1)).toEqual([new Set(["chaise_1"])]);
    // The one page of a single-storey plan cannot be matched to two storeys: unknown, both.
    expect(mirroredIds(one, WORLD, 2)).toEqual([null, null]);
  });

  for (const family of ["sofa_l", "chaise", "piano", "reception_desk", "bicycle", "motorcycle"]) {
    it(`${family}: a reflected piece is the plain one reflected across its own width, at every quarter turn`, () => {
      for (const [w, d] of [
        [2600, 1600],
        [1600, 800],
        [1400, 1400],
        [1200, 2000],
      ] as const) {
        for (const rotate of [0, 90, 180, 270]) {
          const [pw, pd] = rotate % 180 === 0 ? [w, d] : [d, w];
          const plain = t0Shells(piece(family, pw, pd, rotate, false), 0)?.shells ?? [];
          const flipped = t0Shells(piece(family, pw, pd, rotate, true), 0)?.shells ?? [];
          // The piece's width runs along plan x unturned, along plan y at a quarter turn.
          const axis = rotate % 180 === 0 ? 0 : 2;
          const what = `${family} ${w}x${d} rotate ${rotate}`;
          expect(cloud(flipped), what).toEqual(cloud(plain, axis));
          // A bicycle stood along its depth is its own reflection: the plan's reflection changes nothing.
          if (handedAt(family, w, d)) expect(cloud(flipped), `${what}: handed`).not.toEqual(cloud(plain));
          else expect(cloud(flipped), `${what}: symmetric here`).toEqual(cloud(plain));
          for (const s of flipped) {
            expect(s, what).not.toBeNull();
            if (!s) continue;
            expect(openEdges(s), `${what}: closed`).toBe(0);
            expect(signedVolume(s), `${what}: outward`).toBeGreaterThan(0);
          }
        }
      }
    });
  }

  const plan = (body: string) =>
    `plan "t" { units mm grid 50 wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close } room id=r at (0,0) size 8000x6000 label "R" ${body} }`;
  const scene = (body: string) => {
    const r = adaptPlan(plan(body), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    expect(validateScene3D(r.scene)).toEqual([]);
    return r.scene;
  };

  it("reads a piece's reflection from the core's Plan JSON: its own `mirror` and a reflecting `place`", () => {
    const own = scene(
      "furniture sofa_l at (500,500) size 2600x1600 mirror furniture sofa_l at (500,3500) size 2600x1600",
    );
    expect(own.levels[0]?.furniture.map((f) => [f.id, f.mirror ?? false])).toEqual([
      ["sofa_l_1", true],
      ["sofa_l_2", false],
    ]);
    const placed = scene(
      "component c() { furniture chaise at (0,0) size 1600x800 furniture bed at (0,1000) size 1500x2000 } place c() as a at (500,500) place c() as b at (4000,500) mirror x",
    );
    expect(placed.levels[0]?.furniture.map((f) => [f.id, f.mirror ?? false])).toEqual([
      ["a.chaise_1", false],
      ["a.bed_2", false],
      ["b.chaise_1", true],
      // A symmetric asset is its own reflection: the fact is not recorded on it.
      ["b.bed_2", false],
    ]);
    const mesh = buildMesh(placed);
    expect(mesh.nodes.find((n) => n.id === "b.chaise_1")?.extras.mirror).toBe(true);
    expect(mesh.nodes.find((n) => n.id === "a.chaise_1")?.extras).not.toHaveProperty("mirror");
  });

  it("stands a handed piece as a grey box, ledgered, when the reflection is unknown", async () => {
    const { buildScene3D } = await import("../src/scene3d/build.js");
    const { resolvePlan } = await import("@chanmeng666/archlang");
    const res = resolvePlan(plan("furniture piano at (500,500) size 1400x1400"), {});
    if (!res.ir) throw new Error("no ir");
    const sc = buildScene3D([{ level: 1, ir: res.ir }], { coreVersion: "x" });
    expect(sc.levels[0]?.furniture[0]?.asset).toBe("greybox");
    expect(sc.meta.assumptions).toContainEqual(
      expect.objectContaining({ id: "piano_1", rule: "furniture-handed-mirror-unknown", value: "greybox" }),
    );
    const known = buildScene3D([{ level: 1, ir: res.ir }], { coreVersion: "x", mirrored: [new Set()] });
    expect(known.levels[0]?.furniture[0]?.asset).toBe("t0:piano");
  });

  it("uses a plain block of its outline for an outlined piece, and says so", () => {
    const sc = scene(
      "furniture island id=i polygon (500,500) (2500,500) (2500,1000) (1000,1000) (1000,2000) (500,2000)",
    );
    expect(sc.levels[0]?.furniture[0]).toMatchObject({
      asset: "greybox",
      size: { w: 2_000_000, d: 1_500_000 },
      outline: [
        [500_000, 500_000],
        [2_500_000, 500_000],
        [2_500_000, 1_000_000],
        [1_000_000, 1_000_000],
        [1_000_000, 2_000_000],
        [500_000, 2_000_000],
      ],
    });
    expect(sc.meta.assumptions).toContainEqual(
      expect.objectContaining({ id: "i", rule: "furniture-polygon-as-outline-block", value: "greybox" }),
    );
  });

  // Red-team N3, PR #463: only a piece handed at ITS size needs its reflection. A bicycle laid
  // along its width is greyed when that is unknown; one stood along its depth is symmetric there
  // and is built. `size` is the plan box: turned a quarter, a 600 x 1800 box is a piece 1800 wide
  // in its own frame (handed), an 1800 x 600 one a piece stood on end (symmetric).
  it("greys a bicycle for an unknown reflection only where it is handed at its own size", async () => {
    const { buildScene3D } = await import("../src/scene3d/build.js");
    const { resolvePlan } = await import("@chanmeng666/archlang");
    const res = resolvePlan(
      plan(
        "furniture bicycle at (500,500) size 1800x600 furniture bicycle at (500,2000) size 600x1800 furniture bicycle at (3000,2000) size 600x1800 rotate 90 furniture bicycle at (3000,4500) size 1800x600 rotate 90",
      ),
      {},
    );
    if (!res.ir) throw new Error("no ir");
    const sc = buildScene3D([{ level: 1, ir: res.ir }], { coreVersion: "x" });
    expect(sc.levels[0]?.furniture.map((f) => [f.id, f.asset])).toEqual([
      ["bicycle_1", "greybox"],
      ["bicycle_2", "t0:bicycle"],
      ["bicycle_3", "greybox"],
      ["bicycle_4", "t0:bicycle"],
    ]);
    expect(sc.meta.assumptions.filter((a) => a.rule === "furniture-handed-mirror-unknown").map((a) => a.id)).toEqual([
      "bicycle_1",
      "bicycle_3",
    ]);
  });
});

// Red-team S1, PR #463: the seat counts are the core's own, on the UNROUNDED band (since RM9.934 read
// from `symbolSeating`; the formulas below are written out here to check that), so at a .5 tie (outdoor_table 363 x 220: 3 a side in the drawing) the model rounds the same way.
// The core's formulas, from the glyphs they draw (glyphs-outdoor.ts `drawOutdoorTable`,
// glyphs-misc.ts `drawMeetingTable` and `drawWorkstation`).
describe("seat counts agree with the core's drawing at every tie size (red-team S1)", () => {
  const cl = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
  const CORE: Record<
    string,
    {
      per: (W: number, D: number, band: number) => number;
      total: (W: number, D: number, n: number) => number;
      frac: number;
      max: number;
    }
  > = {
    outdoor_table: {
      frac: 0.22,
      max: 4,
      per: (W, D, band) => (W >= D ? W - 2 * band : D - 2 * band) / (2.2 * band),
      total: (W, D, n) => (Math.abs(W - D) <= 0.2 * Math.max(W, D) ? 4 : 2 * n + 2),
    },
    meeting_table: {
      frac: 0.22,
      max: 6,
      per: (W, D, band) => (W >= D ? W - 2 * band : D - 2 * band) / (2.2 * band),
      total: (_W, _D, n) => 2 * n + 2,
    },
    dining_table: {
      frac: 0.22,
      max: 4,
      per: (W, D, band) => (W >= D ? W - 2 * band : D - 2 * band) / (2.2 * band),
      total: (_W, _D, n) => 2 * n + 2,
    },
    workstation: {
      frac: 0.26,
      max: 4,
      per: (W, D, band) => (W >= D ? W : D) / (2.2 * band),
      total: (_W, _D, n) => 2 * n,
    },
  };
  /** The chairs a piece is built with: the parts that reach the chairs' 820 mm back. */
  const chairs = (family: string, W: number, D: number): number =>
    (t0LocalParts(family, W, D) ?? []).filter(
      (p) => p.y1 === 820 && p.mat === (family === "outdoor_table" ? "wood" : "fabric"),
    ).length;
  for (const [family, c] of Object.entries(CORE)) {
    it(`${family}: the model's chairs are the drawing's at every size where the band's rounding would tip the count`, () => {
      const ties: Array<[number, number]> = [];
      for (let W = 150; W <= 2400; W++) {
        for (let D = 150; D <= 2400; D += 1) {
          const band = Math.min(W, D) * c.frac;
          const snapped = Math.round(band * 64) / 64;
          if (Math.round(c.per(W, D, band)) !== Math.round(c.per(W, D, snapped))) ties.push([W, D]);
        }
      }
      // The sweep finds the sizes the red team reported (e.g. 363 x 220 for the patio table).
      expect(ties.length, family).toBeGreaterThan(0);
      for (const [W, D] of ties.slice(0, 400)) {
        const n = cl(Math.round(c.per(W, D, Math.min(W, D) * c.frac)), 1, c.max);
        expect(chairs(family, W, D), `${family} ${W}x${D}`).toBe(c.total(W, D, n));
      }
    });
  }
  it("outdoor_table 363 x 220 seats three a side, as the core draws it", () => {
    expect(chairs("outdoor_table", 363, 220)).toBe(2 * 3 + 2);
  });
});

describe("V1 palette", () => {
  it("gives every slot but body one entry, a colour, an alpha, glass translucent", () => {
    expect(Object.keys(PALETTE).sort()).toEqual(MATERIAL_SLOTS.filter((s) => s !== "body").sort());
    for (const [slot, m] of Object.entries(PALETTE)) {
      expect(m.srgb, slot).toMatch(/^#[0-9a-f]{6}$/);
      expect(m.alpha, slot).toBeGreaterThan(0);
      expect(m.alpha, slot).toBeLessThanOrEqual(1);
    }
    expect(PALETTE.glass.alpha).toBeLessThan(1);
    // Six or more visibly different materials in one frame (programme success): distinct colours.
    expect(new Set(Object.values(PALETTE).map((m) => m.srgb)).size).toBe(Object.keys(PALETTE).length);
  });

  it("converts sRGB to linear for the GLB exactly at the ends and monotonically between", () => {
    expect(linearRgb("#000000")).toEqual([0, 0, 0]);
    expect(linearRgb("#ffffff")).toEqual([1, 1, 1]);
    expect(linearRgb("#808080")[0]).toBeCloseTo(0.2159, 4);
  });

  it("keeps the light theme's colour and pulls the dark theme's toward its furniture colour", () => {
    expect(slotColour("wood", "light", "#3f6a8f")).toBe(PALETTE.wood.srgb);
    expect(slotColour("wood", "dark", "#000000")).toMatch(/^#[0-9a-f]{6}$/);
    expect(slotColour("linen", "dark", "#3f6a8f")).not.toBe(PALETTE.linen.srgb);
  });

  it("gives the building and its floor finishes their own colours, apart from each other (V9)", () => {
    const all = { ...KIND_PALETTE, ...FINISH_PALETTE, ...PALETTE };
    for (const [k, m] of Object.entries(all)) {
      expect(m.srgb, k).toMatch(/^#[0-9a-f]{6}$/);
      expect(m.alpha, k).toBeGreaterThan(0);
      expect(m.alpha, k).toBeLessThanOrEqual(1);
    }
    // Walls, floors, slab, doors, frames and glass each read apart from one another.
    const building = [
      KIND_PALETTE.wall,
      KIND_PALETTE.slab,
      KIND_PALETTE.door,
      KIND_PALETTE["window:frame"],
      KIND_PALETTE["window:glass"],
      ...Object.values(FINISH_PALETTE),
    ].map((m) => m.srgb);
    expect(new Set(building).size).toBe(building.length);
    expect(KIND_PALETTE["window:glass"].alpha).toBeLessThan(1);
    expect(KIND_PALETTE["wall:demolish"].alpha).toBeLessThan(1);
    expect(finishColour("timber", "light", "#000000")).toBe(FINISH_PALETTE.timber.srgb);
    expect(finishColour("timber", "dark", THEMES.dark.colors.floor!)).not.toBe(FINISH_PALETTE.timber.srgb);
  });

  it("groups a node's shells by slot in palette order, body first", () => {
    const s = (slot?: Shell["slot"]): Shell => ({ positions: [], indices: [], ...(slot ? { slot } : {}) });
    const g = slotGroups([s("metal"), s(), s("wood"), s("metal")]);
    expect(g.map((x) => [x.slot, x.shells.length])).toEqual([
      ["body", 1],
      ["wood", 1],
      ["metal", 2],
    ]);
  });
});
