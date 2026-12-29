/** Rooms selected from uncut wall bands, certified against hand rings, survey tiles and wallFaces (RM9.701). */

import { describe, expect, it } from "vitest";
import { MATRICES } from "../src/algebra/d4.js";
import { wallFaces } from "../src/analyze/wall-faces.js";
import type { Point } from "../src/ast.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { arcFromChord } from "../src/geometry/arc.js";
import { wallEndFaces } from "../src/geometry/free-ends.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { localWallRooms, roomsFromWalls } from "../src/geometry/room-from-walls.js";
import { roomAreaMm2, roomRing } from "../src/geometry/room-ring.js";
import type { RWall } from "../src/ir.js";
import { MODEL_RANGE_MM } from "../src/num-format.js";

const p = (x: number, y: number): Point => ({ x, y });

function wall(x: number, y: number, x2: number, y2: number, thickness = 200): RWall {
  return {
    kind: "wall",
    category: "exterior",
    id: "",
    material: "poche",
    height: 3000,
    hatchScale: 1,
    hatchAngle: 0,
    points: [p(x, y), p(x2, y2)],
    thickness,
    closed: false,
    openings: [],
  };
}

const rect = (l: number, t: number, r: number, b: number) => [p(l, t), p(r, t), p(r, b), p(l, b)];
const box = (l: number, t: number, r: number, b: number, h = 200) => [
  wall(l, t, r, t, h),
  wall(r, t, r, b, h),
  wall(l, b, r, b, h),
  wall(l, t, l, b, h),
];
const shell = box(0, 0, 6000, 4000);
const seed = p(1000, 1000);
const flur = rect(360, 360, 4625, 2660);
const bad = rect(4625, 360, 7190, 2050);
const kitchen = [p(4625, 2050), p(7190, 2050), p(7190, 7640), p(360, 7640), p(360, 2660), p(4625, 2660)];
const seeds = [seed, p(5000, 1000), p(1000, 3000)];

// #2613, as measured. The kitchen/bath wall starts 5 mm beyond one axis
// and its retained cap crosses the far inside face by just 30 mm.
const survey = [
  wall(360, 360, 7190, 360, 720),
  wall(7190, 360, 7190, 7640, 660),
  wall(360, 7640, 7190, 7640, 720),
  wall(360, 360, 360, 7640, 720),
  wall(720, 2660, 4520, 2660),
  wall(4625, 720, 4625, 2900, 210),
  wall(4620, 2050, 6790, 2050),
];
const flush = [
  wall(0, 360, 3000, 360, 720),
  wall(3000, 300, 6000, 300, 600),
  wall(6000, 300, 6000, 4000),
  wall(0, 4000, 6000, 4000),
  wall(0, 360, 0, 4000),
];
const step = [p(3000, 300), p(6000, 300), p(6000, 4000), p(0, 4000), p(0, 360), p(3000, 360)];

function accepted(walls: RWall[], points = [seed]) {
  const result = roomsFromWalls(walls, points);
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result;
}

function reference(walls: RWall[]) {
  const wf = wallFaces(walls.filter((w) => w.status !== "demolish").map((w, i) => ({ ...w, id: String(i) })));
  if (!wf || "refused" in wf) throw new Error(JSON.stringify(wf));
  return wf;
}

/** The independent joinery reader must find the same number of faces and
 * match each selected point to a distinct face of the expected area. */
function compare(walls: RWall[], points = [seed]) {
  const wf = reference(walls);
  const result = accepted(walls, points);
  expect(result.faces).toBe(wf.faces.length);
  expect(result.rooms).toHaveLength(points.length);
  const seen = new Set<number>();
  for (const [i, q] of points.entries()) {
    const face = wf.faceAt(q);
    expect(face).toBeGreaterThanOrEqual(0);
    expect(result.rooms[i]!.floorAreaMm2).toBeCloseTo(wf.faces[face]!.area, 5);
    seen.add(face);
  }
  expect(seen.size).toBe(points.length);
  return result;
}

// Normalise only the starting vertex and traversal. Every corner must
// still be present, including concave corners and small axis changes.
function canonical(ring: readonly Point[]) {
  const first = ring.indexOf(ring.reduce((a, b) => (a.y < b.y || (a.y === b.y && a.x < b.x) ? a : b)));
  const vs = [...ring.slice(first), ...ring.slice(0, first)];
  return vs[1]!.x > vs[0]!.x ? vs : [vs[0]!, ...vs.slice(1).reverse()];
}

