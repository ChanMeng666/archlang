/**
 * The **vertical datum layer** — the heights a floor plan implies but has never written
 * down.
 *
 * ArchLang draws a horizontal cut through a building. Every coordinate in the language is
 * a plan coordinate, and until now the third dimension existed nowhere: a wall had a
 * thickness and no height, a window had a width and no sill, and a consumer asking "how
 * tall is this?" had nothing to read. This module is the answer, and it is deliberately a
 * **datum, not a feature**: nothing here draws, nothing here moves a line, and a plan that
 * writes no height clause is byte-identical in SVG, `describe()` and `lint()` to the same
 * plan compiled before this file existed.
 *
 * ## What the numbers are, and where they come from
 *
 * They are drafting conventions, not physics, and each is the value a set of construction
 * drawings would carry if the author said nothing:
 *
 *  - **{@link STOREY_HEIGHT} 3000 mm** — floor-to-floor for a dwelling. GB 50352-2019 §5.2
 *    puts the residential floor-to-floor at 2800 mm and the clear height at not less than
 *    2400 mm; 3000 is the common drawn figure once a slab and a finish are allowed for, and
 *    it is what a plan is read at when nothing else is declared.
 *  - **{@link DOOR_HEAD} 2100 mm** — the standard leaf head. A 2000 mm leaf on a 100 mm
 *    frame is the ordinary door in both the GB and the ISO worlds.
 *  - **{@link WINDOW_SILL} 900 mm** — GB 50352-2019 requires a residential external window
 *    sill to be **at least 900 mm** above the floor (below that it wants a guard), so 900
 *    is the floor of the convention and therefore the honest default.
 *  - **{@link WINDOW_HEAD} 2100 mm** — heads align with doors on an ordinary elevation,
 *    which is why the two numbers are equal and not a coincidence to be "tidied" apart.
 *  - **{@link CASED_OPENING_HEAD} = {@link STOREY_HEIGHT}** — a cased opening with no leaf
 *    is drawn full height unless the author says otherwise. Its default is therefore not a
 *    constant at all but *the host wall's own height*, and the constant here is only the
 *    value that falls out when the wall is the default one.
 *
 * **There is no slab thickness in v1.** A storey height is floor-to-floor and a wall runs
 * the full storey; separating structural depth from clear height needs a second number and
 * a rule for which one every consumer means, and inventing that without a consumer is how a
 * datum becomes a feature. Deferred by name.
 *
 * ## The gating rule
 *
 * `describe()` emits its height keys **only when the plan authored at least one height
 * clause** — anywhere: a wall, a level, an opening, an imported module. {@link
 * plansAuthorHeights} is the single predicate that decides, and it is the reason the
 * byte-identity law holds for every plan written before this layer existed. It is the
 * `describe().doors[].kind` precedent (present only when not the default) applied to a
 * whole block rather than one field.
 */

import type { DoorNode, LevelNode, OpeningNode, PlanNode, Statement, WallNode, WindowNode } from "./ast.js";
import { nonElementKind } from "./elements/drawing-facets.js";
import type { Diagnostic, FixSuggestion, Span } from "./diagnostics.js";
import type { Expr } from "./expr.js";
import type { WallSegment } from "./geometry.js";
import type { RWall } from "./ir.js";
import { fmt3, fmtMessage, plainDigits } from "./num-format.js";
import { evaluateIn } from "./evaluator.js";
import { ownStatement } from "./fix-producers.js";
import type { ParseCtx, ResolveCtx } from "./registry.js";
import type { TailClause } from "./clause-order.js";

/** Floor-to-floor height of a storey, in mm, when the plan declares none. */
export const STOREY_HEIGHT = 3000;

/** Head height of a door leaf, in mm, when the statement declares none. */
export const DOOR_HEAD = 2100;

/** Sill height of a window, in mm, when the statement declares none. */
export const WINDOW_SILL = 900;

/** Head height of a window, in mm, when the statement declares none. */
export const WINDOW_HEAD = 2100;

/**
 * The largest height, in mm, any clause may name — 100 m.
 *
 * A cap, not a judgement about architecture: it exists so a typo (`height 30000000`, a
 * misplaced unit) is REFUSED with a span rather than silently accepted into a datum
 * everything downstream trusts. Anything genuinely taller than this is outside what a
 * single floor-plan storey models.
 */
export const MAX_HEIGHT = 100_000;

