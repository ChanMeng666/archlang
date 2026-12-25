/**
 * A rectilinear `room polygon` inside `walls from rooms` (issue #363, card L1; ADR 0028 §3 as
 * amended). Inside the sweep a polygon is rectangles of one owner, and an edge with one room on
 * both sides is no wall, so the L stays one room and its walls come from its ring.
 *
 * What is here: the ring decided exactly, the walls of an L, a U, a comb and two interlocked Ls,
 * the several-run rules (`#n` names, `between … thickness` over every run, `open between`
 * refused, the pairwise forms left rectangle-only), the two equivalence laws, the D4 oracle on a
 * derived L, the budgets, and a digest table of the new plans. The byte-identity law for every
 * other plan is `test/rectilinear-rooms-byte-identity.test.ts`.
 *
 * A moved digest below is a finding to explain (`docs/testing.md` §3), never a re-pin.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { resolveAll } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, joinWallSet, lint, planJsonToArch, planToJson, resolvePlan } from "../src/index.js";
import type { Point } from "../src/ast.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { impact } from "../src/impact.js";
import { clearResolveCache, DERIVED_ELEMENTS_PER_ROOM, MAX_ELEMENTS } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { edgeOfPair, wallPhraseOf } from "../src/wall-ref.js";
import { loopWinding } from "../src/geometry/band.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import {
  deriveWallsFromRooms,
  ringParts,
  sharedRuns,
  type DerivedWallSpec,
  type TileRect,
  type TileRoom,
} from "../src/room-tiling.js";
import { NULL_WORLD } from "../src/world.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { compareScenes, D4_ELEMENTS, frameFor, sceneOf, witnessCase, witnessPair } from "./helpers/d4-oracle.js";
import {
  BED,
  COMB_PLAN,
  INTERLOCKED_PLAN,
  ISSUE_PLAN,
  L_RING,
  L_RING_REVERSED,
  RECTILINEAR_PLANS,
  STATEMENT,
  U_PLAN,
} from "./tables/rectilinear-rooms-plans.js";

const API: CompilerApi = { compile, describe, lint };
const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;
const LIV = `  room id=liv polygon ${L_RING} label "Living" uses living`;
const LIV_BED = `${LIV}\n${BED}\n`;

const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
// TODO(EH3.4): differs from test/helpers/diag.ts in that it asserts the code with `!`.
const codes = (src: string): string[] => errors(src).map((d) => d.code!);

const wallsOf = (src: string) => {
  const ir = resolvePlan(src).ir;
  if (!ir) throw new Error(`the plan must resolve: ${JSON.stringify(errors(src).map((d) => d.message))}`);
  return ir.walls;
};
const pts = (s: string): Point[] => [...s.matchAll(/\((\d+),(\d+)\)/g)].map((m) => ({ x: +m[1]!, y: +m[2]! }));
const wall = (src: string, id: string) => wallsOf(src).find((w) => w.id === id)!;
const line = (src: string, id: string): number[] => wall(src, id).points.flatMap((p) => [p.x, p.y]);
const named = (src: string): string[] => wallsOf(src).map((w) => w.id);

suite("rectilinear only, decided exactly", () => {
  it("a ring with every edge horizontal or vertical joins the set, whichever way it is written", () => {
    const a = plan(`${LIV_BED}${STATEMENT}`);
    const b = plan(`  room id=liv polygon ${L_RING_REVERSED} label "Living" uses living\n${BED}\n${STATEMENT}`);
    expect(codes(a)).toEqual([]);
    expect(wallsOf(b).map((w) => [w.id, w.points, w.closed])).toEqual(
      wallsOf(a).map((w) => [w.id, w.points, w.closed]),
    );
  });

  it("a redundant vertex on an edge changes nothing", () => {
    const a = plan(`${LIV_BED}${STATEMENT}`);
    const ring = L_RING.replace("(6000,0)", "(2000,0) (6000,0)").replace(
      "(3000,3000) (3000,6000)",
      "(3000,3000) (3000,5000) (3000,6000)",
    );
    const b = plan(`  room id=liv polygon ${ring} label "Living" uses living\n${BED}\n${STATEMENT}`);
    expect(wallsOf(b).map((w) => [w.id, w.points])).toEqual(wallsOf(a).map((w) => [w.id, w.points]));
  });

  it("a four-cornered polygon is a rectangle by its ring: the same walls as `at … size`", () => {
    const ring = plan(
      `  room id=a polygon (0,0) (4000,0) (4000,3000) (0,3000)\n  room id=b at (4000,0) size 3000x3000\n${STATEMENT}`,
    );
    const box = plan(`  room id=a at (0,0) size 4000x3000\n  room id=b at (4000,0) size 3000x3000\n${STATEMENT}`);
    expect(wallsOf(ring).map((w) => [w.id, w.points])).toEqual(wallsOf(box).map((w) => [w.id, w.points]));
  });

  it("one edge a single millimetre off the axis keeps E_ROOM_NOT_RECTANGLE, in words that say why", () => {
    const src = plan(`  grid 1\n  room id=p polygon (0,0) (4000,1) (4000,3000) (0,3000)\n${STATEMENT}`);
    const d = errors(src);
    expect(d.map((x) => x.code)).toEqual(["E_ROOM_NOT_RECTANGLE"]);
    expect(d[0]!.message).toContain("rectangular or rectilinear rooms only");
    expect(d[0]!.message).toContain('"p" is a polygon room with an edge that is neither horizontal nor vertical');
    expect(d[0]!.hints?.[0]).toContain("`except p`");
  });

  it("a circle keeps E_ROOM_NOT_RECTANGLE", () => {
    const d = errors(plan(`  room id=c circle at (2000,2000) radius 2000\n${STATEMENT}`));
    expect(d.map((x) => x.code)).toEqual(["E_ROOM_NOT_RECTANGLE"]);
    expect(d[0]!.message).toContain('"c" is a circle room');
  });

  it("the pair clauses read the same test: a slanted polygon or a circle cannot be named, a rectilinear one can", () => {
    const slanted = plan(
      `  room id=a at (0,0) size 4000x3000\n  room id=p polygon (4000,0) (6000,0) (5000,3000) (4000,3000)\n  walls from rooms exterior 200 partition 100 { except p  open between a and p }`,
    );
    const d = errors(slanted);
    expect(d.map((x) => x.code)).toEqual(["E_WALL_BETWEEN_ROOM"]);
    expect(d[0]!.message).toContain("is a polygon room with an edge that is neither horizontal nor vertical");
    expect(
      codes(plan(`${LIV_BED}  walls from rooms exterior 200 partition 100 { between liv and bed thickness 150 }`)),
    ).toEqual([]);
  });

  it("every rectangle the cut makes lies inside the ring, and they fill it", () => {
    const parts = ringParts(pts(L_RING))!;
    expect(parts).toEqual([
      { x0: 0, y0: 0, x1: 6000, y1: 3000 },
      { x0: 0, y0: 3000, x1: 3000, y1: 6000 },
    ]);
    expect(ringParts(pts("(0,0) (4000,0) (3000,3000)"))).toBeUndefined();
  });
});

suite("the walls of a polygon", () => {
  it("an L beside a room: one ring round the pair, and two partitions, with nothing on the seam", () => {
    const src = plan(`${LIV_BED}${STATEMENT}`);
    expect(named(src)).toEqual(["exterior", "liv|bed", "liv|bed#2"]);
    expect(wall(src, "exterior").points).toEqual(pts("(0,0) (6000,0) (6000,6000) (0,6000)"));
    expect(line(src, "liv|bed")).toEqual([3000, 3000, 3000, 6000]);
    expect(line(src, "liv|bed#2")).toEqual([3000, 3000, 6000, 3000]);
    const outline = joinWallSet(wallsOf(src), [])!.result.outline;
    const solidAt = (p: Point): boolean => outline.reduce((n, l) => n + loopWinding(l, p), 0) !== 0;
    // The seam of the two slabs the ring is cut into runs along y 3000 for x 0–3000.
    expect(solidAt({ x: 1500, y: 3000 })).toBe(false);
    // The control: the same probe on a run that does stand.
    expect(solidAt({ x: 4500, y: 3000 })).toBe(true);
  });

  it("an L alone: the ring follows the notch", () => {
    const src = plan(`${LIV}\n${STATEMENT}`);
    expect(named(src)).toEqual(["exterior"]);
    expect(wall(src, "exterior").points).toEqual(pts(L_RING));
  });

  it("one room stays one room: one row, one area, one stamp, and a wall on each face", () => {
    const d = describe(ISSUE_PLAN);
    expect(d.rooms.map((r) => r.id)).toEqual(["liv", "bed", "bath"]);
    expect(d.rooms[0]!.area_m2).toBe(27);
    expect(d.rooms[0]!.floor_polygon).toEqual(pts(L_RING));
    expect(compile(ISSUE_PLAN, { noCache: true }).svg.match(/Living/g)).toHaveLength(1);
    expect(d.derived_walls?.map((w) => [w.name, w.between])).toEqual([
      ["exterior", undefined],
      ["liv|bed", ["liv", "bed"]],
      ["liv|bed#2", ["liv", "bed"]],
      ["liv|bath", ["liv", "bath"]],
    ]);
  });

  it("a U round a room: three runs, numbered from the smallest `y`, then `x`, the vertical first at a tie", () => {
    expect(named(U_PLAN)).toEqual(["exterior", "u|core", "u|core#2", "u|core#3"]);
    expect(line(U_PLAN, "u|core")).toEqual([3000, 3000, 3000, 6000]);
    expect(line(U_PLAN, "u|core#2")).toEqual([3000, 3000, 6000, 3000]);
    expect(line(U_PLAN, "u|core#3")).toEqual([6000, 3000, 6000, 6000]);
  });

  it("two interlocked Ls, no rectangle at all: three runs, and the ring round both", () => {
    expect(named(INTERLOCKED_PLAN)).toEqual(["exterior", "a|b", "a|b#2", "a|b#3"]);
    expect(wall(INTERLOCKED_PLAN, "exterior").points).toEqual(pts("(0,0) (9000,0) (9000,6000) (0,6000)"));
    expect(line(INTERLOCKED_PLAN, "a|b")).toEqual([6000, 0, 6000, 3000]);
    expect(line(INTERLOCKED_PLAN, "a|b#2")).toEqual([3000, 3000, 3000, 6000]);
    expect(line(INTERLOCKED_PLAN, "a|b#3")).toEqual([3000, 3000, 6000, 3000]);
  });

  it("a comb: the ring goes in and out of the empty slots, and each filled slot has its three runs", () => {
    expect(
      wallsOf(COMB_PLAN)
        .filter((w) => w.id.startsWith("a|b"))
        .map((w) => [w.id, w.thickness]),
    ).toEqual([
      ["a|b", 150],
      ["a|b#2", 150],
    ]);
    expect(wall(COMB_PLAN, "exterior").points).toHaveLength(14);
    expect(named(COMB_PLAN).filter((n) => n.startsWith("a|c"))).toEqual(["a|c", "a|c#2", "a|c#3"]);
  });

  it("`#n` and `~n` compose: an authored wall splits a later run", () => {
    const src = RECTILINEAR_PLANS.find((p) => p[0] === "coexist-second-run")![1];
    expect(named(src)).toEqual(["w", "exterior", "liv|bed", "liv|bed#2", "liv|bed#2~2"]);
    expect(line(src, "liv|bed#2~2")).toEqual([5000, 3000, 6000, 3000]);
    expect(describe(src).derived_walls?.find((w) => w.name === "liv|bed#2")?.dropped).toEqual([
      { x1: 4000, y1: 3000, x2: 5000, y2: 3000, by: "w" },
    ]);
  });

  it("names ride a frame, and the rooms a run stands between keep their own names", () => {
    const src = RECTILINEAR_PLANS.find((p) => p[0] === "placed")![1];
    const ids = named(src);
    expect(ids).toContain("w.liv|bed#2");
    expect(ids).toContain("m.liv|bed#2");
    expect(ids).toContain("n.liv|bed#2");
    expect(wallsOf(src).find((w) => w.id === "m.liv|bed#2")!._derived?.between).toEqual(["m.liv", "m.bed"]);
  });

  it("a door by position hosts on either run of a pair, and no message or hint quotes a wall's internal name", () => {
    const src = RECTILINEAR_PLANS.find((p) => p[0] === "door-at")![1];
    expect(codes(src)).toEqual([]);
    const hosts = resolvePlan(src).ir!.elements.flatMap((e) => (e.kind === "door" ? [e.host!.wallId] : []));
    expect(hosts).toEqual(["liv|bed", "liv|bed#2", "exterior"]);
    expect(
      describe(src)
        .doors.slice(0, 2)
        .map((d) => d.between),
    ).toEqual([
      ["liv", "bed"],
      ["liv", "bed"],
    ]);
    for (const [, s] of RECTILINEAR_PLANS) {
      for (const d of [...lint(s), ...compile(s, { noCache: true }).diagnostics]) {
        expect(`${d.message} ${(d.hints ?? []).join(" ")}`, s).not.toMatch(/\w\|\w/);
      }
    }
  });

  it("lint raises no wall or enclosure code on any of them: the derived walls enclose what they should", () => {
    const quiet = ["W_BOUNDARY_NO_WALL", "W_FLOOR_UNASSIGNED", "W_ROOM_OUTSIDE_SHELL", "W_EXTERIOR_RING_OPEN"];
    for (const [name, s] of RECTILINEAR_PLANS) {
      expect(
        lint(s)
          .filter((d) => quiet.includes(d.code!))
          .map((d) => d.code),
        name,
      ).toEqual([]);
    }
  });

  it("a courtyard closed by an L keeps its inner ring", () => {
    const src = RECTILINEAR_PLANS.find((p) => p[0] === "courtyard")![1];
    expect(named(src)).toContain("exterior#2");
    expect(wall(src, "exterior#2").points).toEqual(pts("(3000,3000) (3000,6000) (6000,6000) (6000,3000)"));
  });
});

suite("the refusals keep their codes", () => {
  it("E_ROOMS_OVERLAP names the pair once, however many rectangles of the ring overlap it", () => {
    const src = plan(`${LIV}\n  room id=x at (1000,2000) size 1000x2000\n${STATEMENT}`);
    const d = errors(src);
    expect(d.map((x) => x.code)).toEqual(["E_ROOMS_OVERLAP"]);
    expect(d[0]!.message.match(/overlaps/g)).toHaveLength(1);
  });

  it("E_ROOMS_NOT_TILING: a gap, and a pinch at the notch", () => {
    expect(codes(plan(`${LIV}\n  room id=x at (9000,0) size 1000x1000\n${STATEMENT}`))).toEqual(["E_ROOMS_NOT_TILING"]);
    expect(codes(plan(`${LIV}\n  room id=x at (6000,3000) size 1000x1000\n${STATEMENT}`))).toEqual([
      "E_ROOMS_NOT_TILING",
    ]);
    expect(codes(plan(`${LIV}\n  room id=x at (3000,6000) size 1000x1000\n${STATEMENT}`))).toEqual([
      "E_ROOMS_NOT_TILING",
    ]);
  });

  it("E_PARTITION_TOO_SHORT: a 1 mm jog in a ring", () => {
    const src = plan(
      `  grid 1\n  room id=a polygon (0,0) (4000,0) (4000,2000) (4001,2000) (4001,3000) (0,3000)\n  room id=b at (4000,0) size 3000x2000\n  room id=c at (4001,2000) size 2999x1000\n${STATEMENT}`,
    );
    expect(codes(src)).toEqual(["E_PARTITION_TOO_SHORT"]);
  });

  suite("a rectilinear ring the room itself refuses reports once, and leaves the set", () => {
    const FIGURE8 =
      "  room id=a polygon (0,0) (3000,0) (3000,3000) (6000,3000) (6000,6000) (3000,6000) (3000,3000) (0,3000)";
    const KEYHOLE =
      "  room id=a polygon (0,0) (6000,0) (6000,6000) (0,6000) (0,3000) (2000,3000) (2000,2000) (4000,2000) (4000,4000) (2000,4000) (2000,3000) (0,3000)";
    const DEGENERATE = "  room id=a polygon (0,0) (1000,0) (2000,0)";

    it("alone in the plan", () => {
      expect(codes(plan(`${FIGURE8}\n${STATEMENT}`))).toEqual(["E_ROOM_POLY_SELF_INTERSECT"]);
      expect(codes(plan(`${KEYHOLE}\n${STATEMENT}`))).toEqual(["E_ROOM_POLY_SELF_INTERSECT"]);
      expect(codes(plan(`${DEGENERATE}\n${STATEMENT}`))).toEqual(["E_ROOM_POLY_DEGENERATE"]);
    });

    it("between two rooms it joined: the gap it leaves is its own error, not a tiling fault", () => {
      const rooms = "  room id=b at (-2000,0) size 2000x3000\n  room id=c at (6000,3000) size 2000x3000\n";
      expect(codes(plan(`${FIGURE8}\n${rooms}${STATEMENT}`))).toEqual(["E_ROOM_POLY_SELF_INTERSECT"]);
    });

    it("what the others do wrong is still reported", () => {
      const rooms = "  room id=b at (20000,0) size 2000x3000\n  room id=c at (21000,0) size 2000x3000\n";
      expect(codes(plan(`${FIGURE8}\n${rooms}${STATEMENT}`))).toEqual([
        "E_ROOM_POLY_SELF_INTERSECT",
        "E_ROOMS_OVERLAP",
      ]);
    });

    it("named in a clause: the clause adds nothing", () => {
      const src = plan(
        `${FIGURE8}\n  room id=b at (-2000,0) size 2000x3000\n  walls from rooms exterior 200 partition 100 { open between a and b }`,
      );
      expect(codes(src)).toEqual(["E_ROOM_POLY_SELF_INTERSECT"]);
    });

    it("the law's edge: excepted, or slanted, it is judged as it always was", () => {
      const excepted = plan(`${FIGURE8}\n  walls from rooms exterior 200 partition 100 { except a }`);
      expect(codes(excepted)).toEqual(["E_ROOM_POLY_SELF_INTERSECT", "E_WALLS_FROM_NO_ROOMS"]);
      const slanted = plan(`  room id=a polygon (0,0) (4000,3000) (4000,0) (0,3000)\n${STATEMENT}`);
      expect(codes(slanted)).toEqual(["E_ROOM_POLY_SELF_INTERSECT", "E_ROOM_NOT_RECTANGLE"]);
    });
  });
});

suite("the runs of one pair are told apart in words", () => {
  const from = { from: "rooms" as const, between: ["a", "b"] as [string, string] };

  it("`#n` reads `(edge n)`, on a partition only, and through a split and a frame", () => {
    expect(edgeOfPair({ id: "a|b", _derived: from })).toBe("");
    expect(edgeOfPair({ id: "a|b~2", _derived: from })).toBe("");
    expect(edgeOfPair({ id: "a|b#2", _derived: from })).toBe(" (edge 2)");
    expect(edgeOfPair({ id: "a|b#2~3", _derived: from })).toBe(" (edge 2)");
    expect(edgeOfPair({ id: "west.a|b#3", _derived: from })).toBe(" (edge 3)");
    expect(wallPhraseOf({ id: "a|b#2", _derived: from })).toBe('the partition between "a" and "b" (edge 2)');
    // A courtyard ring's name has a `#` too, and an authored id is quoted as written.
    expect(wallPhraseOf({ id: "exterior#2", _derived: { from: "rooms", ring: "inner" } })).toBe(
      "the courtyard wall derived from the rooms",
    );
    expect(wallPhraseOf({ id: "w" })).toBe('wall "w"');
  });

  it("`impact` gives each run its own row", () => {
    const body = (t: number): string => plan(`  let t = ${t}\n${LIV_BED}  walls from rooms exterior 200 partition t`);
    const r = impact(body(100), body(150));
    const walls = r.changed.filter((c) => c.kind === "wall").map((c) => c.name);
    expect(walls).toEqual(['the partition between "liv" and "bed"', 'the partition between "liv" and "bed" (edge 2)']);
  });

  it("`#n` and `~n` compose in the same words", () => {
    const src = RECTILINEAR_PLANS.find((p) => p[0] === "coexist-second-run")![1];
    const r = impact(src, src.replace("partition 100", "partition 150"));
    expect(r.changed.filter((c) => c.kind === "wall").map((c) => c.name)).toEqual([
      'the partition between "liv" and "bed"',
      'the partition between "liv" and "bed" (edge 2)',
      'the partition between "liv" and "bed" (edge 2) (run 2)',
    ]);
  });

  it("a lint message about a later run names which one, by the rooms' names", () => {
    // A pocket door with no wall to slide into, on the second run and on the first.
    const pocket = (x: number, y: number): string =>
      plan(`${LIV_BED}${STATEMENT}\n  door id=p pocket at (${x},${y}) width 2000 wall partition`);
    const said = (src: string) => lint(src).find((d) => d.code === "W_POCKET_RUN")?.message;
    expect(said(pocket(4500, 3000))).toContain('the partition between "Living" and "Bedroom" (edge 2)');
    expect(said(pocket(3000, 4500))).toContain('the partition between "Living" and "Bedroom" ');
    expect(said(pocket(3000, 4500))).not.toContain("(edge");
  });
});

suite("the catalogue", () => {
  it("E_OPENING_HOST_AMBIGUOUS says what to do in each of its cases", () => {
    const { fix, cause } = ERROR_CATALOG.E_OPENING_HOST_AMBIGUOUS!;
    // A run that carries two walls: the existing advice, and it holds.
    expect(fix).toContain("make it one wall");
    expect(fix).toContain("`on <wall> at …`");
    // A door on a pair with several edges: the position that picks one.
    expect(fix).toContain("`at <mm> from <room>.<edge>`");
    expect(cause).toContain("only `at <mm> from <room>.<edge>`");
    // A clause on a pair with several edges: no authored wall to drop, no id to name.
    expect(fix).toContain("On an `open between` clause");
    expect(fix).toContain("`opening id=o between A and B at <mm> from B.<edge> width <mm>`");
    expect(fix).toContain("`opening at (x,y) width <mm>`");
    expect(cause).toContain("`open between A and B` derives one opening on one edge");
  });
});

suite("a pair that shares several runs", () => {
  it("`between … thickness` sets every run of the pair", () => {
    const src = plan(`${LIV_BED}  walls from rooms exterior 200 partition 100 { between liv and bed thickness 150 }`);
    expect(
      wallsOf(src)
        .filter((w) => w._derived?.between)
        .map((w) => [w.id, w.thickness]),
    ).toEqual([
      ["liv|bed", 150],
      ["liv|bed#2", 150],
    ]);
  });

  it("`open between` is refused, on the clause, naming each run", () => {
    const src = plan(`${LIV_BED}  walls from rooms exterior 200 partition 100 { open between liv and bed }`);
    const d = errors(src);
    expect(d.map((x) => x.code)).toEqual(["E_OPENING_HOST_AMBIGUOUS"]);
    expect(src.slice(d[0]!.span!.start, d[0]!.span!.end)).toBe("open between liv and bed");
    expect(d[0]!.message).toContain("x 3000, y 3000–6000");
    expect(d[0]!.message).toContain("y 3000, x 3000–6000");
    expect(d[0]!.hints?.join(" ")).toContain("one room");
    // The hint's other way out works: an opening by position, on the one run it stands on.
    const one = plan(`${LIV_BED}${STATEMENT}\n  opening id=o at (3000,4500) width 1000`);
    expect(codes(one)).toEqual([]);
    expect(wall(one, "liv|bed").openings).toHaveLength(1);
    expect(wall(one, "liv|bed#2").openings).toEqual([]);
  });

  it("`open between` on a U names all three runs, and a `width` or an `id` changes nothing", () => {
    const src = U_PLAN.replace(
      STATEMENT,
      "  walls from rooms exterior 200 partition 100 { open id=o between u and core width 1000 }",
    );
    const d = errors(src);
    expect(d.map((x) => x.code)).toEqual(["E_OPENING_HOST_AMBIGUOUS"]);
    expect(d[0]!.message).toContain("3 edges");
  });

  it("a pair of one run still opens: the L to a room it shares one edge with", () => {
    const src = RECTILINEAR_PLANS.find((p) => p[0] === "open-one-run")![1];
    expect(codes(src)).toEqual([]);
    const o = describe(src).openings;
    expect(o).toHaveLength(1);
    expect(o[0]!.between).toEqual(["liv", "din"]);
  });

  it("`wall … between` and `wall … around` stay rectangle-only, so no run is picked silently", () => {
    const between = plan(`${LIV_BED}  wall id=p partition thickness 100 between liv and bed`);
    const around = plan(`${LIV_BED}  wall id=e exterior thickness 200 around [liv bed]`);
    expect(codes(between)).toEqual(["E_ROOM_NOT_RECTANGLE"]);
    expect(codes(around)).toEqual(["E_ROOM_NOT_RECTANGLE"]);
  });

  it("what a polygon lacks still refuses: a centre, a corner in its notch (its sides: `rectilinear-sides`)", () => {
    const body = `${LIV_BED}${STATEMENT}\n`;
    expect(codes(plan(`${body}  wall id=c interior thickness 100 { (liv.cx,0) (100,0) }`))).toEqual([
      "E_ROOM_NOT_RECTANGLE",
    ]);
    expect(codes(plan(`${body}  furniture sofa in liv anchor bottom-right flush size 2000x900`))).toEqual([
      "E_PLACE_POLY",
    ]);
  });
});

/** The ring cut the other way: vertical slabs, by cutting it with its axes swapped. */
function vertical(ring: readonly Point[]): TileRect[] {
  return ringParts(ring.map((p) => ({ x: p.y, y: p.x })))!.map((r) => ({ x0: r.y0, y0: r.x0, x1: r.y1, y1: r.x1 }));
}

