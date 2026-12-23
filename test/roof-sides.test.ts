/**
 * A gable's two sides (card RM9.207, issue #1732, `docs/plans/product-roadmap/design/gable-sides-and-verge.md`):
 * after a `ridge`'s common values, `up|down|left|right [pitch …] [eaves …] [ceiling …]`.
 *
 * Every expected figure is worked out by hand, never copied from the output. The room is the design's, 9000 × 7000
 * on the centreline of a 400 mm wall: outer faces at y = -200 and 7200, inner ones at 200 and 6800. With
 * tan 37° = 0.7535541 and tan 25° = 0.4663077, two planes `z0 + s0·(y + 200)` and `z1 + s1·(7200 − y)` meet at
 * `(z1 − z0 + s0·(−200) + s1·7200) / (s0 + s1)`.
 *
 * Held here: the issue's own line, its headroom band and 2 m line; linings that meet on a line of their own; what
 * a side leaves out, and a common value repeated; `ridge y`; `polygon`; the mirrored plan; the attic above; `fmt`;
 * the words as names on the next line; `verge`, which moves two edges and no height; and each refusal with its span. The corpus law is
 * `test/roof-sides-byte-identity.test.ts`.
 */

import { describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  format,
  lint,
  makeVirtualWorld,
  resolvePlan,
  type RRoof,
  type RRoofSurface,
} from "../src/index.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { KEYWORDS, ROOF_CLAUSE_WORDS } from "../src/grammar/tokens.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";
import { WING_ATTIC } from "./tables/roof-storeys-plans.js";

const [T37, T25] = [0.7535540501, 0.4663076582];
const COMMON = "ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240";
const NORTH = "up pitch 25 eaves 2500 ceiling 2240";

const MODULE = (clause: string) => `plan "Attic" {
  units mm
  wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  room id=attic at (0,0) size 9000x7000 label "Attic" uses bedroom
  door at (3000,7000) width 900
  window at (0,3500) width 1200
  roof overhang 400 wall main ${clause}
}
`;

const world = makeVirtualWorld({});
const roofIn = (src: string, w = world): RRoof => {
  const r = resolvePlan(src, { world: w });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.ir!.elements.find((e): e is RRoof => e.kind === "roof")!;
};
const planes = (clause: string) => roofIn(MODULE(clause)).surfaces!;
const of = (s: RRoofSurface[], kind: RRoofSurface["kind"]) => s.filter((p) => p.kind === kind);
/** A patch across the ridge: its `[y, z]` from the smaller y to the larger. */
const run = (p: RRoofSurface): [number, number][] => {
  const ys = [...new Set(p.ring.map((q) => q.y))].sort((a, b) => a - b);
  return ys.map((y) => {
    const z = new Set(p.z.filter((_, i) => p.ring[i]!.y === y));
    expect(z.size).toBe(1);
    return [y, [...z][0]!];
  });
};
const near = (got: [number, number][], want: [number, number][]) => {
  expect(got.length).toBe(want.length);
  got.forEach(([y, z], i) => {
    expect(y).toBeCloseTo(want[i]![0], 2);
    expect(z).toBeCloseTo(want[i]![1], 2);
  });
};
/** The one error of a plan: its code and the text its span covers. */
const refusal = (src: string): [string | undefined, string, string] => {
  const errors = compile(src).diagnostics.filter((d) => d.severity === "error");
  expect(errors.length).toBe(1);
  const { code, span, message } = errors[0]!;
  return [code, src.slice(span!.start, span!.end), message];
};

