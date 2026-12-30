/** Straight-run jamb measurements against hand-calculated endpoints on resolved walls (RM9.797). */
import { describe, expect, it } from "vitest";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { segmentsOfWall, type WallSegment } from "../src/geometry.js";
import { type JambInput, type JambResult, measureJambs } from "../src/geometry/opening-jambs.js";
import { JUNCTION_EPS, openBoundaryIds, standingJunctionSpans } from "../src/opening-junctions.js";
import { resolvePlan } from "../src/resolve-full.js";
import type { RunLine } from "../src/room-tiling.js";

const top = { vertical: false, c: 0, r0: 0, r1: 4000 };
const start = { mark: 0, direction: 1, from: "face", gap: 600, width: 1200 } as const;
const end = { ...start, mark: 4000, direction: -1 } as const;
const wall = "wall id=f exterior thickness 200 { (0,0) (4000,0) }";

function reading(
  hook: number,
  near: number,
  far: number,
  centre: number,
  wallId: string,
  ...ids: string[]
): JambResult {
  return { ok: true, hook, near, far, centre, host: expect.objectContaining({ wallId }), faceWallIds: new Set(ids) };
}

// Only existing language forms. Keep the real segment identities, winding, junction
// footprints and free-end flags. The expected stations below never read those intervals.
function geometry(source: string, run: RunLine = top) {
  const { ir, diagnostics } = resolvePlan(`plan "Tape" { units mm grid 0\n${source}\n}`);
  if (!ir) throw new Error(JSON.stringify(diagnostics));
  const segments = ir.walls.flatMap(segmentsOfWall);
  const open = openBoundaryIds(ir.walls);
  const standing = segments.filter((s) => !open.has(s.wallId));
  return {
    run,
    standing,
    bodies: standing,
    meetings: (support: WallSegment) => standingJunctionSpans(support, segments, open),
  };
}

const shell = `
  wall id=west exterior thickness 720 { (360,360) (360,7640) }
  wall id=east exterior thickness 660 { (7190,360) (7190,7640) }`;
const north = { vertical: false, c: 360, r0: 360, r1: 7190 };
const kitchen = (x: number) =>
  geometry(
    `
  wall id=west exterior thickness 720 { (360,360) (360,7640) }
  wall id=k partition thickness 200 { (${x},2660) (4520,2660) }
  wall id=east partition thickness 210 { (4625,720) (4625,2900) }`,
    { vertical: false, c: 2660, r0: x, r1: 4520 },
  );
const door = { ...start, gap: 2440, width: 840 };

