/**
 * A roof lining's own slope (card RM9.131, convention C7 of `docs/plans/product-roadmap/design/sloped-ceilings.md`):
 * `roof overhang … ridge x|y | rise <side> pitch <deg> [eaves <mm>] ceiling <mm> slope <rise/run> [flat <mm>]`.
 *
 * What is held here: the slope is used exactly as written, so the constructed section's 0.75 (36.87 degrees)
 * comes out with no degree round-off and its meeting lines and 2 m line positions read back exactly; the
 * 6 m × 4 m pair's `slope 1` is its 45-degree parallel lining; an independent slope moves only the lining;
 * the lining stays under the roof plane at both ends of its run (a collar's meeting line or the ridge) or is
 * refused at the `slope`; a lining past 100 m is `E_HEIGHT_RANGE` at the `slope`; `flat` is judged against
 * the lining's own slope; the clause is read only after `ceiling` and on the roof's line; `arch fmt` prints
 * it back; it moves neither `describe()` nor `lint()` nor Plan JSON; and every D4 frame carries it. The
 * corpus law is `roof-lining-byte-identity.test.ts`.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  format,
  lint,
  makeVirtualWorld,
  planToJson,
  resolvePlan,
  type RRoof,
  type RRoofSurface,
} from "../src/index.js";
import { makeFrame, tp } from "../src/frame.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./helpers/byte-identity-payload.js";

const API: CompilerApi = { compile, describe: describePlan, lint };
const GABLE = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8").replace(/\r\n/g, "\n");

/** Every roof `resolvePlan` returns for `src`, every storey, in order; no error allowed. */
function roofsOf(src: string, world = makeVirtualWorld({})): RRoof[] {
  const r = resolvePlan(src, { world });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const levels = r.levels.length > 0 ? r.levels.map((l) => l.ir.elements) : [r.ir!.elements];
  return levels.flat().filter((e): e is RRoof => e.kind === "roof");
}

const lining = (src: string) => roofsOf(src)[0]!.surfaces!.filter((p) => p.kind === "ceiling");
/** A patch's heights by vertex, as `"x,y:z"` (the ring read as a set: it is a rectangle). */
const zAt = (s: RRoofSurface) => s.ring.map((p, i) => `${p.x},${p.y}:${s.z[i]}`).sort();
const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
const text = (src: string, d: { span?: { start: number; end: number } }) => src.slice(d.span!.start, d.span!.end);

/** The design's constructed attic: inner faces 5.00 m apart (x 0..5000) and 4.50 m along the ridge. */
const ATTIC = (roof: string) => `plan "Attic" {
  units mm
  wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
  room id=attic at (-150,-150) size 5300x4800
  ${roof}
}
`;

describe("the constructed reference section: a lining slope of exactly 0.75", () => {
  it("before: kneewall 0.80 m, collar 2.30 m; the slope meets the collar at x = 2.00 and 3.00 m", () => {
    const s = lining(ATTIC("roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300"));
    expect(s.map((p) => p.source)).toEqual(["inner-face", "inner-face", "flat"]);
    expect(zAt(s[0]!)).toEqual(["0,0:800", "0,4500:800", "2000,0:2300", "2000,4500:2300"].sort());
    expect(zAt(s[1]!)).toEqual(["3000,0:2300", "3000,4500:2300", "5000,0:800", "5000,4500:800"].sort());
    expect(zAt(s[2]!)).toEqual(["2000,0:2300", "2000,4500:2300", "3000,0:2300", "3000,4500:2300"].sort());
    // Rise over run read back from the patch is exactly C7's 0.75, so the design's line positions follow
    // with no round-off: d = (t − h0)/s puts the 1 m line at 266.67 mm and the 2 m line at 1600 mm.
    const k = (s[0]!.z[1]! - s[0]!.z[0]!) / (s[0]!.ring[1]!.x - s[0]!.ring[0]!.x);
    expect(k).toBe(0.75);
    expect((2000 - 800) / k).toBe(1600);
    expect(5000 - (2000 - 800) / k).toBe(3400);
  });

  it("the same section by degrees (36.86989764584402) resolves to the same lining, the roof aside", () => {
    const byDegrees = lining(ATTIC("roof overhang 400 ridge y pitch 36.86989764584402 ceiling 800 flat 2300"));
    const bySlope = lining(ATTIC("roof overhang 400 ridge y pitch 36.86989764584402 ceiling 800 slope 3/4 flat 2300"));
    expect(bySlope).toEqual(byDegrees);
  });

  it("after: kneewall 1.10 m, collar 2.50 m; the meeting lines at d = 1.40/0.75 from each face", () => {
    const s = lining(ATTIC("roof overhang 400 ridge y pitch 45 eaves 1000 ceiling 1100 slope 0.75 flat 2500"));
    const d = 1400 / 0.75; // 1866.67 mm (the design's table prints 1.8333 m, a slip: 1.40/0.75 = 1.8667)
    expect(zAt(s[0]!)).toEqual(["0,0:1100", "0,4500:1100", `${d},0:2500`, `${d},4500:2500`].sort());
    expect(zAt(s[2]!)).toEqual([`${d},0:2500`, `${d},4500:2500`, `${5000 - d},0:2500`, `${5000 - d},4500:2500`].sort());
    // The 2 m line: d = 0.9/0.75 = 1.20 m from each face, as the design's table has it.
    expect((2000 - 1100) / 0.75).toBe(1200);
  });
});

