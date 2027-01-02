/**
 * Card CV-F1: `finish` and the defining-piece hints keep two sourced clearances, ahead of the rules
 * of product roadmap RM9.6 coverage classes CV11 and CV10:
 *  - a hob between two landing worktops: NKBA Kitchen Planning Guidelines, guideline 17, 12 in
 *    (305 mm, the ruleset's `hobLandingMm`) on one side and 15 in (381 mm) on the other. Every
 *    worktop module the table tries (600 and 400 mm) is wider than both, so a counter abutting each
 *    side of the hob lands it;
 *  - no piece but a basin or a shower in a WC's access zone, 1100 mm deep from the front of the pan
 *    and 350 mm either side of its centreline (Approved Document M vol 1, Diagram 2.5).
 *
 * THE LAW (coordinator's ruling for PR #1073): per room, `finish` with the CV-F1 upgrade places a
 * superset (a multiset, by word) of the pieces it places without it, and its finished plan holds no
 * lint code more often than that plan does. The upgrade is strictly additive: where it cannot meet
 * both landings, or clear a zone without dropping a piece, the room is furnished as before (a hob
 * landed one side, or a bathtub in the zone, is then the rule's to report). Measured over seeded
 * one-room, mixed-use and L-shaped fuzz, so every count below is the same on every run.
 *
 * CV11 (`W_HOB_NO_LANDING`) registered the landing rule this file was written ahead of; its own law,
 * that `finish` never empties a kitchen for it and names it instead, is the last block.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { snapToGrid } from "../src/num-format.js";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { describe, expect, it } from "vitest";
import { codesOf } from "../src/finish.js";
import { type FurnishCodes, furnishStage } from "../src/furnish.js";
import { compile, lint } from "../src/index.js";
import type { RFurniture, RRoom } from "../src/ir.js";
import { isCookingSurface, isWc, wcWorld } from "../src/lint/clearance-measure.js";
import { buildLintContext, type LintContext } from "../src/lint/context.js";
import { pasteSet, roomDefiningItems, withClearances } from "../src/lint/defining.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { wcZoneClear } from "../src/lint/wc-front-zone.js";

/** A seeded generator of one room off a hall, as `family` asks: one-room kitchens and wet rooms,
 *  mixed-use rooms (the PR review's), or L-shaped rooms (a polygon with its top-right corner cut). */
function* plans(seed0: number, n: number, family: "one" | "mixed" | "L"): Generator<string> {
  let seed = seed0;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; // 32-bit: a float product loses its low bits
    return seed / 0x7fffffff;
  };
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
  const USES = {
    one: ["kitchen", "kitchen", "living kitchen", "kitchen dining", "bath", "bath", "wc"],
    mixed: [
      "kitchen dining",
      "kitchen living dining",
      "kitchen living dining office",
      "kitchen bath",
      "kitchen bedroom",
    ],
    L: ["kitchen", "bath", "kitchen dining"],
  } as const;
  for (let k = 0; k < n; k++) {
    const grid = pick([50, 100]);
    const g = (v: number) => snapToGrid(v, grid);
    const use = pick(USES[family]);
    const big = family === "mixed";
    const W = g((big ? 2400 : 1600) + rnd() * (big ? 5000 : 3400));
    const H = g((big ? 2400 : 1400) + rnd() * (big ? 4000 : 3000));
    const dx = g(450 + rnd() * Math.max(0, W - 1200));
    let extra = "";
    if (rnd() < 0.6 && W >= 1600) extra += `  window at (${g(500 + rnd() * (W - 1000))},0) width 600 wall shell\n`;
    if (rnd() < 0.4 && H >= 1600) extra += `  window at (0,${g(500 + rnd() * (H - 1000))}) width 600 wall shell\n`;
    if (rnd() < 0.3 && H >= 1600)
      extra += `  door id=d_y at (${W},${g(600 + rnd() * (H - 1200))}) width 800 wall shell swing ${pick(["in", "out"])}\n`;
    const room =
      family === "L"
        ? (() => {
            const nx = g(W * (0.5 + rnd() * 0.3));
            const ny = g(H * (0.3 + rnd() * 0.3));
            return {
              shell: `(0,0) (${nx},0) (${nx},${ny}) (${W},${ny}) (${W},${H + 3000}) (0,${H + 3000})`,
              room: `room id=r_x polygon (0,0) (${nx},0) (${nx},${ny}) (${W},${ny}) (${W},${H}) (0,${H}) label "X" uses ${use}`,
            };
          })()
        : {
            shell: `(0,0) (${W},0) (${W},${H + 3000}) (0,${H + 3000})`,
            room: `room id=r_x at (0,0) size ${W}x${H} label "X" uses ${use}`,
          };
    yield `plan "F" {
  units mm
  grid ${grid}
  wall id=shell exterior thickness 200 { ${room.shell} close }
  wall id=w_mid partition thickness 100 { (0,${H}) (${W},${H}) }
  ${room.room}
  room id=r_h at (0,${H}) size ${W}x3000 label "Hall" uses hall
  door id=d_in at (${g(W / 2)},${H + 3000}) width 900 wall shell
  door id=d_x at (${dx},${H}) width 800 wall w_mid swing ${pick(["in", "out"])}
${family === "L" ? "" : extra}}
`;
  }
}

