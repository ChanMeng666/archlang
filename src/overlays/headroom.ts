/**
 * The opt-in headroom lines (card RM9.74, owner rulings RM-D188, RM-D241, RM-D242):
 * `compile(src, { overlays: ["headroom"] })` draws, on each storey's page, the boundaries between
 * clear-height bands under a declared roof lining, each a thin dashed line labelled with its height
 * ("1.00 m", "2.00 m"), on the CAD layer {@link HEADROOM_LAYER}. They are the lines
 * `describe(src, { facts: ["headroom"] })` reports: the one measurement {@link measureHeadroom} with
 * the same storey caps ({@link headroomCaps}), so a roof edit moves the line and the number together.
 *
 * Where a roof of a storey below is carried up to a room (`src/analyze/carried-roof.ts`) and meets its floor,
 * that line is drawn too: the 0.00 m line, solid, since it is the edge of the space, its label on the side
 * with headroom. Under such a roof's outer surface, no lining being declared there, it is the only one: the
 * 1.00 m and 2.00 m lines are measured from finished surfaces (RM-D188).
 *
 * The ridge of a `ridge x|y` roof is drawn with them: the line its two planes share, in the roof's own
 * pen on `A-ROOF`, as an `edges` roof draws its hips without the option. It is a fact of the declared heights, so it
 * waits for the same opt-in (RM-D188), lining or no lining; no headroom label stands across it. On a storey above
 * that the roof is carried up to, it is drawn too, over the rooms read under that roof.
 *
 * Only the headroom lines, their labels and the ridges are drawn; nothing else moves. They are appended after every node
 * of a storey's Scene, once its page is laid out, so the page, the chrome and every other label stand
 * where they stood (the opt-in overlay discipline of ADR 0008), and the Scene `lint()` reads is offered
 * before they are drawn. `describe()` and `lint()` never learn the option.
 *
 * The pen tells the two heights apart without their labels, and both from the eaves outline
 * (`src/elements/roof.ts`: `thin`, long dashes `dashed`, `annotationMuted`): `extraThin` in
 * `annotation`, a 1.00 m line chain-dashed (`center`, long and short), a 2.00 m line short-dashed
 * (`hidden`). A label reads along its line, beside it as a shown route's label does (`labelPrim`,
 * `src/elements/route.ts`), at the first of six places that stays inside its room and clear of every
 * wall band, every text already on the page, every furniture and fixture symbol, every other headroom
 * line, every ridge and every label placed before it; a line with no such place, or too short to hold its label,
 * is drawn without one.
 *
 * A room the measurement leaves out (a curved wall, overlapping linings, a figure out of range, the
 * step budget; a curved room or a spent budget only where a lining or a carried roof reaches it; a roof with no
 * planes that keeps a lower roof from it, the statement named in a note) is drawn
 * without lines, and one under a carried roof's outer surface without its 1.00 m and 2.00 m lines; each is
 * named by one `W_HEADROOM_NOT_DRAWN` (RM-D242). A room with no lining is named only beside a room
 * measured under a lining on the same storey, and not where it is open to the sky. With the option off nothing here runs.
 *
 * Bounded: the lines are what the measurement's step meter allowed (`src/analyze/headroom.ts`); more
 * than {@link MAX_HEADROOM_LINES} over the plan is one `E_DRAWING_LIMIT` before anything is drawn,
 * and the strokes and labels (at most one each per line, and one initial stroke per ridge) join the drawing budget's estimate
 * (`drawBudgetDiagnostic`). Each label place tested is charged its reads against
 * {@link MAX_HEADROOM_LABEL_WORK} (shared out by storey) before it is tested, as are the obstacles
 * gathered first (each wall band piece, an arc's tessellation piece by piece, and each node on the
 * page); past it the storey's later lines are drawn unlabelled. Every drawn point lies inside a room, at most
 * 1 mm outside one (a 0.00 m line, drawn at its true place where the room stops that near it) or on a ridge
 * inside its roof's outline on its own storey, so inside the drawing's bounds and their margin.
 */

