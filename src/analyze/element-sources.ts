/**
 * `describe(src, { sources: true })`, `describe --sources` (card RM9.1033): where each element is written. Opt-in; a
 * summary that does not ask for it is unchanged by a byte.
 *
 * A row names the text that wrote its element: a UTF-16 `span`, and the `file` it is measured in when that text came
 * in through an `import` (absent: the source given). What the span covers is `written_as`:
 *
 * - `statement`: the element's own statement. In a loop or a component it is the one statement there, and the row
 *   says `repeats`: changing the text changes every element it makes. A `walls from rooms` statement and a `place`
 *   say it the same way, so a `place` inside a component that is itself placed twice does.
 * - `strip`: the room's line of a `strip`.
 * - `open-between`: the clause of `walls from rooms` that makes the opening.
 * - `unknown`: no statement of the element's kind stands where it says, so there is no span. Never a guess.
 *
 * A wall `walls from rooms` derived is in `derived_walls[]`, with the span of that whole statement, and a placed
 * instance in `instances[]`, with the span of its `place`.
 *
 * Read after the resolve through the provenance index of the linked plan (`placement-written.ts`), by span AND file, so
 * offsets of one file are never looked up in another. One meter for all storeys (`MAX_EVAL_STEPS`): the index, one step
 * per statement, then one per row and per character of its `file`, before the row is made. A row that does not fit
 * keeps its `id` and `kind` and says `omitted: "budget"`.
 */
import { noteAnalysisSteps } from "../analysis-steps.js";
import type { Statement } from "../ast.js";
import type { Span } from "../diagnostics.js";
import { tryChargeSteps, withStepMeter } from "../expr.js";
import { refSpanOf } from "../id-spans.js";
import type { ResolvedElement, ResolvedPlan, RWallsFromRooms } from "../ir.js";
import { instancePlacesOf } from "../ir/side-table-reads.js";
import type { ProvenanceIndex, ProvenanceSpent } from "./placement-written.js";

/** A range of source text, and the file it is in. */
export interface SourceRange {
  /** UTF-16 offsets into `file`, or into the source given: `source.slice(start, end)` is the text. */
  span?: { start: number; end: number };
  /** The imported file, named as a diagnostic names it. Absent: the source given. */
  file?: string;
  /** The statement stands in a loop or a component, so the same text can make other elements too. */
  repeats?: true;
  /** No range was read: the fact's step budget is spent. */
  omitted?: "budget";
}

/** Where one element is written. */
export interface ElementSource extends SourceRange {
  id: string;
  kind: string;
  /** What `span` covers (the module header). Absent only when `omitted`. */
  written_as?: "statement" | "strip" | "open-between" | "unknown";
  /** A door, window or opening, and a piece of furniture placed by `at`, `in` or `against <room>.<edge>`: the clause that places it
   *  (`at (x,y)`, `on w1 at 900`, `in bath anchor top flush`), in the same file as `span`. Absent on a piece
   *  placed `against wall` or drawn with `polygon`. */
  placement?: { start: number; end: number };
}

/** `describe().sources`: present only when requested (`sources: true`). */
export interface ElementSources {
  /** Present only when a row below has it, or nothing was read. */
  omitted?: "budget";
  /** Every element of the storey but the `walls from rooms` statement itself, by id. */
  elements: ElementSource[];
  /** Every wall `walls from rooms` derived on the storey, by the name `derived_walls[]` gives it. */
  derived_walls: ({ name: string } & SourceRange)[];
  /** The storey's placed instances, each with its `place` statement; present only when there is one. */
  instances?: ({ name: string } & SourceRange)[];
}

const range = (s: Span): { start: number; end: number } => ({ start: s.start, end: s.end });

/** The clause that places an opening or a piece, where the parser kept its span. */
function placementOf(s: Statement): Span | undefined {
  switch (s.kind) {
    case "door":
    case "window":
    case "opening":
      return s.attach?.span ?? ("between" in s ? s.between?.span : undefined) ?? refSpanOf(s, "atClause");
    case "furniture":
      return s.againstEdge?.span ?? refSpanOf(s, "placement");
    default:
      return undefined;
  }
}

/** The `sources` fact of one storey. `spent` is shared by the storeys of a plan, in level order. */
export function elementSources(ir: ResolvedPlan, index: ProvenanceIndex, spent: ProvenanceSpent): ElementSources {
  const run = withStepMeter(spent.steps, () => {
    spent.indexed ??= !index.over && tryChargeSteps(index.cost) ? "paid" : "refused";
    return spent.indexed === "paid" ? readSources(ir, index) : undefined;
  });
  noteAnalysisSteps(run.used - spent.steps);
  spent.steps = run.used;
  return ("value" in run ? run.value : undefined) ?? { omitted: "budget", elements: [], derived_walls: [] };
}

function readSources(ir: ResolvedPlan, index: ProvenanceIndex): ElementSources {
  let omitted = false;
  /** `span` in `file`, paid for before it is made. */
  const at = (span: Span | undefined, file: string | undefined): SourceRange => {
    if (!tryChargeSteps(1 + (file?.length ?? 0))) {
      omitted = true;
      return { omitted: "budget" };
    }
    return span ? { span: range(span), ...(file !== undefined ? { file } : {}) } : {};
  };
  const repeated = (site: { plain: boolean } | undefined): { repeats?: true } =>
    site && !site.plain ? { repeats: true } : {};
  /** A whole statement: its span, and whether it can make others. */
  const statementAt = (span: Span | undefined, file: string | undefined): SourceRange => {
    const where = at(span, file);
    return where.omitted ? where : { ...where, ...repeated(index.site(span, file)) };
  };
  const elements: ElementSource[] = [];
  const derived_walls: ElementSources["derived_walls"] = [];
  for (const e of ir.elements as ResolvedElement[]) {
    if (e.kind === "walls") {
      // A derived wall carries no file of its own: its statement does.
      for (const w of (e as RWallsFromRooms)._derivedWalls)
        if (w.status !== "demolish") derived_walls.push({ name: w.id, ...statementAt(e.span, e._file) });
      continue;
    }
    const site = index.site(e.span, e._file);
    const as = !site
      ? "unknown"
      : site.pair
        ? "open-between"
        : site.strip
          ? "strip"
          : site.stmt.kind === e.kind
            ? "statement"
            : "unknown";
    const where = at(as === "unknown" ? undefined : e.span, e._file);
    const placement = site && as === "statement" ? placementOf(site.stmt) : undefined;
    elements.push({
      id: e.id,
      kind: e.kind,
      ...where,
      ...(where.omitted
        ? {}
        : {
            written_as: as,
            ...(as !== "unknown" ? repeated(site) : {}),
            ...(placement ? { placement: range(placement) } : {}),
          }),
    });
  }
  elements.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
  derived_walls.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const places = instancePlacesOf(ir);
  const instances = (ir.instances ?? []).map((i) => {
    const p = places.get(i.name);
    return { name: i.name, ...statementAt(p?.span, p?.file) };
  });
  return {
    ...(omitted ? { omitted: "budget" as const } : {}),
    elements,
    derived_walls,
    ...(instances.length > 0 ? { instances } : {}),
  };
}
