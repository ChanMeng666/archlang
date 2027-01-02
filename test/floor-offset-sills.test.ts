/**
 * A window between two rooms on different floors (RM9.1097): the furniture rules read its sill from the floor the
 * piece stands on. The sill is written from the higher floor, so each plan is held against one with no `floor_offset`
 * whose sill is written as high as it stands above that piece's own floor.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, lintWithCoverage } from "../src/index.js";

const CODES = new Set(["W_FURNITURE_OVER_WINDOW", "W_HOB_UNDER_WINDOW", "W_BED_HEAD_AT_WINDOW"]);

/** A piece against the wall between "a" (left) and "b", a window in that wall behind it. */
interface Case {
  a: number;
  b: number;
  sill: number;
  side: "a" | "b";
  piece: string;
  category?: string;
}
const SIZE: Record<string, [w: number, d: number]> = {
  bookcase: [1500, 300],
  stove: [600, 600],
  sofa: [1500, 800],
  bed: [1500, 2000],
};

function plan({ a, b, sill, side, piece, category = "partition" }: Case, written = true): string {
  const offset = (n: number) => (written ? ` floor_offset ${n}` : "");
  const [w, d] = SIZE[piece]!;
  const t = 50;
  const x = side === "a" ? 4000 - t - d : 4000 + t;
  return `plan "W" {
  height 6000
  room id=a at (0,0) size 4000x4000 uses living${offset(a)}
  room id=b at (4000,0) size 4000x4000 uses living${offset(b)}
  wall id=p ${category} thickness 100 { (4000,0) (4000,4000) }
  window id=m at (4000,2000) width 1500 wall p sill ${sill} head ${sill + 1200}
  furniture ${piece} id=f at (${x},${2000 - w / 2}) size ${w === d ? `${w}x${d}` : `${d}x${w}`} rotate ${side === "a" ? 90 : 270}
}
`;
}

const found = (src: string): [string, string][] => {
  expect(compile(src).errors).toEqual([]);
  return lint(src).flatMap((d) => (d.code && CODES.has(d.code) ? [[d.code, d.message] as [string, string]] : []));
};
const covers = (src: string): string => {
  const c = describe(src, { facts: ["clearances"] }).clearances!;
  return JSON.stringify([c.tall_units, c.low_units, c.hobs]);
};