import type { Point } from "../ast.js";
import type { Diagnostic } from "../diagnostics.js";
import { chargeSteps, withStepMeter } from "../expr.js";
import { headroomCaps, measureHeadroom, type HeadroomMeasure, type HeadroomOmitted } from "../analyze/headroom.js";
import type { ResolvedPlan, RRoof, RRoom } from "../ir.js";
import { isOpenAir } from "../analyze/rooms.js";
import { ceilingOf } from "../ir/side-tables.js";
import { fmtMessage } from "../num-format.js";
import { roomRing } from "../geometry/room-ring.js";
import { pointInPolygon } from "../geometry/polygon.js";
import { curveCrossings, curvesOfLoop, lineBox, type Split } from "../analyze/net-area.js";
import { loopsContain, PointInterner, wallBand, type EdgeLoop } from "../geometry/band.js";
import { arcSteps } from "../geometry/arc.js";
import { roofLine, standingRoof } from "../elements/roof.js";
import { STAIR_LAYER } from "../elements/vertical-glyphs.js";
import { LABEL_CLEAR, labelPrim } from "../elements/route.js";
import { primBBox, wallBands } from "../label-placement.js";
import { segmentEntersRing } from "../label-fit.js";
import { boxesMeet, symbolExtent, textBox, type Box } from "../text-layout.js";
import { inkWidth } from "../text-metrics.js";
import { weightWidth, type LineType, type RenderSizes, type SceneNode } from "../scene.js";
import { sheetText } from "../sheet-text.js";
import { makeNaming, nameableOf, type Naming } from "../naming.js";
import { classifyLabelUses } from "../vocabulary.js";
import type { StoreyLayer } from "../pipeline.js";

/** The CAD layer of the lines and their labels: ceiling (`CLNG`), heights (`HGHT`). */
export const HEADROOM_LAYER = "A-CLNG-HGHT";

/** The most headroom line segments one plan may draw, over every storey. */
export const MAX_HEADROOM_LINES = 10_000;

/** The reads the label places may cost over one plan, shared out by storey. */
export const MAX_HEADROOM_LABEL_WORK = 1_000_000;

/**
 * The line type of a threshold's lines: chain (`center`) at 1.00 m, short dashes (`hidden`) at
 * 2.00 m and any other but 0, solid. The SVG and the PDF draw each by its name, the DXF names `CENTER`,
 * `HIDDEN` or `CONTINUOUS`.
 */
export const headroomLineType = (t: number): LineType => (t === 0 ? "continuous" : t === 1000 ? "center" : "hidden");

/** Why a left-out room has no lines, after "the headroom is not drawn in <room>: "; `roof-outline` names its statements. */
const WHY: Record<Exclude<HeadroomOmitted, "roof-outline">, string> = {
  "no-lining": "no finished roof lining covers it, so its headroom is unmeasured",
  "roof-not-carried": "a lower storey's roof reaches this floor, but only rectangular patches can be carried up",
  "curved-room": "it is round or has an arc edge, which the headroom is not measured over",
  "curved-wall": "a curved wall runs over it, which the headroom is not measured past",
  "overlapping-ceilings": "two roofs' linings cover the same floor in it",
  "out-of-range": "one of its figures falls outside the model range",
  budget: "the measurement ran out of its step budget before it",
};
const WHY_TWO_BELOW = "two roofs of a storey below cover the same floor in it";
const WHY_UNLINED =
  "the roof of a storey below covers it, but no lining of that roof rises above this floor, so only the line where the roof meets the floor can be drawn";

/** What gives a room under `roof`'s outer surface a lining, by what the roof declares. */
function liningHint(roof: RRoof): string {
  const lining = roof.surfaces!.filter((s) => s.kind === "ceiling");
  if (lining.length === 0)
    return "That roof declares no finished lining: where one runs on up past this floor, write its `ceiling <mm>` on the roof.";
  if (lining.some((s) => s.source === "flat"))
    return "Where the lining runs on up past this floor, end the lower storey's flat ceiling with `clear <mm>` on its `level` instead of the roof's `flat <mm>`.";
  return "The lining that roof declares ends below this floor: where the finished one runs on higher, correct the roof's `ceiling <mm>` or `slope <rise/run>`.";
}

const OUTLINE_HINT =
  "A roof with no planes says that its storey stands up through the roof below. Where that roof is this room's ceiling, take the outline out; where the outline is the storey's own roof, give it its planes and its `ceiling <mm>`.";

const NO_LINING_HINT =
  "If a roof covers the room, write `ceiling <mm>` on it; if none is drawn there, declare one. Otherwise treat its headroom as unmeasured.";

