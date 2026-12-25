/**
 * Which lint findings rest on a ruleset number they do not cite (card CR10b): the gaps in `cite()`
 * (`src/lint/rule-ref.ts`), as lists held both ways.
 *
 * The public check set puts a case in a column by the number its finding cites, so a finding that
 * reads a `convention` number and cites none sits in the default column (`test/check-set/README.md`).
 * This file finds those rules by running them, and pins the list. It adds no citation: a gap closed in
 * `src/lint/rules/` leaves its row here, and a new rule that reads a number without citing it needs one.
 *
 * Each rule runs alone over the defect corpus and the catalogue's own examples under the default
 * ruleset, and over the check set's cross-jurisdiction plans under their profiles, with a ruleset that
 * records which numbers the rule reads. For a finding with no citation, each number read is then
 * changed alone (to 0, a half, twice and a hundred times), and one that takes the finding away DECIDES it.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { resolvePlan } from "../src/analyze.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { LINT_CODE_LAYERS, LINT_PROFILES, LINT_RULES } from "../src/lint.js";
import { buildLintContext } from "../src/lint/context.js";
import { roofsAbove } from "../src/lint/roofs-above.js";
import { isTable, ruleRefOf } from "../src/lint/rule-ref.js";
import { type LintRuleset, resolveRuleset } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { loadCases } from "./check-set/run.mjs";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

/** Codes with an uncited finding that a ruleset number decides, and the numbers that do, as found on the
 *  plans this file runs: another plan may show more of either. */
const GAPS: Readonly<Record<string, readonly string[]>> = {
  W_CONNECTOR_AMBIGUOUS: ["junctionNibThicknessRatio", "minStraddleCoverMm"],
  W_FIXTURE_BACK_TO_ROOM: ["fixtureWallTolMm"],
  W_FLOOR_UNASSIGNED: ["minFaceCoverRatio", "minUnassignedM2"],
  W_FURNITURE_OVER_WINDOW: ["fixtureWallTolMm"],
  W_HOB_UNDER_WINDOW: ["fixtureWallTolMm"],
  W_LEAF_ACROSS_DOORWAY: ["doorwayLandingMm", "minDoorWidthMm"],
  W_SEAT_DRAWN_TWICE: ["seatTableReachMm"],
  W_SEAT_FACING_AWAY: ["seatTableReachMm"],
  W_STAIR_SIDE_ENTRY: ["minDoorWidthMm", "minPathClearWidthMm"],
  W_STAIR_TOO_STEEP: ["stairMaxPitchRatio", "stairMaxRiseMm", "stairMinGoingMm"],
};

/**
 * Codes with an uncited finding whose rule reads numbers, none of which alone takes the finding away:
 * the number says which room or wall an opening is on (`tolMm`), is one of two the finding breaks
 * together, only words a hint, or is read for another code of the same rule. Found on the plans this file
 * runs too: one nearer the limit could move a code to GAPS.
 */
const NONE_ALONE: readonly string[] = [
  "W_ANNOTATION_OVERLAP",
  "W_BATH_VIA_BEDROOM",
  "W_BEDROOM_NO_WINDOW",
  "W_BED_UNDERSIZED",
  "W_CORRIDOR_DRAWN_INSIDE",
  "W_ENTRANCE_INTO_PRIVATE",
  "W_EXTERIOR_DOOR_ONTO_ROOF",
  "W_EXTERIOR_RING_OPEN",
  "W_FIXTURE_FLOATING",
  "W_FURN_CLEARANCE",
  "W_GARAGE_OPENING_UNDERSIZED",
  "W_GARAGE_TOO_NARROW",
  "W_HABITABLE_NO_WINDOW",
  "W_LABEL_PIECE_MISSING",
  "W_NO_ENTRANCE",
  "W_OPENING_ABOVE_LINING",
  "W_OPENING_ABOVE_ROOF",
  "W_OPENING_AT_JUNCTION",
  "W_OPENING_NOT_DIMENSIONED",
  "W_OPENING_OVERLAP",
  "W_OPENING_PAST_WALL_END",
  "W_ROOM_DISCONNECTED",
  "W_ROOM_MISSING_DEFINING",
  "W_ROOM_NO_FIXTURE",
  "W_ROOM_PAST_ROOF",
  "W_ROOM_UNREACHABLE",
  "W_ROOM_VIA_PRIVATE",
  "W_STAIR_PAST_ROOF",
  "W_SWING_OBSTRUCTED",
  "W_SWING_OVER_STAIR",
  "W_WET_ROOM_DOOR",
];

/** Codes no plan here raises, so this file says nothing of them. */
const UNRAISED: readonly string[] = [
  "W_DIM_INSIDE",
  "W_FIXTURE_WRONG_ROOM",
  "W_FURNITURE_WALL_COLLISION",
  "W_ROOM_NOT_EQUATOR_FACING",
  "W_ROOM_NO_CLEAR_PATH",
  "W_STAIR_NO_TRANSFER",
];

/** The tolerances: how near counts as touching. A hundred times one is no tolerance, so it is not tried. */
const TOLERANCES: ReadonlySet<string> = new Set(["tolMm", "fixtureWallTolMm"]);

const HERE = dirname(fileURLToPath(import.meta.url));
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
  walk(join(HERE, "defect-corpus"));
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

async function audit() {
  const raised = new Set<string>();
  const cited = new Set<string>();
  const reading = new Set<string>();
  const gaps = new Map<string, Set<string>>();
  for (const { src, rules } of samples()) {
    await yieldToEventLoop();
    const { ir, levels, plan } = resolvePlan(src);
    if (!ir) continue;
    for (const st of lintStoreys(ir, levels, rules.tolMm, { plan, roofs: roofsAbove })) {
      for (const rule of LINT_RULES) {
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
  return { raised, cited, reading, gaps };
}

describe("cite() coverage: the findings that rest on a number they do not cite", () => {
  let raised: Set<string>;
  let cited: Set<string>;
  let reading: Set<string>;
  let gaps: Map<string, Set<string>>;
  // About 14 s of synchronous work here, many times that on a slow runner: the worker gets a turn after
  // every plan (`.claude/rules/tests.md`).
  beforeAll(async () => {
    await settleWorkerRpc();
    ({ raised, cited, reading, gaps } = await audit());
  }, 120_000);

  it("GAPS lists each code with an uncited finding a number decides, and the numbers", () => {
    const got = Object.fromEntries(
      [...gaps].sort(([a], [b]) => (a < b ? -1 : 1)).map(([c, ks]) => [c, [...ks].sort()]),
    );
    expect(got, "cite the number in the rule, or list the code here").toEqual(GAPS);
  });

  it("NONE_ALONE lists the others whose rule reads a number", () => {
    expect([...reading].filter((c) => !gaps.has(c)).sort()).toEqual(NONE_ALONE);
  });

  it("UNRAISED lists the codes this file is blind to", () => {
    const seen = new Set([...raised, ...cited]);
    expect(
      Object.keys(LINT_CODE_LAYERS)
        .filter((c) => !seen.has(c))
        .sort(),
    ).toEqual(UNRAISED);
  });

  it("is not vacuous: a finding that cites its number is read as cited", () => {
    // Every W_ROOM_TOO_SMALL finding cites (`src/lint/rules/per-room.ts`).
    expect(cited.has("W_ROOM_TOO_SMALL")).toBe(true);
    expect(raised.has("W_ROOM_TOO_SMALL")).toBe(false);
  });
});
