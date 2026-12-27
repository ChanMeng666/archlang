/**
 * The `cite()` audit (card CR10b) that `test/cite-coverage.test.ts` and `test/cite-coverage-rooms.test.ts` share.
 *
 * Each rule runs alone over the defect corpus and the catalogue's own examples under the default
 * ruleset, and over the check set's cross-jurisdiction plans under their profiles, with a ruleset that
 * records which numbers the rule reads. For a finding with no citation, each number read is then
 * changed alone (to 0, a half, twice and a hundred times), and one that takes the finding away DECIDES it.
 *
 * The two files divide the RULES, not the plans: every rule still meets every plan, and no code belongs to
 * two rules, so each code has its row in one file and the rows are those of one whole run.
 */

import { resolvePlan } from "../../src/resolve-full.js";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Diagnostic } from "../../src/diagnostics.js";
import { ERROR_CATALOG } from "../../src/error-catalog.js";
import { lint, LINT_CODE_LAYERS, LINT_PROFILES, LINT_RULES, type LintRule } from "../../src/lint.js";
import { buildLintContext } from "../../src/lint/context.js";
import { roofsAbove } from "../../src/lint/roofs-above.js";
import { isTable, ruleRefOf } from "../../src/lint/rule-ref.js";
import { type LintRuleset, resolveRuleset } from "../../src/lint/ruleset.js";
import { lintStoreys } from "../../src/lint/storeys.js";
import { loadCases } from "../check-set/run.mjs";
import { settleWorkerRpc, yieldToEventLoop } from "./event-loop.js";

/** The rule that is half of the audit's work, in a file of its own; the other file has every other rule. */
export const isRoomRule = (rule: LintRule): boolean => rule.name === "per-room";

/** The tolerances: how near counts as touching. A hundred times one is no tolerance, so it is not tried. */
const TOLERANCES: ReadonlySet<string> = new Set(["tolMm", "fixtureWallTolMm"]);

const TEST = dirname(dirname(fileURLToPath(import.meta.url)));
type Values = Record<string, unknown>;

interface Sample {
  src: string;
  rules: LintRuleset;
}

function samples(): Sample[] {
  const base = resolveRuleset();
  const out: Sample[] = [];
  const walk = (dir: string): void => {
    for (const f of readdirSync(dir).sort()) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith(".arch")) out.push({ src: readFileSync(p, "utf8"), rules: base });
    }
  };
  walk(join(TEST, "defect-corpus"));
  for (const code of Object.keys(LINT_CODE_LAYERS)) {
    const { example } = ERROR_CATALOG[code]!;
    out.push({ src: /^\s*plan\b/.test(example) ? example : `plan "E" {\n  units mm\n${example}\n}\n`, rules: base });
  }
  for (const c of loadCases())
    if (c.profile !== null)
      out.push({ src: readFileSync(c.planPath, "utf8"), rules: resolveRuleset(LINT_PROFILES[c.profile]) });
  return out;
}

/** `rules` as a rule sees it, noting each number and per-use table it reads by name into `reads`. A
 *  copy of the whole ruleset (a spread, to run a rule again on a trial plan) is no reading. */
function watched(rules: LintRuleset, reads: Set<string>): LintRuleset {
  // A spread asks for the keys, then reads each once, with nothing between.
  let copying = 0;
  return new Proxy(rules, {
    ownKeys: (t) => {
      const keys = Reflect.ownKeys(t);
      copying = keys.length;
      return keys;
    },
    get: (t, k) => {
      const v = (t as unknown as Values)[k as string];
      if (copying > 0) copying--;
      else if (typeof v === "number" || isTable(v)) reads.add(k as string);
      return v;
    },
  });
}

/** `rules` with the number (or every number of the table) at `key` changed, one trial a factor. */
function trials(rules: LintRuleset, key: string): LintRuleset[] {
  const v = (rules as unknown as Values)[key];
  const times = (x: unknown, by: number): unknown => (typeof x === "number" ? x * by : x);
  const factors = TOLERANCES.has(key) ? [0, 0.5, 2] : [0, 0.5, 2, 100];
  return factors.map((by) => ({
    ...rules,
    [key]: isTable(v) ? Object.fromEntries(Object.entries(v).map(([use, x]) => [use, times(x, by)])) : times(v, by),
  }));
}