/** The storey's clear height is one figure for its flat ceiling: it never says that this ceiling covers the room. */
const flatHint = (clear: number): string =>
  `The storey's clear height is ${fmtMessage(clear)} mm: that is the room's headroom only where the storey's flat ceiling covers it.`;

/** A level height can cap bands but cannot supply them. A lining can give bands without a crossing.
 * Charge the storey's scan separately so drawing cannot spend any of the measurement's steps. */
function measuredUnderLining(rooms: readonly HeadroomMeasure[]): boolean {
  const scan = withStepMeter(0, () => {
    chargeSteps(rooms.length);
    return rooms.some((m) => m.bandsMm2 !== undefined && m.carried !== "unlined");
  });
  return "value" in scan && scan.value;
}

/** Why a `roof-outline` room has no lines: the outlines over it, by their spelling and storey, and the roofs they hide. */
function whyOutlined(m: HeadroomMeasure, i: number, levelAt: (storey: number) => number | undefined): string {
  const named = [
    ...new Set(
      m.outlines!.map(
        ({ roof, down }) =>
          `the \`roof ${roof._follows === undefined ? "polygon" : "overhang"}\` on level ${levelAt(i - down)}`,
      ),
    ),
  ];
  const below = [...new Set(m.hidden!.map((c) => levelAt(c.from)))];
  const several = m.hidden!.length > 1;
  // The verb agrees with the statements named: two outlines of one spelling on one storey are named once.
  const many = named.length > 1;
  return (
    `${named.join(" and ")} ${many ? "have" : "has"} no pitched face and ${many ? "stand" : "stands"} over it, ` +
    `so the ${several ? "roofs" : "roof"} of level ${below.join(" and ")} ${several ? "are" : "is"} not read as its ceiling`
  );
}