describe("The seven walls and the 60 mm change of axis", () => {
  it("finds all three hand rings, including the kitchen step, without editing a host", () => {
    const walls = structuredClone(survey);
    walls[0]!.openings.push({ kind: "door", at: p(3895, 360), width: 1010 });
    walls[4]!.openings.push({ kind: "door", at: p(3940, 2660), width: 840 });
    const before = structuredClone(walls);
    const { rooms, faces, edges } = compare(walls, seeds);
    expect(walls).toEqual(before);
    expect(faces).toBe(3);
    expect(edges).toBe(35 + 4);
    expect(rooms.map(roomRing)).toEqual([flur, bad, kitchen]);
    expect(rooms.map((r) => !!r.poly)).toEqual([false, false, true]);
    expect(rooms.map(roomAreaMm2)).toEqual([9809500, 4334850, 35578050]);
    expect(rooms.map((r) => r.floorAreaMm2)).toEqual([6992000, 2619900, 29022700]);
    expect(rooms.map((r) => r.walls)).toEqual([
      [0, 3, 4, 5],
      [0, 1, 5, 6],
      [1, 2, 3, 4, 5, 6],
    ]);
    expect(rooms[2]).toMatchObject({ at: p(360, 2050), size: { w: 6830, h: 5590 } });
    expect(accepted(survey, [p(3280, 4065)]).rooms).toEqual([rooms[2]]);
    expect(compare([...survey.slice(0, -1), wall(4620, 2050, 6860, 2050)], seeds).rooms).toEqual(rooms);
  });

  it("checks every tile against tape readings, including the 10 mm strip missed in #2608", () => {
    // No band, offset, joinery or polygon code in this area oracle. Break
    // the inside of the exterior shell on the three taped partition spans.
    const xs = [720, 4520, 4625, 4730, 6860];
    const ys = [720, 1950, 2140, 2150, 2560, 2750, 2760, 2900, 7270, 7280];
    const wf = reference(survey);
    const faces = seeds.map((s) => wf.faceAt(s));
    const { rooms } = accepted(survey, seeds);
    const areas = [0, 0, 0];
    let reported = 0;
    let checked = 0;
    for (const [i, x0] of xs.slice(0, -1).entries()) {
      for (const [j, y0] of ys.slice(0, -1).entries()) {
        const x1 = xs[i + 1]!;
        const y1 = ys[j + 1]!;
        const x = (x0 + x1) / 2;
        const y = (y0 + y1) / 2;
        const area = (x1 - x0) * (y1 - y0);
        checked++;
        const solid =
          (x < 4520 && y > 2560 && y < 2760) ||
          (x > 4520 && x < 4730 && y < 2900) ||
          (x > 4730 && y > 1950 && y < 2150);
        expect(wf.solid(p(x, y))).toBe(solid);
        if (solid) continue;
        const room = y < 2560 && x < 4520 ? 0 : y < 1950 && x > 4730 ? 1 : 2;
        areas[room] = areas[room]! + area;
        if (y < 7270 && (y > 2750 || (x > 4625 && y > 2140))) reported += area;
        expect(wf.faceAt(p(x, y))).toBe(faces[room]);
        expect(rooms.map((r) => pointInPolygon(x, y, roomRing(r)))).toEqual([room === 0, room === 1, room === 2]);
      }
    }
    expect(checked).toBe(36);
    expect(areas).toEqual(rooms.map((r) => r.floorAreaMm2));
    expect(areas.reduce((a, b) => a + b)).toBe(38634600);
    expect(reported).toBe(28961300);
    expect(reported + 6140 * 10).toBe(areas[2]);
  });

  it("keeps every hand vertex through D4, shuffled declaration order and independent reversals", () => {
    expect(MATRICES).toHaveLength(8);
    for (const [k, [a, b, c, d]] of MATRICES.entries()) {
      const transform = ({ x, y }: Point) => p(12000 + a * x + b * y, -8000 + c * x + d * y);
      function expected(ring: Point[]) {
        const vs = ring.map(transform);
        if (a * d - b * c < 0) vs.reverse();
        const first = vs.indexOf(vs.reduce((u, v) => (u.y < v.y || (u.y === v.y && u.x < v.x) ? u : v)));
        return [...vs.slice(first), ...vs.slice(0, first)];
      }
      for (const row of [
        { walls: survey, points: seeds, rings: [flur, bad, kitchen], net: [6992000, 2619900, 29022700] },
        { walls: flush, points: [seed], rings: [step], net: [3260 * 3180 + 2540 * 3300] },
        ...[300, 360, 660].map((y) => ({
          walls: [...flush, wall(3000, y, 3000, 4000)],
          points: [seed, p(5000, 1000)],
          rings: [rect(0, 360, 3000, 4000), rect(3000, 300, 6000, 4000)],
          // Same axes. Only a start exactly at the thick axis mitres
          // that end at x=3100. Otherwise its cap occupies another strip.
          net: [2800 * 3180, 2800 * 3300 - (y === 360 ? 0 : 260 * 120)],
        })),
      ]) {
        const walls = row.walls.map((_, i) => {
          const n = row.walls.length;
          const w = row.walls[((n === 6 ? 5 : 2) * i + k) % n]!;
          const points = w.points.map(transform);
          if ((i + k) % 3) points.reverse();
          return { ...w, points };
        });
        const result = compare(walls, row.points.map(transform));
        expect(result.faces).toBe(row.rings.length);
        expect(result.rooms.map(roomRing)).toEqual(row.rings.map(expected));
        expect(result.rooms.map((r) => r.floorAreaMm2)).toEqual(row.net);
      }
    }
  });

  it("rechecks each endpoint ordinate and thickness separately against the band union", () => {
    // Move each axis sideways as one, and the free stations independently.
    // An exterior corner still on the other finite run needs only one extension.
    let checked = 0;
    for (const [i, w] of survey.entries()) {
      const along = w.points[0]!.x === w.points[1]!.x ? "y" : "x";
      const across = along === "x" ? "y" : "x";
      for (const change of ["thickness", "axis", "start", "end"]) {
        const walls = structuredClone(survey);
        const changed = walls[i]!;
        if (change === "thickness") changed.thickness += 2;
        else if (change === "axis") {
          for (const q of changed.points) q[across] += 1;
        } else changed.points[change === "start" ? 0 : 1]![along] += 1;
        // The seven independently surveyed axes determine all vertices.
        // Moving a cap or changing a width leaves these rings alone.
        const top = walls[0]!.points[0]!.y;
        const right = walls[1]!.points[0]!.x;
        const bottom = walls[2]!.points[0]!.y;
        const left = walls[3]!.points[0]!.x;
        const hall = walls[4]!.points[0]!.y;
        const split = walls[5]!.points[0]!.x;
        const bath = walls[6]!.points[0]!.y;
        const expected = [
          rect(left, top, split, hall),
          rect(split, top, right, bath),
          [p(left, bottom), p(left, hall), p(split, hall), p(split, bath), p(right, bath), p(right, bottom)],
        ];
        const original = compare(walls, seeds);
        expect(original.faces).toBe(3);
        expect(original.rooms.map(roomRing).map(canonical)).toEqual(expected.map(canonical));
        const shuffled = walls.map((_, j) => {
          const w = walls[(j * 3 + checked) % walls.length]!;
          if ((j + checked) % 2) w.points.reverse();
          return w;
        });
        const { faces, rooms } = compare(shuffled, seeds);
        expect(faces).toBe(3);
        expect(rooms.map(roomRing).map(canonical)).toEqual(expected.map(canonical));
        checked++;
      }
    }
    expect(checked).toBe(28);
  });
});

