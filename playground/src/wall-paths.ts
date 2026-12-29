/** The editor's wall geometry (RM9.692). Wall fills are unions, so no single span
 * belongs on them. resolvePlan also has the source ranges that the walls facts omit.
 * Read its memo just after lint, before the worker sends the drawing to the page. */
import { resolvePlan, type RWall, type World } from "archlang";

export interface WallPath {
  span: string;
  d: string;
  thickness: number;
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

export function wallPaths(source: string, opts: { world?: World }): Map<number | null, WallPath[]> {
  const { ir, levels } = resolvePlan(source, opts);
  const pages = new Map<number | null, WallPath[]>();
  if (!ir) return pages;
  for (const page of levels.length ? levels : [{ ir }]) {
    const paths: WallPath[] = [];
    pages.set(page.ir.level ?? null, paths);
    // The drawing includes demolition. A derived piece carries its generator's
    // span. A library can have exactly the same offsets as a local wall.
    for (const wall of (page.ir.drawn ?? page.ir).walls) {
      const { span, thickness } = wall;
      if (!span || wall._file !== undefined || wall.points.length < 2 || wall._derived?.open?.whole) continue;
      paths.push({ span: `${span.start}:${span.end}`, d: centreline(wall), thickness });
    }
  }
  return pages;
}