/** The draw {@link StoreyLayer} of `overlays: ["headroom"]`. */
export const headroomLayer: StoreyLayer = (storeys, span, spare) => {
  const irs = storeys.map((s) => s.ir);
  // Under a carried roof's outer surface the 1.00 m and 2.00 m lines are not a finished ceiling's: only 0 is drawn.
  const measured = measureHeadroom(irs, headroomCaps(irs)).map((rooms) =>
    rooms.map((m) => (m.carried === "unlined" && m.lines ? { ...m, lines: m.lines.filter((l) => l.t === 0) } : m)),
  );
  const count = measured.reduce((n, rooms) => rooms.reduce((m, r) => m + (r.lines?.length ?? 0), n), 0);
  if (count > MAX_HEADROOM_LINES)
    return {
      units: 0,
      diagnostics: [
        {
          severity: "error",
          message:
            `The headroom lines come to ${count} segments, past the ${MAX_HEADROOM_LINES} a plan may draw; ` +
            "split the building into separate plans, or compile it without the headroom overlay",
          code: "E_DRAWING_LIMIT",
          ...(span ? { span } : {}),
        },
      ],
    };
  const diagnostics: Diagnostic[] = [];
  measured.forEach((rooms, i) => {
    const ir = irs[i]!;
    const level = storeys.length > 1 ? storeys[i]!.level : undefined;
    const elements = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const hasLining = measuredUnderLining(rooms);
    const clear = ceilingOf(ir)?.clearHeight;
    let linings: Box[] | undefined;
    // A message never quotes an id (PS2.29): a labelled room by its label, an unlabelled one by the
    // phrase its storey gives it (`src/naming.ts`); the id rides the hint, the handle an agent edits by.
    let naming: Naming | undefined;
    const usesOf = (r: RRoom): readonly string[] =>
      r.uses && r.uses.length > 0 ? r.uses : classifyLabelUses(r.label ?? r.id).uses;
    const nameOf = (r: RRoom): string => {
      // `label ""` draws no name, so it names nothing here either (as `lint()` reads it).
      if (r.label) return `room "${r.label}"${level !== undefined ? ` on level ${level}` : ""}`;
      naming ??= makeNaming(
        elements.map((x) => nameableOf(x, usesOf(x))),
        level,
      );
      return naming.phrase(nameableOf(r, usesOf(r)));
    };
    rooms.forEach((m, k) => {
      const unlined = m.omitted === undefined && m.carried === "unlined";
      if (!unlined && m.omitted === undefined) return;
      const room = elements[k]!;
      // Nothing is missing where no measured neighbour sets the room apart, or where the sky is the ceiling.
      if (m.omitted === "no-lining" && (!hasLining || isOpenAir(room))) return;
      // A curved room, and a room past a spent budget, is read before its lining is: named only where
      // a lining reaches its box, or a carried roof it, so a plan's round room with no roof over it stays quiet.
      if (!m.carried && !m.notCarried && !m.possibleRoof && (m.omitted === "curved-room" || m.omitted === "budget")) {
        linings ??= ceilingBoxes(ir);
        const box = boxOf(roomRing(room));
        if (!linings.some((l) => boxesMeet(box, l))) return;
      }
      const outlined = m.omitted === "roof-outline";
      const related = (m.outlines ?? (m.notCarried ? [{ roof: m.notCarried }] : [])).flatMap(({ roof }) =>
        roof.span
          ? [
              {
                span: roof.span,
                message: outlined ? "this roof has no planes" : "this roof has a nonrectangular patch",
                ...(roof._file !== undefined ? { file: roof._file } : {}),
              },
            ]
          : [],
      );
      diagnostics.push({
        severity: "warning",
        message: `The headroom is not drawn in ${nameOf(room)}: ${
          unlined
            ? WHY_UNLINED
            : outlined
              ? whyOutlined(m, i, (s) => storeys[s]!.level)
              : m.carried && m.omitted === "overlapping-ceilings"
                ? WHY_TWO_BELOW
                : WHY[m.omitted as keyof typeof WHY]
        }`,
        code: "W_HEADROOM_NOT_DRAWN",
        hints: unlined
          ? [
              `The room is \`${m.id}\`; \`describe --facts headroom\` reports its bands under the roof's outer surface, with \`unlined: true\`.`,
              liningHint(m.under!.find((c) => c.unlined)!.roof),
            ]
          : [
              `The room is \`${m.id}\`; \`describe --facts headroom\` reports it with \`omitted: "${m.omitted}"\`.`,
              ...(outlined ? [OUTLINE_HINT] : []),
              ...(m.omitted === "no-lining" ? [NO_LINING_HINT, ...(clear !== undefined ? [flatHint(clear)] : [])] : []),
            ],
        ...(related.length > 0 ? { relatedSpans: related } : {}),
        // A room placed from an imported file: its span is in that file's bytes, so the file is named.
        ...(room.span ? { span: room.span } : {}),
        ...(room._file !== undefined ? { file: room._file } : {}),
        ...(level !== undefined ? { level } : {}),
      });
    });
  });
  const share = MAX_HEADROOM_LABEL_WORK / storeys.length;
  const ridges = irs.map((ir, i) => [
    ...ridgesOf(ir),
    ...carriedRidges(
      measured[i]!,
      ir.elements.filter((e): e is RRoom => e.kind === "room"),
    ),
  ]);
  return {
    // One stroke per ridge up front. Only the placed text can tell how many more pieces it needs.
    units: ridges.reduce((n, r) => n + r.length, 2 * count),
    diagnostics,
    draw: (i, scene) => {
      const ir = irs[i]!;
      const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
      const { theme, sizes } = scene;
      const text = sheetText(ir.sheetText?.entries);
      let left = share;
      const spend = (n: number): boolean => {
        left -= n;
        return left >= 0;
      };
      // Every line of the storey, which a label must not straddle.
      const all = [...measured[i]!.flatMap((m): { a: Point; b: Point }[] => m.lines ?? []), ...ridges[i]!];
      // A ridge needs the text even where there are no contours to label. Keep stair pieces
      // separate so a turning stair never masks the room inside its turn.
      let fixed: Box[] | undefined;
      let taken: Box[] | undefined;
      const lettering = () =>
        scene.nodes.flatMap((n) => (n.prim.t === "text" ? [textBox(n.prim, symbolExtent(n.prim).w).box] : []));
      const strokes: SceneNode[] = [];
      const limit = () => {
        if (spare)
          spare.error = {
            severity: "error",
            code: "E_DRAWING_LIMIT",
            message:
              "Breaking the ridges around labels exceeds the drawing budget; split the plan or omit the headroom overlay",
            ...(span ? { span } : {}),
          };
      };
      if (ridges[i]!.length) {
        if (!spend(scene.nodes.length * 2)) return limit();
        taken = lettering();
        const obstacles = taken.concat(
          scene.nodes.flatMap((n) =>
            n.layerName === STAIR_LAYER && n.prim.t === "polygon" ? [boxOf(n.prim.pts)] : [],
          ),
        );
        if (!spend(wallPieces(ir) + ir.walls.length)) return limit();
        const intern = new PointInterner();
        const bands = ir.walls.map((w) => ({ id: w.id, loops: wallBand(w, intern) }));
        const edges = bands.reduce((n, w) => w.loops.reduce((m, loop) => m + loop.length, n + 1), 0);
        for (const ridge of ridges[i]!) {
          // One crossing pass and at most two winding tests per band.
          if (!spend(edges * 3 + obstacles.length + 1)) return limit();
          const { a, b } = ridge;
          const horizontal = a.y === b.y;
          const axis = horizontal ? "x" : "y";
          const reverse = a[axis] > b[axis];
          const [loEnd, hiEnd] = reverse ? [b, a] : [a, b];
          const [begin, end] = ridgeEnds(loEnd, hiEnd, axis, ridge.follows, bands);
          let start = begin;
          if (start >= end) continue;
          const line = boxOf([
            { ...a, [axis]: start },
            { ...b, [axis]: end },
          ]);
          const gaps: [number, number][] = [];
          for (const box of obstacles) {
            if (boxesMeet(line, box)) gaps.push(horizontal ? [box.minX, box.maxX] : [box.minY, box.maxY]);
          }
          if (!spend(gaps.length * (2 + Math.ceil(Math.log2(gaps.length + 1))))) return limit();
          let first = true;
          for (const [lo, hi] of gaps.sort((p, q) => p[0] - q[0]).concat([[end, end]])) {
            if (lo > start) {
              if (!first && spare && --spare.remaining < 0) return limit();
              first = false;
              const p = { ...a, [axis]: start };
              const q = { ...b, [axis]: lo };
              strokes.push({
                ...roofLine({ t: "line", a: reverse ? q : p, b: reverse ? p : q }, theme, sizes),
                overlay: true,
              });
            }
            start = Math.max(start, hi);
          }
        }
      }
      const nodes: SceneNode[] = [];
      measured[i]!.forEach((m, k) => {
        if (!m.lines?.length) return;
        const ring = roomRing(rooms[k]!);
        // The storey's lines that reach the room, found once the room has a label to place.
        let near: { a: Point; b: Point }[] | undefined;
        for (const line of m.lines) {
          const { t, a, b, up } = line;
          const lineType = headroomLineType(t);
          nodes.push({
            layer: "annotations",
            layerName: HEADROOM_LAYER,
            prim: { t: "line", a: { ...a }, b: { ...b } },
            lineType,
            lineWeight: "extraThin",
            paint: {
              stroke: theme.annotation,
              width: weightWidth("extraThin", sizes),
              // The pair a backend that follows only `paint.dash` draws; `center` has four lengths and none.
              ...(lineType === "hidden" ? { dash: [sizes.thin * 3, sizes.thin * 3] as [number, number] } : {}),
            },
          });
          const value = `${text.num((t / 1000).toFixed(2))} m`;
          const ink = inkWidth(value, sizes.dimFont);
          if (!(Math.hypot(b.x - a.x, b.y - a.y) >= ink + 2 * LABEL_CLEAR * sizes.dimFont)) continue;
          if (!fixed) {
            if (!spend(wallPieces(ir) + scene.nodes.length)) continue;
            fixed = wallBands(ir, 0).map((w) => ({ minX: w.x, minY: w.y, maxX: w.x + w.w, maxY: w.y + w.h }));
            // Each furniture and fixture symbol at its drawn extent (a stroke by its two ends).
            for (const n of scene.nodes) {
              if (n.layer !== "furniture") continue;
              const bb = n.prim.t === "line" ? null : primBBox(n.prim);
              if (bb) fixed.push({ minX: bb.x, minY: bb.y, maxX: bb.x + bb.w, maxY: bb.y + bb.h });
              else if (n.prim.t === "line") fixed.push(boxOf([n.prim.a, n.prim.b]));
            }
            // Each text at the wider of its estimate and its ink, as `W_ANNOTATION_OVERLAP` reads it.
            taken ??= lettering();
          }
          if (!near) {
            if (!spend(all.length)) continue;
            const box = boxOf(ring);
            near = all.filter((l) => boxesMeet(boxOf([l.a, l.b]), box));
          }
          const others = near.filter((l) => l !== line);
          const placed = place(value, ink, a, b, sizes, ring, [...fixed, ...taken!], others, spend, up);
          if (!placed) continue;
          taken!.push(textBox(placed, ink).box);
          nodes.push({
            layer: "annotations",
            layerName: HEADROOM_LAYER,
            prim: placed,
            paint: { fill: theme.annotation },
          });
        }
      });
      for (const n of nodes) scene.nodes.push(n);
      for (const n of strokes) scene.nodes.push(n);
    },
  };
};