/**
 * `finish`'s furnish stage on `src`, and the measure it read. The two laws below sweep the same seeded
 * plans, so each plan is furnished once and its codes measured once, however many blocks read it.
 */
const stages = new Map<string, { codes: (s: string) => FurnishCodes; now: ReturnType<typeof furnishStage> }>();
function stage(src: string) {
  const held = stages.get(src);
  if (held) return held;
  const memo = new Map();
  const codes = (s: string) => codesOf(s, {}, memo);
  const made = { codes, now: furnishStage(src, {}, codes) };
  stages.set(src, made);
  return made;
}

/** `finish`'s furnish stage with and without the upgrade, measured as `finish` measures a plan. */
function both(src: string) {
  const { codes, now } = stage(src);
  return { before: furnishStage(src, {}, codes, { upgrade: false }), after: now };
}

/** The words each room was given. */
function byRoom(r: ReturnType<typeof furnishStage>): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const c of r.changes) {
    const m = out.get(c.room!) ?? new Map<string, number>();
    const w = c.text.split(" ")[1]!;
    m.set(w, (m.get(w) ?? 0) + 1);
    out.set(c.room!, m);
  }
  return out;
}

/** `lint()` of a source, once: the laws below read one finished plan's findings several times. */
const linted = new Map<string, ReturnType<typeof lint>>();
function lintOnce(src: string): ReturnType<typeof lint> {
  const held = linted.get(src);
  if (held) return held;
  const found = lint(src);
  linted.set(src, found);
  return found;
}

/** Every lint code of a source, drafting ones included, as a multiset. */
function lintCodes(src: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of lintOnce(src)) m.set(d.code!, (m.get(d.code!) ?? 0) + 1);
  return m;
}

const ctxOf = (src: string): LintContext => buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, LINT_RULES);
const rect = (f: RFurniture) => ({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h });

/** How many hobs of `ctx` have a counter abutting each side face along their wall. */
function landedHobs(ctx: LintContext): number {
  const counters = ctx.furniture.filter((f) => f.category === "counter" || f.category === "worktop");
  return ctx.furniture.filter((f) => {
    if (!isCookingSurface(f.category)) return false;
    const s = rect(f);
    const alongX = (f.rotate ?? 0) % 180 === 0;
    const abuts = (lo: boolean) =>
      counters.some((c) => {
        const r = rect(c);
        if (alongX)
          return (
            Math.abs(lo ? r.x + r.w - s.x : r.x - (s.x + s.w)) < 1e-6 &&
            Math.min(r.y + r.h, s.y + s.h) - Math.max(r.y, s.y) > 0
          );
        return (
          Math.abs(lo ? r.y + r.h - s.y : r.y - (s.y + s.h)) < 1e-6 &&
          Math.min(r.x + r.w, s.x + s.w) - Math.max(r.x, s.x) > 0
        );
      });
    return abuts(true) && abuts(false);
  }).length;
}