describe("Which floor and which axes", () => {
  it("omits short bridges and a detached wall from the ring but deducts their solids just once", () => {
    const stub = wall(100, 1300, 140, 1300);
    const island = wall(2500, 1000, 2500, 2000);
    const walls = [...shell, stub, island];
    const { rooms } = compare([...walls, { ...island, points: [...island.points].reverse() }]);
    expect(roomRing(rooms[0]!)).toEqual(rect(0, 0, 6000, 4000));
    expect(rooms[0]!.floorAreaMm2).toBe(5800 * 3800 - 40 * 200 - 1000 * 200);
    expect(roomsFromWalls(walls, [p(2500, 1500)])).toMatchObject({ reason: "wall", wall: 5 });
  });

  it("reads supplied final ends without borrowing the supporting wall as a side", () => {
    const walls = [...shell, wall(0, 2000, 2000, 2000)];
    const local = compare(walls).rooms[0]!;
    const ends = wallEndFaces(walls, { below: [wall(2050, 1000, 2050, 3000)] });
    expect(ends?.[4]?.kept?.end).toBe(true);
    expect(roomsFromWalls(walls, [seed], [])).toEqual({ ok: false, reason: "ends-length", wall: 0 });
    const final = roomsFromWalls(walls, [seed], ends);
    expect(final).toMatchObject({ ok: true, rooms: [{ ...local, floorAreaMm2: local.floorAreaMm2 - 20000 }] });
    expect(accepted(walls).rooms).toEqual([local]);
  });

  it("keeps duplicated, split and overlapped runs, a redundant vertex and a closed polyline equivalent", () => {
    const parts = [wall(0, 0, 2900, 0), wall(6000, 0, 2900, 0)];
    const closed = { ...shell[0]!, points: [p(0, 0), p(2900, 0), ...rect(0, 0, 6000, 4000).slice(1)], closed: true };
    for (const walls of [
      [...parts, ...shell.slice(1)],
      [...parts, ...shell, wall(5500, 0, 500, 0)],
      [closed],
      [{ ...closed, points: [...closed.points, p(0, 0)] }],
      [{ ...closed, points: [p(0, 0), ...closed.points, p(0, 0), p(0, 0)] }],
      [{ ...closed, closed: false, points: [...closed.points, p(0, 0)].reverse() }],
      [...shell, wall(6000, 0, 0, 0)],
      [wall(0, 0, 2900, 0), wall(3100, 0, 6000, 0), ...shell.slice(1)],
      [wall(200, 0, 6000, 0), ...shell.slice(1)],
    ]) {
      const { rooms, faces } = compare(walls);
      expect(faces).toBe(1);
      expect(rooms[0]).toMatchObject({ at: p(0, 0), size: { w: 6000, h: 4000 }, floorAreaMm2: 22040000 });
      expect(rooms[0]!.poly).toBeUndefined();
    }
    expect(accepted([closed]).edges).toBe(15);
    const repeated = { ...shell[0]!, points: [p(0, 0), p(0, 0), p(6000, 0), p(6000, 0)] };
    expect(accepted([repeated, ...shell.slice(1)])).toEqual(accepted(shell));
    expect(roomsFromWalls([{ ...closed, points: [] }], [seed])).toEqual({ ok: false, reason: "degenerate", wall: 0 });
    const empty = { ...closed, points: [seed, seed, seed] };
    expect(roomsFromWalls([empty], [seed])).toEqual({ ok: false, reason: "degenerate", at: seed, wall: 0 });
    expect(accepted(shell.map((w) => ({ ...w, closed: true }))).edges).toBe(20);
  });

  it("stops at the first supported crossing, including at a finite endpoint", () => {
    const walls = [...shell, wall(3000, 0, 3000, 4000), wall(3200, 0, 3200, 4000), wall(0, 2000, 2800, 2000, 600)];
    // The cap reaches both vertical bands. Only x=3000 is first.
    const { rooms, faces } = compare(walls, [seed, p(500, 3000), p(5000, 3000)]);
    expect(faces).toBe(3);
    expect(rooms.map(roomRing)).toEqual([rect(0, 0, 3000, 2000), rect(0, 2000, 3000, 4000), rect(3200, 0, 6000, 4000)]);
    expect(accepted([wall(200, 0, 6000, 0), ...shell.slice(1)]).edges).toBe(21);
  });

  it("continues both ends to a crossing inside meeting collinear caps", () => {
    const walls = [...shell, wall(0, 2000, 2600, 2000), wall(2700, 2000, 6000, 2000), wall(2650, 0, 2650, 4000)];
    const result = compare(walls, [seed, p(1000, 3000), p(5000, 1000), p(5000, 3000)]);
    expect(result.faces).toBe(4);
    expect(roomRing(result.rooms[0]!)).toEqual(rect(0, 0, 2650, 2000));
  });

  it("opens real slits, refuses a snap fusion, point contact and a closed floor lacking a supported axis", () => {
    const split = (gap: number) => [wall(0, 0, 2900, 0), wall(3100 + gap, 0, 6000, 0), ...shell.slice(1)];
    for (const walls of [[], shell.slice(1), split(1), [wall(201, 0, 6000, 0), ...shell.slice(1)]]) {
      expect(roomsFromWalls(walls, [seed])).toEqual({ ok: false, reason: "outside", seed: 0, at: seed });
    }
    expect(roomsFromWalls(split(0.001), [seed])).toEqual({ ok: false, reason: "fusion", wall: 1, at: p(3000, -100) });
    for (const offset of [200, 150]) {
      const walls = [wall(offset, 0, 6000, 0), wall(0, offset, 0, 4000), shell[1]!, shell[2]!];
      expect(roomsFromWalls(walls, [seed])).toEqual({
        ok: false,
        reason: offset === 200 ? "pinch" : "missing-axis",
        seed: 0,
        wall: 0,
        at: offset === 200 ? p(100, 100) : p(150, 0),
      });
    }
    // A pinch inside a room whose outer axes would otherwise pass.
    const touching = [...shell, wall(2500, 1000, 2500, 2000), wall(2700, 2200, 3500, 2200)];
    expect(roomsFromWalls(touching, [seed])).toEqual({
      ok: false,
      reason: "pinch",
      wall: 4,
      seed: 0,
      at: p(2600, 2100),
    });
  });

  it("refuses competing thickness changes and opposite material sides", () => {
    const conflict = [...flush, wall(3000, 240, 3500, 240, 480)];
    for (const walls of [conflict, [...conflict].reverse()]) {
      expect(roomsFromWalls(walls, [seed])).toEqual({
        ok: false,
        reason: "ambiguous-link",
        wall: walls.indexOf(flush[0]!),
        seed: 0,
        at: p(3000, 360),
      });
      const separate = [...walls, ...box(8000, 0, 10000, 2000)];
      expect(accepted(separate, [p(9000, 1000)]).rooms[0]!.floorAreaMm2).toBe(1800 * 1800);
    }
    for (const walls of [
      [flush[0]!, wall(3000, -300, 6000, -300, 600), wall(6000, -300, 6000, 4000), ...flush.slice(3)],
      [flush[0]!, wall(3000, 301, 6000, 301, 600), ...flush.slice(2)],
    ])
      expect(roomsFromWalls(walls, [seed])).toMatchObject({ ok: false, reason: "missing-axis", seed: 0 });
  });

  it("refuses either of two equal floor pockets sharing one axis face, and accepts the open partition", () => {
    const walls = [...shell, wall(0, 1950, 3000, 1950), wall(3000, 2050, 6000, 2050)];
    expect(reference(walls).faces.map((f) => f.area)).toEqual([10430000, 10430000]);
    for (const q of [seed, p(1000, 3000)])
      expect(roomsFromWalls(walls, [q])).toMatchObject({ reason: "face-mismatch", seed: 0, at: q });
    const open = [...shell, wall(0, 2000, 2899, 2000), wall(3100, 2000, 6000, 2000)];
    expect(compare(open).faces).toBe(1);
    expect(roomsFromWalls(open, [seed, p(1000, 3000)])).toEqual({
      ok: false,
      reason: "duplicate",
      first: 0,
      seed: 1,
      at: p(1000, 3000),
    });
  });

  it("rejects an annulus while letting its inner room stand alone", () => {
    const nested = [...shell, ...box(2000, 1000, 4000, 3000)];
    const { rooms, faces } = compare(nested, [p(3000, 2000)]);
    expect(faces).toBe(2);
    expect(roomRing(rooms[0]!)).toEqual(rect(2000, 1000, 4000, 3000));
    expect(rooms[0]!.floorAreaMm2).toBe(1800 * 1800);
    expect(roomsFromWalls(nested, [seed])).toEqual({ ok: false, reason: "hole", seed: 0, wall: 7, at: p(2000, 1000) });
  });

  it("rejects the axis hole even when the inner wall ring is a solid column", () => {
    const column = { ...shell[0]!, closed: true, points: rect(2500, 1500, 2700, 1700) };
    const walls = [...shell, column];
    expect(reference(walls).faces.map((f) => f.area)).toEqual([5800 * 3800 - 400 * 400]);
    expect(roomsFromWalls(walls, [seed])).toEqual({ ok: false, reason: "hole", seed: 0, wall: 4, at: p(2500, 1500) });
    expect(roomsFromWalls(walls, [p(2600, 1600)])).toMatchObject({ reason: "wall", wall: 4 });
  });

  it("ignores cuts and demolished walls, including a demolished arc far away", () => {
    const divider = wall(3000, 0, 3000, 4000);
    divider.status = "new";
    divider.openings = [
      { kind: "opening", at: p(3000, 2000), width: 4000 },
      { kind: "window", at: p(3000, 3000), width: 800 },
    ];
    const walls = [...shell, divider];
    const points = [seed, p(5000, 1000)];
    expect(compare(walls, points).faces).toBe(2);
    expect(roomsFromWalls(walls, [p(3000, 2000)])).toMatchObject({ reason: "wall", wall: 4 });
    expect(roomsFromWalls([...shell, { ...divider, status: "demolish" }], points)).toMatchObject({
      reason: "duplicate",
      first: 0,
      seed: 1,
    });
    expect(roomsFromWalls([{ ...shell[0]!, status: "demolish" }, ...shell.slice(1)], [seed])).toMatchObject({
      reason: "outside",
    });
    const far = wall(9000, 9000, 10000, 9000);
    far.arcs = [arcFromChord(far.points[0]!, far.points[1]!, 1000, "cw", false)!];
    expect(roomsFromWalls([...shell, far], [seed])).toEqual({ ok: false, reason: "arc", wall: 4, at: p(9000, 9000) });
    const slant = wall(7000, 0, 8000, 1);
    const off = wall(8000, 0.0003, 9000, 0.0003);
    for (const extra of [
      [far, slant, off],
      [off, slant, far],
      [slant, off, far],
    ]) {
      expect(roomsFromWalls([...extra, ...shell], [seed])).toEqual({
        ok: false,
        reason: "arc",
        wall: extra.indexOf(far),
        at: p(9000, 9000),
      });
      expect(
        roomsFromWalls(
          extra.filter((w) => w !== far),
          [seed],
        ),
      ).toMatchObject({ reason: "off-lattice", at: p(8000, 0.0003) });
    }
    expect(compare([{ ...far, status: "demolish" }, ...shell]).rooms[0]!.walls).toEqual([1, 2, 3, 4]);
  });

  it("requires strict floor points, even on a face, cap, corner or an axis extension", () => {
    for (const q of [p(719, 3000), p(720, 3000), p(720, 720), p(4625, 2900), p(7100, 2050), p(360, 360)])
      expect(roomsFromWalls(survey, [q])).toMatchObject({ reason: "wall", seed: 0 });
    expect(accepted(survey, [p(721, 3000)]).rooms[0]!.poly).toEqual(kitchen);
    expect(accepted(survey, [p(720.0005, 3000)]).rooms[0]!.poly).toEqual(kitchen);
    expect(roomsFromWalls(survey.slice(0, 3).concat(survey.slice(4)), [p(1000, 3000)])).toMatchObject({
      reason: "outside",
    });
    const merged = survey.filter((_, i) => i !== 4);
    expect(roomsFromWalls(merged, [seed, p(1000, 3000)])).toMatchObject({ reason: "duplicate", first: 0, seed: 1 });
  });
});