describe("the two ends of the tape", () => {
  it("measures from either end of a free wall without a face", () => {
    const line = geometry(wall);
    // 0 + 600 = 600 to 1800, midpoint 1200. 4000 - 600 = 3400 back to 2200, midpoint 2800.
    expect(measureJambs({ ...line, ...start, from: "mark" })).toEqual(reading(0, 600, 1800, 1200, "f"));
    expect(measureJambs({ ...line, ...end, from: "mark" })).toEqual(reading(4000, 3400, 2200, 2800, "f"));
  });

  it("uses the unequal corner walls at the two ends", () => {
    const line = geometry(
      `${shell}
      wall id=n exterior thickness 720 { (360,360) (7190,360) }`,
      north,
    );
    // West face 360 + 360 = 720. 720 + 600 = 1320 through 2520, midpoint 1920.
    expect(measureJambs({ ...line, ...start, mark: 360 })).toEqual(reading(720, 1320, 2520, 1920, "n", "west"));
    // East face 7190 - 330 = 6860. 6860 - 600 = 6260 back to 5060, midpoint 5660.
    expect(measureJambs({ ...line, ...end, mark: 7190 })).toEqual(reading(6860, 6260, 5060, 5660, "n", "east"));
  });

  it("projects both ends of a backwards wall into increasing x", () => {
    const line = geometry(
      `${shell}
      wall id=n exterior thickness 720 { (7190,360) (360,360) }`,
      north,
    );
    // Written start: 7190 - 330 - 600 = 6260, then -1200. Written end: 360 + 360 + 600 = 1320, then +1200.
    expect(measureJambs({ ...line, ...end, mark: 7190 })).toEqual(reading(6860, 6260, 5060, 5660, "n", "east"));
    expect(measureJambs({ ...line, ...start, mark: 360 })).toEqual(reading(720, 1320, 2520, 1920, "n", "west"));
  });

  it("moves the kitchen T from the axis to the west face exactly once", () => {
    const line = kitchen(360);
    // Axis 360 + half of the meeting wall (720/2) + 2440 = 3160. The 840 cut ends at 4000.
    expect(measureJambs({ ...line, ...door, mark: 360 })).toEqual(reading(720, 3160, 4000, 3580, "k", "west"));
    // A bare axis instead: 360 + 2440 = 2800, then +840 = 3640, midpoint 3220.
    expect(measureJambs({ ...line, ...door, mark: 360, from: "mark" })).toEqual(reading(360, 2800, 3640, 3220, "k"));
  });

  it("adds nothing at a T already on the face, even after widening the cut", () => {
    const line = kitchen(720);
    // 720 + 2440 = 3160. Width 840 gives 4000, width 940 gives 4100. Only the far jamb moves.
    expect(measureJambs({ ...line, ...door, mark: 720 })).toEqual(reading(720, 3160, 4000, 3580, "k", "west"));
    expect(measureJambs({ ...line, ...door, mark: 720, width: 940 })).toEqual(
      reading(720, 3160, 4100, 3630, "k", "west"),
    );
    // Opposite T: 4625 - 105 = 4520. Subtract 520 and then 840 to reach 4000 and 3160.
    expect(measureJambs({ ...line, ...door, mark: 4520, direction: -1, gap: 520 })).toEqual(
      reading(4520, 4000, 3160, 3580, "k", "east"),
    );
  });

  it("does not bridge a gap with a drawn cap", () => {
    // The west wall ends at x = 720. Starting at 725 leaves 5 mm of air.
    expect(measureJambs({ ...kitchen(725), ...door, mark: 725 })).toEqual({ ok: false, reason: "missing-face" });
  });

  it("needs no closed room and invents no face at an unclosed end", () => {
    const line = geometry(`${wall}
      wall id=west exterior thickness 200 { (0,0) (0,3000) }`);
    // The L gives 0 + 100 + 600 = 700 through 1900. There is no return at 4000.
    expect(measureJambs({ ...line, ...start })).toEqual(reading(100, 700, 1900, 1300, "f", "west"));
    expect(measureJambs({ ...line, ...end })).toEqual({ ok: false, reason: "missing-face" });
  });
});

const mixed = (thickness: number) =>
  geometry(
    `
  room id=living at (0,0) size 4000x3000
  room id=bed at (4000,0) size 3000x3000
  room id=hall at (0,3000) size 7000x1500
  wall id=shell exterior thickness 200 around [living bed hall]
  wall id=p partition thickness 100 between living and bed
  wall id=q partition thickness 100 between hall and living
  wall id=r partition thickness ${thickness} between bed and hall`,
    { vertical: true, c: 4000, r0: 0, r1: 3000 },
  );
const hall = { ...end, mark: 3000, gap: 350, width: 800 };

const stem = (extra: string) =>
  geometry(
    `
  room id=a at (0,0) size 3000x6000
  room id=b at (3000,0) size 3000x3000
  room id=c at (3000,3000) size 3000x3000
  walls from rooms exterior 300 partition 120 {
    open between a and b ${extra}
    open between a and c
  }`,
    { vertical: false, c: 3000, r0: 3000, r1: 6000 },
  );

