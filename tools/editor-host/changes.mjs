// What an edit does to the diagnostics, listed before the author confirms it: what is new, what was
// fixed, how many stayed, and what neither draft's check looked at. Built on `impact()`'s own
// `diagnostics` (`broke`, `healed`, `unchanged_count`) and on each draft's check coverage
// (`lintWithCoverage()`); this file pairs nothing across the drafts itself.
//
// Imports only the package root, `@chanmeng666/archlang`.
import { compile, impact, lintWithCoverage } from "@chanmeng666/archlang";

/** The rules `impact()` checks both drafts with: the package's own `lint()`, default ruleset. */
export const IMPACT_RULES = "default";

/**
 * Why the list says less than "new, fixed, unchanged", each with the host's explanation. A closed
 * set, read from codes, spans, levels and whether a step ran; never from a message's words.
 */
export const NOTES = Object.freeze({
  "not-resolved":
    "this draft does not parse or resolve, so impact() paired nothing in it; both drafts' results are kept as returned, and no difference is shown as new or fixed",
  "check-skipped":
    "this draft's check did not run, so an empty list says nothing about it; no difference is shown as new or fixed",
  "check-truncated":
    "this draft's check stopped part way (it failed, or a budget cut a rule family short), so what it returned is not all there is; no difference is shown as new or fixed",
  "rules-differ":
    "the drafts were checked by different rules (or by rules other than the ones impact() compares with), so a code that came or went may be the rules, not the edit; no difference is shown as new or fixed",
  unpairable:
    "this diagnostic cannot be tied to one object, so impact() may pair the wrong copies, and a move from one copy to another reads as unchanged",
  "coverage-changed":
    "the two drafts' checks skipped different things, so something checked in one draft is unchecked in the other",
});

/** Why an `unpairable` diagnostic cannot be tied to one object. */
export const UNPAIRABLE_CAUSES = Object.freeze({
  "no-element": "it names no element (a plan-level diagnostic, with no byte span)",
  "same-span": "its draft returns it more than once at the same code, byte span and storey",
  "shared-statement": "its statement draws several elements (a `for` loop's body), listed by id",
});

/** A draft's check: `{ rules, run(source) → { diagnostics, coverage } }`, `null` for none. */
const DEFAULT_CHECK = Object.freeze({ rules: IMPACT_RULES, run: (source) => lintWithCoverage(source) });

/** Run one draft's check; never throws. */
function runCheck(check, source) {
  if (check === null) return { ran: false, reason: "skipped", rules: null, diagnostics: null, coverage: null };
  const c = check ?? DEFAULT_CHECK;
  try {
    const out = c.run(source);
    return {
      ran: true,
      reason: null,
      rules: c.rules,
      diagnostics: structuredClone(out.diagnostics),
      coverage: out.coverage ? structuredClone(out.coverage) : null,
    };
  } catch (e) {
    return { ran: false, reason: "truncated", failure: String(e), rules: c.rules, diagnostics: null, coverage: null };
  }
}

/** What a draft's check did not look at: families that did not fully run, and unclassified rooms. */
function uncheckedOf(check) {
  if (!check.coverage) return null;
  return {
    families: check.coverage.families
      .filter((f) => f.status !== "ran")
      .map((f) => ({
        family: f.family,
        status: f.status,
        skipped: (f.skipped ?? []).map((s) => ({
          reason: s.reason,
          ...(s.cap ? { cap: s.cap } : {}),
          ...(s.roomIds ? { rooms: [...s.roomIds] } : {}),
          ...(s.level !== undefined ? { level: s.level } : {}),
          ...(s.levels ? { levels: [...s.levels] } : {}),
        })),
      })),
    unclassifiedRooms: check.coverage.unclassifiedRooms.map((u) => ({
      id: u.id,
      ...(u.level !== undefined ? { level: u.level } : {}),
    })),
  };
}

/** Diagnostics one draft returns more than once at the same code, byte span, storey and file. */
function sameSpan(draft, diagnostics) {
  const seen = new Map();
  for (const d of diagnostics) {
    if (!d.span) continue;
    const key = JSON.stringify([d.code ?? d.severity, d.span.start, d.span.end, d.level ?? null, d.file ?? null]);
    const hit = seen.get(key);
    if (hit) hit.count++;
    else
      seen.set(key, {
        kind: "unpairable",
        cause: "same-span",
        draft,
        code: d.code ?? null,
        span: { start: d.span.start, end: d.span.end },
        level: d.level ?? null,
        count: 1,
      });
  }
  return [...seen.values()].filter((n) => n.count > 1);
}

