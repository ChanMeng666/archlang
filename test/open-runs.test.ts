/** What a demolished wall leaves open: less every wall that stays, to that wall's face, on a curve too (RM9.543). */

import { describe, expect, it } from "vitest";
import { closedAcross, closedStretches, partsOf } from "../src/analyze/open-runs.js";
import { arcContainsRay, arcFromChord, distPointToArc } from "../src/geometry/arc.js";
import {
  distPointToSegment,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  wallFaceProbes,
} from "../src/geometry.js";
import type { WallSegment } from "../src/geometry.js";
import { PointInterner, tessellateLoops, wallBand } from "../src/geometry/band.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import {
  checkGraph,
  compile,
  describe as describePlan,
  lint,
  lintWithCoverage,
  planToJson,
  taste,
  suggestTopology,
  validateIntent,
} from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import { DEFAULT_TOL } from "../src/analyze.js";
import { openRunsRead } from "../src/analyze/demolished-runs.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";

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

  it("a wall that comes out of the shell leads to no room, where a cased opening leads out (RM9.581)", () => {
    // The one reading of the two faces a connector has: `exterior` counts for an opening on the shell, never here.
    const shell = (more: string) =>
      pair("  wall id=new partition thickness 100 { (4000,0) (4000,4000) }").replace(
        "{ (0,0) (8000,0) (8000,4000) (0,4000) close }",
        `{ (0,4000) (0,0) (8000,0) (8000,4000) }\n  wall id=south exterior thickness 200${more} { (8000,4000) (0,4000) }`,
      );
    const all = (src: string) =>
      (describePlan(src).access?.edges ?? []).map((e) => [e.doorId, e.between]).filter(([id]) => id !== "front");
    const opening = shell("").replace("\n}", "\n  opening id=gap at (2000,4000) width 900 wall south\n}");
    expect(all(shell(" status demolish").replace(/ {2}door id=front.*\n/, ""))).toEqual([]);
    expect(all(opening.replace(/ {2}door id=front.*\n/, ""))).toEqual([["gap", ["exterior", "hall"]]]);
  });

  it("two rooms on one face of a run are joined to the other side each along its own part (RM9.581)", () => {
    const three = pair("").replace(
      /room id=bed .*/,
      "room id=bed at (4000,0) size 4000x1500 uses bedroom\n  room id=bath at (4000,1500) size 4000x2500 uses bath",
    );
    expect(edges(three).map(([, between]) => between)).toEqual([
      ["hall", "bed"],
      ["hall", "bath"],
    ]);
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
    expect(twice).toEqual([["old", ["hall", "bed"], 3800]]);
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
  door id=front on shell at ${10500 + wide} width 900 swing out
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

/** Hall and bedroom parted at `split`; the partition that comes out stood at x 4000. */
const moved = (split: number, body: string) => `plan "M" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  ${body}
  room id=hall at (0,0) size ${split}x4000 uses hall
  room id=bed at (${split},0) size ${8000 - split}x4000 uses bedroom
  door id=front on shell at 22000 width 900
}`;
const OLD = "wall id=old partition thickness 100 status demolish { (4000,0) (4000,4000) }";

describe("a wall that comes out with one room on both its faces joins nothing", () => {
  for (const by of [60, 150, 200])
    it(`the partition moved ${by} mm, with no door in it`, () => {
      const at = 4000 + by;
      const src = moved(at, `${OLD}\n  wall id=nw partition thickness 100 status new { (${at},0) (${at},4000) }`);
      expect(edges(src)).toEqual([]);
      expect(codes(src)).toContain("W_ROOM_DISCONNECTED");
    });

  it("a short pier that ends at a wall that stays", () => {
    const src = moved(
      6000,
      `wall id=w partition thickness 100 { (6000,0) (6000,4000) }
  wall id=old partition thickness 100 status demolish { (5700,2000) (6000,2000) }`,
    );
    expect(edges(src)).toEqual([]);
    expect(codes(src)).toContain("W_ROOM_DISCONNECTED");
  });
});

describe("one way through is one run, however the wall that came out was drawn", () => {
  const whole = "wall id=x1 partition thickness 100 status demolish { (3000,0) (3000,1300) }";
  const drawn = (walls: string) => passage(1300).replace(whole, walls);
  const out = (id: string, ...ys: number[]) =>
    `wall id=${id} partition thickness 100 status demolish { ${ys.map((y) => `(3000,${y})`).join(" ")} }`;
  const ways: [string, string][] = [
    ["as one segment", whole],
    ["two segments of one wall", out("x1", 0, 650, 1300)],
    ["drawn the other way", out("x1", 1300, 650, 0)],
    ["a sliver under 1 mm between two segments", out("x1", 0, 650, 650.5, 1300)],
    ["two walls end to end", `${out("x1", 0, 650)}\n  ${out("x2", 650, 1300)}`],
    ["two walls, 0.8 mm apart", `${out("x1", 0, 650)}\n  ${out("x2", 650.8, 1300)}`],
    [
      "two walls of two thicknesses",
      `${out("x1", 0, 650)}\n  ${out("x2", 650, 1300).replace("100 status", "150 status")}`,
    ],
    ["two walls either side of an old doorway", `${out("x1", 0, 350)}\n  ${out("x2", 900, 1300)}`],
    ["two walls that overlap", `${out("x1", 0, 900)}\n  ${out("x2", 400, 1300)}`],
  ];
  for (const [name, walls] of ways)
    it(name, () => {
      const src = drawn(walls);
      expect(src).toContain(walls);
      expect(edges(src)).toEqual([["x1", ["kit", "liv"], 1000]]);
      expect(codes(src)).not.toContain("W_PATH_TOO_NARROW");
    });

  it("a wall that stays in the gap keeps the two sides apart", () => {
    const stub = "wall id=k partition thickness 100 { (3000,650) (3000,700) }";
    expect(edges(drawn(`${out("x1", 0, 650)}\n  ${stub}\n  ${out("x2", 700, 1300)}`)).map((e) => e[2])).toEqual([
      500, 450,
    ]);
    expect(edges(drawn(`${whole}\n  ${stub}`)).map((e) => e[2])).toEqual([500, 450]);
  });

  it("a curve drawn as two arcs", () => {
    const one = edges(curved());
    // The arc's own middle: 2500 from its centre at (1500,2000).
    const two = curved().replace(
      "{ (3000,0) arc (3000,4000) radius 2500 cw }\n  \n",
      "{ (3000,0) arc (4000,2000) radius 2500 cw arc (3000,4000) radius 2500 cw }\n  \n",
    );
    expect(two).toContain("arc (4000,2000)");
    const got = edges(two);
    expect(got).toHaveLength(1);
    expect(got[0]![2]).toBe(one[0]![2]);
  });
});

describe("a passage held by a run", () => {
  /** The bedroom is behind a crack, and has a bathroom of its own behind a door. */
  const suite = (to: number) => `plan "D" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  ${OLD}
  wall id=nw partition thickness 150 status new { (4000,0) (4000,${to}) }
  wall id=q partition thickness 100 { (6000,0) (6000,4000) }
  door id=bd on q at 2000 width 800
  room id=hall at (0,0) size 4000x4000 uses hall
  room id=bed at (4000,0) size 2000x4000 uses bedroom
  room id=bath at (6000,0) size 2000x4000 uses bath
  door id=front on shell at 22000 width 900
}`;
  const about = (src: string) => lint(src).filter((d) => d.message.includes("demolished wall stood"));

  it("a crack into a room with a door to another room is named, once", () => {
    for (const [to, left] of [
      [3899, 1],
      [3850, 50],
      [3300, 600],
      [3201, 699],
    ] as const) {
      const found = about(suite(to));
      expect(found).toHaveLength(1);
      expect(found[0]!.message).toContain(`to the bedroom squeezes to ${left} mm`);
    }
    expect(about(suite(3200))).toEqual([]);
  });

  it("a door as narrow on the way is named with it, and following both hints clears the walk", () => {
    const src = passage(900).replace("width 900 swing out", "width 660 swing out");
    const w = lint(src).find((d) => d.code === "W_PATH_TOO_NARROW" && d.message.includes("office"))!;
    expect(w.message).toContain("600 mm between the walls that stay");
    expect(w.message).toContain("the door from outside into the hall, 600 mm clear");
    expect(w.hints).toContain('Widen door "front" to `width 760` (now 660).');
    const wide = passage(1000).replace("width 900 swing out", "width 760 swing out");
    expect(codes(wide)).not.toContain("W_PATH_TOO_NARROW");
  });

  it("past a stair that is too narrow as well, both are named, and widening both clears the walk", () => {
    const plan = (stair: number, to: number) => `plan "R" {
units mm
level 0 "G" height 2800 {
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  room id=g at (0,0) size 8000x5000 uses hall
  door on shell at 2000 width 1000
  stair id=s at (300,600) size ${stair}x3000 dir up
}
level 1 "U" height 2800 {
  wall id=shell1 exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=old partition thickness 100 status demolish { (4000,0) (4000,5000) }
  wall id=nw partition thickness 150 status new { (4000,0) (4000,${to}) }
  room id=hall at (0,0) size 4000x5000 uses hall
  room id=bed at (4000,0) size 4000x5000 uses bedroom
  void at (300,600) size ${stair}x3000
  stair id=s at (300,600) size ${stair}x3000 dir down
}
}`;
    const narrow = (src: string) => lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");
    const src = plan(650, 4300);
    // The passage is the narrower of the two, and the walk reads it.
    const up = describePlan(src).levels![1]!;
    expect(up.circulation?.rooms.find((r) => r.roomId === "bed")?.bottleneckClearWidthMm).toBe(600);
    const bed = narrow(src).find((d) => d.message.includes("to the bedroom"))!;
    expect(bed.message).toContain(
      "the passage where a demolished wall stood between the hall on level 1 and the bedroom on level 1, 600 mm between the walls that stay",
    );
    expect(bed.message).toContain("the stair it is reached by, 650 mm wide");
    expect(bed.hints!.join(" ")).toContain("Leave at least 700 mm between the walls that stay where `old` came out.");
    expect(bed.hints!.join(" ")).toContain("widen stair `s`");
    expect(bed.hints!.join(" ")).not.toContain("tightest door");
    expect(narrow(plan(700, 4200))).toEqual([]);
  });

  it("a pair of doors read at its narrower leaf past the passage is named with it", () => {
    const plan = (to: number) => `plan "D" {
units mm
wall id=shell exterior thickness 200 { (0,0) (14000,0) (14000,4000) (0,4000) close }
wall id=old partition thickness 100 status demolish { (4000,0) (4000,4000) }
wall id=nw partition thickness 150 status new { (4000,0) (4000,${to}) }
wall id=q partition thickness 100 { (9000,0) (9000,4000) }
room id=hall at (0,0) size 4000x4000 uses hall
room id=a at (4000,0) size 5000x4000 uses living
room id=b at (9000,0) size 5000x4000 uses office
door id=front on shell at 1500 width 900
door id=n at (9000,1350) width 700 wall q hinge left
door id=n2 at (9000,2100) width 800 wall q hinge right
furniture bookshelf at (8350,1750) size 600x1000
}`;
    const office = (src: string) =>
      lint(src).find((d) => d.code === "W_PATH_TOO_NARROW" && d.message.includes("to the office"));
    // With the passage wide enough the pair alone holds the walk; it held it before as well.
    expect(office(plan(3000))?.message).toContain("640 mm clear");
    const both = office(plan(3300));
    expect(both?.message).toContain("600 mm between the walls that stay");
    expect(both?.message).toContain("640 mm clear");
  });

  it("a gap where nothing is drawn beside a short run does not narrow the room", () => {
    const src = moved(4000, "wall id=old partition thickness 100 status demolish { (4000,0) (4000,500) }");
    expect(edges(src)).toEqual([["old", ["hall", "bed"], 400]]);
    const bed = describePlan(src).circulation?.rooms.find((r) => r.roomId === "bed");
    expect(bed?.bottleneckClearWidthMm).toBe(840);
    expect(codes(src)).not.toContain("W_PATH_TOO_NARROW");
    // The overlay reads the same rule: no 400 on the drawing.
    expect(compile(src, { overlays: ["circulation"] }).svg).not.toMatch(/>400</);
  });

  it("no hint widens a wall that came out: the door that holds the walk is named alone", () => {
    const src = moved(4000, "wall id=old partition thickness 100 status demolish { (4000,0) (4000,700) }").replace(
      "width 900",
      "width 660",
    );
    const found = lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");
    expect(found).toHaveLength(1);
    expect(found[0]!.hints!.join(" ")).toContain('Widen door "front" to `width 760`');
    expect(JSON.stringify(found)).not.toContain('"old');
    expect(JSON.stringify(found)).not.toContain("`old`");
    expect(codes(src.replace("width 660", "width 760"))).not.toContain("W_PATH_TOO_NARROW");
  });

  it("a narrow door beside a narrower passage holds the walk, and is the one named", () => {
    const src = moved(
      4000,
      `wall id=w1 partition thickness 100 { (4000,0) (4000,2000) }
  wall id=old partition thickness 100 status demolish { (4000,2000) (4000,2500) }
  wall id=w2 partition thickness 100 { (4000,2500) (4000,4000) }
  door id=d on w1 at 1000 width 660`,
    );
    const bed = (s: string) => describePlan(s).circulation?.rooms.find((r) => r.roomId === "bed");
    expect(bed(src)?.bottleneckClearWidthMm).toBe(600);
    const [found, ...more] = lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");
    expect(more).toEqual([]);
    expect(found!.hints![0]).toContain('Widen door "d" to `width 760`');
    expect(codes(src.replace("width 660", "width 760"))).not.toContain("W_PATH_TOO_NARROW");
    // The overlay marks the door, not the front door the open floor would be held by.
    const { svg } = compile(src, { overlays: ["circulation"] });
    expect(svg).toContain("600");
    // A gap with no wall drawn in it is still a way round both.
    expect(bed(src.replace("(4000,2500) (4000,4000)", "(4000,2500) (4000,2600)"))?.bottleneckClearWidthMm).toBe(840);
  });

  it("a room behind a passage too narrow takes no measure from the storeys above", () => {
    const storey = (n: number, body: string) => `level ${n} {
    wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    room id=hall${n} at (0,0) size 5000x6000 uses hall
    ${body}
  }`;
    const up = (n: number) => `room id=k${n} at (5000,0) size 4000x6000 uses storage
    wall partition thickness 100 { (5000,0) (5000,6000) }
    door id=d${n} at (5000,5000) width 600`;
    const src = `plan "T" {
  units mm
  ${storey(
    0,
    `room id=mid at (5000,0) size 4000x3000 uses hall
    room id=k0 at (5000,3000) size 4000x3000 uses storage
    wall partition thickness 100 { (5000,0) (5000,1000) }
    wall id=old partition thickness 100 status demolish { (5000,1000) (5000,1650) }
    wall partition thickness 100 { (5000,1650) (5000,6000) }
    wall partition thickness 100 { (5000,3000) (9000,3000) }
    door id=d0 at (7000,3000) width 600
    door id=front at (0,5000) width 1000
    stair id=st at (500,500) size 1000x3600 dir up`,
  )}
  ${storey(1, `${up(1)}\n    stair id=st at (500,500) size 1000x3600 dir down\n    stair id=su at (2500,500) size 1000x3600 dir up`)}
  ${storey(2, `${up(2)}\n    stair id=su at (2500,500) size 1000x3600 dir down`)}
}`;
    expect(describePlan(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const hints = lint(src)
      .filter((d) => d.code === "W_PATH_TOO_NARROW")
      .map((d) => d.hints!.join(" "));
    expect(hints).toHaveLength(4);
    for (const door of ["d1", "d2"])
      expect(hints.filter((h) => h.includes(`Widen door "${door}" to \`width 760\``))).toHaveLength(1);
  });

  it("a stair behind a run reaches the storey above", () => {
    const up = (old: string) => `plan "U" {
  units mm
  level 0 {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
    wall id=old partition thickness 100 ${old} { (4000,0) (4000,4000) }
    room id=hall at (0,0) size 4000x4000 uses hall
    room id=back at (4000,0) size 4000x4000 uses living
    stair id=st at (6000,500) size 1000x3000 dir up
    door id=front on shell at 22000 width 900
  }
  level 1 {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
    room id=loft at (0,0) size 8000x4000 uses living
    stair id=st at (6000,500) size 1000x3000 dir down
  }
}`;
    expect(describePlan(up("")).vertical?.reachable_levels).toEqual([0]);
    const src = up("status demolish");
    expect(describePlan(src).vertical?.reachable_levels).toEqual([0, 1]);
    expect(codes(src)).not.toContain("W_NO_ENTRANCE");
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
  /** `n` demolished lengths, no two on one line, over `n` that stay. */
  const storey = (n: number, door: boolean) => {
    const pts = (at: (i: number) => string) => Array.from({ length: n + 1 }, (_, i) => at(i)).join(" ");
    return `wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
    wall partition thickness 300 status demolish { ${pts((i) => `(${3820 + i * 1.2},${(i % 2) * 4000})`)} }
    wall partition thickness 50 { ${pts((i) => `(${3950 + (i % 2) * 100},${100 + i * 10})`)} }
    room id=hall at (0,0) size 4000x4000 uses hall
    room id=bath at (4000,0) size 4000x4000 uses bath
    stair id=st at (500,500) size 1000x2000 dir ${door ? "up" : "down"}
    ${door ? "door id=front on shell at 22000 width 900" : ""}`;
  };
  const tower = (n: number, storeys: number) =>
    `plan "T" {\n  units mm\n${Array.from({ length: storeys }, (_, k) => `  level ${k} {\n    ${storey(n, k === 0)}\n  }`).join("\n")}\n}`;
  const one = `plan "O" {\n  units mm\n    ${storey(300, true)}\n}`;
  const WAYS = [
    "W_ROOM_DISCONNECTED",
    "W_ROOM_UNREACHABLE",
    "W_PATH_TOO_NARROW",
    "W_BOUNDARY_NO_WALL",
    "W_ROOM_NOT_ENCLOSED",
  ];

  it("overlapping segments on one line are read as one length", () => {
    const walls = Array.from({ length: 300 }, (_, i) => {
      const y = (i % 30) * 100;
      return `${OLD.replace("id=old ", "")}\n  wall partition thickness 100 { (4000,${y}) (4000,${y + 60}) }`;
    });
    // One stretch after each of the 30 stubs but the first (its gap is inside the shell's 100 mm), and not
    // one more for every wall drawn over it.
    expect(edges(pair(walls.join("\n  ")))).toHaveLength(29);
  }, 30_000);

  it("a storey past its budget says so, and calls no room cut off", () => {
    const d = describePlan(one);
    expect(d.access.open_runs_omitted).toBe("budget");
    expect(d.access.rooms).toEqual([]);
    expect(d.access.hasEntrance).toBe(true);
    expect(d.circulation).toBeNull();
    const { diagnostics, coverage } = lintWithCoverage(one);
    expect(diagnostics.map((x) => x.code).filter((c) => WAYS.includes(c!))).toEqual([]);
    expect(JSON.stringify(coverage)).toContain("open-run-budget");
    expect(suggestTopology(one).filter((x) => x.code !== "W_BEDROOM_NO_WINDOW")).toEqual([]);
    const page = planToJson(one).json!;
    expect([page.edges, page.input_graph]).toEqual([undefined, undefined]);
    const g = checkGraph(one, { hall: ["bath"] });
    expect(g).toMatchObject({ ok: false, missing_connections: [], unread_connections: [["hall", "bath"]] });
    const check = validateIntent(one, {
      adjacency: { requiredEdges: { bath: ["hall"] }, source: "brief" },
      reachable: true,
    });
    const unmet = check.violations.map((v) => v.code);
    expect(unmet).toContain("E_INTENT_UNMEASURED");
    expect(unmet).not.toContain("E_INTENT_UNREACHABLE");
    expect(unmet).not.toContain("E_INTENT_NOT_ADJACENT");
  }, 30_000);

  it("taste says that it could not read who is joined, and the overlay says so on the drawing", () => {
    const flat = one
      .replace("room id=hall at (0,0) size 4000x4000 uses hall", "room id=hall at (0,0) size 4000x4000 uses living")
      .replace(
        "room id=bath at (4000,0) size 4000x4000 uses bath",
        `room id=k at (4000,0) size 4000x2000 uses kitchen
    room id=b1 at (4000,2000) size 2000x2000 uses bedroom
    room id=b2 at (6000,2000) size 2000x2000 uses bedroom`,
      );
    expect(describePlan(flat).access.open_runs_omitted).toBe("budget");
    const { criteria } = taste(flat);
    for (const id of ["R3", "R11", "R14", "R15", "R39"]) {
      const c = criteria.find((x) => x.id === id)!;
      expect([id, c.assessable, c.reason]).toEqual([id, false, "open-runs-unread"]);
    }
    const { svg } = compile(flat, { overlays: ["circulation"] });
    expect(svg).toContain("Walks not drawn: too many demolished walls to read");
    expect(compile(flat).svg).not.toContain("Walks not drawn");
  }, 30_000);

  it("the storeys of a plan share one total, each the same part whichever is asked first", () => {
    const src = tower(150, 20);
    const { levels } = resolvePlan(src);
    const reads = [...levels].reverse().map((l) => openRunsRead(l.ir, DEFAULT_TOL));
    expect(reads.map((r) => r.stop)).toEqual(Array(20).fill("plan-budget"));
    expect(reads.reduce((n, r) => n + r.spent, 0)).toBeLessThanOrEqual(MAX_LINT_PLAN_STEPS);
    const d = describePlan(src);
    expect(d.levels?.map((l) => l.access.open_runs_omitted)).toEqual(Array(20).fill("plan-budget"));
    expect(d.vertical?.reachable_levels).toHaveLength(20);
    const { diagnostics, coverage } = lintWithCoverage(src);
    expect(diagnostics.map((x) => x.code).filter((c) => WAYS.includes(c!))).toEqual([]);
    expect(JSON.stringify(coverage)).toContain("plan-budget");
  }, 30_000);

  it("a room of many corners is paid for by its corners", () => {
    const spent = (corners: number) => {
      const top = Array.from({ length: corners }, (_, i) => `(${100 + (i * 3800) / corners},${100 + (i % 2)})`);
      const src = pair("").replace(
        /room id=hall polygon .* uses hall/,
        `room id=hall polygon ${top.join(" ")} (4000,0) (4000,4000) (0,4000) uses hall`,
      );
      expect(edges(src)).toHaveLength(1);
      return openRunsRead(resolvePlan(src).ir!, DEFAULT_TOL).spent;
    };
    expect(spent(1900)).toBeGreaterThan(5 * spent(190));
  }, 60_000);

  it("a storey read to the end has no such key", () => {
    expect(describePlan(pair("")).access).not.toHaveProperty("open_runs_omitted");
    expect(JSON.stringify(lintWithCoverage(pair("")).coverage)).not.toContain("budget");
  });
});

describe("a wall that stays is read to the faces it is drawn with (RM9.1005)", () => {
  const TO_CAP = "wall id=q partition thickness 100 { (4300,600) (8000,600) }";
  const inLine = (rest: string, thick = 800) =>
    pair(`wall id=k partition thickness ${thick} { (4000,800) (4000,4000) }\n  ${rest}`).replace(
      "demolish { (4000,0) (4000,4000) }",
      "demolish { (4000,0) (4000,800) }",
    );
  const width = (src: string) => edges(src).map((e) => e[2]);

  it("in line with the wall that came out: to the end it is drawn with, square cap and all", () => {
    // 100 is the shell's face. A free end stops on its point; one another wall touches stands 400 past it.
    expect(width(inLine(""))).toEqual([700]);
    expect(width(inLine(TO_CAP))).toEqual([300]);
    expect(width(inLine(TO_CAP.replace(/600\)/g, "300)")))).toEqual([700]);
    expect(width(inLine(TO_CAP, 600))).toEqual([400]);
  });

  it("the narrow way is warned of, and the whole line taken out reads alike", () => {
    expect(codes(inLine(TO_CAP))).toContain("W_PATH_TOO_NARROW");
    const whole = pair(`wall id=k partition thickness 800 { (4000,800) (4000,4000) }\n  ${TO_CAP}`);
    expect(width(whole)).toEqual([300]);
  });

  const EIGHT: [string, (p: P) => P][] = [
    ["as drawn", (p) => p],
    ["rotate 90", ([x, y]) => [-y, x]],
    ["rotate 180", ([x, y]) => [-x, -y]],
    ["rotate 270", ([x, y]) => [y, -x]],
    ["mirror x", ([x, y]) => [-x, y]],
    ["mirror y", ([x, y]) => [x, -y]],
    ["rotate 90 and mirror x", ([x, y]) => [y, x]],
    ["rotate 90 and mirror y", ([x, y]) => [-y, -x]],
  ];
  it.each(EIGHT)("a cap that stands in the middle of the run parts it in two, %s", (_, map) => {
    // `k` stops 300 short of the line; `q` touches its cap, so it is drawn 100 past the line, over y 1600 to 2400.
    const src = (q: string) => pair(`wall id=k partition thickness 800 { (0,2000) (3700,2000) }\n  ${q}`, map);
    expect(width(src("wall id=q partition thickness 100 { (3800,2300) (3800,3200) }"))).toEqual([1500, 1500]);
    expect(width(src(""))).toEqual([3800]);
  });

  it("placed by a component, turned or mirrored, on two storeys, and written by its face", () => {
    const body = `wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
    wall id=old partition thickness 100 status demolish { (4000,0) (4000,800) }
    WALL
    wall id=q partition thickness 100 { (4300,600) (8000,600) }
    room id=hall at (0,0) size 4000x4000 uses hall
    room id=bed at (4000,0) size 4000x4000 uses bedroom`;
    const written = ["{ (4000,800) (4000,4000) }", "face left { (4400,800) (4400,4000) }"];
    for (const wall of written) {
      const inner = body.replace("WALL", `wall id=k partition thickness 800 ${wall}`);
      expect(width(`plan "F" {\n  units mm\n${inner}\n}`)).toEqual([300]);
      for (const turn of [
        "",
        " rotate 90",
        " rotate 180",
        " rotate 270",
        " mirror x",
        " mirror y",
        " rotate 90 mirror x",
      ]) {
        const src = `plan "C" {\n  units mm\n  component flat() {\n${inner}\n  }
  level 0 height 3000 { place flat() as g at (0,0)${turn} }
  level 1 height 3000 { place flat() as g at (0,0)${turn} }\n}`;
        const d = describePlan(src);
        expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
        const got = d.levels?.map((l) => l.access.edges.filter((e) => !e.exterior).map((e) => e.estimatedClearWidth));
        expect([wall, turn, got]).toEqual([wall, turn, [[300], [300]]]);
      }
    }
  });

  it("three ends on one point stop the wall at the other two's face, and a curve that runs on from it keeps the cap", () => {
    const arms = ["(8000,800)", "(0,800)"].map((to, i) => `wall id=q${i} partition thickness 100 { (4000,800) ${to} }`);
    // The 800 mm wall stands 50 past the point, half of the two in line, and no longer 400 (RM9.994).
    expect(width(inLine(arms.join("\n  ")))).toEqual([650]);
    expect(width(inLine("wall id=q partition thickness 100 { (4000,800) arc (6000,2800) radius 2000 cw }"))).toEqual([
      300,
    ]);
  });

  /** A wall's drawn band, asked point by point: what {@link partsOf} adds, with the segments, must close, by another road. */
  it("closes what the drawn outline covers, and nothing else, at every bend and corner", () => {
    const walls = [
      "{ (4000,4000) (4000,2000) (6000,3000) }",
      "{ (4000,4000) (4000,2000) (6000,1000) }",
      "{ (4000,4000) (4000,2000) (4500,3900) }",
      "{ (4000,4000) (4000,2000) }\n  wall id=j partition thickness 200 { (4000,2000) (6000,3000) }",
      "{ (4000,4000) (4000,2000) }\n  wall id=j partition thickness 400 { (4000,2000) (4500,3900) }",
      "{ (4000,4000) (4000,2000) }\n  wall id=j partition thickness 200 { (6000,3500) arc (4000,2000) radius 3000 cw }",
      "{ (6000,3500) arc (4000,2000) radius 3000 cw (2500,2600) }",
      "{ (4000,2000) arc (5000,3000) radius 1000 ccw }\n  wall id=j partition thickness 100 { (4050,1950) (2000,1950) }",
    ];
    let compared = 0;
    let cut = 0;
    for (const more of walls)
      for (const thick of [150, 400, 700]) {
        const src = `plan "B" {\n  units mm\n  wall id=k partition thickness ${thick} ${more}\n}`;
        const { ir } = resolvePlan(src);
        if (!ir) throw new Error(more);
        const loops = ir.walls.flatMap((w) => tessellateLoops(wallBand(w, new PointInterner())));
        const segs = ir.walls.flatMap(segmentsOfWall);
        const solids = [...segs, ...ir.walls.flatMap(partsOf)];
        for (const [a, b] of [
          [
            { x: 4000, y: 0 },
            { x: 4000, y: 4000 },
          ],
          [
            { x: 2000, y: 2100 },
            { x: 7000, y: 2100 },
          ],
          [
            { x: 2500, y: 500 },
            { x: 5500, y: 3500 },
          ],
        ] as const) {
          const run = { a, b, thickness: 100 };
          const closed = closedStretches(run, solids);
          const byPoints = closedStretches(run, segs);
          const len = segmentLength(run);
          for (let s = 6.5; s < len; s += 31) {
            // Near an edge of a stretch the two readings differ by how they round.
            if (closed.some(([from, to]) => Math.abs(s - from) < 3 || Math.abs(s - to) < 3)) continue;
            const { plus, minus } = wallFaceProbes(run, segmentPointAlong(run, s), 100);
            let drawn = false;
            for (let t = 0.5; t < 100 && !drawn; t += 2) {
              const [x, y] = [minus.x + ((plus.x - minus.x) * t) / 100, minus.y + ((plus.y - minus.y) * t) / 100];
              drawn = loops.some((l) => pointInPolygon(x, y, l, 0));
            }
            const at = closed.some(([from, to]) => s > from && s < to);
            // An inside mitre cuts a segment back from its square end, and the segment is read whole.
            if (at && !drawn && byPoints.some(([from, to]) => s > from && s < to)) cut++;
            else if (at !== drawn) expect([more, thick, a, s, at]).toEqual([more, thick, a, s, drawn]);
            compared++;
          }
        }
      }
    expect(compared).toBeGreaterThan(6000);
    expect(cut).toBeLessThan(compared / 100);
  });

  it("a gap the caps alone would shut stays as it is written; one they narrow does not", () => {
    const run = { a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, thickness: 100 };
    const wall = (from: number, to: number) => ({ a: { x: from, y: 0 }, b: { x: to, y: 0 }, thickness: 100 });
    const cap = (from: number, to: number) => [
      { x: from, y: -50 },
      { x: to, y: -50 },
      { x: to, y: 50 },
      { x: from, y: 50 },
    ];
    const at = (...parts: ReturnType<typeof cap>[]) =>
      closedAcross(run, [wall(0, 200), wall(300, 600), wall(900, 1000)], parts, 1);
    const written = [
      [0, 200],
      [300, 600],
      [900, 1000],
    ];
    expect(at()).toEqual(written);
    expect(at(cap(200, 300))).toEqual(written);
    expect(at(cap(200, 260), cap(240, 299.5))).toEqual(written);
    expect(at(cap(200, 250))).toEqual([[0, 250], written[1], written[2]]);
    expect(at(cap(600, 700), cap(850, 900), cap(200, 300))).toEqual([
      [0, 200],
      [300, 700],
      [850, 1000],
    ]);
    expect(at(cap(700, 800))).toEqual([written[0], written[1], [700, 800], written[2]]);
  });
});
