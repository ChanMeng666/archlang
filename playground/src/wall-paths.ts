/** On-demand wall geometry. The joined SVG and Scene have no individual wall spans.
 * Resolve only after a wall click or a caret on an authored wall. With imports each
 * link creates a new plan, so even a warm parser may need a full resolution. */
import { makeVirtualWorld, resolvePlan, type RWall, type World } from "archlang";
import type { LibFiles } from "./libs.js";

export interface WallPath {
  span: string;
  d: string;
  thickness: number;
  demolish?: true;
}

/** A stroked centreline in plan mm, including the whole host across any openings.
 * Positive sweep is clockwise on the page. SVG and Path2D read the same commands. */
function centreline({ points, arcs, closed }: RWall): string {
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const arc = arcs?.[i - 1];
    d += arc ? `A${arc.r} ${arc.r} 0 ${Math.abs(arc.sweep) > Math.PI ? 1 : 0} ${arc.sweep > 0 ? 1 : 0} ` : "L";
    d += `${points[i].x} ${points[i].y}`;
  }
  // Two arcs can finish back at the first point without a closing segment.
  const first = points[0];
  const last = points[points.length - 1];
  const cycle = closed || (first.x === last.x && first.y === last.y);
  return cycle && points.length > 2 ? d + "Z" : d;
}

export function wallPaths(
  source: string,
  opts: { world?: World },
  level?: number | null,
): Map<number | null, WallPath[]> {
  const { ir, levels } = resolvePlan(source, opts);
  const pages = new Map<number | null, WallPath[]>();
  if (!ir) return pages;
  for (const page of levels.length ? levels : [{ ir }]) {
    if (level !== undefined && (page.ir.level ?? null) !== level) continue;
    const paths: WallPath[] = [];
    pages.set(page.ir.level ?? null, paths);
    // The drawing includes demolition. A derived piece carries its generator's
    // span. A library can have exactly the same offsets as a local wall.
    for (const wall of (page.ir.drawn ?? page.ir).walls) {
      const { span, thickness } = wall;
      if (!span || wall._file !== undefined || wall.points.length < 2 || wall._derived?.open?.whole) continue;
      paths.push({
        span: `${span.start}:${span.end}`,
        d: centreline(wall),
        thickness,
        ...(wall.status === "demolish" ? { demolish: true } : {}),
      });
    }
  }
  return pages;
}

export interface WallRequest {
  source: string;
  level: number | null;
  files?: LibFiles;
}

export function resolvePage({ source, level, files }: WallRequest): WallPath[] {
  const opts = files ? { world: makeVirtualWorld({ ...files }) } : {};
  return wallPaths(source, opts, level).get(level) ?? [];
}

// Load the worker by the lazy module's own URL, as the compile worker does.
// Both share the built compiler chunks. Neither path here needs the lint rules.
export const WALL_WORKER_URL = import.meta.url;
if (typeof document === "undefined" && typeof self !== "undefined") {
  self.onmessage = (event: MessageEvent<WallRequest>) => self.postMessage(resolvePage(event.data));
}
