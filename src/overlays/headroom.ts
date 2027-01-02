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
 * that the roof is carried up to, it is drawn too, over the rooms read under that roof, and so is the ridge of a wing
 * whose roof runs into it. Where the attic's exterior walls establish the floor between them, a wing's ridge can
 * continue outside the rooms up to where its own storey ends it. A single room run through the exposed end
 * of a continuous section of closed exterior rings can stop at its inner face. The ridge runs
 * between inner wall faces and breaks at every text and stair on the page (`src/overlays/ridge-line.ts`).
 *
 * Only the headroom lines, their labels and the ridges are drawn; nothing else moves. They are appended after every node
 * of a storey's Scene, once its page is laid out, so the page, the chrome and every other label stand
 * where they stood (the opt-in overlay discipline of ADR 0008), and the Scene `lint()` reads is offered
 * before they are drawn. `describe()` and `lint()` never learn the option.
 *
 * The pen tells the two heights apart without their labels, and both from the eaves outline
 * (`src/elements/roof.ts`: `thin`, long dashes `dashed`, `annotationMuted`): `extraThin` in
 * `annotation`, a 1.00 m line chain-dashed (`center`, long and short), a 2.00 m line short-dashed
 * (`hidden`). Every line is broken at a text it would run through, as a ridge is. A label reads along its line,
 * beside it as a shown route's label does (`labelPrim`, `src/elements/route.ts`), or stands off it on a leader, clear of
 * every wall band, text, furniture and fixture symbol, door leaf and swing, headroom line, ridge and other label:
 * `src/overlays/headroom-labels.ts` finds the places (RM9.201), beside the pieces that are drawn
 * (RM9.588). A line without a label is never silent: one more `W_HEADROOM_NOT_DRAWN` names its room and why, or the storey where the reads ran out.
 *
 * One `W_HEADROOM_NOT_DRAWN` names each room left out and each room under a carried roof's outer
 * surface, where only the 0.00 m line can be drawn (RM-D242). A room missing a lining or left without
 * clear height by a slab is named on a storey with a roof plane of its own or carried up from below, unless
 * the room reads as open to the sky. A slab omission still warns for an open-air room where a lining's box
 * or a carried roof reaches it. The slab is checked before curvature. Curved rooms and rooms past a spent
 * budget are named where a lining or lower roof reaches them. On a roofed storey with no measured lining
 * every indoor curved room is named.
 * With the option off nothing here runs.
 *
 * Bounded: the lines are what the measurement's step meter allowed (`src/analyze/headroom.ts`); more
 * than {@link MAX_HEADROOM_LINES} over the plan is one `E_DRAWING_LIMIT` before anything is drawn,
 * and the strokes and labels (at most one each per line, and one ridge per roof) join the drawing budget's estimate
 * (`drawBudgetDiagnostic`). The pieces a text breaks a ridge or a line into, and the leaders, are known only once the
 * page is drawn, so each is taken from what the estimate left of the budget; with too little left a line is drawn whole
 * and a label that needs a leader is left out and named, so no plan is refused for them. Every read is charged to
 * {@link MAX_HEADROOM_LABEL_WORK} (shared out over the storeys that have a line or a ridge) before it is made: the
 * ridges' cuts, then the lines', then the obstacles (each wall band piece, an arc's tessellation piece by piece, and
 * each node on the page) and the label places. Past it the ridges and lines are drawn whole and the storey is named as
 * one whose labels are missing. Every drawn point lies inside a room, at most
 * 1 mm outside one (a 0.00 m line, drawn at its true place where the room stops that near it) or on a ridge inside
 * its roof's outline on its own storey or between the attic's exterior walls. A separate step meter shared by all
 * storeys bounds extra spans on room edges and wings, then the ring simplicity checks for protruding ends.
 * Exhaustion leaves the original room crossings alone.
 */

import { followsWalls } from "../roof-support.js";
import type { Point } from "../ast.js";
import { type Diagnostic, MAX_DIAGNOSTICS } from "../diagnostics.js";
import { chargeSteps, MAX_EVAL_STEPS, withStepMeter } from "../expr.js";
import { headroomCaps, measureHeadroom, type HeadroomMeasure, type HeadroomOmitted } from "../analyze/headroom.js";
import type { ResolvedPlan, RRoof, RRoom } from "../ir.js";
import { type CarriedRoof, carrier, joinedOf } from "../analyze/carried-roof.js";
import { roofValleys } from "../analyze/roof-valleys.js";
import { isOpenAirForHeadroom } from "../analyze/room-kind-checks.js";
import { ceilingOf } from "../ir/side-table-reads.js";
import { pushAll } from "../many.js";
import { fmtMessage } from "../num-format.js";
import { clearWingFront, simpleWingWalls, wingFloor, type WingFloor, type WingFront } from "../geometry/wing-ridge.js";
import { roomRing } from "../geometry/room-ring.js";
import { arcExtremes, arcSteps } from "../geometry/arc.js";
import { arcFromPrimitive } from "../geometry/arc-primitive.js";
import { roofLine } from "../elements/roof.js";
import { standingRoof } from "../elements/standing-roof.js";
import { primBBox, wallQuads } from "../label-placement.js";
import { drawnUnderlay } from "../scene-drawn.js";
import { boxesMeet, symbolExtent, textBox, type Box } from "../text-layout.js";
import { dashedPattern } from "../elements/glyph-lib.js";
import { GridIndex, cellsFilled } from "../geometry/grid-index.js";
import { type LabelMiss, type LabelPage, placeHeadroomLabels, turnedRect } from "./headroom-labels.js";
import { type Ridge, ridgeCutter } from "./ridge-line.js";
import { weightWidth, type LineType, type SceneNode, type ScenePrim } from "../scene.js";
import { sheetText } from "../sheet-text.js";
import { makeNaming, nameableOf, type Naming } from "../naming.js";
import { classifyLabelUses } from "../vocabulary.js";
import type { StoreyLayer } from "../pipeline.js";
import { echoLabel, nameOrId } from "../element-name.js";

