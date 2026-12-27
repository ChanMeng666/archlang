/**
 * `describe --facts headroom` (card RM9.73): each room's floor between finished faces by clear-height
 * band under a declared roof lining, the lines between the bands and the floor no lining covers
 * (`src/analyze/headroom.ts`; conventions C1–C10 of `docs/plans/product-roadmap/design/sloped-ceilings.md`).
 *
 * Held here: the design's 6 m × 4 m pair (12/8/4 m² becomes 16/8/0, F = 24 m²) against its closed form; the
 * constructed reference section with `slope 3/4` before and after, every line position; a ridge exactly at
 * 2 m (no line), a flat collar exactly at 2 m (a seam line, the collar in the upper band) and a room wholly
 * under it (no line at all); a room partly outside the lining (`uncovered_m2` with its reason) and one with
 * none (`no-lining`, never zeros); an interior partition and a `void` taken out of the floor, the bands summing
 * to `net_area_m2`; a curved wall and a round room refused with their reasons; a placed import under every D4
 * frame (areas equal, lines carried by the frame); a nondefault `datum` (nothing moves) and a storey of its own;
 * both legacy roof spellings; the CLI's `--facts headroom`; and repeated runs byte for byte. The meter is
 * `test/headroom-meter.test.ts`; the byte law with the fact off is `test/headroom-byte-identity.test.ts`.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe,
  type HeadroomFacts,
  makeVirtualWorld,
  resolvePlan,
  type SceneSummary,
} from "../src/index.js";
import { makeFrame, tp } from "../src/frame.js";
import { HEADROOM_THRESHOLDS_MM, measureHeadroom } from "../src/analyze/headroom.js";
import type { ResolvedPlan } from "../src/ir.js";

const GABLE = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8").replace(/\r\n/g, "\n");
const RAISED = GABLE.replace("eaves 600 ceiling 500", "eaves 1000 ceiling 1000");

const facts = (src: string, world = makeVirtualWorld({})): HeadroomFacts => {
  const d = describe(src, { facts: ["headroom"], world });
  expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
  return d.headroom!;
};
const room = (src: string, id: string) => facts(src).rooms.find((r) => r.id === id)!;
/** Each line as `"<t>@x,y-x,y"`. */
const linesOf = (r: {
  lines?: {
    threshold_mm: number;
    from: { x: number; y: number };
    to: { x: number; y: number };
  }[];
}) => r.lines!.map((l) => `${l.threshold_mm}@${l.from.x},${l.from.y}-${l.to.x},${l.to.y}`);

/** The design's constructed attic: inner faces x 0..5000, y 0..4500, walls 300 on the centreline. */
const ATTIC = (body: string, roof: string) => `plan "Attic" {
  units mm
  wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
${body}
  ${roof}
}
`;
const WHOLE = "  room id=attic at (-150,-150) size 5300x4800";
const BEFORE = "roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300";
const AFTER = "roof overhang 400 ridge y pitch 45 eaves 1000 ceiling 1100 slope 3/4 flat 2500";

