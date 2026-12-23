/**
 * `describe --facts woflv` (card RM9.75, owner ruling RM-D189): each room's floor by clear-height band and
 * the area WoFlV §4 counts of it (`src/analyze/woflv.ts`; convention C10 of
 * `docs/plans/product-roadmap/design/sloped-ceilings.md`).
 *
 * Held here: the design's 6 m × 4 m pair, 12/8/4/16 m² becoming 16/8/0/20 m², against its closed form
 * `A(2) + ½(A(1) − A(2))`; the constructed reference section (14.10 m² before, 17.10 m² after); a measured room against its
 * reporter's hand calculation; the bands
 * equal to `headroom`'s; a total that is the rounded unrounded sum where the printed cells sum to a cent
 * less; every withheld reason (a use not known, one outside the ordinary list, open air; a stair, a lift,
 * an escalator, a column and a fireplace on the floor; a room not measured, floor no lining covers), each
 * keeping its known bands and withholding the counted area and the totals it would change, naming the
 * rooms; a stair read by its pieces, never its box, and a stair in a stairwell `void` deducting nothing;
 * the uncovered test at the headroom fact's own threshold; overlapping rooms withholding every total; a
 * storey per level; the CLI's `--facts woflv`, JSON and text; and repeated runs byte for byte. The step
 * meter is `test/woflv-meter.test.ts`; the byte law with the fact off is
 * `test/woflv-byte-identity.test.ts`; the gate that the fact only adds its key is
 * `test/describe-facts.test.ts`.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { describe, type WoflvFacts } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const GABLE = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8").replace(/\r\n/g, "\n");
const RAISED = GABLE.replace("eaves 600 ceiling 500", "eaves 1000 ceiling 1000");

const woflv = (src: string): WoflvFacts => {
  const d = describe(src, { facts: ["woflv"] });
  expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
  return d.woflv!;
};

/** The design's constructed attic: inner faces x 0..5000, y 0..4500, walls 300 on the centreline. */
const ATTIC = (body: string, roof: string) => `plan "Attic" {
  units mm
  wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
${body}
  ${roof}
}
`;
const WHOLE = '  room id=attic at (-150,-150) size 5300x4800 label "Bedroom"';
/** An L-shaped stair whose box reaches over the bedroom in its notch; its pieces do not. */
const L_STAIR = `plan "L stair" {
  units mm
  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  wall id=p partition thickness 100 { (-100,2000) (3000,2000) (3000,4100) }
  room id=hall polygon (-100,-100) (6100,-100) (6100,4100) (3000,4100) (3000,2000) (-100,2000) label "Hall" uses hall
  room id=bed at (-100,2000) size 3100x2100 label "Bedroom" uses bedroom
  stair id=s dir up width 1000 {
    flight at (3500,1000) size 1000x2900
    landing at (3500,0) size 1000x1000
    flight at (1500,0) size 2000x1000
  }
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500
}
`;
const BEFORE = "roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300";
const AFTER = "roof overhang 400 ridge y pitch 45 eaves 1000 ceiling 1100 slope 3/4 flat 2500";