/** The CAD layer of the lines and their labels: ceiling (`CLNG`), heights (`HGHT`). */
export const HEADROOM_LAYER = "A-CLNG-HGHT";

/** The most headroom line segments one plan may draw, over every storey. */
export const MAX_HEADROOM_LINES = 10_000;

/** The reads the breaks at texts and the label places may cost over one plan, shared out over the storeys that draw any. */
export const MAX_HEADROOM_LABEL_WORK = 1_000_000;

/**
 * The line type of a threshold's lines: chain (`center`) at 1.00 m, short dashes (`hidden`) at
 * 2.00 m and any other but 0, solid. The SVG and the PDF draw each by its name, the DXF names `CENTER`,
 * `HIDDEN` or `CONTINUOUS`.
 */
export const headroomLineType = (t: number): LineType => (t === 0 ? "continuous" : t === 1000 ? "center" : "hidden");

/** Why a left-out room has no lines, after "the headroom is not drawn in <room>: "; `roof-outline` names its statements. */
const WHY: Record<Exclude<HeadroomOmitted, "roof-outline">, string> = {
  "slab-above-too-thick": "the slab above leaves no clear height",
  "no-lining": "no finished roof lining covers it, so its headroom is unmeasured",
  "roof-demolished": "the only roof of its storey over it is marked `status demolish`, so its headroom is unmeasured",
  "roof-not-carried": "a lower storey's roof reaches this floor, but only rectangular patches can be carried up",
  "curved-room": "it is round or has an arc edge, which the headroom is not measured over",
  "curved-wall": "a curved wall runs over it, which the headroom is not measured past",
  "overlapping-ceilings": "two roofs' linings cover the same floor in it",
  "out-of-range": "one of its figures falls outside the model range",
  "floor-offset":
    "its floor is off the storey's by its `floor_offset`, and the headroom is measured from the storey's floor",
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

const SLAB_HINT =
  "Raise this level's `height` or reduce the `slab` on the level above. A known `clear` on this level restores the measurement but leaves `W_STOREY_TOO_LOW`.";

const NO_LINING_HINT =
  "If a roof covers the room, write `ceiling <mm>` on it; if none is drawn there, declare one. Otherwise treat its headroom as unmeasured.";

const REMOVED_HINT =
  "If a new roof takes the old one's place, write it with `status new` and its `ceiling <mm>`. Otherwise treat the room's headroom as unmeasured.";

/** The storey's clear height is one figure for its flat ceiling: it never says that this ceiling covers the room. */
const flatHint = (clear: number): string =>
  `The storey's clear height is ${fmtMessage(clear)} mm: that is the room's headroom only where the storey's flat ceiling covers it.`;

/** A finished lining counts even without a contour. Bands under a carried outer surface are only
 * upper limits, so the whole storey can still be unmeasured. Charge this scan separately. */
export function headroomWarningScope(ir: ResolvedPlan, rooms: readonly HeadroomMeasure[]) {
  const scan = withStepMeter<"measured" | "unmeasured" | undefined>(0, () => {
    chargeSteps(rooms.length);
    let carried = false;
    for (const m of rooms) {
      if (m.bandsMm2 !== undefined && m.carried !== "unlined") return "measured";
      if (m.under) carried = true;
    }
    if (carried) return "unmeasured";
    chargeSteps(ir.elements.length);
    return ir.elements.some((e) => standingRoof(e) && e.surfaces?.length) ? "unmeasured" : undefined;
  });
  return "value" in scan ? scan.value : undefined;
}

/** Why a line has no label, after "drawn without its label: ". `budget` is said once for the storey. */
const WHY_BARE: Record<Exclude<LabelMiss, "budget">, string> = {
  invalid: "there is no length to stand a label by",
  "no-space": "no clear place was found beside it or on a leader",
  strokes: "a label off its line needs a leader, and the plan is at the most primitives a drawing may hold",
  recheck: "the place found did not stay clear once the other labels stood",
};
/** What to do about it. The name is moved for a label that found no place, not where the reads ran out. */
const bareHint = (name: string): string =>
  `The line itself is drawn, and its dashes give the height: long and short for 1.00 m, short for 2.00 m, solid for 0.00 m. Move a piece of furniture off the line, ${name}or draw the plan at a larger scale, to make room for the label.`;
const BARE_HINT = bareHint('move the room\'s name off it with `label "…" at (x,y)`, ');

/** Why a `roof-outline` room has no lines: the outlines over it, by their spelling and storey, and the roofs they hide. */
function whyOutlined(m: HeadroomMeasure, i: number, levelAt: (storey: number) => number | undefined): string {
  const named = [
    ...new Set(
      m.outlines!.map(
        ({ roof, down }) =>
          `the \`roof ${!followsWalls(roof) ? "polygon" : "overhang"}\` on level ${levelAt(i - down)}`,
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
export const headroomLayer: StoreyLayer = (storeys, span) => {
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
  const levelOf = (i: number): number | undefined => (storeys.length > 1 ? storeys[i]!.level : undefined);
  // These are ordinary warnings. Keep one past the cap so capDiagnostics can place its single
  // limit notice after combining all stages. Rank each name against the full storey, including
  // rooms whose warnings will never be printed, but stop asking for names across the whole plan.
  measured.forEach((rooms, i) => {
    if (diagnostics.length > MAX_DIAGNOSTICS) return;
    const ir = irs[i]!;
    const level = levelOf(i);
    const elements = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const scope = headroomWarningScope(ir, rooms);
    const clear = ceilingOf(ir)?.clearHeight;
    const reaches = liningReaches(ir);
    const nameOf = roomNamer(elements, level);
    rooms.forEach((m, k) => {
      if (diagnostics.length > MAX_DIAGNOSTICS) return;
      const unlined = m.omitted === undefined && m.carried === "unlined";
      if (!unlined && m.omitted === undefined) return;
      const room = elements[k]!;
      const noLining = m.omitted === "no-lining" || m.omitted === "roof-demolished";
      if (noLining && (!scope || isOpenAirForHeadroom(room))) return;
      // A slab can prevent a reading even on a covered terrace. Check actual roof reach there.
      if (m.omitted === "slab-above-too-thick" && (!scope || isOpenAirForHeadroom(room))) {
        if (!m.carried && !reaches(room)) return;
      }
      // Curvature is known before the lining is checked. A spent budget tells us neither.
      const needsRoof =
        m.omitted === "budget" ||
        (m.omitted === "curved-room" && (scope !== "unmeasured" || isOpenAirForHeadroom(room)));
      if (needsRoof && !m.carried && !m.notCarried && !m.possibleRoof && !reaches(room)) return;
      const outlined = m.omitted === "roof-outline";
      const bare = unlined ? m.under!.find((c) => c.unlined) : undefined;
      const dormers = bare?.dormerLining;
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
            ? dormers
              ? "some heights come from the outer roof and are upper limits, so only the floor line can be drawn"
              : WHY_UNLINED
            : outlined
              ? whyOutlined(m, i, (s) => storeys[s]!.level)
              : m.carried && m.omitted === "overlapping-ceilings"
                ? WHY_TWO_BELOW
                : WHY[m.omitted as keyof typeof WHY]
        }`,
        code: "W_HEADROOM_NOT_DRAWN",
        hints: unlined
          ? [
              dormers
                ? `For room \`${m.id}\`, a dormer's own lining counts where it rises above this floor. Elsewhere the roof gives an upper limit.`
                : `The room is \`${m.id}\`; \`describe --facts headroom\` reports its bands under the roof's outer surface, with \`unlined: true\`.`,
              dormers
                ? "Give the main roof a `ceiling <mm>` before `dormer` where the finished lining is known."
                : liningHint(bare!.roof),
            ]
          : [
              `The room is \`${m.id}\`; \`describe --facts headroom\` reports it with \`omitted: "${m.omitted}"\`.`,
              ...(outlined ? [OUTLINE_HINT] : []),
              ...(m.omitted === "slab-above-too-thick" ? [SLAB_HINT] : []),
              ...(noLining
                ? [
                    m.omitted === "no-lining" ? NO_LINING_HINT : REMOVED_HINT,
                    ...(clear !== undefined ? [flatHint(clear)] : []),
                  ]
                : []),
            ],
        ...(related.length > 0 ? { relatedSpans: related } : {}),
        // A room placed from an imported file: its span indexes that file's text, so the file is named.
        ...(room.span ? { span: room.span } : {}),
        ...(room._file !== undefined ? { file: room._file } : {}),
        ...(level !== undefined ? { level } : {}),
      });
    });
  });
  // Each storey's roofs as their wings leave them, read once.
  const read = new Map<number, ReturnType<typeof roofValleys>["surfaces"]>();
  const surfacesOn = (i: number): ReturnType<typeof roofValleys>["surfaces"] => {
    const held = read.get(i) ?? roofValleys(irs[i]!).surfaces;
    read.set(i, held);
    return held;
  };
  const extensions = ridgeExtensions(irs, surfacesOn);
  const ridges: PageRidge[][] = irs.map((ir, i) => [
    ...ridgesOf(ir, surfacesOn(i)),
    ...carriedRidges(
      measured[i]!,
      ir.elements.filter((e): e is RRoom => e.kind === "room"),
      surfacesOn,
      extensions.wings(ir, i, measured[i]!.length > 0),
      extensions.takeEdge,
    ),
  ]);
  // A storey with no line and no ridge has nothing to read for.
  const sharing = measured.filter((rooms, i) => ridges[i]!.length > 0 || rooms.some((m) => m.lines?.length)).length;
  const share = MAX_HEADROOM_LABEL_WORK / Math.max(1, sharing);
  return {
    // A stroke and at most one label per line; one stroke per ridge, its further pieces out of `room`.
    units: ridges.reduce((n, r) => n + r.length, 2 * count),
    diagnostics,
    draw: (i, scene, _onError, room, warn) => {
      const ir = irs[i]!;
      const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
      const { theme, sizes } = scene;
      const text = sheetText(ir.sheetText?.entries);
      let left = share;
      const spend = (n: number): boolean => {
        left -= n;
        return left >= 0;
      };
      /** Primitives past the estimate: all of `n`, or none. */
      const extra = (n: number): boolean => {
        if (!room || room.units < n) return false;
        room.units -= n;
        return true;
      };
      const dash = dashedPattern(sizes)[0];
      const cutRidge = ridgeCutter(ir, scene.nodes, dash, spend);
      let simple: boolean | undefined;
      const ridgeNodes = ridges[i]!.flatMap((ridge) => {
        const candidate = ridge.front;
        let front: WingFront | undefined;
        if (candidate && extensions.prove(() => crossesFront(candidate.spans, candidate.faces))) {
          simple ??= extensions.prove(() => simpleWingWalls(ir.walls));
          const axis = ridge.a.x === ridge.b.x ? "y" : "x";
          const at = axis === "x" ? ridge.a.y : ridge.a.x;
          if (simple && extensions.prove(() => clearWingFront(ir.walls, axis, at, candidate.faces)))
            front = candidate.faces;
        }
        let pieces = cutKeepingRooms(ridge, cutRidge, spend, front);
        if (pieces && pieces.length > 1 && !extra(pieces.length - 1)) pieces = undefined;
        return (pieces ?? [[{ ...ridge.a }, { ...ridge.b }] as [Point, Point]]).map(
          ([a, b]): SceneNode => ({ ...roofLine({ t: "line", a, b }, theme, sizes), overlay: true }),
        );
      });
      const lines = measured[i]!.flatMap((m, k) =>
        (m.lines ?? []).map(({ t, a, b, up }) => ({
          t,
          a,
          b,
          room: k,
          value: `${text.num((t / 1000).toFixed(2))} m`,
          ...(up === undefined ? {} : { up }),
        })),
      );
      const nodes: SceneNode[] = [];
      if (lines.length > 0) {
        const cut = textBreaks(scene.nodes, sizes.dimFont, dash, spend);
        const strokesOf = lines.map(({ a, b }): [Point, Point][] => {
          const pieces = cut(a, b);
          return pieces.length === 1 || extra(pieces.length - 1) ? pieces : [[a, b]];
        });
        const boxes = spend(wallPieces(ir) + scene.nodes.length) ? obstaclesOf(ir, scene.nodes) : undefined;
        const { answers } = boxes
          ? placeHeadroomLabels(
              lines.map((l, n) => {
                const drawn = strokesOf[n]!;
                // A line cut short at one end alone is one piece, and broken too.
                const whole = drawn.length === 1 && drawn[0]![0] === l.a && drawn[0]![1] === l.b;
                return whole ? l : { ...l, drawn };
              }),
              { sizes, rings: rooms.map((r) => roomRing(r)), boxes, lines: ridges[i]! },
              Math.max(0, left),
              extra,
            )
          : { answers: lines.map((): { miss: LabelMiss } => ({ miss: "budget" })) };
        const stroke = (a: Point, b: Point): Pick<SceneNode, "layer" | "layerName" | "prim"> => ({
          layer: "annotations",
          layerName: HEADROOM_LAYER,
          prim: { t: "line", a: { ...a }, b: { ...b } },
        });
        lines.forEach(({ t }, n) => {
          const lineType = headroomLineType(t);
          for (const [a, b] of strokesOf[n]!)
            nodes.push({
              ...stroke(a, b),
              lineType,
              lineWeight: "extraThin",
              paint: {
                stroke: theme.annotation,
                width: weightWidth("extraThin", sizes),
                // The pair a backend that follows only `paint.dash` draws; `center` has four lengths and none.
                ...(lineType === "hidden" ? { dash: [sizes.thin * 3, sizes.thin * 3] as [number, number] } : {}),
              },
            });
          const answer = answers[n]!;
          if (!("prim" in answer)) return;
          const { prim, leader } = answer;
          nodes.push({
            layer: "annotations",
            layerName: HEADROOM_LAYER,
            prim,
            paint: { fill: theme.annotation },
          });
          if (!leader) return;
          // A leader has the pen of a room label's, and ends in a dot on its line as that ends in its room.
          for (const [k, b] of leader.slice(1).entries())
            nodes.push({
              ...stroke(leader[k]!, b),
              lineType: "continuous",
              lineWeight: "thin",
              paint: { stroke: theme.annotation, width: weightWidth("thin", sizes) },
            });
          nodes.push({
            layer: "annotations",
            layerName: HEADROOM_LAYER,
            prim: { t: "circle", center: { ...leader[0]! }, r: LEADER_DOT * sizes.dimFont },
            paint: { fill: theme.annotation },
          });
        });
        if (warn) {
          const level = levelOf(i);
          for (const w of bareWarnings(rooms, lines, answers, level, share, span)) warn(w);
        }
      }
      for (const n of [...nodes, ...ridgeNodes]) scene.nodes.push(n);
    },
  };
};

/** The radius of a leader's dot, in text heights. */
const LEADER_DOT = 0.15;

/** How a message names a room. It never quotes an id (PS2.29): a labelled room by its label, an unlabelled one by the
 *  phrase its storey gives it (`src/naming.ts`); the id rides the hint, the handle an agent edits by. */
function roomNamer(rooms: readonly RRoom[], level: number | undefined): (r: RRoom) => string {
  let naming: Naming | undefined;
  const usesOf = (r: RRoom): readonly string[] =>
    r.uses && r.uses.length > 0 ? r.uses : classifyLabelUses(nameOrId(r)).uses;
  return (r) => {
    // `label ""` draws no name, so it names nothing here either (as `lint()` reads it).
    if (r.label) return `room "${echoLabel(r)}"${level !== undefined ? ` on level ${level}` : ""}`;
    naming ??= makeNaming(
      rooms.map((x) => nameableOf(x, usesOf(x))),
      level,
    );
    return naming.phrase(nameableOf(r, usesOf(r)));
  };
}

/** One warning for each room with lines drawn without a label, by reason, and one for a storey past its reads. */
function bareWarnings(
  rooms: readonly RRoom[],
  lines: readonly { room: number; value: string }[],
  answers: readonly object[],
  level: number | undefined,
  share: number,
  span: Diagnostic["span"],
): Diagnostic[] {
  const out: Diagnostic[] = [];
  const bare = new Map<string, { room: number; miss: Exclude<LabelMiss, "budget">; values: string[] }>();
  let spent = 0;
  lines.forEach(({ room, value }, n) => {
    const { miss } = answers[n] as { miss?: LabelMiss };
    if (!miss) return;
    if (miss === "budget") {
      spent++;
      return;
    }
    const key = `${room} ${miss}`;
    const held = bare.get(key);
    if (held) held.values.push(value);
    else bare.set(key, { room, miss, values: [value] });
  });
  const at = level !== undefined ? { level } : {};
  const nameOf = roomNamer(rooms, level);
  for (const { room: k, miss, values } of bare.values()) {
    if (out.length > MAX_DIAGNOSTICS) return out;
    const room = rooms[k]!;
    const kinds = [...new Set(values)].join(" and ");
    out.push({
      severity: "warning",
      message:
        values.length === 1
          ? `The ${kinds} headroom line in ${nameOf(room)} is drawn without its label: ${WHY_BARE[miss]}`
          : `${values.length} headroom lines (${kinds}) in ${nameOf(room)} are drawn without their labels: ${WHY_BARE[miss].replace("beside it", "beside them")}`,
      code: "W_HEADROOM_NOT_DRAWN",
      hints: [`The room is \`${room.id}\`.`, BARE_HINT],
      ...(room.span ? { span: room.span } : {}),
      ...(room._file !== undefined ? { file: room._file } : {}),
      ...at,
    });
  }
  if (spent > 0)
    out.push({
      severity: "warning",
      message:
        `Labelling the headroom lines${level === undefined ? "" : ` of level ${level}`} clear of what is drawn takes more than ` +
        `${Math.floor(share)} reads, the most one storey of this plan may take; ${spent} of ${lines.length} lines are drawn without a label. ` +
        "Draw fewer rooms on the storey, or split it",
      code: "W_HEADROOM_NOT_DRAWN",
      hints: [bareHint("")],
      ...(span ? { span } : {}),
      ...at,
    });
  return out;
}

/** What is on the page that a label must stand clear of. */
function obstaclesOf(ir: ResolvedPlan, nodes: readonly SceneNode[]): LabelPage["boxes"] {
  const out: LabelPage["boxes"][number][] = wallQuads(ir).map((q) => ({
    box: boxOf(q),
    ring: turnedRect(q),
    kind: "wall",
  }));
  // A symbol's outline comes before its details: one inside the last mark kept adds nothing, and would be read each time.
  let last: Box | undefined;
  const mark = (box: Box, kind: "door" | "symbol"): void => {
    if (
      last &&
      out[out.length - 1]!.kind === kind &&
      last.minX <= box.minX &&
      last.minY <= box.minY &&
      last.maxX >= box.maxX &&
      last.maxY >= box.maxY
    )
      return;
    last = box;
    out.push({ box, kind });
  };
  for (const { layer, prim } of nodes) {
    if (prim.t === "text") {
      // The wider of its estimate and its ink, as `W_ANNOTATION_OVERLAP` reads it.
      const { rect, box } = textBox(prim, symbolExtent(prim).w);
      out.push({ box, ring: turnedRect(rect), kind: "text" });
      continue;
    }
    // Each primitive of a symbol at its drawn extent, a stroke by its two ends. A swing's arc takes in its hinge.
    const kind =
      layer === "doors" ? "door" : ["furniture", "windows", "openings"].includes(layer) ? "symbol" : undefined;
    // A rug lies under what stands in the room, and under a label too.
    if (!kind || drawnUnderlay(prim)) continue;
    const box = drawnBox(prim);
    if (box) mark(box, kind);
  }
  return out;
}

/** The box of what a primitive draws, an arc's as far out as it swings: {@link primBBox} reads only its middle. */
function drawnBox(prim: ScenePrim): Box | undefined {
  if (prim.t === "line") return boxOf([prim.a, prim.b]);
  const bb = primBBox(prim);
  if (!bb) return undefined;
  const pts = [
    { x: bb.x, y: bb.y },
    { x: bb.x + bb.w, y: bb.y + bb.h },
  ];
  if (prim.t === "arc") pushAll(pts, arcExtremes(arcFromPrimitive(prim)));
  if (prim.t === "path")
    for (const { start, edges } of prim.loops)
      edges.forEach((e, k) => {
        if (e.t === "arc")
          pushAll(pts, arcExtremes(arcFromPrimitive({ ...e, start: k ? edges[k - 1]!.to : start, end: e.to })));
      });
  return boxOf(pts);
}

/**
 * Breaks a headroom line at each text already on the page it would run through. A piece shorter than one dash is left
 * out unless it is the longest; a line wholly under text, or past the reads, stays whole.
 */
function textBreaks(
  nodes: readonly SceneNode[],
  size: number,
  dash: number,
  spend: (n: number) => boolean,
): (a: Point, b: Point) => [Point, Point][] {
  let texts: GridIndex<{ rect: Point[] }> | undefined;
  let whole = false;
  return (a, b) => {
    if (!texts && !whole) {
      texts = new GridIndex(4 * size);
      whole = !spend(nodes.length);
      for (const { prim } of nodes) {
        if (whole) break;
        if (prim.t !== "text") continue;
        const { rect, box } = textBox(prim, symbolExtent(prim).w);
        whole = !spend(cellsFilled(box, texts.cellSize));
        if (!whole) texts.insert(box, { rect });
      }
    }
    const box = boxOf([a, b]);
    if (whole || !texts) return [[a, b]];
    const gaps: [number, number][] = [];
    const pay = (n: number): void => {
      if (!spend(n)) whole = true;
    };
    if (!texts.takesFallback(box)) pay(texts.rangeCells(box));
    if (!whole)
      texts.forEachBucket(
        box,
        (bucket) => {
          pay(4 * bucket.length);
          if (whole) return;
          for (const { rect } of bucket) {
            const gap = insideRect(a, b, rect);
            if (gap) gaps.push(gap);
          }
        },
        pay,
      );
    pay(gaps.length * (1 + Math.ceil(Math.log2(gaps.length + 1))));
    if (whole || gaps.length === 0) return [[a, b]];
    gaps.sort((p, q) => p[0] - q[0]);
    const run = Math.hypot(b.x - a.x, b.y - a.y);
    const at = (t: number): Point =>
      t === 0 ? a : t === 1 ? b : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const free: [number, number][] = [];
    let from = 0;
    for (const [lo, hi] of [...gaps, [1, 1] as const]) {
      if (lo > from) free.push([from, lo]);
      from = Math.max(from, hi);
    }
    if (free.length === 0) return [[a, b]];
    const longest = free.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p));
    return free.filter((p) => p === longest || (p[1] - p[0]) * run >= dash).map(([u, v]) => [at(u), at(v)]);
  };
}