suite("the sill of a window between two floors", () => {
  it("is as high as it stands above the floor of the piece", () => {
    let warned = 0;
    let silent = 0;
    for (const piece of ["bookcase", "stove", "sofa", "bed"])
      for (const [a, b] of [
        [-1900, 0],
        [-1500, 0],
        [0, 900],
        [-400, 300],
        [600, 600],
      ] as const)
        for (const sill of [0, 300, 900])
          for (const side of ["a", "b"] as const) {
            const c: Case = { a, b, sill, side, piece, category: piece === "bed" ? "exterior" : "partition" };
            const own = sill + Math.max(a, b) - (side === "a" ? a : b);
            const flat = plan({ ...c, sill: own }, false);
            const mine = found(plan(c));
            expect(mine, JSON.stringify(c)).toEqual(found(flat));
            expect(covers(plan(c)), JSON.stringify(c)).toBe(covers(flat));
            if (mine.length > 0) warned++;
            else silent++;
          }
    expect(warned).toBeGreaterThan(20);
    expect(silent).toBeGreaterThan(20);
  }, 30_000);

  it("is silent on a window 2200 mm above the sunken floor, and quotes 1800 mm where it is that high", () => {
    const at = (a: number): Case => ({ a, b: 0, sill: 300, side: "a", piece: "bookcase" });
    expect(found(plan(at(-1900)))).toEqual([]);
    const hint = (src: string) =>
      lint(src)
        .find((d) => d.code === "W_FURNITURE_OVER_WINDOW")!
        .hints!.join(" ");
    expect(hint(plan(at(-1500)))).toContain("no higher than the sill (1800 mm above this floor) there instead");
    expect(hint(plan({ ...at(-1500), side: "b" }))).toContain("no higher than the sill (300 mm) there instead");
    // At 2100 mm above that floor and over, the window is a high one.
    expect(found(plan(at(-1799)))).toHaveLength(1);
    expect(found(plan(at(-1800)))).toEqual([]);
  });

  it("names the same sill beside one room, whatever its floor", () => {
    const one = (offset: string) =>
      `plan "O" {\n  height 6000\n  room id=a at (0,0) size 4000x4000 uses living${offset}\n  walls from rooms exterior 200 partition 100\n  window on a.right at center width 1500 sill 300 head 1500\n  furniture bookcase id=f at (3600,1250) size 300x1500 rotate 90\n  furniture bed id=g at (100,100) size 1500x2000\n}\n`;
    const all = (src: string) => lint(src).map((d) => [d.code, d.message, d.hints]);
    expect(found(one(""))).toHaveLength(1);
    for (const n of [-900, 0, 600]) expect(all(one(` floor_offset ${n}`))).toEqual(all(one("")));
  });

  it("offers a slide to where the sill is high enough above the piece's own floor", () => {
    // Two windows in one wall: the piece stands at the low one, and the only room to slide is in front of the other.
    type Two = readonly [piece: string, category: string, a: number, low: number, high: number];
    const two = ([piece, category, a, low, high]: Two, flat: boolean) => {
      const [w, d] = SIZE[piece]!;
      const up = flat ? -a : 0;
      return `plan "S" {\n  height 6000\n  room id=a at (0,0) size 4000x3400 uses bedroom${flat ? "" : ` floor_offset ${a}`}\n  room id=b at (4000,0) size 4000x3400 uses living\n  wall id=p ${category} thickness 100 { (4000,0) (4000,3400) }\n  window id=m at (4000,800) width 1400 wall p sill ${low + up} head ${low + up + 900}\n  window id=n at (4000,2600) width 1400 wall p sill ${high + up} head ${high + up + 900}\n  furniture ${piece} id=f at (${4000 - 50 - d},50) size ${d}x${w} rotate 90\n}\n`;
    };
    for (const args of [
      ["bookcase", "partition", -1900, 0, 300],
      ["bed", "exterior", -900, 300, 700],
    ] as const) {
      const hints = (flat: boolean) =>
        lint(two(args, flat))
          .filter((d) => d.code && CODES.has(d.code))
          .map((d) => d.hints!.join(" ").replace(" above this floor", ""));
      expect(hints(false)).toHaveLength(1);
      expect(hints(false)[0], args[0]).toMatch(/slide|move it/);
      expect(hints(false), args[0]).toEqual(hints(true));
    }
  });

  it("measures a worktop drawn from its back line at each of its segments, from the floor it stands on", () => {
    // Two floor-length windows, one behind each arm, and a second L in the room across the partition.
    const src = (a: number, b: number) => `plan "L" {
  height 6000
  room id=a at (0,0) size 4000x4000 uses living floor_offset ${a}
  room id=b at (4000,0) size 4000x4000 uses living floor_offset ${b}
  wall id=w exterior thickness 100 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,4000) }
  window id=n at (2500,0) width 1000 wall w sill 0 head 2000
  window id=m at (4000,2200) width 1000 wall p sill 0 head 2000
  furniture worktop id=u back (1000,50) (3950,50) (3950,3000) depth 600
  furniture worktop id=v back (4050,3000) (4050,50) (6500,50) depth 600
}
`;
    const low = (a: number, b: number) =>
      describe(src(a, b), { facts: ["clearances"] }).clearances!.low_units!.map((f) => [
        f.id,
        f.windows.map((w) => w.window),
      ]);
    expect(low(0, 0)).toEqual([
      ["u", ["n", "m"]],
      ["v", ["m"]],
    ]);
    // The window between the rooms is written from the higher floor, so it has a sill over the lower one.
    expect(low(0, 400)).toEqual([
      ["u", ["n"]],
      ["v", ["m"]],
    ]);
    expect(low(400, 0)).toEqual([["u", ["n", "m"]]]);
    for (const [a, b, n] of [
      [0, 0, 3],
      [0, 400, 2],
      [400, 0, 2],
    ] as const)
      expect(found(src(a, b))).toHaveLength(n);
  });

  it("gives a bed above the sill no height below 0", () => {
    const bed = (offset: number) =>
      `plan "B" {\n  height 3000\n  room id=a at (0,0) size 4000x4000 uses living floor_offset ${offset}\n  walls from rooms exterior 200 partition 100\n  window on a.right at center width 1500 sill 300 head 1500\n  furniture bed id=f at (4100,1250) size 2000x1500 rotate 270\n}\n`;
    // It is also a low piece against a window that reaches below its floor, which has a message of its own.
    const heads = (offset: number) =>
      found(bed(offset)).flatMap(([code, m]) => (code === "W_BED_HEAD_AT_WINDOW" ? [m] : []));
    expect(heads(-900)).toEqual([expect.stringMatching(/with a sill below the floor the bed stands on\.$/)]);
    expect(heads(-300)).toEqual([expect.stringMatching(/with a sill 0 mm above the floor\.$/)]);
  });

  it("files no skip for a curved window the flat plan files none for", () => {
    const round = (offset: string, sill: string) =>
      `plan "C" {\n  room id=a circle at (3000,3000) radius 3000 uses living${offset}\n  wall id=w exterior thickness 200 { (0,3000) arc (6000,3000) radius 3000 arc (0,3000) radius 3000 }\n  window at (3000,0) width 1200 wall w${sill}\n  furniture sofa at (2000,2000) size 2000x900\n}\n`;
    const skips = (src: string) => {
      const r = lintWithCoverage(src);
      return JSON.stringify(r.coverage).match(/curved-window-host/g)?.length ?? 0;
    };
    expect(skips(round(" floor_offset -900", ""))).toBe(skips(round("", "")));
    expect(skips(round("", ""))).toBe(0);
    expect(skips(round(" floor_offset -900", " sill 0"))).toBe(skips(round("", " sill 0")));
    expect(skips(round("", " sill 0"))).toBeGreaterThan(0);
  });
});
