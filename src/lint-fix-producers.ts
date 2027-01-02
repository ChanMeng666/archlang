/**
 * The fixes only `lint()` offers.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { FixSuggestion, Span } from "./diagnostics.js";
import type { DoorHinge } from "./grammar/tokens.js";
import type { DimLike } from "./geometry.js";
import { type DimBuilding, dimReadsInside, dimSwapped } from "./geometry/dim-side.js";
import { fmt3 as numStr } from "./num-format.js";
import { pieceName } from "./element-name.js";

/**
 * The fix for `W_FIXTURE_BACK_TO_ROOM`: turn a wall-requiring fixture so its back
 * faces the wall it is standing against — `rotate <n>`, replacing an authored
 * clause or inserted where the grammar allows one.
 *
 * The edit is driven by `_rotateSpan` (recorded by the parser, carried onto the
 * resolved fixture): a non-empty span is the authored `rotate <expr>` run and is
 * REPLACED; a zero-width span is the insertion point — a clause boundary after the
 * placement, `size` and `label` (`FurnitureNode.rotateSpan`) — and gets a leading space. Either way
 * the offsets are into the original source, so {@link import("./fix-apply.js").applyFixes}
 * can apply it deterministically. `machine-applicable`: the caller only asks for a
 * rotation when exactly one edge of the fixture is walled, so `n` is the unique
 * answer, not a guess (ADR 0005). `why` ends the title. Returns `null` without a span to write into.
 */
export function fixtureRotateFix(
  fixture: { category: string; label?: string; _rotateSpan?: Span },
  rotate: number,
  why = "its back is against the wall",
): FixSuggestion[] | null {
  const span = fixture._rotateSpan;
  if (!span) return null;
  const insert = span.start === span.end;
  const name = pieceName(fixture);
  return [
    {
      title: `turn "${name}" to \`rotate ${rotate}\` so ${why}`,
      applicability: "machine-applicable",
      fixId: "fixture-back-to-room",
      edits: [{ span, newText: `${insert ? " " : ""}rotate ${rotate}` }],
    },
  ];
}

/**
 * The fix for `W_SWING_OBSTRUCTED`: hang the leaf on the OTHER jamb.
 *
 * Of the rule's remedy set this is the only one that is a bounded, checkable rewrite:
 * a hinge flip mirrors the quarter-disc across the opening **on the same side of the
 * same wall**, so it changes no other derived geometry, and there is exactly one
 * alternative — nothing to guess between (ADR 0005). The caller only asks for it after
 * recomputing the flipped swing and proving it meets no furniture and no other door's
 * swing, so it clears the warning by solving it rather than by moving it somewhere the
 * rule cannot see. The other remedies (move the door, move/shrink the obstruction,
 * narrow the leaf, drop to a leafless `opening`) each require choosing geometry or
 * changing the brief, and stay hints.
 *
 * The replacement text is the whole statement re-emitted from the AST in
 * `door.resolve` and carried on the IR as `_flipHingeText` (lint sees only the IR),
 * which preserves the authored `at`/`on … at`, width expression and swing verbatim.
 * Returns `null` without a span to write into.
 */
export function doorHingeFlipFix(
  door: { id: string; span?: Span; _flipHingeText?: string },
  hinge: DoorHinge,
): FixSuggestion[] | null {
  if (!door.span || !door._flipHingeText) return null;
  return [
    {
      title: `hang the leaf on the other jamb (\`hinge ${hinge}\`) — the flipped swing is clear`,
      applicability: "machine-applicable",
      fixId: "door-swing-obstructed",
      edits: [{ span: door.span, newText: door._flipHingeText }],
    },
  ];
}

/**
 * The fix for `W_POCKET_RUN`: reverse the slide, so the panel disappears into the
 * length of wall that is actually there.
 *
 * Of that rule's four remedies this is the only bounded, checkable rewrite, and the
 * caller emits it **only after recomputing the reversed run and proving it satisfies**
 * — never as a guess. The other three are hints on principle, not on effort: "move the
 * door" picks geometry the author did not state, "lengthen the wall" edits a different
 * statement, and "narrow it" rewrites the author's stated requirement to satisfy the
 * checker — the constraint-laundering pattern, which this project does not ship as an
 * applicable fix under any flag.
 *
 * The edit is driven by `_slideSpan` (recorded by the parser, carried onto the IR) so
 * it rewrites exactly the `slide` clause: a non-empty span is the authored run and is
 * REPLACED, a zero-width span is the insertion point — a clause boundary
 * (`DoorNode.slideSpan`) — and gets a leading space. The
 * `fixtureRotateFix` precedent, byte for byte.
 */
export function pocketRunFix(
  door: { id: string; _slideSpan?: Span },
  reversed: "left" | "right",
): FixSuggestion[] | null {
  const span = door._slideSpan;
  if (!span) return null;
  const insert = span.start === span.end;
  return [
    {
      title: `slide it the other way — \`slide ${reversed}\` (that run is long enough)`,
      applicability: "machine-applicable",
      fixId: "pocket-run",
      edits: [{ span, newText: `${insert ? " " : ""}slide ${reversed}` }],
    },
  ];
}