/** The stretch of `a`–`b`, as fractions of it, inside the turned rectangle of a text; none where it only touches it. */
function insideRect(a: Point, b: Point, rect: readonly Point[]): [number, number] | undefined {
  let [lo, hi] = [0, 1];
  for (let k = 0; k < 4; k++) {
    const p = rect[k]!;
    const q = rect[(k + 1) % 4]!;
    const off = (s: Point): number => (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x);
    const [u, v] = [off(a), off(b)];
    if (u <= 0 && v <= 0) return undefined;
    if (u < 0) lo = Math.max(lo, u / (u - v));
    else if (v < 0) hi = Math.min(hi, u / (u - v));
  }
  return lo < hi ? [lo, hi] : undefined;
}

/** The wall band pieces {@link wallQuads} gives: one per straight segment, one per piece of an arc's tessellation. */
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
 * Does a ceiling lining on this storey reach the room's box? The overlay uses this for covered terraces,
 * curved rooms and rooms past a spent budget. The WoFlV table uses it to choose storeys. The linings
 * are read once, on the first room asked about.
 */
export function liningReaches(ir: ResolvedPlan): (room: RRoom) => boolean {
  let linings: Box[] | undefined;
  return (room) => {
    linings ??= ceilingBoxes(ir);
    const box = boxOf(roomRing(room));
    return linings.some((l) => boxesMeet(box, l));
  };
}