/**
 * The elevation of a storey above the building's lowest floor, in mm: the sum of the
 * heights of the storeys below it.
 *
 * **This is an accumulation, not `level × storeyHeight`.** Because `level <n> height <h>`
 * lets each storey declare its own height, a building whose ground floor is 3600 and whose
 * upper floors are 3000 puts level 2 at 3600 — a closed form multiplying the level number
 * by one height would report 6000 and be wrong for exactly the plans the clause exists for.
 * When every storey does share a height the two agree, which is what
 * `test/datum.test.ts` pins.
 *
 * The lowest storey is the datum, so a single-storey plan (and the ground floor of any
 * plan) is elevation `0`.
 */
export function elevationOf(heightsBelow: readonly number[]): number {
  let sum = 0;
  for (const h of heightsBelow) sum += h;
  return sum;
}

/**
 * Is `h` a height a storey can be built at — finite, strictly positive, within
 * {@link MAX_HEIGHT}?
 *
 * The `> 0` is strict: a wall or a head at zero is not a low one, it is a missing one, and
 * accepting it would put a nonsense number into a datum every later consumer trusts. A
 * window's SILL is the one height that may legitimately be `0` (a floor-length window), so
 * it is checked with {@link isPlacedHeight} instead.
 */
export function isDrawableHeight(h: number): boolean {
  return Number.isFinite(h) && h > 0 && h <= MAX_HEIGHT;
}

/** {@link isDrawableHeight} for a height measured FROM the floor, where `0` is the floor
 *  itself and therefore legal — a window sill flush with the slab. */
export function isPlacedHeight(h: number): boolean {
  return Number.isFinite(h) && h >= 0 && h <= MAX_HEIGHT;
}

/**
 * The one `E_HEIGHT_RANGE` diagnostic, so every clause that carries a height refuses in
 * the same words with the same span.
 *
 * It REFUSES rather than clamping. A clamped height is a number the author never wrote
 * sitting silently in a datum, which is the failure mode this whole layer exists to avoid
 * — the `E_ROOF_*` precedent, where an `arc` edge is refused rather than approximated.
 * The fix is to DROP the clause (falling back to the inherited default), because the one
 * thing nobody can guess is what the author meant instead.
 *
 * `fixable` false withholds that fix: the statement draws other elements whose height is in range
 * (`ownStatement`, `src/fix-producers.ts`).
 */
export function heightRangeDiagnostic(
  subject: string,
  clause: string,
  value: number,
  span?: Span,
  fixable = true,
): Diagnostic {
  // A `sill` is the ONE height measured from the floor that may sit ON it, so it gets its
  // own sentence. Telling an author that a sill "must be greater than 0" is a lie the
  // compiler itself contradicts one line later — `sill 0` is a floor-length window and is
  // accepted — and a wrong remedy in a diagnostic is worse than a vague one.
  const bound = clause === "sill" ? "a sill must be 0 or greater" : "a height must be greater than 0";
  return {
    severity: "error",
    code: "E_HEIGHT_RANGE",
    message: `${subject} has a \`${clause}\` of ${fmtMessage(value)} mm — ${bound} and no more than ${MAX_HEIGHT} mm (100 m)`,
    ...(span ? { span } : {}),
    ...(span && fixable
      ? {
          fixes: [
            {
              // A `slab` or a `clear` has no default to inherit: dropped, the storey states none.
              title:
                clause === "slab" || clause === "clear"
                  ? `drop the \`${clause}\` clause: the storey then states none`
                  : `drop the \`${clause}\` clause and inherit the default`,
              applicability: "machine-applicable" as const,
              edits: [{ span, newText: "" }],
            },
          ],
        }
      : {}),
  };
}

/** The authored vertical clauses of one opening statement, as the parser read them. */
export interface OpeningHeightClauses {
  sill?: Expr;
  sillSpan?: Span;
  head?: Expr;
  headSpan?: Span;
}

/**
 * The vertical clauses of a `window` / `door` / `opening` statement, as order-free clauses
 * (`src/clause-order.ts`) that write `out`: `sill` at `rank`, then `head` one rank later. They
 * were the LAST clauses of the old fixed order, `sill` before `head`; {@link heightsInOrder}
 * lays the keys out in that order again, whatever order they were written in.
 *
 * `sill` is offered only to `window`. A door's sill is the floor by definition and a cased
 * opening's is too; a clause that can only ever be written `sill 0` is a clause with
 * nothing to say.
 */