suite("the 6 m × 4 m pair: 12/8/4/16 m² becomes 16/8/0/20 m²", () => {
  /** The design's Method 2: A(t) = L · clamp(W − 2(t − h0)/s, 0, W); counted A(2) + ½(A(1) − A(2)). */
  const closedForm = (h0: number) => {
    const [W, L, s] = [6, 4, 1];
    const A = (t: number) => L * Math.min(W, Math.max(0, W - (2 * (t - h0)) / s));
    return {
      bands: { from_2_m2: A(2), from_1_to_2_m2: A(1) - A(2), under_1_m2: W * L - A(1) },
      counted_m2: A(2) + (A(1) - A(2)) / 2,
    };
  };

  it("existing (kneewall 0.50 m): 12 / 8 / 4 m², counted 16 m²", () => {
    const f = woflv(GABLE);
    expect(f.profile).toBe("WoFlV §4");
    expect(f.rooms).toEqual([
      { id: "attic", bands: { from_2_m2: 12, from_1_to_2_m2: 8, under_1_m2: 4 }, counted_m2: 16 },
    ]);
    expect(f.rooms[0]).toEqual({ id: "attic", ...closedForm(0.5) });
    expect(f.totals).toEqual({ from_2_m2: 12, from_1_to_2_m2: 8, under_1_m2: 4, counted_m2: 16 });
    expect("withheld_rooms" in f).toBe(false);
  });

  it("raised 0.50 m: 16 / 8 / 0 m², counted 20 m², a gain of 4 m²", () => {
    const f = woflv(RAISED);
    expect(f.rooms).toEqual([
      { id: "attic", bands: { from_2_m2: 16, from_1_to_2_m2: 8, under_1_m2: 0 }, counted_m2: 20 },
    ]);
    expect(f.rooms[0]).toEqual({ id: "attic", ...closedForm(1) });
    expect(f.totals).toEqual({ from_2_m2: 16, from_1_to_2_m2: 8, under_1_m2: 0, counted_m2: 20 });
    expect(f.totals.counted_m2! - woflv(GABLE).totals.counted_m2!).toBe(4);
  });

  it("the bands are the headroom fact's, room by room", () => {
    for (const src of [GABLE, RAISED, ATTIC(WHOLE, BEFORE), ATTIC(WHOLE, AFTER)]) {
      const d = describe(src, { facts: ["headroom", "woflv"] });
      expect(d.woflv!.rooms.map((r) => r.bands)).toEqual(d.headroom!.rooms.map((r) => r.bands));
    }
  });
});

suite("the constructed reference section", () => {
  it("before: 8.10 + ½ × 12.00 = 14.10 m²; after: 11.70 + ½ × 10.80 = 17.10 m², a gain of 3.00 m²", () => {
    const before = woflv(ATTIC(WHOLE, BEFORE));
    const after = woflv(ATTIC(WHOLE, AFTER));
    expect(before.rooms[0]).toEqual({
      id: "attic",
      bands: { from_2_m2: 8.1, from_1_to_2_m2: 12, under_1_m2: 2.4 },
      counted_m2: 14.1,
    });
    expect(after.rooms[0]).toEqual({
      id: "attic",
      bands: { from_2_m2: 11.7, from_1_to_2_m2: 10.8, under_1_m2: 0 },
      counted_m2: 17.1,
    });
  });
});

suite("a measured room (RM9.210): the reporter's own hand calculation, not this compiler's output", () => {
  // Widths, depths and wall thicknesses from a tape; heights from photos, with the errors the fixture's
  // header gives. By hand: the 2.00 m line is (2.00 - 1.34) / tan 37 degrees from the kneewall's inner face,
  // and the band below it is that times the room's width, 4.065 m.
  const MEASURED = readFileSync("test/fixtures/roof-planes/measured-living-room.arch", "utf8").replace(/\r\n/g, "\n");
  const summary = describe(MEASURED, { facts: ["woflv", "headroom"] });
  const storey = (level: number) => summary.levels!.find((l) => l.level === level)!;

  it("the fixture names its source and says the heights come from photos", () => {
    expect(MEASURED).toContain("Heights from photos");
    expect(MEASURED).toContain("issues/1370#issuecomment-7798461627");
  });

  it.each([
    [1, "living_now", 25.38, 27.16],
    [2, "living_new", 17.86, 19.64],
  ])("level %i, %s: %d m² from 2 m, 3.56 m² from 1 to 2 m, none lower; %d m² counted", (level, id, high, counted) => {
    const room = storey(level).woflv!.rooms.find((r) => r.id === id);
    expect(room).toEqual({
      id,
      bands: { from_2_m2: high, from_1_to_2_m2: 3.56, under_1_m2: 0 },
      counted_m2: counted,
    });
  });

  it.each([1, 2])(
    "level %i: the 2.00 m line is 0.876 m from the kneewall, across the whole room; no 1.00 m line",
    (n) => {
      const innerFace = 7540 - 420 / 2;
      const lines = storey(n).headroom!.rooms.flatMap((r) => r.lines ?? []);
      expect(lines.map((l) => l.threshold_mm)).toEqual([2000]);
      const [line] = lines;
      for (const end of [line!.from, line!.to]) expect((innerFace - end.y) / 1000).toBeCloseTo(0.876, 3);
      expect(Math.abs(line!.to.x - line!.from.x)).toBe(4065);
    },
  );
});

