/**
 * `fix --refactor relative-room:<id>` (AF16). Only the CLI proposes this edit. AF17 owns
 * the clause and its exact span. Its hints choose one reference, so a writer also has to
 * check for a second eligible hint. Strip members and polygon references are outside
 * the hint set. The proof below allows exactly three changes in the default
 * summary, and no movement of diagnostic spans, even by the length of the edit. The step meter
 * pays for each row searched, copied or compared. Each AF17 reading has its own budget.
 */
import type { AnalyzeOptions } from "../analyze.js";
import { indexStatements } from "../analyze/depends.js";
import { indexProvenance, provenanceFacts } from "../analyze/placement-written.js";
import { compileUncached } from "../compile-uncached.js";
import { describe } from "../describe-full.js";
import type { SceneSummary } from "../describe/types.js";
import { offsetToLineCol, sourceLineBreak } from "../diagnostics.js";
import { chargeSteps, withoutStepMeter, withStepMeter } from "../expr.js";
import { MODULE_CAP_BYTES, utf8ByteLength } from "../input-limit.js";
import { isLexWord } from "../lex-word.js";
import { lint } from "../lint.js";
import {
  drawingDifference,
  firstDifference,
  parseLetRefactor,
  REFACTOR_FORMS,
  type RefactorDifference,
  type RefactorDone,
  type RefactorEdit,
  type RefactorRefusal,
  refuse,
} from "../refactor.js";
import { didYouMean, nearNames } from "../near-name.js";
import { resolvePlan } from "../resolve-full.js";
import { unifiedDiff } from "../unified-diff.js";

type RoomDone = Omit<RefactorDone, "kind"> & { kind: "relative-room" };

const FIX_FORMS = [...REFACTOR_FORMS, "relative-room:<id>"];

export function parseFixRefactor(spec: string) {
  const kind = "relative-room";
  if (spec !== kind && !spec.startsWith(`${kind}:`)) return parseLetRefactor(spec, FIX_FORMS);
  const name = spec.slice(kind.length + 1);
  if (name.length > MODULE_CAP_BYTES || !isLexWord(name))
    return { error: "relative-room needs one room id, e.g. relative-room:kitchen" };
  return { kind, name } as const;
}

