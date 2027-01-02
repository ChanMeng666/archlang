/** Small clearances on curved boundaries, measured independently in the source frame. */
import { expect, it } from "vitest";
import { arcCurve, pieceCount, splitCurves } from "../src/analyze/net-area.js";
import { wallFaceLengths } from "../src/analyze/quantities.js";
import { floorBoundary } from "../src/analyze/region-boundary.js";
import { fullCircleArc } from "../src/geometry/arc.js";
import { describe, lint, resolvePlan } from "../src/index.js";

const plan = (body: string) => `plan "Arc" {\n units mm\n ${body}\n}`;

// Rebuild from the written coordinates, including a change of handedness.
function variants(body: string): string[] {
  const map = (f: (x: number, y: number) => number[]) =>
    body.replaceAll(
      /\((-?[\d.]+),(-?[\d.]+)\)/g,
      (_, x, y) => `(${f(Number(x), Number(y)).map((n) => n.toFixed(10))})`,
    );
  return [
    body,
    map((x, y) => [-x, y]).replaceAll(/ (ccw|cw)\b/g, (_, dir) => (dir === "cw" ? " ccw" : " cw")),
    map((x, y) => [-y, x]),
    map((x, y) => [x + 173.125, y - 427.375]),
    map((x, y) => [x + 0.35, y + 0.9]),
  ].map(plan);
}

it("reports the empty floor beyond a circular room touching the round end of a hall", () => {
  // Inside the wall is a 5.8 x 5.9 rectangle plus a semicircle. The room uses
  // the whole disk, to within a 0.0000005 mm shift along the diameter.
  const empty = (5.8 * 5.9 - (Math.PI * 2.9 ** 2) / 2).toFixed(2);
  const warnings = (src: string) => lint(src).filter((d) => d.code === "W_FLOOR_UNASSIGNED");
  for (const path of [
    "(-3000,0) arc (3000,0) radius 3000 cw (3000,6000) (-3000,6000)",
    "(3000,0) arc (-3000,0) radius 3000 ccw (-3000,6000) (3000,6000)",
  ]) {
    const shell = `wall exterior thickness 200 { ${path} close }`;
    for (const src of variants(`${shell}\nroom id=r circle at (0.0000005,0) radius 2900`)) {
      expect(describe(src).ok, src).toBe(true);
      expect(
        warnings(src).map((d) => d.message.split(" m²")[0]),
        src,
      ).toEqual([empty]);
    }
    expect(warnings(plan(`${shell}\nroom id=r polygon ${path}`))).toEqual([]);
  }
});

it("measures the empty part of a hall when a round room touches a straight wall", () => {
  const hall = `wall exterior thickness 200 { (5000,0) (11000,0) (11000,6000) (5000,6000) close }
door id=d at (8000,6000) width 900 wall exterior
room id=r circle at (6100,2000.9) radius 1000`;
  const empty = Number((5.8 ** 2 - Math.PI).toFixed(2));
  const read = (src: string) => {
    expect(describe(src).ok, src).toBe(true);
    return lint(src)
      .filter((d) => d.code === "W_FLOOR_UNASSIGNED")
      .map((d) => Number(d.message.split(" m²")[0]));
  };
  // Splitting at the foot keeps the circle's only contact off its midpoint.
  for (const src of variants(hall)) expect(read(src), src).toEqual([empty]);
  expect(read(plan(hall.replace("2000.9", "2000")))).toEqual([empty]);
});