describe("standing faces on a room run", () => {
  it("accepts the two hall walls of Mixed when their faces coincide", () => {
    // Both 3000 - 50 = 2950. Back 350 gives 2600, then 800 gives 1800, midpoint 2200.
    expect(measureJambs({ ...mixed(100), ...hall })).toEqual(reading(2950, 2600, 1800, 2200, "p", "q", "r"));
  });

  it("refuses the two hall walls of Mixed when their faces disagree", () => {
    // q gives 3000 - 50 = 2950, r gives 3000 - 100 = 2900.
    const line = mixed(200);
    const min = { at: 2900, wall: line.standing.find((s) => s.wallId === "r") };
    const max = { at: 2950, wall: line.standing.find((s) => s.wallId === "q") };
    expect(measureJambs({ ...line, ...hall })).toEqual({ ok: false, reason: "ambiguous-face", min, max });
  });

  it("counts the return of the same ring", () => {
    const ring = geometry("wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }");
    // The closing segment returns to 0. Its right face is 100, so 700 to 1900, midpoint 1300.
    const result = measureJambs({ ...ring, ...start });
    expect(result).toEqual(reading(100, 700, 1900, 1300, "s", "s"));
    expect(result.ok && result.host).toBe(ring.bodies[0]); // The top segment, not the return of the same wall.
  });

  it("ignores a redundant vertex on a polygon under a longer exterior", () => {
    const line = geometry(`
      room id=a polygon (0,0) (2000,0) (4000,0) (4000,3600) (0,3600)
      room id=b at (4000,0) size 4000x3600
      walls from rooms exterior 200 partition 100`);
    // The T at the room end gives 4000 - 50 = 3950. Back 600 to 3350, then 1200 to 2150.
    expect(measureJambs({ ...line, ...end })).toEqual(reading(3950, 3350, 2150, 2750, "exterior", "a|b"));
  });

  it("measures on the inner ring of a courtyard enclosed on all four sides", () => {
    const court = geometry(
      `
      room id=n at (0,0) size 9000x3000
      room id=s at (0,6000) size 9000x3000
      room id=w at (0,3000) size 3000x3000
      room id=e at (6000,3000) size 3000x3000
      outdoor patio at (3000,3000) size 3000x3000
      walls from rooms exterior 200 partition 100`,
      { vertical: false, c: 3000, r0: 3000, r1: 6000 },
    );
    // Inside the court: x = 3000 + 100. Gap 600 gives 3700 through 4900, midpoint 4300.
    expect(measureJambs({ ...court, ...start, mark: 3000 })).toEqual(
      reading(3100, 3700, 4900, 4300, "exterior#2", "exterior#2"),
    );
  });

  it("rejects fully open boundaries retained at a free end for the nib check", () => {
    const line = stem("");
    // Both vertical runs at x = 3000 are void. The stem stops there, with no face at 3060.
    const host = line.bodies.find((s) => s.a.y === 3000 && s.b.y === 3000)!;
    expect(line.meetings(host).filter((j) => j.boundary?.freeEnd)).toHaveLength(2);
    expect(measureJambs({ ...line, ...start, mark: 3000 })).toEqual({ ok: false, reason: "missing-face" });
  });

  it("retains the end of a partly open boundary", () => {
    // Width 1000 still leaves wall at the end. 3000 + 60 + 600 = 3660, plus 1200 = 4860.
    expect(measureJambs({ ...stem("width 1000"), ...start, mark: 3000 })).toEqual(
      reading(3060, 3660, 4860, 4260, "b|c", "a|b"),
    );
  });
});

