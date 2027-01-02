/**
 * NET internal area (`describe().rooms[].net_area_m2`, `totals.net_floor_area_m2`; the rule:
 * `docs/adr/0027-net-internal-area.md`, the code: `src/analyze/net-area.ts`): the room's own
 * area less every part of it a wall's band covers, exact or omitted.
 *
 * Three kinds of evidence, each independent of the code under test in its own way:
 *
 * 1. The agent-UX audit plan's numbers, derived by hand from its walls (the card's DoD), and
 *    `examples/hexagon-pavilion.arch`, whose 1200 mm drum stands on the six wedge galleries.
 * 2. Hand-computed rooms whose answer is a product or a closed form a reader can check: walls
 *    on the edge (the inset), an open side, an L, a shared partition, a T, a free wall end's
 *    cap, a wall through the room, a wall off the edge, a triangle, circles walled all or half
 *    round, a straight wall tangent to a circle, an arc bulging into a room.
 * 3. A property over every room of the corpus (`net-area-oracle-corpus.test.ts`; examples, fixtures, recovery plans, eval goldens,
 *    fidelity plans and faults; the docs gallery is left out, `agent-gallery.test.ts` owns it):
 *    the closed-form figure agrees with a GRID ORACLE (`test/helpers/net-area-oracle.ts`, which shares
 *    nothing with the code under test but the band and the room's own area) within the
 *    oracle's own error bound, on every room, so a wall standing on a floor cannot hide again.
 *    The figure is read UNCLAMPED (`netAreaDetail`): `covered` must lie in `[0, area]` on its
 *    own.
 */
import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import fc from "fast-check";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, impact, lint, roomSchedule, toDxf } from "../src/index.js";
import {
  MAX_NET_CURVES,
  MAX_NET_PROBE_WORK,
  netAreaBands,
  netAreaDetail,
  roomRegion,
} from "../src/analyze/net-area.js";
import { pointInPolygon, polygonInsideTest, VERTEX_EPS } from "../src/geometry/polygon.js";
import type { RRoom } from "../src/ir.js";
import { sharedFloor } from "../src/analyze/shared-floor.js";
import { wallFaces } from "../src/analyze/wall-faces.js";
import { faceCover, roomInFace } from "../src/analyze/face-cover.js";
import { oracleNetArea } from "./helpers/net-area-oracle.js";
import { runs } from "./setup/fast-check.js";

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;

/** The one room's measurement and its describe() row, with the inputs for an independent grid check. */
function measure(src: string, id: string) {
  const { ir } = resolvePlan(src);
  if (!ir) throw new Error("plan did not resolve");
  const room = ir.elements.find((e): e is RRoom => e.kind === "room" && e.id === id)!;
  const d = netAreaDetail(room, netAreaBands(ir.walls));
  if (!d.ok) throw new Error(`net area omitted: ${d.reason}`);
  const row = describePlan(src).rooms.find((r) => r.id === id)!;
  return {
    room,
    walls: ir.walls,
    mm2: d.gross - d.covered,
    m2: row.net_area_m2,
    area_m2: row.area_m2,
  };
}

/** The closed form and the oracle agree within the oracle's bound. */
function agrees(m: ReturnType<typeof measure>): boolean {
  const o = oracleNetArea(m.room, m.walls);
  return Math.abs(m.mm2 - (o.gross - o.covered)) <= o.bound;
}

it("distinguishes both sides of a strip narrower than a drawing snap or even a fixed probe", () => {
  const square = (x: number) => {
    const r = roomRegion({ at: { x, y: 0 }, size: { w: 4000, h: 4000 } });
    return { ...r, area: 16_000_000 };
  };
  for (const gap of [0, 0.00001, 0.001, 0.01, 0.015, 0.016]) {
    const a = square(0);
    const b = square(4000 - gap);
    expect(sharedFloor(a, b, () => true)).toBeCloseTo(gap * 4000, 6);
    expect(sharedFloor(b, a, () => true)).toBeCloseTo(gap * 4000, 6);
    // The inner face is at x=100. Only the strip to the left of the room is unassigned.
    const src = plan(`wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
room id=r at (${100 + gap},100) size 5800x3800`);
    const { ir } = resolvePlan(src);
    if (!ir) throw new Error("strip did not resolve");
    const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const wf = wallFaces(ir.walls, rooms, rooms);
    if (!wf || "refused" in wf) throw new Error("expected a closed face");
    expect(faceCover(wf, 0, rooms)?.unassigned).toBeCloseTo(gap * 3800, 6);
  }
  // The third reservation is for the off-grid distance scan, before any probe runs.
  let charges = 0;
  expect(sharedFloor(square(0), square(3999.99999), () => ++charges < 3)).toBeUndefined();
  expect(charges).toBe(3);
});