suite("totals are summed unrounded and rounded once", () => {
  it("two rooms either side of a partition: the counted total is 13.84 m², where the printed cells sum to 13.83", () => {
    const src = ATTIC(
      [
        '  room id=a at (-150,-150) size 1717x4800 label "Bedroom"',
        '  room id=b at (1567,-150) size 3583x4800 label "Living"',
        "  wall id=p partition thickness 100 { (1567,0) (1567,4500) }",
      ].join("\n"),
      BEFORE,
    );
    const f = woflv(src);
    expect(f.rooms).toEqual([
      { id: "a", bands: { from_2_m2: 0, from_1_to_2_m2: 5.63, under_1_m2: 1.2 }, counted_m2: 2.81 },
      { id: "b", bands: { from_2_m2: 8.02, from_1_to_2_m2: 6, under_1_m2: 1.2 }, counted_m2: 11.02 },
    ]);
    expect(f.totals).toEqual({ from_2_m2: 8.02, from_1_to_2_m2: 11.63, under_1_m2: 2.4, counted_m2: 13.84 });
    expect("totals_withheld" in f).toBe(false);
    // Summing the printed cells would give a cent less: the total is not that sum.
    expect(Math.round((2.81 + 11.02) * 100) / 100).toBe(13.83);
  });

  it("rooms that overlap: each keeps its figures, every total is absent and the rooms are named", () => {
    const f = woflv(
      GABLE.replace("  roof", '  room id=nook at (500,500) size 2000x2000 label "Bath" uses bath\n  roof'),
    );
    expect(f.rooms).toEqual([
      { id: "attic", bands: { from_2_m2: 12, from_1_to_2_m2: 8, under_1_m2: 4 }, counted_m2: 16 },
      { id: "nook", bands: { from_2_m2: 2, from_1_to_2_m2: 2, under_1_m2: 0 }, counted_m2: 3 },
    ]);
    expect(f.totals).toEqual({});
    expect(f.overlapping_rooms).toEqual(["attic", "nook"]);
    expect(f.totals_withheld).toBe("overlap");
    expect("withheld_rooms" in f).toBe(false);
  });

  it("overlaps the step budget cannot name: every total absent, `budget`, and no partial list of rooms", () => {
    const pile = (n: number) => `plan "many" {
  units mm
  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
${Array.from({ length: n }, (_, i) => `  room id=r${i} at (0,0) size ${3000 + i}x3000 label "Bed" uses bedroom`).join("\n")}
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500
}
`;
    // 400 rooms piled up are named, every one; 720 run the overlap test past its budget.
    const named = woflv(pile(400));
    expect(named.totals_withheld).toBe("overlap");
    expect(named.overlapping_rooms).toHaveLength(400);
    const f = woflv(pile(720));
    expect(f.totals).toEqual({});
    expect(f.totals_withheld).toBe("budget");
    expect("overlapping_rooms" in f).toBe(false);
    expect(f.rooms.every((r) => r.counted_m2 !== undefined)).toBe(true);
  }, 30_000);
});