export function openingHeightClauses(
  ctx: ParseCtx,
  out: OpeningHeightClauses,
  opts: { sill: boolean },
  rank: number,
): TailClause[] {
  const clause = (word: "sill" | "head", r: number): TailClause => ({
    word,
    rank: r,
    read(keep) {
      const k = ctx.next();
      const v = ctx.parseExpr();
      if (!keep) return;
      const span = { start: k.start, end: ctx.peek(-1).end };
      if (word === "sill") {
        out.sill = v;
        out.sillSpan = span;
      } else {
        out.head = v;
        out.headSpan = span;
      }
    },
  });
  return opts.sill ? [clause("sill", rank), clause("head", rank + 1)] : [clause("head", rank)];
}

/** `h`'s keys in the old order (`sill`, `sillSpan`, `head`, `headSpan`), the absent ones left out. */
export function heightsInOrder(h: OpeningHeightClauses): OpeningHeightClauses {
  return {
    ...(h.sill !== undefined ? { sill: h.sill, sillSpan: h.sillSpan } : {}),
    ...(h.head !== undefined ? { head: h.head, headSpan: h.headSpan } : {}),
  };
}

/**
 * The height of the wall an opening is hosted on, or `fallback` when it sits on none.
 *
 * `WallSegment` carries its owner's id, so this is a lookup rather than a geometric match
 * — which matters, because the same question asked geometrically in `registerOpenings`
 * has to compare four coordinates and could answer differently on a coincident segment.
 */
export function hostWallHeight(host: WallSegment | null, walls: readonly RWall[], fallback: number): number {
  if (!host) return fallback;
  return walls.find((w) => w.id === host.wallId)?.height ?? fallback;
}

/**
 * Did the host wall's height come from its OWN clause, or was it inherited?
 *
 * Read by `E_OPENING_ABOVE_WALL` alone. A plan-level `height 300` makes EVERY opening's
 * default head exceed its wall, so the errors fan out across openings the author wrote
 * nothing wrong on — and none of them names the setting that caused it. The hint below is
 * the cheap half of the fix: the diagnostics still fan out, but each one says where the
 * wall's height really came from instead of implying the opening is at fault.
 */
export function hostHeightAuthored(host: WallSegment | null, walls: readonly RWall[]): boolean {
  if (!host) return false;
  return walls.find((w) => w.id === host.wallId)?._heightAuthored === true;
}

/**
 * What `E_SILL_ABOVE_HEAD` offers (RM9.551). Two written heights the wrong way round are exchanged: the clause
 * words change places, so the author's numbers and expressions keep their bytes. Dropping the `sill` loses a
 * number the author wrote, so it is only ever `maybe-incorrect`, and is not offered where the default sill is
 * no lower than the head either.
 */
function sillFix(
  { sillSpan, headSpan }: OpeningHeightClauses,
  { sill, head, written }: Raised,
  defaults: { sill: number },
  wallHeight: number,
): FixSuggestion[] {
  if (!sillSpan) return [];
  const word = (s: Span): Span => ({ start: s.start, end: s.start + 4 });
  if (headSpan && written !== undefined && sill > head && sill <= wallHeight)
    return [
      {
        title: `exchange the two: \`sill ${fmtMessage(head)}\` and \`head ${fmtMessage(sill)}\``,
        applicability: "machine-applicable",
        edits: [
          { span: word(sillSpan), newText: "head" },
          { span: word(headSpan), newText: "sill" },
        ],
      },
    ];
  if (defaults.sill >= head) return [];
  return [
    {
      title: `drop the \`sill\` clause and inherit ${defaults.sill} mm`,
      applicability: "maybe-incorrect",
      edits: [{ span: sillSpan, newText: "" }],
    },
  ];
}

/** The two heights in the way of each other, and the `head` as written (absent: the default). */
interface Raised {
  sill: number;
  head: number;
  written: number | undefined;
}

/** What `E_SILL_ABOVE_HEAD` asks for in words: a `head` above the sill where the wall has room for one, or the two
 *  exchanged where a fix does that. */
function sillHint({ sill, head, written }: Raised, wallHeight: number, exchange: boolean): string {
  const wall = `the ${fmtMessage(wallHeight)} mm wall`;
  if (sill >= wallHeight)
    return `Lower the \`sill\`: it must be below the \`head\`, which can be no higher than ${wall}.`;
  return `${written === undefined ? "For a high window, write its `head` too" : "Raise the `head`"}: above the \`sill\` of ${fmtMessage(sill)} mm and no higher than ${wall}. Or lower the \`sill\` below ${fmtMessage(head)} mm${exchange ? ", or, if the two are the wrong way round, exchange them, as the fix does" : ""}.`;
}