// Independent unit-cell oracle for straight integer rectangles. Each
// connected end has a square cap, including any part of a thick T that
// projects through a thin host. Only the stub's right end is free.
// Count the four-connected cells reachable from a strict interior seed.
function flooded(walls: RWall[], width: number, height: number, stubY: number, q: Point): number {
  const blocked = new Uint8Array(width * height);
  for (const w of walls) {
    const a = w.points[0]!;
    const b = w.points[1]!;
    const half = w.thickness / 2;
    const free = a.y === stubY && b.y === stubY;
    const left = Math.max(0, Math.min(a.x, b.x) - half);
    const right = Math.min(width, Math.max(a.x, b.x) + (free ? 0 : half));
    const top = Math.max(0, Math.min(a.y, b.y) - half);
    const bottom = Math.min(height, Math.max(a.y, b.y) + half);
    for (let y = top; y < bottom; y++) blocked.fill(1, y * width + left, y * width + right);
  }
  const queue = [q.y * width + q.x];
  expect(blocked[queue[0]!]).toBe(0);
  blocked[queue[0]!] = 1;
  for (const cell of queue) {
    if (cell < width || cell >= width * (height - 1) || !(cell % width) || cell % width === width - 1)
      throw new Error("Unenclosed cell");
    for (const adjacent of [cell - width, cell + 1, cell + width, cell - 1]) {
      if (blocked[adjacent]) continue;
      blocked[adjacent] = 1;
      queue.push(adjacent);
    }
  }
  return queue.length;
}

