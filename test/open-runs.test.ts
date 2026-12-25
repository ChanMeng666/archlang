/** What a demolished wall leaves open: less every wall that stays, to that wall's face, on a curve too (RM9.543). */

import { describe, expect, it } from "vitest";
import { closedStretches } from "../src/analyze/open-runs.js";
import { arcContainsRay, arcFromChord, distPointToArc } from "../src/geometry/arc.js";
import { distPointToSegment, segmentLength, segmentPointAlong, wallFaceProbes } from "../src/geometry.js";
import type { WallSegment } from "../src/geometry.js";
import { compile, describe as describePlan, lint } from "../src/index.js";

type P = [number, number];

const edges = (src: string) => {
  const d = describePlan(src);
  expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
  return (d.access?.edges ?? [])
    .filter((e) => !e.exterior)
    .map((e) => [e.doorId, e.between, Math.round(e.estimatedClearWidth)]);
};
const codes = (src: string) => lint(src).map((d) => d.code);

/** Two 4 × 4 m rooms in a 200 shell; the partition between them comes out. */
const pair = (more: string, map: (p: P) => P = (p) => p) => {
  const at = (x: number, y: number) => map([x, y]).join(",");
  const poly = (...ps: P[]) => ps.map(([x, y]) => `(${at(x, y)})`).join(" ");
  return `plan "P" {
  units mm
  wall id=shell exterior thickness 200 { ${poly([0, 0], [8000, 0], [8000, 4000], [0, 4000])} close }
  wall id=old partition thickness 100 status demolish { ${poly([4000, 0], [4000, 4000])} }
  ${more.replace(/\((-?\d+),(-?\d+)\)/g, (_, x: string, y: string) => `(${at(Number(x), Number(y))})`)}
  room id=hall polygon ${poly([0, 0], [4000, 0], [4000, 4000], [0, 4000])} uses hall
  room id=bed polygon ${poly([4000, 0], [8000, 0], [8000, 4000], [4000, 4000])} uses bedroom
  door id=front on shell at 22000 width 900
}`;
};

describe("a wall that stays closes what the demolished wall left open", () => {
  it("nothing in the way: open from shell face to shell face", () => {
    expect(edges(pair(""))).toEqual([["old", ["hall", "bed"], 3800]]);
  });

  const maps: [string, (p: P) => P][] = [
    ["as drawn", (p) => p],
    ["turned a quarter", ([x, y]) => [-y, x]],
    ["mirrored", ([x, y]) => [-x, y]],
  ];
  for (const [name, map] of maps) {
    it(`${name}: a new wall on the old line, or beside it, leaves no way through`, () => {
      for (const wall of ["(4000,0) (4000,4000)", "(4000,4000) (4000,0)", "(4060,0) (4060,4000)"]) {
        const src = pair(`wall id=nw partition thickness 150 status new { ${wall} }`, map);
        expect(edges(src)).toEqual([]);
        expect(codes(src)).toContain("W_ROOM_DISCONNECTED");
      }
    });

    it(`${name}: a new wall over part of the line leaves the rest, from its end to the shell's face`, () => {
      const src = pair("wall id=nw partition thickness 150 status new { (4000,0) (4000,3000) }", map);
      expect(edges(src)).toEqual([["old", ["hall", "bed"], 900]]);
    });
  }

  it("a door in the new wall is the one way through", () => {
    const src = pair(
      "wall id=nw partition thickness 150 status new { (4000,0) (4000,4000) }\n  door id=d on nw at 2000 width 900",
    );
    expect(edges(src)).toEqual([["d", ["hall", "bed"], 840]]);
    expect(codes(src)).not.toContain("W_ROOM_DISCONNECTED");
  });

  it("a wall that stops at the old one ends the run at its face, on either side", () => {
    expect(edges(pair("wall id=stub partition thickness 200 { (4000,1000) (5500,1000) }"))).toEqual([
      ["old", ["hall", "bed"], 800],
      ["old", ["hall", "bed"], 2800],
    ]);
  });

  it("a wall clear of the way through takes nothing, and one that also comes out closes nothing", () => {
    expect(edges(pair("wall id=far partition thickness 100 { (4200,1000) (5500,1000) }"))).toEqual([
      ["old", ["hall", "bed"], 3800],
    ]);
    const twice = edges(pair("wall id=old2 partition thickness 100 status demolish { (4000,0) (4000,4000) }"));
    expect(twice.map((e) => e[2])).toEqual([3800, 3800]);
  });

  it("a corner written in the middle of a room's straight side does not halve the way through", () => {
    const src = pair("").replace(
      "room id=hall polygon (0,0) (4000,0)",
      "room id=hall polygon (0,0) (4000,0) (4000,2000)",
    );
    expect(src).toContain("(4000,2000)");
    expect(edges(src)).toEqual([["old", ["hall", "bed"], 3800]]);
  });
});