/** A failed position has no segment. Keep the unique wall, if known, and tell
 * the deferred position fix whether the original vertical opening fits it. */
export interface UnplacedOpening {
  wall?: RWall;
  fits?: boolean;
}

/**
 * Resolve one opening's `sill`/`head` against its defaults and refuse anything impossible.
 *
 * Three refusals, all of them refusals rather than clamps (the `E_ROOF_*` precedent):
 * `E_HEIGHT_RANGE` for a value outside the buildable range, `E_SILL_ABOVE_HEAD` for
 * glazing with no glass in it, and `E_OPENING_ABOVE_WALL` for a head above the wall the
 * opening is cut in. The returned numbers are always usable — a refused value falls back
 * to its default — so a downstream consumer never meets a nonsense datum even on a plan
 * that failed to compile. `_head` is the head as written, before the host wall's height clamps it,
 * and is absent when the statement writes none (or a refused one).
 *
 * A door `onLanding` starts above the floor, by a height known only once its stair has resolved: its
 * head is not held to the wall here but by `settleLanding` (`src/elements/door-landing.ts`).
 */
export function resolveOpeningHeights(
  ctx: ResolveCtx,
  subject: string,
  clauses: OpeningHeightClauses,
  defaults: { sill: number; head: number },
  host: WallSegment | null,
  stmtSpan?: Span,
  onLanding = false,
  unplaced?: UnplacedOpening,
): { sill: number; head: number; _head?: number } {
  const wallHeight = unplaced?.wall?.height ?? hostWallHeight(host, ctx.walls, ctx.storeyHeight);
  const known = !unplaced || !!unplaced.wall;

  // Dropping the only height clause can restore the defaults. With a written
  // pair, never repair one by comparing a rejected value's fallback with the other.
  const defaultsFit = onLanding || (known && defaults.head <= wallHeight);
  let sill = defaults.sill;
  let sillValid = true;
  if (clauses.sill !== undefined) {
    const v = evaluateIn(ctx, clauses.sill);
    if (isPlacedHeight(v)) sill = v;
    else {
      sillValid = false;
      const drop = defaultsFit && clauses.head === undefined && ownStatement(ctx, [clauses.sill]);
      ctx.diag(heightRangeDiagnostic(subject, "sill", v, clauses.sillSpan ?? stmtSpan, drop));
    }
  }

  let head = defaults.head;
  let written: number | undefined;
  if (clauses.head !== undefined) {
    const v = evaluateIn(ctx, clauses.head);
    if (isDrawableHeight(v)) written = head = v;
    else {
      const drop = defaultsFit && clauses.sill === undefined && ownStatement(ctx, [clauses.head]);
      ctx.diag(heightRangeDiagnostic(subject, "head", v, clauses.headSpan ?? stmtSpan, drop));
    }
  }

  const headValid = clauses.head === undefined || written !== undefined;
  if (unplaced) unplaced.fits = known && !onLanding && sillValid && headValid && sill < head && head <= wallHeight;
  if (sillValid && headValid && sill >= head) {
    const span = clauses.sillSpan ?? clauses.headSpan ?? stmtSpan;
    const raised = { sill, head, written };
    const own = ownStatement(ctx, [clauses.sill, clauses.head]);
    const fix = known && own ? sillFix(clauses, raised, defaults, wallHeight) : [];
    ctx.diag({
      severity: "error",
      code: "E_SILL_ABOVE_HEAD",
      message:
        `${subject} has a \`sill\` of ${fmtMessage(sill)} mm at or above its \`head\` of ${fmtMessage(head)} mm — ` +
        `there is no opening between them`,
      ...(span ? { span } : {}),
      hints: [
        known
          ? sillHint(raised, wallHeight, fix[0]?.applicability === "machine-applicable")
          : "Set the `sill` below the `head`.",
      ],
      ...(fix.length > 0 ? { fixes: fix } : {}),
    });
  }

  // Diagnose both constraints before recovering either height. A default substituted
  // for a refused head must never be reported as the head the author wrote.
  if (known && !onLanding && headValid && head > wallHeight) {
    const span = clauses.headSpan ?? stmtSpan;
    const authoredHere = unplaced?.wall?._heightAuthored ?? hostHeightAuthored(host, ctx.walls);
    const fits = sillValid && sill < wallHeight;
    const inheritedNote = authoredHere
      ? "Raise the host wall's own `height`, or lower this `head`."
      : `The host wall does NOT declare a height — the ${fmtMessage(wallHeight)} mm is inherited from the ` +
        `storey's \`height ${fmtMessage(ctx.storeyHeight)}\` setting, so that plan-level line is what to change ` +
        `(every opening on this storey is measured against it). Giving this wall its own \`height\` ` +
        "clause overrides it for this wall alone.";
    ctx.diag({
      severity: "error",
      code: "E_OPENING_ABOVE_WALL",
      message:
        `${subject} has a \`head\` of ${fmtMessage(head)} mm but its host wall is only ${fmtMessage(wallHeight)} mm tall — ` +
        `the opening would run out through the top of the wall`,
      hints: [
        !sillValid || fits
          ? inheritedNote
          : `Lower the \`sill\` below ${fmtMessage(wallHeight)} mm and set the \`head\` to that height, or raise the wall to fit a head above the sill.` +
            (authoredHere ? "" : ` ${inheritedNote}`),
      ],
      ...(span ? { span } : {}),
      ...(fits && isDrawableHeight(wallHeight) && written !== undefined && clauses.headSpan && ownStatement(ctx)
        ? {
            fixes: [
              {
                title: `lower the head to the wall's own height (${fmtMessage(wallHeight)} mm)`,
                applicability: "machine-applicable" as const,
                edits: [{ span: clauses.headSpan, newText: `head ${plainDigits(wallHeight)}` }],
              },
            ],
          }
        : {}),
    });
  }

  // Keep the recovery values usable for downstream consumers even when the
  // only diagnostic was E_SILL_ABOVE_HEAD.
  if (sill >= head) {
    sill = defaults.sill;
    if (sill >= head) head = defaults.head;
  }
  if (!onLanding && head > wallHeight) {
    head = wallHeight;
    if (sill >= head) sill = 0;
  }

  return { sill, head, ...(written !== undefined ? { _head: written } : {}) };
}