/** How many WCs of `ctx` have a piece the zone does not admit in front of them. */
function intrudedWcs(ctx: LintContext): number {
  const walls = wcWorld([], ctx);
  return ctx.furniture.filter(
    (f) =>
      isWc(f.category) &&
      !wcZoneClear(
        f,
        ctx.furniture.filter((o) => o !== f && o.room === f.room),
        walls,
      ),
  ).length;
}

describe("the superset law: the upgrade adds, never takes", () => {
  it.each([
    ["one-room", 4242, 70, "one"],
    ["mixed-use", 7, 50, "mixed"],
    ["L-shaped", 9, 50, "L"],
  ] as const)(
    "%s fuzz: every room keeps every piece, and the plan gains no lint code",
    (_, seed, n, family) => {
      let landedBefore = 0;
      let landedAfter = 0;
      for (const src of plans(seed, n, family)) {
        const { before, after } = both(src);
        const a = byRoom(before);
        const b = byRoom(after);
        for (const [room, words] of a)
          for (const [w, k] of words)
            expect(b.get(room)?.get(w) ?? 0, `${room}: ${w}\n${src}`).toBeGreaterThanOrEqual(k);
        const was = lintCodes(before.source);
        for (const [code, k] of lintCodes(after.source))
          expect(k, `${code}\n${src}`).toBeLessThanOrEqual(was.get(code) ?? 0);
        if (before.changed) landedBefore += landedHobs(ctxOf(before.source));
        if (after.changed) {
          const ctx = ctxOf(after.source);
          landedAfter += landedHobs(ctx);
          // The zone is never made worse.
          expect(intrudedWcs(ctx), src).toBeLessThanOrEqual(before.changed ? intrudedWcs(ctxOf(before.source)) : 0);
        }
      }
      // Not vacuous: the upgrade lands hobs the stage landed on one side only (measured on these seeds,
      // 0 hobs landed both sides before, and after it 13 one-room, 13 mixed-use and 7 L-shaped).
      expect(landedAfter).toBeGreaterThan(landedBefore + 5);
    },
    120_000,
  );
});

/**
 * The PR #1073 review's cases, each furnished as before CV-F1 with the code CV11 registered later
 * taken into account: where the room as before holds a hob with no landing (`W_HOB_NO_LANDING`), CV11's
 * landing upgrade lays it out again and lands the hob, and the room keeps every piece it had; the
 * others stay exactly as before.
 */
const relaidAsBefore = (src: string): void => {
  const { before, after } = both(src);
  const a = byRoom(before);
  const b = byRoom(after);
  for (const [room, words] of a)
    for (const [w, k] of words) expect(b.get(room)?.get(w) ?? 0, `${room}: ${w}`).toBeGreaterThanOrEqual(k);
  // One more piece, the hob's second worktop, and the hob landed: the code goes, no other comes.
  expect(after.changes.length).toBe(before.changes.length + 1);
  expect(lintCodes(before.source).get("W_HOB_NO_LANDING")).toBe(1);
  const was = lintCodes(before.source);
  was.delete("W_HOB_NO_LANDING");
  expect(lintCodes(after.source)).toEqual(was);
  expect(after.unresolved.filter((u) => u.codes?.includes("W_HOB_NO_LANDING"))).toEqual([]);
};

