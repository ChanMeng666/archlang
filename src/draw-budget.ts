/**
 * The drawing budget: before `toScene()` runs, the primitives a plan will draw are estimated
 * over EVERY storey (a multi-storey compile holds all its pages at once), and a plan past
 * {@link MAX_DRAW_UNITS} is one `E_DRAWING_LIMIT` instead of a drawing that exhausts memory.
 *
 * The estimate is a tight UPPER bound, kind by kind. Each element contributes its kind's
 * `ElementDef.drawCost` (an upper bound on what its `render()` emits: a room 3 (4 with a floor finish, and 2 more, a leader's line and dot, when it is named and
 * its label is not pinned), a door 5, a
 * run its treads, a fixture its own glyph, counted) plus one unit per point its `bounds()`
 * reports (the vertices a polygon or a wall path carries, which the primitive count alone
 * does not see). Each storey adds what the plan-wide passes draw: the `dims auto` chains
 * (counted by the same `synthDims` the drawing calls), the `axes` bubbles, the lot line and
 * the margin tables. A kind with no `drawCost` (a plugin's) is estimated at
 * {@link DEFAULT_DRAW_COST}. `test/drawing-budget.test.ts` holds the estimate at or above what
 * is drawn for every kind, every fixture category and every corpus plan, and at most 4.25 times
 * it over the corpus, so it can neither undercount nor drift loose. It was four until card AL3b
 * charged each named room whose label is not pinned the line and dot of a leader, which it draws
 * only when its label is led off its floor; the owner approved 4.25 on 2026-11-19. A looser
 * over-estimate never lets a drawing past the budget: it only refuses a plan earlier.
 *
 * Only `compile()` draws, so only `compile()` checks it (`src/pipeline.ts`); `describe()` and
 * `lint()` draw nothing and are unaffected.
 */

import type { Diagnostic, Span } from "./diagnostics.js";
import {
  drawnView,
  type RFurniture,
  type ROutdoor,
  type RRoom,
  type ResolvedElement,
  type ResolvedPlan,
} from "./ir.js";
import type { Registry } from "./registry.js";
import { autoDimCount } from "./scene-build.js";
import {
  drawnLegend,
  legendEntries,
  MAX_NOTE_LINES,
  NOTE_LINE_CHARS,
  notesRefused,
  notesRowCount,
  outdoorSchedule,
  roomScheduleFromAreas,
} from "./sheet-tables.js";
import { openingCount, TAG_PRIMITIVES } from "./opening-schedule-hook.js";
import { siteBoundaryNodes } from "./site-boundary.js";
import { drawsCoreBand } from "./elements/wall-core-band.js";
import { levelChangeUnits } from "./floor-offset.js";
import { passageStepsUnits } from "./passage-steps.js";
import { netAreaWorkUnits } from "./analyze/net-area.js";
import { boardsLegendFields, floorMaterialsUsed, hatchedWalls, hatchesUsed } from "./hatches.js";
import { PLAIN_SHEET_TEXT } from "./sheet-text.js";
import { groundMaterialsUsed } from "./elements/outdoor.js";
import { DEFAULT_THEME } from "./theme.js";
import { renderSizes } from "./sheet.js";
import { fmt3 } from "./num-format.js";

/**
 * The estimate of an element whose kind declares no `drawCost` (a plugin's): at least what
 * any fixed-size glyph draws. The largest built-in one is a cabinet run, 67 primitives (64
 * divisions); `test/drawing-budget.test.ts` holds every fixture category within it.
 */
export const DEFAULT_DRAW_COST = 72;

