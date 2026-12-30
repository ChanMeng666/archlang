/**
 * A roof's declared planes (card RM9.72, `docs/plans/product-roadmap/design/sloped-ceilings.md`):
 * `roof (overhang … | polygon …) ridge x|y | rise up|down|left|right pitch <deg> [eaves <mm>] [ceiling <mm>
 * [flat <mm>]]`, exported as `resolvePlan`'s `RRoof.surfaces`.
 *
 * What is held here: the planes draw nothing and move neither `describe()` nor `lint()` (the clause
 * blanked to spaces of the same length gives the same payload, so no span moves); the two acceptance
 * fixtures (`test/fixtures/roof-planes/`) resolve to the hand-computed patches, the 45-degree heights in
 * whole millimetres; the canopy adds no habitable area; the eaves outline and its wall reference are the
 * legacy ones; a longer overhang leaves the ceiling where it was; the frame carries the planes (every D4
 * element on a placed whole-file import) and a plan written turned resolves to the turned planes; `arch
 * fmt` and Plan JSON's `dropped`; and each refusal. The corpus law is `roof-planes-byte-identity.test.ts`.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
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
  ERROR_CATALOG,
} from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { makeFrame, tp } from "../src/frame.js";
import type { Point } from "../src/ast.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./helpers/byte-identity-payload.js";
import { exampleNames } from "./helpers/corpus.js";

const API: CompilerApi = { compile, describe: describePlan, lint };
const FIX = "test/fixtures/roof-planes";
const GABLE = readFileSync(`${FIX}/gable-room.arch`, "utf8").replace(/\r\n/g, "\n");
const CANOPY = readFileSync(`${FIX}/entry-canopy.arch`, "utf8").replace(/\r\n/g, "\n");

/** Every roof `resolvePlan` returns for `src`, every storey, in order. */
function roofsOf(src: string, world = makeVirtualWorld({})): RRoof[] {
  const r = resolvePlan(src, { world });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const levels = r.levels.length > 0 ? r.levels.map((l) => l.ir.elements) : [r.ir!.elements];
  return levels.flat().filter((e): e is RRoof => e.kind === "roof");
}

const errorCodes = (src: string) =>
  compile(src)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);

