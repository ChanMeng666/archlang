/**
 * A door, window or opening stands at ONE point, on its host's line (card RM9.520): the hole in the
 * wall, the symbol, `describe()` and `lint()` all read it. The hole was put there by card RM8.8d; the
 * rest still read the point as written, which the grid leaves beside a slanted or curved wall.
 */
import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { doorLeaves } from "../src/geometry.js";
import { edgeStart } from "../src/geometry/band.js";
import { compile, describe as describePlan, lint, planToJson } from "../src/index.js";
import type { RDoor, ROpening, RWindow } from "../src/ir.js";
import { joinWallSet } from "../src/wall-join.js";

const KINDS = ["door", "window", "opening"] as const;
type Hosted = RDoor | RWindow | ROpening;
const n = (src: string): Hosted => resolvePlan(src).ir!.elements.find((e): e is Hosted => e.id === "n")!;
const codes = (src: string): string[] => [...compile(src).diagnostics, ...lint(src)].map((d) => d.code!);
const loops = (src: string): number => joinWallSet(compile(src).scene!.walls!, [])!.result.outline.length;
/** The middle of the symbol's cover, the first node its layer draws for a plan with only `n` on it. */
const symbolAt = (src: string, layer: string): Point => {
  const node = compile(src).scene!.nodes.find((x) => x.layer === layer)!;
  if (node.prim.t !== "polygon") throw new Error(node.prim.t);
  const { pts } = node.prim;
  return { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length };
};
const near = (p: Point, q: Point): void => {
  expect(p.x).toBeCloseTo(q.x, 6);
  expect(p.y).toBeCloseTo(q.y, 6);
};

/** A 3-4-5 wall from corner to corner of a 6000 x 8000 house, in four frames. (2500,3500) is 100 mm off it. */
const FRAMES: Array<[name: string, map: (x: number, y: number) => [number, number]]> = [
  ["as drawn", (x, y) => [x, y]],
  ["turned 90 degrees", (x, y) => [8000 - y, x]],
  ["mirrored", (x, y) => [6000 - x, y]],
];
const slanted = (map: (x: number, y: number) => [number, number], body: string, grid = 500): string => {
  const p = (...q: Array<[number, number]>): string => q.map(([x, y]) => `(${map(x, y).join(",")})`).join(" ");
  return `plan "S" {
  units mm
  grid ${grid}
  wall id=shell exterior thickness 200 { ${p([0, 0], [6000, 0], [6000, 8000], [0, 8000])} close }
  wall id=mid partition thickness 50 { ${p([0, 0], [6000, 8000])} }
  room id=hall polygon ${p([0, 0], [6000, 0], [6000, 8000])} label "Hall" uses hall
  room id=back polygon ${p([0, 0], [6000, 8000], [0, 8000])} label "Living" uses living
  opening id=f at ${p([4000, 0])} width 1000 wall shell
  ${body}
}`;
};

/** A room with a half-round end: the arc's centre is (3000,4000), its radius 3000, so its crown is (3000,7000). */
const curved = (body: string): string => `plan "A" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) arc (0,4000) radius 3000 cw close }
  room id=r polygon (0,0) (6000,0) (6000,4000) arc (0,4000) radius 3000 cw label "Hall" uses hall
  ${body}
}`;

describe("an opening hosted by name on a slanted wall", () => {
  it.each(FRAMES)("is on the wall for every reader, wherever the grid carried its point: %s", (_, map) => {
    for (const kind of KINDS) {
      const src = slanted(map, `${kind} id=n on mid at 4500 width 1000`);
      const el = n(src);
      const [x, y] = map(2580, 3440); // the foot of (2500,3500)
      near(el.at, { x, y });
      const [wx, wy] = map(2500, 3500);
      expect(el._written).toEqual({ x: wx, y: wy });
      // The wall opens there, and nothing reports the opening as off it or as touching a third room.
      near(resolvePlan(src).ir!.walls[1]!.openings[0]!.at, { x, y });
      expect(codes(src)).not.toContain("W_CONNECTOR_AMBIGUOUS");
      expect(codes(src).filter((c) => c.endsWith("_OFF_WALL"))).toEqual([]);
      if (kind !== "window") {
        const { access } = describePlan(src);
        expect(access.edges.map((e) => [...e.between].sort())).toContainEqual(["back", "hall"]);
        expect(access.edges.some((e) => e.ambiguous)).toBe(false);
      }
    }
  });

  it("draws its symbol in the hole", () => {
    const src = slanted((x, y) => [x, y], "window id=n on mid at 4500 width 1000");
    near(symbolAt(src, "windows"), { x: 2580, y: 3440 });
    near(symbolAt(src.replace("window id=n", "door id=n"), "doors"), { x: 2580, y: 3440 });
  });

  it("keeps the written point in Plan JSON", () => {
    const src = slanted((x, y) => [x, y], "window id=n on mid at 4500 width 1000");
    const row = planToJson(src).json!.openings!.find((o) => o.id === "n")!;
    expect([row.x, row.y]).toEqual([2500, 3500]);
  });
});

