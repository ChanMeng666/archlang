/** Wet-room enclosure at straight and curved faces, joined corners and free ends. */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, makeVirtualWorld } from "../src/index.js";
import { edgeWallCover } from "../src/analyze/edge-cover.js";
import { arcFromChord } from "../src/geometry/arc.js";
import { mergedLength } from "../src/geometry/rect.js";

const plan = (body: string) => `plan "Bath" {
  ${body}
}`;

function gaps(src: string, tolMm?: number) {
  expect(compile(src).errors).toEqual([]);
  const diagnostics = lint(src, tolMm === undefined ? {} : { ruleset: { tolMm } });
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return diagnostics.filter((d) => d.code === "W_ROOM_NOT_ENCLOSED").map((d) => d.message.match(/~\d+ mm/)?.[0]);
}

const BAY = "wall exterior thickness 300 { (0,0) arc (4000,0) radius 2000 cw (4000,3000) (0,3000) close }";
const RECT = "room id=a at (0,0) size 4000x3000 uses bath";
const FACE = "room at (300,300) size 3400x2400 uses bath";
const SHELL = "wall exterior thickness 600 { (0,0) (4000,0) (4000,3000) (0,3000) close }";

suite("wet-room enclosure at a chord or a wall face", () => {
  it.each([
    ["rectangle with an adjacent bay", `${RECT}\n  room id=b polygon (0,0) arc (4000,0) radius 2000 cw`],
    ["straight polygon", "room polygon (0,0) (4000,0) (4000,3000) (0,3000) uses bath"],
    ["arc with a straight return", "room polygon (0,0) arc (4000,0) radius 2000 cw uses bath"],
  ])("%s needs a straight partition across the chord", (_name, room) => {
    const body = `${BAY}\n  ${room}`;
    // The inner diameter is 4000 - 2 × 150. Only the ends are inside the wall.
    expect(gaps(plan(body))).toEqual(["~3700 mm"]);
    const partition = "wall partition thickness 100 { (0,0) (4000,0) }";
    expect(gaps(plan(`${body}\n  ${partition}`))).toEqual([]);
  });

  it("keeps the straight legs of a mixed wall and counts just the missing chord length", () => {
    const src = plan(`${BAY}
  wall partition thickness 100 { (0,0) (3500,0) }
  ${RECT}`);
    expect(gaps(src)).toEqual(["~350 mm"]);
  });

  it("counts a 600 mm wall at its face without changing the caption's area basis", () => {
    const src = plan(`${SHELL}\n  ${FACE}`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src, 0)).toEqual([]);
    expect(describe(src, { captionAreaBasis: true }).caption).toContain("8.16 m² on room outlines total");
    expect(gaps(src.replace("thickness 600", "thickness 598"))).toEqual(["~3400 mm"]);
  });

  it("keeps the centreline tolerance for thin walls and applies thickness per segment", () => {
    const src = plan(`wall exterior thickness 600 { (4000,0) (4000,3000) (0,3000) (0,0) }
  wall partition thickness 100 { (0,100) (4000,100) }
  ${FACE}`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src, 199)).toEqual(["~3400 mm"]);
  });

  it("sums two gaps on the face without extending either wall end or closing a 301 mm gap", () => {
    const src = plan(`wall exterior thickness 600 { (1000,0) (0,0) (0,3000) (4000,3000) (4000,0) (3000,0) }
  wall partition thickness 600 { (1150,0) (2850,0) }
  ${FACE}`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src.replace("2850", "2851"))).toEqual([]); // 299 mm
    expect(gaps(src.replace("2850", "2849"))).toEqual(["~301 mm"]);
  });

  it("measures a sloping wall perpendicular to its line, including the face", () => {
    // (180,-240) is a 300 mm normal to (4000,3000).
    const src = plan(`wall partition thickness 600 { (180,-240) (4180,2760) }
  wall partition thickness 100 { (4000,3000) (4000,6000) (0,3000) (0,0) }
  room polygon (0,0) (4000,3000) (4000,6000) (0,3000) uses wc`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src.replace("600 {", "598 {"))).toEqual(["~4938 mm"]);
  });

  it("keeps a real gap across a redundant first vertex, but measures different sides separately", () => {
    const side = "room polygon (2000,300) (3700,300) (3700,2700) (300,2700) (300,300) uses bath";
    const gap = "wall partition thickness 600 { (1750,0) (0,0) (0,3000) (4000,3000) (4000,0) (2250,0) }";
    expect(gaps(plan(`${gap}\n  ${side}`))).toEqual(["~500 mm"]);
    const curved = side.replace("(300,2700)", "arc (300,2700) radius 1700 cw");
    const arc = "wall partition thickness 100 { (3700,2700) arc (300,2700) radius 1700 cw }";
    expect(gaps(plan(`${gap}\n  ${arc}\n  ${curved}`))).toEqual(["~500 mm"]);
    const corner = "wall partition thickness 600 { (550,0) (4000,0) (4000,3000) (0,3000) (0,550) }";
    expect(gaps(plan(`${corner}\n  ${side}`))).toEqual([]);
  });

  it("checks both the curved face and the straight return of a half disc", () => {
    const src = plan(`wall exterior thickness 600 { (4300,0) arc (-300,0) radius 2300 ccw }
  wall partition thickness 600 { (0,300) (4000,300) }
  room polygon (0,0) arc (4000,0) radius 2000 cw uses bath`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src.replace("exterior thickness 600", "exterior thickness 598"))).toEqual(["~6283 mm"]);
    expect(gaps(src.replace("partition thickness 600", "partition thickness 598"))).toEqual(["~4000 mm"]);
    // Offset the arc's centre by 100 mm. At the crown the inner face is now 100 mm clear.
    expect(gaps(src.replace("(4300,0) arc (-300,0)", "(4300,-100) arc (-300,-100)"))).toEqual(["~6283 mm"]);
  });

  it("keeps the rotated and mirrored open edges on their own storey", () => {
    const src = plan(`component Bay() {
    ${BAY}
    ${RECT}
  }
  level 0 {
    place Bay() as a at (0,0) mirror x
    wall partition thickness 100 { (0,0) (-4000,0) }
  }
  level 1 { place Bay() as b at (0,0) rotate 90 }`);
    expect(gaps(src)).toEqual(["~3700 mm"]);
    expect(lint(src).find((d) => d.code === "W_ROOM_NOT_ENCLOSED")?.level).toBe(1);
  });
});

