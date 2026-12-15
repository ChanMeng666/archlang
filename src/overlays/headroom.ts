/**
 * The opt-in headroom lines (card RM9.74, owner ruling RM-D188): `compile(src, { overlays: ["headroom"] })`
 * draws, on each storey's page, the boundaries between clear-height bands under a declared roof lining,
 * each a thin short-dashed line labelled with its height ("1.00 m", "2.00 m"), on the CAD layer
 * {@link HEADROOM_LAYER}. They are the lines `describe(src, { facts: ["headroom"] })` reports: the one
 * measurement {@link measureHeadroom} with the same storey caps ({@link headroomCaps}), so a roof edit
 * moves the line and the number together.
 *
 * Only these lines and their labels are drawn; nothing else moves. They are appended after every node
 * of a storey's Scene, once its page is laid out, so the page, the chrome and every other label stand
 * where they stood (the opt-in overlay discipline of ADR 0008), and the Scene `lint()` reads is offered
 * before they are drawn. `describe()` and `lint()` never learn the option.
 *
 * The pen tells them from the eaves outline (`src/elements/roof.ts`: `thin`, long dashes `dashed`,
 * `annotationMuted`): `extraThin`, short dashes (`hidden`, which the SVG follows by name and the PDF by
 * the same pattern as raw `dash`), in `annotation`, with a label. A label reads along its line,
 * beside it as a shown route's label does (`labelPrim`, `src/elements/route.ts`), at the first place
 * that stays inside its room, off every wall band, off every text already on the page and off every
 * label placed before it; a line with no such place, or too short to hold its label, is drawn without
 * one.
 *
 * Bounded: the lines are what the measurement's step meter allowed (`src/analyze/headroom.ts`); more
 * than {@link MAX_HEADROOM_LINES} over the plan is one `E_DRAWING_LIMIT` before anything is drawn, so
 * the strokes and labels (at most one each per line) are budgeted on their own, apart from the roof's
 * outline. Each label place tested is charged its reads against {@link MAX_HEADROOM_LABEL_WORK}
 * (shared out by storey) before it is tested; past it the storey's later lines are drawn unlabelled.
 * Every drawn point lies inside a room, so inside the drawing's bounds.
 */

import type { Point } from "../ast.js";
import type { Diagnostic } from "../diagnostics.js";
import { headroomCaps, measureHeadroom } from "../analyze/headroom.js";
import type { RRoom } from "../ir.js";
import { roomRing } from "../geometry/room-ring.js";
import { pointInPolygon } from "../geometry/polygon.js";
import { LABEL_CLEAR, labelPrim } from "../elements/route.js";
import { wallBands } from "../label-placement.js";
import { boxesMeet, symbolExtent, textBox, type Box } from "../text-layout.js";
import { inkWidth } from "../text-metrics.js";
import { weightWidth, type RenderSizes, type SceneNode } from "../scene.js";
import { sheetText } from "../sheet-text.js";
import type { StoreyLayer } from "../pipeline.js";

/** The CAD layer of the lines and their labels: ceiling (`CLNG`), heights (`HGHT`). */
export const HEADROOM_LAYER = "A-CLNG-HGHT";

/** The most headroom line segments one plan may draw, over every storey. */
export const MAX_HEADROOM_LINES = 10_000;

/** The reads the label places may cost over one plan, shared out by storey. */
export const MAX_HEADROOM_LABEL_WORK = 1_000_000;

/** `extraThin`, short dashes: the pattern the SVG draws `hidden` with, carried raw for the PDF. */
const dashOf = (thin: number): [number, number] => [thin * 3, thin * 3];

/** The draw {@link StoreyLayer} of `overlays: ["headroom"]`. */
export const headroomLayer: StoreyLayer = (storeys, span) => {
  const irs = storeys.map((s) => s.ir);
  const measured = measureHeadroom(irs, headroomCaps(irs));
  const count = measured.reduce((n, rooms) => rooms.reduce((m, r) => m + (r.lines?.length ?? 0), n), 0);
  if (count > MAX_HEADROOM_LINES)
    return {
      severity: "error",
      message:
        `The headroom lines come to ${count} segments, past the ${MAX_HEADROOM_LINES} a plan may draw; ` +
        "split the building into separate plans, or compile it without the headroom overlay",
      code: "E_DRAWING_LIMIT",
      ...(span ? { span } : {}),
    } satisfies Diagnostic;
  const share = MAX_HEADROOM_LABEL_WORK / storeys.length;
  return (i, scene) => {
    const ir = irs[i]!;
    const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const { theme, sizes } = scene;
    const text = sheetText(ir.sheetText?.entries);
    let left = share;
    const spend = (n: number): boolean => {
      left -= n;
      return left >= 0;
    };
    // Built only once a label is to be placed: the wall bands and the text already on the page.
    let walls: Box[] | undefined;
    let taken: Box[] | undefined;
    const nodes: SceneNode[] = [];
    measured[i]!.forEach((m, k) => {
      if (!m.lines?.length) return;
      const ring = roomRing(rooms[k]!);
      for (const { t, a, b } of m.lines) {
        nodes.push({
          layer: "annotations",
          layerName: HEADROOM_LAYER,
          prim: { t: "line", a: { ...a }, b: { ...b } },
          lineType: "hidden",
          lineWeight: "extraThin",
          paint: {
            stroke: theme.annotation,
            width: weightWidth("extraThin", sizes),
            dash: dashOf(sizes.thin),
          },
        });
        const value = `${text.num((t / 1000).toFixed(2))} m`;
        const ink = inkWidth(value, sizes.dimFont);
        if (!(Math.hypot(b.x - a.x, b.y - a.y) >= ink + 2 * LABEL_CLEAR * sizes.dimFont)) continue;
        if (!walls) {
          if (!spend(ir.walls.length + scene.nodes.length)) continue;
          walls = wallBands(ir, 0).map((w) => ({
            minX: w.x,
            minY: w.y,
            maxX: w.x + w.w,
            maxY: w.y + w.h,
          }));
          // Each text at the wider of its estimate and its ink, as `W_ANNOTATION_OVERLAP` reads it.
          taken = scene.nodes.flatMap((n) =>
            n.prim.t === "text" ? [textBox(n.prim, symbolExtent(n.prim).w).box] : [],
          );
        }
        const placed = place(value, ink, a, b, sizes, ring, walls, taken!, spend);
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
  };
};

/**
 * The first of a label's six places (above the line as it reads, then below; centred, then at its
 * start, then at its end) whose box stays inside `ring`, off every box of `walls` and `taken`; each
 * charged before it is tested. `undefined` when none is clear or the work is spent.
 */
function place(
  value: string,
  ink: number,
  a: Point,
  b: Point,
  sizes: RenderSizes,
  ring: readonly Point[],
  walls: readonly Box[],
  taken: readonly Box[],
  spend: (n: number) => boolean,
): ReturnType<typeof labelPrim> | undefined {
  for (const side of [1, -1])
    for (const end of [0, -1, 1]) {
      if (!spend(4 * ring.length + walls.length + taken.length)) return undefined;
      const prim = labelPrim(value, a, b, sizes, side, end);
      const { rect, box } = textBox(prim, ink);
      if (rect.every((p) => pointInPolygon(p.x, p.y, ring)) && ![...walls, ...taken].some((o) => boxesMeet(box, o)))
        return prim;
    }
  return undefined;
}