/**
 * Why a storey of a multi-storey plan reports no clear height
 * (`describe().heights[].clear_height_omitted`). Never a guess (MF-D1): without the author's
 * `clear`, a storey's clear height is its own `height` less the `slab` the storey above writes,
 * and each word names the missing half. A single-storey plan has no reason word: it can write
 * no `slab`, so without a `clear` it writes neither clause and reports nothing (MF-D1 item 2).
 */
export type ClearHeightOmitted = "top-storey" | "no-slab-above" | "default-storey-height" | "slab-above-too-thick";

/** One storey's `slab` and clear height, on a plan that writes a `slab` or a `clear` anywhere. */
export interface CeilingFacts {
  /** The storey's own `slab`, as written. */
  slab?: number;
  /** The storey's `height`, when written and accepted (its `level` header's, else the plan's): the
   *  height a derived clear height is taken from. */
  height?: number;
  /** The storey's own `level` header wrote that `height`: only then does its Plan JSON `level` row
   *  quote it. */
  ownHeight?: true;
  /** The clear height, floor to ceiling; with {@link source}. */
  clearHeight?: number;
  /** `authored` (the storey's `clear`) or `derived` (its `height` less the `slab` above). */
  source?: "authored" | "derived";
  /** Why there is no {@link clearHeight}. */
  omitted?: ClearHeightOmitted;
}

/**
 * The precision of the clear-height facts: 0.001 mm, the precision the language prints a number in
 * (`fmt3`). Every clause is reported as resolved (`storey_height`, `slab`, an authored `clear`), and
 * a derived clear height is the difference of its two operands taken at this precision, so it holds
 * no float tail, its operands quoted at this precision add up to it, and `W_CLEAR_HEIGHT_MISMATCH`
 * compares at this precision.
 */
export const atMicron = (v: number): number => Number(fmt3(v));

/** Does the plan write a `slab` or a `clear` anywhere? The gate of the clear-height facts: without
 *  one, nothing about them is evaluated or reported. A synthetic storey plan carries the answer.
 *  It opens `describe()`'s `heights` block and nothing else: it is no part of
 *  {@link plansAuthorHeights}, which lint, Plan JSON and the quantities read. */