suite("the 6 m × 4 m pair", () => {
  /** The design's Method 2, closed form: A(t) = L · clamp(W − 2(t − h0)/s, 0, W), with F = W·L. */
  const closedForm = (h0: number) => {
    const [W, L, s] = [6, 4, 1];
    const A = (t: number) => L * Math.min(W, Math.max(0, W - (2 * (t - h0)) / s));
    return {
      from_2_m2: A(2),
      from_1_to_2_m2: A(1) - A(2),
      under_1_m2: W * L - A(1),
    };
  };

  it("existing (kneewall 0.50 m): 12 / 8 / 4 m², F = 24 m², the 1 m lines 0.50 m and the 2 m lines 1.50 m in", () => {
    const r = room(GABLE, "attic");
    expect(r.floor_m2).toBe(24);
    expect(r.bands).toEqual({
      from_2_m2: 12,
      from_1_to_2_m2: 8,
      under_1_m2: 4,
    });
    expect(r.bands).toEqual(closedForm(0.5));
    expect("uncovered_m2" in r).toBe(false);
    expect(linesOf(r)).toEqual([
      "1000@500,0-500,4000",
      "1000@5500,0-5500,4000",
      "2000@1500,0-1500,4000",
      "2000@4500,0-4500,4000",
    ]);
  });

  it("raised 0.50 m: 16 / 8 / 0 m², the 1 m line at the walls is no line", () => {
    const r = room(RAISED, "attic");
    expect(r.floor_m2).toBe(24);
    expect(r.bands).toEqual({
      from_2_m2: 16,
      from_1_to_2_m2: 8,
      under_1_m2: 0,
    });
    expect(r.bands).toEqual(closedForm(1));
    expect(linesOf(r)).toEqual(["2000@1000,0-1000,4000", "2000@5000,0-5000,4000"]);
  });

  it("the thresholds are the design's 1.00 m and 2.00 m, and reported", () => {
    expect(HEADROOM_THRESHOLDS_MM).toEqual([1000, 2000]);
    expect(facts(GABLE).thresholds_mm).toEqual([1000, 2000]);
  });
});

suite("the constructed reference section, slope 3/4", () => {
  it("before: 8.10 / 12.00 / 2.40 m² of 22.50, lines at x 0.2667, 1.60, 3.40 and 4.7333 m", () => {
    const r = room(ATTIC(WHOLE, BEFORE), "attic");
    expect(r.floor_m2).toBe(22.5);
    expect(r.bands).toEqual({
      from_2_m2: 8.1,
      from_1_to_2_m2: 12,
      under_1_m2: 2.4,
    });
    expect(linesOf(r)).toEqual([
      "1000@266.67,0-266.67,4500",
      "1000@4733.33,0-4733.33,4500",
      "2000@1600,0-1600,4500",
      "2000@3400,0-3400,4500",
    ]);
  });

  it("after: 11.70 / 10.80 / 0 m², the 2 m lines at x 1.20 and 3.80 m, no 1 m line; the collar meets the slope at 1.8667 m, no band line", () => {
    const r = room(ATTIC(WHOLE, AFTER), "attic");
    expect(r.floor_m2).toBe(22.5);
    expect(r.bands).toEqual({
      from_2_m2: 11.7,
      from_1_to_2_m2: 10.8,
      under_1_m2: 0,
    });
    // The meeting line (d = 1.40/0.75 = 1.8667 m) joins two patches of the from-2-m band: no line there.
    expect(linesOf(r)).toEqual(["2000@1200,0-1200,4500", "2000@3800,0-3800,4500"]);
  });
});

suite("ridges, collars and thresholds", () => {
  it("a ridge at exactly 2 m: the ridge is in the upper band but has no area, so there is no 2 m line", () => {
    // 800 + 0.48 × 2500 = 2000 at the ridge.
    const r = room(ATTIC(WHOLE, "roof overhang 400 ridge y pitch 45 eaves 1000 ceiling 800 slope 0.48"), "attic");
    expect(r.bands).toEqual({
      from_2_m2: 0,
      from_1_to_2_m2: 18.75,
      under_1_m2: 3.75,
    });
    expect(linesOf(r)).toEqual(["1000@416.67,0-416.67,4500", "1000@4583.33,0-4583.33,4500"]);
  });

  it("a ridge crossing the room along x: the lines run along x, mirrored about the ridge", () => {
    const r = room(
      ATTIC(WHOLE, "roof overhang 400 ridge x pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300"),
      "attic",
    );
    // Across y (4.50 m): the 1 m lines 0.2667 m in, the 2 m lines 1.60 m in, the collar 0.50 m wide.
    expect(linesOf(r)).toEqual([
      "1000@0,266.67-5000,266.67",
      "1000@0,4233.33-5000,4233.33",
      "2000@0,1600-5000,1600",
      "2000@0,2900-5000,2900",
    ]);
    expect(r.bands!.under_1_m2).toBe(2.67);
  });

  it("a flat collar at exactly 2 m is in the upper band, and its seam with the slope is the 2 m line", () => {
    const r = room(
      ATTIC(WHOLE, "roof overhang 400 ridge y pitch 45 eaves 1000 ceiling 1100 slope 3/4 flat 2000"),
      "attic",
    );
    expect(r.bands).toEqual({
      from_2_m2: 11.7,
      from_1_to_2_m2: 10.8,
      under_1_m2: 0,
    });
    expect(linesOf(r)).toEqual(["2000@1200,0-1200,4500", "2000@3800,0-3800,4500"]);
  });

  it("a room wholly under a collar at exactly 2 m: all from 2 m, no internal line", () => {
    const src = ATTIC(
      "  room id=mid at (1300,0) size 2400x4500",
      "roof overhang 400 ridge y pitch 45 eaves 1000 ceiling 1100 slope 3/4 flat 2000",
    );
    const r = room(src, "mid");
    expect(r.bands).toEqual({
      from_2_m2: 10.8,
      from_1_to_2_m2: 0,
      under_1_m2: 0,
    });
    expect(r.lines).toEqual([]);
  });
});