describe("Independent floor areas", () => {
  it("matches a unit-cell flood on 48 seeded orthogonal layouts without skipping refusals", () => {
    let state = 2613;
    const pick = (n: number) => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return Math.floor(n * (state / 2 ** 32));
    };
    let checked = 0;
    for (let i = 0; i < 48; i++) {
      const width = 52 + pick(29);
      const height = 42 + pick(20);
      const x = 22 + pick(width - 41);
      const y = 19 + pick(height - 34);
      const divided = i % 2 === 0;
      const stubY = 9 + pick(3);
      const walls = [
        ...box(0, 0, width, height, 2 + 2 * pick(3)),
        wall(x, 0, x, height, 2 + 2 * pick(2)),
        wall(0, y, divided ? width : x, y, 2 + 2 * pick(2)),
        wall(0, stubY, 8 + pick(5), stubY, 2 + 2 * pick(2)),
      ];
      if (i % 3 === 0) walls.push(structuredClone(walls[6]!));
      for (const w of walls) if (pick(2)) w.points.reverse();
      const qs = [p(6, 5), p(width - 6, 5), p(6, height - 6)];
      if (divided) qs.push(p(width - 6, height - 6));
      const result = accepted(walls, qs);
      expect(result.faces).toBe(qs.length);
      expect(result.rooms.map((r) => r.floorAreaMm2)).toEqual(qs.map((q) => flooded(walls, width, height, stubY, q)));
      checked += qs.length;
    }
    expect(checked).toBe(168);
  });
});