describe("the issue's roof: a dwarf wall to the south, a storey-high wall to the north", () => {
  const s = planes(`${COMMON} ${NORTH}`);
  const ridgeY = (1250 - 2500 + T25 * -200 + T37 * 7200) / (T25 + T37);
  const ridgeZ = 1250 + T37 * (7200 - ridgeY);

  it("the two planes meet at y 3346.55, 4153.78 high, to the last digit alike on both", () => {
    expect(ridgeY).toBeCloseTo(3346.55, 2);
    expect(ridgeZ).toBeCloseTo(4153.78, 2);
    const [north, south] = of(s, "roof").map(run);
    near(north!, [
      [-600, 2500 - 400 * T25],
      [ridgeY, ridgeZ],
    ]);
    near(south!, [
      [ridgeY, ridgeZ],
      [7600, 1250 - 400 * T37],
    ]);
    expect(north![1]).toEqual(south![0]);
    expect(s[0]!.ridge).toEqual(s[1]!.ridge);
    expect(of(s, "roof").map((p) => [p.source, p.datum.z])).toEqual([
      ["wall-face", 2500],
      ["wall-face", 1250],
    ]);
  });

  it("the north side has no lining slope: the collar runs on to its inner face", () => {
    const [south, collar, ...rest] = of(s, "ceiling");
    expect(rest).toEqual([]);
    const edge = 6800 - 900 / T37;
    near(run(south!), [
      [edge, 2240],
      [6800, 1340],
    ]);
    expect(collar!.source).toBe("flat");
    near(run(collar!), [
      [200, 2240],
      [edge, 2240],
    ]);
  });

  it("one 1–2 m band of 7.53 m², along the south wall alone", () => {
    const [room] = describePlan(MODULE(`${COMMON} ${NORTH}`), { facts: ["headroom"] }).headroom!.rooms;
    expect(8.6 * ((2000 - 1340) / T37 / 1000)).toBeCloseTo(7.53, 2);
    expect(JSON.stringify(room)).toContain("7.53");
    expect(JSON.stringify(room)).not.toContain("15.06");
  });

  it("draws nothing: the SVG and the lint are those of the gable without sides", () => {
    const [a, b] = [MODULE(COMMON), MODULE(`${COMMON} ${NORTH}`)];
    expect(compile(b).svg).toBe(compile(a).svg);
    expect(lint(b).map((d) => d.code)).toEqual(lint(a).map((d) => d.code));
  });
});

describe("what a side takes from the common values", () => {
  it("without `flat` the linings meet on a line of their own, not under the ridge", () => {
    const s = of(planes(`ridge x pitch 37 eaves 1250 ceiling 1340 ${NORTH}`), "ceiling");
    const y = (1340 - 2240 + T25 * 200 + T37 * 6800) / (T25 + T37);
    expect(y).toBeCloseTo(3539.28, 2);
    near(run(s[0]!), [
      [200, 2240],
      [y, 2240 + T25 * (y - 200)],
    ]);
    near(run(s[1]!), [
      [y, 2240 + T25 * (y - 200)],
      [6800, 1340],
    ]);
  });

  it("the common values written again on a side change no bit", () => {
    const base = planes("ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240");
    expect(planes(`${COMMON} up pitch 37 eaves 1250 ceiling 1340`)).toEqual(base);
    expect(planes(`${COMMON} down eaves 1250 up pitch 37`)).toEqual(base);
  });

  it("only the merged values are checked: a common `ceiling` at `flat` stands when one side is lower", () => {
    const swapped = planes("ridge x pitch 25 eaves 2500 ceiling 2240 flat 2240 down pitch 37 eaves 1250 ceiling 1340");
    expect(swapped).toEqual(planes(`${COMMON} ${NORTH}`));
    // Level on both sides (RM9.464): one patch at 2240 between the inner faces. A `flat` under `ceiling` is refused.
    for (const own of ["", " up pitch 24"]) {
      const level = of(planes(`ridge x pitch 25 eaves 2500 ceiling 2240 flat 2240${own}`), "ceiling");
      expect(level.map((p) => [p.source, p.datum, run(p)])).toEqual([
        [
          "flat",
          { z: 2240 },
          [
            [200, 2240],
            [6800, 2240],
          ],
        ],
      ]);
      const under = refusal(MODULE(`ridge x pitch 25 eaves 2500 ceiling 2240 flat 2239${own}`));
      expect(under[0]).toBe("E_ROOF_CEILING");
    }
  });

  it("a common `slope` is the lining's on both sides", () => {
    const s = of(
      planes("ridge x pitch 37 eaves 1250 ceiling 1200 slope 1/4 up pitch 25 eaves 2500 ceiling 1500"),
      "ceiling",
    );
    // 1500 + (y − 200)/4 = 1200 + (6800 − y)/4 at y = 2900: 2175 high.
    expect(s.map(run)).toEqual([
      [
        [200, 1500],
        [2900, 2175],
      ],
      [
        [2900, 2175],
        [6800, 1200],
      ],
    ]);
  });

  it("an unwritten common `eaves` is the storey height, and only the side that writes one says `wall-face`", () => {
    const s = planes("ridge x pitch 30 up eaves 3000");
    expect(s.map((p) => p.source)).toEqual(["wall-face", "storey"]);
    expect(s[0]!.datum.z).toBe(3000);
  });

  it("`ridge y` has `left` and `right`, across x", () => {
    // 45 degrees both: the planes meet where 3000 + (x + 200) = 2000 + (9200 − x), at x = 4000, 7200 high.
    const s = planes("ridge y pitch 45 eaves 2000 left eaves 3000");
    expect(s[0]!.ridge).toEqual([
      { x: 4000, y: -600 },
      { x: 4000, y: 7600 },
    ]);
    expect(s.map((p) => Math.max(...p.z))).toEqual([7200, 7200]);
  });

  it("`polygon` takes the side words at its own edges", () => {
    const src = `plan "Canopy" {\n  units mm\n  roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge x pitch 45 eaves 2000 down eaves 3000\n}\n`;
    const s = roofIn(src).surfaces!;
    // 2000 + y = 3000 + (4000 − y) at y = 2500.
    expect(s.map(run)).toEqual([
      [
        [0, 2000],
        [2500, 4500],
      ],
      [
        [2500, 4500],
        [4000, 3000],
      ],
    ]);
    expect(s.map((p) => p.source)).toEqual(["edge", "edge"]);
  });
});

