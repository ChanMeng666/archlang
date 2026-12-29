/** Live wall selection only. Leave the drawing and its stage alone. The
 * sibling overlay has the same border box, transform and plan coordinates. */
import type { WallPath } from "./wall-paths.js";

const NS = "http://www.w3.org/2000/svg";

/** Only called over real wall ink. The first local stroke in resolved order
 * wins a crossing. Use the very same square ends and mitres as the overlay. */
export function wallAt(paths: WallPath[], point: DOMPoint): string | null {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  ctx.lineCap = "square";
  ctx.miterLimit = 4;
  for (const wall of paths) {
    ctx.lineWidth = wall.thickness;
    if (ctx.isPointInStroke(new Path2D(wall.d), point.x, point.y)) return wall.span;
  }
  return null;
}

/** Paint only the chosen statement, including every placement or derived run.
 * Keep the casing legible even where the wall is narrower than one screen px. */
export function wallOverlay(stage: HTMLElement) {
  let layer: SVGSVGElement | undefined;
  let shown: string | null = null;
  let drawing: SVGSVGElement | null = null;
  // Follow direct moves and CSS glides alike. Pan/zoom changes the stage's
  // transform and its transition class together, before the next paint.
  new MutationObserver(() => {
    if (!layer) return;
    layer.style.transition = getComputedStyle(stage).transition;
    layer.style.transform = stage.style.transform;
  }).observe(stage, { attributeFilter: ["style", "class"] });
  return (paths: WallPath[] | undefined, span: string | null) => {
    const sheet = stage.querySelector("svg");
    if (sheet === drawing && shown === span) return;
    drawing = sheet;
    layer?.remove();
    layer = undefined;
    shown = span;
    if (!sheet || !paths || !span) return;
    for (const wall of paths) {
      if (wall.span !== span) continue;
      if (!layer) {
        layer = document.createElementNS(NS, "svg");
        layer.classList.add("pg-wall-mark");
        layer.setAttribute("aria-hidden", "true");
        layer.setAttribute("focusable", "false");
        layer.style.cssText =
          "position:absolute;top:0;left:0;transform-origin:0 0;pointer-events:none;border:1px solid transparent";
        layer.style.transform = stage.style.transform;
        for (const key of ["width", "height", "viewBox"]) layer.setAttribute(key, sheet.getAttribute(key)!);
        layer.setAttribute("fill", "none");
        layer.setAttribute("stroke-linecap", "square");
      }
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", wall.d);
      path.setAttribute("stroke", "var(--paper-panel)");
      path.style.strokeWidth = `calc(${wall.thickness}px + 4px * var(--pg-k, 1))`;
      layer.append(path);
      const body = path.cloneNode() as SVGPathElement;
      body.setAttribute("stroke", "var(--plum-deep)");
      body.style.strokeWidth = `max(${wall.thickness}px, 2px * var(--pg-k, 1))`;
      layer.append(body);
    }
    if (layer) stage.after(layer);
  };
}
