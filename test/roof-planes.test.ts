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

import { readdirSync, readFileSync } from "node:fs";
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
} from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { makeFrame, tp } from "../src/frame.js";
import type { Point } from "../src/ast.js";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./helpers/byte-identity-payload.js";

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

/** `src` with every roof's plane clause blanked to spaces of the same length: the legacy roof, every byte offset kept. */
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
    for (const f of readdirSync("examples")
      .filter((n) => n.endsWith(".arch"))
      .sort()) {
      const raw = readFileSync(join("examples", f), "utf8");
      if (!/^\s*roof\b/m.test(raw)) continue;
      const world = makeNodeWorld("examples");
      const add = (clause: (roofLine: string) => string) =>
        raw.replace(
          /^(\s*roof\b[^#\n]*?)([ \t]*(?:#[^\n]*)?)$/gm,
          (_m, head: string, tail: string) => head + clause(head) + tail,
        );
      const planes = (head: string) =>
        /\bpolygon\b/.test(head) ? " rise up pitch 30" : " ridge x pitch 30 ceiling 1200";
      const withPlanes = add(planes);
      const spaces = add((head) => " ".repeat(planes(head).length));
      if (compile(withPlanes, { world }).diagnostics.some((d) => d.severity === "error")) continue; // not a rectangle
      expect(allStoreysDiagnosticsPayload(API, withPlanes, { world }), f).toBe(
        allStoreysDiagnosticsPayload(API, spaces, { world }),
      );
      exercised++;
    }
    expect(exercised).toBeGreaterThanOrEqual(3);
  });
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

describe("the frame carries the planes", () => {
  /** `g` applied to a surface, vertex by vertex (heights are invariant). */
  const carry = (f: ReturnType<typeof makeFrame>, s: RRoofSurface): RRoofSurface => {
    const pts = (ps: Point[]) => ps.map((p) => tp(f, p));
    return {
      ...s,
      ring: pts(s.ring),
      datum: s.datum.line ? { ...s.datum, line: pts(s.datum.line) as [Point, Point] } : s.datum,
      ...(s.ridge ? { ridge: pts(s.ridge) as [Point, Point] } : {}),
    };
  };

  it.each([GABLE, CANOPY])("every D4 element on a placed whole-file import: surfaces(gP) = g · surfaces(P0)", (mod) => {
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
  });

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
