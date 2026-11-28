/**
 * `polygonsOverlap` (`src/geometry/polygon.ts`) on rings whose every vertex and edge midpoint lies
 * on the other's boundary (backlog SR.26). Two identical outlines and a rectangle filling one arm
 * of an L overlap; two rings that share only an edge or a vertex do not, and neither does a ring
 * that doubles back along the other's edge (a spike, a back-track), which the compiler accepts as
 * its effective ring; a spike drawn in pieces of `eps` or less is a pinned residue (SR.26a). For
 * each pair in the table the answer is the same whichever ring comes first and whichever way each
 * winds, at every `eps` below (0 included); under the eight quarter turns and mirrors and three
 * moves; and, all but the back-track, at the four other angles below. These are the cases pinned,
 * not a claim about every ring. `test/helpers/interiors-meet.ts` decides each case by area,
 * sharing none of the function's cases.
 */

import { describe, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { VERTEX_EPS, polygonsOverlap } from "../src/geometry/polygon.js";
import { compile, finish, lint } from "../src/index.js";
import { interiorsMeet } from "./helpers/interiors-meet.js";

const ring = (...xy: number[]): Point[] => {
  const out: Point[] = [];
  for (let i = 0; i < xy.length; i += 2) out.push({ x: xy[i]!, y: xy[i + 1]! });
  return out;
};
const rect = (x: number, y: number, w: number, h: number): Point[] => ring(x, y, x + w, y, x + w, y + h, x, y + h);

const L = ring(0, 0, 4000, 0, 4000, 2000, 2000, 2000, 2000, 4000, 0, 4000);

/** [name, a, b, overlap?] — each pair at mm scale. */
const CASES: Array<[string, Point[], Point[], boolean]> = [
  ["identical L", L, L, true],
  ["a rectangle filling the L's upright arm", L, rect(0, 0, 2000, 4000), true],
  ["a rectangle filling the L's lower arm", L, rect(0, 0, 4000, 2000), true],
  ["a square in the L's corner, flush on two sides", L, rect(0, 0, 2000, 2000), true],
  ["identical rectangles", rect(0, 0, 3000, 2000), rect(0, 0, 3000, 2000), true],
  ["nested, clear of every edge", L, rect(500, 500, 1000, 1000), true],
  ["the room in the L's notch: two shared edges", L, rect(2000, 2000, 2000, 2000), false],
  ["a room beside the L: one shared edge", L, rect(4000, 0, 2000, 2000), false],
  ["a room at the L's corner: one shared vertex", L, rect(4000, 2000, 2000, 2000), false],
  ["collinear edges meeting at one vertex", L, rect(4000, -2000, 2000, 2000), false],
  ["apart", L, rect(5000, 5000, 1000, 1000), false],
  // A spike up the notch room's edge and back: the effective ring is the L.
  [
    "an L with a spike along the notch room's edge",
    ring(0, 0, 4000, 0, 4000, 2000, 4000, 4000, 4000, 2000, 2000, 2000, 2000, 4000, 0, 4000),
    rect(2000, 2000, 2000, 2000),
    false,
  ],
  // A back-track along the notch room's top edge: the effective ring is the L.
  [
    "an L that back-tracks along the notch room's edge",
    ring(0, 0, 4000, 0, 4000, 2000, 2500, 2000, 3500, 2000, 2000, 2000, 2000, 4000, 0, 4000),
    rect(2000, 2000, 2000, 2000),
    false,
  ],
  // Two triangles either side of a slanted edge, two more of their edges meeting end to end on one
  // line: the end-to-end "run" is a rounding residue (~1e-13 mm), never a run, even at eps 0.
  [
    "triangles either side of a slanted edge",
    ring(2000, 0, 1500, 500, 500, 2000),
    ring(500, 2000, 1000, 1000, 1500, 500),
    false,
  ],
  // Two triangles meeting only at (500,500), an edge of each continuing the other's along y = x:
  // the end-to-end residue is ~1e-13 mm, so even at eps 0 they share no run.
  ["triangles meeting only at a vertex", ring(0, 0, 500, 500, 0, 1000), ring(500, 500, 1500, 1500, 400, 1500), false],
];
/** Every `eps` a caller passes, 0 included. */
const EPS = [1, 0.5, 0, VERTEX_EPS];

const reversed = (r: readonly Point[]): Point[] => [...r].reverse();

/** Every quarter turn and mirror (a signed permutation), then a move; exact in binary64. */
const D4: Array<(p: Point) => Point> = [
  (p) => ({ x: p.x, y: p.y }),
  (p) => ({ x: -p.y, y: p.x }),
  (p) => ({ x: -p.x, y: -p.y }),
  (p) => ({ x: p.y, y: -p.x }),
  (p) => ({ x: -p.x, y: p.y }),
  (p) => ({ x: p.x, y: -p.y }),
  (p) => ({ x: p.y, y: p.x }),
  (p) => ({ x: -p.y, y: -p.x }),
];
const MOVES: Point[] = [
  { x: 0, y: 0 },
  { x: 12_345, y: -6_789 },
  { x: 2 ** 23, y: 2 ** 22 },
];
/** Turns off the quarter, where shared edges agree only to a rounding (~1e-12 mm). */
const ANGLES = [0.3, 1.1, 2.5, -0.77];
const turned =
  (theta: number, by: Point) =>
  (p: Point): Point => ({
    x: p.x * Math.cos(theta) - p.y * Math.sin(theta) + by.x,
    y: p.x * Math.sin(theta) + p.y * Math.cos(theta) + by.y,
  });

describe("polygonsOverlap on flush-aligned rings (SR.26)", () => {
  for (const [name, a, b, want] of CASES) {
    it(`${name}: ${want ? "overlap" : "no overlap"}, in either order and either winding, at every eps`, () => {
      // The oracle agrees, and can say no: half the table is its "no".
      expect(interiorsMeet(a, b)).toBe(want);
      for (const eps of EPS) {
        for (const [p, q] of [
          [a, b],
          [b, a],
          [reversed(a), b],
          [a, reversed(b)],
          [reversed(a), reversed(b)],
          [reversed(b), reversed(a)],
        ] as const) {
          expect(polygonsOverlap(p, q, eps), `eps ${eps}`).toBe(want);
        }
      }
    });
  }

  it("the same answer under every quarter turn, mirror and move of the pair", () => {
    let checked = 0;
    for (const [name, a, b, want] of CASES) {
      for (const g of D4) {
        for (const t of MOVES) {
          const move = (p: Point): Point => {
            const q = g(p);
            return { x: q.x + t.x, y: q.y + t.y };
          };
          expect(polygonsOverlap(a.map(move), b.map(move)), `${name} ${t.x}`).toBe(want);
          expect(polygonsOverlap(b.map(move), a.map(move))).toBe(want);
          checked++;
        }
      }
    }
    expect(checked).toBe(CASES.length * D4.length * MOVES.length);
  });

  it("the same answer at angles off the quarter, where the shared edges agree only to a rounding", () => {
    // Not the back-track: turned, its three collinear edges and the room's edge can round to a
    // proper crossing (at 0.3 rad on main as here), which no shared-run rule decides.
    for (const [name, a, b, want] of CASES.filter(([name]) => !name.includes("back-tracks"))) {
      for (const theta of ANGLES) {
        const f = turned(theta, { x: 1234.5678, y: -987.25 });
        expect(polygonsOverlap(a.map(f), b.map(f)), `${name} ${theta}`).toBe(want);
        expect(polygonsOverlap(b.map(f), reversed(a.map(f)))).toBe(want);
      }
    }
  });

  it("a caller that has not proven both rings simple gets no shared run read", () => {
    // `checkRoomOverlaps` passes `simple` false for a ring refused as self-intersecting.
    expect(polygonsOverlap(L, L)).toBe(true);
    expect(polygonsOverlap(L, L, 1, false, false)).toBe(false);
  });

  it("residue: two rings that each pass through the other's vertices still read as apart", () => {
    // Two parallelograms whose overlap is the 3 m square (3000..6000)²: every crossing is a touch at
    // a vertex inside the other ring's edge, no run is shared and no vertex or midpoint is strictly
    // inside. Pinned as it stands so the fix (an edge entering the other ring at such a vertex,
    // `docs/backlog.md`) flips it on purpose.
    const a = ring(3000, 3000, 9000, 3000, 6000, 6000, 0, 6000);
    const b = ring(6000, 3000, 6000, 9000, 3000, 6000, 3000, 0);
    expect(interiorsMeet(a, b)).toBe(true);
    expect(polygonsOverlap(a, b)).toBe(false);
  });
});

describe("W_ROOM_OVERLAP on flush polygon rooms (SR.26)", () => {
  const codes = (body: string): Array<string | undefined> =>
    compile(`plan "P" {\n  units mm\n${body}\n}\n`, { noCache: true }).diagnostics.map((d) => d.code);
  const lRoom = (id: string) => `  room id=${id} polygon (0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000)`;

  it("two identical L rooms overlap, as two identical rectangles do", () => {
    expect(codes(`${lRoom("a")}\n${lRoom("b")}`)).toContain("W_ROOM_OVERLAP");
    expect(codes("  room id=a at (0,0) size 3000x2000\n  room id=b at (0,0) size 3000x2000")).toContain(
      "W_ROOM_OVERLAP",
    );
  });

  it("a rectangle room filling one arm of an L room overlaps it", () => {
    expect(codes(`${lRoom("a")}\n  room id=b at (0,0) size 2000x4000`)).toContain("W_ROOM_OVERLAP");
    expect(codes(`${lRoom("a")}\n  room id=b at (0,0) size 4000x2000`)).toContain("W_ROOM_OVERLAP");
  });

  it("the room in the L's notch and the room beside it do not", () => {
    const c = codes(`${lRoom("a")}\n  room id=b at (2000,2000) size 2000x2000\n  room id=c at (4000,0) size 2000x2000`);
    expect(c).not.toContain("W_ROOM_OVERLAP");
  });

  it("residue: a spike up the other room's edge in pieces under eps reads as overlapping", () => {
    // A 0.6 mm step up `x = 4000` and a 1.2 mm step back: only the way back is a run past `eps`, so
    // it reads as one on the same side. On main the plan reports nothing. Pinned as it stands so the
    // fix (an opposite-side run vetoing past `VERTEX_EPS`, `docs/backlog.md` SR.26a) flips it.
    const split = "  room id=a polygon (0,0) (4000,0) (4000,2000.6) (4000,2001.2) (4000,2000) (0,2000) uses living";
    const over = "  room id=b polygon (4000,2000) (6000,2000) (6000,4000) (0,4000) (0,2500) (4000,2500) uses kitchen";
    expect(codes(`${split}\n${over}`)).toContain("W_ROOM_OVERLAP");
    expect(codes(`  room id=a at (0,0) size 4000x2000 uses living\n${over}`)).not.toContain("W_ROOM_OVERLAP");
  });

  it("a room refused as self-intersecting reports that alone, as on main", () => {
    // Its ring shares an edge with the neighbour on the side its signed area would claim; the
    // caller passes `simple` false, so only the refusal is reported.
    const bowtie = "  room id=a polygon (0,0) (4000,0) (1000,3000) (3000,3000)";
    const next =
      "  room id=b polygon (1000,3000) (3000,3000) (3000,3500) (5000,3500) (5000,1000) (6000,1000) (6000,4500) (1000,4500)";
    expect(codes(`${bowtie}\n${next}`)).toEqual(["E_ROOM_POLY_SELF_INTERSECT"]);
  });

  it("an L whose leg doubles back along the notch room's edge does not, as on main", () => {
    // The 40 mm leg snaps to 0 on the 100 mm grid, or a parameter makes it 0: the hall's ring then
    // runs up the study's edge and back down it, and the ring the compiler accepts is the L.
    const study = "  room id=study at (2000,2000) size 2000x2000 uses office";
    const leg = (x: string): string =>
      `  room id=hall polygon (0,0) (${x},0) (${x},4000) (4000,4000) (4000,2000) (2000,2000) (2000,4000) (0,4000) uses hall`;
    expect(codes(`  grid 100\n${leg("4040")}\n${study}`)).not.toContain("W_ROOM_OVERLAP");
    expect(codes(`  let leg = 0\n${leg("4000+leg")}\n${study}`)).not.toContain("W_ROOM_OVERLAP");
  });
});

describe("W_OUTDOOR_OVERLAPS_ROOM and finish on flush outlines (SR.26)", () => {
  const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;
  const lintCodes = (body: string): Array<string | undefined> => lint(plan(body)).map((d) => d.code);
  const house = "  room id=house at (0,0) size 8000x6000 uses living";

  it("a lawn with the house's own outline overlaps it; a lawn round the house does not", () => {
    expect(lintCodes(`${house}\n  outdoor id=lawn lawn at (0,0) size 8000x6000`)).toContain("W_OUTDOOR_OVERLAPS_ROOM");
    const round = "  outdoor id=lawn lawn polygon (8000,0) (8000,6000) (0,6000) (0,9000) (11000,9000) (11000,0)";
    expect(lintCodes(`${house}\n${round}`)).not.toContain("W_OUTDOOR_OVERLAPS_ROOM");
  });

  it("a patio ring that back-tracks along the house's wall does not, as on main", () => {
    const room = "  room id=house at (0,0) size 4000x4000 uses living";
    const patio =
      "  outdoor id=patio patio polygon (4000,0) (4000,1500) (4000,500) (4000,4000) (0,4000) (0,6000) (6000,6000) (6000,0)";
    expect(lintCodes(`${room}\n${patio}`)).not.toContain("W_OUTDOOR_OVERLAPS_ROOM");
  });

  it("residue: a patio ring spiking up the house's edge in pieces under eps reads as overlapping", () => {
    // As the room pair above (SR.26a): main reports nothing; the fix flips this pin.
    const home =
      "  room id=house polygon (4000,2000) (6000,2000) (6000,4000) (0,4000) (0,2500) (4000,2500) uses living";
    const split = "  outdoor id=patio patio polygon (0,0) (4000,0) (4000,2000.6) (4000,2001.2) (4000,2000) (0,2000)";
    expect(lintCodes(`${home}\n${split}`)).toContain("W_OUTDOOR_OVERLAPS_ROOM");
    const clean = "  outdoor id=patio patio polygon (0,0) (4000,0) (4000,2000) (0,2000)";
    expect(lintCodes(`${home}\n${clean}`)).not.toContain("W_OUTDOOR_OVERLAPS_ROOM");
  });

  it("finish furnishes a bedroom whose ring has a spike along the study's edge, as on main", () => {
    // The spike runs up the study's edge and back: a bookshelf in the study is not on the bedroom's
    // floor, so the bedroom still holds no furniture and `finish` gives it some.
    const src = plan(
      [
        "  room id=bed polygon (0,0) (6000,0) (6000,3000) (6000,6000) (6000,3000) (3000,3000) (3000,6000) (0,6000) uses bedroom",
        "  room id=study at (3000,3000) size 3000x3000 uses office",
        "  wall exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }",
        "  furniture bookshelf at (5600,3500) size 400x1200",
      ].join("\n"),
    );
    const furnished = finish(src).changes.filter((c) => c.stage === "furnish" && c.room === "bed");
    expect(furnished.length).toBeGreaterThan(0);
  });
});