/** Every rectangle cut again at each coordinate of the ring: a grid of cells. */
function cells(parts: readonly TileRect[], ring: readonly Point[]): TileRect[] {
  const xs = [...new Set(ring.map((p) => p.x))].sort((a, b) => a - b);
  const ys = [...new Set(ring.map((p) => p.y))].sort((a, b) => a - b);
  const out: TileRect[] = [];
  for (const r of parts) {
    const cx = [r.x0, ...xs.filter((x) => x > r.x0 && x < r.x1), r.x1];
    const cy = [r.y0, ...ys.filter((y) => y > r.y0 && y < r.y1), r.y1];
    for (let i = 0; i + 1 < cx.length; i++)
      for (let j = 0; j + 1 < cy.length; j++) out.push({ x0: cx[i]!, y0: cy[j]!, x1: cx[i + 1]!, y1: cy[j + 1]! });
  }
  return out;
}

const shape = (walls: readonly DerivedWallSpec[]) => walls.map((w) => [w.name, w.role, w.between, w.pieces]);
const R = (id: string, x0: number, y0: number, w: number, h: number): TileRoom => ({
  id,
  rect: { x0, y0, x1: x0 + w, y1: y0 + h },
});

suite("the two equivalence laws", () => {
  const COMB_RING = pts(COMB_PLAN.match(/polygon ([^l]*)label/)![1]!);
  const U_RING = pts(U_PLAN.match(/polygon ([^l]*)label/)![1]!);

  it("any cut of a ring derives the same walls", () => {
    const cases: [readonly Point[], TileRoom[]][] = [
      [pts(L_RING), [R("bed", 3000, 3000, 3000, 3000)]],
      [U_RING, [R("core", 3000, 3000, 3000, 3000)]],
      [COMB_RING, [R("b", 0, 1000, 1000, 2000), R("c", 2000, 1000, 1000, 2000)]],
    ];
    for (const [ring, others] of cases) {
      const base = ringParts(ring)!;
      const run = (parts: TileRect[]) => deriveWallsFromRooms([{ id: "p", parts }, ...others], [], [], 100);
      const want = run(base);
      if (!want.ok) throw new Error("refused");
      for (const cut of [vertical(ring), cells(base, ring), [...cells(base, ring)].reverse()]) {
        const got = run(cut);
        if (!got.ok) throw new Error("refused");
        expect(shape(got.walls)).toEqual(shape(want.walls));
        expect(got.counts).toEqual(want.counts);
        // Not vacuous: each cut really is other rectangles.
        expect(cut).not.toEqual(base);
      }
    }
  });

  it("an L tiles to the ring and the partition lines of its two rectangles, less the seam", () => {
    const ring = pts(L_RING);
    const bed = R("bed", 3000, 3000, 3000, 3000);
    const bath = R("bath", 6000, 0, 2000, 3000);
    const asL = deriveWallsFromRooms([{ id: "liv", parts: ringParts(ring)! }, bed, bath], [], [], 100);
    const asTwo = deriveWallsFromRooms([R("a", 0, 0, 6000, 3000), R("b", 0, 3000, 3000, 3000), bed, bath], [], [], 100);
    if (!asL.ok || !asTwo.ok) throw new Error("refused");
    expect(asL.walls[0]!.pieces).toEqual(asTwo.walls[0]!.pieces);
    const lines = (w: readonly DerivedWallSpec[]) =>
      w
        .slice(1)
        .map((s) => JSON.stringify(s.pieces[0]!.points))
        .sort();
    const seam = JSON.stringify([
      { x: 0, y: 3000 },
      { x: 3000, y: 3000 },
    ]);
    expect(lines(asTwo.walls)).toContain(seam);
    expect(lines(asL.walls)).toEqual(lines(asTwo.walls).filter((l) => l !== seam));
  });

  it("the drawn join at a reflex corner is the one the same plan draws in rectangles, less the seam", () => {
    // Design §9's jog, where partitions meet the ring at (6000, 3000). The rectangle plan's walls
    // bar the seam are the L's walls, so the outlines must agree edge for edge.
    const rects = plan(
      `  room id=a at (0,0) size 6000x3000\n  room id=b at (0,3000) size 3000x3000\n${BED}\n  room id=bath at (6000,0) size 2000x3000\n${STATEMENT}`,
    );
    const edges = (walls: Parameters<typeof joinWallSet>[0]): string[] =>
      joinWallSet(walls, [])!
        .result.outline.flat()
        .map((e) => {
          if (e.t !== "line") throw new Error("a straight plan");
          return `${e.a.x},${e.a.y} ${e.b.x},${e.b.y}`;
        })
        .sort();
    const noSeam = wallsOf(rects).filter((w) => w.id !== "a|b");
    expect(noSeam).toHaveLength(wallsOf(rects).length - 1);
    expect(edges(wallsOf(ISSUE_PLAN))).toEqual(edges(noSeam));
    // The control: with its seam the rectangle plan draws something else.
    expect(edges(wallsOf(rects))).not.toEqual(edges(noSeam));
  });
});

