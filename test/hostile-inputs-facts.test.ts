/** hostile inputs — every describe fact, lint profile and taste profile over the table; the table itself; row claims. */

import { describe, expect, it } from "vitest";
import {
  compile,
  DESCRIBE_FACTS,
  describe as describePlan,
  LINT_PROFILE_NAMES,
  lint,
  type SceneSummary,
} from "../src/index.js";
import { hostileSuite } from "./helpers/hostile-suite.js";
import type { Reader } from "./helpers/hostile-laws.js";
import { ACROSS, at, HOSTILE, hostilePlans, MOVE, ORIGIN, SCALED } from "./tables/hostile-inputs.js";
import { claimKnown } from "./tables/hostile-known.js";

/**
 * The opt-in facts and the named profiles, taken from the lists the CLI itself reads
 * (`DESCRIBE_FACTS`, `LINT_PROFILE_NAMES`): a fact or profile added there is run here with no edit.
 * Each fact is asked for alone and all are asked for together, since one fact's reader may share a
 * budget with another's.
 */
const readers: Record<string, Reader> = {};
for (const f of DESCRIBE_FACTS) readers[`describe facts=${f}`] = (s) => describePlan(s, { facts: [f] });
readers["describe facts=all"] = (s) => describePlan(s, { facts: [...DESCRIBE_FACTS] });
readers["describe facts=quantities waste rings"] = (s) =>
  describePlan(s, { facts: ["quantities"], wastePct: 10, netFloorRings: true });
for (const p of LINT_PROFILE_NAMES) readers[`lint profile=${p}`] = (s) => lint(s, { profile: p });

describe("the hostile-input table", () => {
  const plans = hostilePlans(ORIGIN);

  it("has a row for each case the card names, each with a reason", () => {
    expect(new Set(plans.map((p) => p.name)).size).toBe(plans.length);
    for (const r of [...HOSTILE, ...SCALED]) expect(r.why.length, r.name).toBeGreaterThan(40);
    expect(HOSTILE.length).toBeGreaterThanOrEqual(11);
    expect(SCALED.length).toBeGreaterThanOrEqual(4);
  });

  it("every row compiles, at every position and size: a law over a plan that does not resolve says nothing", () => {
    for (const o of [ORIGIN, MOVE, ACROSS])
      for (const p of hostilePlans(o)) expect(compile(p.source, { noCache: true }).errors, p.name).toEqual([]);
    for (const r of SCALED)
      for (const n of r.sizes)
        expect(compile(r.source(n, at(ORIGIN)), { noCache: true }).errors, `${r.name}×${n}`).toEqual([]);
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

hostileSuite("hostile inputs: describe facts and lint profiles", readers, { minIdFields: 20 });
