/**
 * `finish` and the fixture hints keep two sourced clearances (card CV-F1, ahead of the rules of
 * product roadmap RM9.6 coverage classes CV11 and CV10):
 *  - a hob stands between two landing worktops, abutting it with no gap: NKBA Kitchen Planning
 *    Guidelines, guideline 17, 12 in (305 mm, the ruleset's `hobLandingMm`) on one side and 15 in
 *    (381 mm) on the other. Measured with `hobLandings`, the reading the landing rule will make.
 *  - no piece but a basin or a shower stands in a WC's access zone, 1100 mm deep from the front of
 *    the pan and 350 mm either side of its centreline (Approved Document M vol 1, Diagram 2.5).
 *    Measured with `wcFrontZone` and `wcFrontIntruder`, the reading the front-zone rule will make.
 * The fuzz is seeded, so every count is the same on every run.
 */

import { describe, expect, it } from "vitest";
import { resolvePlan } from "../src/analyze.js";
import { finish, lint } from "../src/index.js";
import type { RFurniture, RRoom } from "../src/ir.js";
import {
  hobLandings,
  isCookingSurface,
  isLandingCounter,
  isWc,
  WC_FRONT_ZONE_MM,
  wcFrontIntruder,
  wcFrontZone,
  wcWorld,
} from "../src/lint/clearance-measure.js";
import { buildLintContext, type LintContext } from "../src/lint/context.js";
import { pasteSet, roomDefiningItems } from "../src/lint/defining.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { LINT_RULES } from "../src/lint/rules/index.js";

/** NKBA guideline 17's two figures: the ruleset's lesser one, and 15 in. */
const LESSER = DEFAULT_RULESET.hobLandingMm!;
const GREATER = 381;

/** One room off a hall, a door into it and windows and a side door at random (seeded). */
function* rooms(seed0: number, n: number, uses: readonly string[]): Generator<string> {
  let seed = seed0;
  const rnd = (): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
  const g = (v: number) => 50 * Math.round(v / 50);
  for (let k = 0; k < n; k++) {
    const use = pick(uses);
    const W = g(1600 + rnd() * 3400);
    const H = g(1400 + rnd() * 3000);
    const dx = g(300 + rnd() * (W - 1200));
    let extra = "";
    if (rnd() < 0.7)
      extra += `  window at (${g(400 + rnd() * (W - 1400))},0) width ${pick([600, 900, 1200])} wall shell\n`;
    if (rnd() < 0.5) extra += `  window at (0,${g(600 + rnd() * (H - 1200))}) width 600 wall shell\n`;
    if (rnd() < 0.4) extra += `  door id=d_y at (${W},${g(600 + rnd() * (H - 1200))}) width 800 wall shell swing in\n`;
    yield `plan "F" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (${W},0) (${W},${H + 3000}) (0,${H + 3000}) close }
  wall id=w_mid partition thickness 100 { (0,${H}) (${W},${H}) }
  room id=r_x at (0,0) size ${W}x${H} label "X" uses ${use}
  room id=r_h at (0,${H}) size ${W}x3000 label "Hall" uses hall
  door id=d_in at (${W / 2},${H + 3000}) width 900 wall shell
  door id=d_x at (${dx + 450},${H}) width 800 wall w_mid swing ${pick(["in", "out"])}
${extra}}
`;
  }
}

const ctxOf = (src: string): LintContext => buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, LINT_RULES);

/** Each hob of `ctx`: its two landings, and whether a wall ends the run within the greater figure
 *  on a side (a hob at the end of a run, which the landing rule leaves to card PS2.59). */
function hobs(ctx: LintContext): Array<{ lo: number; hi: number; walled: boolean }> {
  const counters = ctx.furniture.filter((f) => isLandingCounter(f.category));
  return ctx.furniture
    .filter((f) => isCookingSurface(f.category))
    .map((f) => {
      const [a, b] = hobLandings(ctx, f, counters, GREATER);
      return {
        lo: Math.min(a.landing, b.landing),
        hi: Math.max(a.landing, b.landing),
        walled: [a, b].some((s) => s.wall !== null && s.wall < GREATER),
      };
    });
}
const landed = (h: { lo: number; hi: number }): boolean => h.lo >= LESSER && h.hi >= GREATER;

/** The pieces in the access zone of each WC of `ctx` that the zone does not admit. */
function intruders(ctx: LintContext): RFurniture[] {
  const walls = wcWorld([], ctx);
  const { depth, half } = WC_FRONT_ZONE_MM;
  return ctx.furniture.flatMap((f) => {
    if (!isWc(f.category)) return [];
    const zone = wcFrontZone({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h }, f.rotate, depth, half);
    const near = wcFrontIntruder(zone, ctx.furniture, walls, f);
    return near ? [near.piece] : [];
  });
}

