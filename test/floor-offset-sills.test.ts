/**
 * A window between two rooms on different floors (RM9.1097): the furniture rules read its sill from the floor the
 * piece stands on. The sill is written from the higher floor, so each plan is held against one with no `floor_offset`
 * whose sill is written as high as it stands above that piece's own floor.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";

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
});