/**
 * The first of a label's six places (above the line as it reads, then below; centred, then at its
 * start, then at its end) whose box stays inside `ring`, off every box of `boxes` and off every line
 * of `lines`, and, given `up`, on that side of the line (one along x or y; `1`: the larger coordinate);
 * each charged before it is tested. `undefined` when none is clear or the work is spent.
 */
function place(
  value: string,
  ink: number,
  a: Point,
  b: Point,
  sizes: RenderSizes,
  ring: readonly Point[],
  boxes: readonly Box[],
  lines: readonly { a: Point; b: Point }[],
  spend: (n: number) => boolean,
  up?: 1 | -1,
): ReturnType<typeof labelPrim> | undefined {
  const axis = a.y === b.y ? "y" : "x";
  for (const side of [1, -1])
    for (const end of [0, -1, 1]) {
      if (!spend(4 * ring.length + boxes.length + 7 * lines.length)) return undefined;
      const prim = labelPrim(value, a, b, sizes, side, end);
      const { rect, box } = textBox(prim, ink);
      if (
        rect.every((p) => pointInPolygon(p.x, p.y, ring) && (up === undefined || (p[axis] - a[axis]) * up > 0)) &&
        !boxes.some((o) => boxesMeet(box, o)) &&
        !lines.some((l) => segmentEntersRing(l.a, l.b, rect))
      )
        return prim;
    }
  return undefined;
}

