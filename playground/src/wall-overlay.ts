/** The sheet and the screen-only overlay have separate, synchronously transformed hosts.
 * Replacing a highlight mid-glide leaves both hosts and their animations running. */
import type { WallHit } from "./interact.js";
import type { WallPath } from "./wall-paths.js";

const NS = "http://www.w3.org/2000/svg";

/** Use precisely the fill shown for this wall, including the joined ends.
 * Shared boundaries go to the first local wall in resolved order. */
export function wallAt(paths: WallPath[], { point, demolitionPen }: WallHit): string | null {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  ctx.miterLimit = 4;
  let penHit: string | null = null;
  if (demolitionPen) ctx.lineWidth = demolitionPen;
  for (const wall of paths) {
    if (!wall.body || !!wall.demolish !== (demolitionPen !== undefined)) continue;
    const path = new Path2D(wall.body);
    if (ctx.isPointInPath(path, point.x, point.y)) return wall.span;
    // Accept the outer half of the dashed pen only after trying all the
    // fills. An internal seam has no pen to steal the neighbouring face.
    if (demolitionPen && !penHit && ctx.isPointInStroke(path, point.x, point.y)) penHit = wall.span;
  }
  return penHit;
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
    // Aggregate by statement for paint only. Even a loop with thousands of
    // placements needs just one compound path per stroke.
    let body = "";
    let line = "";
    let dots = "";
    for (const wall of paths) {
      if (wall.span !== span) continue;
      body += wall.body;
      line += wall.d;
      dots += wall.dots;
    }
    if (!line) return;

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
    layer.setAttribute("stroke-linejoin", "round");
    const stroke = (d: string, color: string, px: number) => {
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", d);
      path.setAttribute("stroke", color);
      path.style.strokeWidth = `calc(${px}px * var(--pg-k, 1))`;
      layer!.append(path);
      return path;
    };
    const paper = "var(--paper-panel)";
    const plum = "var(--plum-deep)";
    // This backing shows through openings and where another wall owns the fill.
    stroke(line, plum, 3);
    const fill = stroke(body, paper, 4);
    fill.classList.add("pg-wall-body");
    fill.setAttribute("fill", plum);
    fill.setAttribute("paint-order", "stroke");
    fill.setAttribute("opacity", "0.85");
    stroke(dots, plum, 8).setAttribute("stroke-linecap", "round");
    const vertices = stroke(dots, paper, 5);
    vertices.setAttribute("stroke-linecap", "round");
    vertices.classList.add("pg-wall-dots");
    stroke(line, paper, 1.5).classList.add("pg-wall-line");
    host.append(layer);
  };
}