/**
 * Where each drawn element's statement stands, per storey: `compile(…, { annotate: true })` tags
 * every scene node with its element's id and statement span. A map from storey (`null` on a
 * one-storey plan) to `[start, end, id]` rows; empty when nothing was drawn.
 */
function statementsOf(source) {
  const c = compile(source, { annotate: true });
  const scenes = c.pages ? c.pages.map((p) => [p.level, p.scene]) : c.scene ? [[null, c.scene]] : [];
  const out = new Map();
  for (const [level, scene] of scenes) {
    const rows = [];
    for (const n of scene.nodes)
      if (n.elementId && n.span && n.file === undefined) rows.push([n.span.start, n.span.end, n.elementId]);
    out.set(level, rows);
  }
  return out;
}

/**
 * Diagnostics whose innermost statement draws more than one element on their storey (a `for`
 * loop's body): `impact()` names the element by that statement, so it cannot tell which copy is
 * meant, and a warning that moves from one copy to another reads as unchanged.
 */
function sharedStatement(draft, source, diagnostics) {
  const statements = statementsOf(source);
  const notes = [];
  for (const d of diagnostics) {
    if (!d.span || d.file !== undefined) continue;
    const rows = (statements.get(d.level ?? null) ?? []).filter(([a, b]) => a <= d.span.start && b >= d.span.end);
    if (rows.length === 0) continue;
    const inner = Math.min(...rows.map(([a, b]) => b - a));
    const ids = [...new Set(rows.filter(([a, b]) => b - a === inner).map(([, , id]) => id))].sort();
    if (ids.length > 1)
      notes.push({
        kind: "unpairable",
        cause: "shared-statement",
        draft,
        code: d.code ?? null,
        span: { start: d.span.start, end: d.span.end },
        level: d.level ?? null,
        ids,
      });
  }
  return notes;
}

/** One entry of the list: which draft it stands in, the object it names, and its code. */
function itemOf(draft, d) {
  return {
    draft,
    object: d.element ?? null,
    code: d.code,
    severity: d.severity,
    level: d.level ?? null,
    channel: d.channel,
  };
}

/**
 * The list of what an edit does to the diagnostics, from `original` to `candidate`. Pure; writes
 * nothing.
 *
 * - `new`: `impact()`'s `diagnostics.broke`, each in the candidate draft, with the object it names.
 * - `fixed`: `impact()`'s `diagnostics.healed`, each in the original draft.
 * - `unchanged`: `{ count }` only: `impact()` reports how many, not which.
 * - `unchecked`: each draft's own, from its check's coverage (`null` when it has none).
 * - `notes`: every reason the list says less (`NOTES`).
 * - `raw`: both drafts' compile and check results, as returned, always kept.
 *
 * `compared` is false when either draft does not resolve, either check did not run or stopped
 * part way, the rules differ, or a diagnostic cannot be tied to one copy (the same diagnostic
 * twice at one span, or a statement that draws several elements, such as a `for` loop's body); `new`,
 * `fixed` and `unchanged` are then `null`, never an empty list, and only `raw` stands.
 *
 * `opts.impact` is an `impact(original, candidate)` report already made; `opts.checks` gives each
 * draft's check (`{ original, candidate }`, each `{ rules, run }` or `null` for none; absent: the
 * package's `lintWithCoverage()` under `IMPACT_RULES`).
 */
