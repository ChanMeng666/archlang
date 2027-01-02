/** Rollback policy shared by the CLI and the MCP fix tool. */
import type { KeepResult } from "./keep.js";
import { keepsByReport } from "./publish-fixes.js";
import { parse } from "./parser.js";
import { eachStatement } from "./cursor-walk.js";
import { KIND_FACETS } from "./elements/facets.js";
import type { Diagnostic, FixSuggestion } from "./diagnostics.js";

function editShifts(source: string, applied: readonly FixSuggestion[]) {
  const edits = applied.flatMap((f) => f.edits).sort((a, b) => a.span.start - b.span.start || a.span.end - b.span.end);
  let delta = 0;
  return edits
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
}

/**
 * Compare errors on each edited element in its own coordinates. A parse recovery node
 * has no element yet: fixing a misspelling can reveal e.g. an existing duplicate id
 * (ADR 0011 §4). Do not attribute a whole level's or loop's errors to one edit.
 * Applied replacements are disjoint, except for identical coalesced replacements.
 */
function newElementError(source: string, applied: readonly FixSuggestion[], before: Diagnostic[], after: Diagnostic[]) {
  const { plan } = parse(source);
  if (!plan) return;
  const changes = editShifts(source, applied);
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

/** Pair repeated hard keeps in expansion order, including the ones that hold.
 * A change of residual on a keep that already failed is not a new failure. */
function brokenHardKeeps(rows: readonly KeepResult[]): Set<string> {
  const occurrences = new Map<string, number>();
  const broken = new Set<string>();
  for (const r of rows) {
    if (r.grade !== "hard") continue;
    const key = JSON.stringify([r.file, r.level, r.instance, r.keep]);
    const n = occurrences.get(key) ?? 0;
    occurrences.set(key, n + 1);
    if (!r.holds) broken.add(`${n}:${key}`);
  }
  return broken;
}

/** Separate diagnostic arrays supplied by API clients may lack measured rows.
 * Match each warning at its statement, accounting for preceding edits to this file. */
function warningKeys(source: string, applied: readonly FixSuggestion[], report: readonly Diagnostic[]): Set<string> {
  const warnings = report.filter((d) => d.code === "W_KEEP_VIOLATED");
  const keys = new Set<string>();
  if (!warnings.length) return keys;
  const changes = editShifts(source, applied);
  warnings.sort((a, b) => (a.span?.start ?? 0) - (b.span?.start ?? 0));
  let index = 0;
  const seen = new Map<string, number>();
  for (const { span, file, level, instance } of warnings) {
    let start = span?.start;
    if (start !== undefined && file === undefined) {
      while (index < changes.length && changes[index]!.end <= start) index++;
      start += changes[index - 1]?.delta ?? 0;
    }
    const key = JSON.stringify([file, level, instance, start]);
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    keys.add(`${n}:${key}`);
  }
  return keys;
}

/** Compare a pair of compiler reports without relying on the aggregate warning count. */
export function hardKeepChanges(
  before: readonly Diagnostic[],
  after: readonly Diagnostic[],
  source: string,
  applied: readonly FixSuggestion[],
) {
  const oldRows = keepsByReport.get(before);
  const newRows = keepsByReport.get(after);
  // If a client copied either list of violations, compare both by location.
  const measured = newRows && (oldRows || !before.some((d) => d.code === "W_KEEP_VIOLATED"));
  const now = measured ? brokenHardKeeps(newRows) : warningKeys(source, [], after);
  const prior = measured ? brokenHardKeeps(oldRows ?? []) : warningKeys(source, applied, before);
  let broken = 0;
  for (const key of now) if (!prior.has(key)) broken++;
  return { broken, beforeCount: prior.size, afterCount: now.size };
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
  const { broken, beforeCount, afterCount } = hardKeepChanges(before, after, source, applied);
  if (afterCount > beforeCount) return `break a hard keep (W_KEEP_VIOLATED ${beforeCount} → ${afterCount})`;
  if (broken) return "break a hard keep (new W_KEEP_VIOLATED)";
}
