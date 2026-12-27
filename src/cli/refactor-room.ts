/**
 * `fix --refactor relative-room:<id>` (AF16). Only the CLI proposes this edit. AF17 owns
 * the clause and its exact span. Its hints choose one reference, so a writer also has to
 * check for a second one. The proof below allows exactly three changes in the default
 * summary, and no movement of diagnostic spans, even by the length of the edit.
 */
import type { AnalyzeOptions } from "../analyze.js";
import { indexStatements } from "../analyze/depends.js";
import { indexProvenance, type ProvenanceIndex, provenanceFacts } from "../analyze/placement-written.js";
import { AXIS_ALIGNS, REL_DIR_AXIS, REL_DIRS } from "../ast.js";
import { compileUncached } from "../compile-uncached.js";
import { describe } from "../describe-full.js";
import type { SceneSummary } from "../describe/types.js";
import { offsetToLineCol } from "../diagnostics.js";
import { chargeSteps, withStepMeter } from "../expr.js";
import { MODULE_CAP_BYTES, utf8ByteLength } from "../input-limit.js";
import type { ResolvedPlan, RRoom } from "../ir.js";
import { isLexWord } from "../lex-word.js";
import { lint } from "../lint.js";
import {
  drawingDifference,
  firstDifference,
  parseRefactor,
  type RefactorDifference,
  type RefactorDone,
  type RefactorEdit,
  type RefactorRefusal,
  refuse,
} from "../refactor.js";
import { relativeAt } from "../rel-place.js";
import { resolvePlan } from "../resolve-full.js";

type RoomDone = Omit<RefactorDone, "kind"> & { kind: "relative-room" };

export function parseFixRefactor(spec: string) {
  const kind = "relative-room";
  if (spec !== kind && !spec.startsWith(`${kind}:`)) return parseRefactor(spec);
  const name = spec.slice(kind.length + 1);
  if (name.length > MODULE_CAP_BYTES || !isLexWord(name))
    return { error: "relative-room needs one room id, e.g. relative-room:kitchen" };
  return { kind, name } as const;
}

/** One target only. As in AF17, a reference must be a named rectangle in scope before
 * the target. Test distinct rooms, not alignments (equal heights can give all three). */
function anotherReference(ir: ResolvedPlan, index: ProvenanceIndex, room: RRoom, chosen: string): boolean {
  const branch = index.site(room.span, undefined)?.branch;
  for (const ref of ir.elements) {
    if (ref === room) break;
    if (
      ref.kind !== "room" ||
      ref.id === chosen ||
      !ref._idAuthored ||
      ref._instance !== undefined ||
      ref._file !== undefined ||
      ref.poly ||
      ref.circle ||
      ref.edges
    )
      continue;
    const site = index.site(ref.span, undefined);
    if (!site?.plain || site.stmt.kind !== "room" || (site.branch !== 0 && site.branch !== branch)) continue;
    for (const dir of REL_DIRS)
      for (const align of AXIS_ALIGNS[REL_DIR_AXIS[dir]]) {
        const at = relativeAt(dir, ref, room.size, 0, align);
        if (at.x === room.at.x && at.y === room.at.y) return true;
      }
  }
  return false;
}

function placement(source: string, name: string, opts: AnalyzeOptions): RefactorEdit | RefactorRefusal {
  const { ir, plan, levels } = resolvePlan(source, opts);
  if (!ir || !plan) return refuse("unsupported-shape", "could not resolve the room's placement");
  if (levels.length) return refuse("unsupported-shape", "relative-room does not edit plans with level blocks");
  const index = indexProvenance(plan, indexStatements(plan, opts.plugins), source);
  const facts = provenanceFacts(ir, index);
  if (facts.omitted) return refuse("too-large", "the placement facts are incomplete (step budget)");
  chargeSteps(facts.elements.length + (facts.hints?.length ?? 0) + ir.elements.length * 14);
  const row = facts.elements.find((e) => e.kind === "room" && e.id === name);
  if (!row) return refuse("unknown-name", "no room has that id in the resolved plan");
  if (row.instance || row.component || row.file || row.loops)
    return refuse("not-top-level", "a room in a component, placed instance, import or loop cannot be rewritten");
  if (row.how !== "literal") return refuse("unsupported-shape", "the room needs two literal coordinates in at (x,y)");
  const hint = facts.hints?.find((h) => h.id === name);
  if (!hint)
    return refuse("no-place", "no exact gap-free alignment with an earlier named rectangle was proved for this room");
  const room = ir.elements.find((e): e is RRoom => e.kind === "room" && e.id === name);
  if (!room || anotherReference(ir, index, room, hint.to))
    return refuse("ambiguous-occurrences", "more than one reference room gives this placement");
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
  const i = elements.findIndex((e) => e.kind === "room" && e.id === name);
  const target = elements[i];
  if (!target || target.placement !== "absolute" || rooms.absolute < 1)
    return {
      surface: "describe",
      path: ".freedom.elements",
      before: target?.placement ?? "missing",
      after: "expected an absolute room",
    };
  chargeSteps(elements.length);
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

export function relativeRoom(
  source: string,
  name: string,
  opts: AnalyzeOptions = {},
  lossless = true,
): RoomDone | RefactorRefusal {
  if (!lossless) return refuse("unsupported-shape", "the source is not valid UTF-8, so rewriting would lose bytes");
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
    const summary = roomSummaryDifference(describe(source, opts), describe(candidate, opts), name);
    if (summary) return summary;
    const warnings = firstDifference(lint(source, opts), lint(candidate, opts));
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

/** One known line changed. Avoid a quadratic LCS over a file with up to a MiB of blank lines. */
export function roomDiff(source: string, edit: RefactorEdit, from: string, to: string): string {
  const { start, end, text } = edit;
  const { line } = offsetToLineCol(source, start);
  const lo = source.lastIndexOf("\n", start - 1) + 1;
  const next = source.indexOf("\n", end);
  const hi = next < 0 ? source.length : next;
  const was = source.slice(lo, hi);
  const now = source.slice(lo, start) + text + source.slice(end, hi);
  const eol = next < 0 ? "\n\\ No newline at end of file\n" : "\n";
  return `--- ${from}\n+++ ${to}\n@@ -${line},1 +${line},1 @@\n-${was}${eol}+${now}${eol}`;
}