/** A small seeded generator (no clock, no `Math.random`): the next integer below `n`. */
const lcg = (seed: number) => {
  let s = seed >>> 0;
  return (n: number): number => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return (s >>> 16) % n;
  };
};

const CELL = 1000;
const SIDE = 6;

/** A square of cells grown into `rooms` connected regions from random seeds: `cells[y][x]` = room. */
function growRegions(seed: number, rooms: number): number[][] {
  const rnd = lcg(seed);
  const cells = Array.from({ length: SIDE }, () => Array<number>(SIDE).fill(-1));
  const frontier: [number, number][] = [];
  for (let r = 0; r < rooms; r++) {
    let [x, y] = [rnd(SIDE), rnd(SIDE)];
    while (cells[y]![x] !== -1) [x, y] = [rnd(SIDE), rnd(SIDE)];
    cells[y]![x] = r;
    frontier.push([x, y]);
  }
  while (frontier.length > 0) {
    const k = rnd(frontier.length);
    const [x, y] = frontier[k]!;
    const free = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ].filter(([u, v]) => cells[v!]?.[u!] === -1);
    if (free.length === 0) {
      frontier.splice(k, 1);
      continue;
    }
    const [u, v] = free[rnd(free.length)]! as [number, number];
    cells[v]![u] = cells[y]![x]!;
    frontier.push([u, v]);
  }
  return cells;
}