suite("shared cuts on a circular floor", () => {
  const R = 2900;
  const disk = Math.PI * R ** 2;
  const hall = (x: number, seam: number, room: string, mirror = false, separate = false) => {
    const ends = [`(${x - 3000},0)`, `(${x},3000)`, `(${x + 3000},0)`, `(${x},-3000)`];
    const a = ends[seam];
    const b = ends[(seam + 2) % 4];
    const dir = mirror ? "ccw" : "cw";
    const join = separate ? ` }\nwall exterior thickness 200 { ${b}` : "";
    return plan(`wall exterior thickness 200 { ${a} arc ${b} radius 3000 ${dir}${join} arc ${a} radius 3000 ${dir} }
room id=r ${room}`);
  };
  const read = (src: string) => {
    const { ir } = resolvePlan(src);
    if (!ir) throw new Error(src);
    const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const wf = wallFaces(ir.walls, rooms, rooms);
    if (!wf || "refused" in wf || wf.faces.length !== 1) throw new Error(src);
    return { wf, rooms };
  };

  it("reports the empty circular segment in either wall order and reflection", () => {
    // The chord is 4000 mm long and 2100 mm from the centre.
    const segment = R ** 2 * Math.acos(2100 / R) - 2100 * 2000;
    for (const y of ["2100.0000005", "2099.9999995"]) {
      for (const [seam, separate] of [
        [0, false],
        [0, true],
        [2, true],
      ] as const) {
        for (const mirror of [false, true]) {
          const x = mirror ? -2000 : 2000;
          const room = `polygon (${x},${y}) arc (${-x},${y}) radius 2900 ${mirror ? "cw" : "ccw"} major`;
          const src = hall(0, mirror ? 2 - seam : seam, room, mirror, separate);
          const { wf, rooms } = read(src);
          const fixed = faceCover(wf, 0, rooms);
          const paid = faceCover(wf, 0, rooms, [], () => true);
          if (!fixed || !paid || paid === "unafforded") throw new Error(src);
          expect(fixed.unassigned, src).toBeCloseTo(segment, 1);
          expect(paid.unassigned, src).toBeCloseTo(segment, 1);
          expect(
            roomInFace(wf, 0, rooms[0]!, () => true),
            src,
          ).toBeCloseTo(disk - segment, 1);
          const warnings = lint(src).filter((d) => d.code === "W_FLOOR_UNASSIGNED");
          expect(
            warnings.map((d) => d.message.split(" m²")[0]),
            src,
          ).toEqual(["2.2"]);
        }
      }
    }
  });

  it("keeps a concentric room on its face for all four wall seams", () => {
    for (let i = 0; i < 4; i++) {
      const src = hall(0.1, i, "circle at (0.1,0) radius 2900");
      const { wf, rooms } = read(src);
      expect(
        roomInFace(wf, 0, rooms[0]!, () => true),
        src,
      ).toBeCloseTo(disk, 4);
      expect(faceCover(wf, 0, rooms)?.unassigned, src).toBeCloseTo(0, 4);
    }
  });

  it("recognises the same unassigned floor across a change of seam", () => {
    const room = "circle at (0.1,0) radius 1000";
    const a = hall(0.1, 0, room);
    const b = hall(0.1, 3, room);
    for (const [before, after] of [
      [a, b],
      [b, a],
    ] as const) {
      const left = read(before).wf.faces[0]!;
      const right = read(after).wf.faces[0]!;
      expect(sharedFloor(left, right, () => true)).toBeCloseTo(disk, 4);
      expect(lint(before).filter((d) => d.code === "W_FLOOR_UNASSIGNED")).toHaveLength(1);
      const report = impact(before, after);
      expect(report.ok).toBe(true);
      expect(report.coverage.diagnostics.status).toBe("compared");
      expect(report.summary.join("\n")).not.toContain("Unassigned floors not compared");
      expect(
        [...report.diagnostics.broke, ...report.diagnostics.healed].filter((d) => d.code === "W_FLOOR_UNASSIGNED"),
      ).toEqual([]);
    }
  });

  it("reports an unaffordable floor before visiting the boundary", () => {
    const { wf, rooms } = read(hall(0.1, 0, "circle at (0.1,0) radius 2900"));
    const charges: number[] = [];
    const cover = (left: number) =>
      faceCover(wf, 0, rooms, [], (work) => {
        charges.push(work);
        left -= work;
        return left >= 0;
      });
    expect(cover(80)).toBe("unafforded");
    expect(cover(100)).toBe("unafforded");
    expect(charges).toEqual([1, 80, 1, 80, 20]);
    expect(wf.work.coverTests).toBe(0);
    expect(cover(101)).toMatchObject({ unassigned: 0 });
  });
});