describe("support at the mark and the whole cut", () => {
  const split = `
    wall id=west exterior thickness 200 { (0,0) (0,3000) }
    wall id=a exterior thickness 200 { (0,0) (500,0) }
    wall id=b exterior thickness 200 { (4000,0) (500,0) }`;

  it("can land on the second body of a split exterior without changing the origin", () => {
    // The hook is on a at 100. The opening from 100 + 600 to 1900 is wholly on b.
    expect(measureJambs({ ...geometry(split), ...start })).toEqual({
      ...reading(100, 700, 1900, 1300, "b", "west"),
      supportWallId: "a",
    });
  });

  it("retains the support ID across two segments of one wall", () => {
    // Segment 0 supports the hook at 100. Segment 1 contains the full cut at 700 to 1900.
    const line = geometry(`
      wall id=west exterior thickness 200 { (0,0) (0,3000) }
      wall id=f exterior thickness 200 { (0,0) (500,0) (4000,0) }`);
    expect(measureJambs({ ...line, ...start })).toEqual({
      ...reading(100, 700, 1900, 1300, "f", "west"),
      host: expect.objectContaining({ wallId: "f", index: 1 }),
      supportWallId: "f",
    });
  });

  it("rejects a cut across a split but accepts a jamb exactly on it", () => {
    const line = geometry(split);
    // 100 + 399 = 499 crosses the split at 500 by 1 mm. 500 to 1700 touches just b.
    expect(measureJambs({ ...line, ...start, gap: 399 })).toEqual({ ok: false, reason: "multiple-bodies", hook: 100 });
    expect(measureJambs({ ...line, ...start, gap: 400 })).toEqual({
      ...reading(100, 500, 1700, 1100, "b", "west"),
      supportWallId: "a",
    });
  });

  it("looks into the requested side of a split at an interior mark", () => {
    const line = geometry(`${split}
      wall id=t partition thickness 100 { (500,0) (500,3000) }`);
    // The T spans 450 to 550. Back 100 gives 350 to 150. Forward 100 gives 650 to 850.
    const atT = { ...line, ...start, mark: 500, gap: 100, width: 200 };
    expect(measureJambs({ ...atT, direction: -1 })).toEqual(reading(450, 350, 150, 250, "a", "t"));
    expect(measureJambs(atT)).toEqual(reading(550, 650, 850, 750, "b", "t"));
  });

  it("takes the meeting intervals of the support ahead, even when the cut lands elsewhere", () => {
    const line = geometry(`
      wall id=a exterior thickness 200 { (0,0) (500,0) }
      wall id=b exterior thickness 400 { (500,0) (501,0) }
      wall id=c exterior thickness 200 { (501,0) (4000,0) }
      wall id=t partition thickness 100 { (500,150) (500,3000) }`);
    // The stem reaches only b's face at y = 200, not y = 100. 500 + 50 + 100 = 650 to 850 on c.
    const atT = { ...line, ...start, mark: 500, gap: 100, width: 200 };
    expect(measureJambs(atT)).toEqual({
      ...reading(550, 650, 850, 750, "c", "t"),
      supportWallId: "b",
    });
    expect(measureJambs({ ...atT, direction: -1 })).toEqual({ ok: false, reason: "missing-face" });
  });

  it("refuses absent or competing support even when the landing is clear", () => {
    // Without a there is air at 0. With a second segment from 0 to 200, two run forward there.
    const line = geometry(split);
    expect(measureJambs({ ...line, ...start, bodies: line.bodies.filter((s) => s.wallId !== "a") })).toEqual({
      ok: false,
      reason: "missing-support",
    });
    expect(
      measureJambs({
        ...geometry(`${split}
      wall id=c exterior thickness 200 { (0,0) (200,0) }`),
        ...start,
      }),
    ).toEqual({ ok: false, reason: "ambiguous-support" });
  });

  it("requires wall under both jambs, even with a supported centre", () => {
    // 700 to 1900 has centre 1300. Stopping at 1800 leaves 100 unsupported.
    const line = geometry(`${split}
      wall id=c exterior thickness 200 { (500,0) (1800,0) }`);
    expect(measureJambs({ ...line, ...start, bodies: line.bodies.filter((s) => s.wallId !== "b") })).toEqual({
      ok: false,
      reason: "missing-body",
      hook: 100,
    });
  });

  it("checks the far jamb against the run, including its exact limit", () => {
    const line = { ...geometry(wall), ...start, from: "mark" } as const;
    // 2800 + 1200 = 4000 fits exactly. Another millimetre still puts the centre inside.
    expect(measureJambs({ ...line, gap: 2800 })).toEqual(reading(0, 2800, 4000, 3400, "f"));
    expect(measureJambs({ ...line, gap: 2801 })).toEqual({ ok: false, reason: "span-outside-run", hook: 0 });
    // The reverse hint can recover the largest gap: 4000 - 0 - 1200 = 2800.
    expect(measureJambs({ ...line, ...end, from: "mark", gap: 2801 })).toEqual({
      ok: false,
      reason: "span-outside-run",
      hook: 4000,
    });
  });

  it("distinguishes a missed datum from an overrun after shifting to the face", () => {
    const line = geometry(`${wall}
      wall id=west exterior thickness 200 { (0,0) (0,3000) }`);
    // -1 misses the run. From 0 the hook moves to 100, so 100 + 2701 + 1200 = 4001.
    expect(measureJambs({ ...line, ...start, mark: -1 })).toEqual({ ok: false, reason: "mark-outside-run" });
    expect(measureJambs({ ...line, ...end, mark: 4001 })).toEqual({ ok: false, reason: "mark-outside-run" });
    expect(measureJambs({ ...line, ...start, gap: 2701 })).toEqual({
      ok: false,
      reason: "span-outside-run",
      hook: 100,
    });
  });

  it("ignores demolition and distant oblique meetings", () => {
    const line = geometry(`${wall}
      wall id=gone exterior thickness 300 status demolish { (0,0) (0,3000) }
      wall id=side exterior thickness 200 { (0,0) (0,3000) }
      wall id=far partition thickness 100 { (3000,0) (3500,2000) }`);
    // Only the 200 wall stands at 0. 100 + 600 = 700 to 1900.
    expect(measureJambs({ ...line, ...start })).toEqual(reading(100, 700, 1900, 1300, "f", "side"));
  });

  it.each(["(500,2000)", "arc (1000,1000) radius 1000 ccw"])(
    "refuses a non-square meeting beside a square one: %s",
    (point) => {
      // The other wall also meets at 0, so the square wall's 100 cannot be used alone.
      const line = geometry(`${wall}
      wall id=side exterior thickness 200 { (0,0) (0,3000) }
      wall id=other partition thickness 100 { (0,0) ${point} }`);
      expect(measureJambs({ ...line, ...start })).toEqual({ ok: false, reason: "unsupported-meeting" });
    },
  );

  it("keeps a zero gap and half-millimetre centre, refusing invalid distances", () => {
    const line = { ...geometry(wall), ...start, from: "mark", gap: 0, width: 801 } as const;
    // 0 through 801 halves to 400.5. No snap.
    expect(measureJambs(line)).toEqual(reading(0, 0, 801, 400.5, "f"));
    expect(measureJambs({ ...line, gap: -1 })).toEqual({ ok: false, reason: "invalid-gap" });
    expect(measureJambs({ ...line, gap: Number.NaN })).toEqual({ ok: false, reason: "invalid-gap" });
    expect(measureJambs({ ...line, width: 0 })).toEqual({ ok: false, reason: "invalid-width" });
    expect(measureJambs({ ...line, width: Infinity })).toEqual({ ok: false, reason: "invalid-width" });
  });
});