it("retries a collapsed probe and withholds the area if both sides still agree", () => {
  // Internally tangent circles. The outer arc starts at contact and
  // the inner one passes through it halfway along its sweep. Supply
  // the uncut lists explicitly to exercise the probe fallback even
  // when the normal split finds the contact.
  const contact = { x: 1000.03, y: 2000 };
  const outer = fullCircleArc({ x: contact.x + 2900, y: contact.y }, 2900);
  const inner = fullCircleArc({ x: contact.x + 1000, y: contact.y }, 1000);
  const curves = [arcCurve({ ...outer, start: Math.PI, a: contact, b: contact }), arcCurve(inner)];
  const inside = (p: typeof contact, disk: typeof inner) =>
    Math.hypot(p.x - disk.center.x, p.y - disk.center.y) < disk.r;
  const area = (intersection: boolean, cuts = true) =>
    floorBoundary(
      curves,
      (p) => inside(p, outer) && inside(p, inner) === intersection,
      contact,
      undefined,
      cuts ? undefined : [[], []],
    );
  // Fixed probes straddle the intersection. Neither lies in the
  // difference, so returning the full outer disk there would be wrong.
  expect(area(true, false)).toBeCloseTo(Math.PI * inner.r ** 2, 5);
  expect(area(false, false)).toBeNaN();
  expect(area(true)).toBeCloseTo(Math.PI * inner.r ** 2, 5);
  expect(area(false)).toBeCloseTo(Math.PI * (outer.r ** 2 - inner.r ** 2), 5);
});

it("keeps the full floor at internal and external contacts and resolves a shallow lens", () => {
  const R = 2900.3;
  const r = 1000;
  // Independent disk intersection by the two segments at the common chord.
  const segment = (radius: number, offset: number) =>
    radius ** 2 * Math.acos(offset / radius) - offset * Math.sqrt(radius ** 2 - offset ** 2);
  for (const x of [1000.13, 33_001_000.13]) {
    for (const internal of [false, true]) {
      for (const depth of [-0.001, 0, 0.001, 10]) {
        const d = internal ? R - r + depth : R + r - depth;
        const a = (d ** 2 + R ** 2 - r ** 2) / (2 * d);
        const disk = Math.PI * r ** 2;
        const lens = depth > 0 ? segment(R, a) + segment(r, d - a) : internal ? disk : 0;
        const outer = fullCircleArc({ x: Number((x + (internal ? R : -R)).toFixed(3)), y: x }, R);
        const inner = fullCircleArc({ x: Number((x + r - depth).toFixed(3)), y: x }, r);
        const curves = [arcCurve(outer), arcCurve(inner)];
        const inside = (p: typeof inner.center, c: typeof inner) =>
          Math.hypot(p.x - c.center.x, p.y - c.center.y) < c.r;
        const area = floorBoundary(curves, (p) => inside(p, outer) && !inside(p, inner), outer.center);
        expect(area).toBeCloseTo(Math.PI * R ** 2 - lens, 3);
      }
    }
  }
});

it("shares one interior contact and both shallow crossings between the arcs", () => {
  for (const internal of [false, true]) {
    for (const depth of [-0.00000005, 0, 0.00000005, 0.001]) {
      const d = internal ? 1900.3 + depth : 3900.3 - depth;
      const big = arcCurve(fullCircleArc({ x: 33_000_000, y: 33_000_000 }, 2900.3));
      const small = arcCurve(fullCircleArc({ x: 33_000_000, y: 33_000_000 + d }, 1000));
      for (const pair of [
        [big, small],
        [small, big],
      ]) {
        const [first, second] = splitCurves(pair);
        expect(first).toHaveLength(depth < 0 ? 0 : depth === 0 ? 1 : 2);
        if (depth === 0) expect(first![0]!.p).toEqual({ x: 33_000_000, y: 33_002_900.3 });
        expect(second).toHaveLength(first!.length);
        for (const [i, cut] of first!.entries()) expect(second![i]!.p).toBe(cut.p);
      }
    }
  }
});

it("keeps the tangency threshold between a gap and two distinct crossings", () => {
  for (const internal of [true, false]) {
    for (const sign of [-1, 1]) {
      for (const shift of [1e-8 - 1e-12, 1e-8 + 1e-12]) {
        const d = (internal ? 1900 : 3900) + (internal ? sign : -sign) * shift;
        const a = arcCurve(fullCircleArc({ x: 0, y: 0 }, 2900));
        const b = arcCurve(fullCircleArc({ x: 0, y: d }, 1000));
        const count = shift < 1e-8 ? 1 : sign > 0 ? 2 : 0;
        expect(splitCurves([a, b]).map((row) => row.length)).toEqual([count, count]);
      }
    }
  }
});

