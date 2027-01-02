/**
 * Plan-soundness PS2.11e (the stair bullets), PS2.34 and PS2.15: the six stair-safety codes. What
 * each fires on, what it must not fire on, its boundaries, its words (no id in a message, the ids in
 * the hints) and that a `place` turn moves none of them (each is classified `invariant` in
 * `test/helpers/d4-oracle.ts`).
 */

import { describe as suite, expect, it } from "vitest";
import { type Diagnostic, describe as describePlan, lint, lintCoverage } from "../src/index.js";
import { DEFAULT_RULESET, LINT_PROFILES } from "../src/lint.js";
import { groundWork, MAX_STAIR_WORK, minimumRun } from "../src/lint/stair-facts.js";
import { resolveRuleset } from "../src/lint/ruleset.js";

const of = (src: string, code: string, profile?: string): Diagnostic[] =>
  lint(src, profile ? { profile } : {}).filter((d) => d.code === code);

/** One storey: a 6000 × 6000 shell, a hall on the north half and a bedroom on the south half. */
const house = (body: string, extra = ""): string => `plan "P" {
  units mm
  grid 50
${extra}  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  wall id=w_p partition thickness 100 { (0,3000) (6000,3000) }
  room id=r_hall at (0,0) size 6000x3000 label "Hall" uses hall
  room id=r_bed at (0,3000) size 6000x3000 label "Bedroom" uses bedroom
  door id=d_front at (4500,0) width 900 wall shell swing into r_hall
  window at (3000,6000) width 1500 wall shell
${body}
}`;

/** Two storeys over one shaft `st`: `lower`/`upper` are each storey's extra statements. */
const twoStorey = (lower: string, upper: string, height = ""): string => `plan "P" {
  units mm
  grid 50
${height}  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
    room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
    door id=front at (4500,6000) width 1000 wall shell
    window at (3000,0) width 1500 wall shell
${lower}
  }
  level 2 "First" {
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
    wall id=w_p partition thickness 100 { (4000,0) (4000,6000) }
    room id=landing at (0,0) size 4000x6000 label "Landing" uses circulation
    room id=bed at (4000,0) size 2000x6000 label "Bedroom" uses bedroom
    door id=d_bed at (4000,5000) width 900 wall w_p swing into bed
    window at (5000,0) width 1200 wall shell
${upper}
  }
}`;

const STAIR_CODES = [
  "W_SWING_OVER_STAIR",
  "W_STAIR_NO_LANDING",
  "W_STAIR_SIDE_ENTRY",
  "W_STAIR_HEAD_VOID",
  "W_STAIR_TOO_STEEP",
  "W_SHAFT_FOOTPRINT_MISMATCH",
];
const stairCodes = (src: string, profile?: string): string[] =>
  lint(src, profile ? { profile } : {})
    .map((d) => d.code!)
    .filter((c) => STAIR_CODES.includes(c));

/** No message quotes an authored id; every hint quotes the stair's. */
function wordsHold(ds: Diagnostic[], ids: string[]): void {
  for (const d of ds) {
    for (const id of ids) expect(d.message, d.message).not.toContain(`\`${id}\``);
    expect(d.hints!.join(" ")).toMatch(/`st`|`s`/);
  }
}

suite("W_SWING_OVER_STAIR", () => {
  it("a leaf over the low end of a rising flight", () => {
    // The bedroom door swings north into the hall, over the flight's foot end (y 2000-2800).
    const ds = of(
      house(
        "  door id=d_bed at (1300,3000) width 800 wall w_p swing into r_hall\n  stair id=st at (900,300) size 1000x2500 dir up",
      ),
      "W_SWING_OVER_STAIR",
    );
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toBe(
      'The door between "Hall" and "Bedroom" swings over the stair in "Hall": its open leaf sweeps the flight itself.',
    );
    expect(ds[0]!.hints![0]).toContain("`d_bed`");
    expect(ds[0]!.hints![0]).toContain("`swing in`");
    expect(ds[0]!.hints![0]).toContain("(this clears the stair)");
    wordsHold(ds, ["d_bed", "st"]);
  });

  it("names `sliding` only where one of its two panels still passes a person (RM9.949)", () => {
    const hint = (width: number, centre: number) =>
      of(
        house(
          `  door id=d_bed at (${centre},3000) width ${width} wall w_p swing into r_hall\n  stair id=st at (900,300) size 1000x2500 dir up`,
        ),
        "W_SWING_OVER_STAIR",
      )[0]!.hints!.at(-1);
    expect(hint(900, 1300)).toMatch(/; a `pocket` door sweeps nothing\.$/);
    expect(hint(1600, 1700)).toMatch(/; a `sliding` or `pocket` door sweeps nothing\.$/);
  });

  it("not a leaf under the high end of a rising flight (the treads stand above the door's head)", () => {
    // The front door's leaf sweeps y 0-900 beside x 4050-4950; the flight rises northward from
    // y 3000 to y 400, so at y 900 its treads stand about 2.4 m up, above the 2100 mm head.
    expect(of(house("  stair id=st at (4000,400) size 1000x2400 dir up"), "W_SWING_OVER_STAIR")).toEqual([]);
  });

  it("a stairwell: the whole footprint is a hole on the storey the flight comes down to", () => {
    // The bedroom door in `w_p` (x 4000) swings west into the landing, sweeping x 3100-4000 over
    // y 1600-2500: over the well's middle when the well reaches x 3500, clear of it at x 3000.
    const at = (x: number) =>
      twoStorey(
        `    stair id=st at (${x},1000) size 1000x3000 dir up`,
        `    door id=d_side at (4000,2050) width 900 wall w_p swing into landing
    stair id=st at (${x},1000) size 1000x3000 dir down`,
      );
    expect(of(at(2000), "W_SWING_OVER_STAIR")).toEqual([]);
    expect(of(at(2500), "W_SWING_OVER_STAIR").map((d) => [d.level, d.message])).toEqual([
      [
        2,
        'The door between "Landing" and "Bedroom" swings over the stair in "Landing" on level 2: its open leaf sweeps the flight itself.',
      ],
    ]);
  });

  it("the foot: 400 mm clear across the flight in a dwelling, the whole landing elsewhere", () => {
    // A side door in the west shell, swinging in beside the foot (the flight ends at y 1800).
    const at = (y: number) =>
      house(`  door id=d_side at (0,${y}) width 700 wall shell swing in
  stair id=st at (300,300) size 1000x1500 dir up`);
    const office = (src: string) => src.replace('label "Bedroom" uses bedroom', 'label "Office" uses office');
    expect(of(at(2150), "W_SWING_OVER_STAIR").map((d) => d.message.split(": ")[1])).toEqual([
      "its open leaf comes within 400 mm of the bottom step, the clear space a door at the foot of a flight must leave across its width.",
    ]);
    // 400 mm left clear: a dwelling's door may swing there (AD K 1.24, Diagram 1.8)…
    expect(of(at(2550), "W_SWING_OVER_STAIR")).toEqual([]);
    // …and no other building's may (1.23b).
    expect(of(office(at(2550)), "W_SWING_OVER_STAIR").map((d) => d.message.split(": ")[1])).toEqual([
      "its open leaf sweeps the landing at the foot of the flight, which no door of a building other than a dwelling may swing across.",
    ]);
  });
});