/** The ring of room `r`'s cells, floor on the right, or undefined if it has a hole or touches itself. */
function traceRing(cells: readonly number[][], r: number): Point[] | undefined {
  const at = (x: number, y: number): number => cells[y]?.[x] ?? -1;
  const next = new Map<string, Point>();
  const add = (a: Point, b: Point): boolean => {
    const k = `${a.x},${a.y}`;
    const clash = next.has(k);
    next.set(k, b);
    return !clash;
  };
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      if (at(x, y) !== r) continue;
      const fine = [
        at(x, y - 1) === r || add({ x, y }, { x: x + 1, y }),
        at(x + 1, y) === r || add({ x: x + 1, y }, { x: x + 1, y: y + 1 }),
        at(x, y + 1) === r || add({ x: x + 1, y: y + 1 }, { x, y: y + 1 }),
        at(x - 1, y) === r || add({ x, y: y + 1 }, { x, y }),
      ];
      if (fine.includes(false)) return undefined;
    }
  }
  const [start] = next.keys();
  if (start === undefined) return undefined;
  const ring: Point[] = [];
  let k = start;
  do {
    const [x, y] = k.split(",").map(Number) as [number, number];
    ring.push({ x: x * CELL, y: y * CELL });
    const b = next.get(k)!;
    k = `${b.x},${b.y}`;
  } while (k !== start);
  return ring.length === next.size ? ring : undefined;
}