suite("coverage, partitions and holes", () => {
  it("a room partly outside the lining: bands for the covered floor, the rest uncovered with its reason", () => {
    const src = ATTIC("  room id=attic at (-150,-150) size 5300x6800", BEFORE);
    const r = room(src, "attic");
    expect(r.bands).toEqual({
      from_2_m2: 8.1,
      from_1_to_2_m2: 12,
      under_1_m2: 2.4,
    });
    expect(r.uncovered_reason).toBe("no-lining");
    // Beyond the shell's centreline (y 4650..6650) less the wall's outer half: 5300 × 1850.
    expect(r.uncovered_m2).toBe(9.81);
    const d = describe(src, { facts: ["headroom"] });
    expect(r.floor_m2! + r.uncovered_m2!).toBeCloseTo(d.rooms[0]!.net_area_m2!, 6);
  });

  it("an uncovered sliver that rounds to 0.00 m² is not reported (no `uncovered_m2: 0` with a reason)", () => {
    const r = room(ATTIC("  room id=a at (-150,-150) size 5300x4950.5", BEFORE), "a");
    expect(r.floor_m2).toBe(22.5);
    expect("uncovered_m2" in r).toBe(false);
    expect("uncovered_reason" in r).toBe(false);
  });

  it("a room with no lining over it is omitted with a reason and carries no figure", () => {
    const r = room(ATTIC(`${WHOLE}\n  room id=porch at (-150,4650) size 5300x2000`, BEFORE), "porch");
    expect(r).toEqual({ id: "porch", omitted: "no-lining" });
  });

  it("an interior partition takes its half out of each room: the bands sum to each room's net area", () => {
    const src = ATTIC(
      "  room id=a at (-150,-150) size 2650x4800\n  room id=b at (2500,-150) size 2650x4800\n" +
        "  wall id=p partition thickness 100 { (2500,-150) (2500,4650) }",
      BEFORE,
    );
    const d = describe(src, { facts: ["headroom"] });
    const [a, b] = d.headroom!.rooms;
    // Room a runs from the shell's inner face (x 0) to the partition's face (x 2450).
    expect(a!.bands).toEqual({
      from_2_m2: 3.83,
      from_1_to_2_m2: 6,
      under_1_m2: 1.2,
    });
    expect(b!.bands).toEqual(a!.bands);
    expect(a!.floor_m2).toBe(d.rooms[0]!.net_area_m2);
    expect(b!.floor_m2).toBe(d.rooms[1]!.net_area_m2);
    expect(linesOf(a!)).toEqual(["1000@266.67,0-266.67,4500", "2000@1600,0-1600,4500"]);
    expect(linesOf(b!)).toEqual(["1000@4733.33,0-4733.33,4500", "2000@3400,0-3400,4500"]);
  });

  it("a partition crossing a band line cuts the line at its faces", () => {
    const src = ATTIC(`${WHOLE}\n  wall id=p partition thickness 100 { (0,2000) (2000,2000) }`, BEFORE);
    const r = room(src, "attic");
    expect(linesOf(r).filter((l) => l.startsWith("2000@1600"))).toEqual([
      "2000@1600,0-1600,1950",
      "2000@1600,2050-1600,4500",
    ]);
    expect(r.floor_m2).toBe(22.3);
  });

  it("a void is no floor: its footprint leaves the band it stands in, and the line across it", () => {
    const r = room(ATTIC(`${WHOLE}\n  void id=v at (1000,1000) size 1000x1000`, BEFORE), "attic");
    // x 1000..1600 is 1–2 m, 1600..2000 from 2 m: 0.6 and 0.4 m² out.
    expect(r.bands).toEqual({
      from_2_m2: 7.7,
      from_1_to_2_m2: 11.4,
      under_1_m2: 2.4,
    });
    expect(linesOf(r).filter((l) => l.startsWith("2000@1600"))).toEqual([
      "2000@1600,0-1600,1000",
      "2000@1600,2000-1600,4500",
    ]);
  });
});