it("shares cuts across both support tolerances and reserves them before probing", () => {
  const circle = (x: number, r: number) => arcCurve(fullCircleArc({ x, y: 0 }, r));
  const rim = circle(0, 2900);
  const tangent = circle(-3900, 1000);
  // The west point of the inset circle misses the other disk by the
  // sum of the centre shift and radius change.
  const near = 1e-6 - 1e-12;
  const far = 1e-6 + 1e-12;
  for (const dx of [near, far]) {
    for (const dr of [near, far]) {
      const inset = circle(dx, 2900 - dr);
      for (const curves of [
        [inset, rim, tangent],
        [tangent, rim, rim, inset],
      ]) {
        const cuts = splitCurves(curves);
        // Only the rim meets the third disk. Each copy of the rim
        // contributes a cut at the same point.
        if (dx > 1e-6 || dr > 1e-6) {
          expect(pieceCount(cuts)).toBe(curves.length === 3 ? 4 : 6);
        } else {
          expect(pieceCount(cuts)).toBe(curves.length === 3 ? 5 : 10);
          const pieces: number[] = [];
          const area = floorBoundary(
            curves,
            (p) => Math.hypot(p.x, p.y) < 2900,
            { x: 0, y: 0 },
            (p) => pieces.push(p.length),
            cuts,
          );
          expect(area).toBeCloseTo(Math.PI * 2900 ** 2, 1);
          const half = Math.round(2900 * Math.PI);
          expect(pieces.map(Math.round)).toEqual([half, half]);
        }
      }
    }
  }
  const curves = [circle(near, 2900 - near), rim, tangent];
  const charges: number[] = [];
  const area = floorBoundary(
    curves,
    () => {
      throw new Error("unexpected probe");
    },
    { x: 0, y: 0 },
    undefined,
    undefined,
    (cost) => {
      charges.push(cost);
      return false;
    },
  );
  expect(area).toBeNaN();
  expect(charges).toEqual([15]);
});

it("keeps distinct shared ends within bounded work and signals a refused floor", () => {
  const center = { x: 0, y: 0 };
  const major = (r: number, sign: number) =>
    arcCurve({
      center,
      r,
      start: sign === 1 ? 0 : Math.PI,
      sweep: (3 * Math.PI) / 2,
      a: { x: sign * r, y: 0 },
      b: { x: 0, y: -sign * r },
    });
  // The two major arcs cover each other's ends. All four are distinct.
  const curves = [major(2900, 1), major(2900.0000005, -1)];
  const charges: number[] = [];
  let refused = false;
  const area = floorBoundary(
    curves,
    () => {
      throw new Error("unexpected probe");
    },
    center,
    undefined,
    undefined,
    (work) => {
      charges.push(work);
      return true;
    },
    {
      refuse() {
        refused = true;
      },
    },
  );
  expect(area).toBeNaN();
  expect(refused).toBe(true);
  expect(charges).toEqual([12]);
});

it("measures unassigned floor when a round room touches the inside of a circular hall", () => {
  const body = `wall exterior thickness 200 { (900.03,2000) arc (6900.63,2000) radius 3000.3 cw arc (900.03,2000) radius 3000.3 cw }
room id=r circle at (2000.03,2000) radius 1000`;
  const empty = Number((Math.PI * (2.9003 ** 2 - 1)).toFixed(2));
  const plans = variants(body);
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const x = (3900.33 + 1900.3 * Math.cos(angle)).toFixed(10);
    const y = (2000 + 1900.3 * Math.sin(angle)).toFixed(10);
    plans.push(plan(body.replace("(2000.03,2000)", `(${x},${y})`)));
  }
  for (const src of plans) {
    expect(describe(src).ok, src).toBe(true);
    const warnings = lint(src).filter((d) => d.code === "W_FLOOR_UNASSIGNED");
    expect(
      warnings.map((d) => Number(d.message.split(" m²")[0])),
      src,
    ).toEqual([empty]);
  }
});