/** A segment as the unit edges it covers: `H|V x y`, each `CELL` long. */
function unitEdges(a: Point, b: Point): string[] {
  const out: string[] = [];
  const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  for (let x = x0; x < x1; x += CELL) out.push(`H ${x} ${y0}`);
  for (let y = y0; y < y1; y += CELL) out.push(`V ${x0} ${y}`);
  return out;
}

suite("against a cell-by-cell oracle", () => {
  it("every shared cell edge is on one partition of its pair, every outer one on the ring, and nothing else is", () => {
    let compared = 0;
    let severalRuns = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const count = 2 + (seed % 4);
      const cells = growRegions(seed, count);
      // Every other plan leaves one room out, so the union has notches of its own.
      const kept = Array.from({ length: seed % 2 === 0 ? count : count - 1 }, (_, r) => r);
      const rings = kept.map((r) => traceRing(cells, r));
      if (rings.some((r) => r === undefined)) continue;
      const rooms: TileRoom[] = kept.map((r, k) => ({ id: `r${r}`, parts: ringParts(rings[k]!)! }));
      const got = deriveWallsFromRooms(rooms, [], [], 100);
      if (!got.ok) continue;

      // The truth, read off the cells: no sweep, no ring, no rectangle.
      const want: string[] = [];
      const inSet = (x: number, y: number): number => {
        const c = cells[y]?.[x] ?? -1;
        return kept.includes(c) ? c : -1;
      };
      for (let y = 0; y <= SIDE; y++) {
        for (let x = 0; x <= SIDE; x++) {
          const pairs: [number, number, string][] = [
            [inSet(x, y - 1), inSet(x, y), `H ${x * CELL} ${y * CELL}`],
            [inSet(x - 1, y), inSet(x, y), `V ${x * CELL} ${y * CELL}`],
          ];
          for (const [a, b, edge] of pairs) {
            if (a === b) continue;
            want.push(a >= 0 && b >= 0 ? `${edge} r${Math.min(a, b)}|r${Math.max(a, b)}` : `${edge} ring`);
          }
        }
      }
      const seen: string[] = [];
      for (const w of got.walls) {
        const who = w.between ? [...w.between].sort().join("|") : "ring";
        for (const p of w.pieces) {
          const last = p.closed ? p.points.length : p.points.length - 1;
          for (let k = 0; k < last; k++) {
            for (const e of unitEdges(p.points[k]!, p.points[(k + 1) % p.points.length]!)) seen.push(`${e} ${who}`);
          }
        }
      }
      expect(seen.sort(), `seed ${seed}`).toEqual(want.sort());
      const names = got.walls.map((w) => w.name);
      expect(new Set(names).size, `seed ${seed}`).toBe(names.length);
      compared++;
      if (names.some((n) => n.includes("#"))) severalRuns++;
    }
    // Not vacuous: most seeds were compared, and many of them have a pair with several runs.
    expect(compared).toBeGreaterThan(150);
    expect(severalRuns).toBeGreaterThan(100);
  });

  it("every pair's runs are its cell edges, in the walls' order, and a door stands on the one it names", () => {
    let oneRun = 0;
    let picked = 0;
    let byPoint = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const count = 2 + (seed % 4);
      const cells = growRegions(seed, count);
      const ids = Array.from({ length: count }, (_, r) => r);
      const rings = ids.map((r) => traceRing(cells, r));
      if (rings.some((r) => r === undefined)) continue;
      // A ring of four corners is written as a rectangle, so its edges have words to pick a run by.
      const tile = (r: number): TileRoom => {
        const ring = rings[r]!;
        const [xs, ys] = [ring.map((p) => p.x), ring.map((p) => p.y)];
        const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
        return ring.length === 4
          ? { id: `r${r}`, rect: { x0, y0, x1: Math.max(...xs), y1: Math.max(...ys) } }
          : { id: `r${r}`, parts: ringParts(ring)! };
      };
      const rooms = ids.map(tile);
      const walls = deriveWallsFromRooms(rooms, [], [], 100);
      if (!walls.ok) continue;
      const line = (r: number): string => {
        const t = rooms[r]!;
        return t.rect
          ? `  room id=r${r} at (${t.rect.x0},${t.rect.y0}) size ${t.rect.x1 - t.rect.x0}x${t.rect.y1 - t.rect.y0}`
          : `  room id=r${r} polygon ${rings[r]!.map((p) => `(${p.x},${p.y})`).join(" ")}`;
      };
      const body = `${ids.map(line).join("\n")}\n${STATEMENT}`;
      for (const a of ids) {
        for (const b of ids.filter((x) => x > a)) {
          const got = sharedRuns(rooms[a]!, rooms[b]!);
          if (!got.ok) throw new Error(`seed ${seed}: refused`);
          const pair = [`r${a}`, `r${b}`].join("|");
          // Against the cells: no sweep, no ring, no rectangle.
          const truth: string[] = [];
          for (let y = 0; y <= SIDE; y++) {
            for (let x = 0; x <= SIDE; x++) {
              const on = (p: number, q: number): boolean => (p === a && q === b) || (p === b && q === a);
              if (on(cells[y - 1]?.[x] ?? -1, cells[y]?.[x] ?? -1)) truth.push(`H ${x * CELL} ${y * CELL}`);
              if (on(cells[y]?.[x - 1] ?? -1, cells[y]?.[x] ?? -1)) truth.push(`V ${x * CELL} ${y * CELL}`);
            }
          }
          const ends = (r: (typeof got.runs)[number]): [Point, Point] =>
            r.vertical
              ? [
                  { x: r.c, y: r.r0 },
                  { x: r.c, y: r.r1 },
                ]
              : [
                  { x: r.r0, y: r.c },
                  { x: r.r1, y: r.c },
                ];
          expect(got.runs.flatMap((r) => unitEdges(...ends(r))).sort(), `seed ${seed}`).toEqual(truth.sort());
          // In the walls' order: the door and the name it would read are the same run.
          const named = walls.walls.filter((w) => w.between?.join("|") === pair);
          expect(
            named.map((w) => w.pieces[0]!.points),
            `seed ${seed}`,
          ).toEqual(got.runs.map(ends));
          if (got.runs.length === 0) continue;
          const src = plan(`${body}\n  door id=d between r${a} and r${b} at center width 300`);
          if (got.runs.length === 1) {
            expect(codes(src), `seed ${seed}`).toEqual([]);
            expect(resolvePlan(src).ir!.elements.find((e) => e.id === "d")).toMatchObject({
              host: { wallId: pair },
            });
            oneRun++;
            continue;
          }
          const d = errors(src);
          expect(
            d.map((x) => x.code),
            `seed ${seed}`,
          ).toEqual(["E_OPENING_HOST_AMBIGUOUS"]);
          expect(d[0]!.message).toContain(`share ${got.runs.length} edges`);
          expect(d[0]!.hints, `seed ${seed}`).toHaveLength(got.runs.length);
          // Every fix the diagnostic quotes compiles, onto the run it names, in the walls' order.
          got.runs.forEach((_, k) => {
            const hint = d[0]!.hints![k]!;
            const at = /`[^`]*\bat ([^`]+)`/.exec(hint)![1]!;
            const fixed = at.startsWith("(")
              ? `  door id=d at ${at} width 300 wall partition`
              : `  door id=d between r${a} and r${b} at ${at} width 300`;
            if (at.startsWith("(")) byPoint++;
            else picked++;
            const fix = plan(`${body}\n${fixed}`);
            expect(codes(fix), `seed ${seed}: ${fixed}`).toEqual([]);
            expect(
              resolvePlan(fix).ir!.elements.find((e) => e.id === "d"),
              `seed ${seed}: ${fixed}`,
            ).toMatchObject({
              host: { wallId: named[k]!.name },
            });
          });
        }
      }
    }
    // Not vacuous: each path ran.
    expect(oneRun).toBeGreaterThan(100);
    expect(picked).toBeGreaterThan(5);
    expect(byPoint).toBeGreaterThan(50);
  }, 120_000);
});