describe("the frame, the storey above, and the printed line", () => {
  it("`mirror y` gives the planes of the plan written with the sides exchanged", () => {
    const placed = (clause: string, extra: string) =>
      of(
        roofIn(
          `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (0,0)${extra}\n}\n`,
          makeVirtualWorld({ "m.arch": MODULE(clause) }),
        ).surfaces!,
        "roof",
      )
        .map(run)
        .sort((a, b) => a[0]![0] - b[0]![0]);
    const mirrored = placed(`${COMMON} ${NORTH}`, " mirror y");
    const exchanged = placed(`${COMMON} ${NORTH.replace("up", "down")}`, "");
    // The placed frame may sit elsewhere on the page: compare from the first edge.
    const shift = (rows: [number, number][][]) => rows.map((r) => r.map(([y, z]) => [y - rows[0]![0]![0], z]));
    const [a, b] = [shift(mirrored).flat(2), shift(exchanged).flat(2)];
    expect(a.length).toBe(b.length);
    a.forEach((v, i) => {
      expect(v).toBeCloseTo(b[i]!, 6);
    });
  });

  it("a storey above reads both planes: its floor line lies on the low side alone", () => {
    const src = `plan "Two" {
  units mm
  level 1 height 2570 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=low at (0,0) size 9000x7000 label "Low" uses living
    door at (3000,7000) width 900
    roof overhang 400 wall main ${COMMON} ${NORTH}
  }
  level 2 {
    wall id=up exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=high at (0,0) size 9000x7000 label "High" uses storage
  }
}
`;
    // One metre over the floor, 3570: north at −200 + 1070/tan 25°, south at 7200 − 2320/tan 37°.
    expect(-200 + 1070 / T25).toBeCloseTo(2094.62, 2);
    expect(7200 - 2320 / T37).toBeCloseTo(4121.26, 2);
    // South: 7200 − (2570 − 1250)/tan 37° = 5448.30. North: −200 + 70/tan 25° = −49.9, inside the wall.
    expect(7200 - 1320 / T37).toBeCloseTo(5448.3, 1);
    const rooms = describePlan(src, { facts: ["headroom"] }).levels!.flatMap((l) => l.headroom?.rooms ?? []);
    expect(rooms.find((r) => r.id === "high")!.lines!.map((l) => [l.threshold_mm, l.from, l.to])).toEqual([
      [0, { x: 200, y: 5448.3 }, { x: 8800, y: 5448.3 }],
      [1000, { x: 200, y: 2094.62 }, { x: 8800, y: 2094.62 }],
      [1000, { x: 200, y: 4121.26 }, { x: 8800, y: 4121.26 }],
    ]);
  });

  it("`fmt` prints every side clause and is a fixed point", () => {
    const src = MODULE(`${COMMON} ${NORTH} down pitch 36 status new`);
    const once = format(src);
    expect(once).toContain(`${COMMON} ${NORTH} down pitch 36 status new`);
    expect(format(once)).toBe(once);
  });

  it("a side word that starts the next line's statement stays that statement", () => {
    const src = MODULE(`${COMMON}\n  up = 5`).replace("  units mm\n", "  units mm\n  let up = 1\n");
    expect(compile(src).diagnostics.map((d) => d.code)).not.toContain("E_PARSE");
    expect(roofIn(src).surfaces).toEqual(planes(COMMON));
  });
});