/** An edge gable draws its own ridge among the hips, but only on its own storey. */
const ridgeOf = (surfaces: RRoof["surfaces"]): [Point, Point] | undefined =>
  surfaces?.find((s) => s.kind === "roof" && s.ridge)?.ridge;

/**
 * The ridge of every `ridge x|y` roof drawn on its own storey, including demolition work. A wing's ends at the
 * main roof, where its two valleys meet (`src/analyze/roof-valleys.ts`).
 */
function ridgesOf(ir: ResolvedPlan, joined: ReturnType<typeof roofValleys>["surfaces"]): Ridge[] {
  return ir.elements.flatMap((e) => {
    if (e.kind !== "roof" || (e as RRoof).hips) return [];
    const roof = e as RRoof;
    const ridge = ridgeOf(joined.get(roof) ?? roof.surfaces);
    if (!ridge) return [];
    const [a, b] = ridge;
    // An end a meeting moved is where the wing runs into a main roof: a link between two houses has two.
    const whole = ridgeOf(roof.surfaces)!;
    const kept = (p: Point): boolean => whole.some((q) => q.x === p.x && q.y === p.y);
    return [{ a, b, own: roof, meets: { a: !kept(a), b: !kept(b) } }];
  });
}

type SurfacesOn = (storey: number) => ReturnType<typeof roofValleys>["surfaces"];
interface PageRidge extends Ridge {
  front?: { faces: WingFront; spans: RoomRun[] };
  /** Room runs before a wing extension changed the endpoints of this stroke. */
  rooms?: Ridge[];
}

