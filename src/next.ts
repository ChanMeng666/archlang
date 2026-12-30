/**
 * `nextDiagnostic(input)` — the ONE thing to fix first (plan-soundness PS5.3), chosen by a fixed
 * precedence over everything `arch validate` knows about a plan:
 *
 * 1. `error` — a `compile()` error. Nothing downstream means anything until the plan resolves.
 * 2. `warning` — a compile-channel warning. The geometric ones (`W_DOOR_OFF_WALL`,
 *    `W_WINDOW_OFF_WALL`, `W_OPENING_OFF_WALL`, `W_ROOM_OVERLAP`, `W_SWING_ROOM_NOT_ADJACENT`,
 *    `W_DIM_NO_WALL`) say the source did not resolve to what it says, and lint then judges the
 *    wrongly resolved geometry: a door moved off its wall reads to lint as a room with no door.
 *    So the cause comes before its symptoms. The cosmetic ones (fonts, hatch scale, unknown keys,
 *    deprecations) ride along in the same tier: they are trivial, and one rule stays explainable.
 *    (Lead ruling on PR #246; the card's wording puts validity right after errors.)
 * 3. `validity` — a default-ruleset `lint()` warning whose rule is in the validity layer
 *    (`LINT_CODE_LAYERS`, ADR 0032). A code no rule declares counts as validity, as it does for
 *    the taste cap. One exception to emission order inside the tier: a door-swing shortfall
 *    ({@link SWING_SHORTFALL_CODES}) that comes first yields to the first stair-safety code
 *    ({@link STAIR_SAFETY_CODES}) or finding of an earlier authoring stage (`src/stages.ts`)
 *    standing beside it (PS7.7): a WC door 85 mm short is not the first fix on a stair with no
 *    landing. A `fixtures`-stage finding that comes first yields likewise, to the first
 *    stair-safety code or swing shortfall (PS7.10), which may then yield in turn.
 * 4. `drafting` — a default `lint()` warning from a drafting-layer rule (the annotation family).
 *    Its own sub-tier after validity: a drafting code is never chosen ahead of a validity code.
 * 5. `intent` — a failing gating assertion of the brief, then a `--graph` mismatch (it gates
 *    too), then a broken `soft` keep (ADR 0033: the author's contract, which never gates), then an
 *    advisory assertion. A broken `hard` keep is a compile-channel warning (tier 2); an
 *    `advisory` keep is never chosen.
 * 6. `profile` — a warning only the named lint profile raises. Default `lint()` warnings all
 *    rank above (tiers 3–4), so this tier is reached only when default `lint()` is empty and
 *    every profile warning is then profile-only.
 * 7. `taste` — the lowest-scoring assessable taste criterion that scored below 1.
 * 8. `info` — an informational compile-channel warning ({@link INFO_CODES}): it reports what the
 *    drawing already is, so it is never the first fix while anything above is left. Ruled on PR
 *    #704 (RM1.4): `W_GRID_SNAPPED` ranks below every validity finding. None of tiers 3–7 fits a
 *    compile-channel warning, so the tier is added at the end, after `taste`.
 *
 * Within a tier the first in emission order wins (but for tier 3's one exception), which is
 * already deterministic. A tier whose input was not supplied is empty. `null` when nothing in any
 * tier is left to fix.
 *
 * When a profile run is supplied, a validity or drafting item is reported as the profile run
 * words it (the same code at the same place): that is the text the caller's diagnostics show.
 *
 * Pure, sync, deterministic: it reads the results it is handed and computes nothing about the
 * plan itself, so it can never move `describe()`, `lint()` or the drawing.
 */

import type { Diagnostic } from "./diagnostics.js";
import { ERROR_CATALOG } from "./error-catalog.js";
import type { IntentCheckResult } from "./intent.js";
import { feedbackForResult } from "./intent.js";
import { LINT_CODE_LAYERS, LINT_CODE_STAGES, type LintLayer } from "./lint.js";
import { LINT_RULES } from "./lint/rules/index.js";
import { fmtPermyriad } from "./num-format-exact.js";
import type { AmbiguousRoom, GraphCheck } from "./plan-json.js";
import type { TasteReport } from "./taste/report.js";
import type { KeepResult } from "./keep.js";
import { AUTHORING_STAGES } from "./stages.js";
import { pure } from "./pure.js";