describe("the 6 m × 4 m pair and an independent slope", () => {
  it("existing: `slope 1` at 45 degrees is the parallel lining, patch for patch", () => {
    expect(roofsOf(GABLE.replace("ceiling 500", "ceiling 500 slope 1"))[0]!.surfaces).toEqual(
      roofsOf(GABLE)[0]!.surfaces,
    );
  });

  it("raised 0.50 m: kneewall 1.00 m, the 2 m line 1.00 m in from each face, the peak 4.00 m", () => {
    const s = lining(GABLE.replace("eaves 600 ceiling 500", "eaves 1000 ceiling 1000 slope 1"));
    expect(zAt(s[0]!)).toEqual(["0,0:1000", "0,4000:1000", "3000,0:4000", "3000,4000:4000"].sort());
    expect(zAt(s[1]!)).toEqual(["3000,0:4000", "3000,4000:4000", "6000,0:1000", "6000,4000:1000"].sort());
  });

  it("`slope 3/4` under a 45-degree roof moves the lining only: 500 mm at the faces, 2750 mm on the ridge", () => {
    const own = roofsOf(GABLE.replace("ceiling 500", "ceiling 500 slope 3/4"))[0]!.surfaces!;
    const base = roofsOf(GABLE)[0]!.surfaces!;
    expect(own.filter((p) => p.kind === "roof")).toEqual(base.filter((p) => p.kind === "roof"));
    const s = own.filter((p) => p.kind === "ceiling");
    expect(zAt(s[0]!)).toEqual(["0,0:500", "0,4000:500", "3000,0:2750", "3000,4000:2750"].sort());
    expect(s[0]!.datum).toEqual(base.find((p) => p.kind === "ceiling")!.datum);
    expect(s[0]!.ridge).toEqual(base.find((p) => p.kind === "ceiling")!.ridge);
  });

  it("a mono-pitch lining rises at its own slope from the low inner face", () => {
    const src = `plan "Mono" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000
  roof overhang 300 rise right pitch 45 eaves 2500 ceiling 2400 slope 1/2
}
`;
    const [s] = lining(src);
    expect(zAt(s!)).toEqual(["100,100:2400", "100,2900:2400", "3900,100:4300", "3900,2900:4300"].sort());
  });
});