describe("the PR #1073 review's cases: furnished as before CV-F1, a hob CV11 can land landed", () => {
  const room = (w: number, h: number, wall: number, uses: string, body: string, dIn = w / 2) => `plan "F" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (${w},0) (${w},${h + 3000}) (0,${h + 3000}) close }
  wall id=w_mid partition thickness ${wall} { (0,${h}) (${w},${h}) }
  room id=r_x at (0,0) size ${w}x${h} label "X" uses ${uses}
  room id=r_h at (0,${h}) size ${w}x3000 label "Hall" uses hall
  door id=d_in at (${dIn},${h + 3000}) width 900 wall shell
${body}}
`;
  // Round 2's refused-then-upgraded rooms: main's first proposal is refused by the gate, so the
  // room goes piece by piece, which CV-F1's upgrade never touches (kitchen-wc-lost-3, sofa-lost,
  // kitchen-wc-lost-min). CV11's does where the pieces kept leave the hob short: in
  // kitchen-wc-lost-3 the hob's run laid first stands a worktop each side of it, the sink moving to
  // the next wall; in the other two no layout lands it, and they stay as they were.
  it("kitchen-wc-lost-3: every piece kept, the hob landed by CV11's upgrade", () => {
    relaidAsBefore(
      room(
        2900,
        2700,
        150,
        "kitchen wc",
        "  door id=d_x at (2000,2700) width 800 wall w_mid swing in\n  window at (0,850) width 600 wall shell\n",
      ),
    );
  });

  it.each([
    [
      "sofa-lost",
      room(
        3800,
        2700,
        150,
        "kitchen bath living",
        "  door id=d_x at (1600,2700) width 700 wall w_mid swing in\n  window at (0,1350) width 1200 wall shell\n" +
          "  window at (3800,1850) width 600 wall shell\n  window at (2700,0) width 900 wall shell\n",
      ),
    ],
    [
      "kitchen-wc-lost-min",
      room(
        2850,
        3050,
        150,
        "kitchen wc",
        "  door id=d_x at (800,3050) width 900 wall w_mid swing in\n  window at (0,800) width 1200 wall shell\n" +
          "  window at (2850,1700) width 900 wall shell\n",
        1450,
      ),
    ],
  ])("%s: the same pieces, in the same places", (_, src) => {
    const { before, after } = both(src);
    expect(after.source).toBe(before.source);
    expect(after.changes.map((c) => c.text.split(" ")[1])).toEqual(
      ["kitchen_sink", "stove", "counter", "wc", "basin"].concat(src.includes("living") ? ["sofa", "shower"] : []),
    );
  });

  it("label-tub-gain: the hint keeps main's words, so a label naming the tub is still answered", () => {
    const src = `plan "F" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (2100,0) (2100,6100) (0,6100) close }
  wall id=w_mid partition thickness 100 { (0,3100) (2100,3100) }
  room id=r_x at (0,0) size 2100x3100 label "Tub Bath" uses wc bath
  room id=r_h at (0,3100) size 2100x3000 label "Hall" uses hall
  door id=d_in at (1050,6100) width 900 wall shell
  door id=d_x at (700,3100) width 900 wall w_mid swing out
  window at (0,2100) width 600 wall shell
}
`;
    // As main quotes it, word for word: the zone-clear set would have quoted a shower for the tub.
    expect(lint(src).map((d) => [d.code, d.hints?.[0]])).toEqual([
      [
        "W_ROOM_NO_FIXTURE",
        "Place the fixtures that make it a bathroom (nothing to import) — e.g. `furniture wc in r_x anchor top flush size 400x700` and `furniture bathtub in r_x anchor bottom-right flush size 700x1700`.",
      ],
    ]);
  });

  it("kitchen-lost-tub-label: a bath-kitchen whose zone-clear set would change a word keeps its kitchen", () => {
    const src = `plan "F" {
  units mm
  grid 100
  wall id=shell exterior thickness 200 { (0,0) (2700,0) (2700,5100) (0,5100) close }
  wall id=w_mid partition thickness 100 { (0,3600) (2700,3600) }
  room id=r0 at (0,0) size 2700x3600 label "Tub Bath" uses bath kitchen living
  room id=hall at (0,3600) size 2700x1500 label "Hall" uses hall
  door id=d_in at (1400,5100) width 900 wall shell
  opening id=o0 at (1700,3600) width 700 wall w_mid
  window at (1300,0) width 600 wall shell
}
`;
    // CV-F1 keeps the kitchen; CV11's upgrade then stands the hob between two worktops.
    const { before } = both(src);
    expect(before.changes.map((c) => c.text.split(" ")[1])).toEqual(["kitchen_sink", "stove", "counter", "sofa"]);
    relaidAsBefore(src);
    expect(lint(src).filter((d) => d.code === "W_LABEL_PIECE_MISSING")).toEqual([]);
  });
});

