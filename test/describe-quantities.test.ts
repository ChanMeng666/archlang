/**
 * `describe --facts quantities` and `arch takeoff` (preview-and-remodel B4, D9): geometric
 * quantities, held to figures computed BY HAND from the source coordinates, not copied from a run.
 *
 * The rule each figure follows is `docs/analysis.md` § Quantities. In short: a wall's band is its
 * centreline ± half its thickness, stopped on its last point at a free end and mitred at a joint of one run;
 * `length_face_mm` is the outline of the union of every band on the storey (both sides, exposed
 * caps, nothing inside another wall's solid), credited to the wall whose band edge it lies on;
 * `perimeter_net_mm` is the outline of the room less every band.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { curvesOfLoop, netAreaBands, netAreaDetail } from "../src/analyze/net-area.js";
import { MAX_FACE_CURVES } from "../src/analyze/quantities.js";
import { edgeEnd, edgeStart, loopArea, PointInterner, wallBand } from "../src/geometry/band.js";
import { describe, takeoffCsv, type QuantityFacts, type RRoom, type SceneSummary } from "../src/index.js";
import { EXAMPLE_FILES, EXAMPLES_WORLD, SHIPPED_EXAMPLES } from "./helpers/d4-oracle.js";
import { runArch } from "./helpers/cli.js";

const src = (name: string): string => readFileSync(`examples/${name}`, "utf8");
const quantities = (name: string, wastePct?: number): SceneSummary =>
  describe(src(name), { facts: ["quantities"], ...(wastePct !== undefined ? { wastePct } : {}) });

/**
 * `examples/laneway-house.arch`, by hand.
 *
 * Walls (each a separate statement, so every end is a free, square-capped end):
 *   w_lane   exterior 200  (0,0)→(7500,0)       band x −100..7600, y −100..100
 *   w_east   exterior 200  (7500,0)→(7500,6500) band x 7400..7600, y −100..6600
 *   w_garden exterior 200  (0,6500)→(7500,6500) band x −100..7600, y 6400..6600
 *   w_west   exterior 200  (0,0)→(0,6500)       band x −100..100,  y −100..6600
 *   w_hall   partition 100 (4200,0)→(4200,6500) band x 4150..4250, y −50..6550
 *   w_bath   partition 100 (4200,2500)→(7500,2500) band x 4150..7550, y 2450..2550
 * Centreline: exterior 7500 + 6500 + 7500 + 6500 = 28000; partition 6500 + 3300 = 9800.
 *
 * The solid's outline is one outer rectangle and three holes (the partitions' caps end inside
 * the exterior bands and inside w_hall, so no cap is exposed):
 *   outer     x −100..7600, y −100..6600: 2·(7700 + 6700) = 28800, all exterior
 *   r_live    x 100..4150,  y 100..6400:  2·(4050 + 6300) = 20700
 *             = exterior 4050 (lane) + 6300 (west) + 4050 (garden) = 14400, partition 6300 (hall)
 *   r_bath    x 4250..7400, y 100..2450:  2·(3150 + 2350) = 11000
 *             = exterior 3150 (lane) + 2350 (east) = 5500, partition 3150 (bath) + 2350 (hall) = 5500
 *   r_bed     x 4250..7400, y 2550..6400: 2·(3150 + 3850) = 14000
 *             = exterior 3850 (east) + 3150 (garden) = 7000, partition 3150 (bath) + 3850 (hall) = 7000
 * Face: exterior 28800 + 14400 + 5500 + 7000 = 55700; partition 6300 + 5500 + 7000 = 18800
 * (sum 74500 = 28800 + 20700 + 11000 + 14000).
 *
 * Rooms (the strip stacks r_bath 3300×2500 at (4200,0) and r_bed 3300×4000 at (4200,2500)):
 *   r_live 4200×6500: centreline 2·(4200 + 6500) = 21400; net = the hole above, 20700;
 *          net area 4.05 × 6.30 = 25.515 → 25.52
 *   r_bath 3300×2500: 2·(3300 + 2500) = 11600; net 11000; 3.15 × 2.35 = 7.4025 → 7.40
 *   r_bed  3300×4000: 2·(3300 + 4000) = 14600; net 14000; 3.15 × 3.85 = 12.1275 → 12.13
 * Net floor 25.52 + 7.40 + 12.13 = 45.05; with --waste 10: 4505 × 110 / 100 = 4955.5 → 49.56.
 * Doors: d_front hinged 900, d_garden sliding 1800, d_bed hinged 800, d_bath pocket 800.
 * Windows: 1200, 1000, 1600, 600. No `height` clause, so no face area.
 */
const LANEWAY: QuantityFacts = {
  walls: [
    { category: "exterior", count: 4, length_centreline_mm: 28000, length_face_mm: 55700 },
    { category: "partition", count: 2, length_centreline_mm: 9800, length_face_mm: 18800 },
  ],
  rooms: [
    { id: "r_live", perimeter_centreline_mm: 21400, perimeter_net_mm: 20700, area_net_m2: 25.52 },
    { id: "r_bath", perimeter_centreline_mm: 11600, perimeter_net_mm: 11000, area_net_m2: 7.4 },
    { id: "r_bed", perimeter_centreline_mm: 14600, perimeter_net_mm: 14000, area_net_m2: 12.13 },
  ],
  floor_area_net_m2: 45.05,
  waste_pct: 10,
  floor_area_with_waste_m2: 49.56,
  doors: [
    { kind: "hinged", width_mm: 800, count: 1 },
    { kind: "hinged", width_mm: 900, count: 1 },
    { kind: "pocket", width_mm: 800, count: 1 },
    { kind: "sliding", width_mm: 1800, count: 1 },
  ],
  windows: [
    { width_mm: 600, count: 1 },
    { width_mm: 1000, count: 1 },
    { width_mm: 1200, count: 1 },
    { width_mm: 1600, count: 1 },
  ],
};