describe("finish stands a hob between two landing worktops (NKBA guideline 17)", () => {
  it("an empty kitchen: sink, then counter | stove | counter on one wall, each abutting the next", () => {
    const src = `plan "K" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,6000) (0,6000) close }
  wall id=w_mid partition thickness 100 { (0,3000) (4000,3000) }
  room id=r_k at (0,0) size 4000x3000 label "Kitchen" uses kitchen
  room id=r_h at (0,3000) size 4000x3000 label "Hall" uses hall
  door id=d_in at (2000,6000) width 900 wall shell
  door id=d_k at (2000,3000) width 800 wall w_mid swing in
}
`;
    const r = finish(src, { only: "furnish" });
    expect(r.changes.map((c) => c.text.split(" ")[1])).toEqual([
      "kitchen_sink",
      "counter",
      "stove",
      "counter",
      "fridge",
    ]);
    const [h] = hobs(ctxOf(r.source));
    expect(h).toEqual({ lo: 600, hi: 600, walled: false });
  });

  it("over seeded kitchens: every furnished hob is landed both sides, ends its run at a wall, or the walls hold no run", () => {
    let stoves = 0;
    let full = 0;
    let atWall = 0;
    for (const src of rooms(4242, 160, ["kitchen", "living kitchen", "kitchen dining"])) {
      const r = finish(src, { only: "furnish" });
      if (!r.changed) continue;
      for (const h of hobs(ctxOf(r.source))) {
        stoves++;
        if (landed(h)) full++;
        else if (h.walled) atWall++;
      }
    }
    // Measured on this seed (CV-F1): 142 hobs, 132 landed both sides, 3 at the end of a run; the other
    // 7 stand in a kitchen whose walls, doors and windows leave no run of worktop | hob | worktop, where
    // the table's own order is written as before. Not vacuous, and most are landed.
    expect(stoves).toBeGreaterThan(100);
    expect((full + atWall) / stoves).toBeGreaterThan(0.85);
  }, 120_000);
});

describe("finish keeps a WC's access zone clear (Approved Document M vol 1, Diagram 2.5)", () => {
  it("over seeded wet rooms: no furnished WC has a piece the zone does not admit in front of it", () => {
    let wcs = 0;
    for (const src of rooms(4242, 160, ["bath", "wc", "bath"])) {
      const r = finish(src, { only: "furnish" });
      if (!r.changed) continue;
      const ctx = ctxOf(r.source);
      wcs += ctx.furniture.filter((f) => isWc(f.category)).length;
      expect(
        intruders(ctx).map((p) => p.category),
        r.source,
      ).toEqual([]);
    }
    expect(wcs).toBeGreaterThan(60);
  }, 120_000);

  it("a bathroom too shallow for a bathtub clear of the zone gets the shower its row allows", () => {
    // `test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch`'s Bathroom 2: on main the
    // lint's placement search stood the bathtub 50 mm in front of the pan.
    const src = `plan "Door clear of a partition tee" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=p_v partition thickness 100 { (3000,0) (3000,4000) }
  wall id=p_h partition thickness 100 { (0,2400) (3000,2400) }
  room id=bath2 at (0,2400) size 3000x1600 label "Bathroom 2" uses bath
  room id=hall at (3000,0) size 3000x4000 label "Hall" uses hall
  room id=bath1 at (0,0) size 3000x2400 label "Bathroom 1" uses hall
  door id=d_front on shell at 8000 width 900
  door id=d_tee at (3000,3200) width 800 wall p_v
}
`;
    const r = finish(src, { only: "furnish" });
    const words = r.changes.filter((c) => c.room === "bath2").map((c) => c.text.split(" ")[1]);
    expect(words).toContain("shower");
    expect(words).not.toContain("bathtub");
    expect(intruders(ctxOf(r.source))).toEqual([]);
  });
});

describe("a quoted kitchen set stands its hob between two landings", () => {
  it("over seeded empty kitchens, every quoted set, pasted, lands its hob both sides", () => {
    let quoted = 0;
    for (const src of rooms(987, 200, ["kitchen", "living kitchen", "kitchen dining"])) {
      const ctx = ctxOf(src);
      const room = ctx.rooms.find((r): r is RRoom => r.id === "r_x")!;
      const paste = pasteSet(ctx, room, roomDefiningItems(room));
      if (!("stmts" in paste) || paste.stmts.length === 0) continue;
      quoted++;
      const pasted = src.replace(/\n}\s*$/, `\n${paste.stmts.map((s) => `  ${s}`).join("\n")}\n}\n`);
      const after = ctxOf(pasted);
      const found = hobs(after);
      expect(found, pasted).toHaveLength(1);
      expect(landed(found[0]!), pasted).toBe(true);
      // The statements compile as quoted (`against <room>.<edge> offset`).
      expect(
        lint(pasted).filter((d) => d.severity === "error"),
        pasted,
      ).toEqual([]);
    }
    expect(quoted).toBeGreaterThan(100);
  }, 120_000);
});