export function plansAuthorCeiling(plan: PlanNode): boolean {
  if (plan.clear !== undefined || plan._storey !== undefined) return true;
  return plan.body.some((s) => s.kind === "level" && (s.slab !== undefined || s.clear !== undefined));
}

/**
 * One storey's OWN {@link CeilingFacts} (MF-D1, RM-D17), each clause evaluated in the storey's own
 * scope (`ev`, which charges the step meter and reports): its `slab`, its written `height`, and its
 * `clear` as `authored`. Nothing here reads another storey. A single-storey plan's facts are then
 * final; a multi-storey plan's are completed by {@link deriveCeilings} once every storey has
 * resolved, from the `slab` NUMBER the storey above resolved in its own scope.
 */
export function resolveCeiling(
  plan: PlanNode,
  subject: string,
  storey: { height: number; written: boolean },
  ev: { evaluate(e: Expr, span: Span | undefined): number; diag(d: Diagnostic): void },
): CeilingFacts {
  // Only a storey of a multi-storey plan knows whether its own `level` header wrote the height.
  const own = (clause: "slab" | "clear", e: Expr | undefined, span: Span | undefined): number | undefined => {
    if (e === undefined) return undefined;
    const v = ev.evaluate(e, span);
    if (isDrawableHeight(v)) return v;
    ev.diag(heightRangeDiagnostic(subject, clause, v, span));
    return undefined;
  };
  const slab = own("slab", plan.slab, plan.slabSpan);
  const clear = own("clear", plan.clear, plan.clearSpan);
  // A single-storey plan's facts are final here; a storey's wait for the `slab` above.
  if (!plan._storey && clear !== undefined && storey.written && atMicron(clear) > atMicron(storey.height))
    ev.diag(clearTooHigh(subject, storey.height, clear, plan.clearSpan));
  return {
    ...(slab !== undefined ? { slab } : {}),
    ...(storey.written ? { height: storey.height } : {}),
    ...(storey.written && plan._storey?.ownHeight ? { ownHeight: true as const } : {}),
    ...(clear !== undefined ? { clearHeight: clear, source: "authored" as const } : {}),
  };
}

/** `W_STOREY_TOO_LOW`: a storey whose written height cannot hold what the plan puts in it. */
const tooLow = (message: string, span: Span | undefined): Diagnostic => ({
  severity: "warning",
  code: "W_STOREY_TOO_LOW",
  message,
  ...(span ? { span } : {}),
});

/** {@link tooLow} for a written `clear` above the storey's own written height. */
const clearTooHigh = (subject: string, height: number, clear: number, span: Span | undefined): Diagnostic =>
  tooLow(`${subject} writes \`clear ${fmt3(clear)}\`, more than its \`height ${fmt3(height)}\``, span);

/** One storey as {@link deriveCeilings} reads it: its own facts, and how its warning is worded and spanned. */
export interface StoreyCeiling {
  own: CeilingFacts;
  subject: string;
  clearSpan?: Span;
  /** The `height` the storey's facts read: its own header's, else the plan's. */
  heightSpan?: Span;
}

/**
 * The clear heights of a multi-storey plan's storeys (RM-D17), lowest first, from each storey's own
 * facts: the author's `clear` when written, else the storey's written `height` less the `slab` the
 * storey above wrote, each taken at 0.001 mm ({@link atMicron}), else nothing and the reason: a
 * difference that is not positive at that precision is `slab-above-too-thick`. An authored value
 * that differs from the derived one at that precision is `W_CLEAR_HEIGHT_MISMATCH`, quoting the
 * three numbers it compared, and the author's value stands. A written height that is no more than the
 * `slab` above, or, where no slab gives a value to compare, less than the storey's own `clear`, is
 * `W_STOREY_TOO_LOW`: one of the two warnings at most, per storey. Pure arithmetic on resolved
 * numbers: it evaluates nothing.
 */