/** How many findings there are of each code on each statement. */
function tally(ds: readonly Diagnostic[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of ds) {
    const k = `${d.code}|${d.file ?? ""}|${d.span?.start}:${d.span?.end}`;
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}
const codeOf = (key: string): string => key.slice(0, key.indexOf("|"));

/** What an audit has found so far, over the plans it has run. */
export interface CiteAudit {
  readonly lintRules: readonly LintRule[];
  readonly raised: Set<string>;
  readonly cited: Set<string>;
  readonly reading: Set<string>;
  readonly gaps: Map<string, Set<string>>;
}

export const newAudit = (lintRules: readonly LintRule[]): CiteAudit => ({
  lintRules,
  raised: new Set(),
  cited: new Set(),
  reading: new Set(),
  gaps: new Map(),
});

/**
 * Run `audit`'s rules over one half of the plans, every other one from `half`. Each half is a hook of its
 * own, so a slow runner has the whole time limit for each. The worker gets a turn after every plan
 * (`.claude/rules/tests.md`).
 */
export async function auditHalf(audit: CiteAudit, half: 0 | 1): Promise<void> {
  const { lintRules, raised, cited, reading, gaps } = audit;
  await settleWorkerRpc();
  for (const { src, rules } of samples().filter((_, i) => i % 2 === half)) {
    await yieldToEventLoop();
    const { ir, levels, plan } = resolvePlan(src);
    if (!ir) continue;
    // ADR 0041 is a plan-wide postcondition. It reads the finished reports, not
    // a ruleset number. A storey check alone can never see its catalogue example.
    if (src.includes("expect") && lintRules.some((r) => r.name === "expect-unfulfilled")) {
      for (const d of lint(src, { ruleset: rules })) {
        if (d.code === "W_EXPECT_UNFULFILLED") (ruleRefOf(d) ? cited : raised).add(d.code);
      }
    }
    for (const st of lintStoreys(ir, levels, rules.tolMm, { plan, roofs: roofsAbove })) {
      for (const rule of lintRules) {
        const run = (r: LintRuleset) => rule.check(buildLintContext(st.ir, r, LINT_RULES, st.building));
        const reads = new Set<string>();
        const ctx = buildLintContext(st.ir, watched(rules, reads), LINT_RULES, st.building);
        reads.clear(); // what building the context read is no rule's reading
        const found = rule.check(ctx);
        for (const d of found) (ruleRefOf(d) ? cited : raised).add(d.code!);
        const bare = tally(found.filter((d) => !ruleRefOf(d)));
        if (bare.size === 0) continue;
        const codes = new Set([...bare.keys()].map(codeOf));
        if (reads.size > 0) for (const c of codes) reading.add(c);
        for (const key of reads) {
          if ([...codes].every((c) => gaps.get(c)?.has(key))) continue;
          for (const r of trials(rules, key)) {
            const now = tally(run(r));
            for (const [k, n] of bare) {
              if ((now.get(k) ?? 0) >= n) continue;
              const c = codeOf(k);
              gaps.set(c, (gaps.get(c) ?? new Set()).add(key));
            }
          }
        }
      }
    }
  }
}

/** The three lists the tests pin, in code order. */
export function auditLists({ lintRules, raised, cited, reading, gaps }: CiteAudit) {
  return {
    gaps: Object.fromEntries([...gaps].sort(([a], [b]) => (a < b ? -1 : 1)).map(([c, ks]) => [c, [...ks].sort()])),
    noneAlone: [...reading].filter((c) => !gaps.has(c)).sort(),
    unraised: lintRules
      .flatMap((r) => r.codes)
      .filter((c) => !raised.has(c) && !cited.has(c))
      .sort(),
  };
}