describe("an opening written at a point beside a straight wall", () => {
  const plan = (y: number, kind = "door"): string => `plan "P" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r at (0,0) size 5000x4000 label "Hall" uses hall
  ${kind} id=n at (2500,${y}) width 900
}`;
  it("is the opening on the line up to the wall's reach, and stays off it past that", () => {
    for (const kind of KINDS) {
      for (const y of [1, 90, 299, 300]) {
        expect(n(plan(y, kind)).at, `${kind} ${y}`).toEqual({ x: 2500, y: 0 });
        expect(compile(plan(y, kind)).svg, `${kind} ${y}`).toBe(compile(plan(0, kind)).svg);
        const { source: _, ...off } = describePlan(plan(y, kind)) as unknown as Record<string, unknown>;
        const { source: __, ...on } = describePlan(plan(0, kind)) as unknown as Record<string, unknown>;
        expect(off).toEqual(on);
      }
      const far = plan(301, kind);
      expect(n(far).at).toEqual({ x: 2500, y: 301 });
      expect(n(far)._written).toBeUndefined();
      expect(codes(far)).toContain(`W_${kind.toUpperCase()}_OFF_WALL`);
      expect(loops(far)).toBe(2);
    }
  });

  it("an opening on the line already carries no second point", () => {
    expect("_written" in n(plan(0))).toBe(false);
  });
});

describe("an opening beside a curved wall", () => {
  it("goes to the arc at its own angle, and joins the room the hole opens into", () => {
    for (const kind of ["door", "opening"] as const)
      for (const y of [6750, 6990, 7100, 7250]) {
        const src = curved(`${kind} id=n at (3000,${y}) width 1000`);
        near(n(src).at, { x: 3000, y: 7000 });
        expect(loops(src)).toBe(1);
        expect(describePlan(src).access.entrances).toEqual(["n"]);
        expect(codes(src)).not.toContain("W_ROOM_DISCONNECTED");
      }
  });

  it("past the wall's reach it is reported and the wall stays whole", () => {
    for (const kind of KINDS)
      for (const y of [6600, 7350, 9000]) {
        const src = curved(`${kind} id=n at (3000,${y}) width 1000`);
        expect(codes(src), `${kind} ${y}`).toContain(`W_${kind.toUpperCase()}_OFF_WALL`);
        // A closed ring's two outlines, none cut into the other.
        expect(loops(src), `${kind} ${y}`).toBe(2);
      }
  });

  it("the walls between its jambs are the ones the symbol stands in", () => {
    const src = curved("door id=n at (3000,7200) width 1000");
    const same = curved("door id=n at (3000,7000) width 1000");
    const corners = (s: string): string[] =>
      joinWallSet(compile(s).scene!.walls!, [])!
        .result.outline.flat()
        .map((e) => `${edgeStart(e).x.toFixed(3)},${edgeStart(e).y.toFixed(3)}`)
        .sort();
    expect(corners(src)).toEqual(corners(same));
    expect(compile(src).svg).toBe(compile(same).svg);
  });
});

describe("past a bend of its wall (RM9.520 review)", () => {
  // Hosted by the first run at (4900,1850), 100 mm past its end; the point on the line is nearer the second.
  const bent = (at: string, first = "", x = (v: number): number => v): string => `plan "B" {
  units mm
  ${first}wall id=w partition thickness 200 { (${x(8000)},2000) (${x(5000)},2000) (${x(3000)},4000) }
  door id=n at ${at} width 900
}`;
  const run = (src: string): [number | undefined, string[]] => {
    const wall = resolvePlan(src).ir!.walls.find((w) => w.id === "w")!;
    const alone = joinWallSet([wall], [])!;
    return [
      wall.openings[0]!.seg,
      alone.result.outline.flat().map((e) => `${Math.round(edgeStart(e).x)},${Math.round(edgeStart(e).y)}`),
    ];
  };
  it("the hole is in the run that hosts the symbol", () => {
    const src = bent("(4900,1850)");
    near(n(src).at, { x: 4900, y: 2000 });
    const [seg, corners] = run(src);
    expect(seg).toBe(0);
    // The door's right jamb, square across the first run.
    for (const c of ["5350,1900", "5350,2100"]) expect(corners).toContain(c);
    const [mSeg, mirrored] = run(bent("(5100,1850)", "", (v) => 10000 - v));
    expect(mSeg).toBe(0);
    for (const c of ["4650,1900", "4650,2100"]) expect(mirrored).toContain(c);
  });
  it("and so when it is handed there from a demolished wall", () => {
    const old = "wall id=old partition thickness 100 status demolish { (3000,1850) (8000,1850) }\n  ";
    const [seg, corners] = run(bent("(4900,1850)", old));
    expect(seg).toBe(0);
    for (const c of ["5350,1900", "5350,2100"]) expect(corners).toContain(c);
  });
});