const rotations = [0, 90, 180, 270];
const transforms = rotations.flatMap((r) => [`rotate ${r}`, `rotate ${r} mirror x`]);

function placed(body: string, transform: string) {
  return plan(`component Bath() {
    ${body}
  }
  place Bath() as a at (10000,10000) ${transform}`);
}

suite("wet-room corners in both wall directions", () => {
  const l = "(0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000)";
  const u = "(0,0) (8000,0) (8000,6000) (5000,6000) (5000,2500) (3000,2500) (3000,6000) (0,6000)";
  const bath = "room polygon (360,360) (5640,360) (5640,2640) (2640,2640) (2640,5640) (360,5640) uses bath";
  const notch =
    "room polygon (180,180) (7820,180) (7820,5820) (5180,5820) (5180,2320) (2820,2320) (2820,5820) (180,5820) uses bath";
  const reverse = (points: string) => points.split(" ").reverse().join(" ");
  it.each(transforms)("slices the mitre at the room edge and reads every end under %s", (transform) => {
    const straight = "(3000,0) (0,0) (0,3000) (4000,3000) (4000,0) (3600,0)";
    const slant = `(2000,-1000) ${straight}`;
    const withPartition = "room polygon (360,360) (5640,360) (5640,2640) (2640,2640) (2640,2950) (360,2950) uses bath";
    for (const backwards of [false, true]) {
      const run = (points: string) => (backwards ? reverse(points) : points);
      const skew = `wall exterior thickness 300 { ${run(slant)} }`;
      // The room crosses the centreline. The return covers 150 sqrt(2) of 600 mm.
      expect(gaps(placed(`${skew}\n${RECT}`, transform))).toEqual(["~388 mm"]);
      const shell = `wall exterior thickness 720 { ${run(l)} close }`;
      const partition = `wall partition thickness 100 { ${run("(0,3000) (3000,3000)")} }`;
      for (const first of [false, true]) {
        const pair = (a: string, b: string) => (first ? `${a}\n${b}` : `${b}\n${a}`);
        expect(gaps(placed(`${pair(shell, partition)}\n${withPartition}`, transform))).toEqual([]);
        const turn = `wall exterior thickness 300 { ${run("(2000,-1000) (3000,0)")} }`;
        const rest = `wall exterior thickness 300 { ${run(straight)} }`;
        expect(gaps(placed(`${pair(turn, rest)}\n${RECT}`, transform))).toEqual(["~388 mm"]);
      }
    }
  });

  it.each(transforms)("counts only the joined ends under %s", (transform) => {
    for (const backwards of [false, true]) {
      const run = (points: string) => (backwards ? reverse(points) : points);
      const check = (body: string) => gaps(placed(body, transform));
      expect(check(`wall exterior thickness 720 { ${run(l)} close }\n${bath}`)).toEqual([]);
      // Each end of the notch contributes 180 mm.
      expect(check(`wall exterior thickness 360 { ${run(u)} close }\n${notch}`)).toEqual([]);
      // The 200 mm horizontal wall meets the face of the 1200 mm return 600 mm past its end.
      const side = "(3000,3000) (3000,6000)";
      const mixed = `wall partition thickness 200 { ${run("(0,6000) (0,0) (6000,0) (6000,3000) (3000,3000)")} }
        wall partition thickness 1200 { ${backwards ? side : reverse(side)} }
        wall partition thickness 200 { (0,6000) (3000,6000) }
        room polygon (100,100) (5900,100) (5900,2900) (2400,2900) (2400,5900) (100,5900) uses bath`;
      expect(check(mixed)).toEqual([]);
      const open = run("(1250,0) (0,0) (0,6000) (3000,6000) (3000,3000) (6000,3000) (6000,0) (2750,0)");
      expect(check(`wall exterior thickness 720 { ${open} }\n${bath}`)).toEqual(["~1500 mm"]);
    }
  });
});