suite("quantities: hand-computed figures on three corpus plans", () => {
  it("laneway-house matches the hand-computed table", () => {
    expect(quantities("laneway-house.arch", 10).quantities).toEqual(LANEWAY);
  });

  it("one-room: a closed, mitred ring", () => {
    // shell exterior 200, (0,0)(5000,0)(5000,4000)(0,4000) close: centreline 2·(5000 + 4000) = 18000.
    // Mitred ring: outer face 2·(5200 + 4200) = 18800, inner 2·(4800 + 3800) = 17200; 36000.
    // r_main 5000×4000: centreline 18000; net x 100..4900, y 100..3900: 17200; 4.8 × 3.8 = 18.24.
    expect(quantities("one-room.arch").quantities).toEqual({
      walls: [{ category: "exterior", count: 1, length_centreline_mm: 18000, length_face_mm: 36000 }],
      rooms: [{ id: "r_main", perimeter_centreline_mm: 18000, perimeter_net_mm: 17200, area_net_m2: 18.24 }],
      floor_area_net_m2: 18.24,
      doors: [{ kind: "hinged", width_mm: 900, count: 1 }],
      windows: [{ width_mm: 1500, count: 1 }],
    });
  });

  it("two-storey: per level, with face areas because the plan authors heights", () => {
    const s = quantities("two-storey.arch");
    const [l1, l2] = s.levels!;
    // The top-level block is the lowest storey's, as every top-level fact is.
    expect(s.quantities).toEqual(l1!.quantities);
    // Level 1 (height 2700). shell 8000×7000 ring t200: centreline 30000. hall_w x=2200 (7000)
    // and kitchen_w y=3600 from x 2200 to 8000 (5800): partition centreline 12800.
    // Outline: outer 2·(8200 + 7200) = 30800 (exterior); holes, inner faces x 100..7900, y 100..6900:
    //   hall    x 100..2150, y 100..6900:   exterior 2050 + 6800 + 2050 = 10900, partition 6800
    //   living  x 2250..7900, y 100..3550:  exterior 5650 + 3450 = 9100, partition 5650 + 3450 = 9100
    //   kitchen x 2250..7900, y 3650..6900: exterior 3250 + 5650 = 8900, partition 5650 + 3250 = 8900
    // Face: exterior 30800 + 10900 + 9100 + 8900 = 59700; partition 6800 + 9100 + 8900 = 24800.
    // Face area: 59700 × 2700 = 161.19 m²; 24800 × 2700 = 66.96 m².
    expect(l1!.quantities!.walls).toEqual([
      {
        category: "exterior",
        count: 1,
        length_centreline_mm: 30000,
        length_face_mm: 59700,
        face_area_before_openings_m2: 161.19,
      },
      {
        category: "partition",
        count: 2,
        length_centreline_mm: 12800,
        length_face_mm: 24800,
        face_area_before_openings_m2: 66.96,
      },
    ]);
    // Rooms: hall 2200×7000 → 18400, net 2·(2050 + 6800) = 17700, 2.05 × 6.8 = 13.94;
    // living 5800×3600 → 18800, net 2·(5650 + 3450) = 18200, 5.65 × 3.45 = 19.4925 → 19.49;
    // kitchen 5800×3400 → 18400, net 2·(5650 + 3250) = 17800, 5.65 × 3.25 = 18.3625 → 18.36.
    expect(l1!.quantities!.rooms).toEqual([
      { id: "hall", perimeter_centreline_mm: 18400, perimeter_net_mm: 17700, area_net_m2: 13.94 },
      { id: "living", perimeter_centreline_mm: 18800, perimeter_net_mm: 18200, area_net_m2: 19.49 },
      { id: "kitchen", perimeter_centreline_mm: 18400, perimeter_net_mm: 17800, area_net_m2: 18.36 },
    ]);
    expect(l1!.quantities!.floor_area_net_m2).toBe(51.79); // 13.94 + 19.49 + 18.36
    // Level 2 (height 3000). Partitions hall_w 7000 + bath_w 2200 + bed_w 5800 = 15000.
    // Holes: landing x 100..2150, y 100..4850 (exterior 2050 + 4750, partition 4750 + 2050);
    // bath y 4950..6900 (exterior 1950 + 2050, partition 2050 + 1950); bed1 as living, bed2 as
    // kitchen. Exterior 30800 + 6800 + 4000 + 9100 + 8900 = 59600; partition 6800 + 4000 + 9100
    // + 8900 = 28800. Face area 59600 × 3000 = 178.8; 28800 × 3000 = 86.4.
    expect(l2!.quantities!.walls).toEqual([
      {
        category: "exterior",
        count: 1,
        length_centreline_mm: 30000,
        length_face_mm: 59600,
        face_area_before_openings_m2: 178.8,
      },
      {
        category: "partition",
        count: 3,
        length_centreline_mm: 15000,
        length_face_mm: 28800,
        face_area_before_openings_m2: 86.4,
      },
    ]);
    // landing 2·(2050 + 4750) = 13600, 2.05 × 4.75 = 9.7375 → 9.74; bath 2·(2050 + 1950) = 8000,
    // 2.05 × 1.95 = 3.9975 → 4.00.
    expect(l2!.quantities!.rooms.slice(0, 2)).toEqual([
      { id: "landing", perimeter_centreline_mm: 14200, perimeter_net_mm: 13600, area_net_m2: 9.74 },
      { id: "bath", perimeter_centreline_mm: 8600, perimeter_net_mm: 8000, area_net_m2: 4 },
    ]);
    expect(l2!.quantities!.doors).toEqual([
      { kind: "hinged", width_mm: 800, count: 1 },
      { kind: "hinged", width_mm: 900, count: 2 },
    ]);
    expect(l2!.quantities!.windows.map((w) => w.width_mm)).toEqual([600, 1200, 1500]);
  });
});

