/** grid-snap rounding. */

import { resolve } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, planToJson } from "../src/index.js";
import { parse } from "../src/parser.js";

/**
 * Grid snapping (`snapToGrid`, `src/num-format.ts`): a coordinate goes to the nearest multiple of
 * `grid`, and one halfway between two goes away from zero, so `-150` on `grid 100` is `-200` as
 * `150` is `200`. Until card RM1.5b it was `Math.round(v / grid) * grid`, which sends a half
 * toward +∞ and gave `-100` (backlog M.9, ruled by RM-D135; the owner re-took the two negative
 * values below under RM-D400). These tests pin the half both ways, plus the grid-0 passthrough.
 */
function roomAt(src: string): { x: number; y: number } {
  const { plan } = parse(src);
  const { ir, diagnostics } = resolve(plan!);
  expect(diagnostics).toEqual([]);
  const room = ir.elements.find((e) => e.kind === "room") as { at: { x: number; y: number } };
  return room.at;
}

const at = (grid: number, x: number, y: number) =>
  `plan "G" { grid ${grid} room id=r at (${x},${y}) size 1000x1000 label "R" }`;

describe("grid-snap rounding", () => {
  it("rounds a positive half up (away from zero)", () => {
    expect(roomAt(at(100, 50, 150))).toEqual({ x: 100, y: 200 }); // 0.5→1, 1.5→2
    expect(roomAt(at(100, 250, 350))).toEqual({ x: 300, y: 400 }); // 2.5→3, 3.5→4
  });

  it("rounds down below the half", () => {
    expect(roomAt(at(100, 149, 101))).toEqual({ x: 100, y: 100 });
  });

  it("rounds a negative half away from zero, as the positive half goes", () => {
    // -1.5 → -2 → -200 ; -2.5 → -3 → -300 (was -100 and -200: a half toward +∞)
    expect(roomAt(at(100, -150, -250))).toEqual({ x: -200, y: -300 });
  });

  it("snaps a decimal tie and its neighbours in both the summary and Plan JSON", () => {
    for (const sign of [1, -1]) {
      for (const [x, expected] of [
        [651.299, 601.2],
        [651.3, 701.4],
        [651.301, 701.4],
      ] as const) {
        const src = `plan "X" { grid 100.2 room at (${sign * x},0) size 3006x3006 }`;
        const d = describePlan(src);
        expect(d.diagnostics).toEqual([]);
        expect(d.rooms[0]!.bbox.x).toBe(sign * expected);
        expect(planToJson(src).json!.rooms[0]!.x).toBe(sign * expected);
      }
    }
  });

  it("snaps exact multiples to themselves", () => {
    expect(roomAt(at(50, 2000, 3000))).toEqual({ x: 2000, y: 3000 });
  });

  it("does not snap when grid is 0 (passthrough)", () => {
    expect(roomAt(at(0, 123, 77))).toEqual({ x: 123, y: 77 });
  });
});

it("keeps a half-inch gap on an inch grid for relative, strip and coordinate placements", () => {
  const first = "room id=a at (0,0) size 2819.4x3048";
  for (const body of [
    `${first}\nroom id=b right-of a gap 12.7 size 3048x3048`,
    "strip right at (0,0) gap 12.7 height 3048 { room id=a size 2819.4 room id=b size 3048 }",
    `${first}\nroom id=b at (2832.1,0) size 3048x3048`,
  ]) {
    const source = (walls = "") => `plan "P" {\ngrid 25.4\n${body}\n${walls}\n}`;
    const d = describePlan(source());
    expect(d.ok).toBe(true);
    expect(d.rooms[1]!.bbox.x).toBe(112 * 25.4);
    expect(compile(source()).svg).toContain('<polygon points="2844.8,0 ');
    const derived = compile(source("walls from rooms exterior 203.2 partition 101.6"));
    expect(derived.diagnostics.map((v) => v.code)).toContain("E_ROOMS_NOT_TILING");
  }
});