it("keeps both circular wall bands on the net floor when their faces just touch", () => {
  for (const [big, small, x] of [
    [3000.3, 1000, 1800.3],
    [2800.1, 1000.3, 4000.4],
  ] as const) {
    const band = (angle: number) => {
      const cx = (x * Math.cos(angle)).toFixed(10);
      const cy = x * Math.sin(angle);
      const a = `(${cx},${(cy - small).toFixed(10)})`;
      const b = `(${cx},${(cy + small).toFixed(10)})`;
      return `wall partition thickness 200 { ${a} arc ${b} radius ${small} cw arc ${a} radius ${small} cw }`;
    };
    const b = `wall partition thickness 200 { (-${big},0) arc (${big},0) radius ${big} cw arc (-${big},0) radius ${big} cw }`;
    // The two annuli share only a point. Each contributes both circumferences.
    const faces = 4 * Math.PI * (big + small);
    const net = Number((256 - (100 * faces) / 1e6).toFixed(2));
    const placements = Array.from({ length: 8 }, (_, i) => [band((i * Math.PI) / 4), "(0,0)", ""] as const);
    for (const [a, at, transform] of [...placements, [band(0), "(33000000,33000000)", "rotate 90 mirror x"]] as const) {
      for (const walls of [`${a}\n${b}`, `${b}\n${a}`]) {
        const src = plan(`schedule rooms
          component hall() {
            room id=r at (-8000,-8000) size 16000x16000
            ${walls}
          }
          place hall() as h at ${at} ${transform}`);
        const facts = describe(src, { facts: ["quantities"], netFloorRings: true });
        expect(facts.ok, src).toBe(true);
        const q = facts.quantities!;
        expect(facts.rooms[0]!.net_area_m2, src).toBe(net);
        expect(facts.schedule![0]!.net_area_m2, src).toBe(net);
        expect(facts.totals.net_floor_area_m2, src).toBe(net);
        expect(q.rooms[0]!.perimeter_net_mm, src).toBe(Math.round(64000 + faces));
        expect(q.rooms[0]!.net_floor_rings, src).toBeDefined();
        expect(q.walls[0]!.length_face_mm, src).toBe(Math.round(faces));
      }
    }
  }
});

it("measures a joint just short of tangency and a shallow crossing at an arc end", () => {
  // The line stops 0.00003 mm before the tangent foot. Its cap cuts
  // essentially half the segment above the chord 1800 mm from centre.
  const segment = 4 * Math.acos(1.8 / 2) - 1.8 * Math.sqrt(4 - 1.8 ** 2);
  for (const line of ["(-3000,1900) (-0.00003,1900)", "(-0.00003,1900) (-3000,1900)"]) {
    for (const src of variants(`room id=r circle at (0,0) radius 2000
wall partition thickness 200 { ${line} }`)) {
      expect(describe(src).rooms[0]!.net_area_m2, src).toBe(Number((4 * Math.PI - segment / 2).toFixed(2)));
    }
  }

  const line = ["(0,0) (2000,0)", "(2000,0) (0,0)"];
  const bend = ["(1000,1000) arc (2000,0) radius 1000 cw", "(2000,0) arc (1000,1000) radius 1000 ccw"];
  for (const [first, end, length] of [
    // The outer face of the arc starts just beyond the second root on
    // y = -100. Its circle reaches about 0.000000036 mm past that line.
    [line, 2499.994, 2000],
    // The common normal of the two circles falls past the first arc.
    [bend, 2500.001, (1000 * Math.PI) / 2],
  ] as const) {
    const second = [`(2000,0) arc (${end},500) radius 500 cw`, `(${end},500) arc (2000,0) radius 500 ccw`];
    // A 6 m square minus two strips. An annular sector has area
    // thickness times centreline length. The square caps at the joint
    // add less than 1000 mm² (100 mm run, at most 14 mm sagitta,
    // integrated over the two curved strips), clear of the rounding ties.
    const sweep = 2 * Math.asin(Math.hypot(end - 2000, 500) / 1000);
    const expected = Number((36 - (200 * (length + 500 * sweep)) / 1e6).toFixed(2));
    for (const i of [0, 1]) {
      const body = `wall partition thickness 200 { ${first[i]} }
wall partition thickness 200 { ${second[i]} }
room id=r polygon (-1000,-2000) (5000,-2000) (5000,4000) (-1000,4000)`;
      for (const src of variants(body)) {
        const facts = describe(src);
        expect(facts.ok, src).toBe(true);
        expect.soft(facts.rooms[0]!.net_area_m2, src).toBe(expected);
      }
    }
  }
});