suite("withheld: the known bands stay, the legal figure and the totals it needs are empty, with the reason", () => {
  it("no use known: label and id read as nothing", () => {
    const f = woflv(GABLE.replace(' label "Attic" uses bedroom', ""));
    expect(f.rooms[0]).toEqual({
      id: "attic",
      bands: { from_2_m2: 12, from_1_to_2_m2: 8, under_1_m2: 4 },
      withheld: "use",
      withheld_by: [],
    });
    expect(f.totals).toEqual({ from_2_m2: 12, from_1_to_2_m2: 8, under_1_m2: 4 });
    expect(f.withheld_rooms).toEqual(["attic"]);
    expect(f.totals_withheld).toBe("rooms");
  });

  it("a use outside the ordinary rooms (storage behind a kneewall is not settled by its label)", () => {
    const f = woflv(GABLE.replace("uses bedroom", "uses bedroom storage"));
    expect(f.rooms[0]!.withheld).toBe("use");
    expect(f.rooms[0]!.withheld_by).toEqual(["storage"]);
    expect(f.rooms[0]!.bands).toEqual({ from_2_m2: 12, from_1_to_2_m2: 8, under_1_m2: 4 });
    expect("counted_m2" in f.rooms[0]!).toBe(false);
  });

  it("open to the sky: WoFlV weighs balconies and terraces apart", () => {
    const f = woflv(GABLE.replace(' label "Attic" uses bedroom', ' label "Roof terrace"'));
    expect(f.rooms[0]!.withheld).toBe("use");
    expect(f.rooms[0]!.withheld_by).toEqual(["open-air"]);
  });

  it("a stair, a lift, an escalator, a column and a fireplace on the floor: WoFlV §3 may deduct them first", () => {
    const withIn = (line: string) => GABLE.replace("  roof", `${line}\n  roof`);
    expect(woflv(withIn("  stair id=s1 at (2000,1000) size 1000x2500 dir up")).rooms[0]).toMatchObject({
      withheld: "deduction",
      withheld_by: ["s1"],
    });
    expect(woflv(withIn("  elevator id=lift at (2500,1500) size 1500x1500")).rooms[0]).toMatchObject({
      withheld: "deduction",
      withheld_by: ["lift"],
    });
    expect(woflv(withIn("  escalator id=esc at (2000,500) size 1000x3000 dir up")).rooms[0]).toMatchObject({
      withheld: "deduction",
      withheld_by: ["esc"],
    });
    expect(woflv(withIn("  column id=c1 at (2900,1900) size 300x300")).rooms[0]).toMatchObject({
      withheld: "deduction",
      withheld_by: ["c1"],
    });
    const fire = woflv(withIn("  furniture id=fp fireplace against attic.top offset 2500"));
    expect(fire.rooms[0]).toMatchObject({ withheld: "deduction", withheld_by: ["fp"] });
    expect(fire.rooms[0]!.bands).toEqual({ from_2_m2: 12, from_1_to_2_m2: 8, under_1_m2: 4 });
  });

  it("floor a wall band takes out deducts nothing: a column or a thin stair inside a wall withholds no room", () => {
    const two = (line: string) => `plan "p" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,5000) }
  room id=a at (0,0) size 4000x5000 label "Living" uses living
  room id=b at (4000,0) size 4000x5000 label "Bedroom" uses bedroom
  roof overhang 300 ridge y pitch 45 eaves 1500 ceiling 1500
${line}
}
`;
    const counted = { a: 17.28, b: 17.28 };
    for (const line of [
      "  column id=c at (-100,2000) size 200x200", // inside the exterior wall
      "  column id=c at (3950,2000) size 100x300", // inside the partition
      "  stair id=s at (3960,1000) size 80x3000 dir up", // an 80 mm stair inside the partition
    ]) {
      const f = woflv(two(line));
      expect(Object.fromEntries(f.rooms.map((r) => [r.id, r.counted_m2]))).toEqual(counted);
      expect(f.totals.counted_m2).toBe(34.56);
      expect("totals_withheld" in f).toBe(false);
    }
    // The control: a column on the living room's floor withholds that room alone.
    const f = woflv(two("  column id=c at (1000,1000) size 300x300"));
    expect(f.rooms[0]).toMatchObject({ id: "a", withheld: "deduction", withheld_by: ["c"] });
    expect(f.rooms[1]!.counted_m2).toBe(17.28);
    expect(f.totals_withheld).toBe("rooms");
    expect(f.withheld_rooms).toEqual(["a"]);
  });

  it("an L stair is its pieces: the room in its box's notch is not withheld", () => {
    const f = woflv(L_STAIR);
    expect(f.rooms.find((r) => r.id === "hall")).toMatchObject({ withheld: "deduction", withheld_by: ["s"] });
    expect(f.rooms.find((r) => r.id === "bed")).toEqual({
      id: "bed",
      bands: { from_2_m2: 2.83, from_1_to_2_m2: 1.95, under_1_m2: 0.98 },
      counted_m2: 3.8,
    });
  });

  it("a stair arriving through a stairwell `void` deducts nothing from the floor round the well", () => {
    const src = readFileSync("examples/turning-stair.arch", "utf8")
      .replace(/\r\n/g, "\n")
      .replace("roof overhang 300\n", "roof overhang 300 ridge x pitch 45 eaves 1500 ceiling 1500\n");
    const d = describe(src, { facts: ["woflv"] });
    const upper = d.levels!.find((l) => l.level === 2)!.woflv!;
    expect(upper.rooms).toEqual([
      { id: "gallery", bands: { from_2_m2: 6.43, from_1_to_2_m2: 2.29, under_1_m2: 0 }, counted_m2: 7.57 },
      { id: "bed", bands: { from_2_m2: 10.79, from_1_to_2_m2: 4.15, under_1_m2: 0 }, counted_m2: 12.87 },
    ]);
    expect(upper.totals.counted_m2).toBe(20.43);
  });

  it("floor no lining covers: the covered bands stay, the counted area is withheld", () => {
    const f = woflv(ATTIC('  room id=attic at (-150,-150) size 5300x6800 label "Bedroom"', BEFORE));
    expect(f.rooms[0]).toEqual({
      id: "attic",
      bands: { from_2_m2: 8.1, from_1_to_2_m2: 12, under_1_m2: 2.4 },
      withheld: "coverage",
      withheld_by: ["uncovered"],
    });
  });

  it("uncovered floor withholds exactly where the headroom fact prints `uncovered_m2`", () => {
    // 0.5 mm past the lining: under 0.005 m², which neither fact reports as floor.
    const sliver = GABLE.replace("size 6200x4200", "size 6200x4300.5");
    const partly = ATTIC('  room id=attic at (-150,-150) size 5300x6800 label "Bedroom"', BEFORE);
    for (const [src, withheld] of [
      [sliver, false],
      [partly, true],
    ] as const) {
      const d = describe(src, { facts: ["headroom", "woflv"] });
      expect("uncovered_m2" in d.headroom!.rooms[0]!).toBe(withheld);
      expect(d.woflv!.rooms[0]!.withheld === "coverage").toBe(withheld);
    }
    expect(woflv(sliver).rooms[0]!.counted_m2).toBe(16);
  });

  it("a room not measured: no bands, the headroom fact's reason, and no band totals either", () => {
    const src = ATTIC(
      '  room id=attic at (-150,-150) size 2650x4800 label "Bedroom"\n  room id=tub circle at (3800,2250) radius 500 label "Bath"',
      BEFORE,
    );
    const f = woflv(src);
    expect(f.rooms.find((r) => r.id === "tub")).toEqual({
      id: "tub",
      withheld: "coverage",
      withheld_by: ["curved-room"],
    });
    expect(f.totals).toEqual({});
    expect(f.withheld_rooms).toEqual(["tub"]);
    expect("overlapping_rooms" in f).toBe(false);
  });
});