/** The tiers, in precedence order. */
export const NEXT_TIERS = ["error", "warning", "validity", "drafting", "intent", "profile", "taste", "info"] as const;
export type NextTier = (typeof NEXT_TIERS)[number];

/** The one item to fix first. */
export interface NextItem {
  tier: NextTier;
  /** The diagnostic's `E_*`/`W_*` code, the intent violation's `E_INTENT_*` code, or the taste
   *  criterion's `A_*` advice code. `null` only for a diagnostic without a code, for a
   *  `--graph` mismatch, which has none, and for `validate --stage drafting`'s north hint (an
   *  `info` item the CLI ranks after `profile`, above `taste` and the `info` warnings; RM1.2a). */
  code: string | null;
  message: string;
  /** `[start, end)` range in UTF-16 code units, as in a JSON diagnostic; present only when the item has one. */
  span?: [number, number];
  /** The module `span` is measured in, when it is not the source being checked (an `import`). */
  file?: string;
  /** The storey that raised it, on a multi-storey plan. */
  level?: number;
  /** The `place`d instance a broken `keep` was checked in, when a component's body wrote it. */
  instance?: string;
  /** What to do: the diagnostic's first hint, else its catalogued fix; the intent violation's
   *  correction prompt; or the taste criterion, its score and its source. */
  hint?: string;
}

/** The compile-channel warnings that are informational (tier `info`): the drawing is already what
 *  it draws, and the warning only says it differs from what was written. */
export const INFO_CODES: ReadonlySet<string> = new Set(["W_GRID_SNAPPED"]);

/** The door-swing shortfalls: a leaf that cannot open its full arc. Within the validity tier one
 *  yields to a stair-safety code or an earlier-stage finding (PS7.7). */
export const SWING_SHORTFALL_CODES: ReadonlySet<string> = new Set(["W_SWING_OBSTRUCTED"]);

/** The stair-safety codes: every code a `stairs`-family lint rule declares, read off the rules. */
export const STAIR_SAFETY_CODES: ReadonlySet<string> = /* @__PURE__ */ pure(
  () => new Set(LINT_RULES.filter((r) => r.family === "stairs").flatMap((r) => r.codes)),
);

/** A lint code's stage rank, or `undefined` for a code no rule gives a stage. */
const stageRank = (code: string | undefined): number | undefined => {
  const s = code === undefined ? undefined : LINT_CODE_STAGES[code];
  return s === undefined ? undefined : AUTHORING_STAGES.indexOf(s);
};

/** What a validity finding that comes first yields to, or `undefined` when it holds its place
 *  (emission order). A door-swing shortfall yields to a stair-safety code or a finding of an
 *  earlier stage (PS7.7); a `fixtures`-stage finding, to a stair-safety code or a swing shortfall
 *  (PS7.10): a fridge 50 mm into a sink is not the first fix while a door cannot open, nor a
 *  missing hob while a stair has no landing. */
function yieldsTo(d: Diagnostic): ((other: Diagnostic) => boolean) | undefined {
  const code = d.code;
  if (code === undefined) return undefined;
  const stair = (o: Diagnostic): boolean => o.code !== undefined && STAIR_SAFETY_CODES.has(o.code);
  if (SWING_SHORTFALL_CODES.has(code)) {
    const rank = stageRank(code)!;
    return (o) => {
      if (stair(o)) return true;
      const r = stageRank(o.code);
      return r !== undefined && r < rank;
    };
  }
  if (LINT_CODE_STAGES[code] === "fixtures") {
    return (o) => stair(o) || (o.code !== undefined && SWING_SHORTFALL_CODES.has(o.code));
  }
  return undefined;
}