it("keeps a near miss between two arcs valid as a room outline", () => {
  // A 2 x 4 rectangle less a quarter circle and a semicircle of radius 1 m.
  // The first arc stops 0.001 mm before the tangent to the second circle.
  const src = plan(`room id=r polygon (0,-1000) arc (999.9999999995,-0.001) radius 1000 cw
    (0,0) (0,2000) (2000,2000) (2000,1000) arc (2000,-1000) radius 1000 cw (2000,-2000) (0,-2000)`);
  const facts = describe(src);
  expect(facts.ok).toBe(true);
  expect(facts.rooms[0]!.area_m2).toBe(Number((8 - (3 * Math.PI) / 4).toFixed(2)));
});

const quantities = (src: string) => {
  const facts = describe(src, { facts: ["quantities"] });
  expect(facts.ok, src).toBe(true);
  return facts.quantities!;
};

const circles = `wall partition thickness 200 { (2200,2000.35) arc (200,2000.35) radius 1000 cw arc (2200,2000.35) radius 1000 cw }
wall partition thickness 200 { (5000,4500) arc (4000,4500) radius 500 cw arc (5000,4500) radius 500 cw }`;

it("counts a shared room and wall edge once when an arc touches it", () => {
  // The room sits on the four inside faces. Both sides of each circular
  // band are exposed. A single point of contact costs no length.
  const expected = Math.round(4 * 5800 + 4 * Math.PI * (1000 + 500));
  for (const path of ["(0,0) (6000,0) (6000,6000) (0,6000)", "(0,0) (0,6000) (6000,6000) (6000,0)"]) {
    const walls = `wall exterior thickness 200 { ${path} close }\n${circles}`;
    const box = "room id=r at (100,100) size 5800x5800";
    for (const src of variants(`${walls}\n${box}`)) {
      // Move the rectangle's origin to the lower coordinate after the
      // reflection or quarter turn. Its size is unchanged.
      const moved = src.replace("at (-100.0000000000,100.0000000000)", "at (-5900,100)");
      expect.soft(quantities(moved).rooms[0]!.perimeter_net_mm, moved).toBe(expected);
    }
  }
});

it("counts both straight edges of the narrow strip in an arc-edged room", () => {
  for (const gap of [0, 0.00005, 0.001, 0.014, 0.015, 0.016]) {
    const y = -100 - gap;
    // Two 6000 mm sides + two arcs (chord 3100.00005, radius 4000)
    // + the entire 6000 x 200 wall outline = 18367 + 12400 = 30767 mm.
    // At contact the shared 6000 mm disappears from both outlines.
    const outer = 12000 + 4 * 4000 * Math.asin((3000 - y) / 8000);
    const expected = Math.round(outer + 12400 - (gap === 0 ? 12000 : 0));
    for (const [path, wall] of [
      [`(0,${y}) (6000,${y}) arc (6000,3000) radius 4000 cw (0,3000) arc (0,${y}) radius 4000 cw`, "(0,0) (6000,0)"],
      [`(0,${y}) arc (0,3000) radius 4000 ccw (6000,3000) arc (6000,${y}) radius 4000 ccw`, "(6000,0) (0,0)"],
    ]) {
      for (const src of variants(`room id=r polygon ${path}\nwall partition thickness 200 { ${wall} }`)) {
        expect.soft(quantities(src).rooms[0]!.perimeter_net_mm, src).toBe(expected);
      }
    }
  }
});