suite("W_STAIR_NO_LANDING", () => {
  it("a foot against a partition: the depth is measured to its face, across the flight's middle", () => {
    const ds = of(house("  stair id=st at (200,200) size 1000x2300 dir up"), "W_STAIR_NO_LANDING");
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toBe(
      'The stair in "Hall" has no landing at its foot: the partition wall at y 3000 stands 450 mm past the bottom step, where a landing as long as the flight is wide needs 1000 mm (550 mm short).',
    );
    expect(ds[0]!.hints![0]).toContain("`st`");
    expect(ds[0]!.hints![0]).toContain('wall "w_p"');
    // Shortened to leave 1050 mm: quiet.
    expect(of(house("  stair id=st at (200,200) size 1000x1700 dir up"), "W_STAIR_NO_LANDING")).toEqual([]);
  });

  it("a cased opening across the foot is passable; a door's closed leaf is not", () => {
    const opening = house(
      "  opening id=o at (700,3000) width 1200 wall w_p\n  stair id=st at (200,200) size 1000x2300 dir up",
    );
    expect(of(opening, "W_STAIR_NO_LANDING")).toEqual([]);
    const door = house(
      "  door id=dd at (700,3000) width 900 wall w_p swing into r_bed\n  stair id=st at (200,200) size 1000x2300 dir up",
    );
    expect(of(door, "W_STAIR_NO_LANDING")).toHaveLength(1);
  });

  it("a flank wall drawn 50 mm into the flight is not read as standing across its end", () => {
    // The stair runs to x 4100 along a partition at x 4100 whose body reaches x 4050.
    const body =
      "  wall id=w_v partition thickness 100 { (4100,0) (4100,3000) }\n  stair id=st at (3100,200) size 1000x1700 dir up";
    expect(of(house(body), "W_STAIR_NO_LANDING")).toEqual([]);
  });

  it("the head on the storey a flight arrives at", () => {
    const ds = of(
      twoStorey(
        "    stair id=st at (2000,200) size 1000x3000 dir up",
        "    stair id=st at (2000,200) size 1000x3000 dir down",
      ),
      "W_STAIR_NO_LANDING",
    );
    expect(ds.map((d) => [d.level, d.message])).toEqual([
      [
        2,
        'The stair in "Landing" on level 2 has no landing at its head: the exterior wall at y 0 stands 100 mm past the top step, where a landing as long as the flight is wide needs 1000 mm (900 mm short).',
      ],
    ]);
  });

  it("a void that ends at the foot is the stairwell below, beside the landing; one past the step is in it", () => {
    // examples/townhouse.arch's middle storey: the flight rises from the same footprint the flight
    // below climbs through, and that storey draws the stairwell under it, ending at the foot.
    const lower = "    stair id=st at (1000,1500) size 1000x3000 dir up";
    const upper = (v: string) => `    stair id=st at (1000,1500) size 1000x3000 dir up\n    ${v}`;
    expect(of(twoStorey(lower, upper("void id=g at (1000,1500) size 1000x3000")), "W_STAIR_NO_LANDING")).toEqual([]);
    expect(
      of(twoStorey(lower, upper("void id=g at (1000,1500) size 1000x3200")), "W_STAIR_NO_LANDING").map((d) => [
        d.level,
        d.message,
      ]),
    ).toEqual([
      [
        2,
        'The stair in "Landing" on level 2 has no landing at its foot: a void opens 0 mm past the bottom step, where a landing as long as the flight is wide needs 1000 mm (1000 mm short).',
      ],
    ]);
    // The landing is read across the middle half of the flight's width (x 1250-1750). A void whose clip
    // against that band has no area leaves the band whole and is not read: one whose edge lies on its
    // quarter line x 1750 (it stands in the landing's outer quarter, which the rule does not read), and
    // one touching only the band's corner at the step. One 50 mm over that line reaches into the band.
    expect(of(twoStorey(lower, upper("void id=g at (1750,4500) size 500x500")), "W_STAIR_NO_LANDING")).toEqual([]);
    expect(of(twoStorey(lower, upper("void id=g at (1750,4200) size 300x300")), "W_STAIR_NO_LANDING")).toEqual([]);
    expect(
      of(twoStorey(lower, upper("void id=g at (1700,4500) size 500x500")), "W_STAIR_NO_LANDING").map((d) => d.message),
    ).toEqual([
      'The stair in "Landing" on level 2 has no landing at its foot: a void opens 0 mm past the bottom step, where a landing as long as the flight is wide needs 1000 mm (1000 mm short).',
    ]);
  });

  it("a building other than a dwelling asks 1200 mm (AD K 1.23a); `residential-basic` reads every plan as one", () => {
    const office = house("  stair id=st at (200,200) size 1000x1700 dir up").replace(
      'label "Bedroom" uses bedroom',
      'label "Office" uses office',
    );
    expect(of(office, "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([
      'The stair in "Hall" has no landing at its foot: the partition wall at y 3000 stands 1050 mm past the bottom step, where a landing as long as the flight is wide needs 1200 mm (150 mm short).',
    ]);
    expect(of(office, "W_STAIR_NO_LANDING", "residential-basic")).toEqual([]);
  });

  it("no floor beyond the end", () => {
    const src = `plan "P" {\n  units mm\n  room id=r at (0,0) size 3000x3000 label "Hall" uses hall\n  stair id=st at (3500,0) size 1000x2400 dir up\n}`;
    expect(of(src, "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([
      "The stair in the middle of the plan has no landing at its foot: there is no floor, where a landing as long as the flight is wide needs 1000 mm (1000 mm short).",
    ]);
  });

  // RM9.31 (the 2026-11 HABS probe): an exterior stair steps off onto the ground or a balcony, which
  // are `outdoor` surfaces, not rooms. Suitable ground is floor (the topmost surface decides), but only as deep as it
  // covers the middle half of the flight's width, read on its shape: it has no walls to stop it.
  // The flight below is 1000 wide, centred on x 4000, so the band is x 3750–4250 from y 2400.
  const outside = (ground: string, extra = "") =>
    `plan "P" {\n  units mm\n  room id=r at (0,0) size 3000x3000 label "Hall" uses hall\n  stair id=st at (3500,0) size 1000x2400 dir up\n${ground}${extra}}`;
  const NO_FLOOR =
    "The stair in the middle of the plan has no landing at its foot: there is no floor, where a landing as long as the flight is wide needs 1000 mm (1000 mm short).";
  const ends = (mm: number) =>
    `The stair in the middle of the plan has no landing at its foot: the floor ends ${mm} mm past the bottom step, where a landing as long as the flight is wide needs 1000 mm (${1000 - mm} mm short).`;
  const landing = (src: string) => describePlan(src, { facts: ["clearances"] }).clearances!.stairs![0]!.landings[0];

  const passage = (second: string, connector = "opening", width = 1400) => `plan "Passage" {
  room id=a at (100,100) size 4000x4700
  room id=b ${second} size 4000x3200
  wall id=w partition thickness 100 { (100,4850) (4100,4850) }
  ${connector} at (2100,4850) width ${width} wall w
  stair at (1600,1100) size 1000x3000 dir up
}`;

  it("continues the floor through a cased opening between rooms drawn to either face or to the centreline", () => {
    const faces = passage("at (100,4900)");
    const centre = passage("at (100,4850)").replace("x4700", "x4750");
    for (const src of [faces, centre, passage("below a gap 100"), passage("below a gap 100", "opening", 500)]) {
      expect(landing(src)).toEqual({ end: "foot", need_mm: 1000, clear_mm: 1000, by: null });
      expect(of(src, "W_STAIR_NO_LANDING")).toEqual([]);
    }
  });

  it("counts only the clear width and wall thickness, leaving closed leaves solid", () => {
    // The step is at 4100. The two faces are 700 and 800 mm away.
    const gap = passage("below a gap 101");
    expect(landing(gap)).toMatchObject({ clear_mm: 800, by: { kind: "no-floor" } });
    expect(of(gap, "W_STAIR_NO_LANDING")[0]!.message).toContain("200 mm short");
    for (const src of [passage("below a gap 100", "opening", 499), passage("at (100,4900)", "door")]) {
      expect(landing(src)).toMatchObject({ clear_mm: 700, by: { kind: "wall", id: "w" } });
      expect(of(src, "W_STAIR_NO_LANDING")[0]!.message).toContain("300 mm short");
    }
  });

  it("uses the actual jambs and faces on a sloping partition", () => {
    // A 3:4 slope puts the faces of this 120 mm wall 75 mm each side vertically.
    const src = `plan "Oblique" {
  room polygon (100,100) (4100,100) (4100,6275) (100,3275)
  room polygon (100,3425) (4100,6425) (4100,8100) (100,8100)
  wall id=w partition thickness 120 { (100,3350) (4100,6350) }
  opening at (2100,4850) width 1400 wall w
  stair at (1600,1100) size 1000x3000 dir up
}`;
    expect(landing(src)?.clear_mm).toBe(1000);
    expect(of(src, "W_STAIR_NO_LANDING")).toEqual([]);
    expect(landing(src.replace("width 1400", "width 600"))?.by).toMatchObject({ kind: "wall" });
  });

  it("still declines a curved wall even at a cased opening", () => {
    const src = passage("at (100,4900)")
      .replace("(100,4850) (4100,4850)", "(100,5050) arc (4100,5050) radius 10100 cw")
      .replace("opening at (2100,4850) width 1400 wall w", "opening on w at 50% width 1400");
    expect(landing(src)?.clear_mm).toBeNull();
    expect(of(src, "W_STAIR_NO_LANDING")).toEqual([]);
    const stairs = lintCoverage(src)!.families.find((f) => f.family === "stairs")!;
    expect(stairs.skipped?.map((s) => s.reason)).toContain("curved-landing-wall");
  });

  it("measures joined rooms, stopping at the first gap even if there is floor at the midpoint", () => {
    const floor = (extra: string) => `plan "Floor" {
  room at (0,0) size 4000x4400 label "厅"
  stair at (1000,1000) size 1000x3000 dir up
  ${extra}
}`;
    const rooms = (y: number) =>
      floor(`room at (0,${y}) size 1500x1000 label "厅"
  room at (1500,${y}) size 2500x1000 label ""`);
    const deck = floor("outdoor deck at (1000,4400) size 1000x600");
    for (const src of [rooms(4400), deck]) {
      expect(landing(src)).toEqual({ end: "foot", need_mm: 1000, clear_mm: 1000, by: null });
      expect(of(src, "W_STAIR_NO_LANDING")).toEqual([]);
    }
    for (const src of [rooms(4401), floor("outdoor water at (1000,4000) size 1000x1000")]) {
      expect(landing(src)).toEqual({ end: "foot", need_mm: 1000, clear_mm: 400, by: { kind: "no-floor" } });
      expect(of(src, "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([
        expect.stringContaining("the floor ends 400 mm past the bottom step"),
      ]);
    }
  });

  it("reads a notch in the room ring inside the band even where the centreline continues", () => {
    const src = `plan "Notch" {
  room polygon (0,0) (4000,0) (4000,5000) (1700,5000) (1700,4600) (1600,4600) (1600,5000) (0,5000)
  stair at (1000,1000) size 1000x3000 dir up
}`;
    expect(landing(src)?.clear_mm).toBe(600);
    expect(of(src, "W_STAIR_NO_LANDING")[0]!.message).toContain("400 mm short");
    expect(landing(src.replaceAll("4600", "4800"))?.clear_mm).toBe(800);
  });

  it("walkable outdoor ground beyond the foot is floor; water is not, and the topmost surface decides", () => {
    const paving = "  outdoor paving at (3300,2400) size 1400x1500\n";
    const water = "  outdoor water at (3300,2400) size 1400x1500\n";
    const deck = "  outdoor deck at (3300,2400) size 1400x1500\n";
    expect(of(outside(paving), "W_STAIR_NO_LANDING")).toEqual([]);
    expect(landing(outside(paving))).toEqual({ end: "foot", need_mm: 1000, clear_mm: 1000, by: null });
    expect(of(outside("  outdoor lawn at (3300,2400) size 1400x1500\n"), "W_STAIR_NO_LANDING")).toEqual([]);
    expect(of(outside(water), "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([NO_FLOOR]);
    // A deck drawn over the water after it is a bridge; water drawn over the deck is a pond.
    expect(of(outside(water + deck), "W_STAIR_NO_LANDING")).toEqual([]);
    expect(of(outside(deck + water), "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([NO_FLOOR]);
    // Two surfaces meeting on a seam are one floor.
    const seam = "  outdoor paving at (3300,2400) size 1400x500\n  outdoor deck at (3300,2900) size 1400x1000\n";
    expect(of(outside(seam), "W_STAIR_NO_LANDING")).toEqual([]);
  });

  it("ground counts only as deep and as wide as it covers the band, and the depth it reports is true", () => {
    const strip = (deep: number) => outside(`  outdoor paving at (3300,2400) size 1400x${deep}\n`);
    expect(of(strip(600), "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([ends(600)]);
    expect(landing(strip(600))).toEqual({ end: "foot", need_mm: 1000, clear_mm: 600, by: { kind: "no-floor" } });
    // Shallower than half the landing, still measured from the step.
    expect(of(strip(300), "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([ends(300)]);
    // Water drawn over the paving 600 mm out cuts it there.
    expect(
      of(
        outside("  outdoor paving at (3300,2400) size 1400x1500\n  outdoor water at (3300,3000) size 1400x300\n"),
        "W_STAIR_NO_LANDING",
      ).map((d) => d.message),
    ).toEqual([ends(600)]);
    // A 100 mm path down the flight's centreline, a 20 × 20 tile at the midpoint, and
    // paving that begins 400 mm past the step: none is a floor at the step.
    for (const ground of [
      "  outdoor paving at (3950,2400) size 100x1500\n",
      "  outdoor paving at (3990,2890) size 20x20\n",
      "  outdoor paving at (3300,2800) size 1400x1500\n",
    ]) {
      expect(of(outside(ground), "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([NO_FLOOR]);
      expect(landing(outside(ground))).toEqual({ end: "foot", need_mm: 1000, clear_mm: 0, by: { kind: "no-floor" } });
    }
  });

  it("an L-shaped terrace whose box holds the landing but whose shape does not is no floor there", () => {
    // Its leg runs beside the band (x 3300–3600) and its foot past the landing (y 3600–4000).
    const ell = "  outdoor paving polygon (3300,2400) (3600,2400) (3600,3600) (4800,3600) (4800,4000) (3300,4000)\n";
    expect(of(outside(ell), "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([NO_FLOOR]);
  });

  it("slanted edges end the floor where they cross the band, exactly (the 2026-11-29 review's probes)", () => {
    const depth = (ground: string) => of(outside(ground), "W_STAIR_NO_LANDING").map((d) => d.message);
    // A triangle narrowing to its apex 1000 mm out: 250 mm either side of x 4000 holds to 1000 × (1 − 250/700).
    expect(depth("  outdoor paving polygon (3300,2400) (4700,2400) (4000,3400)\n")).toEqual([ends(642)]);
    // A trapezoid whose far edge runs from y 3000 at x 4700 to y 3350 at x 3300 crosses the band's
    // right side (x 4250) at y 3112.5.
    expect(depth("  outdoor paving polygon (3300,2400) (4700,2400) (4700,3000) (3300,3350)\n")).toEqual([ends(712)]);
    // Two slanted surfaces whose edges cross: the gap between them opens on the centreline 500 mm out.
    expect(
      depth(
        "  outdoor paving polygon (3300,2400) (4500,2400) (3500,3400) (3300,3400)\n  outdoor deck polygon (4700,2400) (3500,2400) (4500,3400) (4700,3400)\n",
      ),
    ).toEqual([ends(500)]);
    // Water drawn over the paving as a wedge whose apex stands 700 mm out on the centreline.
    expect(
      depth(
        "  outdoor paving at (3300,2400) size 1400x1500\n  outdoor water polygon (4000,3100) (4700,3500) (3300,3500)\n",
      ),
    ).toEqual([ends(700)]);
    // The hint for ground that stops short says to extend it, not to move a wall.
    expect(
      of(outside("  outdoor paving polygon (3300,2400) (4700,2400) (4000,3400)\n"), "W_STAIR_NO_LANDING")[0]!.hints,
    ).toEqual([
      "Extend the ground beyond the foot of `st`, or move the stair, so 1000 mm of it, 1000 mm wide, stands clear beyond its foot; a flight is stepped off straight ahead, not into a wall or a turn.",
    ]);
  });

  it("the landing on the ground is the stair's floor to the rules that share it: furniture on it", () => {
    // `W_FURNITURE_ON_STAIR` reads the landing `W_STAIR_NO_LANDING` measured: with no floor it was
    // 0 mm deep and nothing stood on it; on paving it is the 1000 mm the flight asks.
    const planter = "  furniture planter at (3800,2500) size 400x400\n";
    expect(of(outside("", planter), "W_FURNITURE_ON_STAIR")).toEqual([]);
    expect(
      of(outside("  outdoor paving at (3300,2400) size 1400x1500\n", planter), "W_FURNITURE_ON_STAIR").map(
        (d) => d.message,
      ),
    ).toEqual([
      'Furniture "planter" stands on the landing at the foot of the stair in the middle of the plan: a landing as long as the flight is wide, 1000 mm, stays clear of furniture.',
    ]);
  });

  it("rejects planting underfoot and an upper lawn at the head, even over paving", () => {
    const src = `plan "P" {
  units mm
  level 1 "Ground" {
    room id=hall at (2000,0) size 3000x4000 label "Hall" uses hall
    outdoor planting at (0,3800) size 1000x1500
    stair id=s at (0,1000) size 1000x2800 dir up
  }
  level 2 "Upper" {
    room id=hall at (2000,0) size 3000x4000 label "Hall" uses hall
    outdoor lawn at (0,0) size 1000x1000
    stair id=s at (0,1000) size 1000x2800 dir down
  }
}`;
    const missing = (source: string) => of(source, "W_STAIR_NO_LANDING").map((d) => d.message);
    expect(missing(src)).toEqual([expect.stringContaining("at its foot"), expect.stringContaining("at its head")]);
    const paved = src.replace("planting", "paving").replace("lawn", "deck");
    expect(missing(paved)).toEqual([]);
    expect(
      missing(src.replace("outdoor planting", "outdoor paving at (0,3800) size 1000x1500\n    outdoor planting")),
    ).toEqual(missing(src));
  });

  it("a lawn is a landing on the ground storey, over a basement and on a roof, not in the air", () => {
    const storey = (level: number, body: string) => `  level ${level} "L${level}" {\n${body}\n  }\n`;
    const hall = (id: string, x: number) => `    room id=${id} at (${x},0) size 3000x4000 label "Hall" uses hall`;
    const lawnAt = (level: number, below: string[]) =>
      `plan "P" {\n  units mm\n${below.join("")}${storey(
        level,
        `${hall("r", 2000)}\n    outdoor lawn at (0,0) size 1000x1000\n    stair id=s at (0,1000) size 1000x2800 dir down`,
      )}}`;
    const start = `    outdoor paving at (0,3800) size 1000x1500\n    stair id=s at (0,1000) size 1000x2800 dir up`;
    const low = (level: number, x: number) => storey(level, `${hall("r", x)}\n${start}`);
    const heads = (src: string) => of(src, "W_STAIR_NO_LANDING").filter((d) => d.message.includes("at its head"));
    expect(heads(lawnAt(1, [low(0, 2000)]))).toHaveLength(1);
    expect(heads(lawnAt(0, [low(-1, 2000)]))).toEqual([]);
    // The room two storeys down reaches under the lawn: a roof garden.
    const under = storey(0, hall("wide", 0));
    expect(heads(lawnAt(2, [under, low(1, 2000)]))).toEqual([]);
    expect(heads(lawnAt(2, [storey(0, hall("wide", 2000)), low(1, 2000)]))).toHaveLength(1);
    // The lowest storey's own lawn, at the foot.
    const foot = lawnAt(1, [low(0, 2000).replace("outdoor paving", "outdoor lawn")]);
    expect(of(foot, "W_STAIR_NO_LANDING").filter((d) => d.message.includes("at its foot"))).toEqual([]);
    expect(heads(lawnAt(1, [low(0, 2000)]))[0]!.hints![0]).toContain("Draw `paving`, a `deck` or another firm surface");
  });

  it("an exterior stair from paving up to a balcony has its landings on both", () => {
    const xst = (ground: string, balcony: string, swing = "") => `plan "P" {
  units mm
  level 1 "Ground" {
    room id=liv at (0,0) size 5000x4000 label "Living" uses living
    walls from rooms exterior 200 partition 100
    door on liv.left at center width 900
${ground}    stair id=xst at (5500,1000) size 1000x2800 dir up
  }
  level 2 "Upper" {
    room id=bed at (0,0) size 5000x4000 label "Bedroom" uses bedroom
    walls from rooms exterior 200 partition 100
    door on bed.right at 600 from start width 800${swing}
${balcony}    stair id=xst at (5500,1000) size 1000x2800 dir down
  }
}`;
    const paving = "    outdoor paving at (5300,-1500) size 1400x6900\n";
    const balcony = "    outdoor balcony at (5100,-1500) size 1600x2500\n";
    expect(of(xst(paving, balcony), "W_STAIR_NO_LANDING")).toEqual([]);
    expect(of(xst("", ""), "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([
      "The stair in the middle of the plan on level 1 has no landing at its foot: there is no floor, where a landing as long as the flight is wide needs 1000 mm (1000 mm short).",
      "The stair in the middle of the plan on level 2 has no landing at its head: there is no floor, where a landing as long as the flight is wide needs 1000 mm (1000 mm short).",
    ]);
    // The head landing on the balcony is the stair's floor to `W_SWING_OVER_STAIR` too: the bedroom
    // door opening out sweeps it. With no balcony there was no landing for it to sweep.
    expect(of(xst(paving, balcony, " swing out"), "W_SWING_OVER_STAIR").map((d) => d.message)).toEqual([
      'The exterior door into "Bedroom" swings over the stair in the middle of the plan on level 2: its open leaf sweeps the landing at the head of the flight, the 1000 mm a person steps off onto.',
    ]);
    expect(of(xst(paving, "", " swing out"), "W_SWING_OVER_STAIR")).toEqual([]);
    expect(of(xst(paving, balcony), "W_SWING_OVER_STAIR")).toEqual([]);
  });
});

suite("W_STAIR_SIDE_ENTRY", () => {
  const flank = (y: number) => `plan "P" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (7000,0) (7000,4000) (0,4000) close }
  wall id=w_v partition thickness 100 { (3000,0) (3000,4000) }
  room id=r_bed at (0,0) size 3000x4000 label "Bedroom" uses bedroom
  room id=r_stair at (3000,0) size 4000x4000 label "Stair hall" uses hall
  door id=d_front at (7000,3200) width 900 wall shell swing into r_stair
  door id=d_side at (3000,${y}) width 800 wall w_v swing into r_bed
  window at (0,2000) width 1200 wall shell
  stair id=st at (3200,300) size 1100x2400 dir up
}`;

  it("a doorway beside the flight, nearer than the least clear path", () => {
    const ds = of(flank(1500), "W_STAIR_SIDE_ENTRY");
    expect(ds.map((d) => d.message)).toEqual([
      'The door between "Bedroom" and "Stair hall" opens onto the side of the stair in "Stair hall", 150 mm from the flight: less than the 700 mm a person needs to step through and turn, and a flight is entered at its foot or head, from a landing.',
    ]);
    expect(ds[0]!.hints![0]).toContain("`d_side`");
    expect(ds[0]!.hints![0]).toContain("`st`");
  });

  it("quiet once a doorway's width stands past the flight's end; and only beside the part a person cannot pass under", () => {
    expect(of(flank(3250), "W_STAIR_SIDE_ENTRY")).toEqual([]);
    // Beside the flight's high end only (y 300-1100, treads above 2 m on a 3000 mm storey): quiet.
    expect(of(flank(700), "W_STAIR_SIDE_ENTRY")).toEqual([]);
  });

  it("the accessibility profile's wider path (900 mm) is the threshold it reads", () => {
    const wide = flank(1500).replace("stair id=st at (3200,300)", "stair id=st at (3850,300)");
    expect(of(wide, "W_STAIR_SIDE_ENTRY")).toEqual([]);
    expect(of(wide, "W_STAIR_SIDE_ENTRY", "accessibility-advisory")).toHaveLength(1);
  });
});

suite("W_STAIR_HEAD_VOID", () => {
  // The foot on level 0 starts on the same edge where the lower flight arrives.
  // Its middle half misses the 150 mm strip at the side of the arrival square.
  const shared = (axis: "x" | "y", lower = 1200, upper = 1200, shift = 0, hole = true) => {
    const xy = (x: number, y: number, separator = ",") =>
      axis === "y" ? `${x}${separator}${y}` : `${y}${separator}${x}`;
    const size = xy(1200, 3000, "x");
    return `plan "Return" {
  component a() { stair id=s at (0,0) size ${size} dir up width ${lower} }
  component b() { stair id=s at (0,0) size ${size} dir up width ${upper} }
  component c() { stair id=s at (0,0) size ${size} dir down width ${upper} }
  level -1 { place a() as m at (${xy(1000, 2000 + shift)}) }
  level 0 {
    place b() as m at (${xy(1000, 5000)}) mirror ${axis}
    void at (${xy(1000, 2000)}) size ${size}
    ${hole ? `void at (1000,1000) size ${xy(150, 800, "x")}` : ""}
  }
  level 1 { place c() as m at (${xy(1000, 5000)}) mirror ${axis} }
}`;
  };

  it.each(["x", "y"] as const)("checks a shared head mirrored on %s without duplicating the clearance", (axis) => {
    const readings = (src: string) => {
      const d = describePlan(src, { facts: ["clearances"] });
      expect(d.ok).toBe(true);
      return d.levels![1]!.clearances!.stairs![0]!.landings;
    };
    const foot = { end: "foot", need_mm: 1200, clear_mm: 1200, by: null };
    const exact = shared(axis);
    expect(readings(exact)).toEqual([foot]);
    expect(of(exact, "W_STAIR_HEAD_VOID").map((d) => d.message)).toEqual([
      expect.stringContaining("on level 0: the floor ends 200 mm past the top step"),
    ]);
    const shifted = shared(axis, 1200, 1200, 1);
    expect(readings(shifted)).toEqual([foot, { ...foot, end: "head" }]);
    expect(of(shifted, "W_STAIR_HEAD_VOID")).toHaveLength(1);
    const clear = shared(axis, 1200, 1200, 0, false);
    expect(readings(clear)).toEqual([foot]);
    expect(of(clear, "W_STAIR_HEAD_VOID")).toEqual([]);
  });

  it("uses the incoming width for both axes of the head square", () => {
    const wide = shared("y", 1200, 800);
    expect(of(wide, "W_STAIR_HEAD_VOID").map((d) => d.hints?.[0])).toEqual([
      expect.stringContaining("1200 × 1200 mm landing"),
    ]);
    const narrow = shared("y", 800, 1200);
    expect(describePlan(narrow).ok).toBe(true);
    expect(of(narrow, "W_STAIR_HEAD_VOID")).toEqual([]);
  });

  it("a void on the landing beyond the head, not the stairwell itself", () => {
    const lower = "    stair id=st at (1000,1500) size 1000x3000 dir up";
    const upper = (v: string) => `    stair id=st at (1000,1500) size 1000x3000 dir down\n    ${v}`;
    const ds = of(twoStorey(lower, upper("void id=g at (1000,200) size 1000x1100")), "W_STAIR_HEAD_VOID");
    expect(ds.map((d) => d.message)).toEqual([
      'A void opens on the landing at the head of the stair in "Landing" on level 2: the floor ends 200 mm past the top step, where a person stepping off the flight needs 1000 mm (800 mm short).',
    ]);
    expect(ds[0]!.hints![0]).toContain("`g`");
    // The void drawn as the stairwell, or beside the head: quiet.
    expect(of(twoStorey(lower, upper("void id=g at (1000,1500) size 1000x3000")), "W_STAIR_HEAD_VOID")).toEqual([]);
    expect(of(twoStorey(lower, upper("void id=g at (2200,200) size 1000x1100")), "W_STAIR_HEAD_VOID")).toEqual([]);
  });
});

suite("W_STAIR_TOO_STEEP", () => {
  it("the least run: the fewest risers, one going fewer", () => {
    expect(minimumRun(3000, DEFAULT_RULESET)).toMatchObject({ risers: 14, going: 220, run: 2860 });
    expect(minimumRun(2640, DEFAULT_RULESET)).toMatchObject({ risers: 12, run: 2420 }); // 12 × 220 = 2640 exactly
    expect(minimumRun(2700, resolveRuleset(LINT_PROFILES["cn-residential-advisory"]))).toMatchObject({
      risers: 14,
      run: 2860,
    });
    const uk = minimumRun(2700, resolveRuleset(LINT_PROFILES["uk-residential-advisory"]));
    expect(uk!.risers).toBe(13);
    expect(uk!.going).toBeCloseTo(2700 / 13 / 0.9004, 9); // the pitch, not the 220 going, binds
    expect(minimumRun(2700, resolveRuleset(LINT_PROFILES["us-residential-advisory"]))).toMatchObject({
      risers: 14,
      run: 3302,
    });
    expect(minimumRun(150, DEFAULT_RULESET)).toMatchObject({ risers: 1, run: 0 });
  });

  it("judged against an authored height, on the storey the flight climbs from", () => {
    const src = (run: number) =>
      twoStorey(
        `    stair id=st at (2000,1200) size 1000x${run} dir up`,
        `    stair id=st at (2000,1200) size 1000x${run} dir down`,
        "  height 2800\n",
      );
    const ds = of(src(2000), "W_STAIR_TOO_STEEP");
    expect(ds.map((d) => [d.level, d.message])).toEqual([
      [
        1,
        'The stair in "Hall" on level 1 is too steep: its 2000 mm run must climb the 2800 mm storey, and at 220 mm a riser at most that is 13 risers and 12 goings of at least 220 mm, a 2640 mm run (640 mm short).',
      ],
    ]);
    expect(of(src(2650), "W_STAIR_TOO_STEEP")).toEqual([]);
  });

  it("no authored height: not judged, and the coverage report says so", () => {
    const src = twoStorey(
      "    stair id=st at (2000,1200) size 1000x1000 dir up",
      "    stair id=st at (2000,1200) size 1000x1000 dir down",
    );
    expect(of(src, "W_STAIR_TOO_STEEP")).toEqual([]);
    const stairs = lintCoverage(src)!.families.find((f) => f.family === "stairs")!;
    expect(stairs.skipped).toEqual([
      { reason: "no-storey-height", why: "the plan states no storey height", levels: [1] },
    ]);
  });
});

suite("W_SHAFT_FOOTPRINT_MISMATCH", () => {
  const pair = (lower: string, upper: string) => twoStorey(`    ${lower}`, `    ${upper}`);

  it("a stair drawn in another place, or turned, on the next storey", () => {
    const ds = of(
      pair("stair id=st at (500,1200) size 1000x3000 dir up", "stair id=st at (2500,1200) size 1000x3000 dir down"),
      "W_SHAFT_FOOTPRINT_MISMATCH",
    );
    expect(ds.map((d) => [d.level, d.message])).toEqual([
      [
        2,
        "The stair in the middle of the plan on level 2 does not stand over the run it continues from level 1: the footprints overlap by 0% of the smaller, under half.",
      ],
    ]);
    expect(ds[0]!.hints![0]).toContain("on level 1 it is at (500,1200) size 1000x3000");
    expect(
      of(
        pair("stair id=st at (500,1200) size 1000x3000 dir up", "stair id=st at (500,1200) size 3000x1000 dir down"),
        "W_SHAFT_FOOTPRINT_MISMATCH",
      ),
    ).toHaveLength(1);
    // Shifted by a wall's thickness: more than half still overlaps.
    expect(
      of(
        pair("stair id=st at (500,1200) size 1000x3000 dir up", "stair id=st at (600,1200) size 1000x3000 dir down"),
        "W_SHAFT_FOOTPRINT_MISMATCH",
      ),
    ).toEqual([]);
  });

  it("a lift car must stand in exactly the same footprint", () => {
    const lift = (x: number) =>
      pair("elevator id=lift at (500,500) size 1600x1600", `elevator id=lift at (${x},500) size 1600x1600`);
    expect(of(lift(500), "W_SHAFT_FOOTPRINT_MISMATCH")).toEqual([]);
    expect(of(lift(600), "W_SHAFT_FOOTPRINT_MISMATCH")).toHaveLength(1);
  });

  it("a one-storey plan: storey matching is skipped, as `W_STAIR_UNMATCHED`'s is", () => {
    const src = house("  stair id=st at (200,200) size 1000x1700 dir up");
    expect(lintCoverage(src)!.families.find((f) => f.family === "vertical")!.status).toBe("skipped");
  });
});

suite("a `place` turn moves none of them", () => {
  it("the same codes, on the same statements, at every quarter-turn", () => {
    const body = `  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  wall id=w_p partition thickness 100 { (0,3000) (6000,3000) }
  room id=r_hall at (0,0) size 6000x3000 label "Hall" uses hall
  room id=r_bed at (0,3000) size 6000x3000 label "Bedroom" uses bedroom
  door id=d_front at (4500,0) width 900 wall shell swing into r_hall
  door id=d_bed at (1300,3000) width 800 wall w_p swing into r_hall
  window at (3000,6000) width 1500 wall shell
  stair id=st at (900,300) size 1000x2500 dir up`;
    const placed = (rot: number) =>
      `plan "P" {\n  units mm\n  grid 50\n  component c() {\n${body}\n  }\n  place c() as g at (0,0)${rot ? ` rotate ${rot}` : ""}\n}`;
    const base = stairCodes(placed(0));
    expect(base).toEqual(["W_SWING_OVER_STAIR", "W_STAIR_NO_LANDING"]);
    for (const r of [90, 180, 270]) expect(stairCodes(placed(r)), `rotate ${r}`).toEqual(base);
  });
});

suite("bad ruleset overrides are declined, never looped on or printed", () => {
  const src = `plan "P" {
  units mm
  height 2800
  room id=r at (0,0) size 6000x6000 label "Hall" uses hall
  stair id=s at (500,500) size 1000x2000 dir up
}`;
  const bad = [
    { stairMaxRiseMm: -200 },
    { stairMaxRiseMm: 0 },
    { stairMaxRiseMm: Number.NaN },
    { stairMaxRiseMm: Number.POSITIVE_INFINITY },
    { stairMaxRiseMm: 1e-300 },
    { stairMinGoingMm: -1 },
    { stairMinGoingMm: Number.NaN },
    { stairMinGoingMm: Number.POSITIVE_INFINITY },
    { stairMaxPitchRatio: 0 },
    { stairMaxPitchRatio: -1 },
    { stairMaxPitchRatio: Number.NaN },
  ];
  it.each(bad.map((r) => [JSON.stringify(r), r] as const))("%s", (_name, r) => {
    expect(minimumRun(2800, { ...DEFAULT_RULESET, ...r })).toBeNull();
    const ds = lint(src, { ruleset: r });
    expect(ds.filter((d) => d.code === "W_STAIR_TOO_STEEP")).toEqual([]);
    for (const d of ds) expect(`${d.message} ${(d.hints ?? []).join(" ")}`).not.toMatch(/Infinity|NaN|e\+\d/);
  });

  it("a bad rise is declined too", () => {
    for (const rise of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(minimumRun(rise, DEFAULT_RULESET)).toBeNull();
  });
});

suite("hints name only what an author can write", () => {
  it("a derived wall by its rooms, an unnamed door by its rooms (walls from rooms)", () => {
    // The red team's t01: a stair against the partition `walls from rooms` derived between the hall
    // and the bedroom, beside the hall-living door; neither has an id in the source.
    const src = `plan "T1" {
  units mm
  grid 50
  room id=hall at (0,0) size 2000x4000 label "Hall" uses hall
  room id=living right-of hall align top gap 0 size 4000x4000 label "Living" uses living
  room id=bed below hall align left gap 0 size 6000x3000 label "Bedroom" uses bedroom
  walls from rooms exterior 200 partition 100
  door between hall and living at 2000 from start width 800 swing into living
  door between hall and bed at 1000 from start width 800 swing into bed
  door on hall.top at center width 900 swing into hall
  window on living.top width 1800
  window on bed.bottom width 1800
  stair id=st at (500,1000) size 1000x2700 dir up
}`;
    const ds = lint(src).filter((d) => STAIR_CODES.includes(d.code!));
    expect(ds.map((d) => d.code)).toEqual(["W_STAIR_NO_LANDING", "W_STAIR_SIDE_ENTRY"]);
    const hints = ds.flatMap((d) => d.hints ?? []).join(" ");
    expect(hints).not.toContain("|");
    expect(hints).not.toContain("door_");
    expect(hints).toContain('the partition between "hall" and "bed"');
    expect(hints).toContain('Move the door between "Hall" and "Living" along its wall');
  });
});

suite("a flight that continues upward from where the flight below arrives", () => {
  it("is owed the lower flight's head landing, read on the lower flight's footprint", () => {
    // Level 2's run is drawn 1000 mm south of level 1's; level 1's flight arrives at y 1500, where a
    // partition at y 1000 stands 450 mm off. Read on level 2's own footprint (its top at y 2500) the
    // landing would look clear.
    const src = `plan "Three" {
  units mm
  grid 50
  level 1 {
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,7000) (0,7000) close }
    room id=hall at (0,0) size 6000x7000 label "Hall" uses hall
    door id=front at (4500,7000) width 1000 wall shell
    stair id=st at (2000,1500) size 1000x3000 dir up
  }
  level 2 {
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,7000) (0,7000) close }
    wall id=w_x partition thickness 100 { (0,1000) (6000,1000) }
    room id=store at (0,0) size 6000x1000 label "Store" uses storage
    room id=land at (0,1000) size 6000x6000 label "Landing" uses circulation
    door id=d_store at (4500,1000) width 800 wall w_x
    stair id=st at (2000,2500) size 1000x3000 dir up
  }
  level 3 {
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,7000) (0,7000) close }
    room id=top at (0,0) size 6000x7000 label "Top" uses circulation
    stair id=st at (2000,2500) size 1000x3000 dir down
  }
}`;
    expect(of(src, "W_STAIR_NO_LANDING").map((d) => [d.level, d.message])).toEqual([
      [
        2,
        'The stair in "Landing" on level 2 has no landing at its head: the partition wall at y 1000 stands 450 mm past the top step, where a landing as long as the flight is wide needs 1000 mm (550 mm short).',
      ],
    ]);
    // The partition moved 600 mm north: 1050 mm clear of the arriving head, quiet.
    expect(
      of(
        src
          .replace("(0,1000) (6000,1000)", "(0,400) (6000,400)")
          .replace("size 6000x1000 label", "size 6000x400 label")
          .replace("at (0,1000) size 6000x6000", "at (0,400) size 6000x6600")
          .replace("(4500,1000) width 800 wall w_x", "(4500,400) width 800 wall w_x"),
        "W_STAIR_NO_LANDING",
      ),
    ).toEqual([]);
  });
});

suite("a curved wall near a landing", () => {
  it("is not measured: the landing is not judged and the coverage report says so", () => {
    const src = `plan "P" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) arc (0,4000) radius 10000 cw close }
  room id=r at (0,0) size 6000x4000 label "Hall" uses hall
  door id=d at (3000,0) width 900 wall shell
  stair id=st at (2500,500) size 1000x3000 dir up
}`;
    expect(of(src, "W_STAIR_NO_LANDING")).toEqual([]);
    const stairs = lintCoverage(src)!.families.find((f) => f.family === "stairs")!;
    expect(stairs.skipped!.map((s) => s.reason)).toContain("curved-landing-wall");
  });
});

suite("the counted work", () => {
  it("is a count, charged before the work", () => {
    expect(Number.isInteger(MAX_STAIR_WORK)).toBe(true);
    expect(MAX_STAIR_WORK).toBeGreaterThan(200_000);
  });

  it("charges every landing one read of each outdoor surface, near it or not (RM9.31)", { timeout: 60_000 }, () => {
    // A thousand straight stairs on one floor, each owing its foot: n × (wall pieces + 1 room +
    // outdoor surfaces + 1). With 1997 wall pieces, one surface brings each landing to exactly the
    // 2000 its share of the budget is; a second is one over. Every landing stands in the room, so none
    // measures the ground and nothing more is charged.
    expect(MAX_STAIR_WORK / 1000).toBe(2000);
    expect(refusedAtBudget(1)).toBe(false);
    expect(refusedAtBudget(2)).toBe(true);
  });

  it("charges measuring the ground before it runs, and only to a landing that reads it", { timeout: 60_000 }, () => {
    // The same storey exactly at the budget, one stair moved off the room so its foot stands on the
    // paving: measuring that ground is work the budget no longer has. The ground covers the landing,
    // so the plan is only refused if the measure is charged.
    const onPaving = "  stair id=s0 at (100,87000) size 1000x3000 dir up";
    expect(refusedAtBudget(1, onPaving)).toBe(true);
    // With one wall piece fewer a thousand units are left: the 4 ring edges read and `groundWork` for
    // the two edges that cross the band's depths (none reaching into it, one ring) fit.
    expect(4 + groundWork(0, 2, 1)).toBe(22);
    expect(refusedAtBudget(1, onPaving, 1997)).toBe(false);
    // 999 stairs leave 2000 units. A sawtooth edge across the landing costs 13 ring edges to read, and
    // `groundWork` for the edges reaching into the band far more: the storey is declined, which it
    // would not be if that measure were not charged.
    const saw = Array.from({ length: 11 }, (_, i) => `(${1000 - i * 100},${90600 + (i % 2) * 100})`).join(" ");
    const sawtooth = `  outdoor paving polygon (0,90000) (1000,90000) ${saw}`;
    expect(refusedAtBudget(1, onPaving, 1998, { count: 999 })).toBe(false);
    expect(refusedAtBudget(1, onPaving, 1998, { count: 999, first: sawtooth })).toBe(true);
  });

  it("charges the edges of a room crossing the landing before measuring the band", () => {
    // The near boundary oscillates between 600 and 620 mm past the step.
    // At 28 points, 29 edges enter the band and two others cross its depths.
    const plan = (count: number) => {
      const saw = Array.from({ length: count }, (_, i) => `(${1740 - 14 * i},${4600 + (i % 2) * 20})`).join(" ");
      return `plan "Floor" {
  room polygon (0,0) (4000,0) (4000,4600) ${saw} (0,4600)
  stair at (1000,1000) size 1000x3000 dir up
}`;
    };
    const reasons = (src: string) =>
      lintCoverage(src)!
        .families.find((f) => f.family === "stairs")!
        .skipped?.map((s) => s.reason) ?? [];
    expect(reasons(plan(28))).not.toContain("stair-budget");
    expect(of(plan(28), "W_STAIR_NO_LANDING")[0]!.message).toContain("the floor ends 600 mm");
    expect(reasons(plan(29))).toContain("stair-budget");
  });

  it("an interior stair is judged whatever ground lies round the building (the 2026-11-29 review's 37-gon lawn)", () => {
    // A lawn with 37 edges round an 8 m hall: its ground is never read for a landing in the hall, so
    // none of it is charged, and the partition 400 mm past the foot is reported.
    const ring = Array.from({ length: 37 }, (_, i) => {
      const a = (2 * Math.PI * i) / 37;
      return `(${Math.round(4000 + 20000 * Math.cos(a))},${Math.round(4000 + 20000 * Math.sin(a))})`;
    }).join(" ");
    const src = `plan "P" {\n  units mm\n  outdoor lawn polygon ${ring}\n  room id=r at (0,0) size 8000x8000 label "Hall" uses hall\n  walls from rooms exterior 200 partition 100\n  wall id=p partition thickness 100 { (0,3350) (8000,3350) }\n  stair id=s0 at (500,500) size 1000x2400 dir up\n}`;
    const family = lintCoverage(src)!.families.find((f) => f.family === "stairs")!;
    expect((family.skipped ?? []).map((s) => s.reason)).not.toContain("stair-budget");
    expect(of(src, "W_STAIR_NO_LANDING").map((d) => d.message)).toEqual([
      'The stair in "Hall" has no landing at its foot: the partition wall at y 3350 stands 400 mm past the bottom step, where a landing as long as the flight is wide needs 1000 mm (600 mm short).',
    ]);
  });
});

/**
 * Is the stair work of a storey declined: a thousand straight stairs in one room, each owing its foot,
 * a zigzag wall of `points - 1` pieces (1997 by default) and `surfaces` outdoor paving squares far
 * below the room, so each landing costs those pieces + 1 room + `surfaces` + 1. `replace` stands in
 * for stair `s0`.
 */
function refusedAtBudget(
  surfaces: number,
  replace?: string,
  points = 1998,
  { count = 1000, first }: { count?: number; first?: string } = {},
): boolean {
  const place = (i: number): [number, number] => [500 + (i % 40) * 3000, 500 + Math.floor(i / 40) * 3000];
  const stairs = Array.from({ length: count }, (_, i) => {
    const [x, y] = place(i);
    return i === 0 && replace !== undefined ? replace : `  stair id=s${i} at (${x},${y}) size 1000x3000 dir up`;
  }).join("\n");
  const zigzag = Array.from({ length: points }, (_, i) => `(${i * 50},${-1000 - (i % 2) * 100})`);
  const ground = Array.from({ length: surfaces }, (_, i) =>
    i === 0 && first !== undefined ? first : `  outdoor paving at (${i * 2000},90000) size 1000x1000`,
  ).join("\n");
  const src = `plan "P" {\n  units mm\n  room id=r at (0,0) size 120000x80000\n  wall id=w exterior thickness 10 { ${zigzag.join(" ")} }\n${stairs}\n${ground}\n}\n`;
  const family = lintCoverage(src)!.families.find((f) => f.family === "stairs")!;
  return (family.skipped ?? []).some((s) => s.reason === "stair-budget");
}