suite("the D4 oracle on a derived L", () => {
  const BODY = `  ${LIV}\n  ${BED}\n  ${STATEMENT}\n    door id=d at (3000,4500) width 800 wall partition hinge left swing in`;

  it("under all eight frames every fact and every drawn primitive follows the frame", () => {
    expect(D4_ELEMENTS).toHaveLength(8);
    for (const g of D4_ELEMENTS) {
      const { vs, ctx } = witnessCase(BODY, g);
      expect(
        vs.map((v) => v.key),
        g.name,
      ).toEqual([]);
      expect(
        ctx.obsG.summary.derived_walls?.map((w) => w.name),
        g.name,
      ).toEqual(["g.exterior", "g.liv|bed", "g.liv|bed#2"]);
    }
  });

  it("the oracle can fail: the frame's image of another plan is reported", () => {
    const g = D4_ELEMENTS.find((e) => e.mirror)!;
    const { p0 } = witnessPair(BODY, g, { fixedSheet: true });
    const { gP } = witnessPair(BODY.replace(STATEMENT.trim(), "walls from rooms exterior 200 partition 150"), g, {
      fixedSheet: true,
    });
    expect(compareScenes(sceneOf(p0), sceneOf(gP), frameFor(g, 50)).length).toBeGreaterThan(0);
  });

  suite("relational doors, one on each run", () => {
    // The door's words are the component's own: `bed.top` stays that edge under every frame.
    const DOORS = `  ${LIV}\n  ${BED}\n  ${STATEMENT}\n    door id=a between liv and bed at 1200 from bed.top width 800 swing into bed\n    door id=b between liv and bed at 1200 from bed.left width 800 hinge right swing into liv`;

    it("under all eight frames each door stays on its run, and every fact and primitive follows", () => {
      for (const g of D4_ELEMENTS) {
        const { vs, ctx } = witnessCase(DOORS, g);
        expect(
          vs.map((v) => v.key),
          g.name,
        ).toEqual([]);
        expect(
          ctx.obsG.summary.doors.map((d) => [d.id, d.between, d.relation]),
          g.name,
        ).toEqual([
          ["g.a", ["g.liv", "g.bed"], "between liv and bed at 1200 from bed.top"],
          ["g.b", ["g.liv", "g.bed"], "between liv and bed at 1200 from bed.left"],
        ]);
      }
    });

    it("the oracle can fail: the door moved to the other run is reported", () => {
      const g = D4_ELEMENTS.find((e) => e.mirror)!;
      const { p0 } = witnessPair(DOORS, g, { fixedSheet: true });
      const { gP } = witnessPair(DOORS.replace("from bed.top", "from bed.right"), g, { fixedSheet: true });
      expect(compareScenes(sceneOf(p0), sceneOf(gP), frameFor(g, 50)).length).toBeGreaterThan(0);
    });
  });
});