describe("finish stands a hob between two worktops (NKBA guideline 17)", () => {
  it("an empty kitchen: sink, then counter | stove | counter | fridge on one wall, each abutting the next", () => {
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
    const { before, after } = both(src);
    expect(before.changes.map((c) => c.text.split(" ")[1])).toEqual(["kitchen_sink", "stove", "counter", "fridge"]);
    expect(after.changes.map((c) => c.text.split(" ")[1])).toEqual([
      "kitchen_sink",
      "counter",
      "stove",
      "counter",
      "fridge",
    ]);
    expect(landedHobs(ctxOf(after.source))).toBe(1);
  });

  it("a 3 x 3 m kitchen keeps its fridge (PR #1073 review, finding 8)", () => {
    const src = `plan "F" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,6000) (0,6000) close }
  wall id=w_mid partition thickness 100 { (0,3000) (3000,3000) }
  room id=r_x at (0,0) size 3000x3000 label "X" uses kitchen
  room id=r_h at (0,3000) size 3000x3000 label "Hall" uses hall
  door id=d_in at (1500,6000) width 900 wall shell
  door id=d_x at (1500,3000) width 800 wall w_mid swing in
}
`;
    const words = both(src).after.changes.map((c) => c.text.split(" ")[1]);
    expect(words).toContain("fridge");
    expect(words.filter((w) => w === "counter")).toHaveLength(2);
  });
});

describe("finish keeps a WC's access zone clear where it drops nothing (Approved Document M vol 1, Diagram 2.5)", () => {
  it("a bathtub the first proposal stands in front of the pan moves along its wall, out of the zone", () => {
    // `test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch`'s Bathroom 1.
    const src = `plan "Door clear of a partition tee" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=p_v partition thickness 100 { (3000,0) (3000,4000) }
  wall id=p_h partition thickness 100 { (0,2400) (3000,2400) }
  room id=bath1 at (0,0) size 3000x2400 label "Bathroom 1" uses bath
  room id=hall at (3000,0) size 3000x4000 label "Hall" uses hall
  room id=r_rest at (0,2400) size 3000x1600 label "Store" uses storage
  door id=d_front on shell at 8000 width 900
  door id=d_bath1 at (3000,1000) width 700 wall p_v
}
`;
    const { before, after } = both(src);
    expect(intrudedWcs(ctxOf(before.source))).toBe(1);
    expect(intrudedWcs(ctxOf(after.source))).toBe(0);
    expect(after.changes.map((c) => c.text.split(" ")[1]).sort()).toEqual(
      before.changes.map((c) => c.text.split(" ")[1]).sort(),
    );
  });
});

describe("a quoted kitchen set stands its hob between two landings, or is the set quoted before", () => {
  it("over seeded empty kitchens, each quoted set lands its hob, or quotes what the hint quoted without CV-F1", () => {
    let landed = 0;
    let quoted = 0;
    for (const src of plans(987, 120, "one")) {
      const ctx = ctxOf(src);
      const room = ctx.rooms.find((r): r is RRoom => r.id === "r_x")!;
      if (!roomDefiningItems(room).some((i) => isCookingSurface(i.category))) continue;
      const paste = withClearances(ctx, room, roomDefiningItems(room), pasteSet(ctx, room, roomDefiningItems(room)));
      if (!("stmts" in paste) || paste.stmts.length === 0) continue;
      quoted++;
      const pasted = src.replace(/\n}\s*$/, `\n${paste.stmts.map((s) => `  ${s}`).join("\n")}\n}\n`);
      // The statements compile as quoted (`against <room>.<edge> offset`): no error from the resolver.
      expect(
        compile(pasted).diagnostics.filter((d) => d.severity === "error"),
        pasted,
      ).toEqual([]);
      if (landedHobs(ctxOf(pasted)) === 1) landed++;
      else expect(paste, src).toEqual(pasteSet(ctxOf(src), room, roomDefiningItems(room)));
    }
    expect(quoted).toBeGreaterThan(40);
    expect(landed).toBeGreaterThan(quoted * 0.8);
  }, 120_000);
});

