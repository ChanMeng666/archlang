/**
 * `describe --facts woflv` (card RM9.75, owner ruling RM-D189): each room's floor by clear-height band and
 * the area WoFlV §4 counts of it (`src/analyze/woflv.ts`; convention C10 of
 * `docs/plans/product-roadmap/design/sloped-ceilings.md`).
 *
 * Held here: the design's 6 m × 4 m pair, 12/8/4/16 m² becoming 16/8/0/20 m², against its closed form
 * `A(2) + ½(A(1) − A(2))`; the constructed reference section (14.10 m² before, 17.10 m² after); the bands
 * equal to `headroom`'s; totals summed unrounded over several rooms and rounded once; every withheld
 * reason (a use not known, one outside the ordinary list, open air; a stair, a column and a fireplace on
 * the floor; a room not measured, floor no lining covers), each keeping its known bands and withholding
 * the counted area and the totals it would change, naming the rooms; a storey per level; the CLI's
 * `--facts woflv`; and repeated runs byte for byte. The byte law with the fact off is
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

suite("totals are summed unrounded and rounded once", () => {
  it("two rooms either side of a partition: each total is the unrounded sum, not the sum of printed cells", () => {
    const src = ATTIC(
      [
        '  room id=a at (-150,-150) size 1717x4800 label "Bedroom"',
        '  room id=b at (1567,-150) size 3583x4800 label "Living"',
        "  wall id=p partition thickness 100 { (1567,0) (1567,4500) }",
      ].join("\n"),
      BEFORE,
    );
    const f = woflv(src);
    expect(f.rooms.map((r) => r.id)).toEqual(["a", "b"]);
    expect(f.rooms.every((r) => r.counted_m2 !== undefined)).toBe(true);
    // The totals hold every room's floor: the two rooms' unrounded bands sum to the whole attic's less
    // the partition's band, so the rounded totals are within a cent of the rounded cells' sum.
    for (const k of ["from_2_m2", "from_1_to_2_m2", "under_1_m2"] as const) {
      const cells = f.rooms.reduce((s, r) => s + r.bands![k], 0);
      expect(Math.abs(f.totals[k]! - cells)).toBeLessThanOrEqual(0.011);
    }
    const counted = f.rooms.reduce((s, r) => s + r.counted_m2!, 0);
    expect(Math.abs(f.totals.counted_m2! - counted)).toBeLessThanOrEqual(0.011);
  });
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

  it("a stair, a column and a fireplace on the floor: §3(3) deducts them before weighting", () => {
    const withIn = (line: string) => GABLE.replace("  roof", `${line}\n  roof`);
    expect(woflv(withIn("  stair id=s1 at (2000,1000) size 1000x2500 dir up")).rooms[0]).toMatchObject({
      withheld: "deduction",
      withheld_by: ["s1"],
    });
    expect(woflv(withIn("  column id=c1 at (2900,1900) size 300x300")).rooms[0]).toMatchObject({
      withheld: "deduction",
      withheld_by: ["c1"],
    });
    const fire = woflv(withIn("  furniture id=fp fireplace against attic.top offset 2500"));
    expect(fire.rooms[0]).toMatchObject({ withheld: "deduction", withheld_by: ["fp"] });
    expect(fire.rooms[0]!.bands).toEqual({ from_2_m2: 12, from_1_to_2_m2: 8, under_1_m2: 4 });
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

  it("a room not measured: no bands, the headroom fact's reason, and no band totals either", () => {
    const src = ATTIC(`${WHOLE}\n  room id=tub circle at (2500,2250) radius 500 label "Bath"`, BEFORE);
    const f = woflv(src);
    expect(f.rooms.find((r) => r.id === "tub")).toEqual({
      id: "tub",
      withheld: "coverage",
      withheld_by: ["curved-room"],
    });
    expect(f.totals).toEqual({});
    expect(f.withheld_rooms).toEqual(["tub"]);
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
