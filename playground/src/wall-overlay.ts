/** Live wall selection only. Leave the drawing and its stage alone. The
 * sibling overlay has the same border box, transform and plan coordinates. */
import type { WallPath } from "./wall-paths.js";

const NS = "http://www.w3.org/2000/svg";

/** Only called over real wall ink. The first local stroke in resolved order
 * wins a crossing. Only fall back to a square cap on a joined corner that
 * projects past both runs. A free end has no wall ink beyond the endpoint. */
export function wallAt(paths: WallPath[], point: DOMPoint): string | null {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  ctx.miterLimit = 4;
  let corner: string | null = null;
  for (const wall of paths) {
    const path = new Path2D(wall.d);
    ctx.lineWidth = wall.thickness;
    if (ctx.isPointInStroke(path, point.x, point.y)) return wall.span;
    if (!corner && !wall.d.endsWith("Z")) {
      ctx.lineCap = "square";
      if (ctx.isPointInStroke(path, point.x, point.y)) corner = wall.span;
      ctx.lineCap = "butt";
    }
  }
  return corner;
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
    // One path per thickness, even for thousands of instances of one statement.
    // Merge only for paint: picking still reads walls in the original order.
    const runs = new Map<number, string>();
    for (const wall of paths) {
      if (wall.span === span) runs.set(wall.thickness, (runs.get(wall.thickness) ?? "") + wall.d);
    }
    if (!runs.size) return;

    layer = document.createElementNS(NS, "svg");
    layer.classList.add("pg-wall-mark");
    layer.setAttribute("aria-hidden", "true");
    layer.setAttribute("focusable", "false");
    layer.style.cssText =
      "position:absolute;top:0;left:0;transform-origin:0 0;pointer-events:none;border:1px solid transparent";
    layer.style.transform = stage.style.transform;
    for (const key of ["width", "height", "viewBox"]) {
      const value = sheet.getAttribute(key);
      if (value !== null) layer.setAttribute(key, value);
    }
    layer.setAttribute("fill", "none");
    layer.setAttribute("stroke-linecap", "butt");
    layer.setAttribute("opacity", "0.8");
    const bodies = document.createElementNS(NS, "g");
    for (const [thickness, d] of runs) {
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", d);
      path.setAttribute("stroke", "var(--paper-panel)");
      path.style.strokeWidth = `calc(${thickness}px + 4px * var(--pg-k, 1))`;
      layer.append(path);
      const body = path.cloneNode() as SVGPathElement;
      body.setAttribute("stroke", "var(--plum-deep)");
      body.style.strokeWidth = `max(${thickness}px, 2px * var(--pg-k, 1))`;
      bodies.append(body);
    }
    // All casings below all bodies, so a partition never cuts a ring in two.
    layer.append(bodies);
    stage.after(layer);
  };
}