/** The wall band pieces {@link wallBands} boxes: one per straight segment, one per piece of an arc's tessellation. */
function wallPieces(ir: ResolvedPlan): number {
  let n = 0;
  for (const w of ir.walls) {
    n += w.points.length - 1 + (w.closed && w.points.length > 2 ? 1 : 0);
    w.arcs?.forEach((arc) => {
      if (arc) n += arcSteps(arc) - 1;
    });
  }
  return n;
}

/**
 * Does a roof's ceiling lining on the storey reach the room's box? The test above that names a curved room
 * or one past a spent budget, for the WoFlV table's choice of storeys (`src/overlays/woflv-table.ts`); the
 * storey's linings are read once, on the first room asked about.
 */
export function liningReaches(ir: ResolvedPlan): (room: RRoom) => boolean {
  let linings: Box[] | undefined;
  return (room) => {
    linings ??= ceilingBoxes(ir);
    const box = boxOf(roomRing(room));
    return linings.some((l) => boxesMeet(box, l));
  };
}

interface Ridge {
  a: Point;
  b: Point;
  follows?: string;
}

/**
 * Follow the wall's uncut band through doors and windows. An overhang runs past both
 * faces of its own ring, so intersect the inner loop only. On a carried span (or a
 * polygon roof), trim only ends in a wall: the first open piece from either end
 * tells which side of the crossing is solid. A partition in the middle cannot
 * shorten the span. Leave the original ridge in the contour label exclusions.
 */
function ridgeEnds(
  a: Point,
  b: Point,
  axis: "x" | "y",
  follows: string | undefined,
  bands: readonly { id: string; loops: EdgeLoop[] }[],
): [number, number] {
  const run = { t: "line" as const, a, b, box: lineBox(a, b) };
  let start = a[axis];
  let end = b[axis];
  for (const { id, loops } of bands) {
    if (follows !== undefined && id !== follows) continue;
    const inner = follows !== undefined ? loops[1] : undefined;
    const hits: Split[] = [];
    for (const loop of inner ? [inner] : loops) {
      for (const edge of curvesOfLoop(loop)) curveCrossings(run, edge, hits, []);
    }
    let first = b[axis];
    let last = a[axis];
    for (const { p } of hits) {
      first = Math.min(first, p[axis]);
      last = Math.max(last, p[axis]);
    }
    if (inner) return [first, last];
    if (loopsContain(loops, { ...a, [axis]: (a[axis] + first) / 2 })) start = Math.max(start, first);
    if (loopsContain(loops, { ...b, [axis]: (last + b[axis]) / 2 })) end = Math.min(end, last);
  }
  return [start, end];
}