describe("the side a door swings to (RM9.520 review)", () => {
  // The wall runs so that the room is on its `out` side: a side that could not be read falls back to `in`.
  const house = (y: number, rest: string): string => `plan "H" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (0,4000) (5000,4000) (5000,0) close }
  room id=r at (0,0) size 5000x4000 label "Hall" uses hall
  door ${rest.startsWith("garage") ? "garage " : ""}id=n at (2500,${y}) width 900 ${rest.replace("garage", "")}
}`;
  it("is read where the door stands, for `inward`, `outward`, `into` and a garage door", () => {
    for (const rest of ["swing inward", "swing outward", "swing into r", "garage"])
      for (const y of [-250, 250]) {
        const [off, on] = [house(y, rest), house(0, rest)];
        expect(codes(off), `${rest} ${y}`).toEqual(codes(on));
        expect(codes(on)).not.toContain("E_SWING_SIDE");
        const side = rest === "swing outward" ? "in" : "out";
        expect([(n(off) as RDoor).swing, (n(on) as RDoor).swing], `${rest} ${y}`).toEqual([side, side]);
      }
    // Past the wall's reach it stands where it was written, and that is where its side is read.
    expect(codes(house(301, "swing inward"))).toEqual(expect.arrayContaining(["W_DOOR_OFF_WALL", "E_SWING_SIDE"]));
  });
  it.each(FRAMES)("on a slanted wall into either room: %s", (_, map) => {
    const swing = (room: string): string => {
      const src = slanted(map, `door id=n on mid at 4500 width 1000 swing into ${room}`);
      expect(codes(src)).not.toContain("W_SWING_ROOM_NOT_ADJACENT");
      return (n(src) as RDoor).swing;
    };
    expect([swing("hall"), swing("back")].sort()).toEqual(["in", "out"]);
  });
});

describe("off a curved wall (RM9.520 review)", () => {
  it("the symbol is drawn at the written point, as beside a straight wall", () => {
    const layers = { door: "doors", window: "windows", opening: "openings" };
    for (const kind of KINDS)
      for (const y of [6600, 7350])
        near(symbolAt(curved(`${kind} id=n at (3000,${y}) width 1000`), layers[kind]), { x: 3000, y });
    const src = curved("door id=n at (3000,6600) width 1000");
    // The leaf hangs on a jamb of that symbol, not on one of the wall's.
    expect(doorLeaves(n(src) as RDoor)[0]!.hinge.y).toBeCloseTo(6600, 6);
  });
});

describe("a window at the 45 degree point of a curved wall", () => {
  it("faces the same way wherever the plan stands: the stated tie, N or S before E or W", () => {
    // `examples/aquarium.arch`'s own corner: grid 500 leaves the point 21 mm past the arc.
    for (const t of [0, 1000, 1500, 17000, 61500, 123456, 700100]) {
      const p = (x: number, y: number): string => `(${x + t},${y + t})`;
      const src = `plan "T" {
  units mm
  grid 500
  wall id=w exterior thickness 300 { ${p(0, 0)} ${p(60000, 0)} ${p(60000, 28000)} arc ${p(48000, 40000)} radius 12000 cw ${p(0, 40000)} close }
  room id=r polygon ${p(0, 0)} ${p(60000, 0)} ${p(60000, 28000)} arc ${p(48000, 40000)} radius 12000 cw ${p(0, 40000)}
  window id=n on w at 50% width 2000
}`;
      expect(
        describePlan(src).windows.map((w) => w.facing),
        `${t}`,
      ).toEqual(["S"]);
    }
  });
});