describe("`verge`: the projection past the two gable ends", () => {
  const verged = (line: string) => roofIn(MODULE("").replace("roof overhang 400 wall main ", line));
  const LINE = `wall main ${COMMON} ${NORTH}`;
  const base = verged(`roof overhang 400 ${LINE}`);
  const box = (ps: { x: number; y: number }[]) => [
    Math.min(...ps.map((p) => p.x)),
    Math.max(...ps.map((p) => p.x)),
    Math.min(...ps.map((p) => p.y)),
    Math.max(...ps.map((p) => p.y)),
  ];

  it("the issue's line: the outline is x -700..9700, y -600..7600", () => {
    const r = verged(`roof overhang 400 verge 500 ${LINE}`);
    expect(r.ring).toHaveLength(4);
    expect(box(r.ring)).toEqual([-700, 9700, -600, 7600]);
    // Both planes run to the new verge, and no height, datum height or lining moves.
    for (const p of of(r.surfaces!, "roof")) expect(box(p.ring).slice(0, 2)).toEqual([-700, 9700]);
    expect(r.surfaces!.map((p) => p.z)).toEqual(base.surfaces!.map((p) => p.z));
    expect(r.surfaces!.map((p) => p.datum)).toEqual(base.surfaces!.map((p) => p.datum));
    expect(of(r.surfaces!, "ceiling")).toEqual(of(base.surfaces!, "ceiling"));
  });

  it("may be smaller than `overhang`, runs along y under `ridge y`, and equal to `overhang` is nothing written", () => {
    expect(box(verged("roof overhang 400 verge 50 wall main ridge x pitch 37").ring)).toEqual([-250, 9250, -600, 7600]);
    expect(box(verged("roof overhang 400 verge 500 wall main ridge y pitch 37").ring)).toEqual([
      -600, 9600, -700, 7700,
    ]);
    const { span: _a, ...same } = verged(`roof overhang 400 verge 400 ${LINE}`);
    const { span: _b, ...none } = base;
    expect(same).toEqual(none);
  });

  it("a point written in the middle of an eave wall leaves the ring its four corners", () => {
    const src = MODULE("ridge x pitch 37")
      .replace("(9000,0)", "(4000,0) (9000,0)")
      .replace("400 wall", "400 verge 500 wall");
    const r = roofIn(src);
    expect(box(r.ring)).toEqual([-700, 9700, -600, 7600]);
    expect(r.ring).toEqual([
      { x: -700, y: -600 },
      { x: 9700, y: -600 },
      { x: 9700, y: 7600 },
      { x: -700, y: 7600 },
    ]);
  });

  it("`fmt` keeps it, and `verge(…)` on the next line stays a call", () => {
    const src = MODULE(COMMON).replace("400 wall", "400 verge 500 wall");
    expect(format(src)).toContain("roof overhang 400 verge 500 wall main ridge x");
    const call = MODULE("")
      .replace("  units mm\n", "  units mm\n  component verge(n) { column at (n,n) size 200x200 }\n")
      .replace(/roof overhang 400 wall main\s*\n/, "roof overhang 400\n  verge(3000)\n");
    const r = resolvePlan(call, { world });
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.ir!.elements.some((e) => e.kind === "column")).toBe(true);
  });

  it.each([
    ["edges", "edges eave eave eave eave pitch 20", "E_ROOF_SIDE", "verge 500"],
    ["rise", "rise up pitch 5", "E_ROOF_SIDE", "verge 500"],
    ["no planes", "", "E_ROOF_SIDE", "verge 500"],
  ])("is refused with %s", (_name, clause, code, text) => {
    expect(refusal(MODULE(clause).replace("400 wall", "400 verge 500 wall")).slice(0, 2)).toEqual([code, text]);
  });

  it("must be more than 0", () => {
    expect(refusal(MODULE("ridge x pitch 37").replace("400 wall", "400 verge 0 wall")).slice(0, 2)).toEqual([
      "E_ROOF_OVERHANG",
      "verge 0",
    ]);
  });
});