/**
 * CV11's law (coordinator's ruling 2 for the rule PR, the landing upgrade widened in round 2): with
 * `W_HOB_NO_LANDING` registered, `finish` furnishes every room it furnished before the rule, with
 * every piece it placed there (a multiset superset, by word), and its finished plan holds no code
 * more often than before but that one. "Before" is the same stage measured blind to the code
 * ({@link blind}): its gate, its upgrade and its notes then read exactly what they read when no rule
 * reported it. A kitchen the code reads may be laid out again so the hob lands both sides (the
 * pieces may move, never go); where the finished plan still holds the code more often than the
 * plan did, the room that placed the hob names it in `unresolved`.
 */
describe("W_HOB_NO_LANDING: finish never leaves a kitchen empty for it, and names it", () => {
  const CODE = "W_HOB_NO_LANDING";
  const drop = (m: ReadonlyMap<string, number>): Map<string, number> => new Map([...m].filter(([c]) => c !== CODE));
  /** A plan's codes as `finish` measures them, with the rule's code taken out of every count. */
  const blind = (c: FurnishCodes): FurnishCodes => ({
    errors: c.errors,
    codes: drop(c.codes),
    ...(c.profiles ? { profiles: new Map([...c.profiles].map(([k, m]) => [k, drop(m)])) } : {}),
    ...(c.storeys ? { storeys: new Map([...c.storeys].map(([k, m]) => [k, drop(m)])) } : {}),
  });
  const run = (src: string) => {
    const { codes, now } = stage(src);
    return { was: furnishStage(src, {}, (s) => blind(codes(s))), now };
  };
  const hobs = (src: string): number => lintOnce(src).filter((d) => d.code === CODE).length;

  it.each([
    ["one-room", 4242, 70, "one"],
    ["mixed-use", 7, 50, "mixed"],
    ["L-shaped", 9, 50, "L"],
    ["one-room, second seed", 31, 70, "one"],
  ] as const)(
    "%s fuzz: every room keeps its pieces, no other code is gained, and the room is named",
    (_, seed, n, family) => {
      let named = 0;
      let relaid = 0;
      for (const src of plans(seed, n, family)) {
        const { was, now } = run(src);
        const a = byRoom(was);
        const b = byRoom(now);
        for (const [room, words] of a)
          for (const [w, k] of words)
            expect(b.get(room)?.get(w) ?? 0, `${room} lost a ${w}\n${src}`).toBeGreaterThanOrEqual(k);
        if (now.source !== was.source) {
          relaid++;
          // Only a kitchen the code read is laid out again, and it lands the hob.
          expect(hobs(now.source), src).toBeLessThan(hobs(was.source));
        }
        const before = lintCodes(was.source);
        for (const [code, k] of lintCodes(now.source))
          if (code !== CODE) expect(k, `${code}\n${src}`).toBeLessThanOrEqual(before.get(code) ?? 0);
        const notes = now.unresolved.filter((u) => u.codes?.includes(CODE));
        expect(notes.length > 0, src).toBe(now.changed && hobs(now.source) > hobs(src));
        for (const u of notes) expect(b.has(u.room!), `${u.room} is named but was not furnished\n${src}`).toBe(true);
        named += notes.length;
      }
      // Not vacuous: on these seeds the stage both lands hobs it once left landed one side, and
      // keeps hobs no layout it tries lands both sides.
      expect(relaid).toBeGreaterThan(0);
      expect(named).toBeGreaterThan(0);
    },
    120_000,
  );

  it("the tracked kitchen the rule named in round 1 (main-entrance n7-back-hall) keeps main's pieces, now landed", () => {
    const src = readFileSync(resolvePath(__dirname, "main-entrance-fixtures/n7-back-hall.arch"), "utf8");
    const { was, now } = run(src);
    // Round 1 kept main's layout here and named the code; the hob's run laid first lands it, with
    // one more counter.
    expect(hobs(was.source)).toBe(1);
    expect(now.source).not.toBe(was.source);
    const kit = new Map(byRoom(was).get("r_kit"));
    kit.set("counter", (kit.get("counter") ?? 0) + 1);
    expect(byRoom(now).get("r_kit")).toEqual(kit);
    expect(now.unresolved.filter((u) => u.codes?.includes(CODE))).toEqual([]);
    expect(hobs(now.source)).toBe(0);
  });
});