it("counts the short chord of the cap left on a circular floor", () => {
  const r = 3000;
  for (const gap of [0.00005, 0.001, 0.014]) {
    const y = r - 100 - gap;
    // Each cut replaces the smaller circular segment by its chord.
    const angle = (h: number) => Math.acos(h / r);
    const a = angle(y - 100);
    const b = angle(y + 100);
    const perimeter = 2 * r * (Math.PI - a + b + Math.sin(a) + Math.sin(b));
    for (const sign of [1, -1]) {
      for (const src of variants(`room id=r circle at (0,0) radius ${r}
wall partition thickness 200 { (${sign * 4000},${y}) (${-sign * 4000},${y}) }`)) {
        expect.soft(quantities(src).rooms[0]!.perimeter_net_mm, src).toBe(Math.round(perimeter));
      }
    }
  }
});

it.each([0, 0.0000005, 0.00005, 0.001, 0.014, 0.015, 0.016])(
  "credits concentric faces to their own walls at a %s mm gap",
  (gap) => {
    const r = 3100 + gap;
    for (const dir of ["cw", "ccw"]) {
      const drum = (radius: number) =>
        `(${radius},0) arc (${-radius},0) radius ${radius} ${dir} arc (${radius},0) radius ${radius} ${dir}`;
      const a = `wall exterior thickness 200 { ${drum(2900)} }`;
      const b = `wall partition thickness 200 { ${drum(r)} }`;
      for (const body of [`${a}\n${b}`, `${b}\n${a}`]) {
        for (const src of variants(body)) {
          // At zero gap the interface is internal. Otherwise each band has
          // two circumferences, whose radii sum to twice its centre radius.
          const walls = quantities(src).walls;
          expect
            .soft(
              walls.map((w) => w.length_face_mm),
              src,
            )
            .toEqual([Math.round(2 * Math.PI * (gap ? 5800 : 2800)), Math.round(2 * Math.PI * (gap ? 2 * r : 3200))]);
        }
      }
    }
  },
);

it("counts the shared quarter of two semicircular wall faces once in either wall order", () => {
  // The union covers three quarters of an annulus, with two free ends.
  // At each buried end the square cap replaces a short outer arc by
  // a tangent and the part of the cap beyond the circle.
  const outer = 3100;
  const cap = 100 + (outer - Math.sqrt(outer ** 2 - 100 ** 2)) - outer * Math.asin(100 / outer);
  const exterior = Math.round(3 * Math.PI * 3000 + 2 * (200 + cap));
  const partition = Math.round(4 * Math.PI * 800);
  const ring =
    "wall partition thickness 200 { (-10000.7,-800) arc (-10000.7,800) radius 800 cw arc (-10000.7,-800) radius 800 cw }";
  for (const [a, b] of [
    ["(-11000.7,0) arc (-5000.7,0) radius 3000 cw", "(-8000.7,3000) arc (-8000.7,-3000) radius 3000 cw"],
    ["(-5000.7,0) arc (-11000.7,0) radius 3000 ccw", "(-8000.7,-3000) arc (-8000.7,3000) radius 3000 ccw"],
  ]) {
    for (const [first, second] of [
      [a, b],
      [b, a],
    ]) {
      const body = `wall exterior thickness 200 { ${first} }
wall exterior thickness 200 { ${second} }
${ring}`;
      for (const src of variants(body)) {
        expect
          .soft(
            quantities(src).walls.map((w) => w.length_face_mm),
            src,
          )
          .toEqual([exterior, partition]);
      }
    }
  }
});