describe("a `verge` in the wrong place (card RM9.435)", () => {
  const errors = (line: string, before = "") =>
    compile(MODULE("").replace(/ {2}roof overhang 400 wall main\s*\n/, `${before}  ${line}\n`)).diagnostics.filter(
      (d) => d.severity === "error",
    );

  it.each([
    ["after `wall`", "roof overhang 400 wall main verge 500 ridge x pitch 37"],
    ["after the ridge's axis", "roof overhang 400 wall main ridge x verge 500 pitch 37"],
    ["after `pitch`", "roof overhang 400 wall main ridge x pitch 37 verge 500 eaves 1250"],
    ["after `status`", "roof overhang 400 wall main ridge x pitch 37 status new verge 500"],
    [
      "after a `dormer`",
      "roof overhang 400 wall main ridge x pitch 37 dormer up 3000 5000 eaves 3000 pitch 5 verge 500",
    ],
    ["after `edges`", "roof overhang 400 wall main edges eave verge eave verge pitch 37 verge 500"],
  ])("%s: the error stands on the word and says where it goes", (_, line) => {
    const found = errors(line);
    expect(found.map((d) => d.code)).toEqual(["E_PARSE"]);
    expect(found[0]!.message).toContain("`verge <mm>` stands right after `roof overhang <mm>`");
    const src = MODULE("").replace(/ {2}roof overhang 400 wall main\s*\n/, `  ${line}\n`);
    expect(src.slice(found[0]!.span!.start, found[0]!.span!.end)).toBe("verge");
  });

  it("written twice, and on a `roof polygon`, each with its own words", () => {
    expect(errors("roof overhang 400 verge 500 wall main verge 300 ridge x pitch 37")[0]!.message).toContain(
      "written once",
    );
    const polygon = "roof polygon (0,0) (9000,0) (9000,7000) (0,7000)";
    for (const tail of ["verge 500 ridge x pitch 30", "ridge x pitch 30 verge 500", "verge 500"])
      expect(errors(`${polygon} ${tail}`).map((d) => d.message)).toEqual([
        expect.stringContaining("a `roof polygon` takes no `verge`"),
      ]);
  });

  it("the right place compiles, and a name or a call on the next line is no clause", () => {
    expect(errors("roof overhang 400 verge 500 wall main ridge x pitch 37")).toEqual([]);
    expect(errors("roof overhang 400 wall main ridge x pitch 37\n  verge = 5", "  let verge = 1\n")).toEqual([]);
  });

  it("`verge (500)` is told to drop the parentheses, and a slip is offered the word", () => {
    const hints = (line: string) => errors(line).flatMap((d) => d.hints ?? []);
    expect(hints("roof overhang 400 verge (500) wall main ridge x pitch 37").join()).toContain("(`verge 500`)");
    expect(hints("roof overhang 400 vrge 500 wall main ridge x pitch 37")).toContain("did you mean `verge`?");
  });

  it("the catalogue's fix says which roof takes one", () => {
    expect(ERROR_CATALOG.E_ROOF_SIDE!.fix).toContain("only on a `roof overhang <mm> verge <mm> … ridge x|y`");
  });

  it("is a roof clause word, so the editors colour it", () => {
    expect(ROOF_CLAUSE_WORDS as readonly string[]).toContain("verge");
    expect((KEYWORDS.attribute as readonly string[]).filter((w) => w === "verge")).toHaveLength(1);
  });
});