// Keep sub-micrometre differences in the actual intervals, without rounding through source text.
function faces(values: number[], direction: 1 | -1 = 1) {
  const body: WallSegment = {
    wallId: "host",
    category: "exterior",
    index: 0,
    thickness: 200,
    a: { x: 0, y: 0 },
    b: { x: direction * 4000, y: 0 },
  };
  const meetings = values.map((hi, i) => {
    const lo = -100;
    const x = (direction * (lo + hi)) / 2;
    return { lo, hi, wall: { ...body, wallId: String(i), thickness: hi - lo, a: { x, y: -1000 }, b: { x, y: 1000 } } };
  });
  const run = direction === 1 ? top : { ...top, r0: -4000, r1: 0 };
  const standing = [body, ...meetings.map((j) => j.wall)];
  return measureJambs({ ...start, run, bodies: [body], standing, meetings: () => meetings, gap: 0, direction });
}

describe("one face coordinate independent of candidate order", () => {
  it.each([
    [0.1 + 0.2, 0.3],
    [0.3, 0.1 + 0.2],
  ])("uses the face ahead for %s followed by %s", (a, b) => {
    // The larger magnitude is 0.30000000000000004. The far jamb is 1200 farther along.
    expect(faces([a, b])).toEqual(reading(0.30000000000000004, 0.30000000000000004, 1200.3, 600.3, "host", "0", "1"));
    expect(faces([a, b], -1)).toEqual(
      reading(-0.30000000000000004, -0.30000000000000004, -1200.3, -600.3, "host", "0", "1"),
    );
  });

  it("accepts exactly JUNCTION_EPS", () => {
    // Spread 0.000001 - 0. Take the high face, then add 1200 and half of 1200.
    expect(faces([0, JUNCTION_EPS])).toEqual(reading(0.000001, 0.000001, 1200.000001, 600.000001, "host", "0", "1"));
  });

  it("refuses just over JUNCTION_EPS even with an intermediate face", () => {
    // One binary64 step above 0.000001. Each extreme agrees with the middle, but not the other extreme.
    const over = JUNCTION_EPS * (1 + Number.EPSILON);
    expect(over).toBeGreaterThan(JUNCTION_EPS);
    expect(faces([JUNCTION_EPS / 2, 0, over])).toEqual({
      ok: false,
      reason: "ambiguous-face",
      min: { at: 0, wall: expect.objectContaining({ wallId: "1" }) },
      max: { at: over, wall: expect.objectContaining({ wallId: "2" }) },
    });
  });
});