function placement(source: string, name: string, opts: AnalyzeOptions): RefactorEdit | RefactorRefusal {
  const { ir, plan, levels } = withoutStepMeter(() => resolvePlan(source, opts));
  if (!ir || !plan) return refuse("unsupported-shape", "could not resolve the room's placement");
  if (levels.length) return refuse("unsupported-shape", "relative-room does not edit plans with level blocks");
  const index = indexProvenance(plan, indexStatements(plan, opts.plugins), source);
  const facts = provenanceFacts(ir, index);
  if (facts.omitted) return refuse("too-large", "the placement facts are incomplete (step budget)");
  chargeSteps(facts.elements.length + (facts.hints?.length ?? 0));
  const row = facts.elements.find((e) => e.kind === "room" && e.id === name);
  if (!row) {
    const near = didYouMean(
      nearNames(name, facts.elements, (e) =>
        e.kind === "room" && !e.instance && !/^room_\d+_*$/.test(e.id) ? [e.id] : [],
      ),
    );
    return refuse("unknown-name", `no room has that id in the resolved plan${near ? ` (${near})` : ""}`);
  }
  if (row.instance || row.component || row.file || row.loops)
    return refuse("not-top-level", "a room in a component, placed instance, import or loop cannot be rewritten");
  if (row.how !== "literal") return refuse("unsupported-shape", "the room needs two literal coordinates in at (x,y)");
  const hint = facts.hints?.find((h) => h.id === name);
  if (!hint)
    return refuse("no-place", "no gap-free provenance hint uses an earlier named rectangular room for this placement");
  // Ask AF17 once more with only the chosen statement hidden. Leave the resolved
  // rooms and their reference chains intact: a neighbour depending on this room is
  // not an alternative, nor is a different alignment against the same room.
  const others = provenanceFacts(ir, {
    ...index,
    site(span, file) {
      const site = index.site(span, file);
      return site?.plain && site.stmt.kind === "room" && site.stmt.id === hint.to ? undefined : site;
    },
  });
  if (others.omitted) return refuse("too-large", "could not rule out other placements within the step budget");
  chargeSteps(others.hints?.length ?? 0);
  if (others.hints?.some((h) => h.id === name))
    return refuse("ambiguous-occurrences", "more than one reference room qualifies for a provenance hint here");
  const [start, end] = hint.replaces;
  if (/[\r\n#]/.test(source.slice(start, end)))
    return refuse("comment-inside", "the coordinate clause contains a comment or line break that must be kept");
  return { start, end, text: hint.write };
}

/** Compare against a copy of the original with only the required transitions applied.
 * All keys, array positions, ids, other placements and spans must still compare in order. */
export function roomSummaryDifference(
  before: SceneSummary,
  after: SceneSummary,
  name: string,
): RefactorDifference | undefined {
  const { rooms, elements } = before.freedom;
  chargeSteps(elements.length * 2); // The search and the copy below.
  const i = elements.findIndex((e) => e.kind === "room" && e.id === name);
  const target = elements[i];
  if (target?.placement !== "absolute" || rooms.absolute < 1)
    return {
      surface: "describe",
      path: ".freedom.elements",
      before: target?.placement ?? "missing",
      after: "expected an absolute room",
    };
  const expected = elements.slice();
  expected[i] = { ...target, placement: "relational" };
  const freedom = {
    ...before.freedom,
    rooms: { ...rooms, absolute: rooms.absolute - 1, relational: rooms.relational + 1 },
    elements: expected,
  };
  const d = firstDifference({ ...before, freedom }, after);
  return d && { surface: "describe", ...d };
}

export function relativeRoom(source: string, name: string, opts: AnalyzeOptions = {}): RoomDone | RefactorRefusal {
  const bytes = utf8ByteLength(source);
  if (bytes > MODULE_CAP_BYTES) return refuse("too-large", `the plan is over ${MODULE_CAP_BYTES} bytes`);
  const original = compileUncached(source, opts);
  if (original.errors.length)
    return refuse("compile-error", "the plan does not compile", {
      side: "before",
      diagnostics: original.diagnostics.filter((d) => d.severity === "error"),
    });
  const proposal = withStepMeter(0, () => placement(source, name, opts));
  if (!("value" in proposal)) return refuse("too-large", "the placement check reached its step budget");
  const edit = proposal.value;
  if ("ok" in edit) return edit;
  const { start, end, text } = edit;
  if (bytes - utf8ByteLength(source.slice(start, end)) + utf8ByteLength(text) > MODULE_CAP_BYTES)
    return refuse("too-large", `the rewritten plan would be over ${MODULE_CAP_BYTES} bytes`);
  const candidate = source.slice(0, start) + text + source.slice(end);
  const twin = compileUncached(candidate, opts);
  if (twin.errors.length)
    return refuse("compile-error", "the rewritten plan does not compile", {
      side: "after",
      diagnostics: twin.diagnostics.filter((d) => d.severity === "error"),
    });

  const proof = withStepMeter(proposal.used, (): RefactorDifference | undefined => {
    const drawing = drawingDifference(original, twin);
    if (drawing) return drawing;
    const summary = roomSummaryDifference(
      withoutStepMeter(() => describe(source, opts)),
      withoutStepMeter(() => describe(candidate, opts)),
      name,
    );
    if (summary) return summary;
    const warnings = firstDifference(
      withoutStepMeter(() => lint(source, opts)),
      withoutStepMeter(() => lint(candidate, opts)),
    );
    if (warnings) return { surface: "lint", ...warnings };
    const diagnostics = firstDifference(original.diagnostics, twin.diagnostics);
    return diagnostics && { surface: "diagnostics", ...diagnostics };
  });
  if (!("value" in proof)) return refuse("too-large", "the comparison reached its step budget");
  const difference = proof.value;
  if (difference)
    return refuse(
      "output-differs",
      `${difference.surface} differs at ${difference.path} (${difference.before} → ${difference.after})`,
      { difference },
    );
  return { ok: true, kind: "relative-room", name, source: candidate, edits: [edit], replaced: 1, pages: 1 };
}

/** One known line changed. Give git apply the same three context lines as unifiedDiff.
 * Scan back at most four line boundaries and print at most seven source lines (1 MiB cap). */
export function roomDiff(source: string, edit: RefactorEdit, from: string, to: string): string {
  const { start, end, text } = edit;
  // Unified diff counts LF, so a CR-only plan is one patch line on each side (a 1x1 LCS).
  if (sourceLineBreak(source) === "\r")
    return unifiedDiff(source, source.slice(0, start) + text + source.slice(end), from, to);
  const { line } = offsetToLineCol(source, start);
  const first = Math.max(1, line - 3);
  let prev = start;
  for (let n = line; n >= first; n--) prev = prev > 0 ? source.lastIndexOf("\n", prev - 1) : -1;
  let lo = prev + 1;
  let hunk = "";
  let count = 0;
  for (let n = first; n <= line + 3 && lo < source.length; n++) {
    const next = source.indexOf("\n", lo);
    const hi = next < 0 ? source.length : next;
    const was = source.slice(lo, hi);
    const eol = next < 0 ? "\n\\ No newline at end of file\n" : "\n";
    if (n === line) {
      const now = source.slice(lo, start) + text + source.slice(end, hi);
      hunk += `-${was}${eol}+${now}${eol}`;
    } else hunk += ` ${was}${eol}`;
    count++;
    lo = hi + 1;
  }
  return `--- ${from}\n+++ ${to}\n@@ -${first},${count} +${first},${count} @@\n${hunk}`;
}