/** A 900 wide passage on its centrelines: 600 between walls 300 thick. */
const passage = (wide: number, old = "status demolish") => `plan "S" {
  units mm
  wall id=shell exterior thickness 300 { (0,0) (6000,0) (6000,${wide}) (0,${wide}) close }
  wall id=x1 partition thickness 100 ${old} { (3000,0) (3000,${wide}) }
  room id=kit at (0,0) size 3000x${wide} uses hall
  room id=liv at (3000,0) size 3000x${wide} uses office
  door id=front on shell at ${12000 + wide * 2 - 400} width 700 swing out
}`;

describe("the way through is as wide as the walls that stay leave it", () => {
  it("600 between the walls, in the access graph, the walk, the overlay and the warning", () => {
    const src = passage(900);
    expect(edges(src)).toEqual([["x1", ["kit", "liv"], 600]]);
    const d = describePlan(src);
    expect(d.circulation?.rooms.find((r) => r.roomId === "liv")?.bottleneckClearWidthMm).toBe(600);
    const w = lint(src).filter((x) => x.code === "W_PATH_TOO_NARROW" && x.message.includes("office"));
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain("squeezes to 600 mm");
    expect(w[0]!.message).toContain("the passage where a demolished wall stood between the hall and the office");
    expect(w[0]!.hints?.[0]).toBe("Leave at least 700 mm between the walls that stay where `x1` came out.");
    expect(compile(src, { overlays: ["circulation"] }).svg).toMatch(/>600</);
  });

  it("following the hint clears it, exactly at the minimum", () => {
    const about = (s: string) => lint(s).filter((x) => x.message.includes("demolished wall stood"));
    expect(about(passage(999))).toHaveLength(1);
    expect(about(passage(1000))).toHaveLength(0);
    expect(edges(passage(1000))).toEqual([["x1", ["kit", "liv"], 700]]);
  });

  it("a crack too tight for the walk to be measured at all is named all the same", () => {
    const crack = (to: number) =>
      lint(pair(`wall id=nw partition thickness 150 status new { (4000,0) (4000,${to}) }`)).filter((x) =>
        x.message.includes("demolished wall stood"),
      );
    for (const [to, left] of [
      [3899, 1],
      [3850, 50],
      [3300, 600],
      [3201, 699],
    ] as const) {
      expect(crack(to)).toHaveLength(1);
      expect(crack(to)[0]!.message).toContain(`squeezes to ${left} mm`);
    }
    expect(crack(3200)).toHaveLength(0);
    // Closed to the shell's face: no way through, which is the other warning.
    expect(crack(3900)).toHaveLength(0);
  });

  it("a second storey reads its own walls", () => {
    const body = (s: string) => s.slice(s.indexOf("wall id=shell"), s.lastIndexOf("}"));
    const src = `plan "L" {\n  units mm\n  level 0 {\n ${body(passage(2000))} }\n  level 1 {\n ${body(passage(900))} }\n}`;
    const d = describePlan(src);
    const widths = d.levels?.map((l) => l.access?.edges.find((e) => e.doorId === "x1")?.estimatedClearWidth);
    expect(widths).toEqual([1700, 600]);
  });
});

/** The partition is an arc bulging into the bedroom, and both rooms follow it. */
const curved = (more = "", old = "status demolish") => `plan "K" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=old partition thickness 100 ${old} { (3000,0) arc (3000,4000) radius 2500 cw }
  ${more}
  room id=hall polygon (0,0) (3000,0) arc (3000,4000) radius 2500 cw (0,4000) uses hall
  room id=bed polygon (3000,0) (8000,0) (8000,4000) (3000,4000) arc (3000,0) radius 2500 ccw uses bedroom
  door id=front on shell at 22000 width 900 swing into hall
}`;