suite("quantities: the documented T-joint (docs/analysis.md § Quantities)", () => {
  it("a partition's faces stop at the exterior wall's inner face", () => {
    const s = describe(
      `plan "T" {
      units mm
      wall exterior  thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      wall partition thickness 100 { (3000,0) (3000,4000) }
    }`,
      { facts: ["quantities"] },
    );
    // Outer 2·(6200 + 4200) = 20800; two holes 2·(2850 + 3800) = 13300 each; the partition owns
    // its two faces 2·3800 = 7600, the exterior the rest: 20800 + 26600 − 7600 = 39800.
    expect(s.quantities!.walls).toEqual([
      { category: "exterior", count: 1, length_centreline_mm: 20000, length_face_mm: 39800 },
      { category: "partition", count: 1, length_centreline_mm: 4000, length_face_mm: 7600 },
    ]);
  });
});

suite("quantities: the opt-in path and its parameters", () => {
  it("rounds the waste total up at half a hundredth, including after a turn and reflection", () => {
    // 8750 * 10532 / 10000 = 9215.5 hundredths. The two lower rates miss
    // the tie by 1.75 and 0.875 millionths of a square metre respectively.
    for (const turn of ["", "rotate 90 mirror x"]) {
      const source = `plan "Test" {
        component bay() { room id=r at (0,0) size 10000x8750 }
        place bay() as a at (0,0) ${turn}
      }`;
      for (const [wastePct, total] of [
        [5.32, 92.16],
        [5.319998, 92.15],
        [5.319999, 92.16],
        [5.320002, 92.16],
      ] as const) {
        const summary = describe(source, { facts: ["quantities"], wastePct });
        expect(summary.ok).toBe(true);
        expect(summary.quantities).toMatchObject({ floor_area_net_m2: 87.5, floor_area_with_waste_m2: total });
        expect(takeoffCsv(summary)).toContain(`,floor_area_with_waste_m2,${total}\n`);
      }
    }
  });

  it("no waste figure unless a waste percentage is passed", () => {
    const q = quantities("laneway-house.arch").quantities!;
    expect("waste_pct" in q).toBe(false);
    expect("floor_area_with_waste_m2" in q).toBe(false);
    expect(quantities("laneway-house.arch", 0).quantities!.floor_area_with_waste_m2).toBe(45.05);
  });

  it("a waste percentage outside 0..100 is a caller's error", () => {
    for (const bad of [-1, 101, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => describe(src("one-room.arch"), { facts: ["quantities"], wastePct: bad })).toThrow(RangeError);
  });

  it.each(SHIPPED_EXAMPLES)(
    "%s: only the quantities key is added, and it agrees with the summary",
    (rel) => {
      const source = EXAMPLE_FILES[rel]!;
      const plain = describe(source, { world: EXAMPLES_WORLD });
      const withQ = describe(source, { world: EXAMPLES_WORLD, facts: ["quantities"], wastePct: 7.5 });
      // Drop the key in place, so every other key keeps its order.
      const drop = (o: object): Record<string, unknown> =>
        Object.fromEntries(Object.entries(o).filter(([k]) => k !== "quantities"));
      const strip = (s: SceneSummary): unknown => {
        const top = drop(s);
        if (s.levels) top.levels = s.levels.map(drop);
        return top;
      };
      expect(JSON.stringify(strip(withQ))).toBe(JSON.stringify(plain));
      if (!withQ.ok) return;
      for (const st of [withQ, ...(withQ.levels ?? [])]) {
        const q = st.quantities!;
        // The corpus never omits a face length or a net perimeter.
        expect(q.faces_omitted).toBeUndefined();
        for (const w of q.walls) expect(w.length_face_mm).toBeTypeOf("number");
        for (const r of q.rooms) expect(r.perimeter_net_mm).toBeTypeOf("number");
        // The same rooms and net areas `rooms[]` and `totals` report.
        expect(q.rooms.map((r) => r.id)).toEqual(st.rooms.map((r) => r.id));
        expect(q.rooms.map((r) => r.area_net_m2)).toEqual(st.rooms.map((r) => r.net_area_m2));
        expect(q.floor_area_net_m2).toBe(st.totals.net_floor_area_m2);
        // Counts agree with the lists.
        expect(q.doors.reduce((n, d) => n + d.count, 0)).toBe(st.doors.length);
        expect(q.windows.reduce((n, w) => n + w.count, 0)).toBe(st.windows.length);
        // Face area appears exactly when heights are reported.
        for (const w of q.walls) expect(w.face_area_before_openings_m2 !== undefined).toBe(st.heights !== undefined);
      }
    },
    30_000,
  );

  it("no field anywhere is named cost, stud or code", () => {
    const keys = new Set<string>();
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object")
        for (const [k, x] of Object.entries(v)) {
          keys.add(k);
          walk(x);
        }
    };
    for (const rel of SHIPPED_EXAMPLES) {
      const s = describe(EXAMPLE_FILES[rel]!, { world: EXAMPLES_WORLD, facts: ["quantities"], wastePct: 5 });
      walk(s.quantities);
      for (const l of s.levels ?? []) walk(l.quantities);
    }
    expect(keys.size).toBeGreaterThan(10);
    for (const k of keys) expect(k).not.toMatch(/cost|stud|code/i);
  }, 30_000);

  it("the corpus's largest storey reads under a tenth of MAX_FACE_CURVES", () => {
    let most = 0;
    for (const rel of SHIPPED_EXAMPLES) {
      const { ir, levels } = resolvePlan(EXAMPLE_FILES[rel]!, { world: EXAMPLES_WORLD });
      if (!ir) continue;
      for (const st of levels.length > 0 ? levels.map((l) => l.ir) : [ir]) {
        const intern = new PointInterner();
        const n = st.walls.reduce((m, w) => m + wallBand(w, intern).reduce((k, l) => k + curvesOfLoop(l).length, 0), 0);
        most = Math.max(most, n);
      }
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(MAX_FACE_CURVES / 10);
  });
});

function cli(args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return runArch(args);
}

suite("arch takeoff", () => {
  it("lists the removed 8 m partition only in takeoff, leaving the standing walls and net floor alone", async () => {
    const partition = "wall partition thickness 100 status demolish { (4500,0) (4500,8000) }";
    const input = `plan "Remodel" {
      wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }
      ${partition}
      room id=r_bed at (0,0) size 4500x8000 label "Bedroom"
      room id=r_live at (4500,0) size 7500x8000 label "Living"
    }`;
    const kept = describe(input.replace(partition, ""), { facts: ["quantities"] }).quantities!;
    expect(describe(input, { facts: ["quantities"] }).quantities).toEqual(kept);
    const md = await runArch(["takeoff", "-"], { input });
    expect(md.status).toBe(0);
    expect(md.stdout).toContain("| category | count | length_centreline_mm | length_face_mm | status |");
    expect(md.stdout).toContain("| partition | 1 | 8000 |  | demolish |");
    const json = await runArch(["takeoff", "-", "--json"], { input });
    const q = JSON.parse(json.stdout).quantities;
    expect(q.walls).toEqual([
      { ...kept.walls[0], status: "existing" },
      { category: "partition", status: "demolish", count: 1, length_centreline_mm: 8000 },
    ]);
    expect(q.floor_area_net_m2).toBe(kept.floor_area_net_m2);
    const csv = await runArch(["takeoff", "-", "--format", "csv"], { input });
    expect(csv.stdout.split("\n")[0]).toBe("level,section,item,width_mm,field,value,status");
    expect(csv.stdout).toContain(",walls,partition,,length_centreline_mm,8000,demolish\n");
    expect(csv.stdout).not.toMatch(/,length_face_mm,[^,]*,demolish$/m);
    expect(csv.stdout).not.toContain("demolish,,length_face_mm");
  });

  it("separates declared existing and new runs and totals both demolished kitchen and dining walls", async () => {
    const original = src("remodel.arch");
    const input = original.replace("100 { (6000,0)", "100 status existing { (6000,0)");
    expect(input).not.toBe(original);
    const json = await runArch(["takeoff", "-", "--json"], { input });
    expect(json.status).toBe(0);
    const statuses = ["existing", "demolish", "new"];
    expect(
      JSON.parse(json.stdout)
        .quantities.walls.filter((w: { category: string }) => w.category === "partition")
        .map((w: { status: string }) => w.status),
    ).toEqual(statuses);
    const md = await runArch(["takeoff", "-"], { input });
    expect(
      md.stdout
        .split("\n")
        .filter((line) => line.startsWith("| partition |"))
        .map((line) => line.split("|").at(-2)?.trim()),
    ).toEqual(statuses);
    expect(JSON.parse(json.stdout).quantities.walls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: "partition", status: "existing", count: 4, length_centreline_mm: 19800 }),
        expect.objectContaining({ category: "partition", status: "new", count: 1, length_centreline_mm: 4000 }),
        { category: "partition", status: "demolish", count: 2, length_centreline_mm: 7600 + 3000 },
      ]),
    );
  });

  it("splits a new partition from an unmarked one even without demolition", async () => {
    const input = `plan "Addition" {
      wall partition thickness 100 status new { (0,0) (3000,0) }
      wall partition thickness 100 { (0,1000) (4000,1000) }
    }`;
    const json = await runArch(["takeoff", "-", "--json"], { input });
    expect(json.status).toBe(0);
    expect(JSON.parse(json.stdout).quantities.walls).toEqual([
      expect.objectContaining({ category: "partition", status: "existing", count: 1, length_centreline_mm: 4000 }),
      expect.objectContaining({ category: "partition", status: "new", count: 1, length_centreline_mm: 3000 }),
    ]);
  });

  it("uses the upper storey's status column on both storeys without joining repeated ids", async () => {
    const input = `plan "Two storeys" {
      level 1 {
        wall id=divider partition thickness 100 { (0,0) (3000,0) }
      }
      level 2 {
        wall id=divider partition thickness 100 status demolish { (0,0) (8000,0) }
        wall id=added partition thickness 100 status new { (0,1000) (4000,1000) }
      }
    }`;
    const md = await runArch(["takeoff", "-"], { input });
    expect(md.status).toBe(0);
    expect(
      md.stdout.match(/\| category \| count \| length_centreline_mm \| length_face_mm \| status \|/g),
    ).toHaveLength(2);
    const csv = await runArch(["takeoff", "-", "--format", "csv"], { input });
    expect(csv.stdout.split("\n").filter((line) => line.includes(",length_centreline_mm,"))).toEqual([
      "1,walls,partition,,length_centreline_mm,3000,existing",
      "2,walls,partition,,length_centreline_mm,8000,demolish",
      "2,walls,partition,,length_centreline_mm,4000,new",
    ]);
    const json = await runArch(["takeoff", "-", "--json"], { input });
    expect(JSON.parse(json.stdout).levels.map((l: { quantities: QuantityFacts }) => l.quantities.walls)).toEqual([
      [expect.objectContaining({ status: "existing", count: 1, length_centreline_mm: 3000 })],
      [
        { category: "partition", status: "demolish", count: 1, length_centreline_mm: 8000 },
        expect.objectContaining({ status: "new", count: 1, length_centreline_mm: 4000 }),
      ],
    ]);
  });

  it("prints the drawing's centreline area beside the net area in both tables", async () => {
    const input = `plan "Area basis" {
      wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }
      wall partition thickness 100 { (4500,0) (4500,8000) }
      room id=r_bed at (0,0) size 4500x8000 label "Bedroom"
      room id=r_live at (4500,0) size 7500x8000 label "Living"
    }`;
    const csv = await runArch(["takeoff", "-", "--format", "csv"], { input });
    expect(csv.status).toBe(0);
    expect(csv.stdout).toContain(",rooms,r_bed,,area_net_m2,33.93\n,rooms,r_bed,,area_centreline_m2,36\n");
    const md = await runArch(["takeoff", "-", "--format", "md"], { input });
    expect(md.status).toBe(0);
    expect(md.stdout).toContain("| area_net_m2 | area_centreline_m2 |");
    expect(md.stdout).toContain("| r_bed | 25000 | 24300 | 33.93 | 36 |");
  });

  it("laneway-house as CSV: the hand-computed table, one figure per row", async () => {
    const r = await cli(["takeoff", "examples/laneway-house.arch", "--format", "csv", "--waste", "10"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(
      [
        "level,section,item,width_mm,field,value",
        ",walls,exterior,,count,4",
        ",walls,exterior,,length_centreline_mm,28000",
        ",walls,exterior,,length_face_mm,55700",
        ",walls,partition,,count,2",
        ",walls,partition,,length_centreline_mm,9800",
        ",walls,partition,,length_face_mm,18800",
        ",rooms,r_live,,perimeter_centreline_mm,21400",
        ",rooms,r_live,,perimeter_net_mm,20700",
        ",rooms,r_live,,area_net_m2,25.52",
        ",rooms,r_live,,area_centreline_m2,27.3",
        ",rooms,r_bath,,perimeter_centreline_mm,11600",
        ",rooms,r_bath,,perimeter_net_mm,11000",
        ",rooms,r_bath,,area_net_m2,7.4",
        ",rooms,r_bath,,area_centreline_m2,8.25",
        ",rooms,r_bed,,perimeter_centreline_mm,14600",
        ",rooms,r_bed,,perimeter_net_mm,14000",
        ",rooms,r_bed,,area_net_m2,12.13",
        ",rooms,r_bed,,area_centreline_m2,13.2",
        ",floor,storey,,floor_area_net_m2,45.05",
        ",floor,storey,,waste_pct,10",
        ",floor,storey,,floor_area_with_waste_m2,49.56",
        ",doors,hinged,800,count,1",
        ",doors,hinged,900,count,1",
        ",doors,pocket,800,count,1",
        ",doors,sliding,1800,count,1",
        ",windows,window,600,count,1",
        ",windows,window,1000,count,1",
        ",windows,window,1200,count,1",
        ",windows,window,1600,count,1",
        "",
      ].join("\n"),
    );
  });

  it("shows the rate that produced the floor total in Markdown, CSV and JSON", async () => {
    const input = 'plan "Test" { room id=r at (0,0) size 10000x20000 }';
    // 200 * 1.10004 = 220.008. Rounding the rate to 10 would imply 220 instead.
    for (const [rate, total] of [
      ["10.004", 220.01],
      ["0.0000001", 200],
    ] as const) {
      const args = ["takeoff", "-", "--waste", rate];
      const md = await runArch(args, { input });
      const csv = await runArch([...args, "--format", "csv"], { input });
      const json = await runArch([...args, "--json"], { input });
      expect([md.status, csv.status, json.status]).toEqual([0, 0, 0]);
      expect(md.stdout).toContain(`| 200 | ${rate} | ${total} |`);
      expect(csv.stdout).toContain(`,floor,storey,,waste_pct,${rate}\n`);
      expect(csv.stdout).toContain(`,floor,storey,,floor_area_with_waste_m2,${total}\n`);
      expect(JSON.parse(json.stdout).quantities).toMatchObject({
        floor_area_net_m2: 200,
        waste_pct: Number(rate),
        floor_area_with_waste_m2: total,
      });
    }
  });

  it("Markdown by default, one table per section and storey", async () => {
    const r = await cli(["takeoff", "examples/two-storey.arch"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("## Level 2 (First floor): walls");
    expect(r.stdout).toContain("| exterior | 1 | 30000 | 59600 | 178.8 |");
    expect(r.stdout).not.toMatch(/cost|stud|code/i);
  });

  it("counts doors that write `leaf` or `clear opening` apart, and adds only the columns they fill (RM9.1131)", async () => {
    const plan = (sizes: readonly string[], status = "") => `plan "doors" {
      wall id=w exterior thickness 200 ${status} { (0,0) (20000,0) (20000,5000) (0,5000) close }
      room id=r at (0,0) size 20000x5000
      ${sizes.map((s, i) => `door id=d${i} ${s.includes("double") ? "double" : ""} on w at ${1500 + 2000 * i} width ${s.includes("double") ? 1600 : 900} ${s.replace("double", "")}`).join("\n")}
    }`;
    const all = [
      "clear opening 765 leaf 826",
      "",
      "leaf 826",
      "leaf 826 clear opening 765",
      "",
      "clear opening 700",
      "leaf 800",
      "double leaf 750",
    ];
    const doors = describe(plan(all), { facts: ["quantities"] }).quantities!.doors;
    expect(doors).toEqual([
      { kind: "double", width_mm: 1600, leaf_mm: 750, count: 1 },
      { kind: "hinged", width_mm: 900, count: 2 },
      { kind: "hinged", width_mm: 900, clear_opening_mm: 700, count: 1 },
      { kind: "hinged", width_mm: 900, leaf_mm: 800, count: 1 },
      { kind: "hinged", width_mm: 900, leaf_mm: 826, count: 1 },
      { kind: "hinged", width_mm: 900, leaf_mm: 826, clear_opening_mm: 765, count: 2 },
    ]);
    const table = async (sizes: readonly string[], status = "") => {
      const input = plan(sizes, status);
      const csv = (await runArch(["takeoff", "-", "--format", "csv"], { input })).stdout.split("\n");
      const md = (await runArch(["takeoff", "-", "--format", "md"], { input })).stdout.split("\n");
      const at = md.indexOf("## doors");
      return {
        head: csv[0],
        rows: csv.filter((l) => l.startsWith(",doors,")),
        md: [md[at + 2], ...md.slice(at + 4, md.indexOf("", at + 4))],
      };
    };
    expect(await table(["", "leaf 826", "leaf 826 clear opening 765"], "status existing")).toEqual({
      head: "level,section,item,width_mm,field,value,leaf_mm,clear_opening_mm,status",
      rows: [",doors,hinged,900,count,1,,,", ",doors,hinged,900,count,1,826,,", ",doors,hinged,900,count,1,826,765,"],
      md: [
        "| kind | width_mm | leaf_mm | clear_opening_mm | count |",
        "| hinged | 900 |  |  | 1 |",
        "| hinged | 900 | 826 |  | 1 |",
        "| hinged | 900 | 826 | 765 | 1 |",
      ],
    });
    expect((await table(["clear opening 765"])).head).toBe("level,section,item,width_mm,field,value,clear_opening_mm");
    expect(await table(["", ""])).toEqual({
      head: "level,section,item,width_mm,field,value",
      rows: [",doors,hinged,900,count,2"],
      md: ["| kind | width_mm | count |", "| hinged | 900 | 2 |"],
    });
  });

  it("accepts both published CSV inputs and marks an unavailable outline area with an empty field", () => {
    const { rooms, quantities } = describe(src("laneway-house.arch"), { facts: ["quantities"] });
    const full = takeoffCsv({ rooms, quantities });
    const projected = takeoffCsv({ quantities });
    expect(projected).toContain(",rooms,r_live,,area_centreline_m2,\n");
    expect(projected).toBe(full.replace(/(,area_centreline_m2,)[\d.]+/g, "$1"));
  });

  it("--json carries the describe block", async () => {
    const r = await cli(["takeoff", "examples/laneway-house.arch", "--json", "--waste", "10"]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).quantities).toEqual({
      ...LANEWAY,
      rooms: LANEWAY.rooms.map((room, i) => ({ ...room, area_centreline_m2: [27.3, 8.25, 13.2][i] })),
    });
    const multi = JSON.parse((await cli(["takeoff", "examples/two-storey.arch", "--json"])).stdout);
    expect(multi.quantities).toEqual(multi.levels[0].quantities);
    const summary = describe(src("two-storey.arch"));
    for (const [i, level] of summary.levels!.entries()) {
      expect(multi.levels[i].quantities.rooms.map((r: { area_centreline_m2: number }) => r.area_centreline_m2)).toEqual(
        level.rooms.map((r) => r.area_m2),
      );
    }
  });

  it("exit codes: 3 for a bad flag value, 2 for a plan that does not resolve", async () => {
    expect((await cli(["takeoff", "examples/one-room.arch", "--format", "xls"])).status).toBe(3);
    expect((await cli(["takeoff", "examples/one-room.arch", "--waste", "150"])).status).toBe(3);
    expect((await cli(["takeoff", "examples/one-room.arch", "--json", "--format", "csv"])).status).toBe(3);
    expect((await cli(["describe", "examples/one-room.arch", "--waste", "10"])).status).toBe(3);
    const broken = await runArch(["takeoff", "-"], { input: 'plan "B" { units mm room at (0,0) size 0x3000 }' });
    expect(broken.status).toBe(2);
  });
});

suite("net floor rings (RM9.192)", () => {
  const plan = (body: string) => `plan "Floor" {\n units mm\n${body}\n}`;
  const rect = "room id=r at (0,0) size 6000x4000";
  const split = plan(`${rect}\n wall partition thickness 100 { (3000,-100) (3000,4100) }`);
  const read = (input: string) => describe(input, { facts: ["quantities"], netFloorRings: true });
  function measured(input: string) {
    const summary = read(input);
    expect(summary.ok).toBe(true);
    const { ir } = resolvePlan(input);
    const bands = netAreaBands(ir!.walls);
    const rooms = ir!.elements.filter((e): e is RRoom => e.kind === "room");
    expect(summary.quantities!.rooms.map((q) => q.id)).toEqual(rooms.map((r) => r.id));
    return rooms.map((room, i) => {
      const raw = netAreaDetail(room, bands);
      if (!raw.ok) throw new Error(raw.reason);
      const rings = summary.quantities!.rooms[i]!.net_floor_rings!;
      expect(rings).toBeDefined();
      for (const ring of rings) {
        expect(ring.length).toBeGreaterThan(0);
        expect(Math.abs(loopArea(ring))).toBeGreaterThan(0);
        ring.forEach((edge, j) => {
          if (edge.t === "line") expect(edge.a).not.toEqual(edge.b);
          else expect(Math.abs(edge.arc.sweep)).toBeGreaterThan(1e-9);
          expect(edgeEnd(edge)).toEqual(edgeStart(ring[(j + 1) % ring.length]!));
        });
      }
      const area = rings.reduce((n, ring) => n + loopArea(ring), 0);
      expect(Math.abs(area - (raw.gross - raw.covered))).toBeLessThan(1e-5); // mm², before any rounding
      return rings;
    });
  }

  it("the perimeter walk leaves two components when a partition crosses the room", async () => {
    const rings = measured(split)[0]!;
    expect(rings.map(loopArea)).toEqual([11_800_000, 11_800_000]);
    const cli = await runArch(["describe", "-", "--facts", "quantities", "--json"], { input: split });
    expect(cli.status).toBe(0);
    expect(JSON.parse(cli.stdout).quantities.rooms[0].net_floor_rings).toEqual(rings);
  }, 30_000);

  it("a free wall makes a negative hole, a covering wall leaves the empty set", () => {
    const hole = measured(plan(`${rect}\n wall partition thickness 100 { (1000,1000) (3000,1000) }`))[0]!;
    expect(hole.map(loopArea).sort((a, b) => a - b)).toEqual([-200_000, 24_000_000]);
    expect(
      measured(plan("room id=r at (0,0) size 1000x100\n wall partition thickness 200 { (0,50) (1000,50) }")),
    ).toEqual([[]]);
  });

  it("keeps real arcs from a curved wall, including a split arc", () => {
    const room = "room id=r circle at (5000,5000) radius 3000";
    const wall = "wall exterior thickness 200 { (8000,5000) arc (2000,5000) radius 3000";
    for (const end of ["", " arc (8000,5000) radius 3000"]) {
      const rings = measured(plan(`${wall}${end} }\n ${room}`))[0]!;
      expect(rings.flat().some((e) => e.t === "arc" && e.arc.r === 2900)).toBe(true);
    }
  });

  it("keeps the recess of a concave floor and measures the two sides of a shared wall separately", () => {
    const concave = measured(plan("room id=r polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000)"));
    expect(concave[0]![0]).toHaveLength(6);
    const pair = measured(
      plan(`${rect}
      room id=s at (6000,0) size 4000x4000
      wall partition thickness 100 { (6000,0) (6000,4000) }`),
    );
    expect(pair.map((rings) => rings.map(loopArea))).toEqual([[23_800_000], [15_800_000]]);
  });

  it("drops the sliver where two wall faces cross an edge at almost one point", () => {
    const thirds = plan(`room id=r at (0,0) size 10000x4000
      wall partition thickness 100 { (3333.33,6000) (3333.33,4050) }
      wall partition thickness 100 { (10000/3,8000) (10000/3,4050) }`);
    expect(measured(thirds).map((rings) => rings.length)).toEqual([1]);
    const shell = plan(`wall exterior thickness 240 { (0,0) (3333.33,0) }
      wall exterior thickness 240 { (3333.33,0) (10000,0) }
      wall exterior thickness 240 { (10000,0) (10000,4000) (0,4000) (0,0) }
      room id=a at (0,0) size 3333.33x4000
      room id=b at (3333.33,0) size 6666.67x4000`);
    expect(measured(shell).map((rings) => rings.length)).toEqual([1, 1]);
  });

  it("keeps the full turn of a circle even though the arc ends where it began", () => {
    const rings = measured(plan("room id=r circle at (0,0) radius 3000"))[0]!;
    expect(rings).toMatchObject([[{ t: "arc", arc: { center: { x: 0, y: 0 }, r: 3000, sweep: 2 * Math.PI } }]]);
    expect(loopArea(rings[0]!)).toBeCloseTo(Math.PI * 3000 ** 2, 6);
  });

  it("keeps both short arcs of the thin cap cut across the start of a circle", () => {
    const rings = measured(
      plan(`room id=r circle at (0,0) radius 3000
      wall partition thickness 100 { (2949.999,-500) (2949.999,500) }`),
    )[0]!;
    expect(rings).toHaveLength(2);
    // The outer face x = 2999.999 cuts out a circular segment. Its chord alone has zero area.
    const cap = rings.find((ring) => loopArea(ring) < 1)!;
    const angle = Math.acos(2999.999 / 3000);
    expect(cap).toHaveLength(3);
    const arcs = cap.filter((edge) => edge.t === "arc");
    expect(arcs).toHaveLength(2);
    for (const edge of arcs) expect(edge.arc.sweep).toBeCloseTo(angle, 10);
    expect(loopArea(cap)).toBeCloseTo(3000 ** 2 * (angle - Math.sin(angle) * Math.cos(angle)), 8);
  });

  it("merges the endpoints of a short arc through 0.015 mm inclusive", () => {
    const floor = (chord: number) =>
      measured(plan(`room id=r polygon (0,0) arc (${chord},0) radius 10 cw (6000,0) (6000,4000) (0,4000)`))[0]!;
    for (const chord of [0.014, 0.015]) {
      const rings = floor(chord);
      expect(rings).toHaveLength(1);
      expect(rings[0]!.map((e) => e.t)).toEqual(["line", "line", "line", "line"]);
    }
    const longer = floor(0.016);
    expect(longer[0]).toHaveLength(5);
    expect(longer[0]!.find((e) => e.t === "arc")).toMatchObject({ arc: { r: 10, b: { x: 0.016, y: 0 } } });
  });

  it("walks the hole back to the point where its square end touches the outer ring", () => {
    // A 45° wall is drawn from 25√2 mm below the edge. Only one corner touches it.
    const rings = measured(
      plan(`${rect}
      wall partition thickness 100 { (3000-25*sqrt(2),25*sqrt(2)) (4000+25*sqrt(2),1000+75*sqrt(2)) }`),
    )[0]!;
    expect(rings).toHaveLength(1);
    const ring = rings[0]!;
    expect(ring.map(edgeStart).filter((p) => Math.abs(p.x - 3000) <= 0.015 && p.y === 0)).toHaveLength(2);
    expect(loopArea(ring)).toBeCloseTo(24_000_000 - 100 * (1000 * Math.SQRT2 + 100), 6);
  });

  it("withholds an inconsistent ring even if its area agrees at display precision", () => {
    const corner = (d: number) => plan(`room id=r polygon (0,0) (${d},${d}) (6000,0) (6000,4000) (0,4000)`);
    // Joining the first two vertices would restore 6000 × 0.01 / 2 = 30 mm² to the floor.
    const s = read(corner(0.01));
    expect(s.ok).toBe(true);
    const row = s.quantities!.rooms[0]!;
    expect(row).toMatchObject({ area_net_m2: 24, net_floor_rings_omitted: "inconsistent" });
    expect(row).not.toHaveProperty("net_floor_rings");
    // Move just outside the Euclidean tolerance, still 24.00 m² when rounded.
    const intact = measured(corner(0.012))[0]!;
    expect(loopArea(intact[0]!)).toBeCloseTo(24_000_000 - 36, 6);
  });

  it("the final ring budget can run out after the area, perimeter and wall faces fit", () => {
    const holes = (count: number) =>
      read(
        plan(`room id=big at (0,0) size 20000x1000
      for i in 0..${count} {
        wall partition thickness 10 { (i * 30 + 10, 95) (i * 30 + 10, 205) }
      }`),
      );
    expect(holes(430).quantities!.rooms[0]!.net_floor_rings).toHaveLength(431);
    const s = holes(445);
    expect(s.ok).toBe(true);
    // Each free wall removes 10 × 110 mm² and contributes 240 mm of boundary.
    expect(s.rooms[0]!.net_area_m2).toBe(19.51);
    expect(s.quantities!.walls[0]!.length_face_mm).toBe(106800);
    const row = s.quantities!.rooms[0]!;
    expect(row).toMatchObject({ area_net_m2: 19.51, perimeter_net_mm: 148800, net_floor_rings_omitted: "budget" });
    expect(row).not.toHaveProperty("net_floor_rings");
  }, 30_000);

  it("withholds the rings when the net area exceeds its edge cap", () => {
    const s = read(
      plan(`for i in 0..600 {
      wall partition thickness 10 { (i * 30 + 10, 100) (i * 30 + 10, 200) }
    }
    room id=big at (0,0) size 20000x1000`),
    );
    expect(s.ok).toBe(true);
    expect(s.rooms[0]).not.toHaveProperty("net_area_m2");
    expect(s.quantities!.rooms[0]).not.toHaveProperty("net_floor_rings");
    expect(s.quantities!.rooms[0]!.net_floor_rings_omitted).toBe("net-area");
  }, 30_000);

  it("adds only ring fields to each storey and leaves default output untouched", () => {
    for (const name of ["one-room.arch", "two-storey.arch"]) {
      const input = src(name);
      const extra = read(input);
      for (const level of extra.levels ?? [extra])
        for (const row of level.quantities!.rooms) expect(row.net_floor_rings).toHaveLength(1);
      const old = JSON.stringify(extra, (key, value) => (key === "net_floor_rings" ? undefined : value));
      expect(old).toBe(JSON.stringify(quantities(name)));
      expect(JSON.stringify(describe(input, { netFloorRings: true }))).toBe(JSON.stringify(describe(input)));
    }
  }, 30_000);
});