suite("a straight room edge crossing an arc wall", () => {
  it.each(transforms)("clips both faces of a shallow or deep wall under %s", (transform) => {
    for (const backwards of [false, true]) {
      const wall = backwards
        ? "wall exterior thickness 300 { (4000,0) arc (0,0) radius 20000 ccw (0,3000) (4000,3000) close }"
        : BAY.replace("2000 cw", "20000 cw");
      const src = placed(`${wall}\n${RECT}`, transform);
      expect(gaps(src)).toEqual([]);
      // The chord meets the inner circle at ±sqrt(2000² - 2 × 10000 × 150 + 150²).
      expect(gaps(src.replace("radius 20000", "radius 10000"))).toEqual(["~2022 mm"]);
      expect(gaps(src.replace("radius 20000", "radius 2000"))).toEqual(["~3700 mm"]);
    }
  });

  it("counts a shallow arc on a straight polygon side and on the return of a curved room", () => {
    const wall = BAY.replace("2000 cw", "20000 cw");
    expect(gaps(plan(`${wall}\nroom polygon (0,0) (4000,0) (4000,3000) (0,3000) uses bath`))).toEqual([]);
    expect(gaps(plan(`${wall}\nroom polygon (0,0) arc (4000,0) radius 20000 cw uses bath`))).toEqual([]);
  });

  it("keeps an exact 300 mm opening quiet on an arc chord", () => {
    // Half-gap squared = 1500² - 150 × (2R - 150). R = 7500 gives 150² exactly.
    const src = plan(`wall exterior thickness 300 { (0,0) arc (3000,0) radius 7500 cw (3000,3000) (0,3000) close }
      room at (0,0) size 3000x3000 uses bath`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src.replace("7500", "7499"))).toEqual(["~302 mm"]);
  });

  it("keeps both radial ends of a sloping diameter", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 1400, y: 4800 };
    for (const dir of ["cw", "ccw"] as const) {
      const arc = arcFromChord(a, b, 2500, dir, false)!;
      expect(mergedLength(edgeWallCover(a, b, [{ a, b, arc, thickness: 300 }], 200))).toBeCloseTo(300, 8);
    }
  });

  it("clips to the sweep, including its radial ends, without borrowing centreline tolerance", () => {
    const a = { x: 2000, y: 0 };
    const b = { x: 0, y: 2000 };
    const covered = (y: number, major: boolean) => {
      const arc = arcFromChord(a, b, 2000, major ? "ccw" : "cw", major)!;
      return mergedLength(edgeWallCover({ x: -3000, y }, { x: 3000, y }, [{ a, b, thickness: 300, arc }], 200));
    };
    expect(covered(0, false)).toBeCloseTo(300, 8);
    expect(covered(-1, false)).toBe(0);
    expect(covered(2150, false)).toBeCloseTo(0, 8);
    expect(covered(2000, false)).toBeCloseTo(Math.sqrt(2150 ** 2 - 2000 ** 2), 8);
    expect(covered(2000, true)).toBeCloseTo(Math.sqrt(2150 ** 2 - 2000 ** 2), 8);
    expect(covered(-1, true)).toBeCloseTo(2 * (Math.sqrt(2150 ** 2 - 1) - Math.sqrt(1850 ** 2 - 1)), 8);
  });
});