describe("Exact coordinates and work admission", () => {
  it("keeps a half-micrometre offset and refuses off-lattice inputs, slants and collapsed runs", () => {
    const { rooms } = compare([...shell, wall(100, 1000.001, 3500, 1000.001, 200.001)], [p(1000, 1500)]);
    expect(rooms[0]!.floorAreaMm2).toBe(21359996.6);
    for (const [w, reason] of [
      [wall(7000, 0, 8000, 0.0005), "slanted"],
      [wall(7000, 0, 7000, 0), "degenerate"],
      [wall(7000, 0, 8000, 0, 0), "degenerate"],
      [wall(7000.0001, 0, 8000, 0), "off-lattice"],
      [wall(7000, 0, 8000, 0, 200.0005), "off-lattice"],
      [wall(7000, 0, 8000, 0, 200.0003), "off-lattice"],
      [wall(7000, 0.0003, 8000, 0.0003), "off-lattice"],
    ] as const) {
      expect(roomsFromWalls([...shell, w], [seed])).toEqual({ ok: false, reason, wall: 4, at: w.points[0] });
    }
    for (const q of [p(1000.0001, 1000), p(0.0003, 1000)]) {
      expect(roomsFromWalls(shell, [q])).toEqual({ ok: false, reason: "off-lattice", seed: 0, at: q });
    }
  });

  it("normalises decimal sums for coordinates, widths, supplied faces and seeds before comparisons", () => {
    const x = 1000.4 + 2100.8;
    const h = 0.1 + 0.2;
    const thin = [wall(x, 0, 3101.2, 4000, h), ...shell];
    const exact = [wall(3101.2, 0, 3101.2, 4000, 0.3), ...shell];
    const expected = compare(exact, [p(0.3 + 100, 1000), p(5000, 1000)]);
    expect(expected.rooms.map(roomRing)).toEqual([rect(0, 0, 3101.2, 4000), rect(3101.2, 0, 6000, 4000)]);
    expect(accepted(thin, [p(100 + h, 1000), p(5000, 1000)])).toEqual(expected);
    expect(roomsFromWalls(shell, [p(x, h)])).toMatchObject({ reason: "wall", at: p(3101.2, 0.3) });
    expect(accepted(shell, [p(x, 1000)])).toEqual(accepted(shell, [p(3101.2, 1000)]));
    expect(roomsFromWalls(shell, [p(1000 + 2 ** -26, 1000)])).toMatchObject({ reason: "off-lattice", seed: 0 });
    const point = p(3101.05, -0.15);
    const ends = [{ start: { plus: point, minus: p(3101.35, -0.15) } }, null, null, null, null];
    const before = roomsFromWalls(exact, [seed], ends);
    expect(before.ok).toBe(true);
    point.x += Number.EPSILON * point.x;
    expect(roomsFromWalls(thin, [seed], ends)).toEqual(before);
    point.x += 0.0003;
    expect(roomsFromWalls(thin, [seed], ends)).toMatchObject({ reason: "off-lattice", at: point, wall: 0 });
  });

  it("translates the whole survey by a fractional distance without changing areas or axes", () => {
    const translate = ({ x, y }: Point) => p(x + 1000.4 + 2100.8, y - 0.1 - 0.2);
    const walls = survey.map((w) => ({ ...w, points: w.points.map(translate) }));
    const result = accepted(walls, seeds.map(translate));
    const moved = ({ x, y }: Point) => p((10 * x + 31012) / 10, (10 * y - 3) / 10);
    expect(result.faces).toBe(3);
    expect(result.rooms.map(roomRing)).toEqual([flur, bad, kitchen].map((r) => r.map(moved)));
    expect(result.rooms.map((r) => r.floorAreaMm2)).toEqual([6992000, 2619900, 29022700]);
  });

  it("checks the model boundary on inputs, derived corners, lengths and the entire room", () => {
    const m = MODEL_RANGE_MM;
    const near = box(m - 6100, -m + 100, m - 100, -m + 4100);
    expect(accepted(near, [p(m - 5000, -m + 1000)]).rooms[0]!.floorAreaMm2).toBe(22040000);
    for (const walls of [
      box(m - 6100, -m + 100, m - 99, -m + 4100),
      [wall(-1, 0, m, 0)],
      [wall(0, -m - 1, 100, -m - 1)],
      [wall(0, 0, 100, 0, m + 1)],
      [
        wall(-m + 300, 0, 0, 0),
        wall(0, 0, m - 300, 0),
        wall(m - 300, 0, m - 300, 4000),
        wall(m - 300, 4000, 0, 4000),
        wall(0, 4000, -m + 300, 4000),
        wall(-m + 300, 0, -m + 300, 4000),
      ],
    ])
      expect(roomsFromWalls(walls, [seed])).toMatchObject({ reason: "range" });
    expect(roomsFromWalls(near, [p(m + 1, 0)])).toMatchObject({ reason: "range", seed: 0 });
  });

  it("admits exactly 400 separate runs and counts a 401st, coincident walls and links before splitting", () => {
    const rows = Array.from({ length: 400 }, (_, i) => wall(0, 6000 + 500 * i, 1000, 6000 + 500 * i));
    const budget = withStepMeter(0, () => roomsFromWalls(rows, []));
    expect(budget).toMatchObject({ value: { ok: true, edges: 2000, faces: 0, rooms: [] } });
    expect(budget.used).toBeGreaterThanOrEqual(1999000 + 79800);
    expect(budget.used).toBeLessThan(MAX_EVAL_STEPS);
    expect(roomsFromWalls([...rows, rows[0]!], [])).toMatchObject({ reason: "limit", edges: 2005, wall: 400 });
    expect(roomsFromWalls([...flush, ...rows.slice(5)], [seed])).toMatchObject({ reason: "limit", edges: 2001 });
    const chain = { ...shell[0]!, points: Array.from({ length: 2001 }, (_, i) => p(i * 500, 0)), closed: true };
    expect(roomsFromWalls([chain], [])).toMatchObject({ reason: "limit", edges: 2001 });
  });

  it("charges both placement passes, including indexed containment and boundary reads", () => {
    const walls = Array.from({ length: 100 }, (_, i) => box(i * 5000, 0, i * 5000 + 4000, 4000)).flat();
    const points = Array.from({ length: 100 }, (_, i) => p(i * 5000 + 1000, 1000));
    const ends = wallEndFaces(walls);
    const first = withStepMeter(0, () => roomsFromWalls(walls, points));
    expect(first).toMatchObject({ value: { ok: true, faces: 100, edges: 2000 } });
    expect(first.used).toBeGreaterThanOrEqual(1999000 + 79800);
    expect(first.used).toBeLessThan(2600000);
    const second = withStepMeter(first.used, () => roomsFromWalls(walls, points, ends));
    expect(second).toHaveProperty("signal");

    const smaller = walls.slice(0, 392);
    const qs = points.slice(0, 98);
    const both = withStepMeter(0, () => [
      roomsFromWalls(smaller, qs),
      roomsFromWalls(smaller, qs, ends?.slice(0, 392) ?? null),
    ]);
    if (!("value" in both)) throw new Error("Two reads exhausted the shared budget");
    for (const read of both.value) {
      if (!read.ok) throw new Error(JSON.stringify(read));
      expect(read.faces).toBe(98);
      expect(read.rooms.map((r) => r.floorAreaMm2)).toEqual(qs.map(() => 3800 * 3800));
    }
    expect(both.used).toBeLessThan(MAX_EVAL_STEPS);
    const onEdge = p(100, 1000);
    expect(roomsFromWalls(walls.slice(0, 20), [...points.slice(1, 5), onEdge])).toEqual({
      ok: false,
      reason: "wall",
      wall: 3,
      seed: 4,
      at: onEdge,
    });
  });

  it("charges dense cuts and face selection to the caller's remaining steps", () => {
    const dense = Array.from({ length: 80 }, (_, i) =>
      i % 2 ? wall(i * 300, 0, i * 300, 30000) : wall(0, i * 300, 30000, i * 300),
    );
    const run = withStepMeter(MAX_EVAL_STEPS - 150000, () => roomsFromWalls(dense, []));
    expect(run).toHaveProperty("signal");
    const empty = withStepMeter(0, () => roomsFromWalls(survey, []));
    const claimed = withStepMeter(MAX_EVAL_STEPS - empty.used - 10, () => roomsFromWalls(survey, seeds));
    expect(claimed).toHaveProperty("signal");
  });

  it("bounds the first refusal independently of names and seed count", () => {
    const walls = shell.map((w) => ({ ...w, id: "房".repeat(60000), status: "existing" as const }));
    const result = roomsFromWalls(
      walls,
      Array.from({ length: 3000 }, () => seed),
    );
    expect(result).toEqual({ ok: false, reason: "duplicate", first: 0, seed: 1, at: seed });
    expect(JSON.stringify(result).length).toBeLessThan(80);
  });
});