/** The validity item: the first in emission order, unless that one yields ({@link yieldsTo}) to
 *  a finding standing beside it; then the first such, which may yield in turn (a furniture clash
 *  to a swing shortfall to a stair). Each step leaves the `fixtures` stage or moves to a stair or
 *  an earlier stage, so it ends; a finding already visited stops it regardless. */
function firstValidity(validity: readonly Diagnostic[]): Diagnostic | undefined {
  let item = validity[0];
  const seen = new Set<Diagnostic>();
  for (let to = item && yieldsTo(item); item !== undefined && to !== undefined; to = yieldsTo(item)) {
    seen.add(item);
    const by = validity.find(to);
    if (by === undefined || seen.has(by)) break;
    item = by;
  }
  return item;
}

/** Everything `validate` has measured. Leave a field out and its tier is empty. */
export interface NextInput {
  /** The `compile()` diagnostics (errors and compile-channel warnings). */
  diagnostics: readonly Diagnostic[];
  /** Default-ruleset `lint()` diagnostics. */
  lint?: readonly Diagnostic[];
  /** Code → layer; default {@link LINT_CODE_LAYERS}. */
  layers?: Readonly<Record<string, LintLayer>>;
  /** `validateIntent()`'s result (`validate --intent`). */
  intent?: IntentCheckResult;
  /** `checkGraph()`'s result (`validate --graph`). */
  graph?: GraphCheck;
  /** `lint()` under a named profile (`validate --profile`). */
  profileLint?: readonly Diagnostic[];
  /** `taste()`'s report (`validate --taste`). */
  taste?: TasteReport;
  /** The plan's measured keeps (ADR 0033); only a broken `soft` one is an item (tier `intent`). */
  keeps?: readonly KeepResult[];
}

function fromDiagnostic(tier: NextTier, d: Diagnostic): NextItem {
  const out: NextItem = { tier, code: d.code ?? null, message: d.message };
  if (d.span) out.span = [d.span.start, d.span.end];
  if (d.file !== undefined) out.file = d.file;
  if (d.level !== undefined) out.level = d.level;
  if (d.code === "W_KEEP_VIOLATED" && d.instance !== undefined) out.instance = d.instance;
  const hint = d.hints?.[0] ?? (d.code ? ERROR_CATALOG[d.code]?.fix : undefined);
  if (hint) out.hint = hint;
  return out;
}

/** The same finding: same code, module, storey and span (a profile's threshold changes the
 *  number a message quotes, not where the finding is). */
const samePlace = (a: Diagnostic, b: Diagnostic): boolean =>
  a.code === b.code &&
  a.file === b.file &&
  a.level === b.level &&
  a.span?.start === b.span?.start &&
  a.span?.end === b.span?.end;

