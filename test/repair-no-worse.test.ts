/** repair — the villa witness; repair — the no-worse law; repair — order dependence, stated rather than hidden. */

import { CORPUS_DIRS, walkFiles as walk } from "./helpers/corpus.js";
import { readFileSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { sourceConflicts } from "../src/repair.js";
import { compile, lint, repair } from "../src/index.js";
import { archPlan } from "./helpers/arbitrary-plan.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";
import { HARD_CODES, hardConflicts, newConflicts } from "./helpers/repair-conflicts.js";
import { runs } from "./setup/fast-check.js";

/**
 * **`repair()` never returns a source that is worse than its input.**
 *
 * "Worse" means: the repaired source holds a hard conflict — an instance of a fault
 * `repair()` itself exists to clear (`test/helpers/repair-conflicts.ts`: two pieces overlapping, a
 * piece through a wall, a piece in a door's landing, a piece in a door's swing) — that
 * the input did not hold, identified by WHO is in it (the pair of pieces, the piece, the
 * door and the piece). A subset, not a count: trading the overlap the author drew for a
 * wall collision they did not draw is worse, even though the count stands still. So the
 * law is `hardConflicts(repair(s).source) ⊆ hardConflicts(s)`, and because every one of
 * the four lint codes is a function of those keys (per pair, per piece, per door), it
 * implies that no code's count rises — which is checked alongside, straight off `lint()`.
 *
 * It failed on `main` before the no-worse check in `src/repair.ts`: on the shipped
 * `hillside-villa` (`armchair#7` pushed into the `against wall` `tv_unit`) and
 * `furnished-flat` (three pieces), on 156 of 2000 generated plans (seed 42), and on the
 * SANDWICH case in `repair.test.ts`. A law that was green before the fix would prove nothing.
 * (Both shipped witnesses were pushes off a rug, which the mover no longer makes: SR7.4.)
 */

const ROOT = resolvePath(__dirname, "..");

/** Per-(code, level) counts of the four hard codes in `lint(src)`. */
function hardCounts(src: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of lint(src)) {
    if (!(HARD_CODES as readonly string[]).includes(d.code!)) continue;
    const k = `${d.code}|${d.level ?? ""}`;
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

/** The law, asserted with a message that names the plan and every new conflict. */
function expectNoWorse(name: string, src: string): string {
  const out = repair(src).source;
  expect(newConflicts(src, out), `repair() made "${name}" worse`).toEqual([]);
  const before = hardCounts(src);
  for (const [k, n] of hardCounts(out))
    expect(n, `repair() raised ${k} on "${name}"`).toBeLessThanOrEqual(before.get(k) ?? 0);
  return out;
}

/** Every `.arch` the repo's corpus oracles iterate (`room-overlap-oracle.test.ts`). */
function corpus(): { name: string; src: string }[] {
  return CORPUS_DIRS.flatMap((d) =>
    walk(join(ROOT, d)).map((p) => ({ name: p.slice(ROOT.length + 1), src: readFileSync(p, "utf8") })),
  );
}

const VILLA = readFileSync(join(ROOT, "examples/hillside-villa.arch"), "utf8");
const FLAT = readFileSync(join(ROOT, "examples/furnished-flat.arch"), "utf8");

describe("repair — the villa witness", () => {
  // Re-taken in SR7.4 (#1149), with the reason: every overlap in these two plans is a piece on its
  // rug or a hood, mirror or wall cabinet over a fixture, which `W_FURNITURE_OVERLAP` never reports
  // (`collidesInPlan`). Until then the mover yielded to every earlier piece whatever its layer, so it
  // pushed the villa's `sofa_l#5`, `coffee_table#6` and (in cascade) `piano#9` off their rug and then
  // declined `armchair#7`'s push into the `tv_unit`, and it declined furnished-flat's three pushes off
  // its rug. The mover now reads the predicate lint reads, so neither plan has anything to separate.
  // The declined-move notes these witnesses used to carry are held by "order dependence" below (an
  // overlap with a piece repair may not move), `repair.test.ts` (a push into a wall) and
  // `shaft-circulation.test.ts` (a push that would pinch a walk).
  it("introduces no hard conflict, and moves nothing: the villa's only overlaps are pieces on their rug", () => {
    const r = repair(VILLA);
    expect(lint(r.source).filter((d) => d.code === "W_FURNITURE_OVERLAP")).toEqual([]);
    expect(newConflicts(VILLA, r.source)).toEqual([]);
    expect(r.changes).toEqual([]);
    expect(r.unresolved).toEqual([]);
    expect(repair(r.source).source).toBe(r.source);
  }, 30_000);

  it("leaves furnished-flat alone: its pieces stand on a rug and under a hood and a mirror", () => {
    const r = repair(FLAT);
    expect(r.changed).toBe(false);
    expect(r.unresolved).toEqual([]);
  });
});

describe("repair — the no-worse law", () => {
  it("keeps distinct columns with the same displayed name apart when refusing a move", () => {
    const prefix = "k".repeat(200);
    const src = `plan "Columns" {
  column id=${prefix}1 at (950,1000) size 100x400
  column id=${prefix}2 at (1450,1000) size 200x400
  furniture table id=a at (700,1000) size 400x400
  furniture table id=f at (1000,1000) size 400x400
}`;
    expect(compile(src).errors).toEqual([]);
    expect(newConflicts(src, src.replace("(1000,1000)", "(1100,1000)"))).toEqual([`column||${prefix}2|f`]);
    const r = repair(src);
    expect(r.source).toBe(src);
    expect(r.changes).toEqual([]);
    expect(r.unresolved.find((u) => u.id === "f" && u.reason.includes("moving it"))?.reason).toContain(
      `would push it into column "${prefix}…",`,
    );
  });

  it("caches the two swing outlines by the full door ids in either declaration order", () => {
    const prefix = "d".repeat(200);
    const doors = [1, 2].map(
      (i) => `door id=${prefix}${i} at (${i === 1 ? 1000 : 4000},0) width 1000 wall w hinge left swing in`,
    );
    for (const order of [doors, [...doors].reverse()]) {
      const src = `plan "D" {
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  ${order.join("\n  ")}
  furniture counter id=c polygon (3700,200) (4000,200) (4000,400) (3700,400)
}`;
      expect(compile(src).errors).toEqual([]);
      expect(lint(src).map((d) => d.code)).toContain("W_SWING_OBSTRUCTED");
      const conflicts = sourceConflicts(src)!.conflicts;
      const key = `|swing|${prefix}2|c`;
      expect([...conflicts.keys()].filter((k) => k.startsWith("|swing|"))).toEqual([key]);
      expect(conflicts.get(key)!.would("c")).toBe(`put it in door "${prefix}…"'s swing`);
    }
  });

  it("holds over every corpus plan, and repair stays idempotent there", async () => {
    await settleWorkerRpc();
    const plans = corpus();
    expect(plans.length).toBeGreaterThan(80);
    for (const { name, src } of plans) {
      const once = expectNoWorse(name, src);
      await yieldToEventLoop();
      expect(repair(once).source, `repair is not idempotent on "${name}"`).toBe(once);
      await yieldToEventLoop();
    }
  }, 600_000);

  // One batch of 200 ran past 60 s under coverage. Split the rounded count so odd totals
  // lose no plans and even a scale that yields one plan runs it exactly once.
  const total = runs(200);
  const batches = [Math.ceil(total / 2), Math.floor(total / 2)].filter((n) => n > 0);
  it.each(batches)(
    "holds over generated plans (batch %#)",
    async (numRuns) => {
      await settleWorkerRpc();
      await fc.assert(
        fc.asyncProperty(archPlan, async (src) => {
          expectNoWorse("<generated>", src);
          await yieldToEventLoop();
        }),
        { numRuns },
      );
    },
    60_000,
  );

  it("the census agrees with lint, and sees all five kinds (the oracle is not vacuous)", async () => {
    await settleWorkerRpc();
    // Per plan, the census implies lint's count exactly for four codes — one diagnostic
    // per overlapping pair, per colliding piece, per door with a blocker, per piece and stair —
    // and bounds the fifth from below (a swing is also obstructed by another door's swing,
    // which no piece is party to). So a census that silently returned nothing, or keyed the
    // wrong thing, would disagree with `lint()` here rather than keep the law above green.
    // No shipped plan stands a piece on a stair, so one two-storey plan does: a cabinet on the
    // foot landing below and a wardrobe on the head landing of the flight arriving above.
    const STAIRS = `plan "Stairs" {
  units mm
  grid 50
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close }
    room id=hall at (0,0) size 8000x7000 label "Hall" uses hall
    door id=front on shell at 21900 width 1000 swing into hall
    stair id=stair at (100,1000) size 900x3250 dir up
    furniture cabinet at (100,4300) size 900x500
  }
  level 2 "First" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close }
    room id=landing at (0,0) size 8000x7000 label "Landing" uses circulation
    stair id=stair at (100,1000) size 900x3250 dir down
    void id=well at (100,1000) size 900x3250
    furniture wardrobe at (100,450) size 900x500
  }
}`;
    const plans = [
      ...corpus(),
      ...fc.sample(archPlan, { numRuns: runs(150), seed: 20261005 }).map((src) => ({ name: "<generated>", src })),
      { name: "<stairs>", src: STAIRS },
    ];
    const kinds = new Set<string>();
    for (const { name, src } of plans) {
      const keys = [...hardConflicts(src)].map((k) => k.split("|"));
      for (const [kind] of keys) kinds.add(kind!);
      const n = (kind: string, door: boolean): number =>
        new Set(keys.filter((k) => k[0] === kind).map((k) => (door ? `${k[1]}|${k[2]}` : k.join("|")))).size;
      const diagnostics = lint(src);
      const c = (code: string): number => diagnostics.filter((d) => d.code === code).length;
      expect(n("overlap", false), name).toBe(c("W_FURNITURE_OVERLAP"));
      expect(n("wall", false), name).toBe(c("W_FURNITURE_WALL_COLLISION"));
      expect(n("doorway", true), name).toBe(c("W_DOORWAY_BLOCKED"));
      expect(n("swing", true), name).toBeLessThanOrEqual(c("W_SWING_OBSTRUCTED"));
      expect(n("stair", false), name).toBe(c("W_FURNITURE_ON_STAIR"));
      expect(lint(src)).toEqual(diagnostics);
      await yieldToEventLoop();
    }
    expect([...kinds].sort()).toEqual(["doorway", "overlap", "stair", "swing", "wall"]);
  }, 600_000);
});

describe("repair — order dependence, stated rather than hidden", () => {
  // `b` overlaps `a`; separation yields the LATER piece, so `b` is pushed right — into
  // `c`, which repair may not move (expression coordinates). That move is declined. Write
  // `b` first and `a` is the one that yields, leftwards into open floor, and the overlap
  // is cleared. Same pieces, same room: the answer depends on source order, and the
  // no-worse check can decline a move another order would have placed safely.
  const plan = (first: string, second: string): string => `plan "Order" {
  units mm
  grid 100
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r0 at (0,0) size 6000x4000
  ${first}
  ${second}
  furniture id=c cabinet at (2900 + 0, 1000) size 600x1000 in r0
}`;
  const A = "furniture id=a widget at (1000,1000) size 1000x1000 in r0";
  const B = "furniture id=b widget at (1800,1000) size 1000x1000 in r0";

  it("declines `b` when `a` comes first", () => {
    const r = repair(plan(A, B));
    expect(r.changed).toBe(false);
    expect(r.unresolved.map((u) => u.reason)).toContain(
      'at its final position it overlaps "a" — moving it to (2000,1000) would overlap "c", which the plan does not have now — left in place; adjust manually',
    );
    expect(newConflicts(plan(A, B), r.source)).toEqual([]);
  });

  it("shortens a named obstacle in the refused move", () => {
    const src = plan(A, B).replace("id=c ", `id=${"c".repeat(250)} `);
    expect(repair(src).unresolved.find((n) => n.id === "b")?.reason).toContain(`would overlap "${"c".repeat(200)}…",`);
  });

  it("clears the overlap when `b` comes first", () => {
    const r = repair(plan(B, A));
    expect(r.changes.map((c) => [c.id, c.to])).toEqual([["a", { x: 800, y: 1000 }]]);
    expect(hardConflicts(r.source).size).toBe(0);
  });
});