/**
 * The most units a plan may be estimated at, over every storey.
 *
 * Derived from memory, not from a count. For each kind the heap a unit costs was measured
 * (Node 24, `compile()`, heap still held after a GC with the result alive, and heap before that
 * GC as the transient high-water mark) on the shapes densest per unit, each scaled to about
 * 300,000 units and run under a 512 MB heap cap:
 *
 * | shape at ~300,000 units                        | held   | before GC | SVG     |
 * | ---------------------------------------------- | ------ | --------- | ------- |
 * | 74,865 windows (15 storeys of 4,991 on a wall)  | 186 MB | 306 MB    | 37 MB   |
 * | 27,600 beds (6 storeys)                         | 176 MB | 222 MB    | 35 MB   |
 * | 4,225 cabinet runs of 64 divisions              | 134 MB | 330 MB    | 38 MB   |
 * | 262 fences of 19 long segments                  | 129 MB | 301 MB    | 31 MB   |
 * | 49,910 doors (10 storeys)                       | 112 MB | 200 MB    | 22 MB   |
 * | 37,440 dimensions (8 storeys)                   |  94 MB | 128 MB    | 23 MB   |
 * | 135 escalators at the tread cap                 |  86 MB | 255 MB    | 28 MB   |
 * | 42,840 rooms (9 storeys)                        |  44 MB | 104 MB    |  9 MB   |
 *
 * Every one completed under the 512 MB cap. The densest is 0.62 KB held per unit (windows) and
 * 1.1 KB before collection (cabinets), so 300,000 units hold under 0.2 GB and peak under
 * about 0.35 GB: the worst case stays under 0.5 GB with room for the drawing's own chrome.
 * A real building is far inside it: the 24-storey tower of 200 flats a floor with a wall and a
 * door each is 117,720 units (29,352 primitives drawn; 108,120 before card AL3b charged each named,
 * unpinned room a leader's line and dot), the corpus's largest plan a few
 * thousand.
 */
export const MAX_DRAW_UNITS = 300_000;

/** What a drawing's estimate leaves of {@link MAX_DRAW_UNITS}, for an overlay whose strokes only the drawn page decides. */
export interface DrawRoom {
  units: number;
}

/** One element's drawing estimate: its kind's `drawCost` plus one unit per `bounds()` point. */
export function drawUnits(el: ResolvedElement, registry: Registry): number {
  const def = registry.byKind.get(el.kind);
  if (!def) return DEFAULT_DRAW_COST;
  return (def.drawCost ? def.drawCost(el) : DEFAULT_DRAW_COST) + def.bounds(el).length;
}

/** The primitives each `axes` position draws (`axesNodes`: the line, the bubble, the letter). */
const AXIS_PRIMITIVES = 3;

/**
 * What one storey's plan-wide passes draw, beyond its elements: the `dims auto` chains (each a
 * `dim`, estimated as the `dim` kind is), the axis bubbles, the lot line and the margin
 * tables (`sheet-tables.ts`: a flat schedule is 11 + 4 per room, a grouped one adds 7 per
 * zone; a legend row is a rule, a swatch and a name, a zone colour's row among them, a fixture's swatch its glyph; the
 * opening tags and their schedule; the OUTDOOR SCHEDULE; the NOTES).
 */
export function storeyPassUnits(plan: ResolvedPlan, registry: Registry): number {
  // The storey as drawn: a `status demolish` wall (B3a) is drawn, so it is charged.
  const ir = drawnView(plan);
  let n = 0;
  const dims = autoDimCount(plan);
  if (dims > 0) {
    const dimDef = registry.byKind.get("dim");
    n += dims * ((dimDef?.drawCost?.({ kind: "dim", id: "" } as ResolvedElement) ?? DEFAULT_DRAW_COST) + 2);
  }
  n += AXIS_PRIMITIVES * (ir.axes?.length ?? 0);
  if (ir.siteBoundary) {
    n += siteBoundaryNodes(ir.siteBoundary, DEFAULT_THEME, renderSizes(ir.sheet, 1000, 1000, 1)).length;
    n += ir.siteBoundary.length;
  }
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  if (ir.schedule) {
    // Rows only (no walls passed, so no net area is measured here), then the net-area work
    // the drawn table will do, charged as a count BEFORE any of it runs.
    const s = roomScheduleFromAreas(rooms, ir.zones, new Map());
    n += 16 + 5 * s.rows.length + 9 * s.groups.length;
    n += netAreaWorkUnits(rooms, ir.walls);
  }
  if (ir.legend) {
    const outdoors = ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");
    const furniture = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
    // `toScene`'s inputs (B3b): the hatched standing walls' materials, the `demolished` row and
    // the `new` row (SR7.32).
    const standing = ir.walls.filter((w) => w.status !== "demolish");
    const hatched = hatchedWalls(standing);
    // A plain `legend` lists no fixture and, with nothing to list, draws no table (SR7.34).
    const all = ir.legendAll === true;
    const entries = drawnLegend(
      legendEntries(
        hatchesUsed(
          hatched,
          groundMaterialsUsed(outdoors),
          floorMaterialsUsed(ir.elements.filter((e): e is RRoom => e.kind === "room")),
        ),
        furniture,
        standing.length < ir.walls.length,
        ir.elements,
        PLAIN_SHEET_TEXT,
        hatched.length < standing.length,
        all,
        boardsLegendFields(ir.elements.filter((e): e is RRoom => e.kind === "room")),
        drawsCoreBand(ir.walls),
        ir._zoneFills?.rows,
      ),
      all,
    );
    if (entries) n += 4;
    for (const e of entries ?? []) n += e.kind === "fixture" || e.kind === "opening" ? 4 + DEFAULT_DRAW_COST : 5;
  }
  if (ir.openingSchedule) {
    // A tag per door/window (`TAG_PRIMITIVES`), and the table: 13 + 6 per row.
    const openings = openingCount(ir.elements);
    n += TAG_PRIMITIVES * openings + 13 + 6 * openings;
  }
  if (ir.outdoorSchedule) {
    // The OUTDOOR SCHEDULE (`blockTableNodes`): 15 + 4 per row + 7 per zone group.
    const s = outdoorSchedule(ir.elements, ir.zones);
    n += 15 + 4 * s.rows.length + 7 * s.groups.length;
  }
  // Fixture table: 3 caption/frame + 8 headings/rules + 3 body rules + 4 total, then
  // four cells and at most one separator per row.
  if (ir.fixtureTable) n += 18 + 5 * ir.fixtureTable.rows.length;
  // The NOTES table: frame, caption and rule, then a number and a text per drawn line.
  if (ir.notes) n += 3 + 2 * notesRowCount(ir.notes);
  n += levelChangeUnits(ir);
  n += passageStepsUnits(ir);
  return n;
}

