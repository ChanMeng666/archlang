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
import { loadOpenings, openingUrl } from "./opening-reader.js";
import { soon } from "./site-keeps.js";
import { remodelJoints } from "./compiler.js";
import type { LibFiles } from "./libs.js";

export interface WallPath {
  span: string;
  /** Nonzero winding. Empty when another wall owns the entire fill.
   * Absent only for the centreline fallback, before any join. */
  body?: string;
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
function bodies(layers: RWall[][]): Map<RWall, string> {
  const paths = new Map<RWall, string>();
  for (const layer of layers) {
    if (!layer.length) continue;
    const { material, hatchAngle, hatchScale } = layer[0];
    const faces = new WallFaces();
    const set = layer.map((w, i) => {
      const face = String(i);
      faces.push(face);
      return { ...w, material, hatchAngle, hatchScale, face };
    });
    // As in lowerWallSet, a square T between new and existing work belongs
    // to the through wall. The source coordinates below stay unchanged.
    const joined = joinWallSet(remodelJoints(set), [hatchKey(hatchOf(set[0]))], {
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

/** The worker sends the lines before starting the expensive join. The page
 * may request just those lines if it cannot start a worker at all. */
type Detail = "lines" | "full" | ((lines: WallPath[]) => void);

export function wallPaths(
  source: string,
  opts: { world?: World },
  level?: number | null,
  detail: Detail = "full",
): Map<number | null, WallPath[]> {
  const { ir, levels } = resolvePlan(source, opts);
  const pages = new Map<number | null, WallPath[]>();
  if (!ir) return pages;
  for (const page of levels.length ? levels : [{ ir }]) {
    if (level !== undefined && (page.ir.level ?? null) !== level) continue;
    const paths: WallPath[] = [];
    pages.set(page.ir.level ?? null, paths);
    // Match the two passes in scene-build. An opening can have a new host
    // after demolition. Only the dashed layer uses the original hosts.
    const layers = [page.ir.walls];
    if (page.ir.drawn) layers.push(page.ir.drawn.walls.filter((w) => w.status === "demolish"));
    const local: RWall[] = [];
    for (const layer of layers) {
      for (const wall of layer) {
        const { span, thickness } = wall;
        if (!span || wall._file !== undefined || wall.points.length < 2 || wall._derived?.open?.whole) continue;
        local.push(wall);
        paths.push({
          span: `${span.start}:${span.end}`,
          ...centreline(wall),
          thickness,
          ...(wall.status === "demolish" ? { demolish: true } : {}),
        });
      }
    }
    if (detail === "lines") continue;
    if (typeof detail === "function") detail(paths);
    const fills = bodies(layers);
    for (const [i, wall] of local.entries()) paths[i].body = fills.get(wall) ?? "";
  }
  return pages;
}

export interface WallRequest {
  source: string;
  level: number | null;
  files?: LibFiles;
  openingUrl?: string;
}

export function resolvePage({ source, level, files }: WallRequest, detail: Detail = "full"): WallPath[] {
  const opts = files ? { world: makeVirtualWorld({ ...files }) } : {};
  return wallPaths(source, opts, level, detail).get(level) ?? [];
}

// Keep the main-thread fallback separate from the full worker entry.
export const resolveLines = (job: WallRequest) => resolvePage(job, "lines");

export type WallReply = "ready" | "failed" | { lines: WallPath[] } | { bodies: string[] };

// Load the worker by the lazy module's own URL, as the compile worker does.
// Both share the built compiler chunks. Neither path here needs the lint rules.
export const WALL_WORKER_URL = import.meta.url;
if (typeof document === "undefined" && typeof self !== "undefined") {
  const send = (reply: WallReply) => self.postMessage(reply);
  self.onmessage = async (event: MessageEvent<WallRequest>) => {
    if (event.data.openingUrl && !openingUrl) {
      try {
        await loadOpenings(event.data.openingUrl, soon);
      } catch {
        // Do not return a partial overlay from a worker missing a required resource.
        send("failed");
        return;
      }
    }
    // postMessage snapshots the lines synchronously. Send only the missing
    // bodies after the join, in the same local wall order.
    const paths = resolvePage(event.data, (lines) => send({ lines }));
    send({ bodies: paths.map((w) => w.body!) });
  };
  send("ready");
}
