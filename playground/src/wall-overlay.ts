/** The sheet and the screen-only overlay have separate, synchronously transformed hosts.
 * Replacing a highlight mid-glide leaves both hosts and their animations running. */
import type { WallHit } from "./interact.js";
import type { WallPath } from "./wall-paths.js";

const NS = "http://www.w3.org/2000/svg";

/** The first local stroke on the clicked layer in resolved order
 * wins a crossing. Only fall back to a square cap on a joined corner that
 * projects past both runs. A free end has no wall ink beyond the endpoint. */
export function wallAt(paths: WallPath[], { point, demolitionPen }: WallHit): string | null {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  ctx.miterLimit = 4;
  let corner: string | null = null;
  for (const wall of paths) {
    if (!!wall.demolish !== (demolitionPen !== undefined)) continue;
    const path = new Path2D(wall.d);
    // A dashed face is centred on the edge of the body. Accept its outer half too.
    ctx.lineWidth = wall.thickness + (demolitionPen ?? 0);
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
  const host = stage.parentElement!.querySelector<HTMLElement>(".pz-overlay")!;
  return (paths: WallPath[] | undefined, span: string | null) => {
    const sheet = stage.querySelector("svg");
    if (sheet === drawing && shown === span) return;
    drawing = sheet;
    layer?.remove();
    layer = undefined;
    shown = paths ? span : null;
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
    layer.style.cssText = "display:block;pointer-events:none;border:1px solid transparent";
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
    host.append(layer);
  };
}