/**
 * `E_DRAWING_LIMIT` when the storeys, summed in drawing order (ascending storeys; each one's
 * elements in order, then its plan-wide passes), are estimated past {@link MAX_DRAW_UNITS}:
 * at the element whose estimate crosses it (tagged with its storey's level), or at the plan
 * header when a plan-wide pass crosses it. `overlay`, last, is what an opt-in overlay draws over
 * every storey (`compileUncached`'s headroom lines), at the plan header too. Undefined within the
 * budget, and `room`, when given, then holds what is left of it.
 */
export function drawBudgetDiagnostic(
  storeys: readonly { ir: ResolvedPlan; level?: number }[],
  registry: Registry,
  headerSpan: Span | undefined,
  overlay = 0,
  room?: DrawRoom,
): Diagnostic | undefined {
  // The NOTES table's own bound, checked first: its width is fixed and each note wraps to it,
  // so authored text grows it only downward — and that is capped here, so a pasted essay is
  // refused rather than drawn as a page metres tall. Plan-level, so one check covers every page.
  const notes = storeys[0]?.ir.notes;
  if (notes && notesRefused(notes)) {
    return {
      severity: "error",
      message:
        `The \`notes\` wrap to more than ${MAX_NOTE_LINES} lines of ${NOTE_LINE_CHARS} characters (Latin; about 35 Chinese), the most a ` +
        "sheet may draw; shorten them, or keep the long text in a separate document and reference it in one note",
      code: "E_DRAWING_LIMIT",
      ...(headerSpan ? { span: headerSpan } : {}),
    };
  }
  let total = 0;
  let over: { el?: ResolvedElement; level?: number; overlay?: true } | undefined;
  for (const s of storeys) {
    for (const el of drawnView(s.ir).elements) {
      total += drawUnits(el, registry);
      if (over === undefined && total > MAX_DRAW_UNITS) over = { el, level: s.level };
    }
    total += storeyPassUnits(s.ir, registry);
    if (over === undefined && total > MAX_DRAW_UNITS) over = { level: s.level };
  }
  total += overlay;
  if (room) room.units = MAX_DRAW_UNITS - total;
  if (over === undefined && total > MAX_DRAW_UNITS) over = { overlay: true };
  if (over === undefined) return undefined;
  const { el, level } = over;
  const span = el ? (el as { span?: Span }).span : headerSpan;
  const at = el
    ? `${el.kind} "${el.id}"`
    : over.overlay
      ? "the overlay"
      : "the plan-wide annotation (dims, axes, tables)";
  return {
    severity: "error",
    message:
      `The drawing is estimated at ${fmt3(total)} primitives, past the budget of ${MAX_DRAW_UNITS} a plan may draw ` +
      `(crossed at ${at}); a drawing this large would exhaust memory — split it into separate plans, ` +
      "or draw fewer or shorter runs",
    code: "E_DRAWING_LIMIT",
    ...(span ? { span } : {}),
    ...(el?._file ? { file: el._file } : {}),
    ...(level !== undefined ? { level } : {}),
  };
}