type Run = [number, number];
type RoomRun = [lo: number, hi: number, room: number, edge: boolean];
interface AtticRidge {
  along: "x" | "y";
  at: number;
  spans: RoomRun[];
  additions?: Run[];
  front?: WingFront;
}
interface Extension extends WingFloor {
  roof: RRoof;
  along: "x" | "y";
  at: number;
}

/**
 * A roomless attic has no measurements. Ask the same carrier about the nearest roof layer.
 * A nearer roof, even an outline, can keep a lower one off this floor. Use only wings whose
 * joined faces actually rise above the floor. One step meter for the plan, room spans on exhaustion.
 */
function ridgeExtensions(irs: readonly ResolvedPlan[], surfacesOn: SurfacesOn) {
  const onto = carrier(irs);
  let used = 0;
  let joined = false;
  // Prepay the extra interval and its share of the final sort and union, even for a long
  // chain of collinear edges. The old half-open crossings remain available on exhaustion.
  const edgeCost = 2 + Math.ceil(Math.log2(MAX_EVAL_STEPS + 1));
  const takeEdge = (count = 1): boolean => {
    used += count * edgeCost;
    return used <= MAX_EVAL_STEPS;
  };
  const wings = (ir: ResolvedPlan, i: number, hasRooms: boolean): Extension[] => {
    if (i === 0) return [];
    joined ||= surfacesOn(i - 1).size > 0;
    if (!joined || !ir.walls.length || used >= MAX_EVAL_STEPS) return [];
    const result = withStepMeter(used, () => {
      const layer = onto(i)?.find((l) => l.length > 0);
      if (!layer || layer.length < 2) return [];
      chargeSteps(3 * layer.length);
      const carriedByRoof = new Map(layer.map((s) => [s.roof, s.carried]));
      const out: Extension[] = [];
      for (const { carried } of layer) {
        if (!carried) continue;
        const main = ridgeOf(carried.roof.surfaces);
        if (!main) continue;
        const faces = joinedOf(carried)?.faces;
        if (!faces) continue;
        chargeSteps(4 * faces.length);
        for (const roof of wingsIn(carried)) {
          const ridge = ridgeOf(surfacesOn(carried.from).get(roof));
          if (!ridge) continue;
          const [a, b] = ridge;
          const along = a.y === b.y ? "x" : "y";
          const across = along === "x" ? "y" : "x";
          const at = a[across];
          if (at !== b[across] || main[0][along] !== main[1][along]) continue;
          const j = along === "x" ? 0 : 1;
          // Include the wing's own floor only across a shared edge of the two carried patches.
          const wing = carriedByRoof.get(roof);
          let lo = carried.box[j]!;
          let hi = carried.box[j + 2]!;
          if (wing?.box[j + 2] === lo) lo = wing.box[j]!;
          if (wing?.box[j] === hi) hi = wing.box[j + 2]!;
          lo = Math.max(lo, Math.min(a[along], b[along]));
          hi = Math.min(hi, Math.max(a[along], b[along]));
          if (hi <= lo) continue;
          const floor = wingFloor(ir.walls, along, at, main[0][along], lo, hi, hasRooms);
          if (floor) out.push({ roof, along, at, ...floor });
        }
      }
      return out;
    });
    used = result.used;
    return "value" in result ? result.value : [];
  };
  // Spend only what the extensions and room edges left. Share the simplicity
  // check across the storey, but check the outward ray of each candidate.
  const prove = (check: () => boolean): boolean => {
    if (used >= MAX_EVAL_STEPS) return false;
    const result = withStepMeter(used, check);
    used = result.used;
    return "value" in result && result.value;
  };
  return { wings, takeEdge, prove };
}