suite("a partition short of a shared edge's end wall", () => {
  function body(end: number, backwards = false, thickness = 1400) {
    const run = (points: string) => (backwards ? points.split(" ").reverse().join(" ") : points);
    return `wall exterior thickness ${thickness} { ${run("(0,0) (6000,0) (6000,7000) (0,7000)")} close }
      wall id=p partition thickness 100 { ${run(`(0,4000) (${end},4000)`)} }
      room id=a at (0,0) size 6000x4000 uses bath
      room id=b at (0,4000) size 6000x3000 uses office`;
  }

  function warnings(src: string, limit?: number) {
    expect(compile(src).errors).toEqual([]);
    const ds = lint(src, limit === undefined ? {} : { ruleset: { maxUnenclosedMm: limit, maxBoundaryGapMm: limit } });
    expect(ds.filter((d) => d.severity === "error")).toEqual([]);
    return ds.filter((d) => d.code === "W_BOUNDARY_NO_WALL" || d.code === "W_ROOM_NOT_ENCLOSED");
  }

  it.each(transforms)("measures both gaps to the face under %s", (transform) => {
    for (const backwards of [false, true]) {
      const src = placed(body(5060, backwards), transform);
      // The inside face is at 5300. Neither default threshold is exceeded.
      expect(warnings(src)).toEqual([]);
      expect(warnings(src, 240)).toEqual([]);
      const ds = warnings(src, 239);
      expect(ds.map((d) => d.code).sort()).toEqual(["W_BOUNDARY_NO_WALL", "W_ROOM_NOT_ENCLOSED"]);
      for (const d of ds) expect(d.message).toContain("240 mm");
    }
  });

  function innerReturn(x: number, thickness: number, reverse: boolean) {
    const points = ["(0,4000)", `(${x},4000)`, `(${x},5000)`];
    if (reverse) points.reverse();
    return `wall exterior thickness 200 { (0,0) (6000,0) (6000,7000) (0,7000) close }
      wall partition thickness ${thickness} { ${points.join(" ")} }
      room id=a at (0,0) size 6000x4000 uses office
      room id=b at (0,4000) size 6000x3000 uses bath`;
  }

  it.each(transforms)("measures the face of a turn inside the shared run under %s", (transform) => {
    for (const reverse of [false, true]) {
      // The opposite face is at 5900. The turn adds half the partition thickness.
      for (const [x, thickness, width] of [
        [4900, 400, 800],
        [4990, 100, 860],
        [4900, 100, 950],
      ] as const) {
        const src = placed(innerReturn(x, thickness, reverse), transform);
        const ds = warnings(src, width - 1);
        expect(ds.map((d) => d.code).sort()).toEqual(["W_BOUNDARY_NO_WALL", "W_ROOM_NOT_ENCLOSED"]);
        for (const d of ds) expect(d.message).toContain(`${width} mm`);
        expect(warnings(src, width)).toEqual([]);
      }
    }
  });

  it("reports the exposed faces and draws from the corner to the opposite centreline", () => {
    expect(warnings(plan(innerReturn(4900, 400, false))).map((d) => d.code)).toEqual(["W_ROOM_NOT_ENCLOSED"]);
    for (const reverse of [false, true]) {
      const src = plan(innerReturn(4900, 100, reverse));
      const gap = warnings(src).find((d) => d.code === "W_BOUNDARY_NO_WALL")!;
      expect(gap.message).toContain("open for 950 mm (y 4000, x 4950–5900)");
      const stmt = gap.hints![0]!.split("`")[1]!;
      expect(stmt).toBe("wall partition thickness 100 { (4900,4000) (6000,4000) }");
      expect(warnings(src.replace("room id=a", stmt + "\nroom id=a"), 0)).toEqual([]);
    }
  });

  it("distinguishes a touching cap from a crossing on an offset 45-degree edge", () => {
    for (const reverse of [false, true]) {
      const source = (points: string[]) =>
        plan(`wall partition thickness 100 { ${(reverse ? points.reverse() : points).join(" ")} }
        room id=a polygon (1000,0) (2200,1200) (6000,1200) (6000,0) uses office
        room id=b polygon (1000,0) (1000,4000) (2200,4000) (2200,1200) uses office`);
      const cap = warnings(source(["(1100,1100)", "(1600,600)"]));
      // One wall, whether its end is written on the line or 10 mm past it (RM9.1053).
      expect(cap).toEqual([]);
      const caps = warnings(source(["(1100,1100)", "(1600,600)"]), 798);
      expect(caps.map((d) => d.code)).toEqual(["W_BOUNDARY_NO_WALL"]);
      expect(caps[0]!.message).toContain("open for 799 mm");
      // A crossing leaves 600 × sqrt(2) - 50 on each side, with or without the vertex.
      for (const middle of [[], ["(1600,600)"]]) {
        const crossing = source(["(1100,1100)", ...middle, "(2100,100)"]);
        expect(warnings(crossing)).toEqual([]);
        const ds = warnings(crossing, 798);
        expect(ds.map((d) => d.code)).toEqual(["W_BOUNDARY_NO_WALL"]);
        expect(ds[0]!.message).toContain("open for 799 mm");
      }
    }
  });

  function corner(thickness: number, end: number, reverse: boolean, extra = false) {
    const run = (points: string) => (reverse ? points.split(" ").reverse().join(" ") : points);
    const shell = "(0,0) (8000,0) (8000,4000) (4000,4000) (4000,7000) (0,7000)";
    return `wall exterior thickness ${thickness} { ${run(extra ? shell + " (0,4000)" : shell)} close }
      wall partition thickness 100 { ${run(`(0,4000) (${end},4000)`)} }
      room id=a at (0,0) size 8000x4000 uses office
      room id=b at (0,4000) size 4000x3000 uses bath`;
  }

  it.each(transforms)("counts the joined return and a split end wall under %s", (transform) => {
    for (const backwards of [false, true]) {
      const src = placed(corner(1400, 3060, backwards), transform);
      expect(warnings(src)).toEqual([]);
      const ds = warnings(src, 239);
      expect(ds.map((d) => d.code).sort()).toEqual(["W_BOUNDARY_NO_WALL", "W_ROOM_NOT_ENCLOSED"]);
      for (const d of ds) expect(d.message).toContain("240 mm");
      const split = body(5060, backwards)
        .replace("(6000,0) (6000,7000)", "(6000,0) (6000,4000) (6000,7000)")
        .replace("(6000,7000) (6000,0)", "(6000,7000) (6000,4000) (6000,0)");
      expect(warnings(placed(split, transform))).toEqual([]);
    }
  });

  it("leaves 850 mm before a 200 mm return, with or without a vertex on the opposite wall", () => {
    for (const backwards of [false, true]) {
      for (const extra of [false, true]) {
        const src = plan(corner(200, 3050, backwards, extra));
        expect(warnings(src, 850)).toEqual([]);
        const ds = warnings(src, 849);
        expect(ds.map((d) => d.code).sort()).toEqual(["W_BOUNDARY_NO_WALL", "W_ROOM_NOT_ENCLOSED"]);
        for (const d of ds) expect(d.message).toContain("850 mm");
      }
    }
  });

  it("describes an empty run between faces and draws to both centrelines", () => {
    for (const t of [200, 201]) {
      const src = plan(
        corner(t, 3050, false, true)
          .split("\n")
          .filter((line) => !line.includes("wall partition"))
          .join("\n"),
      );
      const ds = warnings(src);
      const gap = ds.find((d) => d.code === "W_BOUNDARY_NO_WALL")!;
      expect(gap.message).toContain(`have no wall between them: they meet along ${4000 - t} mm`);
      expect(ds.find((d) => d.code === "W_ROOM_NOT_ENCLOSED")?.message).toContain(`~${4000 - t} mm`);
      const stmt = gap.hints![0]!.split("`")[1]!;
      expect(stmt).toBe("wall partition thickness 100 { (0,4000) (4000,4000) }");
      expect(warnings(src.replace("room id=a", stmt + "\nroom id=a"), 0)).toEqual([]);
    }
  });

  it("slices a 3:4:5 return in both wall orders, even when the room edge is subdivided", () => {
    // The half-thickness reaches 700 × 5/4 = 875 along y 4000. The inner face is at x 3125.
    for (const reverse of [false, true]) {
      const body = corner(1400, 2885, reverse)
        .replace("(4000,7000)", "(6250,7000)")
        .replace("at (0,4000) size 4000x3000", "polygon (0,4000) (2500,4000) (4000,4000) (6250,7000) (0,7000)");
      const ds = warnings(plan(body), 239);
      expect(ds.map((d) => d.code).sort()).toEqual(["W_BOUNDARY_NO_WALL", "W_ROOM_NOT_ENCLOSED"]);
      for (const d of ds) expect(d.message).toContain("240 mm");
      expect(warnings(plan(body), 240)).toEqual([]);
    }
  });

  it("rounds a half millimetre the same way at an inward 3:4:5 return", () => {
    for (const reverse of [false, true]) {
      const body = corner(100, 2150, reverse)
        .replace("(4000,7000)", "(1750,7000)")
        .replace("at (0,4000) size 4000x3000", "polygon (0,4000) (4000,4000) (1750,7000) (0,7000)");
      // 4000 - 2150 - 50 × 5/4 = 1787.5.
      const ds = warnings(plan(body));
      expect(ds.map((d) => d.code).sort()).toEqual(["W_BOUNDARY_NO_WALL", "W_ROOM_NOT_ENCLOSED"]);
      for (const d of ds) expect(d.message).toContain("1788 mm");
    }
  });

  it("measures to the circular face where an arc crosses the shared end", () => {
    const src = plan(`wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      wall partition thickness 100 { (0,2000) (4950,2000) }
      wall partition thickness 400 { (4000,0) arc (4000,4000) radius 2000 cw }
      room at (0,0) size 6000x2000 uses office
      room at (0,2000) size 6000x2000 uses bath`);
    // The semicircle reaches x 6000 at its crown. Its inner radius is 1800.
    const ds = warnings(src, 849);
    expect(ds.map((d) => d.code).sort()).toEqual(["W_BOUNDARY_NO_WALL", "W_ROOM_NOT_ENCLOSED"]);
    for (const d of ds) expect(d.message).toContain("850 mm");
    expect(warnings(src, 850)).toEqual([]);
  });

  it.each([200, 1200, 1201, 1400])("keeps the same face test across thicknesses (%i mm)", (thickness) => {
    const end = 6000 - thickness / 2 - 900;
    const src = plan(body(end, false, thickness));
    expect(warnings(src, 900)).toEqual([]);
    const more = plan(body(end - 1, false, thickness));
    const ds = warnings(more, 900);
    expect(ds.map((d) => d.code).sort()).toEqual(["W_BOUNDARY_NO_WALL", "W_ROOM_NOT_ENCLOSED"]);
    for (const d of ds) expect(d.message).toContain("901 mm");
  });

  it("uses the face across an extra vertex and ignores a cap that only touches the line", () => {
    const shared = body(4200).replace(
      "at (0,0) size 6000x4000",
      "polygon (0,0) (6000,0) (6000,4000) (5100,4000) (0,4000)",
    );
    // The 3:4:5 crossing reaches 875 mm along the line. The square cap covers no length.
    const diagonal = "wall partition thickness 1400 { (4500,2000) (7500,6000) }";
    const cap = "wall partition thickness 1400 { (5500,2000) (5500,4000) }";
    const ds = warnings(plan(`${shared}\n${diagonal}\n${cap}`));
    // One wall, whether its end is written on the line or 10 mm past it (RM9.1053):
    // the 1400 mm wall covers x 4800 to 6200, so 4200 to 4800 is left. It was 925 mm in both checks.
    expect(ds.map((d) => d.code).sort()).toEqual(["W_ROOM_NOT_ENCLOSED"]);
    for (const d of ds) expect(d.message).toContain("600 mm");
  });

  it("does not round a half-millimetre face into a gap in a pasted extension", () => {
    const src = plan(body(4300, false, 1401));
    const gap = warnings(src).find((d) => d.code === "W_BOUNDARY_NO_WALL")!;
    expect(gap.message).toContain("open for 1000 mm");
    const move = /from `([^`]+)` to `([^`]+)`/.exec(gap.hints![0]!)!;
    expect(move.slice(1)).toEqual(["(4300,4000)", "(6000,4000)"]);
    expect(warnings(src.replace(move[1]!, move[2]!), 0)).toEqual([]);
  });

  it("reports the clear stretch and closes it at the quoted point", () => {
    for (const end of [4350, 4399]) {
      const src = plan(body(end));
      const boundary = warnings(src).find((d) => d.code === "W_BOUNDARY_NO_WALL");
      expect(boundary?.message).toContain(`open for ${5300 - end} mm (y 4000, x ${end}–5300)`);
      const move = /from `([^`]+)` to `([^`]+)`/.exec(boundary!.hints![0]!)!;
      expect(move.slice(1)).toEqual([`(${end},4000)`, "(6000,4000)"]);
      expect(warnings(src.replace(move[1]!, move[2]!), 0)).toEqual([]);
    }
    expect(warnings(plan(body(4400))).map((d) => d.code)).toEqual(["W_ROOM_NOT_ENCLOSED"]);
  });
});