/**
 * The fix for `W_DIM_INSIDE`: swap the dimension's two endpoints, which flips the
 * side its line lands on (the offset runs along the LEFT normal of from→to, so
 * reversing the order mirrors it across the measured segment) without changing the
 * measured length or any other clause.
 *
 * The replacement text is the whole statement re-emitted from the AST in
 * `dim.resolve` and carried on the IR as `_swapText` — lint sees only the IR, and
 * re-emitting there keeps the authored expressions (`H + WALL / 2`, an interpolated
 * `text`) intact rather than baking in resolved numbers.
 *
 * **The swap is offered only when it is evaluated to help.** Mirroring across the
 * measured segment moves the line to the other side of it — which is the outside
 * only when the segment is at the building's edge. A dimension that runs THROUGH
 * the plan reads inside either way, and offering the swap there was a defect, not a
 * fix: `arch fix` is a fixpoint loop, so the warning came back on the next pass, the
 * same edit was offered again, and the plan swapped back and forth until the pass
 * budget ran out — leaving the shipped result dependent on the PARITY of that budget.
 * So the producer re-asks the rule's own predicate ({@link dimReadsInside}) of the
 * {@link dimSwapped} geometry and returns `null` when the answer is still "inside".
 * The diagnostic still reports; it simply carries no mechanical edit, which ADR 0011
 * allows and ADR 0005 prefers to inventing an offset the author never stated.
 *
 * `machine-applicable` once offered: the swap is then the unique answer, not a guess.
 * Returns `null` without a span to write into (a synthesized `dims auto` dim never
 * has one, and a `dim radius`/`diameter` call-out has no written endpoints to swap).
 */
export function dimSwapFix(
  dm: DimLike & { span?: Span; _swapText?: string },
  building: DimBuilding,
): FixSuggestion[] | null {
  if (!dm.span || !dm._swapText) return null;
  if (dimReadsInside(dimSwapped(dm), building)) return null;
  return [
    {
      title: "swap the dimension's endpoints so the line reads outside the building",
      applicability: "machine-applicable",
      fixId: "dim-inside",
      edits: [{ span: dm.span, newText: dm._swapText }],
    },
  ];
}

/**
 * The fix for `W_DIM_OVERLAP`: move this dimension out by whole dimension-chain tiers,
 * so its drawn band clears the other hand-written dimensions and their proposed moves.
 *
 * The author's `offset` **is** the tier control (ArchLang never re-staggers a hand-written
 * dimension — ADR 0005, "no invisible architect"), so the fix edits exactly that clause and
 * nothing else: `_offsetSpan` is the authored `offset <expr>` run, REPLACED, or a zero-width
 * insertion point — always before the optional trailing `text "…"`, which the grammar puts
 * last — which gets a leading space. Offsets are into the original source, so
 * {@link import("./fix-apply.js").applyFixes} can apply it deterministically.
 *
 * The rule checks the rounded `newOffset` after moving by whole `CHAIN_STEP` tiers.
 * Shared statements must agree across copies. The check sees hand-written `dim` bands
 * only, since `dims auto` chains arrive later. Replacing the clause bakes a literal in place of an authored
 * expression — unavoidable, since the fix's whole content is a new number — but it is scoped
 * to the one clause, so every other expression in the statement survives verbatim.
 * Returns `null` without a span to write into (a synthesized `dims auto` chain never has one).
 */
export function dimBumpFix(dm: { id: string; _offsetSpan?: Span }, newOffset: number): FixSuggestion[] | null {
  const span = dm._offsetSpan;
  if (!span) return null;
  const insert = span.start === span.end;
  return [
    {
      title: `move dimension "${dm.id}" out to \`offset ${numStr(newOffset)}\` — the next free chain tier`,
      applicability: "machine-applicable",
      fixId: "dim-overlap",
      edits: [{ span, newText: `${insert ? " " : ""}offset ${numStr(newOffset)}` }],
    },
  ];
}

/**
 * The fix for `W_DIM_TEXT_MISMATCH`: rewrite the dimension's `text "…"` literal to the
 * measured span, in the author's own unit and to the author's own precision (the rule
 * computes `newText`, so it always satisfies the rule it answers).
 *
 * `maybe-incorrect`, not `machine-applicable`: a text that disagrees with its line is either a
 * wrong text or a line drawn between the wrong points, and only the author knows which. A
 * dimension whose endpoints were rounded off the jambs it claims to measure is the second
 * kind, and rewriting its text would bake the rounding into the drawing. `archlang fix
 * --unsafe` applies it. Returns `null` when there is no literal to rewrite: `_textSpan` is set
 * only for a single literal with no interpolation, so a parametric text is never flattened.
 */
export function dimTextFix(dm: { _textSpan?: Span }, newText: string): FixSuggestion[] | null {
  const span = dm._textSpan;
  if (!span) return null;
  return [
    {
      title: `letter the dimension with its measured span, \`text "${newText}"\``,
      applicability: "maybe-incorrect",
      fixId: "dim-text-mismatch",
      edits: [{ span, newText: `"${newText}"` }],
    },
  ];
}