/**
 * The ridge of each roof of a storey below carried up to this one, over the floor of every room the measurement
 * read under it (`under`), joined where two rooms meet and where a wing continues between exterior walls.
 * A carried plane is a rectangle, so its ridge runs along x or y; each room
 * covers its line by the even-odd rule plus edges on the line. Joining the spans counts a shared edge once.
 * It stops where the carried surface does, at the ring's
 * centreline box, not at the eaves outline its own storey draws it to: past that box the measurement has no surface.
 * Over that box the ridge of each wing run into the roof (`joinedOf`) goes on to where its own storey ends it, at the
 * main roof (`joined`, by storey).
 * A room past the measurement's budget is not read under a roof, so the work here is that of rooms the
 * measurement charged, one pass over each ring for the roof and one for each wing whose ridge reaches the room's box.
 */
function carriedRidges(
  measured: readonly HeadroomMeasure[],
  rooms: readonly RRoom[],
  surfacesOn: SurfacesOn,
  extensions: readonly Extension[],
  takeEdge: (count?: number) => boolean,
): PageRidge[] {
  const by = new Map<RRoof, AtticRidge>();
  // Read every room before adding any spans inferred from the walls.
  measured.forEach((m, k) => {
    const ring = roomRing(rooms[k]!);
    const extent = boxOf(ring);
    const over = (m.under ?? []).flatMap((c) => [
      { roof: c.roof, box: c.box, ridge: ridgeOf(c.roof.surfaces) },
      ...wingsIn(c).map((roof) => ({ roof, box: c.box, ridge: ridgeOf(surfacesOn(c.from).get(roof)) })),
    ]);
    for (const { roof, box, ridge } of over) {
      if (!ridge) continue;
      const [a, b] = ridge;
      const along = a.y === b.y ? "x" : a.x === b.x ? "y" : undefined;
      if (!along) continue;
      const across = along === "x" ? "y" : "x";
      const at = a[across];
      // Kept before a room its ridge misses is passed over: the ridges are drawn in the order their roofs are first read.
      const held = by.get(roof) ?? { along, at, spans: [] };
      by.set(roof, held);
      // On the room's edge it may still be the room's.
      if (at < (along === "x" ? extent.minY : extent.minX) || at > (along === "x" ? extent.maxY : extent.maxX))
        continue;
      const ax = along === "x" ? 0 : 1;
      const lo = Math.max(Math.min(a[along], b[along]), box[ax]!);
      const hi = Math.min(Math.max(a[along], b[along]), box[ax + 2]!);
      const keep = (a: number, b: number, edge = false): void => {
        const [u, v] = [Math.max(a, lo), Math.min(b, hi)];
        if (v > u) held.spans.push([u, v, k, edge]);
      };
      const cuts: number[] = [];
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length]!;
        // A half-open crossing misses an edge whose room is entirely on the lesser side.
        if (p[across] === at && q[across] === at && takeEdge()) {
          // Either side of a room edge must keep the same stroke, even when
          // the half-open crossing below would also have contributed it.
          keep(Math.min(p[along], q[along]), Math.max(p[along], q[along]), true);
        } else if (p[across] > at !== q[across] > at)
          cuts.push(p[along] + ((at - p[across]) * (q[along] - p[along])) / (q[across] - p[across]));
      });
      cuts.sort((u, v) => u - v);
      for (let j = 0; j + 1 < cuts.length; j += 2) keep(cuts[j]!, cuts[j + 1]!);
    }
  });
  for (const { roof, along, at, spans, front } of extensions) {
    if (!spans.length) continue;
    const held: AtticRidge = by.get(roof) ?? { along, at, spans: [] };
    // A link between two main roofs has no exposed end.
    held.front = held.additions ? undefined : front;
    held.additions ??= [];
    pushAll(held.additions, spans);
    by.set(roof, held);
  }
  const out: PageRidge[] = [];
  for (const { along, at, spans, additions, front } of by.values()) {
    const line = ([u, v]: Run): PageRidge =>
      along === "x" ? { a: { x: u, y: at }, b: { x: v, y: at } } : { a: { x: at, y: u }, b: { x: at, y: v } };
    const rooms = unionRuns(spans);
    // The wall scan prepaid its own additions. Reserve the room entries in a second union
    // before copying them. Exhaustion leaves the original room strokes unchanged.
    if (!additions || !rooms.length || !takeEdge(rooms.length)) {
      for (const run of rooms.length ? rooms : unionRuns(additions ?? [])) out.push(line(run));
      continue;
    }
    let i = 0;
    for (const run of unionRuns([...rooms, ...additions])) {
      const ridge = line(run);
      if (front && run[0] < front.inner && run[1] > front.inner) ridge.front = { faces: front, spans };
      const first = i;
      while (i < rooms.length && rooms[i]![0] <= run[1]) i++;
      if (first < i && (rooms[first]![0] !== run[0] || rooms[first]![1] !== run[1]))
        ridge.rooms = rooms.slice(first, i).map(line);
      out.push(ridge);
    }
  }
  return out;
}