export function deriveCeilings(storeys: readonly StoreyCeiling[]): { facts: CeilingFacts[]; diags: Diagnostic[][] } {
  const facts: CeilingFacts[] = [];
  const diags: Diagnostic[][] = [];
  storeys.forEach(({ own, subject, clearSpan, heightSpan }, i) => {
    const top = i === storeys.length - 1;
    const above = top ? undefined : storeys[i + 1]!.own.slab;
    const derived =
      above !== undefined && own.height !== undefined ? atMicron(atMicron(own.height) - atMicron(above)) : undefined;
    const mine: Diagnostic[] = [];
    if (derived !== undefined && derived <= 0)
      mine.push(
        tooLow(
          `${subject}'s \`height ${fmt3(own.height!)}\` is no more than the \`slab ${fmt3(above!)}\` of the storey above, ` +
            `which leaves it no clear height`,
          heightSpan,
        ),
      );
    if (own.source === "authored") {
      const clear = own.clearHeight!;
      if (derived !== undefined && derived > 0 && derived !== atMicron(clear)) {
        mine.push({
          severity: "warning",
          code: "W_CLEAR_HEIGHT_MISMATCH",
          message:
            `${subject} writes \`clear ${fmt3(clear)}\`, but its \`height ${fmt3(own.height!)}\` less the ` +
            `\`slab ${fmt3(above!)}\` of the storey above is ${fmt3(derived)} mm; the written value is reported`,
          ...(clearSpan ? { span: clearSpan } : {}),
        });
      } else if (derived === undefined && own.height !== undefined && atMicron(clear) > atMicron(own.height)) {
        mine.push(clearTooHigh(subject, own.height, clear, clearSpan));
      }
      facts.push(own);
    } else if (derived !== undefined && derived > 0) {
      facts.push({ ...own, clearHeight: derived, source: "derived" });
    } else {
      const omitted: ClearHeightOmitted = top
        ? "top-storey"
        : above === undefined
          ? "no-slab-above"
          : own.height === undefined
            ? "default-storey-height"
            : "slab-above-too-thick";
      facts.push({ ...own, omitted });
    }
    diags.push(mine);
  });
  return { facts, diags };
}

/**
 * Did this plan author a height anywhere?
 *
 * The predicate behind the `describe()` gating rule. It walks the WHOLE tree — every
 * level, zone, loop, conditional and component body, and (because `import` is linked
 * before resolve) every imported module's statements too — and answers true the moment it
 * meets a vertical clause.
 *
 * **`strip … height <mm>` is deliberately NOT one of them.** That clause shares the
 * keyword and means the strip's cross-axis extent *in plan*: counting it would switch the
 * height block on for four shipped examples that say nothing about the third dimension at
 * all, which is precisely the byte-identity failure this predicate exists to prevent.
 */
export function plansAuthorHeights(plan: PlanNode): boolean {
  // A `slab` or a `clear` is not counted (RM6.1 ruling): the storeys' heights stay the defaults
  // lint, Plan JSON and the quantities judge against, and only `describe()` reports the clauses.
  if (plan.height !== undefined) return true;
  for (const def of plan.components.values()) if (bodyAuthorsHeights(def.body)) return true;
  return bodyAuthorsHeights(plan.body);
}

/** {@link plansAuthorHeights} over one statement list, recursing into every block form. */
function bodyAuthorsHeights(body: readonly Statement[]): boolean {
  for (const s of body) if (statementAuthorsHeights(s)) return true;
  return false;
}

/** {@link plansAuthorHeights} for one statement. */
function statementAuthorsHeights(s: Statement): boolean {
  switch (s.kind) {
    case "wall":
      return (s as WallNode).height !== undefined;
    case "window": {
      const w = s as WindowNode;
      return w.sill !== undefined || w.head !== undefined;
    }
    case "door":
      return (s as DoorNode).head !== undefined;
    case "opening":
      return (s as OpeningNode).head !== undefined;
    case "level": {
      const l = s as LevelNode;
      return l.height !== undefined || bodyAuthorsHeights(l.body);
    }
    case "zone":
      return bodyAuthorsHeights(s.body);
    case "for":
    case "while":
      return bodyAuthorsHeights(s.body);
    case "if":
      return bodyAuthorsHeights(s.then) || (s.else !== undefined && bodyAuthorsHeights(s.else));
    default:
      // These kinds have no height clause. A kind that gains one moves up.
      // A roof's declared planes (`eaves`, `ceiling`, `flat`) are not counted either, like `slab` and
      // `clear`: they describe the roof, reported through `resolvePlan`'s `RRoof.surfaces`, and leave
      // the walls' and openings' heights the defaults every other reader judges against.
      nonElementKind<
        | "room"
        | "furniture"
        | "dim"
        | "column"
        | "stair"
        | "elevator"
        | "escalator"
        | "roof"
        | "void"
        | "outdoor"
        | "fence"
        | "walls"
        | "section"
        | "route"
        | "roof_window"
      >(s.kind);
      return false;
  }
}