suite("refusals", () => {
  it("a curved wall near the room: `curved-wall`, no figures", () => {
    const src = ATTIC(
      `${WHOLE}\n  wall id=c partition thickness 100 { (1000,1000)\n    arc (3000,1000) radius 1500 }`,
      BEFORE,
    );
    expect(room(src, "attic")).toEqual({ id: "attic", omitted: "curved-wall" });
  });

  it("a round room: `curved-room`", () => {
    expect(room(ATTIC("  room id=r circle at (2500,2250) radius 1500", BEFORE), "r")).toEqual({
      id: "r",
      omitted: "curved-room",
    });
  });

  it("both legacy roof spellings declare no lining: every room is `no-lining`", () => {
    for (const roof of ["roof overhang 400", "roof polygon (-550,-550) (5550,-550) (5550,5050) (-550,5050)"])
      expect(facts(ATTIC(WHOLE, roof)).rooms).toEqual([{ id: "attic", omitted: "no-lining" }]);
    // A declared roof with no `ceiling` has no lining either.
    expect(facts(ATTIC(WHOLE, "roof overhang 400 ridge y pitch 30")).rooms).toEqual([
      { id: "attic", omitted: "no-lining" },
    ]);
  });
});

suite("frames, storeys and datums", () => {
  it("a placed import under every D4 frame: the same areas, each line carried by the frame", () => {
    const world = makeVirtualWorld({ "m.arch": GABLE });
    const raw = room(GABLE, "attic");
    const key = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      [`${a.x},${a.y}`, `${b.x},${b.y}`].sort().join("-");
    for (const rotate of [0, 90, 180, 270] as const)
      for (const mirror of [undefined, "x", "y"] as const) {
        const extra = `${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`;
        const src = `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700)${extra}\n}\n`;
        const got = facts(src, world).rooms[0]!;
        const f = makeFrame({
          origin: { x: 1300, y: -700 },
          rotate,
          ...(mirror ? { mirror } : {}),
          prefix: "g",
          component: "m",
        });
        expect(got.bands, extra).toEqual(raw.bands);
        expect(got.floor_m2).toBe(raw.floor_m2);
        const want = raw.lines!.map((l) => `${l.threshold_mm}:${key(tp(f, l.from), tp(f, l.to))}`).sort();
        expect(got.lines!.map((l) => `${l.threshold_mm}:${key(l.from, l.to)}`).sort(), extra).toEqual(want);
      }
  });

  const TWO = (extra: string) => `plan "Two" {
  units mm
  level 1 "Ground" {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=hall at (-150,-150) size 5300x4800
  }
  level 2 "Attic" {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=attic at (-150,-150) size 5300x4800
    ${BEFORE}
  }
${extra}}
`;

  it("on its own storey: the attic measured on level 2, the ground floor unlined; the top repeats level 1", () => {
    const d = describe(TWO(""), { facts: ["headroom"] });
    expect(d.levels!.map((l) => l.headroom!.rooms.map((r) => r.omitted ?? r.floor_m2))).toEqual([
      ["no-lining"],
      [22.5],
    ]);
    expect(d.headroom).toEqual(d.levels![0]!.headroom);
    expect(d.levels![1]!.headroom!.rooms[0]!.bands).toEqual({
      from_2_m2: 8.1,
      from_1_to_2_m2: 12,
      under_1_m2: 2.4,
    });
  });

  /** An upper floor of `height` under a low loft with a 200 mm slab: its clear height is `height − 200`. */
  const UNDER = (height: number) => `plan "Under" {
  units mm
  level 1 "Upper" height ${height} {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=upper at (-150,-150) size 5300x4800
    roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4
  }
  level 2 "Loft" height 1500 slab 200 {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=loft at (-150,-150) size 5300x4800
  }
}
`;
  const upper = (height: number) => {
    const d = describe(UNDER(height), { facts: ["headroom"] });
    expect(d.diagnostics.filter((x) => x.severity === "error")).toEqual([]);
    return { r: d.levels![0]!.headroom!.rooms[0]!, clear: d.levels![0]!.heights?.clear_height };
  };

  const bare = (height: number) => UNDER(height).replace(" slab 200", "");

  it("caps a lining at the written height without inventing a clear height or capping the top storey", () => {
    const src = bare(1900).replace("size 5300x4800", "size 5300x4800 uses bedroom");
    const d = describe(src, { facts: ["headroom", "woflv"] });
    expect(d.diagnostics).toEqual([]);
    expect(d.heights).not.toHaveProperty("clear_height");
    const r = d.headroom!.rooms[0]!;
    // Only the two 800..1000 mm strips are below 1 m: 2 × (0.2 / 0.75) × 4.5 = 2.4 m².
    expect(r.bands).toEqual({ from_2_m2: 0, from_1_to_2_m2: 20.1, under_1_m2: 2.4 });
    expect(linesOf(r)).toEqual(["1000@266.67,0-266.67,4500", "1000@4733.33,0-4733.33,4500"]);
    expect(d.woflv!.rooms[0]!.counted_m2).toBe(10.05);
    const drawn = compile(src, { overlays: ["headroom", "woflv"] }).pages![0]!.svg;
    expect(drawn).toContain(">1.00 m<");
    expect(drawn).not.toContain(">2.00 m<");
    expect(drawn).toContain(">10.05<");
    // The top storey's own lining still reaches its 2.30 m flat.
    const top = describe(TWO("").replace('level 2 "Attic"', 'level 2 "Attic" height 1900'), { facts: ["headroom"] });
    expect(top.levels![1]!.headroom!.rooms[0]!.bands).toEqual({
      from_2_m2: 8.1,
      from_1_to_2_m2: 12,
      under_1_m2: 2.4,
    });
  });

  it("keeps the upper band at each exact height, including a plan height and a missing slab above", () => {
    const inherited = bare(1000).replace('level 1 "Upper" height 1000', 'height 1000\n  level 1 "Upper"');
    expect(room(bare(999), "upper").bands).toEqual({ from_2_m2: 0, from_1_to_2_m2: 0, under_1_m2: 22.5 });
    expect(room(inherited, "upper").bands!.from_1_to_2_m2).toBe(20.1);
    expect(room(bare(2000), "upper").bands!.from_2_m2).toBe(8.1);
    const d = describe(bare(1999).replace("height 1500", "height 1500 clear 1300"), { facts: ["headroom"] });
    expect(d.heights?.clear_height_omitted).toBe("no-slab-above");
    expect(d.headroom!.rooms[0]!.bands!.from_2_m2).toBe(0);
  });

  const warnings = (plan: string) => {
    const c = compile(plan, { overlays: ["headroom"] });
    expect(c.errors).toEqual([]);
    return c.diagnostics.filter((w) => w.code === "W_HEADROOM_NOT_DRAWN");
  };

  it("omits the room and withholds its WoFlV area when the slab leaves no clear height", () => {
    const src = UNDER(1900).replace("slab 200", "slab 1900");
    const d = describe(src, { facts: ["headroom", "woflv"] });
    expect(d.heights?.clear_height_omitted).toBe("slab-above-too-thick");
    expect(d.headroom!.rooms).toEqual([{ id: "upper", omitted: "slab-above-too-thick" }]);
    expect(d.woflv!.rooms).toEqual([{ id: "upper", withheld: "coverage", withheld_by: ["slab-above-too-thick"] }]);
    expect(d.woflv!.totals).toEqual({});
    expect(d.levels![1]!.headroom!.rooms[0]!.floor_m2).toBe(9.3);
    expect(warnings(src)).toMatchObject([{ level: 1, message: expect.stringContaining("slab") }]);
    expect(warnings(UNDER(1900))).toEqual([]);
    // A roof plane is enough, even with no lining. The loft reads the outer surface.
    expect(warnings(src.replace(" ceiling 800 slope 3/4", ""))).toMatchObject([
      { level: 1, message: expect.stringContaining("slab") },
      { level: 2, message: expect.stringContaining("no lining") },
    ]);
    // A written clear still stands, even if the slab would leave no space.
    const written = src.replace("height 1900", "height 1900 clear 950");
    expect(room(written, "upper").bands!.under_1_m2).toBe(22.5);
  });

  it("names a covered terrace when a slab prevents measurement and explains which levels to edit", () => {
    const src = UNDER(1900)
      .replace("slab 200", "slab 1900")
      .replace("size 5300x4800", 'size 5300x4800 label "Covered terrace"');
    expect(warnings(src)).toMatchObject([
      {
        level: 1,
        message: expect.stringContaining('room "Covered terrace"'),
        hints: [
          expect.stringContaining("slab-above-too-thick"),
          expect.stringContaining(
            "Raise this level's `height` or reduce the `slab` on the level above. A known `clear`",
          ),
        ],
      },
    ]);
    // All three edits restore the measurement. An explicit clear leaves the slab conflict.
    const clear = src.replace("height 1900", "height 1900 clear 1750");
    expect(compile(clear).diagnostics.map((d) => d.code)).toContain("W_STOREY_TOO_LOW");
    for (const plan of [src.replace("height 1900", "height 2500"), src.replace("slab 1900", "slab 200"), clear]) {
      expect(room(plan, "upper").floor_m2).toBe(22.5);
      expect(warnings(plan)).toEqual([]);
    }
    const bareRoof = src.replace(" ceiling 800 slope 3/4", "");
    expect(warnings(bareRoof).map((d) => d.level)).toEqual([2]);
    // The lining ends at x = 5000. Just touching its box still leaves the deck uncovered.
    const deck = src
      .replace("Covered terrace", "Deck")
      .replace("at (-150,-150) size 5300x4800", "at (5000,0) size 1500x1500");
    expect(warnings(deck)).toEqual([]);
    expect(warnings(deck.replace("(5000,0)", "(4999,0)"))).toMatchObject([{ level: 1 }]);
  });

  it("checks a slab before room curvature", () => {
    const src = UNDER(1900).replace("at (-150,-150) size 5300x4800", "circle at (2500,2250) radius 1500");
    const thick = src.replace("slab 200", "slab 1901");
    expect(room(src, "upper").omitted).toBe("curved-room");
    expect(room(thick, "upper").omitted).toBe("slab-above-too-thick");
    expect(warnings(thick)).toMatchObject([{ level: 1, message: expect.stringContaining("slab") }]);
  });

  it("warns across the roofed storey for a thick slab, skipping uncovered open air and an outline alone", () => {
    const src = UNDER(1900)
      .replace("slab 200", "slab 1901")
      .replace(
        "    roof",
        `    room id=wing at (6000,0) size 1500x1500 label "Wing"
    room id=patio at (6000,2000) size 1500x1500 label "Terrace"
    roof`,
      );
    expect(warnings(src).map((w) => [w.level, w.hints![0]])).toEqual([
      [1, 'The room is `upper`; `describe --facts headroom` reports it with `omitted: "slab-above-too-thick"`.'],
      [1, 'The room is `wing`; `describe --facts headroom` reports it with `omitted: "slab-above-too-thick"`.'],
    ]);
    const eaves = src.replace(" ridge y pitch 45 eaves 600 ceiling 800 slope 3/4", "");
    expect(warnings(eaves)).toEqual([]);
    expect(warnings(eaves.replace("roof overhang 400", ""))).toEqual([]);
  });

  it("caps a carried lining on the middle storey and keeps its ridge when a thick slab prevents measurement", () => {
    const src = bare(1000)
      .replace("height 1500", "height 900")
      .replace("  }\n}\n", "  }\n  level 3 height 2000 { room id=top at (0,0) size 5000x4500 }\n}\n");
    const middle = (plan: string) => describe(plan, { facts: ["headroom"] }).levels![1]!.headroom!.rooms[0]!;
    // The floor at 1 m loses the two low strips. All the remaining 20.1 m² lie under a 900 mm cap.
    expect(middle(src)).toMatchObject({
      no_headroom_m2: 2.4,
      bands: { from_2_m2: 0, from_1_to_2_m2: 0, under_1_m2: 20.1 },
    });
    const thick = src.replace("height 2000", "height 2000 slab 901");
    expect(middle(thick)).toEqual({ id: "loft", omitted: "slab-above-too-thick" });
    const page = compile(thick, { overlays: ["headroom", "woflv"] }).pages![1]!;
    expect(page.scene.nodes.some((n) => n.overlay && n.layerName === "A-ROOF")).toBe(true);
    expect(page.svg).toContain("WoFlV AREAS");
    expect(page.svg).not.toContain("A-CLNG-HGHT");
    expect(warnings(thick)).toMatchObject([{ level: 2, message: expect.stringContaining("slab") }]);

    // There is no lining on this level. Both a carried lining and a carried outer roof cover the veranda.
    const veranda = thick.replace(
      "room id=loft at (-150,-150) size 5300x4800",
      'room id=loft at (-150,-150) size 5300x4800 label "Veranda"',
    );
    for (const plan of [veranda, veranda.replace(" ceiling 800 slope 3/4", "")]) {
      expect(warnings(plan).filter((w) => w.level === 2)).toMatchObject([
        { message: expect.stringContaining('room "Veranda" on level 2: the slab above leaves no clear height') },
      ]);
    }

    // An outline that blocks the lower roof still points to the offending statement.
    for (const roof of ["roof overhang 300", "roof polygon (-400,-400) (5500,-400) (5500,5000) (-400,5000)"]) {
      const outlined = thick.replace("    room id=loft", `    ${roof}\n    room id=loft`);
      expect(middle(outlined)).toEqual({ id: "loft", omitted: "roof-outline" });
      const round = outlined.replace(
        "room id=loft at (-150,-150) size 5300x4800",
        "room id=loft circle at (2500,2250) radius 1500",
      );
      expect(middle(round).omitted).toBe("roof-outline");
      expect(middle(round.replace("slab 901", "slab 200")).omitted).toBe("curved-room");
      const warning = warnings(outlined).find((w) => w.level === 2)!;
      expect(warning.hints).toEqual([expect.stringContaining("roof-outline"), expect.stringContaining("no planes")]);
      const { span } = warning.relatedSpans![0]!;
      expect(outlined.slice(span.start, span.end)).toBe(roof);
    }
    const hip = thick.replace(
      "ridge y pitch 45 eaves 600 ceiling 800 slope 3/4",
      "edges eave eave eave eave pitch 45 eaves 600 ceiling 800",
    );
    expect(middle(hip)).toEqual({ id: "loft", omitted: "roof-not-carried" });
    expect(warnings(hip).find((w) => w.level === 2)!.relatedSpans).toMatchObject([
      { message: "this roof has a nonrectangular patch" },
    ]);
  });

  it("a storey above caps the lining at the clear height describe reports (C5): 1.70 m reads no 2 m band", () => {
    const { r, clear } = upper(1900);
    expect(clear).toBe(1700);
    // The lining runs on to 2.675 m at the ridge, but the loft's slab stands at 1.70 m.
    expect(r.bands).toEqual({ from_2_m2: 0, from_1_to_2_m2: 20.1, under_1_m2: 2.4 });
    expect(linesOf(r)).toEqual(["1000@266.67,0-266.67,4500", "1000@4733.33,0-4733.33,4500"]);
  });

  it("a cap at exactly 2 m is a flat at the threshold: in the upper band, the 2 m lines where the slope reaches it", () => {
    const { r, clear } = upper(2200);
    expect(clear).toBe(2000);
    // 2 m is reached at x 1.60 and 3.40 m; the capped middle reads exactly 2 m, the upper band.
    expect(r.bands).toEqual({ from_2_m2: 8.1, from_1_to_2_m2: 12, under_1_m2: 2.4 });
    expect(linesOf(r)).toEqual([
      "1000@266.67,0-266.67,4500",
      "1000@4733.33,0-4733.33,4500",
      "2000@1600,0-1600,4500",
      "2000@3400,0-3400,4500",
    ]);
  });

  it("a cap above the lining (a 2.40 m clear upper floor) changes nothing", () => {
    const { r, clear } = upper(2600);
    expect(clear).toBe(2400);
    const alone = room(ATTIC(WHOLE, "roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4"), "attic");
    expect(r.bands).toEqual(alone.bands);
    expect(r.lines).toEqual(alone.lines);
  });

  it("the loft above it, with no roof of its own, reads that lining lowered by the storey's height", () => {
    // The lining is 800 + 0.75·x from either inner face, 5000 apart and 4500 deep: it meets the loft's floor at
    // (height − 800) / 0.75. The loft stays under 1 m: the ridge is 2675 − height above its floor.
    for (const [height, x, floor, none] of [
      [1900, 1466.67, 9.3, 13.2],
      [2200, 1866.67, 5.7, 16.8],
      [2600, 2400, 0.9, 21.6],
    ] as const) {
      const d = describe(UNDER(height), { facts: ["headroom"] });
      const r = d.levels![1]!.headroom!.rooms[0]!;
      expect(r, `${height}`).toEqual({
        id: "loft",
        floor_m2: floor,
        bands: { from_2_m2: 0, from_1_to_2_m2: 0, under_1_m2: floor },
        no_headroom_m2: none,
        lines: [x, 5000 - x].map((at) => ({
          threshold_mm: 0,
          from: { x: expect.closeTo(at, 2), y: 0 },
          to: { x: expect.closeTo(at, 2), y: 4500 },
        })),
      });
    }
  });

  it("a nondefault datum moves no clear height: heights are above the storey's own floor (C1)", () => {
    const strip = (d: SceneSummary) => JSON.stringify(d.levels!.map((l) => l.headroom));
    const plain = describe(TWO(""), { facts: ["headroom"] });
    for (const datum of ["  datum level 2\n", "  datum level 1\n"])
      expect(strip(describe(TWO(datum), { facts: ["headroom"] }))).toBe(strip(plain));
  });
});

suite("the fact as a surface", () => {
  it("absent unless asked for, and the same bytes on a second run", () => {
    expect("headroom" in describe(GABLE)).toBe(false);
    const once = JSON.stringify(describe(GABLE, { facts: ["headroom"] }));
    expect(JSON.stringify(describe(GABLE, { facts: ["headroom"] }))).toBe(once);
  });

  it("the unrounded measure sums its bands exactly to the rounded floor", () => {
    const d = describe(GABLE, { facts: ["headroom"] });
    expect(d.ok).toBe(true);
    const [m] = measureHeadroom([resolvePlan(GABLE).ir as ResolvedPlan])[0]!;
    expect(m!.bandsMm2).toEqual([4e6, 8e6, 12e6]);
    expect(m!.uncoveredMm2).toBe(0);
  });
});