describe("contacts at the original mark", () => {
  it("ignores the offset parallel continuation on either side of a flush exterior", () => {
    const source = `
      wall id=f exterior thickness 300 { (0,0) (4000,0) }
      wall id=g exterior thickness 200 { (4000,-50) (8000,-50) }
      wall id=t partition thickness 100 { (4000,0) (4000,3000) }`;
    // Both outer skins are at -150. Only t counts, at 4000 ± 50, then 600 and 1200 further.
    expect(measureJambs({ ...geometry(source), ...end })).toEqual(reading(3950, 3350, 2150, 2750, "f", "t"));
    const right = geometry(source, { ...top, c: -50, r0: 4000, r1: 8000 });
    expect(measureJambs({ ...right, ...start, mark: 4000 })).toEqual(reading(4050, 4650, 5850, 5250, "g", "t"));
  });

  it("ignores a parallel drift of exactly JUNCTION_EPS but catches a larger slope", () => {
    const line = geometry(`${wall}
      wall id=side exterior thickness 200 { (0,0) (0,3000) }
      wall id=other partition thickness 100 { (0,0) (-2000,1) }`);
    // Continue behind the mark so the wall cannot compete for forward support.
    const other = line.standing.find((s) => s.wallId === "other")!;
    other.b = { x: -2000, y: JUNCTION_EPS };
    // At the limit, only side sets the hook at 100. Beyond it, other meets the mark too.
    expect(measureJambs({ ...line, ...start })).toEqual(reading(100, 700, 1900, 1300, "f", "side"));
    other.b = { x: -2000, y: JUNCTION_EPS + 1e-12 };
    expect(measureJambs({ ...line, ...start })).toEqual({ ok: false, reason: "unsupported-meeting" });
  });

  for (const direction of [1, -1] as const) {
    for (const square of [true, false]) {
      for (const mirror of [1, -1]) {
        it.each([
          [200, `(0,${mirror * 100}) arc (1000,${mirror * 1100}) radius 1000 ${mirror === 1 ? "cw" : "ccw"}`],
          [200, `(0,${mirror * 100}) (2000,${mirror * 200})`],
          [720, `(0,${mirror * 200}) (2000,${mirror * 2200})`],
        ] as const)(
          `rejects a contact across %i mm: %s, direction ${direction}, square wall ${square}`,
          (thickness, other) => {
            // At x=0 the first two start on the face at ±100. The third starts at ±200,
            // more than 50 from both the centre and the nearer face at ±360.
            const run = direction === 1 ? top : { ...top, r0: -4000, r1: 0 };
            const line = geometry(
              `
              wall id=f exterior thickness ${thickness} { (${run.r0},0) (${run.r1},0) }
              ${square ? `wall id=side exterior thickness ${thickness} { (0,0) (0,${mirror * 3000}) }` : ""}
              wall id=other partition thickness 100 { ${other} }`,
              run,
            );
            expect(measureJambs({ ...line, ...start, direction })).toEqual({
              ok: false,
              reason: "unsupported-meeting",
            });
          },
        );
      }

      it.each(["(2000,2000)", "arc (1000,1000) radius 1000 cw", "(2000,1)"])(
        `rejects %s at 0, direction ${direction}, square wall ${square}`,
        (tip) => {
          // All three start at 0. The 45 degree footprint on y=100 misses x=0.
          // The tangent and the near-parallel line never supply a junction span.
          const run = direction === 1 ? top : { ...top, r0: -4000, r1: 0 };
          const line = geometry(
            `
            wall id=f exterior thickness 200 { (${run.r0},0) (${run.r1},0) }
            ${square ? "wall id=side exterior thickness 200 { (0,0) (0,3000) }" : ""}
            wall id=other partition thickness 100 { (0,0) ${tip} }`,
            run,
          );
          const bodies = line.bodies.filter((s) => s.wallId === "f");
          expect(measureJambs({ ...line, bodies, ...start, direction })).toEqual({
            ok: false,
            reason: "unsupported-meeting",
          });
        },
      );
    }
  }

  it("detects a crossing between the ends of both straight segments", () => {
    // At x=0 the slope passes through y=200, inside [-360,360]. Both ends are 2000 away.
    const line = geometry(`
      wall id=f exterior thickness 720 { (0,0) (4000,0) }
      wall id=other partition thickness 100 { (-2000,150) (2000,250) }`);
    expect(measureJambs({ ...line, ...start })).toEqual({ ok: false, reason: "unsupported-meeting" });
  });

  it("checks the distance from a section end to the interior of a shallow line", () => {
    // At the face (0,100), the distance to y=0.025x+150 is just below 50.
    // Shifting the line by 1 makes it greater than 50. Neither endpoint is nearby.
    const at = (shift: number) =>
      geometry(`${wall}
      wall id=side exterior thickness 200 { (0,0) (0,3000) }
      wall id=other partition thickness 100 { (-2000,${100 + shift}) (2000,${200 + shift}) }`);
    expect(measureJambs({ ...at(0), ...start })).toEqual({ ok: false, reason: "unsupported-meeting" });
    expect(measureJambs({ ...at(1), ...start })).toEqual(reading(100, 700, 1900, 1300, "f", "side"));
  });

  it("checks each intersection against the arc sweep on a vertical run", () => {
    // The circle centred at (1200,0) crosses y=0 at x=200 and 2200. Only the left
    // half meets [-360,360]. The opposite sweep leaves the square wall's hook at 360.
    const at = (sweep: string) =>
      geometry(
        `
      wall id=f exterior thickness 720 { (0,0) (0,4000) }
      wall id=side exterior thickness 720 { (0,0) (3000,0) }
      wall id=curve partition thickness 100 { (1200,1000) arc (1200,-1000) radius 1000 ${sweep} }`,
        { ...top, vertical: true },
      );
    expect(measureJambs({ ...at("cw"), ...start })).toEqual({ ok: false, reason: "unsupported-meeting" });
    expect(measureJambs({ ...at("ccw"), ...start })).toEqual(reading(360, 960, 2160, 1560, "f", "side"));
  });

  it("distinguishes interior tangency from one millimetre of clearance", () => {
    // At y=200 the leftmost x is 1050 - 1000 = 50, exactly the curve's half-thickness.
    // Moving the centre to 1051 leaves 1 mm of clearance and side alone sets the hook.
    const at = (x: number) =>
      geometry(`
      wall id=f exterior thickness 720 { (0,0) (4000,0) }
      wall id=side exterior thickness 720 { (0,0) (0,3000) }
      wall id=curve partition thickness 100 { (${x},1200) arc (${x},-800) radius 1000 cw }`);
    expect(measureJambs({ ...at(1050), ...start })).toEqual({ ok: false, reason: "unsupported-meeting" });
    expect(measureJambs({ ...at(1051), ...start })).toEqual(reading(360, 960, 2160, 1560, "f", "side"));
  });

  it("checks an interior arc contact even when both arc ends are distant", () => {
    // The half-circle from (-1000,1000) to (1000,1000) is tangent at (0,0).
    const line = geometry(`${wall}
      wall id=curve partition thickness 100 { (-1000,1000) arc (1000,1000) radius 1000 cw }`);
    expect(measureJambs({ ...line, ...start })).toEqual({ ok: false, reason: "unsupported-meeting" });
    // An ordinary centreline mark needs no face, so the requested 600 to 1800 still works.
    expect(measureJambs({ ...line, ...start, from: "mark" })).toEqual(reading(0, 600, 1800, 1200, "f"));
  });

  it("ignores a distant arc even when its chord crosses the mark", () => {
    // The chord crosses (0,0), but the half-circle stays 1000 mm away.
    const line = geometry(`${wall}
      wall id=side exterior thickness 200 { (0,0) (0,3000) }
      wall id=curve partition thickness 100 { (-1000,0) arc (1000,0) radius 1000 cw }`);
    expect(measureJambs({ ...line, ...start })).toEqual(reading(100, 700, 1900, 1300, "f", "side"));
  });

  it("accepts a perpendicular wall with float dust along the run", () => {
    const line = geometry(`${wall}
      wall id=t partition thickness 100 { (0.3,0) (0.3,3000) }`);
    const side = line.bodies.find((s) => s.wallId === "t")!;
    side.a = { x: 0.1 + 0.2, y: 0 };
    // At 0.3 the 100 wall gives 50.3, then 650.3 to 1850.3.
    expect(measureJambs({ ...line, ...start, mark: 0.3 })).toEqual(reading(50.3, 650.3, 1850.3, 1250.3, "f", "t"));
  });

  it("looks past float dust between two halves of a split", () => {
    const line = geometry(
      `
      wall id=a exterior thickness 200 { (-500,0) (0.3,0) }
      wall id=b exterior thickness 200 { (0.3,0) (4000,0) }
      wall id=t partition thickness 100 { (0.3,0) (0.3,3000) }`,
      { ...top, r0: -500 },
    );
    const left = line.bodies.find((s) => s.wallId === "a")!;
    left.b = { x: 0.1 + 0.2, y: 0 };
    // Only b goes forward. 0.3 + 50 + 600 = 650.3, then another 1200.
    expect(measureJambs({ ...line, ...start, mark: 0.3 })).toEqual(reading(50.3, 650.3, 1850.3, 1250.3, "b", "t"));
  });
});

it("charges both body scans, the standing walls, the intervals and every contributing ID", () => {
  const line = geometry(`${wall}
    wall id=a exterior thickness 200 { (0,0) (0,3000) }
    wall id=b exterior thickness 200 { (0,0) (0,-3000) }`);
  const input: JambInput = { ...line, ...start, bodies: [line.bodies[0]!] };
  // Two body reads + three visible segments + two intervals + both equal-face IDs = 9.
  const measured = withStepMeter(MAX_EVAL_STEPS - 9, () => measureJambs(input));
  expect(measured.used).toBe(MAX_EVAL_STEPS);
  expect("value" in measured && measured.value).toEqual(reading(100, 700, 1900, 1300, "f", "a", "b"));
  expect(withStepMeter(MAX_EVAL_STEPS - 8, () => measureJambs(input))).toHaveProperty("signal");
});