/** The one item to fix first, or `null` when there is nothing left to fix. Pure. */
export function nextDiagnostic(input: NextInput): NextItem | null {
  const err = input.diagnostics.find((d) => d.severity === "error");
  if (err) return fromDiagnostic("error", err);

  const isInfo = (d: Diagnostic): boolean => d.code !== undefined && INFO_CODES.has(d.code);
  const compileWarning = input.diagnostics.find((d) => d.severity === "warning" && !d.expectation && !isInfo(d));
  if (compileWarning) return fromDiagnostic("warning", compileWarning);

  const layers = input.layers ?? LINT_CODE_LAYERS;
  const lintWarnings = (input.lint ?? []).filter((d) => d.severity === "warning" && !d.expectation);
  const isDrafting = (d: Diagnostic): boolean => d.code !== undefined && layers[d.code] === "drafting";
  // As the caller's diagnostics word it: the profile run's twin of a default warning, if any.
  const asShown = (d: Diagnostic): Diagnostic => input.profileLint?.find((p) => !p.expectation && samePlace(p, d)) ?? d;
  const validity = firstValidity(lintWarnings.filter((d) => !isDrafting(d)));
  if (validity) return fromDiagnostic("validity", asShown(validity));
  const drafting = lintWarnings.find(isDrafting);
  if (drafting) return fromDiagnostic("drafting", asShown(drafting));

  const intent = input.intent;
  if (intent) {
    const i = intent.violations.findIndex((v) => v.gate);
    if (i >= 0) return fromViolation(intent, i);
  }
  const graph = input.graph;
  const graphItem = graph && !graph.ok ? fromGraph(graph) : null;
  if (graphItem) return graphItem;
  const soft = input.keeps?.find((k) => k.grade === "soft" && !k.holds);
  if (soft) {
    const out: NextItem = { tier: "intent", code: "W_KEEP_VIOLATED", message: soft.message! };
    if (soft.node.span) out.span = [soft.node.span.start, soft.node.span.end];
    if (soft.file !== undefined) out.file = soft.file;
    if (soft.level !== undefined) out.level = soft.level;
    if (soft.instance !== undefined) out.instance = soft.instance;
    if (soft.hints?.[0]) out.hint = soft.hints[0];
    return out;
  }
  if (intent && intent.violations.length > 0) return fromViolation(intent, 0);

  // Reached only when default lint() raised nothing (any warning of it returned above), so every
  // warning the profile raises is one only the profile raises: no difference to compute.
  const profile = input.profileLint?.find((d) => d.severity === "warning" && !d.expectation);
  if (profile) return fromDiagnostic("profile", profile);

  const t = input.taste;
  if (t?.ok) {
    let worst: TasteReport["criteria"][number] | undefined;
    for (const c of t.criteria) {
      if (!c.assessable || c.score === null || c.score >= 1) continue;
      if (worst === undefined || c.score < worst.score!) worst = c;
    }
    if (worst) {
      // A criterion's score is the exact parse of a permyriad's decimal, so ×10⁴ rounds back to it.
      const score = fmtPermyriad(Math.round(worst.score! * 10000));
      return {
        tier: "taste",
        code: worst.advice ?? worst.id,
        message: worst.message,
        hint: `${worst.id} ${worst.name} scored ${score} under ${t.profile} (source: ${worst.source})`,
      };
    }
  }
  const info = input.diagnostics.find((d) => d.severity === "warning" && !d.expectation && isInfo(d));
  if (info) return fromDiagnostic("info", info);
  return null;
}

function fromViolation(intent: IntentCheckResult, i: number): NextItem {
  const v = intent.violations[i]!;
  const out: NextItem = { tier: "intent", code: v.code, message: v.message };
  const hint = feedbackForResult(intent)[i];
  if (hint) out.hint = hint;
  return out;
}

/** What `validate --graph` says of an intended name that fits several rooms. */
export function ambiguousRoomLine(r: AmbiguousRoom): string {
  const last = r.write.length - 1;
  return `graph: "${r.name}" matches ${r.write.length} rooms. Write ${r.write.slice(0, last).join(", ")} or ${r.write[last]}`;
}

/** A self-connection is impossible, even when the request used two names. */
export function selfConnectionLine(room: string): string {
  return `graph: room "${room}" cannot connect to itself`;
}

/** The first line `validate --graph` prints for a mismatch, in the same words; `null` if none. */
function fromGraph(g: GraphCheck): NextItem | null {
  const self = g.self_connections?.[0];
  if (self !== undefined) return { tier: "intent", code: null, message: selfConnectionLine(self) };
  const room = g.missing_rooms[0];
  const unclear = g.ambiguous_rooms?.[0];
  const missing = g.missing_connections[0];
  const extra = g.extra_connections[0];
  const unread = g.unread_connections?.[0];
  const message =
    room !== undefined
      ? `graph: room "${room}" not found in plan`
      : unclear !== undefined
        ? ambiguousRoomLine(unclear)
        : missing !== undefined
          ? `graph: missing connection ${missing[0]} — ${missing[1]}`
          : extra !== undefined
            ? `graph: unexpected connection ${extra[0]} — ${extra[1]}`
            : unread !== undefined
              ? `graph: connection ${unread[0]} — ${unread[1]} not checked: too many demolished walls to read`
              : null;
  return message === null ? null : { tier: "intent", code: null, message };
}