export function diagnosticList(original, candidate, opts = {}) {
  const report = opts.impact ?? impact(original, candidate);
  const sources = { original, candidate };
  const raw = {};
  for (const draft of ["original", "candidate"]) {
    const compiled = compile(sources[draft]);
    raw[draft] = {
      compile: structuredClone(compiled.diagnostics),
      check: runCheck(opts.checks?.[draft], sources[draft]),
    };
  }
  const notes = [];
  for (const draft of ["original", "candidate"]) {
    const { compile: c, check } = raw[draft];
    if (!report.ok && c.some((d) => d.severity === "error")) notes.push({ kind: "not-resolved", draft });
    if (check.reason === "skipped") notes.push({ kind: "check-skipped", draft });
    if (check.reason === "truncated") notes.push({ kind: "check-truncated", draft, cause: "failed" });
    for (const f of check.coverage?.families ?? [])
      for (const s of f.skipped ?? [])
        if (s.reason === "enclosure-budget")
          notes.push({ kind: "check-truncated", draft, cause: "enclosure-budget", family: f.family });
    const all = [...c, ...(check.diagnostics ?? [])];
    notes.push(...sameSpan(draft, all), ...sharedStatement(draft, sources[draft], all));
  }
  if (!report.ok && !notes.some((n) => n.kind === "not-resolved")) notes.push({ kind: "not-resolved", draft: null });
  const rules = [raw.original.check, raw.candidate.check].filter((c) => c.rules !== null).map((c) => c.rules);
  if (rules.some((r) => r !== IMPACT_RULES))
    notes.push({
      kind: "rules-differ",
      original: raw.original.check.rules,
      candidate: raw.candidate.check.rules,
      impact: IMPACT_RULES,
    });
  const unchecked = { original: uncheckedOf(raw.original.check), candidate: uncheckedOf(raw.candidate.check) };
  // A draft with no coverage at all (it did not resolve, or its check did not run) has its own note.
  if (
    unchecked.original !== null &&
    unchecked.candidate !== null &&
    JSON.stringify(unchecked.original) !== JSON.stringify(unchecked.candidate)
  )
    notes.push({ kind: "coverage-changed" });

  const blocking = new Set(["not-resolved", "check-skipped", "check-truncated", "rules-differ"]);
  const compared = notes.every((n) => !blocking.has(n.kind) && !(n.kind === "unpairable" && n.cause !== "no-element"));
  let items = { new: null, fixed: null, unchanged: null };
  if (compared) {
    items = {
      new: report.diagnostics.broke.map((d) => itemOf("candidate", d)),
      fixed: report.diagnostics.healed.map((d) => itemOf("original", d)),
      unchanged: { count: report.diagnostics.unchanged_count },
    };
    for (const i of [...items.new, ...items.fixed])
      if (i.object === null)
        notes.push({ kind: "unpairable", cause: "no-element", draft: i.draft, code: i.code, level: i.level });
  }
  // One note per distinct finding: a diagnostic listed twice gives the same note twice.
  const distinct = [...new Map(notes.map((n) => [JSON.stringify(n), n])).values()];
  return { compared, ...items, unchecked, notes: distinct, raw };
}

/** How the list names one entry: its code, the object, and the storey on a multi-storey plan. */
function where(i) {
  return `${i.code}${i.object === null ? " (no object)" : ` at ${i.object}`}${i.level === null ? "" : ` on level ${i.level}`}`;
}

/** The list as lines for the editor, in English: the entries, the count, what is unchecked, and the notes. */
export function presentDiagnostics(list) {
  const lines = [];
  if (!list.compared) {
    const n = (r) => r.compile.length + (r.check.diagnostics?.length ?? 0);
    lines.push(
      `not compared; kept as returned: original ${n(list.raw.original)} diagnostics, candidate ${n(list.raw.candidate)}`,
    );
  } else {
    for (const i of list.new) lines.push(`new in the candidate: ${where(i)}`);
    for (const i of list.fixed) lines.push(`fixed, was in the original: ${where(i)}`);
    lines.push(`unchanged: ${list.unchanged.count}`);
  }
  for (const draft of ["original", "candidate"]) {
    const u = list.unchecked[draft];
    if (u === null) {
      lines.push(`unchecked in the ${draft}: unknown (no coverage)`);
      continue;
    }
    for (const f of u.families)
      lines.push(
        `unchecked in the ${draft}: ${f.family} ${f.status} (${f.skipped
          .map((s) => `${s.reason}${s.rooms ? `: ${s.rooms.join(", ")}` : ""}`)
          .join("; ")})`,
      );
    if (u.unclassifiedRooms.length > 0)
      lines.push(`unchecked in the ${draft}: no use for ${u.unclassifiedRooms.map((r) => r.id).join(", ")}`);
  }
  for (const n of list.notes) {
    const what = [
      n.code ?? "",
      n.span ? `at ${n.span.start}-${n.span.end}` : "",
      n.level === null || n.level === undefined ? "" : `on level ${n.level}`,
      n.count ? `x${n.count}` : "",
      n.ids ? `(${n.ids.join(", ")})` : "",
      n.kind === "check-truncated" ? `(${n.cause}${n.family ? ` ${n.family}` : ""})` : "",
      n.kind === "rules-differ" ? `original ${n.original}, candidate ${n.candidate}, impact ${n.impact}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    const cause = n.kind === "unpairable" ? ` (${n.cause})` : "";
    lines.push(`note: ${n.kind}${cause}${n.draft ? ` in the ${n.draft}` : ""}${what ? `: ${what}` : ""}`);
  }
  // Each kind's explanation once, after the notes that name it.
  for (const kind of new Set(list.notes.map((n) => n.kind))) lines.push(`why ${kind}: ${NOTES[kind]}`);
  for (const cause of new Set(list.notes.filter((n) => n.kind === "unpairable").map((n) => n.cause)))
    lines.push(`why ${cause}: ${UNPAIRABLE_CAUSES[cause]}`);
  return lines;
}