describe("the lining stays under the roof, inside 100 m, and its collar inside it", () => {
  const roofPlan = (line: string) =>
    `plan "T" {\n  units mm\n  wall id=s exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }\n  room id=r at (-100,-100) size 6200x4200\n  ${line}\n}\n`;

  it("a lining along the roof plane is accepted, and one a hair steeper is refused at its `slope`", () => {
    // 45 degrees, eaves 600 at the outer face: the roof is 800 at the inner face and 3800 on the ridge.
    expect(errors(roofPlan("roof overhang 500 ridge y pitch 45 eaves 600 ceiling 800 slope 1"))).toEqual([]);
    const src = roofPlan("roof overhang 500 ridge y pitch 45 eaves 600 ceiling 800 slope 1.001");
    const [d, ...rest] = errors(src);
    expect(rest).toEqual([]);
    expect([d!.code, text(src, d!), d!.message]).toEqual([
      "E_ROOF_CEILING",
      "slope 1.001",
      'Roof "roof_1" has a `slope` that lifts the lining above the roof plane',
    ]);
  });

  it("under the roof at the kneewall but above it at the ridge is refused", () => {
    const src = roofPlan("roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500 slope 1.2");
    expect(errors(src).map((d) => [d.code, text(src, d)])).toEqual([["E_ROOF_CEILING", "slope 1.2"]]);
  });

  it("with a collar, the lining is judged where it meets the collar", () => {
    // 30 degrees: the roof at the meeting line d = (3000 − 2000)/2 = 500 is 2000 + tan 30° × 700 ≈ 2404 < 3000.
    const src = roofPlan("roof overhang 500 ridge y pitch 30 eaves 2000 ceiling 2000 slope 2 flat 3000");
    expect(errors(src).map((d) => [d.code, text(src, d)])).toEqual([["E_ROOF_CEILING", "slope 2"]]);
    expect(errors(src.replace("flat 3000", "flat 2100"))).toEqual([]);
  });

  it("the meeting edge is the collar's height exactly on both halves, with the inner faces off the origin", () => {
    // Inner faces at y = 100 and 3900: `800 + 0.75 × (3633.33… − 3900)` alone rounds to 999.9999999999999.
    const src = `plan "Off" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000
  roof overhang 500 ridge x pitch 30 ceiling 800 slope 3/4 flat 1000
}
`;
    const s = lining(src);
    expect(s.map((p) => p.source)).toEqual(["inner-face", "inner-face", "flat"]);
    const [lo, hi, collar] = s.map((p) => p.ring.map((q, i) => [q.y, p.z[i]!] as const));
    const edge = (corners: (readonly [number, number])[], y: number) => corners.filter(([cy]) => cy === y);
    expect(edge(lo!, collar![0]![0]).map(([, z]) => z)).toEqual([1000, 1000]);
    expect(edge(hi!, collar![2]![0]).map(([, z]) => z)).toEqual([1000, 1000]);
    expect(lo!.map(([, z]) => z).sort()).toEqual(hi!.map(([, z]) => z).sort());
    expect(collar!.every(([, z]) => z === 1000)).toBe(true);
  });

  it("a lining that reaches the collar within 1 mm of the kneewall is refused at its `slope`", () => {
    const src = roofPlan("roof overhang 500 ridge y pitch 80 ceiling 800 slope 10000 flat 1500");
    expect(errors(src).map((d) => [d.code, text(src, d), d.message])).toEqual([
      [
        "E_ROOF_CEILING",
        "slope 10000",
        'Roof "roof_1" has a `slope` that reaches the `flat` collar less than 1 mm from the wall\'s inner face',
      ],
    ]);
    expect(errors(src.replace("slope 10000", "slope 700"))).toEqual([]);
  });

  it("without a collar the 1 mm rule does not apply: a lining over a 1 mm wide room stands", () => {
    // Walls 200 round a 201 mm outline: the inner faces 1 mm apart, a run of 0.5 mm to the ridge.
    const src = `plan "Slot" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (201,0) (201,3000) (0,3000) close }
  roof overhang 300 ridge y pitch 30 ceiling 800 slope 1/2
}
`;
    expect(errors(src)).toEqual([]);
    const [a, b] = lining(src);
    expect(zAt(a!)).toEqual(["100,100:800", "100,2900:800", "100.5,100:800.25", "100.5,2900:800.25"].sort());
    expect(zAt(b!)).toEqual(["100.5,100:800.25", "100.5,2900:800.25", "101,100:800", "101,2900:800"].sort());
  });

  it("a collar is placed against the lining's own slope, not the roof's", () => {
    // Peak 500 + 0.1 × 3000 = 800 under a 45-degree roof whose parallel lining would peak at 3500.
    const src = roofPlan("roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500 slope 1/10 flat 2000");
    expect(errors(src).map((d) => [d.code, text(src, d)])).toEqual([["E_ROOF_CEILING", "flat 2000"]]);
    expect(errors(src.replace("flat 2000", "flat 700"))).toEqual([]);
  });

  it.each([
    ["0", "slope 0", "has a `slope` of 0: a lining's rise over run must be more than 0"],
    ["0-1", "slope 0-1", "has a `slope` of -1: a lining's rise over run must be more than 0"],
  ])("`slope %s` is E_ROOF_CEILING at the clause", (value, clause, why) => {
    const src = roofPlan(`roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500 slope ${value}`);
    const [d, ...rest] = errors(src);
    expect(rest).toEqual([]);
    expect([d!.code, text(src, d!), d!.message]).toEqual(["E_ROOF_CEILING", clause, `Roof "roof_1" ${why}`]);
  });

  it("a lining that rises past 100 m is E_HEIGHT_RANGE at its `slope`, naming no number it cannot print", () => {
    const src = roofPlan("roof overhang 500 ridge y pitch 80 eaves 600 ceiling 500 slope 100");
    const [d, ...rest] = errors(src);
    expect(rest).toEqual([]);
    expect([d!.code, text(src, d!), d!.message]).toEqual([
      "E_HEIGHT_RANGE",
      "slope 100",
      'Roof "roof_1" has a lining that rises past 100000 mm (100 m) at this `slope`',
    ]);
  });

  it("`slope` is read only after `ceiling` and before `flat`, on the roof's line", () => {
    expect(errors(roofPlan("roof overhang 500 rise up pitch 20 slope 1")).map((d) => d.code)).toEqual(["E_PARSE"]);
    expect(
      errors(roofPlan("roof overhang 500 ridge y pitch 45 ceiling 500 flat 2000 slope 1")).map((d) => d.code),
    ).toEqual(["E_PARSE"]);
    const next = roofPlan("roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500\n  slope = 2").replace(
      "  units mm\n",
      "  units mm\n  let slope = 1\n",
    );
    expect(compile(next).diagnostics.map((d) => d.code)).toEqual(["W_REASSIGN_DEPRECATED"]);
    const call = errors(roofPlan("roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500\n  slope (3/4)")).find(
      (d) => d.code === "E_UNKNOWN_COMPONENT",
    );
    expect(call?.hints?.[0]).toContain("`slope` is also a roof clause");
    expect(call?.hints?.[0]).toContain("`slope 3/4`");
  });
});