describe("Enclosure evidence across resolution passes", () => {
  it("picks the same first boundary on the scan and index paths", () => {
    const walls = [shell[3]!, ...shell.slice(0, 3)];
    for (const n of [1, 4, 5, 3000]) {
      expect(roomsFromWalls(walls, Array<Point>(n).fill(p(0, 0)))).toMatchObject({ reason: "wall", wall: 0 });
    }
  });

  it("points to the missed corner, never the free end of the spur", () => {
    const walls = [shell[0]!, shell[1]!, wall(0, 0, 0, 3850), wall(150, 4000, 6000, 4000), wall(3000, 0, 3000, 1000)];
    expect(roomsFromWalls(walls, [seed])).toEqual({
      ok: false,
      reason: "missing-axis",
      wall: 2,
      seed: 0,
      at: p(0, 3850),
    });
  });

  it("stops forward proposals at a zero-distance crossing while retaining the thickness step", () => {
    const walls = [...flush, wall(3000, 360, 3000, 4000), wall(3150, 300, 3150, 500)];
    for (const order of [walls, walls.slice().reverse()]) {
      expect(compare(order, [p(5000, 1000)]).rooms.map(roomRing)).toEqual([rect(3000, 300, 6000, 4000)]);
    }
  });

  it("certifies unchanged final inputs without a second subdivision at the edge limit", () => {
    for (const n of [98, 99, 100]) {
      const walls = Array.from({ length: n }, (_, i) => box(i * 5000, 0, i * 5000 + 4000, 4000)).flat();
      const points = Array.from({ length: n }, (_, i) => p(i * 5000 + 1000, 1000));
      const both = withStepMeter(0, () => {
        const local = localWallRooms(walls, points);
        const ends = wallEndFaces(walls);
        return local.unchanged(walls, ends) ? local.result : roomsFromWalls(walls, points, ends);
      });
      expect(both).toMatchObject({ value: { ok: true, faces: n, edges: 20 * n } });
      expect(both.used).toBeLessThan(3000000);
    }
    const walls = [...shell, wall(0, 2000, 2000, 2000)];
    const local = localWallRooms(walls, [seed]);
    expect(local.unchanged(walls, wallEndFaces(walls, { below: [wall(2050, 1000, 2050, 3000)] }))).toBe(false);
    expect(local.unchanged(shell, wallEndFaces(shell))).toBe(false);
  });
});
