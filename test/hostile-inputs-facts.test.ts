/** hostile inputs — every describe fact and lint profile over the table; the table itself, its bad sources and row claims; work counted in steps. */

import { describe, expect, it } from "vitest";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import {
  clearCache,
  codeActions,
  compile,
  DESCRIBE_FACTS,
  describe as describePlan,
  ERROR_CODES,
  lint,
  parse,
  repair,
  resolveAll,
  type SceneSummary,
  utf8ByteLength,
} from "../src/index.js";
import { stepsOf } from "../src/ir/side-tables.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { hostileSuite } from "./helpers/hostile-suite.js";
import { ACROSS, at, BAD, HOSTILE, hostilePlans, MOVE, ORIGIN, SCALED } from "./tables/hostile-inputs.js";
import { claimKnown } from "./tables/hostile-known.js";
import { factReaders } from "./tables/hostile-subjects.js";

/**
 * The opt-in facts and the named profiles come from the lists the CLI itself reads
 * (`DESCRIBE_FACTS`, `LINT_PROFILE_NAMES`, through `factReaders`): a fact or profile added there is
 * run here with no edit. Each fact is asked for alone and all are asked for together, since one
 * fact's reader may share a budget with another's.
 */
describe("the hostile-input table", () => {
  const plans = hostilePlans(ORIGIN);

  it("has a row for each case the card names, each with a reason", () => {
    expect(new Set(plans.map((p) => p.name)).size).toBe(plans.length);
    for (const r of [...HOSTILE, ...SCALED]) expect(r.why.length, r.name).toBeGreaterThan(40);
    for (const r of BAD) expect(r.why.length, r.name).toBeGreaterThan(40);
    expect(HOSTILE.length).toBeGreaterThanOrEqual(15);
    expect(SCALED.length).toBeGreaterThanOrEqual(4);
  });

  it("every row compiles, at every position and size: a law over a plan that does not resolve says nothing", {
    timeout: 60_000,
  }, async () => {
    for (const o of [ORIGIN, MOVE, ACROSS])
      for (const p of hostilePlans(o)) {
        await yieldToEventLoop();
        expect(compile(p.source, { noCache: true }).errors, p.name).toEqual([]);
      }
    for (const r of SCALED)
      for (const n of r.sizes) {
        await yieldToEventLoop();
        expect(compile(r.source(n, at(ORIGIN)), { noCache: true }).errors, `${r.name}×${n}`).toEqual([]);
      }
  });

  it("a moved row is the same text with other digits: same length, same lines", () => {
    const moved = hostilePlans(MOVE);
    const across = hostilePlans(ACROSS);
    for (const [i, p] of plans.entries())
      for (const q of [moved[i]!, across[i]!]) {
        expect(q.source.length, p.name).toBe(p.source.length);
        expect(q.source.replace(/\d/g, "0"), p.name).toBe(p.source.replace(/\d/g, "0"));
        expect(q.source, p.name).not.toBe(p.source);
      }
  });

  it("a row reads the storeys it says it has", () => {
    for (const p of plans) expect(describePlan(p.source).levels?.length ?? 1, p.name).toBe(p.storeys);
  });

  it("the largest long-argument row carries 60 thousand characters in one label", () => {
    const row = SCALED.find((r) => r.grows === "text")!;
    const rooms = describePlan(row.source(row.sizes[3], at(ORIGIN))).rooms;
    expect(Math.max(...rooms.map((r) => r.label?.length ?? 0))).toBe(60_000);
  });
});

describe("what each row claims about its own plan", () => {
  const all = (source: string): SceneSummary => describePlan(source, { facts: [...DESCRIBE_FACTS] });
  const broken: string[] = [];
  let asked = 0;

  for (const r of HOSTILE)
    for (const c of r.claims ?? [])
      it(`${r.name}: ${c.name}`, () => {
        asked++;
        const source = r.source(at(ORIGIN));
        const why = c.broken(all(source), source);
        if (claimKnown(r.name, c.name)) {
          expect(why, "a known broken claim holds now: delete its row in test/tables/hostile-known.ts").toBeTypeOf(
            "string",
          );
          broken.push(`${r.name}: ${c.name}`);
        } else expect(why).toBeUndefined();
      });

  it("claims were asked", () => {
    expect(asked).toBeGreaterThanOrEqual(4);
  });
});

describe("a source that cannot be drawn", () => {
  for (const bad of BAD)
    it(`${bad.name}: compile answers with ${bad.code}, a code of the catalogue, and draws nothing`, {
      timeout: 60_000,
    }, async () => {
      await yieldToEventLoop();
      const r = compile(bad.source, { noCache: true });
      expect(ERROR_CODES).toContain(bad.code);
      expect(r.diagnostics.filter((d) => d.severity === "error").map((d) => d.code)).toEqual([bad.code]);
      expect(r.svg ?? "").toBe("");
      // Not the whole source back: an error says where, it does not quote 10 thousand parentheses.
      expect(utf8ByteLength(JSON.stringify(r.diagnostics))).toBeLessThan(4096);
      for (const d of [...r.diagnostics, ...lint(bad.source)]) expect(ERROR_CODES, d.message).toContain(d.code);
    });

  it("`codeActions` offers the fix of the door that has no width, the one thing no plan that compiles gives it", () => {
    const bad = BAD.find((b) => b.name === "bad-door-width")!;
    const actions = codeActions(bad.source, { start: 0, end: utf8ByteLength(bad.source) });
    expect(actions.map((a) => a.diagnostic?.code)).toEqual(["E_DOOR_WIDTH"]);
    expect(actions[0]!.edits.length).toBeGreaterThan(0);
  });
});