/** `src` with every roof's plane clause blanked to spaces of the same length: the legacy roof, every UTF-16 offset kept. */
const blanked = (src: string) => src.replace(/ (ridge|rise) [^\n#]*/g, (m) => " ".repeat(m.length));

describe("roof planes draw nothing and move neither describe() nor lint()", () => {
  it("the two acceptance fixtures: the payload equals their legacy roofs'", () => {
    for (const src of [GABLE, CANOPY]) {
      expect(blanked(src)).not.toBe(src);
      expect(allStoreysDiagnosticsPayload(API, src)).toBe(allStoreysDiagnosticsPayload(API, blanked(src)));
    }
  });

  it("every shipped example's roof, given planes (a ceiling where it has walls), draws and reads as before", () => {
    let exercised = 0;
    for (const f of exampleNames()) {
      const raw = readFileSync(join("examples", f), "utf8");
      if (!/^\s*roof\b/m.test(raw)) continue;
      const world = makeNodeWorld("examples");
      const add = (clause: (roofLine: string) => string) =>
        raw.replace(
          /^(\s*roof\b[^#\n]*?)([ \t]*(?:#[^\n]*)?)$/gm,
          (_m, head: string, tail: string) => head + clause(head) + tail,
        );
      // A ceiling high enough for the stairs of garden-house.arch and turning-stair.arch: a lower one is a finding of its own, `lint()`
      // reading a stair's headroom under a roof with planes (RM9.572).
      const planes = (head: string) =>
        /\bpolygon\b/.test(head) ? " rise up pitch 30" : " ridge x pitch 30 ceiling 2400";
      const withPlanes = add(planes);
      const spaces = add((head) => " ".repeat(planes(head).length));
      if (compile(withPlanes, { world }).diagnostics.some((d) => d.severity === "error")) continue; // not a rectangle
      expect(allStoreysDiagnosticsPayload(API, withPlanes, { world }), f).toBe(
        allStoreysDiagnosticsPayload(API, spaces, { world }),
      );
      exercised++;
    }
    expect(exercised).toBeGreaterThanOrEqual(3);
  }, 30_000);
});

/** A patch's heights by vertex, as `"x,y:z"` (the ring read as a set: it is a rectangle). */
const zAt = (s: RRoofSurface) => s.ring.map((p, i) => `${p.x},${p.y}:${s.z[i]}`).sort();

describe("the acceptance fixtures", () => {
  it("the gable room: two exterior planes sharing one ridge, two lining patches from a 500 mm kneewall at 45 degrees", () => {
    const [roof] = roofsOf(GABLE);
    const s = roof!.surfaces!;
    expect(s.map((p) => [p.kind, p.source])).toEqual([
      ["roof", "wall-face"],
      ["roof", "wall-face"],
      ["ceiling", "inner-face"],
      ["ceiling", "inner-face"],
    ]);
    // Outer faces at x = -200 and 6200 (eaves 600), the outline 500 mm beyond; 45 degrees rises exactly 1:1.
    expect(zAt(s[0]!)).toEqual(["-700,-700:100", "-700,4700:100", "3000,-700:3800", "3000,4700:3800"].sort());
    expect(s[0]!.datum).toEqual({
      z: 600,
      line: [
        { x: -200, y: -200 },
        { x: -200, y: 4200 },
      ],
    });
    expect(s[1]!.datum).toEqual({
      z: 600,
      line: [
        { x: 6200, y: -200 },
        { x: 6200, y: 4200 },
      ],
    });
    expect(s[0]!.ridge).toEqual(s[1]!.ridge);
    expect(s[0]!.ridge).toEqual([
      { x: 3000, y: -700 },
      { x: 3000, y: 4700 },
    ]);
    // The lining between the inner faces (0..6000 by 0..4000): h(d) = 0.5 + d, peak 3.5 m on the ridge.
    expect(zAt(s[2]!)).toEqual(["0,0:500", "0,4000:500", "3000,0:3500", "3000,4000:3500"].sort());
    expect(zAt(s[3]!)).toEqual(["3000,0:3500", "3000,4000:3500", "6000,0:500", "6000,4000:500"].sort());
    expect(s[2]!.datum).toEqual({
      z: 500,
      line: [
        { x: 0, y: 0 },
        { x: 0, y: 4000 },
      ],
    });
    // Every height is a whole millimetre (the slope drops its float noise).
    expect(s.flatMap((p) => p.z).every(Number.isInteger)).toBe(true);
  });

  it("the canopy: one exterior plane rising toward the house, and no habitable area", () => {
    const roofs = roofsOf(CANOPY);
    expect(roofs.map((r) => r.surfaces?.length)).toEqual([undefined, 1]);
    const [plane] = roofs[1]!.surfaces!;
    expect([plane!.kind, plane!.source]).toEqual(["roof", "edge"]);
    expect(plane!.datum.line).toEqual([
      { x: 3000, y: 7600 },
      { x: 5000, y: 7600 },
    ]);
    expect(plane!.z.filter((z) => z === 2400)).toHaveLength(2);
    expect(Math.max(...plane!.z)).toBeGreaterThan(2400);
    // The canopy is in no room: the plan's areas are those of the same plan with no canopy at all.
    const without = CANOPY.replace(/^\s*roof polygon[^\n]*\n/m, "");
    const totals = (src: string) => (describePlan(src) as unknown as { totals: unknown }).totals;
    expect(totals(CANOPY)).toEqual(totals(without));
    expect((totals(CANOPY) as { floor_area_m2: number }).floor_area_m2).toBe(48);
  });
});

describe("the legacy outline, its wall, and the support lines", () => {
  it("the eaves ring and the ring it follows are the legacy roof's", () => {
    const [planes] = roofsOf(GABLE);
    const [legacy] = roofsOf(blanked(GABLE));
    expect(planes!.ring).toEqual(legacy!.ring);
    expect(planes!._follows).toBe("shell");
    expect(legacy!.surfaces).toBeUndefined();
  });

  it("a named ring carries planes, and an unknown one is still E_ROOF_WALL", () => {
    const named = GABLE.replace("roof overhang 500", "roof overhang 500 wall shell");
    expect(roofsOf(named)[0]!.surfaces).toEqual(roofsOf(GABLE)[0]!.surfaces);
    expect(errorCodes(GABLE.replace("roof overhang 500", "roof overhang 500 wall nope"))).toEqual(["E_ROOF_WALL"]);
  });

  it("a longer overhang moves the eaves edge and leaves every interior height where it was", () => {
    const longer = roofsOf(GABLE.replace("roof overhang 500", "roof overhang 900"))[0]!.surfaces!;
    const base = roofsOf(GABLE)[0]!.surfaces!;
    expect(longer.filter((p) => p.kind === "ceiling")).toEqual(base.filter((p) => p.kind === "ceiling"));
    expect(longer[0]!.datum).toEqual(base[0]!.datum);
    expect(Math.min(...longer[0]!.z)).toBe(-300); // 600 − 900 at the outline's edge
  });

  it("a flat collar splits the lining at d = (flat − ceiling)/s: the constructed section's 2.00 and 3.00 m", () => {
    // The design's constructed attic, before: inner faces 5.00 m apart, kneewall 0.80 m, slope 0.75, collar 2.30 m.
    const src = `plan "Collar" {
  units mm
  wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
  room id=attic at (-150,-150) size 5300x4800
  roof overhang 400 ridge y pitch 36.86989764584402 ceiling 800 flat 2300
}
`;
    const lining = roofsOf(src)[0]!.surfaces!.filter((p) => p.kind === "ceiling");
    expect(lining.map((p) => p.source)).toEqual(["inner-face", "inner-face", "flat"]);
    expect(zAt(lining[2]!)).toEqual(["2000,0:2300", "2000,4500:2300", "3000,0:2300", "3000,4500:2300"].sort());
    expect(lining[2]!.datum).toEqual({ z: 2300 });
    expect(lining.some((p) => p.ridge)).toBe(false);
  });

  it("a mono-pitch rises toward its side, and its collar keeps the high side", () => {
    const src = `plan "Mono" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000
  roof overhang 300 rise left pitch 45 eaves 2500 ceiling 2400 flat 2800
}
`;
    const s = roofsOf(src)[0]!.surfaces!;
    expect(s.map((p) => p.source)).toEqual(["wall-face", "inner-face", "flat"]);
    // Low face x = 4100 (outer) / 3900 (inner); 45 degrees: the roof is 2500 + (4100 − x).
    expect(zAt(s[0]!)).toEqual(["-400,-400:7000", "-400,3400:7000", "4400,-400:2200", "4400,3400:2200"].sort());
    expect(zAt(s[1]!)).toEqual(["3500,100:2800", "3500,2900:2800", "3900,100:2400", "3900,2900:2400"].sort());
    expect(zAt(s[2]!)).toEqual(["100,100:2800", "100,2900:2800", "3500,100:2800", "3500,2900:2800"].sort());
  });
});

describe("every rise direction, the kneewall's boundary and the clause's line", () => {
  const MONO = (clause: string) => `plan "Mono" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000
  roof overhang 300 ${clause}
}
`;

  it("`rise down` rises toward larger y from the face at y = -100", () => {
    const [s] = roofsOf(MONO("rise down pitch 45 eaves 2500"))[0]!.surfaces!;
    expect(zAt(s!)).toEqual(["-400,-400:2200", "4400,-400:2200", "-400,3400:6000", "4400,3400:6000"].sort());
    expect(s!.datum).toEqual({
      z: 2500,
      line: [
        { x: -100, y: -100 },
        { x: 4100, y: -100 },
      ],
    });
  });

  it("`rise right` rises toward larger x from the face at x = -100, its lining from the inner face at x = 100", () => {
    const s = roofsOf(MONO("rise right pitch 45 eaves 2500 ceiling 2400"))[0]!.surfaces!;
    expect(zAt(s[0]!)).toEqual(["-400,-400:2200", "-400,3400:2200", "4400,-400:7000", "4400,3400:7000"].sort());
    expect(s[0]!.datum.line).toEqual([
      { x: -100, y: -100 },
      { x: -100, y: 3100 },
    ]);
    expect(zAt(s[1]!)).toEqual(["100,100:2400", "100,2900:2400", "3900,100:6200", "3900,2900:6200"].sort());
  });

  it("the kneewall may meet the roof at the inner face, and not a millimetre above it", () => {
    // 45 degrees, eaves 600 at the outer face: the roof is at 600 + 200 = 800 at the inner face.
    const meets = roofsOf(MONO("ridge x pitch 45 eaves 600 ceiling 800"))[0]!.surfaces!;
    expect(Math.min(...meets.filter((p) => p.kind === "ceiling").flatMap((p) => p.z))).toBe(800);
    expect(errorCodes(MONO("ridge x pitch 45 eaves 600 ceiling 801"))).toEqual(["E_ROOF_CEILING"]);
  });

  it("a derived height over 100 m is E_HEIGHT_RANGE at the pitch; one below the floor at the overhang edge stands", () => {
    const src = MONO("ridge x pitch 89.99 eaves 600");
    const [d] = compile(src).diagnostics.filter((x) => x.severity === "error");
    expect(d!.code).toBe("E_HEIGHT_RANGE");
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("89.99");
    expect(d!.message).toMatch(/^Roof "roof_1" rises to \d+(\.\d+)? mm at this `pitch`/);
    const low = roofsOf(MONO("ridge x pitch 60 eaves 100"))[0]!.surfaces!;
    expect(Math.min(...low[0]!.z)).toBeLessThan(0);
  });

  it("an outline that is not a rectangle has its own message under E_ROOF_PITCH", () => {
    const L = MONO("rise up pitch 20").replace("(4000,3000) (0,3000)", "(4000,3000) (2000,3000) (2000,5000) (0,5000)");
    const [d] = compile(L).diagnostics.filter((x) => x.severity === "error");
    expect([d!.code, d!.message]).toEqual([
      "E_ROOF_PITCH",
      'Roof "roof_1" declares planes on an outline that is not an axis-aligned rectangle',
    ]);
  });

  it("a clause word that starts the next line's statement stays that statement", () => {
    const lets = "  units mm\n  let flat = 1\n  let eaves = 1\n  let pitch = 1\n  let ceiling = 1\n";
    // Each word where the roof line would read it next: `eaves`/`ceiling` after the pitch, `flat` after the ceiling.
    for (const [roof, next] of [
      ["ridge x pitch 30", "eaves = 2"],
      ["ridge x pitch 30", "ceiling = 4"],
      ["ridge x pitch 30 eaves 2400", "ceiling = 4"],
      ["ridge x pitch 30 ceiling 500", "flat = 2300"],
      ["rise up pitch 30", "pitch = 3"],
    ] as const) {
      const src = MONO(`${roof}\n  ${next}`).replace("  units mm\n", lets);
      expect(
        compile(src).diagnostics.map((x) => x.code),
        next,
      ).toEqual(["W_REASSIGN_DEPRECATED"]);
      expect(roofsOf(src)[0]!.surfaces, next).toEqual(roofsOf(MONO(roof))[0]!.surfaces);
    }
    expect(errorCodes(MONO("ridge x\n  pitch 30"))).toEqual(["E_PARSE"]);
  });
});

describe("the frame carries the planes", () => {
  /**
   * `g` applied to a surface, vertex by vertex (heights are invariant), then the ring put back in the
   * order the type promises: wound clockwise on the page (y down: positive shoelace sum), starting at
   * the corner of least x + y. Corners and heights move as pairs.
   */
  const carry = (f: ReturnType<typeof makeFrame>, s: RRoofSurface): RRoofSurface => {
    const pts = (ps: Point[]) => ps.map((p) => tp(f, p));
    let pairs = pts(s.ring).map((p, i) => ({ p, z: s.z[i]! }));
    const area2 = pairs.reduce((a, { p }, i) => {
      const q = pairs[(i + 1) % pairs.length]!.p;
      return a + (p.x * q.y - q.x * p.y);
    }, 0);
    if (area2 < 0) pairs = pairs.reverse();
    const first = pairs.reduce((b, c, i) => (c.p.x + c.p.y < pairs[b]!.p.x + pairs[b]!.p.y ? i : b), 0);
    pairs = [...pairs.slice(first), ...pairs.slice(0, first)];
    return {
      ...s,
      ring: pairs.map((c) => c.p),
      z: pairs.map((c) => c.z),
      datum: s.datum.line ? { ...s.datum, line: pts(s.datum.line) as [Point, Point] } : s.datum,
      ...(s.ridge ? { ridge: pts(s.ridge) as [Point, Point] } : {}),
    };
  };

  // A gable whose sides differ (RM9.207): at 45 degrees its ridge, x = 2900, and every height are whole.
  const SIDED = GABLE.replace("ceiling 500", "ceiling 500 left eaves 800 ceiling 700");

  it.each([GABLE, CANOPY, SIDED])(
    "every D4 element on a placed whole-file import: surfaces(gP) = g · surfaces(P0)",
    (mod) => {
      const world = makeVirtualWorld({ "m.arch": mod });
      const placed = (at: string, extra: string) =>
        roofsOf(`plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at ${at}${extra}\n}\n`, world)
          .filter((r) => r.surfaces)
          .map((r) => r.surfaces!);
      const p0 = placed("(0, 0)", "");
      expect(p0.length).toBe(1);
      for (const rotate of [0, 90, 180, 270] as const) {
        for (const mirror of [undefined, "x", "y"] as const) {
          const f = makeFrame({
            origin: { x: 1300, y: -700 },
            rotate,
            ...(mirror ? { mirror } : {}),
            prefix: "g",
            component: "m",
          });
          const extra = `${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`;
          expect(placed("(1300, -700)", extra), `rotate ${rotate} mirror ${mirror}`).toEqual(
            p0.map((ss) => ss.map((s) => carry(f, s))),
          );
        }
      }
    },
  );

  it.each([
    [" rotate 90", "rotate 90"],
    [" mirror x", "mirror x"],
    [" rotate 180 mirror y", "rotate 180 + mirror y"],
  ])(
    "under%s every ring starts at its least-x, least-y corner and runs clockwise, heights with their corners",
    (extra) => {
      const world = makeVirtualWorld({ "m.arch": GABLE });
      const at = (more: string) =>
        roofsOf(
          `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300, -700)${more}\n}\n`,
          world,
        ).find((r) => r.surfaces)!.surfaces!;
      const placed = at(extra);
      const f = makeFrame({
        origin: { x: 1300, y: -700 },
        rotate: extra.includes("180") ? 180 : extra.includes("90") ? 90 : 0,
        ...(extra.includes("mirror") ? { mirror: extra.endsWith("x") ? ("x" as const) : ("y" as const) } : {}),
        prefix: "g",
        component: "m",
      });
      for (const [k, s] of placed.entries()) {
        const [a, b, c, d] = s.ring;
        const x0 = Math.min(...s.ring.map((p) => p.x));
        const y0 = Math.min(...s.ring.map((p) => p.y));
        expect([a, b!.y === a!.y && b!.x > a!.x, c!.x === b!.x && c!.y > b!.y, d!.x === a!.x && d!.y === c!.y]).toEqual(
          [{ x: x0, y: y0 }, true, true, true],
        );
        // The same corner keeps the same height: as a set of corner:height pairs, the placed patch is g · P0's.
        const raw = roofsOf(GABLE)[0]!.surfaces![k]!;
        expect(zAt(s)).toEqual(raw.ring.map((p, i) => `${tp(f, p).x},${tp(f, p).y}:${raw.z[i]}`).sort());
      }
    },
  );

  it("a plan written transposed (x and y swapped, `ridge y` → `ridge x`) resolves to the transposed planes", () => {
    const swap = (src: string) =>
      src
        .replace(/\((-?\d+),(-?\d+)\)/g, "($2,$1)")
        .replace("size 6200x4200", "size 4200x6200")
        .replace("ridge y", "ridge x");
    const t = roofsOf(swap(GABLE))[0]!.surfaces!;
    const base = roofsOf(GABLE)[0]!.surfaces!;
    const key = (s: RRoofSurface) => `${s.kind}|${s.source}|${s.datum.z}|${zAt(s).join(";")}`;
    const transposed = (s: RRoofSurface) => ({ ...s, ring: s.ring.map((p) => ({ x: p.y, y: p.x })) });
    expect(t.map(key).sort()).toEqual(base.map((s) => key(transposed(s))).sort());
  });
});

describe("fmt, Plan JSON and the refusals", () => {
  it("`arch fmt` prints the clauses back, and the formatted plan resolves to the same planes", () => {
    for (const src of [GABLE, CANOPY]) {
      const out = format(src);
      expect(out).toMatch(/ (ridge|rise) \w+ pitch \d+/);
      expect(format(out)).toBe(out);
      expect(roofsOf(out).map((r) => r.surfaces)).toEqual(roofsOf(src).map((r) => r.surfaces));
    }
    const all = GABLE.replace("ceiling 500", "ceiling 500 flat 2000");
    expect(format(all)).toContain("roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500 flat 2000");
  });

  it("Plan JSON reports the roof, planes and all, as dropped rather than losing it silently", () => {
    expect(planToJson(CANOPY).dropped).toEqual([{ clause: "roof", count: 2, ids: ["roof_1", "roof_2"] }]);
  });

  const BOX = `plan "T" {\n  units mm\n  wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  room id=r at (0,0) size 4000x3000\n  ROOF\n}\n`;
  const L = BOX.replace("(4000,3000) (0,3000)", "(4000,3000) (2000,3000) (2000,5000) (0,5000)");
  it.each([
    ["a pitch of 0", BOX, "roof overhang 300 ridge x pitch 0", "E_ROOF_PITCH"],
    ["a pitch of 90", BOX, "roof overhang 300 ridge x pitch 90", "E_ROOF_PITCH"],
    ["an L-shaped ring", L, "roof overhang 300 rise up pitch 20", "E_ROOF_PITCH"],
    [
      "a ceiling on a polygon",
      BOX,
      "roof polygon (0,0) (100,0) (100,100) (0,100) rise up pitch 20 ceiling 100",
      "E_ROOF_CEILING",
    ],
    ["a kneewall above the roof", BOX, "roof overhang 300 ridge x pitch 30 eaves 1000 ceiling 1300", "E_ROOF_CEILING"],
    ["a collar below the kneewall", BOX, "roof overhang 300 ridge x pitch 30 ceiling 800 flat 700", "E_ROOF_CEILING"],
    ["a collar above the peak", BOX, "roof overhang 300 ridge x pitch 30 ceiling 800 flat 9000", "E_ROOF_CEILING"],
    ["negative eaves", BOX, "roof overhang 300 ridge x pitch 30 eaves 0-5", "E_HEIGHT_RANGE"],
    ["`ridge z`", BOX, "roof overhang 300 ridge z pitch 30", "E_PARSE"],
    ["no pitch", BOX, "roof overhang 300 rise up eaves 30", "E_PARSE"],
    ["`flat` without `ceiling`", BOX, "roof overhang 300 rise up pitch 20 flat 30", "E_PARSE"],
  ])("refuses %s", (_what, shape, line, code) => {
    expect(errorCodes(shape.replace("ROOF", line))).toEqual([code]);
  });
});

describe("review residue (RM9.132): clause hints, the lower bound, clause spans", () => {
  const roofPlan = (line: string) =>
    `plan "T" {\n  units mm\n  wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  room id=r at (0,0) size 4000x3000\n  ${line}\n}\n`;
  const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
  const text = (src: string, d: { span?: { start: number; end: number } }) => src.slice(d.span!.start, d.span!.end);

  it("a roof clause written with its value in parentheses reads as a call and says why", () => {
    for (const [word, example, head] of [
      ["eaves", "eaves 2400", ""],
      ["ceiling", "ceiling 2100", ""],
      ["flat", "flat 2400", " ceiling 800"],
    ] as const) {
      const src = roofPlan(`roof overhang 300 ridge x pitch 30${head}\n  ${word} (2400)`);
      const d = errors(src).find((x) => x.code === "E_UNKNOWN_COMPONENT");
      expect(d?.hints?.[0], word).toContain(`\`${word}\` is also a roof clause`);
      expect(d?.hints?.[0], word).toContain(`\`${example}\``);
    }
    const same = errors(roofPlan("roof overhang 300 ridge x pitch 30 eaves (2400)")).find(
      (x) => x.code === "E_UNKNOWN_COMPONENT",
    );
    expect(same?.hints?.[0]).toContain("`eaves` is also a roof clause");
  });

  it("a misspelt clause word is read by the statement it stands in, not the line's first word (RM9.136)", () => {
    const at = (src: string, word: string) =>
      compile(src).diagnostics.find((d) => d.message === `Unknown statement "${word}"`)!;
    const wall = "wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }";
    const roof = "roof overhang 300 ridge x pitch 30 ceilng 800";
    // A roof inside a block, or a whole plan, written on one line; and an outline wrapped over two.
    for (const src of [
      `plan "T" {\n  units mm\n  level 1 "G" { ${wall} ${roof} }\n}\n`,
      `plan "T" {\n  units mm\n  if true { ${roof} }\n}\n`,
      `plan "T" { units mm ${wall} ${roof} }\n`,
      roofPlan("roof polygon (0,0) (4000,0)\n    (4000,3000) (0,3000) ridge x pitch 30 ceilng 800"),
    ]) {
      const d = at(src, "ceilng");
      expect(d.hints, src).toEqual(["did you mean `ceiling`?"]);
      const e = d.fixes![0]!.edits[0]!;
      const fixed = src.slice(0, e.span.start) + e.newText + src.slice(e.span.end);
      expect(
        errors(fixed).filter((x) => x.code === "E_PARSE"),
        src,
      ).toEqual([]);
    }
    // Where the statement is no roof, no roof word is offered: after a block that holds one, first in
    // a block that follows one, and after another statement on a roof's line.
    const good = "roof overhang 300 ridge x pitch 30";
    for (const src of [
      `plan "T" {\n  units mm\n  level 1 "G" { ${good} } ceilng 800\n}\n`,
      `plan "T" {\n  units mm\n  if true { ${good} } else { ceilng 800 }\n}\n`,
      roofPlan(`${good} zone z { ceilng 800 }`),
      roofPlan(`${good} show route fire ceilng 800`),
      roofPlan(`${good} column at (100,100) size 200x200 ceilng 800`),
    ])
      expect(at(src, "ceilng").hints ?? [], src).not.toContain("did you mean `ceiling`?");
    // The words of a surface's `steps` go by the same start.
    const steps = "outdoor paving at (0,-1200) size 1200x1200 steps down top risers 2 going 300 drp 340";
    const d = at(`plan "T" {\n  units mm\n  level 1 "G" { ${steps} }\n}\n`, "drp");
    expect(d.hints).toEqual(["did you mean `drop`?"]);
  });

  it("a derived height below -100 m is E_HEIGHT_RANGE at the pitch, as terrain's lower bound", () => {
    const src = roofPlan("roof overhang 20000 ridge x pitch 80");
    const [d, ...rest] = errors(src);
    expect(rest).toEqual([]);
    expect(d!.code).toBe("E_HEIGHT_RANGE");
    expect(text(src, d!)).toBe("80");
    expect(d!.message).toMatch(
      /^Roof "roof_1" descends to -\d+(\.\d+)? mm at this `pitch`: a height must be no less than -100000 mm/,
    );
    expect(errors(roofPlan("roof overhang 20000 ridge x pitch 45"))).toEqual([]);
  });

  it("each height clause refuses at its own span, not the whole roof statement's", () => {
    for (const [line, clause] of [
      ["roof overhang 300 ridge x pitch 30 eaves 99999999", "eaves 99999999"],
      ["roof overhang 300 ridge x pitch 30 ceiling 99999999", "ceiling 99999999"],
      ["roof overhang 300 ridge x pitch 30 ceiling 800 flat 99999999", "flat 99999999"],
      ["roof overhang 300 ridge x pitch 30 eaves 1000 ceiling 1300", "ceiling 1300"],
      ["roof overhang 300 ridge x pitch 30 ceiling 800 flat 700", "flat 700"],
      ["roof polygon (0,0) (9000,0) (9000,6000) (0,6000) ridge x pitch 30 ceiling 800", "ceiling 800"],
    ] as const) {
      const src = roofPlan(line);
      const [d] = errors(src);
      expect(text(src, d!), line).toBe(clause);
    }
  });

  it("the catalogue entry names the roof clauses", () => {
    const entry = ERROR_CATALOG.E_HEIGHT_RANGE;
    expect(JSON.stringify(entry)).toMatch(/eaves/);
    expect(JSON.stringify(entry)).toContain("[−100 m, 100 m]");
    expect(JSON.stringify(entry)).toContain("A roof clause carries no automatic fix");
  });

  it("`ridge` and its axis split over two lines say so, not that the axis is not x or y", () => {
    const [d] = errors(roofPlan("roof overhang 300 ridge\n  x pitch 30"));
    expect(d!.code).toBe("E_PARSE");
    expect(d!.message).not.toContain("takes `x` or `y`");
    expect(d!.message).toContain("same line");
    const [r] = errors(roofPlan("roof overhang 300 rise\n  up pitch 20"));
    expect(r!.code).toBe("E_PARSE");
    expect(r!.message).toContain("`rise` and its `up` belong on the same line");
    const [z] = errors(roofPlan("roof overhang 300 ridge z pitch 30"));
    expect(z!.message).toContain("takes `x` or `y`");
  });
});