describe("the opening-head hint names the height it asks to raise", () => {
  const plan = (clause: string, window: string) =>
    MODULE(clause).replace("window at (0,3500) width 1200", `window id=v ${window}`);
  const found = (src: string) => lint(src).filter((d) => d.code?.startsWith("W_OPENING_ABOVE_"));
  const other = (src: string) => {
    const [d, ...rest] = found(src);
    expect(rest).toEqual([]);
    return d!.hints!.at(-1)!;
  };

  it("over a side that is level at `flat`: its `ceiling` and the collar together, and that clears it", () => {
    const at = "at (3000,0) width 1200 sill 900 head 2300";
    const src = plan(`${COMMON} ${NORTH}`, at);
    expect(other(src)).toMatch(
      /^Or raise the roof's `ceiling` of 2240 mm and its `flat` collar, at 2240 mm, together\./,
    );
    // The collar alone, which it does not offer, leaves the warning.
    const higher = COMMON.replace("flat 2240", "flat 2300");
    expect(found(plan(`${higher} ${NORTH}`, at))).toHaveLength(1);
    expect(found(plan(`${higher} ${NORTH.replace("ceiling 2240", "ceiling 2300")}`, at))).toEqual([]);
  });

  it("deep in the gable wall the collar alone is in the way", () => {
    // At y 3000 to 3800 the slopes carried on are over 3500; the collar is at 2240.
    const at = "at (0,3400) width 800 sill 900 head 2300";
    const src = plan(`${COMMON} ${NORTH}`, at);
    expect(other(src)).toMatch(/^Or raise the roof's `flat` to 2300 or more/);
    expect(found(src.replace("flat 2240", "flat 2300"))).toEqual([]);
  });

  it("over a side with `eaves` of its own, that height", () => {
    const at = "at (3000,0) width 1200 sill 900 head 2500";
    const src = plan("ridge x pitch 37 eaves 2900 up eaves 2100", at);
    expect(other(src)).toMatch(/raise the roof's `eaves` of 2100 mm\./);
    expect(found(src.replace("eaves 2100", "eaves 2500"))).toEqual([]);
  });

  /** A wing on the house's south wall, joined to it by its valleys: `main` and `wing` are the two roofs' planes. */
  const winged = (main: string, wing: string, window: string) => `plan "Wing" {
  units mm
  wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  wall id=wing exterior thickness 400 { (2000,7000) (7000,7000) (7000,11000) (2000,11000) close }
  room id=attic polygon (0,0) (9000,0) (9000,7000) (0,7000) label "Attic" uses bedroom
  room id=bed polygon (2000,7000) (7000,7000) (7000,11000) (2000,11000) label "Bed" uses bedroom
  window id=v at ${window} width 1200 sill 900 head 2300
  roof overhang 400 wall main ridge x ${main}
  roof overhang 350 wall wing ridge y ${wing}
}
`;
  const BOTH = /raise the roof's `ceiling` of 2240 mm and its `flat` collar, at 2240 mm, together\./;

  it.each(TURNS)("a wing that cuts the other side's lining does not hide the level side: %s", (_, turn) => {
    const src = winged(
      COMMON.slice(8) + ` ${NORTH}`,
      "pitch 20 eaves 2550 ceiling 1700 flat 2100",
      "(3000,0) wall main",
    );
    const read = (s: string) => turnedPlan(s, turn);
    expect(other(read(src))).toMatch(BOTH);
    // The collar alone leaves the warning; the two together clear it.
    const higher = src.replace("flat 2240", "flat 2300");
    expect(higher).not.toBe(src);
    expect(found(read(higher))).toHaveLength(1);
    expect(found(read(higher.replace("ceiling 2240", "ceiling 2300")))).toEqual([]);
  });

  it.each(TURNS)("nor does a wing whose own lining runs on into the house: %s", (_, turn) => {
    const wing = "pitch 25 eaves 2500 ceiling 1700 flat 2240 right ceiling 2240";
    const src = winged("pitch 37 eaves 1250 ceiling 1340 flat 2400", wing, "(7000,9000) wall wing");
    const read = (s: string) => turnedPlan(s, turn);
    expect(other(read(src))).toMatch(BOTH);
    const higher = src.replace("flat 2240", "flat 2300");
    expect(found(read(higher))).toHaveLength(1);
    expect(found(read(higher.replace("ceiling 2240", "ceiling 2300")))).toEqual([]);
  });

  /** A 9 × 4 m house with a 200 mm wall along it, a door in that wall. */
  const divided = (y: number, head: number, clause: string) => `plan "Two rooms" {
  units mm
  wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  wall id=p partition thickness 200 { (0,${y}) (9000,${y}) }
  door id=d at (4000,${y}) width 900 head ${head} wall p
  roof overhang 400 wall main ${clause}
}
`;

  it.each(TURNS)("a ridge in the wall's thickness: both sides are named, and one alone does not do: %s", (_, turn) => {
    // Over the face at y 2360 the lower lining is 1200 + 1440 tan 37° = 2285.12, over the one at y 2160 the upper
    // is 1400 + 1960 tan 25° = 2313.96: each a side of its own, both under the head.
    const line = (up: number, down: number) =>
      turnedPlan(
        divided(2260, 2350, `ridge x pitch 37 eaves 1350 ceiling ${down} up pitch 25 eaves 1500 ceiling ${up}`),
        turn,
      );
    expect([1200 + 1440 * T37, 1400 + 1960 * T25].map(Math.round)).toEqual([2285, 2314]);
    const said = other(line(1400, 1200));
    expect(said).toContain("raise the roof's `ceiling` of ");
    for (const mm of ["1200 mm", "1400 mm"]) expect(said).toContain(mm);
    expect(found(line(1400, 1300))).toHaveLength(1);
    expect(found(line(1500, 1200))).toHaveLength(1);
    expect(found(line(1500, 1300))).toEqual([]);
  });

  it("the same with a wall dormer elsewhere on the roof", () => {
    const src = divided(
      2260,
      2350,
      "ridge x pitch 37 eaves 1350 ceiling 1200 up pitch 25 eaves 1500 ceiling 1400 dormer down 500 2000 eaves 2300 pitch 10",
    );
    for (const mm of ["1200 mm", "1400 mm"]) expect(other(src)).toContain(mm);
  });

  it("a side that writes the common value again is told of: the common clause alone leaves it as low", () => {
    const at = "at (3000,0) width 1200 sill 900 head 1700";
    const src = (common: number, up: number) =>
      plan(`ridge x pitch 37 eaves 1900 ceiling ${common} up ceiling ${up}`, at);
    expect(other(src(1340, 1340))).toMatch(/raise the roof's `ceiling`, a side's own where it writes one\./);
    expect(found(src(1700, 1340))).toHaveLength(1);
    expect(found(src(1700, 1700))).toEqual([]);
    // With none of its own, nothing is added.
    expect(other(plan("ridge x pitch 37 eaves 1900 ceiling 1340", at))).toMatch(/raise the roof's `ceiling`\./);
    const eaves = "at (3000,0) width 1200 sill 900 head 2300";
    expect(other(plan("ridge x pitch 37 eaves 1900 up eaves 1900", eaves))).toMatch(
      /raise the roof's `eaves`, a side's own where it writes one\./,
    );
  });

  it("an `eaves` nobody wrote is not quoted as though it were", () => {
    const src = plan("ridge x pitch 37 down eaves 2900", "at (3000,0) width 1200 sill 900 head 3000")
      .replace("units mm\n", "units mm\n  height 2400\n")
      .replace("exterior thickness 400", "exterior thickness 400 height 3500");
    expect(other(src)).toMatch(/raise the roof's `eaves` of 2400 mm \(the storey's height: none is written\)\./);
    expect(found(src.replace("pitch 37 down", "pitch 37 eaves 3000 down"))).toEqual([]);
  });

  /** `WING_ATTIC` with a door at (8700,5200) in the hall, under the wing's lining. */
  const underWing = (main: string, wing: string) =>
    WING_ATTIC.replace(
      "    door id=d1",
      "    wall id=q partition thickness 100 { (6500,5200) (11000,5200) }\n    door id=dq at (8700,5200) width 900 head 2300 wall q\n    door id=d1",
    )
      .replace("ceiling 1340 flat 2240", main)
      .replace("ceiling 2100 flat 2240", wing);

  it("a wing's collar raised past the main lining takes the main roof with it, and the hint says so", () => {
    const low = (main: number, wing: number) =>
      found(underWing(`ceiling 1340 flat ${main}`, `ceiling 2100 flat ${wing}`)).filter((d) =>
        d.hints!.join(" ").includes("`dq`"),
      );
    const [d, ...more] = low(2240, 2240);
    expect(more).toEqual([]);
    expect(d!.message).toContain("down to 2240 mm");
    expect(d!.hints!.at(-1)).toMatch(
      /^Or raise the roof's `flat` to 2300 or more, and the main roof's `flat` with it, until that lining reaches 2300 mm: the two linings meet only while the wing's is no higher\./,
    );
    // The wing's alone: the two linings no longer meet, and the main one, 1746 mm there, is read.
    expect(low(2240, 2300)[0]!.message).toContain("down to 1746 mm");
    expect(low(2300, 2300)).toEqual([]);
  });

  it("the same for a mono-pitch wing, whose lining meets the main slope higher up than it ends", () => {
    const low = (flat: number, ceiling: number | string) => {
      const src = underWing(`ceiling 1340 flat ${flat}`, "")
        .replace(/ridge y pitch 20 eaves 2550\s*$/m, `rise down pitch 10 eaves 2000 ceiling ${ceiling}`)
        .replace("width 900 head 2300 wall q", "width 900 head 2200 wall q");
      expect(compile(src).errors).toEqual([]);
      return found(src).filter((d) => d.hints!.join(" ").includes("`dq`"));
    };
    const [d, ...more] = low(2240, 1100);
    expect(more).toEqual([]);
    expect(d!.message).toContain("down to 1971 mm");
    const said =
      /raise the roof's `ceiling`, by (\d+) mm, and the main roof's `flat` with it, until that lining reaches (\d+) mm/.exec(
        d!.hints!.at(-1)!,
      );
    const [by, flat] = said!.slice(1).map(Number) as [number, number];
    expect([by, flat]).toEqual([229, 2339]);
    // The wing's alone: the linings part, and the main one is read.
    expect(low(2240, 1100 + by)[0]!.message).toContain("down to 1746 mm");
    expect(low(flat, 1100 + by)).toEqual([]);
    expect(low(flat - 1, 1100 + by)).toHaveLength(1);

    // With a collar of its own the wing's lining stops there, under the main one's 2240: nothing is asked of that.
    const [collar, ...others] = low(2240, "1600 flat 2100");
    expect(others).toEqual([]);
    expect(collar!.hints!.at(-1)).toMatch(/^Or raise the roof's `flat` to 2200 or more: nothing under that collar/);
    expect(low(2240, "1600 flat 2200")).toEqual([]);
  });
});

describe("refusals, at the words that cause them", () => {
  it.each([
    ["a side the ridge does not have", "ridge x pitch 37 left eaves 2000", "E_ROOF_SIDE", "left", /`up` and `down`/],
    ["and on the other axis", "ridge y pitch 37 up eaves 2000", "E_ROOF_SIDE", "up", /`left` and `right`/],
    ["a side twice", "ridge x pitch 37 up eaves 2500 up pitch 25", "E_ROOF_SIDE", "up", /twice/],
    ["after `rise`", "rise up pitch 5 up eaves 2000", "E_ROOF_SIDE", "up", /`rise`/],
    ["after `edges`", "edges eave eave eave eave pitch 20 up eaves 2500", "E_ROOF_SIDE", "up", /`edges`/],
    ["planes that meet outside", "ridge x pitch 37 eaves 1250 up pitch 25 eaves 7000", "E_ROOF_SIDE", "up", /outside/],
    ["no common ceiling", "ridge x pitch 37 eaves 1250 up ceiling 1340", "E_ROOF_CEILING", "ceiling 1340", /common/],
    ["a ceiling above `flat`", `${COMMON} up ceiling 2300`, "E_ROOF_CEILING", "ceiling 2300", /`flat`/],
    ["a kneewall above its plane", `${COMMON} up ceiling 1600`, "E_ROOF_CEILING", "ceiling 1600", /inner face/],
    ["a side's pitch", `${COMMON} up pitch 95`, "E_ROOF_PITCH", "pitch 95", /0 and 90/],
    ["a side's eaves", `${COMMON} down eaves 0`, "E_HEIGHT_RANGE", "eaves 0", /greater than 0/],
  ])("%s", (_name, clause, code, text, words) => {
    const [gotCode, gotText, message] = refusal(MODULE(clause));
    expect([gotCode, gotText]).toEqual([code, text]);
    expect(message).toMatch(words);
  });

  it.each([
    // The north plane falls (400 mm out at tan 89.9° = 573) to about −227 933 mm at the outline.
    ["a side that falls too far", "ridge x pitch 37 eaves 1250 up pitch 89.9", "pitch 89.9", /descends/],
    ["the common pitch, the other side's own", "ridge x pitch 89.9 eaves 1250 up pitch 37", "89.9", /descends/],
    ["two that rise too far, at the steeper", "ridge x pitch 88.2 up pitch 88.3", "pitch 88.3", /rises/],
    ["and where that is the common one", "ridge x pitch 88.3 up pitch 88.2", "88.3", /rises/],
  ])("a derived height past 100 m points at the pitch it comes from: %s", (_name, clause, text, words) => {
    const [code, at, message] = refusal(MODULE(clause));
    expect([code, at]).toEqual(["E_HEIGHT_RANGE", text]);
    expect(message).toMatch(words);
  });

  it("`polygon` has no ceiling to give a side", () => {
    const src = `plan "P" {\n  units mm\n  roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge x pitch 30 up ceiling 900\n}\n`;
    expect(refusal(src).slice(0, 2)).toEqual(["E_ROOF_CEILING", "ceiling 900"]);
  });

  it("a side word alone names its three clauses, and clauses out of order name the order", () => {
    const [code, , bare] = refusal(MODULE("ridge x pitch 37 up"));
    expect(code).toBe("E_PARSE");
    for (const w of ["pitch", "eaves", "ceiling"]) expect(bare).toContain(`\`${w}\``);
    const [c2, at, order] = refusal(MODULE("ridge x pitch 37 up eaves 2500 pitch 25"));
    expect([c2, at]).toEqual(["E_PARSE", "pitch"]);
    expect(order).toMatch(/in that order/);
  });
});