/**
 * Work is bounded by a count, never by a clock: the evaluator charges a step for each thing it
 * does and stops at `MAX_EVAL_STEPS`. These read that counter. No assertion here measures time,
 * so none of them can pass on a fast machine and fail on a slow one.
 */
describe("work is counted in steps", () => {
  const spent = (source: string): { used: number; exhausted: boolean } => {
    clearCache();
    const ast = parse(source).plan;
    if (!ast) return { used: 0, exhausted: false };
    const r = resolveAll(ast);
    const irs = [r.ir, ...r.levels.map((l) => l.ir)];
    return { used: evaluationSteps(r), exhausted: irs.some((ir) => stepsOf(ir).exhausted) };
  };

  it("every row is resolved within the budget, in the same number of steps twice and wherever the plan stands", {
    timeout: 60_000,
  }, async () => {
    const moved = hostilePlans(MOVE);
    const across = hostilePlans(ACROSS);
    for (const [i, p] of hostilePlans(ORIGIN).entries()) {
      await yieldToEventLoop();
      const here = spent(p.source);
      expect(here.exhausted, p.name).toBe(false);
      expect(here.used, p.name).toBeGreaterThan(0);
      expect(here.used, p.name).toBeLessThanOrEqual(MAX_EVAL_STEPS);
      expect(spent(p.source).used, `${p.name}, a second time`).toBe(here.used);
      expect(spent(moved[i]!.source).used, `${p.name}, moved`).toBe(here.used);
      expect(spent(across[i]!.source).used, `${p.name}, moved across a power of ten`).toBe(here.used);
    }
  });

  it("the largest size of every scaled row leaves nine tenths of the budget unspent", { timeout: 60_000 }, async () => {
    for (const r of SCALED) {
      await yieldToEventLoop();
      const s = spent(r.source(r.sizes[3], at(ORIGIN)));
      expect(s.exhausted, r.name).toBe(false);
      expect(s.used * 10, `${r.name}×${r.sizes[3]} spends ${s.used} steps`).toBeLessThanOrEqual(MAX_EVAL_STEPS);
    }
  });

  it("a larger plan is more steps: the meter counts the work, and at most in proportion to it", {
    timeout: 60_000,
  }, async () => {
    for (const r of SCALED) {
      const used: number[] = [];
      for (const n of r.sizes) {
        await yieldToEventLoop();
        used.push(spent(r.source(n, at(ORIGIN))).used);
      }
      for (const i of [1, 2, 3] as const) {
        // A meter that stood still would pass every bound above while counting nothing.
        expect(used[i], `${r.name}: ${used.join(" → ")} steps`).toBeGreaterThan(used[i - 1]!);
        // And the count follows the size: a doubling does not square it.
        expect(used[i]! / used[i - 1]!, `${r.name}: ${used.join(" → ")} steps`).toBeLessThan(
          (3 * r.sizes[i]) / r.sizes[i - 1]!,
        );
      }
    }
  });

  it("a `while` that never ends is stopped by its own count of turns, far short of the budget", () => {
    const bad = BAD.find((b) => b.code === "E_WHILE_LIMIT")!;
    const s = spent(bad.source);
    expect(s.exhausted).toBe(false);
    expect(s.used).toBeGreaterThan(10_000);
    expect(s.used * 10).toBeLessThan(MAX_EVAL_STEPS);
    expect(spent(bad.source).used).toBe(s.used);
  });

  it("a loop of 10^10 turns is stopped by the count, at the budget and not past it", { timeout: 60_000 }, async () => {
    await yieldToEventLoop();
    const bad = BAD.find((b) => b.heavy)!;
    const s = spent(bad.source);
    expect(s.exhausted).toBe(true);
    expect(s.used).toBeGreaterThanOrEqual(MAX_EVAL_STEPS);
    // The statement that crosses the line may finish what it has paid for, and no more than that.
    expect(s.used).toBeLessThan(MAX_EVAL_STEPS * 1.01);
    await yieldToEventLoop();
    expect(spent(bad.source).used).toBe(s.used);
  });
});

describe("`repair()` names at most eight pieces of a scripted run", () => {
  const row = SCALED.find((r) => r.name === "many-overlaps")!;
  const notes = (n: number): string[] =>
    repair(row.source(n, at(ORIGIN)))
      .unresolved.map((u) => JSON.stringify(u))
      .filter((u) => u.includes("expands to"));

  it("eight pieces are all named, as before", () => {
    const all = notes(8);
    expect(all.length).toBeGreaterThan(0);
    for (const note of all) {
      expect(note).toContain("expands to 8 pieces (sofa_1, sofa_2, sofa_3, sofa_4, sofa_5, sofa_6, sofa_7, sofa_8)");
      expect(note).not.toContain("more");
    }
  });

  it("of nine, eight are named and the ninth is counted", () => {
    const all = notes(9);
    expect(all.length).toBeGreaterThan(0);
    for (const note of all) {
      expect(note).toContain(
        "expands to 9 pieces (sofa_1, sofa_2, sofa_3, sofa_4, sofa_5, sofa_6, sofa_7, sofa_8, and 1 more)",
      );
      // The ninth piece has a note of its own, under its own id; no note's list names it.
      expect(note.slice(note.indexOf("expands to"))).not.toContain("sofa_9");
    }
  });

  it("so the notes of 64 pieces are a few times those of 32, not their square", { timeout: 60_000 }, async () => {
    const sizes: number[] = [];
    for (const n of [32, 64]) {
      await yieldToEventLoop();
      sizes.push(notes(n).join("").length);
    }
    expect(sizes[1]).toBeLessThan(sizes[0]! * 2.5);
  });
});

hostileSuite("hostile inputs: describe facts and lint profiles", factReaders(), { minIdFields: 20 });
