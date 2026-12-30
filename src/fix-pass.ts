/** Rollback policy shared by the CLI and the MCP fix tool. */
import { parse } from "./parser.js";
import { eachStatement } from "./cursor-walk.js";
import { KIND_FACETS } from "./elements/facets.js";
import type { Diagnostic, FixSuggestion } from "./diagnostics.js";

/**
 * Compare errors on each edited element in its own coordinates. A parse recovery node
 * has no element yet: fixing a misspelling can reveal e.g. an existing duplicate id
 * (ADR 0011 §4). Do not attribute a whole level's or loop's errors to one edit.
 * Applied replacements are disjoint, except for identical coalesced replacements.
 */
function newElementError(source: string, applied: readonly FixSuggestion[], before: Diagnostic[], after: Diagnostic[]) {
  const { plan } = parse(source);
  if (!plan) return;
  const edits = applied.flatMap((f) => f.edits).sort((a, b) => a.span.start - b.span.start || a.span.end - b.span.end);
  let delta = 0;
  const changes = edits
    .filter(
      ({ span: { start, end }, newText }, i) =>
        !(start !== end && edits[i - 1]?.span.start === start && edits[i - 1]?.span.end === end) &&
        !(end - start === newText.length && source.startsWith(newText, start)),
    )
    .map(({ span: { start, end }, newText }) => {
      const shift = delta;
      delta += newText.length - (end - start);
      return { start, end, shift, delta };
    });
  const inside = (d: Diagnostic, start: number, end: number) =>
    d.file === undefined && d.span !== undefined && d.span.start >= start && d.span.end <= end;
  let found: string | undefined;
  eachStatement(plan, (statement) => {
    const { kind, span } = statement;
    if (found || !span || !Object.hasOwn(KIND_FACETS, kind)) return;
    let lo = 0;
    let hi = changes.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (changes[mid]!.start < span.start) lo = mid + 1;
      else hi = mid;
    }
    const first = changes[lo];
    if (!first || first.end > span.end) return;
    let last = first;
    while (changes[++lo] && changes[lo]!.end <= span.end) last = changes[lo]!;
    const start = span.start + first.shift;
    const end = span.end + last.delta;
    if (start === end) return;
    // A recovered earlier statement can renumber every auto-id after it.
    // Match once per occurrence within this statement, storey and instance.
    const old = before.filter((b) => inside(b, span.start, span.end));
    const take = (d: Diagnostic, match: (b: Diagnostic) => boolean) => {
      const i = old.findIndex((b) => b.level === d.level && b.instance === d.instance && match(b));
      if (i < 0) return false;
      old[i] = old[old.length - 1]!;
      old.pop();
      return true;
    };
    const added = after.filter((d) => d.code && inside(d, start, end) && !take(d, (b) => b.code === d.code));
    // A refused `on` or `between` left no host for the inward/outward
    // check. Only a resolved placement error can account for that check.
    const lead =
      statement.kind === "door" && statement.swingBuilding ? (statement.attach ?? statement.between)?.span : undefined;
    for (const d of added) {
      if (lead && d.code === "E_SWING_SIDE" && take(d, (b) => inside(b, lead.start, lead.end))) continue;
      found = d.code;
      return;
    }
  });
  return found;
}

/** What keeping this pass would do wrong, if anything. Supply compile diagnostics
 * on both sides. A lint-only error in the original must not hide a new one. */
export function fixPassRejection(
  source: string,
  applied: readonly FixSuggestion[],
  before: readonly Diagnostic[],
  after: readonly Diagnostic[],
): string | undefined {
  const errors = before.filter((d) => d.severity === "error");
  const remaining = after.filter((d) => d.severity === "error");
  if (remaining.length > errors.length) return `raise the error count ${errors.length} → ${remaining.length}`;
  if (remaining.length) {
    const added = newElementError(source, applied, errors, remaining);
    if (added) return `introduce ${added} on an edited element`;
  }
  const keepsBefore = before.filter((d) => d.code === "W_KEEP_VIOLATED").length;
  const keepsAfter = after.filter((d) => d.code === "W_KEEP_VIOLATED").length;
  if (keepsAfter > keepsBefore) return `break a hard keep (W_KEEP_VIOLATED ${keepsBefore} → ${keepsAfter})`;
}