/** The steps a source's whole resolution spends. */
function stepsOf(src: string): number {
  clearResolveCache();
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) return 0;
  const linked = link(ast, NULL_WORLD, BUILTIN_REGISTRY);
  return evaluationSteps(resolveAll(linked.plan, BUILTIN_REGISTRY, NULL_WORLD));
}

/** A staircase ring of `n` treads: as many slabs as treads, every one read against every edge. */
function staircase(n: number): string {
  const up: string[] = [];
  for (let i = 0; i < n; i++) up.push(`(${(i + 1) * 1000},${i * 1000})`, `(${(i + 1) * 1000},${(i + 1) * 1000})`);
  return `(0,0) ${up.join(" ")} (0,${n * 1000})`;
}

suite("budgets", () => {
  it("a polygon pays for its cut: more edges cost more steps, charged in the ring's size", () => {
    const steps = (n: number) => stepsOf(plan(`  room id=a polygon ${staircase(n)}\n${STATEMENT}`));
    expect(steps(20)).toBeGreaterThan(steps(10));
    // The cut is quadratic on this shape (a slab per tread, an edge read per slab); the sweep is not.
    expect(steps(40) - steps(20)).toBeGreaterThan(2 * (steps(20) - steps(10)));
  });

  it("a ring too large to cut is E_STEP_LIMIT, returned, not a hang and not a throw", () => {
    const src = plan(`  room id=a polygon ${staircase(2500)}\n${STATEMENT}`);
    expect(codes(src)).toContain("E_STEP_LIMIT");
  }, 60_000);

  // Each tooth of one comb stands in a slot of the other, so two rooms share about 4n runs.
  // `pairs` such pairs, one above the other.
  const combs = (n: number, pairs = 1): string => {
    const pair = (k: number): string => {
      const at = (x: number, y: number): string => `(${x},${y + k * 3000})`;
      const w = (2 * n + 1) * 1000;
      const a = [at(0, 0), at(w, 0), at(w, 1000)];
      const b = [at(w, 3000), at(0, 3000), at(0, 1000)];
      for (let i = n; i > 0; i--) {
        const x = 2 * i * 1000;
        a.push(at(x, 1000), at(x, 2000), at(x - 1000, 2000), at(x - 1000, 1000));
      }
      a.push(at(0, 1000));
      for (let i = 0; i < n; i++) {
        const x = 2 * i * 1000;
        b.push(at(x + 1000, 1000), at(x + 1000, 2000), at(x + 2000, 2000), at(x + 2000, 1000));
      }
      b.push(at(w, 1000));
      return `  room id=a${k} polygon ${a.join(" ")}\n  room id=b${k} polygon ${b.join(" ")}`;
    };
    return plan(`${Array.from({ length: pairs }, (_, k) => pair(k)).join("\n")}\n${STATEMENT}`);
  };

  it("two interlocked combs of 1,500 teeth stop at the step budget, before a run is cut", () => {
    expect(wallsOf(combs(3)).filter((w) => w._derived?.between)).toHaveLength(4 * 3 + 1);
    // A ring's self-intersection scan is charged first, so the real count below is never reached
    // on this plan: 6,004 vertices are 18 million pairs, 3.6 times the budget.
    expect(codes(combs(1500))).toEqual(["E_STEP_LIMIT"]);
  }, 60_000);

  it("many small combs: the flat pre-charge covers their rooms, the real count refuses", () => {
    // 400 rooms pre-charge 4,000 walls and share 5,200, each ring far inside the budget.
    const src = combs(6, 200);
    expect(400 + 400 * DERIVED_ELEMENTS_PER_ROOM).toBeLessThan(MAX_ELEMENTS);
    const d = errors(src);
    expect(d.map((x) => x.code)).toEqual(["E_ELEMENT_LIMIT"]);
    expect(d[0]!.message).toContain("would derive up to 5200");
  }, 60_000);
});