describe("a roof's clause words are a did-you-mean only on a roof line", () => {
  const W = "  wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }";
  /** Each `E_PARSE`'s hints and fixes, a fix as its applicability and the `[replaced text, new text]` of each edit. */
  const offered = (line: string) => {
    const src = `plan "P" {\n  units mm\n${W}\n  ${line}\n}\n`;
    return compile(src)
      .diagnostics.filter((d) => d.code === "E_PARSE")
      .map((d) => ({
        hints: d.hints,
        fixes: (d.fixes ?? []).map((f) => [
          f.applicability,
          f.edits.map((e) => [src.slice(e.span.start, e.span.end), e.newText]),
        ]),
      }));
  };

  it.each([["sloped"], ["flt"], ["ceilng"]])("`%s` after a room offers no roof clause word", (word) => {
    expect(offered(`room id=a at (0,0) size 3000x3000 ${word}`)).toEqual([{ hints: undefined, fixes: [] }]);
  });

  it.each([
    ["sloped", "ceiling 800 ", "slope", "machine-applicable", "3/4"],
    // A lining that climbs 1000 mm in each mm passes the height limit once it is read, so this one is not certain.
    ["sloped", "ceiling 800 ", "slope", "maybe-incorrect", "1000"],
    ["flt", "ceiling 800 ", "flat", "maybe-incorrect", "1000"],
    ["ceilng", "", "ceiling", "machine-applicable", "1000"],
  ])("`%s` on a roof line is still offered its clause word", (word, head, fixed, applicability, value) => {
    expect(offered(`roof overhang 500 ridge x pitch 30 ${head}${word} ${value}`)).toEqual([
      { hints: [`did you mean \`${fixed}\`?`], fixes: [[applicability, [[word, fixed]]]] },
    ]);
  });
});

describe("fmt, describe(), lint(), Plan JSON and the frame", () => {
  const SLOPED = GABLE.replace("ceiling 500", "ceiling 500 slope 3/4 flat 2000");

  it("`arch fmt` prints the clause back in its place, and the formatted plan resolves to the same planes", () => {
    const out = format(SLOPED);
    expect(out).toContain("roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500 slope 3 / 4 flat 2000");
    expect(format(out)).toBe(out);
    expect(roofsOf(out)[0]!.surfaces).toEqual(roofsOf(SLOPED)[0]!.surfaces);
  });

  it("the slope moves neither describe() nor lint() (blanked to spaces, every UTF-16 offset kept) nor Plan JSON", () => {
    const blanked = SLOPED.replace(" slope 3/4", " ".repeat(" slope 3/4".length));
    expect(roofsOf(blanked)[0]!.surfaces).not.toEqual(roofsOf(SLOPED)[0]!.surfaces);
    expect(allStoreysDiagnosticsPayload(API, SLOPED)).toBe(allStoreysDiagnosticsPayload(API, blanked));
    expect(planToJson(SLOPED).dropped).toEqual(planToJson(blanked).dropped);
  });

  it("every D4 element on a placed whole-file import carries the sloped lining, corner by corner", () => {
    const world = makeVirtualWorld({ "m.arch": SLOPED });
    const placed = (extra: string) =>
      roofsOf(
        `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700)${extra}\n}\n`,
        world,
      ).find((r) => r.surfaces)!.surfaces!;
    const raw = roofsOf(SLOPED)[0]!.surfaces!;
    for (const rotate of [0, 90, 180, 270] as const) {
      for (const mirror of [undefined, "x", "y"] as const) {
        const f = makeFrame({
          origin: { x: 1300, y: -700 },
          rotate,
          ...(mirror ? { mirror } : {}),
          prefix: "g",
          component: "m",
        });
        const got = placed(`${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`);
        const want = raw.map((s) => s.ring.map((p, i) => `${tp(f, p).x},${tp(f, p).y}:${s.z[i]}`).sort());
        expect(got.map(zAt), `rotate ${rotate} mirror ${mirror}`).toEqual(want);
        expect(got.map((s) => [s.kind, s.source, s.datum.z])).toEqual(raw.map((s) => [s.kind, s.source, s.datum.z]));
      }
    }
  });
});