/** An edge gable draws its own ridge among the hips, but only on its own storey. */
const ridgeOf = (roof: RRoof): [Point, Point] | undefined =>
  roof.surfaces?.find((s) => s.kind === "roof" && s.ridge)?.ridge;

/** The ridge of every `ridge x|y` roof drawn on its own storey, including demolition work. */
function ridgesOf(ir: ResolvedPlan): Ridge[] {
  return ir.elements.flatMap((e) => {
    if (e.kind !== "roof") return [];
    const roof = e as RRoof;
    const ridge = !roof.hips && ridgeOf(roof);
    return ridge ? [{ a: ridge[0], b: ridge[1], follows: roof._follows }] : [];
  });
}

/**
 * The ridge of each roof of a storey below carried up to this one, over the floor of every room the measurement
 * read under it (`under`), joined where two rooms meet: so it is drawn on each storey the roof covers, and only
 * inside rooms, which the page holds. A carried plane is a rectangle, so its ridge runs along x or y; each room
 * covers its line by the even-odd rule, an edge on the line counting for the room on its greater side, so a
 * ridge along two rooms' shared edge is drawn once. It stops where the carried surface does, at the ring's
 * centreline box, not at the eaves outline its own storey draws it to: past that box the measurement has no surface.
 * A room past the measurement's budget is not read under a roof, so the work here is that of rooms the
 * measurement charged, one pass over each ring.
 */
function carriedRidges(measured: readonly HeadroomMeasure[], rooms: readonly RRoom[]): Ridge[] {
  const by = new Map<RRoof, { along: "x" | "y"; at: number; spans: [number, number][] }>();
  measured.forEach((m, k) => {
    for (const { roof, box } of m.under ?? []) {
      const ridge = ridgeOf(roof);
      if (!ridge) continue;
      const [a, b] = ridge;
      const along = a.y === b.y ? "x" : a.x === b.x ? "y" : undefined;
      if (!along) continue;
      const across = along === "x" ? "y" : "x";
      const at = a[across];
      const ax = along === "x" ? 0 : 1;
      const lo = Math.max(Math.min(a[along], b[along]), box[ax]!);
      const hi = Math.min(Math.max(a[along], b[along]), box[ax + 2]!);
      const ring = roomRing(rooms[k]!);
      const cuts: number[] = [];
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length]!;
        if (p[across] > at !== q[across] > at)
          cuts.push(p[along] + ((at - p[across]) * (q[along] - p[along])) / (q[across] - p[across]));
      });
      cuts.sort((u, v) => u - v);
      const held = by.get(roof) ?? { along, at, spans: [] };
      by.set(roof, held);
      for (let j = 0; j + 1 < cuts.length; j += 2) {
        const [u, v] = [Math.max(cuts[j]!, lo), Math.min(cuts[j + 1]!, hi)];
        if (v > u) held.spans.push([u, v]);
      }
    }
  });
  const out: { a: Point; b: Point }[] = [];
  for (const { along, at, spans } of by.values()) {
    spans.sort((p, q) => p[0] - q[0]);
    const joined = spans.reduce<[number, number][]>((acc, s) => {
      const last = acc[acc.length - 1];
      if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
      else acc.push([...s]);
      return acc;
    }, []);
    for (const [u, v] of joined)
      if (v - u >= 0.01)
        out.push(
          along === "x" ? { a: { x: u, y: at }, b: { x: v, y: at } } : { a: { x: at, y: u }, b: { x: at, y: v } },
        );
  }
  return out;
}

/** The boxes of the ceiling linings that stay on the storey. */
function ceilingBoxes(ir: ResolvedPlan): Box[] {
  return ir.elements.flatMap((e) =>
    standingRoof(e) ? (e.surfaces ?? []).flatMap((s) => (s.kind === "ceiling" ? [boxOf(s.ring)] : [])) : [],
  );
}

function boxOf(pts: readonly Point[]): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}