suite("straight wet-room edges through crossing walls", () => {
  const room = "room at (0,0) size 4000x3000 uses bath";
  const sides = "wall partition thickness 100 { (0,0) (0,3000) (4000,3000) (4000,0) }";
  const short = "wall id=top partition thickness 100 { (0,0) (3000,0) }";
  const cross = "wall partition thickness 400 { (3800,-600) (3800,600) }";
  const bath = (walls: string, shape = room) => plan([sides, short, walls, shape].join("\n  "));

  it("clips both faces and both ends, leaving the uncovered parts on either side", () => {
    // One wall, whether its end is written on the line or 10 mm past it (RM9.1053):
    // the side wall that ends at (4000,0) covers 50 mm in every row, and `cross` ending at y 0 its 400.
    expect(gaps(bath(cross))).toEqual(["~600 mm"]);
    expect(gaps(bath(cross.replace("-600", "1")))).toEqual(["~950 mm"]);
    expect(gaps(bath(cross.replace("-600", "0")))).toEqual(["~600 mm"]);
    expect(gaps(bath(cross.replace("400 {", "400 status demolish {")))).toEqual(["~950 mm"]);
    // A 3:4:5 diagonal spans 300 mm at y = 0. Ending on the line halves that span.
    const diagonal = "wall partition thickness 240 { (3200,-400) (3800,400) }";
    expect(gaps(bath(diagonal))).toEqual(["~650 mm"]);
    expect(gaps(bath(diagonal.replace("3800,400", "3500,0")))).toEqual(["~800 mm"]);
    const arc = "wall partition thickness 300 { (3000,-500) arc (3000,500) radius 500 cw }";
    expect(gaps(bath(arc))).toEqual(["~650 mm"]);
    expect(gaps(bath(arc + "\n" + cross))).toEqual(["~350 mm"]);
  });

  it.each(transforms)("leaves the gap beyond a demolished elbow open under %s", (transform) => {
    const elbow = "(0,0) (3500,0) (3500,-3000)";
    for (const points of [elbow, elbow.split(" ").reverse().join(" ")]) {
      const src = placed(
        `wall partition thickness 100 { (0,-3000) (0,3000) (4000,3000) (4000,0) }
        wall id=old partition thickness 400 status demolish { ${points} }
        ${RECT}
        room at (0,-3000) size 3500x3000 uses hall
        room at (3500,-3000) size 3000x3000 uses office`,
        transform,
      );
      // Both legs are passages. Only a standing return extends the cover by 200 mm.
      expect(describe(src).access.edges).toHaveLength(2);
      // One wall, whether its end is written on the line or 10 mm past it (RM9.1053):
      // the side wall that ends at the corner covers 50 of the 500 mm.
      expect(gaps(src)).toEqual(["~450 mm"]);
      expect(gaps(src.replace("status demolish", "status new"))).toEqual([]);
    }
  });

  it("keeps a passage out of a standing corner on either leg", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 4000, y: 0 };
    const at = { x: 3500, y: 0 };
    const side = { a, b: at, thickness: 400 };
    const turn = { a: at, b: { x: 3500, y: -3000 }, thickness: 400 };
    const other = { a: at, b: { x: 3500, y: 3000 }, thickness: 400 };
    // One wall, whether its end is written on the line or 10 mm past it (RM9.1053):
    // the passage ends at 3500, and the two standing walls cover their own thickness.
    expect(edgeWallCover(a, b, [{ ...side, openRun: true }, turn, other], 200)).toEqual([
      [0, 3500],
      [3300, 3700],
      [3300, 3700],
    ]);
    expect(edgeWallCover(a, b, [side, { ...turn, openRun: true }], 200)).toEqual([[0, 3500]]);
  });

  it("counts a demolished partition as a way through without giving it a crossing body", () => {
    const src = plan(`room id=a polygon (0,3000) (4000,0) (4000,6000) (0,6000) uses bath
      room id=b at (4000,0) size 3000x6000
      wall id=p partition thickness 400 status demolish { (4000,0) (4000,6000) }
      wall partition thickness 100 { (0,3000) (0,6000) (7000,6000) (7000,0) (4000,0) }`);
    expect(describe(src).access.edges).toMatchObject([{ doorId: "p", between: ["a", "b"] }]);
    expect(gaps(src)).toEqual(["~5000 mm"]);
    // The standing wall covers the last 200 mm in x on the sloping side.
    expect(gaps(src.replace(" status demolish", ""))).toEqual(["~4750 mm"]);
  });

  it.each(["original", "rotate 90", "mirror x"])("counts a demolished arc along the bath edge (%s)", (transform) => {
    const body = `wall exterior thickness 200 { (0,0) (7000,0) (7000,3000) (0,3000) close }
      wall partition thickness 300 status demolish { (4000,0) arc (4000,3000) radius 20000 cw }
      room at (0,0) size 4000x3000 uses bath
      room at (4000,0) size 3000x3000 uses hall`;
    const src = transform === "original" ? plan(body) : placed(body, transform);
    expect(gaps(src)).toEqual([]);
  });

  it("clips each part of an open arc where its tangent turns past 45 degrees", () => {
    const a = { x: -600, y: 0 };
    const b = { x: 600, y: 0 };
    const arc = arcFromChord(a, b, 600, "cw", false)!;
    // At y=-400 the inner face is at x=±300 and the tangents reach 45 degrees at x=±400.
    const run = { a, b, arc, thickness: 200, openRun: true } as const;
    expect(edgeWallCover({ x: -600, y: -400 }, { x: 600, y: -400 }, [run], 200)).toEqual([
      [200, 300],
      [900, 1000],
    ]);
  });

  it("keeps a demolished arc open between rooms without shortening the gap on the straight edge", () => {
    const src = plan(`wall id=p partition thickness 400 status demolish { (3000,0) arc (3000,4000) radius 6500 cw }
      wall partition thickness 100 { (3500,0) (8000,0) (8000,4000) (3000,4000) }
      room id=a polygon (0,0) (3000,0) arc (3000,4000) radius 6500 cw (0,4000) uses hall
      room id=b polygon (3000,0) (8000,0) (8000,4000) (3000,4000) arc (3000,0) radius 6500 ccw uses bath`);
    expect(describe(src).access.edges).toMatchObject([{ doorId: "p", between: ["a", "b"] }]);
    // Only a standing arc covers about 210 mm of the gap from x=3000 to x=3500.
    const standing = src.replace(" status demolish", "");
    expect(gaps(standing)).toEqual([]);
    expect(gaps(standing.replace("(3500,0)", "(3600,0)"))).toEqual(["~390 mm"]);
    expect(gaps(src)).toEqual(["~500 mm"]);
  });

  it("measures the real gap between two crossings before applying the warning threshold", () => {
    const pair = `wall partition thickness 300 { (3150,-500) (3150,500) }\n${cross}`;
    const src = bath(pair);
    expect(gaps(src)).toEqual([]);
    expect(
      lint(src, { ruleset: { maxUnenclosedMm: 299 } }).find((d) => d.code === "W_ROOM_NOT_ENCLOSED")?.message,
    ).toContain("~300 mm");
    expect(gaps(bath(pair.replaceAll("3150", "3149")))).toEqual(["~301 mm"]);
    expect(gaps(bath(pair.replaceAll("3150", "3151")))).toEqual([]);
  });

  it("uses the same crossing on a subdivided polygon and a straight side of an arc ring", () => {
    const polygon = "room polygon (3300,0) (4000,0) (4000,3000) (0,3000) (0,0) uses wc";
    const curved = polygon.replace("(0,3000)", "arc (0,3000) radius 2000 cw");
    const wall = "wall partition thickness 100 { (4000,3000) arc (0,3000) radius 2000 cw }";
    expect(gaps(bath(cross, polygon))).toEqual(["~600 mm"]);
    expect(gaps(bath(cross + "\n" + wall, curved))).toEqual(["~600 mm"]);
  });

  it("keeps crossings local to each storey and instance of an imported bath", () => {
    const world = makeVirtualWorld({
      "bath.arch": plan(`component Bath() {
        ${sides}
        ${short.replace("3000,0", "3500,0")}
        room at (0,0) size 4000x3000 label "浴室" uses bath
      }`),
    });
    const src = plan(`import "bath.arch": Bath
      level 0 {
        place Bath() as lower at (0,0)
        ${cross}
      }
      level 1 {
        place Bath() as upper at (0,0)
        place Bath() as second at (10000,0)
        ${cross.replaceAll("3800", "13800")}
      }`);
    expect(compile(src, { world }).errors).toEqual([]);
    expect(lint(src, { world }).filter((d) => d.code === "W_ROOM_NOT_ENCLOSED")).toMatchObject([
      // One wall, whether its end is written on the line or 10 mm past it (RM9.1053):
      // a side wall ends at the corner.
      { level: 1, message: expect.stringContaining("~450 mm") },
    ]);
  });

  it.each(transforms)("keeps the door and clears the warning by extending the partition under %s", (transform) => {
    for (const backwards of [false, true]) {
      const run = (p: string) => (backwards ? p.split(" ").reverse().join(" ") : p);
      const src = placed(
        `${sides}
         wall id=top partition thickness 100 { ${run("(0,0) (3000,0)")} }
         door on top at 50% width 800
         wall partition thickness 400 { ${run("(3800,-600) (3800,600)")} }
         ${room}`,
        transform,
      );
      expect(gaps(src)).toEqual(["~600 mm"]);
      const warning = lint(src).find((d) => d.code === "W_ROOM_NOT_ENCLOSED");
      expect(warning?.hints).toContain(
        "Extend the partition so the room is walled on all sides — a door or window in the wall is fine.",
      );
      for (const end of [3600, 3800]) expect(gaps(src.replace("(3000,0)", `(${end},0)`))).toEqual([]);
    }
  });
});