it("counts the arc shared by a room and a wall once when another wall touches it", () => {
  const R = 2900.3;
  const height = (x: number) => Math.sqrt(R ** 2 - x ** 2);
  // The straight partition replaces a short arc with its two sides and cap.
  const arc = R * (Math.acos(1900 / R) - Math.acos(2100 / R));
  const sides = height(1900) + height(2100) - 3000;
  const perimeter = 2 * Math.PI * R - arc + sides + 200 + 4 * Math.PI * 1000.3;
  // Integrate the circular strip between the partition's two sides.
  const primitive = (x: number) => (x * height(x) + R ** 2 * Math.asin(x / R)) / 2;
  const strip = primitive(2100) - primitive(1900) - 200 * 1500;
  const large = Math.PI * (R ** 2 - 1100.3 ** 2) - strip;
  const small = Math.PI * 900.3 ** 2;
  const walls = [
    "wall exterior thickness 200 { (-3000.3,0) arc (3000.3,0) radius 3000.3 cw arc (-3000.3,0) radius 3000.3 cw }",
    "wall partition thickness 200 { (0,-2800.3) arc (0,-799.7) radius 1000.3 cw arc (0,-2800.3) radius 1000.3 cw }",
    "wall partition thickness 200 { (2000,-2200) (2000,-1500) }",
  ];
  const shifts = [1e-9, 5e-9, 5e-7, 1e-6, 1e-4].map((d) => ({ dx: 0, dy: -d, dr: 0 }));
  // At a semicircle end the centre and radius differences can add up.
  for (const dr of [-8e-7, 8e-7]) shifts.push({ dx: 5e-7, dy: 0, dr });
  for (const { dx, dy, dr } of shifts) {
    const offset = Math.hypot(dx, dy);
    for (const order of [walls, [...walls].reverse()]) {
      for (const mirror of [false, true]) {
        const shell = order.join("\n");
        const reflected = mirror
          ? shell.replaceAll(/\(([-\d.]+),/g, (_, x) => `(${-Number(x)},`).replaceAll(" cw", " ccw")
          : shell;
        const centre = `(${(mirror ? -dx : dx).toFixed(9)},${dy.toFixed(9)})`;
        const src = plan(`${reflected}\nroom id=r circle at ${centre} radius ${(R + dr).toFixed(9)}`);
        const facts = describePlan(src, { facts: ["quantities"], netFloorRings: true });
        expect(facts.ok, src).toBe(true);
        const q = facts.quantities!.rooms[0]!;
        expect.soft(q.perimeter_net_mm, src).toBe(Math.round(perimeter));
        if (offset <= 1e-6) {
          expect.soft(facts.rooms[0]!.net_area_m2, src).toBe(Number(((large + small) / 1e6).toFixed(2)));
          expect.soft(q.net_floor_rings, src).toBeDefined();
        }
        const { ir } = resolvePlan(src);
        const rooms = ir!.elements.filter((e): e is RRoom => e.kind === "room");
        const wf = wallFaces(ir!.walls, rooms, rooms);
        if (!wf || "refused" in wf) throw new Error(src);
        const areas = wf.faces.map((_, i) => roomInFace(wf, i, rooms[0]!, () => true)).sort((a, b) => a! - b!);
        expect(areas, src).toHaveLength(2);
        expect.soft(areas[0], src).toBeCloseTo(small, 4);
        // A translation loses at most a strip across the diameter.
        // A radius change adds at most the surrounding annulus.
        const tolerance = 2 * R * offset + Math.PI * Math.abs((R + dr) ** 2 - R ** 2);
        expect.soft(Math.abs(areas[1]! - large), src).toBeLessThan(tolerance + 0.001);
      }
    }
  }
});

it("keeps the drawing's net perimeter when a partition leaves a sub-millimetre strip", () => {
  // One rectangle contributes 2 * (6000 - thickness + 4000). Once the
  // probe sees floor in the gap, fused runs add one 4 m side, not two.
  for (const [thickness, x, perimeter] of [
    [100, 50, 19800],
    [100, 50.00001, 19800],
    [100, 50.001, 23800],
    [100, 50.0035, 23800],
    [100, 50.01, 23800],
    [100, 50.015, 27800],
    [100, 50.016, 27800],
    [33.333, 16.6665, 19933],
    [33.333, 16.67, 23933],
  ]) {
    const thin = plan(`room id=r at (0,0) size 6000x4000
wall partition thickness ${thickness} { (${x},-100) (${x},4100) }`);
    const result = describePlan(thin, { facts: ["quantities"] });
    expect(result.ok).toBe(true);
    expect(result.quantities!.rooms[0]).toMatchObject({
      area_net_m2: thickness === 100 ? 23.6 : 23.87,
      perimeter_net_mm: perimeter,
    });
  }
});

suite("net area — the agent-UX audit plan (the card's numbers, by hand)", () => {
  // test/callout-fixtures/agent-ux-flat.arch is the audit plan verbatim under a header.
  const src = readFileSync(resolvePath("test/callout-fixtures/agent-ux-flat.arch"), "utf8");
  const s = describePlan(src);
  const net = (id: string): number | undefined => s.rooms.find((r) => r.id === id)!.net_area_m2;

  it("Bedroom 1 nets 11.56 m²: 3450 × 3350 inside a 200 shell on two sides and 100 partitions on two", () => {
    // 3600 − 100 (w_west) − 50 (w_hall_w) = 3450; 3500 − 100 (w_north) − 50 (w_beds) = 3350.
    expect(net("r_bed1")).toBe(11.56);
    expect(measure(src, "r_bed1").mm2).toBe(3450 * 3350);
  });

  it("each room is its centreline rectangle less half of each of its own walls", () => {
    expect(measure(src, "r_bed2").mm2).toBe((3600 - 100 - 50) * (3000 - 50 - 100)); // 3450 × 2850
    expect(measure(src, "r_bath").mm2).toBe((2000 - 50 - 50) * (2200 - 100 - 50)); // 1900 × 2050
    expect(measure(src, "r_hall").mm2).toBe((2000 - 50 - 50) * (4300 - 50 - 100)); // 1900 × 4150
    expect(measure(src, "r_live").mm2).toBe((4400 - 50 - 100) * (6500 - 100 - 100)); // 4250 × 6300
  });

  it("reports about 60.0 m² net beside the 65.00 m² centreline total", () => {
    expect(s.totals.floor_area_m2).toBe(65);
    // The sum of the rooms' rounded nets, as floor_area_m2 sums the rounded areas: 59.96
    // (the unrounded sum is 59.945 m²).
    expect(s.totals.net_floor_area_m2).toBe(59.96);
    expect(s.totals.net_floor_area_m2).toBeCloseTo(60.0, 0);
  });

  it("the drawn ROOM SCHEDULE carries the same net figures", () => {
    expect(s.schedule!.map((r) => r.net_area_m2)).toEqual(s.rooms.map((r) => r.net_area_m2));
  });
});

suite("net area — examples/hexagon-pavilion.arch: the drum stands on the galleries", () => {
  const src = readFileSync(resolvePath("examples/hexagon-pavilion.arch"), "utf8");
  const s = describePlan(src);
  const { ir } = resolvePlan(src);

  it("each wedge gallery loses the drum's outer half-band, a circular segment of ~1.5 m²", () => {
    // The drum (thickness 1200, centreline r 3000) is tangent to every gallery's inner edge,
    // so its band r 3000..3600 lies on the gallery floor. Before this rule the galleries read
    // 15.09 and 11.97 m², the floor under the drum included.
    const net = Object.fromEntries(s.rooms.map((r) => [r.id, r.net_area_m2]));
    // The east and west partitions run into the drum (RM9.609). While they stopped at x 12250 and 4750 each of the
    // four side galleries also had the triangle between that end and its own inner edge, ½ × 75 × 100 = 3750 mm²:
    // 13.55525 m², which reads 13.56, and 13.5515 without it.
    expect(net).toEqual({ rotunda: 18.1, g_ne: 13.55, g_n: 10.52, g_nw: 13.55, g_sw: 13.55, g_s: 10.52, g_se: 13.55 });
    expect(s.totals.net_floor_area_m2).toBe(93.34); // 18.1 + 4 × 13.55 + 2 × 10.52
  });

  it("the grid oracle agrees with every room, and REJECTS the old inset-only figure", () => {
    for (const room of ir!.elements.filter((e): e is RRoom => e.kind === "room")) {
      const d = netAreaDetail(room, netAreaBands(ir!.walls));
      const o = oracleNetArea(room, ir!.walls);
      expect(d.ok).toBe(true);
      if (!d.ok) continue;
      expect(Math.abs(d.covered - o.covered)).toBeLessThanOrEqual(o.bound);
      // The figure shipped before (an inset of the room's edges only) is outside the bound:
      // the oracle can tell a drum on the floor from no drum.
      if (room.id === "g_ne") expect(Math.abs(15.09e6 - (o.gross - o.covered))).toBeGreaterThan(10 * o.bound);
    }
  }, 30_000);
});

suite("net area — hand-checked rooms", () => {
  const R = "  room id=r at (0,0) size 4000x3000";

  it("a rectangle inside one wall all round: (w − t) × (h − t)", () => {
    const m = measure(plan(`  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n${R}`), "r");
    expect(m.mm2).toBe(3800 * 2800);
    expect(m.m2).toBe(10.64);
    expect(agrees(m)).toBe(true);
  });

  it("each wall takes ITS OWN half-thickness from the edge it runs on: 300 shell, 100 and 200 partitions", () => {
    const src = plan(
      [
        "  wall exterior thickness 300 { (0,4000) (0,0) (5000,0) }",
        "  wall partition thickness 100 { (5000,0) (5000,4000) }",
        "  wall partition thickness 200 { (0,4000) (5000,4000) }",
        "  room id=r at (0,0) size 5000x4000",
      ].join("\n"),
    );
    expect(measure(src, "r").mm2).toBe((5000 - 150 - 50) * (4000 - 150 - 100));
    expect(measure(src, "r").m2).toBe(18);
  });

  it("an edge with no wall loses nothing", () => {
    const m = measure(plan(`  wall exterior thickness 200 { (0,3000) (0,0) (4000,0) (4000,3000) }\n${R}`), "r");
    expect(m.mm2).toBe(3800 * 2900);
  });

  it("a room no wall touches nets its whole area", () => {
    const m = measure(plan(R), "r");
    expect(m.mm2).toBe(4000 * 3000);
    expect(m.m2).toBe(m.area_m2);
  });

  it("an L: the inside corner's joint is wall, not floor", () => {
    const src = plan(
      [
        "  wall exterior thickness 200 { (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000) close }",
        "  room id=r polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000)",
      ].join("\n"),
    );
    // The 5800 × 2800 bar and the 2800 × 3000 leg; the mitred joint fills the 100 × 100
    // square at the inside corner.
    const m = measure(src, "r");
    expect(m.mm2).toBe(5800 * 2800 + 2800 * 3000);
    expect(m.m2).toBe(24.64);
  });

  it("two rooms either side of a 100 partition each lose half of it", () => {
    const src = plan(
      [
        "  wall exterior thickness 200 { (0,0) (8000,0) (8000,3000) (0,3000) close }",
        "  wall partition thickness 100 { (4000,0) (4000,3000) }",
        R,
        "  room id=r2 at (4000,0) size 4000x3000",
      ].join("\n"),
    );
    expect(measure(src, "r").mm2).toBe((4000 - 100 - 50) * 2800);
    expect(measure(src, "r2").mm2).toBe((4000 - 50 - 100) * 2800);
  });

  it("a partition teeing into the room's edge from outside takes nothing past the edge's own wall", () => {
    const src = plan(
      [
        "  wall exterior thickness 200 { (0,0) (4000,0) }",
        "  wall partition thickness 100 { (2000,0) (2000,-3000) }",
        R,
      ].join("\n"),
    );
    // Its square cap (50 past (2000,0)) lies inside the shell's own band.
    expect(measure(src, "r").mm2).toBe(4000 * 2900);
  });

  it("a wall's free end stops on its last point", () => {
    const src = plan(
      `  wall exterior thickness 200 { (2000,0) (0,0) (0,3000) (6000,3000) (6000,0) }\n  room id=r at (0,0) size 6000x3000`,
    );
    // The north wall runs from x 0 to 2000 and is drawn to 2000: without it the
    // floor would be 5800 × 2900 from y 0; its band takes 1900 × 100 (x 100..2000, y 0..100).
    const m = measure(src, "r");
    expect(m.mm2).toBe(5800 * 2900 - 1900 * 100);
    expect(agrees(m)).toBe(true);
  });

  it("a wall across the room takes its whole band", () => {
    const src = plan(
      [
        "  wall exterior thickness 200 { (0,0) (8000,0) (8000,3000) (0,3000) close }",
        "  wall partition thickness 100 { (4000,0) (4000,3000) }",
        "  room id=r at (0,0) size 8000x3000",
      ].join("\n"),
    );
    expect(measure(src, "r").mm2).toBe(7800 * 2800 - 100 * 2800);
  });

  it("a wall whose centreline sits 50 inside the edge takes 150 off it, not 100", () => {
    const m = measure(plan(`  wall exterior thickness 200 { (0,50) (4000,50) }\n${R}`), "r");
    expect(m.mm2).toBe(4000 * (3000 - 150));
  });

  it("an oblique ring: a 3-4-5 triangle walled all round insets to a similar triangle", () => {
    const m = measure(
      plan(
        "  wall exterior thickness 200 { (0,0) (4000,0) (0,3000) close }\n  room id=r polygon (0,0) (4000,0) (0,3000)",
      ),
      "r",
    );
    // Inradius = area / semi-perimeter = 6e6 / 6000 = 1000; inset by 100 scales it by 0.9.
    expect(m.mm2).toBeCloseTo(6e6 * 0.81, 3);
    expect(m.m2).toBe(4.86);
    expect(agrees(m)).toBe(true);
  });

  it("a circle walled all round by one concentric arc wall: π(r − t/2)²", () => {
    const m = measure(
      plan(
        "  wall exterior thickness 200 { (8000,5000) arc (2000,5000) radius 3000 arc (8000,5000) radius 3000 }\n  room id=r circle at (5000,5000) radius 3000",
      ),
      "r",
    );
    expect(m.mm2).toBeCloseTo(Math.PI * 2900 * 2900, 3);
    expect(m.m2).toBe(26.42);
  });

  it("a circle walled half round: the walled half inset, the open half not, each end stopped on the radius", () => {
    const m = measure(
      plan(
        "  wall exterior thickness 200 { (8000,5000) arc (2000,5000) radius 3000 }\n  room id=r circle at (5000,5000) radius 3000",
      ),
      "r",
    );
    expect(m.mm2).toBeCloseTo((Math.PI * 2900 * 2900) / 2 + (Math.PI * 3000 * 3000) / 2, 3);
    expect(m.m2).toBe(27.35);
    expect(agrees(m)).toBe(true);
  });

  it("a straight wall tangent to a circle takes the circular segment its band covers", () => {
    const m = measure(
      plan("  wall exterior thickness 200 { (0,2000) (10000,2000) }\n  room id=r circle at (5000,5000) radius 3000"),
      "r",
    );
    // The band reaches y = 2100, 2900 from the centre: segment = R² acos(d/R) − d√(R² − d²).
    const seg = 9e6 * Math.acos(2900 / 3000) - 2900 * Math.sqrt(9e6 - 2900 * 2900);
    expect(m.mm2).toBeCloseTo(Math.PI * 9e6 - seg, 3);
    expect(agrees(m)).toBe(true);
  });

  it("an arc bulging INTO the room takes its whole band off the floor", () => {
    // `(3000,3000) arc (1000,3000) radius 1000` turns about (2000,3000) through the room
    // side (its midpoint is (2000,2000)): the half-annulus 900..1100 stands on the floor.
    const src = plan(
      `  wall exterior thickness 200 { (0,3000) (0,0) (4000,0) (4000,3000) (3000,3000) arc (1000,3000) radius 1000 (0,3000) }\n${R}`,
    );
    const m = measure(src, "r");
    expect(agrees(m)).toBe(true);
    expect(m.m2).toBe(10.23);
    // Before: 10.84, with the bulge's band left on the floor (the half-annulus alone is
    // ½π(1100² − 900²) = 0.63 m²).
    expect(10.84e6 - m.mm2).toBeGreaterThan((Math.PI * (1100 * 1100 - 900 * 900)) / 2 - 50_000);
  });
});

suite("net area — omitted, never approximated", () => {
  // 600 stub walls inside one room: 2,400 band edges, past the cap.
  const overCap = plan(
    [
      "  schedule rooms",
      "  for i in 0..600 {",
      "    wall partition thickness 10 { (i * 30 + 10, 100) (i * 30 + 10, 200) }",
      "  }",
      "  room id=big at (0,0) size 20000x1000",
      "  room id=small at (0,2000) size 2000x1000",
    ].join("\n"),
  );
  it("a room meeting more than MAX_NET_CURVES edges has no net area, and the plan no net total", () => {
    const src = overCap;
    const s = describePlan(src);
    expect(s.ok).toBe(true);
    const big = s.rooms.find((r) => r.id === "big")!;
    const small = s.rooms.find((r) => r.id === "small")!;
    expect("net_area_m2" in big).toBe(false);
    expect(small.net_area_m2).toBe(2);
    expect("net_floor_area_m2" in s.totals).toBe(false);
    // The schedule agrees: the row has no net, the table no net TOTAL, and the cell reads "-".
    expect(s.schedule!.map((r) => r.net_area_m2)).toEqual([undefined, 2]);
    const { ir } = resolvePlan(src);
    const big2 = ir!.elements.find((e): e is RRoom => e.kind === "room" && e.id === "big")!;
    expect(netAreaDetail(big2, netAreaBands(ir!.walls))).toMatchObject({ ok: false, reason: "too-many-edges" });
    expect(MAX_NET_CURVES).toBe(2000);
  });

  it.each([true, false])("marks the over-cap room in SVG and DXF (schedule: %s)", (schedule) => {
    const source = schedule ? overCap : overCap.replace("schedule rooms", "");
    const { svg, scene } = compile(source, { noCache: true });
    if (schedule) expect(svg).toContain(">-<");
    expect(toDxf(scene!).split("Room areas net of walls (* room outline)")).toHaveLength(2);
    expect(svg).toContain(">20.0 m²*</text>");
    expect(svg).toContain(">2.0 m²</text>");
    expect(svg.split("Room areas net of walls (* room outline)")).toHaveLength(2);
  });

  it("roomSchedule() without walls reports no net area at all, never one equal to area_m2", () => {
    const { ir } = resolvePlan(readFileSync(resolvePath("test/fixtures/schedule-sheet.arch"), "utf8"));
    const rooms = ir!.elements.filter((e): e is RRoom => e.kind === "room");
    const bare = roomSchedule(rooms);
    expect(bare.rows.every((r) => !("net_area_m2" in r))).toBe(true);
    expect("net_total_m2" in bare).toBe(false);
    const walled = roomSchedule(rooms, undefined, ir!.walls);
    expect(walled.rows.map((r) => r.net_area_m2)).toEqual([10.78, 7.98]);
    expect(walled.net_total_m2).toBe(18.76);
  });
});

/**
 * PS0.14: the boundary walk is charged as a COUNT before it runs (`MAX_NET_PROBE_WORK`), so a
 * room with hundreds of vertices crossed by hundreds of free-standing walls is refused, not
 * measured for a minute. The comb: S long partitions inside a 40 m box, a room whose T teeth
 * cross every one of them, and K tiny stubs outside it (the shape the PR #204 red-team found).
 */
function comb(S: number, T: number, K: number): string {
  const W = 40000;
  const H = 40000;
  const o = [`plan "comb" {`, `wall exterior thickness 200 { (0,0) (${W},0) (${W},${H}) (0,${H}) close }`];
  for (let i = 0; i < S; i++)
    o.push(`wall partition thickness 20 { (1000,${1000 + i * 300}) (${W - 1000},${1000 + i * 300}) }`);
  const p = (W - 4000) / T;
  const pts: Array<[number, number]> = [[1500, 400]];
  for (let t = 0; t < T; t++) {
    const x0 = Math.round(2000 + t * p);
    const x1 = Math.round(2000 + t * p + p / 2);
    pts.push([x0, 400], [x0, H - 500], [x1, H - 500], [x1, 400]);
  }
  pts.push([W - 1500, 400], [W - 1500, 300], [1500, 300]);
  o.push(`room id=comb polygon ${pts.map(([x, y]) => `(${x},${y})`).join(" ")} label "Comb" uses storage`);
  for (let k = 0; k < K; k++) {
    const x = -20000 - (k % 40) * 500;
    const y = Math.floor(k / 40) * 500;
    o.push(`wall partition thickness 20 { (${x},${y}) (${x + 300},${y}) }`);
  }
  o.push("}");
  return o.join("\n");
}

suite("net area — the probe walk is charged before it runs (PS0.14)", () => {
  // Measured when written. The count is what is pinned, never a time: on the tree before the
  // charge, `arch describe` took 2.8 s, 21 s and 41 s on these three.
  const COMBS = [
    { S: 60, T: 100, K: 400, work: 59_647_352 },
    { S: 100, T: 200, K: 600, work: 358_857_912 },
    { S: 125, T: 300, K: 800, work: 928_066_112 },
  ];
  for (const { S, T, K, work } of COMBS) {
    const src = comb(S, T, K);
    it(`comb ${S}/${T}/${K} is refused on its count (${work})`, () => {
      const { ir } = resolvePlan(src);
      const room = ir!.elements.find((e): e is RRoom => e.kind === "room" && e.id === "comb")!;
      const d = netAreaDetail(room, netAreaBands(ir!.walls));
      // Under the edge cap, so it is the walk's charge that refuses it, not MAX_NET_CURVES.
      expect(d.curves).toBeLessThanOrEqual(MAX_NET_CURVES);
      expect(d).toMatchObject({ ok: false, reason: "too-much-work", work });
      expect(work).toBeGreaterThan(MAX_NET_PROBE_WORK);
    });

    it(`describe() omits the net area and total for comb ${S}/${T}/${K}`, () => {
      const s = describePlan(src);
      expect(s.ok).toBe(true);
      expect("net_area_m2" in s.rooms.find((r) => r.id === "comb")!).toBe(false);
      expect("net_floor_area_m2" in s.totals).toBe(false);
    });
  }

  it("the corpus's largest ring (aquarium's 56-vertex concourse) is measured as before, far inside the cap", () => {
    const { ir } = resolvePlan(readFileSync(resolvePath("examples/aquarium.arch"), "utf8"));
    const room = ir!.elements.find((e): e is RRoom => e.kind === "room" && e.id === "concourse")!;
    expect(room.poly?.length).toBe(56);
    const d = netAreaDetail(room, netAreaBands(ir!.walls));
    expect(d).toMatchObject({ ok: true, work: 34_272 });
    expect(d.work! * 100).toBeLessThan(MAX_NET_PROBE_WORK);
    const row = describePlan(readFileSync(resolvePath("examples/aquarium.arch"), "utf8")).rooms.find(
      (r) => r.id === "concourse",
    )!;
    expect(row.net_area_m2).toBe(544.72);
    expect(row.area_m2).toBe(564.56);
  }, 60_000);

  it("the binned inside test is pointInPolygon, point for point, on degenerate rings", () => {
    // Small integer rings: collinear runs, horizontal edges, repeated vertices and spikes; the
    // queries include every vertex, every edge midpoint and a lattice through them all.
    const ring = fc.array(fc.record({ x: fc.integer({ min: -6, max: 6 }), y: fc.integer({ min: -6, max: 6 }) }), {
      minLength: 3,
      maxLength: 40,
    });
    fc.assert(
      fc.property(ring, fc.constantFrom(0, VERTEX_EPS, 0.5), (pts, tol) => {
        const test = polygonInsideTest(pts, tol);
        const qs: Array<[number, number]> = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i]!;
          const b = pts[(i + 1) % pts.length]!;
          qs.push([a.x, a.y], [(a.x + b.x) / 2, (a.y + b.y) / 2], [a.x + 1e-7, a.y - 1e-7]);
        }
        for (let x = -7; x <= 7; x += 0.5) for (let y = -7; y <= 7; y += 0.5) qs.push([x, y]);
        for (const [x, y] of qs) {
          if (test.inside(x, y) !== pointInPolygon(x, y, pts, tol)) return false;
        }
        return true;
      }),
      { numRuns: runs(300) },
    );
  });
});