suite("storeys, the CLI and determinism", () => {
  it("each storey carries its own, the top level the lowest storey's; a storey with no lining withholds", () => {
    const two = readFileSync("examples/two-storey.arch", "utf8");
    const d = describe(two, { facts: ["woflv"] });
    expect(d.levels!.every((l) => l.woflv !== undefined)).toBe(true);
    expect(d.woflv).toEqual(d.levels![0]!.woflv);
    for (const r of d.woflv!.rooms) expect(r).toEqual({ id: r.id, withheld: "coverage", withheld_by: ["no-lining"] });
  });

  it("asked alone it adds only its key; asked again it reports the same bytes", () => {
    const d = describe(GABLE, { facts: ["woflv"] });
    expect("headroom" in d).toBe(false);
    const once = JSON.stringify(d);
    expect(JSON.stringify(describe(GABLE, { facts: ["woflv"] }))).toBe(once);
  });

  it("`archlang describe --facts woflv` in text: a line per room and the totals", async () => {
    const r = await runArch(["describe", "test/fixtures/roof-planes/gable-room.arch", "--facts", "woflv"]);
    expect(r.status).toBe(0);
    const at = r.stdout.indexOf("woflv");
    expect(r.stdout.slice(at)).toBe(
      [
        "woflv (WoFlV §4): 1 of 1 room(s) counted",
        "  attic: from 2 m 12 m², 1–2 m 8 m², under 1 m 4 m²; counted 16 m²",
        "  totals: from 2 m 12 m², 1–2 m 8 m², under 1 m 4 m²; counted 16 m²",
        "",
      ].join("\n"),
    );
  });

  it("`archlang describe --facts woflv --json --select woflv`", async () => {
    const r = await runArch([
      "describe",
      "test/fixtures/roof-planes/gable-room.arch",
      "--facts",
      "woflv",
      "--json",
      "--select",
      "woflv",
    ]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).woflv.totals).toEqual({
      from_2_m2: 12,
      from_1_to_2_m2: 8,
      under_1_m2: 4,
      counted_m2: 16,
    });
  });
});