describe("past the end of a curved wall (RM9.520 review)", () => {
  // Within 300 mm of the arc's circle, 500 mm from the arc itself.
  const plan = (kind: string, x = (v: number): number => v, turn = "cw"): string => `plan "E" {
  units mm
  wall id=w partition thickness 200 { (${x(6000)},4000) arc (${x(0)},4000) radius 3000 ${turn} }
  ${kind} id=n at (${x(5700)},3600) width 1000
}`;
  it("the symbol is drawn at the written point, and the wall stays whole", () => {
    const layers = { door: "doors", window: "windows", opening: "openings" };
    for (const kind of KINDS) {
      for (const [src, x] of [
        [plan(kind), 5700],
        [plan(kind, (v) => 6000 - v, "ccw"), 300],
      ] as const) {
        expect(codes(src), kind).toContain(`W_${kind.toUpperCase()}_OFF_WALL`);
        near(symbolAt(src, layers[kind]), { x, y: 3600 });
        expect(loops(src), kind).toBe(1);
      }
    }
  });
});

describe("in a placed part (RM9.520 review)", () => {
  const body = (kind: string): string => `wall id=mid partition thickness 50 { (0,0) (6000,8000) }
    ${kind} id=n on mid at 4500 width 1000`;
  it("stands on its wall's line, turned or mirrored", () => {
    for (const kind of KINDS)
      for (const how of ["", "rotate 90", "rotate 180", "mirror x", "rotate 270 mirror y"]) {
        const src = `plan "P" {
  units mm
  grid 500
  component part() {
    ${body(kind)}
  }
  place part() as p at (20000,20000) ${how}
}`;
        expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        const el = resolvePlan(src).ir!.elements.find((e): e is Hosted => e.id === "p.n")!;
        const { a, b } = el.host!;
        const off = ((b.x - a.x) * (el.at.y - a.y) - (b.y - a.y) * (el.at.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
        expect(Math.abs(off), how).toBeLessThan(1e-6);
        expect(Math.hypot(el._written!.x - el.at.x, el._written!.y - el.at.y), how).toBeCloseTo(100, 6);
        // From the same end of the wall as in the plan itself: (2580,3440) along the 3-4-5 line.
        expect(Math.hypot(el.at.x - a.x, el.at.y - a.y), how).toBeCloseTo(4300, 6);
      }
  });
});

describe("a building of two storeys", () => {
  it("puts each storey's opening on its own wall's line", () => {
    const storey = (id: string, kind: string): string => `level ${id === "a" ? 1 : 2} "${id}" {
    wall id=w${id} partition thickness 50 { (0,0) (6000,8000) }
    ${kind} id=n${id} on w${id} at 4500 width 1000
  }`;
    const src = `plan "L" {\n  units mm\n  grid 500\n  ${storey("a", "door")}\n  ${storey("b", "window")}\n}`;
    const { pages, diagnostics } = compile(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(pages!.map((p) => p.level)).toEqual([1, 2]);
    for (const { scene } of pages!) near(scene!.walls![0]!.openings[0]!.at, { x: 2580, y: 3440 });
  });
});

describe("Plan JSON, where two walls of one category pass the written point", () => {
  it("asks the way back's host of the point it writes, not of the one on the line", () => {
    const plan = (kind: string, wall: string): string => `plan "K" {
  units mm
  wall id=k garden thickness 200 { (4000,0) (10000,0) }
  wall id=k2 garden thickness 200 { (4000,40) (10000,40) }
  ${kind} id=n at (7000,20) width 900 wall ${wall}
}`;
    for (const kind of KINDS) {
      const { json, dropped } = planToJson(plan(kind, "k2"));
      expect(n(plan(kind, "k2")).at, kind).toEqual({ x: 7000, y: 40 });
      expect([json!.openings![0]!.x, json!.openings![0]!.y], kind).toEqual([7000, 20]);
      expect(dropped, kind).toEqual([{ clause: "opening host", count: 1, ids: ["n"] }]);
      expect(planToJson(plan(kind, "k")).dropped, kind).toBeUndefined();
    }
  });
});

describe("a wall that is demolished", () => {
  it("hands its opening to the standing wall by the point it was written at", () => {
    const src = `plan "D" {
  units mm
  wall id=old partition thickness 100 status demolish { (0,0) (5000,0) }
  wall id=new partition thickness 100 status new { (0,60) (5000,60) }
  door id=n at (2500,20) width 900
}`;
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const { ir } = resolvePlan(src);
    const el = ir!.elements.find((e): e is RDoor => e.id === "n")!;
    expect([el.host!.wallId, el.at, el._written]).toEqual(["new", { x: 2500, y: 60 }, { x: 2500, y: 20 }]);
  });
});