suite("Plan JSON", () => {
  it("round-trips an L: the ring and the statement, never a derived wall, and the same drawing", () => {
    const { json } = planToJson(ISSUE_PLAN);
    const text = JSON.stringify(json);
    expect(text).toContain("walls_from_rooms");
    expect(text).not.toContain("liv|bed");
    const back = planJsonToArch(json);
    expect(compile(back.source!, { noCache: true }).svg).toBe(compile(ISSUE_PLAN, { noCache: true }).svg);
  });
});

/** Measured on this branch, with `test/tables/rectilinear-rooms-plans.ts` as it stands. */
const DIGESTS: [string, string][] = [
  ["b022b21048e56b8de7e49f0482b051f1361763a61e23a05be570265e9c8c3b02", "issue"], // net room stamps and basis note (was 5f2d0bbf)
  ["d323196be6030a93395a8cce964ce95f7960f705d14400fbff0b2bf081544258", "issue-tiled"], // net room stamps and basis note (was 0e3c48a4)
  ["871ef7c50078f983ae4e062e3f6115eba21efbb4e8e4001516dfbcd1cd9aedf2", "notch-outside"], // net room stamps and basis note (was 88304076)
  ["b623ece8b2ca1e495c79dd5289d9b080cb91fba7ffc603140f2d609731a8e0af", "u"], // net room stamps and basis note (was 797dbf8b)
  ["b3673593302c05e9ade8c6e4cd0b00563334b5ce48bbbce775218f9354ab0ba3", "comb"], // net room stamps and basis note (was e8cc696a)
  ["b229bafbf59ca1fb429b448f0c313e3bc4808cc1ba1a3cb186a504814a913f29", "interlocked"], // net room stamps and basis note (was 62946cee)
  ["0584db965c549a34be56449a3e1d6e54998a3136709d61b2e6c0f8cf78b37115", "two-runs-one-line"], // net room stamps and basis note (was 3a73d893)
  ["a991e5e39886fa73f387777c5dbbc6afe2c2281982e178c1b7a4dd00aa8de6a8", "courtyard"], // net room stamps and basis note (was 95511dfd)
  ["9fbfaa6bf5824ffe443c21c8613dade5768ffcde2913a058e2673c11c9fb38c2", "coexist-second-run"], // net room stamps and basis note (was de0183f0)
  ["1f96bdf04bb7acec002f3bf23fcd67fcd07f43fcdd0eb5b7c1686f79ef3afb18", "open-one-run"], // net room stamps and basis note (was 818566c7)
  ["c47717416d0954cf16695be25f768d4e9d6220cc142c33bf62b6e20b408a30eb", "door-at"], // net room stamps and basis note (was 8cf9a11a)
  ["66e6d9cee8eb634ae69cbf03a0d57350f74027fcd655011288a76919779808fe", "placed"], // net room stamps and basis note (was 70d9682e)
  ["2d9267520b700e62da1ffa63c00a852ac940023f643fe711ad42ff552abf54a4", "doors-both-runs"], // net room stamps and basis note (was 0f051e46); `centreline_at`, see ./byte-identity-baseline.ts
  ["6b47e52878435a1a25fadf9f6b5f9ac57f65feca6d9d1abc2d1fa756dc9cd351", "door-u"], // net room stamps and basis note (was 4fcb697a); `centreline_at`, see ./byte-identity-baseline.ts
  ["019ccebb2d4684de2ddaeede8579428d6fc1d644a0d5c6ed2297b06424db1cdc", "door-one-run"], // net room stamps and basis note (was 7f8fd6e2); `centreline_at`, see ./byte-identity-baseline.ts
  ["fe4e9bf7f409b9f59e6102d73397258c5220682df813ad745692c269324879c8", "sides"], // RM9.551: lint hints name a change that was tried (was 5fd35cfc). net room stamps and basis note (was 39215ac1)
  ["a11a43b6519fd0688b40f1b6aa4b2ce3ba292c77e35ae341811a24e8e706154c", "issue-whole"], // net room stamps and basis note (was 8b299f20); RM9.6 CV08 (was 816e177d): lint() gains W_SEAT_FACING_WALL (its sofa, `anchor bottom-left flush` at rotate 0)
  ["25f8cf57005e99c18df0bf56cb7c448cdeeb47cb29976c3ec539e39770a3ca46", "doors-placed"], // net room stamps and basis note (was 46f0683f); `centreline_at`, see ./byte-identity-baseline.ts
];

suite("the digest table", () => {
  it("pins every plan", () => {
    expect(DIGESTS.map((d) => d[1])).toEqual(RECTILINEAR_PLANS.map((p) => p[0]));
  });
  for (const [digest, name] of DIGESTS) {
    it(name, () => {
      const src = RECTILINEAR_PLANS.find((p) => p[0] === name)![1];
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    });
  }
});