describe("`flat` at `ceiling`: a ceiling level over the whole storey (card RM9.464)", () => {
  const ROOM = (roof: string, head = 2100) => `plan "Level" {
  units mm
  wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  room id=r at (0,0) size 9000x7000 label "Living" uses living
  door id=d on main at 2000 width 900
  window id=w at (4500,0) width 1200 sill 800 head ${head}
  roof overhang 400 wall main ${roof}
}
`;
  const FORMS = [
    "ridge x pitch 25 eaves 2500",
    "ridge y pitch 25 eaves 2500",
    "rise up pitch 5 eaves 2500",
    "rise left pitch 5 eaves 2500",
  ];

  it.each(FORMS)("`%s`: one level patch from inner face to inner face, no sliver at the walls", (form) => {
    const s = lining(ROOM(`${form} ceiling 2240 flat 2240`));
    expect(s.map((p) => [p.source, p.datum])).toEqual([["flat", { z: 2240 }]]);
    expect(zAt(s[0]!)).toEqual(["200,200:2240", "200,6800:2240", "8800,200:2240", "8800,6800:2240"].sort());
  });

  it("`edges`: every face's lining is level", () => {
    const s = lining(ROOM("edges eave eave eave eave pitch 25 eaves 2500 ceiling 2240 flat 2240"));
    expect(s.length).toBe(4);
    expect(s.every((p) => p.source === "flat" && p.z.every((z) => z === 2240))).toBe(true);
  });

  it("two sides of unlike pitch, both level, give the same patch", () => {
    const level = "ridge x pitch 25 eaves 2500 ceiling 2240 flat 2240";
    expect(lining(ROOM(`${level} up pitch 24`))).toEqual(lining(ROOM(level)));
  });

  it.each([...FORMS, "edges eave eave eave eave pitch 25 eaves 2500"])(
    "`%s`: drawing, clear heights and lint are those of a `ceiling` 1 mm lower",
    (form) => {
      const read = (h: number) => {
        const src = ROOM(`${form} ceiling ${h} flat 2240`);
        return [compile(src).svg, describePlan(src, { facts: ["headroom", "woflv"] }), lint(src).map((d) => d.message)];
      };
      expect(read(2240)).toEqual(read(2239));
    },
  );

  it.each(["", " up pitch 24"])("a `flat` 1 mm under `ceiling` is still refused (sides: `%s`)", (sides) => {
    const src = ROOM(`ridge x pitch 25 eaves 2500 ceiling 2240 flat 2239${sides}`);
    expect(errors(src).map((d) => d.code)).toEqual(["E_ROOF_CEILING"]);
  });

  it.each(["", " up pitch 24"])(
    "a `slope` has nothing to rise along and is refused at the `slope` (sides: `%s`)",
    (sides) => {
      const src = ROOM(`ridge x pitch 25 eaves 2500 ceiling 2240 slope 1/4 flat 2240${sides}`);
      expect(errors(src).map((d) => [d.code, text(src, d)])).toEqual([["E_ROOF_CEILING", "slope 1/4"]]);
    },
  );

  it("a head above it: the hint raises `ceiling` and `flat` together, and doing so clears the warning", () => {
    const at = (h: number) => ROOM(`ridge x pitch 25 eaves 2500 ceiling ${h} flat ${h}`, 2400);
    const found = (src: string) => lint(src).filter((d) => d.code === "W_OPENING_ABOVE_LINING");
    const [d] = found(at(2240));
    expect(d!.hints!.join(" ")).toContain("raise the roof's `ceiling` and its `flat` collar, at 2240 mm, together");
    expect(errors(at(2400))).toEqual([]);
    expect(found(at(2400))).toEqual([]);
  });
});