it("credits a shared straight face once despite different cuts from a tangent arc", () => {
  // The shorter wall lies within the longer band. The two joined ends
  // extend the long run by half a thickness each. Only its outline and
  // the two separate circular bands are exposed.
  for (const short of ["(0,100) (0,5900)", "(0,5900) (0,100)"]) {
    const body = `wall exterior thickness 200 { (0,0) (0,6000) }
${circles}
wall exterior thickness 200 { ${short} }`;
    for (const src of variants(body)) {
      const { ir } = resolvePlan(src);
      const result = wallFaceLengths(ir!.walls);
      expect
        .soft(result.ok && result.byWall.map(Math.round), src)
        .toEqual([2 * (6200 + 200), Math.round(4000 * Math.PI), Math.round(2000 * Math.PI), 0]);
      expect.soft(quantities(src).walls[0]!.length_face_mm, src).toBe(12800);
    }
  }
});

it("checks bounded work for curved wall faces before charging a storey", () => {
  const src = plan(`for i in 0..600 {
    wall partition thickness 80 { (i*1200,0) arc (i*1200+800,0) radius 400 cw }
  }`);
  const { ir } = resolvePlan(src);
  const charges: number[] = [];
  const result = wallFaceLengths(ir!.walls, (cost) => {
    charges.push(cost);
    return false;
  });
  expect(result).toEqual({ ok: false, reason: "too-much-work" });
  expect(charges).toEqual([]);
});

it("prepays the wall outline probes and comparisons before assigning any lengths", () => {
  const src = plan(`wall exterior thickness 200 { (2900,0) arc (-2900,0) radius 2900 cw arc (2900,0) radius 2900 cw }
wall partition thickness 200 { (3100.00005,0) arc (-3100.00005,0) radius 3100.00005 cw arc (3100.00005,0) radius 3100.00005 cw }`);
  const { ir } = resolvePlan(src);
  const charges: number[] = [];
  const result = wallFaceLengths(ir!.walls, (cost) => {
    charges.push(cost);
    return cost < 240;
  });
  // Eight edges, no cuts. Per piece, two probes of two bands and eight
  // edges, two interval checks and eight neighbour visits.
  expect(charges).toEqual([28, 8 * (2 * (2 + 8) + 2 + 8)]);
  expect(result).toEqual({ ok: false, reason: "plan-budget" });
});

it("uses the original point keys for whole-mm lines around a concentric wall without a distance scan", () => {
  const src = plan(`wall exterior thickness 200 { (2900,0) arc (-2900,0) radius 2900 cw arc (2900,0) radius 2900 cw }
wall partition thickness 200 { (4000,0) (6000,0) }`);
  const { ir } = resolvePlan(src);
  const charges: number[] = [];
  const result = wallFaceLengths(ir!.walls, (cost) => charges.push(cost) <= 2);
  // No intersections. Four arcs need interval checks and the four
  // axis-aligned lines can use their point keys alone.
  expect(charges).toEqual([28, 8 * 2 * (2 + 8) + 2 * 4]);
  expect(result.ok && result.byWall.map(Math.round)).toEqual([Math.round(11600 * Math.PI), 4400]);
});

it("still probes a cap when only the circle centre is off the grid", () => {
  const src = plan(`room id=r circle at (0,0.00005) radius 3000
wall partition thickness 200 { (-4000,2900) (4000,2900) }`);
  const a = Math.acos(2799.99995 / 3000);
  const b = Math.acos(2999.99995 / 3000);
  expect(quantities(src).rooms[0]!.perimeter_net_mm).toBe(
    Math.round(6000 * (Math.PI - a + b + Math.sin(a) + Math.sin(b))),
  );
});