describe("a demolished curve joins its two rooms", () => {
  it("one way through, as long as the arc between the shell's faces", () => {
    const [e, ...rest] = edges(curved());
    expect(rest).toEqual([]);
    expect(e!.slice(0, 2)).toEqual(["old", ["hall", "bed"]]);
    // The arc is 4636 mm from centreline to centreline; the shell takes a little more than 200 at each end.
    expect(e![2]).toBeGreaterThan(4000);
    expect(e![2]).toBeLessThan(4236);
    expect(codes(curved())).not.toContain("W_ROOM_DISCONNECTED");
  });

  it("a new wall on the same curve closes it, whichever way it is drawn", () => {
    for (const w of ["(3000,0) arc (3000,4000) radius 2500 cw", "(3000,4000) arc (3000,0) radius 2500 ccw"]) {
      const src = curved(`wall id=nw partition thickness 150 status new { ${w} }`);
      expect(edges(src)).toEqual([]);
      expect(codes(src)).toContain("W_ROOM_DISCONNECTED");
    }
  });

  it("a straight wall that meets the curve splits it at its two faces", () => {
    const got = edges(curved("wall id=w partition thickness 200 { (4000,2000) (6000,2000) }"));
    expect(got).toHaveLength(2);
    const whole = edges(curved())[0]![2] as number;
    expect((got[0]![2] as number) + (got[1]![2] as number)).toBeCloseTo(whole - 200, -1);
  });
});

describe("closedStretches against the band sampled point by point", () => {
  // Fixed seeds: every run draws the same walls.
  const rand = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const seg = (r: () => number, big: number): WallSegment => {
    const p = () => ({ x: Math.round(r() * 60) * 50 + r(), y: Math.round(r() * 60) * 50 + r() });
    const a = p();
    let b = p();
    while (Math.hypot(b.x - a.x, b.y - a.y) < 400) b = p();
    const chord = Math.hypot(b.x - a.x, b.y - a.y);
    const arc = r() < 0.5 ? arcFromChord(a, b, chord * (0.55 + r() * 2), r() < 0.5 ? "cw" : "ccw", r() < 0.3) : null;
    return {
      a,
      b,
      thickness: 50 + Math.round(r() * big),
      category: "partition",
      wallId: "w",
      index: 0,
      ...(arc ? { arc } : {}),
    };
  };
  /** How deep in the wall's band the point stands, mm; negative outside it. */
  const depth = (s: WallSegment, p: { x: number; y: number }): number => {
    const h = s.thickness / 2;
    if (s.arc) return arcContainsRay(s.arc, p) ? h - distPointToArc(p, s.arc) : -1;
    const l = segmentLength(s);
    const t = ((p.x - s.a.x) * (s.b.x - s.a.x) + (p.y - s.a.y) * (s.b.y - s.a.y)) / l;
    return t > 0 && t < l ? h - distPointToSegment(p, s.a, s.b) : -1;
  };

  it("agrees at every station that is not within 3 mm of a change", () => {
    let hit = 0;
    let miss = 0;
    for (let i = 0; i < 400; i++) {
      const r = rand(i * 7919 + 1);
      const run = seg(r, 200);
      const wall = seg(r, 400);
      const closed = closedStretches(run, [wall]);
      const len = segmentLength(run);
      for (let k = 1; k < 60; k++) {
        const s = (len * k) / 60;
        if (closed.some(([a, b]) => Math.abs(a - s) < 3 || Math.abs(b - s) < 3)) continue;
        const { plus, minus } = wallFaceProbes(run, segmentPointAlong(run, s), run.thickness);
        let deepest = -1;
        const n = 200;
        for (let j = 0; j <= n; j++)
          deepest = Math.max(
            deepest,
            depth(wall, { x: minus.x + ((plus.x - minus.x) * j) / n, y: minus.y + ((plus.y - minus.y) * j) / n }),
          );
        const inside = closed.some(([a, b]) => a < s && s < b);
        // A sample can step over a sliver, so a graze decides nothing; a deep point must be closed.
        if (deepest > 0.01) {
          expect(inside, `seed ${i}, station ${s}`).toBe(true);
          hit++;
        } else if (!inside) miss++;
        else
          expect(
            closed.some(([a, b]) => a < s && s < b && b - a < 400),
            `seed ${i}, station ${s}`,
          ).toBe(true);
      }
    }
    expect(hit).toBeGreaterThan(500);
    expect(miss).toBeGreaterThan(500);
  }, 30_000);
});

describe("the work is bounded", () => {
  it("900 demolished walls over 900 that stay end at the step budget with the runs found so far", () => {
    const n = 900;
    const walls = Array.from({ length: n }, (_, i) => {
      const y = (i % 30) * 100;
      return `wall partition thickness 100 status demolish { (4000,0) (4000,4000) }
  wall partition thickness 100 { (4000,${y}) (4000,${y + 60}) }`;
    });
    const found = edges(pair(walls.join("\n  "))).length;
    expect(found).toBeGreaterThan(0);
    // Unbounded, every demolished wall would leave some 29 stretches.
    expect(found).toBeLessThan(n * 10);
  }, 30_000);
});
