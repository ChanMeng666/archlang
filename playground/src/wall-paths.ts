/** On-demand wall geometry. The joined SVG and Scene have no individual wall spans.
 * Resolve only after a wall click or a caret on an authored wall. With imports each
 * link creates a new plan, so even a warm parser may need a full resolution. */
import {
  type Arc,
  type EdgeLoop,
  hatchKey,
  hatchOf,
  joinWallSet,
  makeVirtualWorld,
  type Point,
  resolvePlan,
  type RWall,
  type World,
} from "archlang";
import type { LibFiles } from "./libs.js";

export interface WallPath {
  span: string;
  /** The wall's share of the drawn solid, with its holes. SVG and Path2D both use nonzero winding. */
  body: string;
  /** Centreline and vertices in plan mm, independent of the joined faces. */
  d: string;
  dots: string;
  thickness: number;
  demolish?: true;
}

const xy = (p: Point) => `${p.x} ${p.y}`;

/** Positive sweep is clockwise on the page. A join can merge a whole circle
 * into one edge. SVG skips arcs whose endpoints coincide, so give it two halves. */
function segment(to: Point, arc?: Arc): string {
  if (!arc) return `L${xy(to)}`;
  const { a, b, r, sweep, center } = arc;
  const circle = a.x === b.x && a.y === b.y;
  const command = `A${r} ${r} 0 ${!circle && Math.abs(sweep) > Math.PI ? 1 : 0} ${sweep > 0 ? 1 : 0} `;
  const half = circle ? `${command}${2 * center.x - a.x} ${2 * center.y - a.y}` : "";
  return half + command + xy(to);
}

function bodyPath(loops: EdgeLoop[]): string {
  let d = "";
  for (const loop of loops) {
    const first = loop[0];
    d += `M${xy(first.t === "arc" ? first.arc.a : first.a)}`;
    for (const edge of loop) d += edge.t === "arc" ? segment(edge.arc.b, edge.arc) : segment(edge.b);
    d += "Z";
  }
  return d;
}

/** The core looks up each candidate's rank in this ordered list to break
 * ties. Face names here are the wall indices themselves. Keep those lookups
 * constant-time even on a storey with thousands of nearby walls. */
class WallFaces extends Array<string> {
  override indexOf(face: string, from = 0): number {
    const i = Number(face);
    return from === 0 && this[i] === face ? i : super.indexOf(face, from);
  }
}

/** Join the two drawing layers separately. Keep the resolved points (the core's
 * end faces are keyed by them), openings and imported neighbours. Use a single
 * hatch so the split never allocates walls × materials. */
function bodies(walls: RWall[]): Map<RWall, string> {
  const paths = new Map<RWall, string>();
  for (const demolished of [false, true]) {
    const layer = walls.filter((w) => (w.status === "demolish") === demolished);
    if (!layer.length) continue;
    const { material, hatchAngle, hatchScale } = layer[0];
    const faces = new WallFaces();
    const set = layer.map((w, i) => {
      const face = String(i);
      faces.push(face);
      return { ...w, material, hatchAngle, hatchScale, face };
    });
    const joined = joinWallSet(set, [hatchKey(hatchOf(set[0]))], {
      faceOf: (w) => w.face,
      faces,
    });
    for (const { face, loops } of joined?.result.split?.fills ?? []) {
      paths.set(layer[Number(face)], bodyPath(loops));
    }
  }
  return paths;
}

/** One round-capped zero-length subpath per vertex, including collinear
 * points the joinery merges away. A closed run marks its seam only once. */
function centreline({ points, arcs, closed }: RWall): Pick<WallPath, "d" | "dots"> {
  const first = points[0];
  const last = points[points.length - 1];
  const repeated = first.x === last.x && first.y === last.y;
  let d = `M${xy(first)}`;
  let dots = d + "h0";
  for (let i = 1; i < points.length; i++) {
    d += segment(points[i], arcs?.[i - 1]);
    if (!repeated || i < points.length - 1) dots += `M${xy(points[i])}h0`;
  }
  if ((closed || repeated) && points.length > 2) d += "Z";
  return { d, dots };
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
    const walls = (page.ir.drawn ?? page.ir).walls;
    const fills = bodies(walls);
    for (const wall of walls) {
      const { span, thickness } = wall;
      if (!span || wall._file !== undefined || wall.points.length < 2 || wall._derived?.open?.whole) continue;
      paths.push({
        span: `${span.start}:${span.end}`,
        body: fills.get(wall) ?? "",
        ...centreline(wall),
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
