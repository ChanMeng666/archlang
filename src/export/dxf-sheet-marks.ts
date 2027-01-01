/** The sheet marks a DXF carries beside the plan: the north arrow and the title block. */

import type { Point } from "../ast.js";
import { northBearingDeg } from "../algebra/d4.js";
import { historicalNorth, northWordAt, titleRowLines } from "../chrome-layout.js";
import type { Scene, SceneNode } from "../scene.js";

/** The north arrow's CAD layer. */
export const NORTH_ARROW_LAYER = "A-ANNO-NRTH";
/** The title block's CAD layer. */
export const TITLE_BLOCK_LAYER = "A-ANNO-TTLB";

/**
 * The north arrow and the title block as Scene nodes on their own layers, standing where the SVG and
 * the PDF draw them (`Scene.chrome`). Neither where the plan hides it (`north hidden`, `title hidden`),
 * nor on an axonometric view or a Scene with no `chrome`. The scale bar is never here: a DXF is at true
 * size, so its lengths are measured, and a bar drawn in model space says nothing of the plotted scale.
 */
export function sheetMarks(scene: Scene): SceneNode[] {
  const { chrome, sizes } = scene;
  if (!chrome || scene.view) return [];
  const out: SceneNode[] = [];
  const add = (layer: string, prim: SceneNode["prim"]) =>
    out.push({ layer: "annotations", layerName: layer, prim, paint: {} });
  const text = (layer: string, at: Point, value: string, size: number, anchor: "start" | "middle" | "end") =>
    add(layer, { t: "text", at, value, size, anchor, baseline: "central" });
  if (!scene.northHidden) {
    const { cx, cy, r, fs } = chrome.north ?? historicalNorth(scene.bounds, sizes.margin, sizes.refDim);
    const deg = northBearingDeg(scene.north);
    const rad = (deg * Math.PI) / 180;
    const [s, c] = [Math.sin(rad), Math.cos(rad)];
    const turned = (x: number, y: number): Point => ({ x: cx + x * c - y * s, y: cy + x * s + y * c });
    const pts = [turned(0, -r), turned(-r * 0.5, r * 0.6), turned(0, r * 0.25), turned(r * 0.5, r * 0.6)];
    add(NORTH_ARROW_LAYER, { t: "polygon", pts });
    // The word stays upright at the pointing end, as in the SVG.
    const word = scene.northLabel ?? "N";
    text(NORTH_ARROW_LAYER, northWordAt(cx, cy, r, fs, deg, word), word, fs, "middle");
  }
  const tb = chrome.titleBlock;
  if (tb) {
    const { x0, y0, w, h, rowH, fs, pad, rows } = tb;
    const at = (x: number, y: number): Point => ({ x: x0 + x, y });
    add(TITLE_BLOCK_LAYER, { t: "polygon", pts: [at(0, y0), at(w, y0), at(w, y0 + h), at(0, y0 + h)] });
    rows.forEach((row, i) => {
      const y = titleRowLines(tb, i);
      const top = y0 + rowH * i;
      if (i > 0) add(TITLE_BLOCK_LAYER, { t: "line", a: at(0, top), b: at(w, top) });
      text(TITLE_BLOCK_LAYER, at(pad, y.caption), row.k, fs * 0.8, "start");
      text(TITLE_BLOCK_LAYER, at(w - pad, y.value), row.v, fs, "end");
    });
  }
  return out;
}