/** Only one room may run outward past the inner face. Its pieces, already
 * sorted by unionRuns, can meet at a carrier seam, even on the face itself.
 * Count disconnected parts separately and never bridge a gap or room edge.
 */
function crossesFront(spans: RoomRun[], { inner, outer }: WingFront): boolean {
  chargeSteps(2 * spans.length);
  const reaches = (a: number, b: number): boolean => (outer < inner ? a < inner : b > inner);
  let room: number | undefined;
  for (const [a, b, k, edge] of spans) {
    if (!reaches(a, b)) continue;
    if (edge || (room !== undefined && room !== k)) return false;
    room = k;
  }
  if (room === undefined) return false;
  let lo = Infinity;
  let hi = -Infinity;
  for (const [a, b, k] of spans) {
    if (k !== room) continue;
    if (a > hi) {
      if (reaches(lo, hi)) {
        if (reaches(a, b)) return false;
        break; // All later runs lie on the indoor side.
      }
      lo = a;
    }
    hi = Math.max(hi, b);
  }
  return lo < Math.min(inner, outer) && hi > Math.max(inner, outer);
}

function unionRuns(spans: (Run | RoomRun)[]): Run[] {
  spans.sort((p, q) => p[0] - q[0]);
  const joined: Run[] = [];
  for (const s of spans) {
    const last = joined[joined.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else joined.push([s[0], s[1]]);
  }
  return joined.filter(([u, v]) => v - u >= 0.01);
}

/**
 * Extending past a second label can turn a visible end into a sub-dash between
 * two texts. Compare the ordered pieces after cutting. Keep the room drawing
 * if the longer candidate would erase even one of those pieces.
 */
function cutKeepingRooms(
  ridge: PageRidge,
  cut: ReturnType<typeof ridgeCutter>,
  spend: (n: number) => boolean,
  front?: WingFront,
) {
  // Use the same proven end for the extension and the room fallback.
  const pieces = cut(ridge, front);
  if (!pieces || !ridge.rooms) return pieces;
  const axis = ridge.a.x === ridge.b.x ? "y" : "x";
  if (pieces.length === 1 && pieces[0]![0][axis] === ridge.a[axis] && pieces[0]![1][axis] === ridge.b[axis])
    return pieces;
  if (!spend(pieces.length + ridge.rooms.length)) return undefined;
  const original: [Point, Point][] = [];
  let lost = false;
  let i = 0;
  for (const room of ridge.rooms) {
    const old = cut(room, front);
    if (!old || !spend(old.length)) return undefined;
    for (const part of old) {
      original.push(part);
      while (i < pieces.length && pieces[i]![1][axis] < part[0][axis]) i++;
      const candidate = pieces[i];
      if (!candidate || candidate[0][axis] > part[0][axis] || candidate[1][axis] < part[1][axis]) lost = true;
    }
  }
  return lost ? original : pieces;
}

/** The wings run into a carried roof, as the measurement read them. */
const wingsIn = (c: CarriedRoof): RRoof[] => [
  ...new Set((joinedOf(c)?.faces ?? []).flatMap(({ of }) => (of === c.roof ? [] : [of]))),
];

/** The boxes of the ceiling linings that stay on the storey. */
function ceilingBoxes(ir: ResolvedPlan): Box[] {
  return ir.elements.flatMap((e) =>
    standingRoof(e)
      ? [...(e.surfaces ?? []), ...(e.dormers ?? []).flatMap((d) => d.surfaces)].flatMap((s) =>
          s.kind === "ceiling" ? [boxOf(s.ring)] : [],
        )
      : [],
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