suite("RM9.634: adjacent and coincident boundaries", () => {
  function detail(src: string, admit?: (units: number) => boolean) {
    const { ir } = resolvePlan(src);
    const room = ir!.elements.find((e): e is RRoom => e.kind === "room")!;
    return netAreaDetail(room, netAreaBands(ir!.walls), admit);
  }

  const straight = "room id=a at (0,0) size 4000x4000";
  const curved = "room id=a polygon (-2000,0) arc (2000,0) radius 2000 ccw (2000,-1000) (-2000,-1000)";

  it("keeps both sides of thin strips and half-annuli in either direction", () => {
    for (const depth of [0, 0.00005, 0.001, 0.01, 0.015, 0.016]) {
      const y = 4050 - depth;
      const r = 2050 - depth;
      for (const reverse of [false, true]) {
        const line = reverse ? `(4000,${y}) (0,${y})` : `(0,${y}) (4000,${y})`;
        const arc = reverse ? `(${r},0) arc (-${r},0) radius ${r} cw` : `(-${r},0) arc (${r},0) radius ${r} ccw`;
        const check = (room: string, path: string, covered: number, net: number) => {
          const src = plan(`schedule rooms\n${room}\nwall partition thickness 100 { ${path} }`);
          const d = detail(src);
          if (!d.ok) throw new Error(d.reason);
          expect(d.covered).toBeCloseTo(covered, 5);
          const s = describePlan(src);
          expect(s.ok).toBe(true);
          expect(s.rooms[0]!.net_area_m2).toBe(net);
          expect(s.schedule![0]!.net_area_m2).toBe(net);
          expect(s.totals.net_floor_area_m2).toBe(net);
        };
        check(straight, line, 4000 * depth, 16);
        check(curved, arc, (Math.PI * depth * (4000 - depth)) / 2, 10.28);
      }
    }
  });

  it("charges a reversed duplicate only once and keeps a contained room within the net union", () => {
    const band = "wall partition thickness 100";
    const src = plan(`${straight}
      ${band} { (0,4049.99) (4000,4049.99) }
      ${band} { (4000,4049.99) (0,4049.99) }
      room id=b at (1000,1000) size 2000x2000`);
    const d = detail(src);
    if (!d.ok) throw new Error(d.reason);
    expect(d.covered).toBeCloseTo(40, 5);
    const s = describePlan(src);
    expect(s.ok).toBe(true);
    expect(s.rooms.map((r) => r.net_area_m2)).toEqual([16, 4]);
    expect(s.totals.net_floor_area_m2).toBe(16);
  });

  it("counts one half-annulus when a second wall retraces its circle in reverse", () => {
    const src = plan(`${curved}
      wall partition thickness 100 { (-2049.99,0) arc (2049.99,0) radius 2049.99 ccw }
      wall partition thickness 100 { (2049.99,0) arc (-2049.99,0) radius 2049.99 cw }`);
    const d = detail(src);
    if (!d.ok) throw new Error(d.reason);
    expect(d.covered).toBeCloseTo((Math.PI * 0.01 * 3999.99) / 2, 5);
  });

  it("retains both net measurements where an arc meets a cap almost exactly at its endpoint", () => {
    for (const at of ["(0,0)", "(123450,67890)"]) {
      const s = describePlan(
        plan(`component u() {
        wall exterior thickness 200 { (0,0) (16000,0) (16000,12000) (0,12000) close }
        wall partition thickness 100 { (0,6000) arc (16000,6000) radius 9000 cw }
        room id=n polygon (0,0) (16000,0) (16000,6000) arc (0,6000) radius 9000 ccw
        room id=s polygon (0,6000) arc (16000,6000) radius 9000 cw (16000,12000) (0,12000)
      }
      place u() as g at ${at}`),
      );
      expect(s.ok).toBe(true);
      expect(s.rooms.map((r) => r.net_area_m2)).toEqual([36.57, 147.94]);
    }
  });

  const slant = (rise: number) => `room id=a polygon (0,0) (4000,${rise}) (4000,${4000 + rise}) (0,4000)
    wall partition thickness 100 { (0,3950) (4000,${3950 + rise}) }`;

  it("stays between adjacent faces at every quarter turn and reflection", () => {
    for (const rise of [0, 2, 4, 8, 9]) {
      for (const angle of [0, 90, 180, 270]) {
        for (const mirror of ["", " mirror x"]) {
          const src = plan(`schedule rooms
            component c() { ${slant(rise)} }
            place c() as g at (0,0) rotate ${angle}${mirror}`);
          const d = detail(src);
          if (!d.ok) throw new Error(d.reason);
          expect(d.covered).toBeLessThanOrEqual(100 * Math.hypot(4000, rise));
          if (rise === 4) expect(d.covered).toBeCloseTo(399997.600001, 4);
          const s = describePlan(src);
          expect(s.ok).toBe(true);
          expect(s.rooms[0]!.net_area_m2).toBe(15.6);
          expect(s.schedule![0]!.net_area_m2).toBe(15.6);
          expect(s.totals.net_floor_area_m2).toBe(15.6);
        }
      }
    }
  });

  it("keeps a sloping T and a tangent circle in every orientation, near and far", () => {
    const junction = `room id=a polygon (0,0) (4000,2000) (2500,5000) (-1500,3000)
      wall exterior thickness 100 { (-2000,-1000) (6000,3000) }
      wall partition thickness 100 { (2000,1000) (1250,2500) }`;
    const tangent = `room id=r circle at (0,0) radius 2000.7
      wall exterior thickness 100 { (2050.7,-3000) (2050.7,3000) }`;
    // The T takes a half exterior strip and the partition beyond it.
    const deduction = 50 * Math.hypot(4000, 2000) + 100 * (Math.hypot(750, 1500) - 50);
    for (const [body, expected, covered] of [
      [junction, 14.61, deduction],
      [tangent, 12.58, 0],
    ] as const) {
      for (const t of [0, 10_000_000, -33_000_000, 33_000_000]) {
        for (const angle of [0, 90, 180, 270]) {
          for (const mirror of ["", " mirror x"]) {
            const src = plan(`schedule rooms
              component u() { ${body} }
              place u() as g at (${t},${t}) rotate ${angle}${mirror}`);
            const d = detail(src);
            if (!d.ok) throw new Error(d.reason);
            expect(d.covered).toBeCloseTo(covered, 3);
            const s = describePlan(src);
            expect(s.ok).toBe(true);
            expect(s.rooms[0]!.net_area_m2).toBe(expected);
            expect(s.schedule![0]!.net_area_m2).toBe(expected);
            expect(s.totals.net_floor_area_m2).toBe(expected);
          }
        }
      }
    }
  });

  it("closes the outline where an arc ends a hair short of the foot of its tangent", () => {
    // The arc is trimmed to the end of the wall at x -960 and touches its face there: written to
    // rounded points, it ends 0.000017 mm short of the foot.
    for (const sx of [1, -1]) {
      for (const reversed of [false, true]) {
        const at = (x: number, y: number) => `(${sx * x},${y})`;
        const wall = (a: string, b: string) =>
          `wall partition thickness 100 { ${reversed ? `${b} ${a}` : `${a} ${b}`} }`;
        const [a, b] = [at(-437.5, 4489.922), at(-960, 4110)];
        const [on, back] = sx === 1 ? ["ccw", "cw"] : ["cw", "ccw"];
        const curve = reversed
          ? `${b} arc ${a} radius 399.375 ${back} major`
          : `${a} arc ${b} radius 399.375 ${on} major`;
        const m = measure(
          plan(`${wall(at(-437.5, 8770), a)}
        ${wall(b, at(-960, -640))}
        wall partition thickness 100 { ${curve} }
        room id=r polygon ${b} ${at(-960, -640)} ${at(-4000, -640)} ${at(-4000, 8770)} ${at(-437.5, 8770)} ${a} arc ${b} radius 399.375 ${on} major`),
          "r",
        );
        expect(m.m2).toBe(30.83);
        // One orientation meets the grid oracle, which measures for about a second.
        if (sx === 1 && !reversed) expect(agrees(m)).toBe(true);
      }
    }
  }, 30_000);

  it("distinguishes a tangent from a real circular segment", () => {
    const r = 2000.7;
    for (const depth of [-1, 0, 0.001, 10]) {
      const x = r + 50 - depth;
      const d = detail(
        plan(`room id=r circle at (0,0) radius ${r}
        wall exterior thickness 100 { (${x},-3000) (${x},3000) }`),
      );
      if (!d.ok) throw new Error(d.reason);
      const h = r - depth;
      expect(d.covered).toBeCloseTo(depth <= 0 ? 0 : r * r * Math.acos(h / r) - h * Math.sqrt(r * r - h * h), 5);
    }
  });

  it("keeps the reading when a wall extends a few ulps outside the room", () => {
    const t = 33_000_000;
    for (const [x, expected] of [
      [t + 1000, 15.8],
      [t + 4050, 16],
    ] as const) {
      const s = describePlan(
        plan(`schedule rooms
        room id=a at (${t},${t}) size 4000x4000
        wall partition thickness 100 { (${x},${t - 1.1e-8}) (${x},${t + 2000}) }`),
      );
      expect(s.ok).toBe(true);
      expect(s.rooms[0]!.net_area_m2).toBe(expected);
      expect(s.totals.net_floor_area_m2).toBe(expected);
    }
  });

  it("measures a strip when both tiny offsets are representable", () => {
    const src = plan(`schedule rooms\n${straight}
      wall partition thickness 100 { (0,4049.999999985) (4000,4049.999999985) }`);
    const d = detail(src);
    if (!d.ok) throw new Error(d.reason);
    expect(d.covered).toBeCloseTo(4000 * 1.5e-8, 8);
    const s = describePlan(src);
    expect(s.ok).toBe(true);
    expect(s.rooms[0]!.net_area_m2).toBe(16);
    expect(s.schedule![0]!.net_area_m2).toBe(16);
    expect(s.totals.net_floor_area_m2).toBe(16);
  });

  it("retains the cut near the end of a long oblique wall and closes the integral", () => {
    // The entire band covers only about 100,000 mm². Counting both long edges
    // in the same direction would still pass a range test on a 2,200 m² room.
    const src = plan(`room id=a polygon (33000000,10000) (33200000,10000.1) (33200000,21000.1) (33000000,21000)
      wall partition thickness 0.5 { (33000000,20999.75) (33200000,20999.85) }`);
    const d = detail(src);
    if (!d.ok) throw new Error(d.reason);
    expect(d.covered).toBeCloseTo(100_000, 5);
    expect(describePlan(src).totals.net_floor_area_m2).toBe(2199.9);
  });

  function stamps(slopes: number, diagonals: number) {
    const copies = Array.from(
      { length: slopes + diagonals },
      (_, i) => `place ${i < slopes ? "u" : "v"}() as c${i} at (${(i % 20) * 5000},${Math.floor(i / 20) * 5000})`,
    );
    const src = plan(`component u() { ${slant(4)} }
      component v() { ${straight} wall partition thickness 100 { (0,0) (4000,4000) } }
      ${copies.join("\n")}`);
    const { scene } = compile(src);
    return scene!.nodes.flatMap(({ layer, prim }) =>
      layer === "labels" && prim.t === "text" && prim.value.includes("m²") ? [prim.value] : [],
    );
  }

  it("keeps all 340 unscheduled net stamps while charging extra probes separately", () => {
    expect(stamps(340, 0)).toEqual(Array.from({ length: 340 }, () => "15.6 m²"));
  });

  it("avoids charging endpoint noise with five stamp units to spare", () => {
    // 678 setup + 339 × 683 scans + 3 × 284 sloping + 336 × 348 diagonal = 349,995.
    const labels = stamps(3, 336);
    expect(labels).toHaveLength(339);
    expect(labels.filter((v) => v === "15.6 m²")).toHaveLength(3);
    expect(labels.filter((v) => v === "15.4 m²")).toHaveLength(336);
  });

  it("keeps an arc-edged room on the correct side of a tie after translation", () => {
    for (const t of [0, 33_000_000, -33_000_000]) {
      for (const [h, expected] of [
        [652.3009, 1.04],
        [652.30092, 1.05],
      ] as const) {
        const src = plan(`schedule rooms
          room id=a polygon (${t},${t}) arc (${t + 1000},${t}) radius 500 cw
            (${t + 1000},${t + h}) (${t},${t + h})`);
        expect(detail(src).gross).toBeCloseTo(1000 * h + Math.PI * 125_000, 4);
        const s = describePlan(src);
        expect(s.ok).toBe(true);
        expect(s.rooms[0]).toMatchObject({ area_m2: expected, net_area_m2: expected });
        expect(s.schedule![0]!.net_area_m2).toBe(expected);
        expect(s.totals.net_floor_area_m2).toBe(expected);
      }
    }
  });

  const paired = (both: boolean) =>
    plan(`schedule rooms
    room id=a polygon (10000000,10000000.1) (10004000,10000000.1) (10004000,10004000.3) (10000000,10004000.3)
    ${both ? "wall exterior thickness 100.6 { (9999000,9999949.8) (10005000,9999949.8) }" : ""}
    wall exterior thickness 100.6 { (9999000,10004050.6) (10005000,10004050.6) }
    ${both ? "wall partition thickness 100 { (10000000,9999870.1) (10004000,10000030.1) }" : ""}
    wall partition thickness 100 { (10000000,10004130.3) (10004000,10003970.3) }`);

  function expectNet(src: string, expected: number) {
    const s = describePlan(src);
    expect(s.ok).toBe(true);
    expect(s.rooms[0]!.net_area_m2).toBe(expected);
    expect(s.schedule![0]!.net_area_m2).toBe(expected);
    expect(s.totals.net_floor_area_m2).toBe(expected);
  }

  it("cuts each shared support once even when opposite double counts would close", () => {
    // Each inclined face cuts a triangle of height h and base h / 0.04.
    const h = 30 + 50 * Math.hypot(1, 0.04);
    for (const both of [false, true]) {
      const src = paired(both);
      const d = detail(src);
      if (!d.ok) throw new Error(d.reason);
      expect(d.covered).toBeCloseTo(((both ? 2 : 1) * h * h) / 0.08, 4);
      expectNet(src, both ? 15.84 : 15.92);
    }
  });

  it("charges the shared split before rebuilding even the first list", () => {
    const charges: number[] = [];
    const d = detail(paired(true), (n) => charges.push(n) < 2);
    // 20 original curves, scan 20, keep 18 and test 153 pairs.
    expect(charges).toEqual([190, 191]);
    expect(d).toMatchObject({ ok: false, reason: "plan-budget" });
  });

  it("keeps a tangent between a circular room and an arc with a slightly displaced centre", () => {
    const src = plan(`schedule rooms
      room id=r circle at (10000000,10000000) radius 2000.5
      wall partition thickness 100 { (10005360.3,10002230.4) arc (10000640.3,10005770.4) radius 2950 ccw }`);
    expect(detail(src)).toMatchObject({ ok: true, covered: 0 });
    expectNet(src, 12.57);
  });

  it("keeps the cuts of a 0.1 degree crossing, a paired T and four circular lenses", () => {
    // Seed 63402. Decimal half-plane clipping with inclusion-exclusion gives
    // 4715000.688749 and 14129632.039052 mm². Circular segments give 11933680.100857 mm².
    expectNet(
      plan(`schedule rooms
      room id=a polygon (10000000,10000000.1) (10001178.7,10000000.1) (10001178.7,10004000.3) (10000000,10004000.3)
      wall partition thickness 100.6 { (9999000,9999949.8) (10002178.7,9999949.8) }
      wall partition thickness 80 { (9999000,9999956.647174983269296) (10002178.7,9999962.195058709258096) }`),
      4.72,
    );
    expectNet(
      plan(`schedule rooms
      room id=a polygon (33000000,33000000.9) (33004000,33000000.9) (33004000,33003824.7) (33000000,33003824.7)
      wall partition thickness 100.6 { (32999000,33003875) (33005000,33003875) }
      wall partition thickness 112.2 { (32999000,33004041.793597006) (33005000,33003558.812805988) }
      wall partition thickness 100.6 { (32999000,32999950.6) (33005000,32999950.6) }
      wall partition thickness 112.2 { (32999000,32999703.309604491) (33005000,33000186.290395509) }
      wall partition thickness 156.8 { (32999000,33001912.8) (33005000,33001912.8) }
      wall partition thickness 74.2 { (33001600,33001912.8) (33001600,33004624.7) }`),
      14.13,
    );
    expectNet(
      plan(`schedule rooms
      room id=a circle at (10000000,10000000) radius 2000.5
      wall partition thickness 100 { (10005360.3,10002230.4) arc (10000640.3,10005770.4) radius 2950 ccw }
      wall partition thickness 100 { (9997769.6,10005360.3) arc (9994229.6,10000640.3) radius 2950 ccw }
      wall partition thickness 100 { (9994645.7,9997777.6) arc (9999365.7,9994237.6) radius 2950 ccw }
      wall partition thickness 100 { (10002230.3992,9994639.7006) arc (10005770.3992,9999359.7006) radius 2950 ccw }
      wall partition thickness 80 { (9997499.5,9999800) (10002500.5,9999800) }
      wall partition thickness 80 { (9997499.5,10000200) (10002500.5,10000200) }`),
      11.93,
    );
  });

  function expectRefusal(body: string) {
    const src = plan(`schedule rooms\n${body}`);
    expect(detail(src)).toMatchObject({ ok: false, reason: "inconsistent" });
    const s = describePlan(src);
    expect(s.ok).toBe(true);
    expect(s.rooms[0]).not.toHaveProperty("net_area_m2");
    expect(s.schedule![0]).not.toHaveProperty("net_area_m2");
    expect(s.totals).not.toHaveProperty("net_floor_area_m2");
  }

  it("rejects a non-closing boundary with an otherwise plausible in-range integral", () => {
    // Displacement 500 mm, zero uncertainty. Without the closure guard this reports 311 m².
    expectRefusal(`room id=a at (10000000,10000000) size 80000x4000
      wall partition thickness 100 { (9999500,10003950.000000011) (10080500,10003949.99999998) }`);
  });

  it("rejects a closed boundary whose unresolved pieces could change the printed area", () => {
    // Zero displacement. The 2750000 mm² uncertainty crosses the rounding boundary.
    expectRefusal(`room id=a at (33000000,33000000) size 4000x4000
      wall partition thickness 100 { (32999500,33003949.99999999) (33004500,33003950.00000002) }`);
  });

  it("includes the shared split in the room cap before allocating neighbour lists", () => {
    // One repeated stub and one fractional thickness require a shared split at 2000 curves.
    function combAtLimit(crossings: number) {
      const rows = Array.from({ length: 498 }, (_, i) => {
        const x = 1000 + 190 * (i === 496 ? 495 : i);
        const [a, b] = i < crossings ? [1000, 3000] : i === 145 ? [-300, 300] : [5000, 5500];
        return `wall partition thickness ${i === 497 ? "10.0001" : "10"} { (${x},${a}) (${x},${b}) }`;
      });
      return detail(
        plan(`room id=r at (0,0) size 100000x100000
        wall partition thickness 10 { (500,2000) (99500,2000) }
        ${rows.join("\n")}`),
      );
    }
    expect(combAtLimit(145)).toMatchObject({ ok: true, work: 15_807_344, edgeWork: 4_173_178 });
    expect(combAtLimit(146)).toMatchObject({
      ok: false,
      reason: "too-much-work",
      work: 15_827_328,
      edgeWork: 4_175_528,
    });
  });

  it("offers the additional work before the walk and omits the reading on refusal", () => {
    const charges: number[] = [];
    const d = detail(plan(slant(4)), (n) => charges.push(n) < 2);
    // 16 pieces × two inside tests of cost 8. The extra 144 covers 28 pairs,
    // 8 lists, 30 entries, 62 visits across the pieces and 16 interval checks.
    expect(charges).toEqual([28, 400]);
    expect(d).toMatchObject({ ok: false, reason: "plan-budget", work: 256, edgeWork: 144 });
  });
});
