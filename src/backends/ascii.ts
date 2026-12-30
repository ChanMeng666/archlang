/**
 * ASCII backend — a pure, zero-dependency serializer of the {@link Scene} to a
 * fixed-width text floor plan.
 *
 * This is the one backend a sandboxed, text-only agent can actually *read* without
 * rasterizing anything: it draws walls, door/window openings, furniture markers and
 * room labels into a character grid. It is deliberately coarse — the precise facts
 * live in `describe()`; this is the "glance at the plan" channel.
 *
 * Determinism (a hard invariant — goldens are byte-asserted):
 *   - No optional deps, no Node APIs, no time, no randomness.
 *   - A single **fixed integer mm→cell map** with NO floating-point accumulation:
 *     a point (x,y) in the scene's mm bbox `[minX,minY]..[maxX,maxY]` lands in
 *         col = floor((x - minX) * cols / W)   (clamped to 0..cols-1)
 *         row = floor((y - minY) * rows / H)   (clamped to 0..rows-1)
 *     where W = max(1, maxX-minX), H = max(1, maxY-minY). Each cell is computed
 *     from the raw coordinate by one multiply + one divide + one floor — there is
 *     no running sum, so the same mm coordinate always maps to the same cell
 *     regardless of draw order or which primitive references it.
 *
 * Grid sizing preserves the plan's aspect ratio. A character cell reads ~2:1 tall,
 * so `rows ≈ cols * (H/W) / 2`. When that would exceed the row cap we clamp rows
 * and recompute cols back from rows (again ×2 for the cell aspect) so a very tall
 * plan is scaled down rather than squashed.
 *
 * Furniture markers rely on the opt-in `annotate` metadata (`elementId`/
 * `elementKind`, stamped by `toScene` under `compile(src, { annotate: true })`) —
 * it is the only way to recover a fixture's category/identity from the otherwise
 * geometry-only Scene. Without it the renderer still draws walls, openings, room
 * rectangles/labels, and *labelled* furniture; fixture glyphs are simply omitted.
 *
 * Pass 2 carves an opening from its one unstroked cover polygon only.
 */

import { isCoreBand } from "../export/core-band.js";
import type { Point } from "../ast.js";
import type { PathLoop, Scene, SceneNode, ScenePrim } from "../scene.js";
import { arcPointAt, arcTessellate } from "../geometry/arc.js";
import { arcFromPrimitive } from "../geometry/arc-primitive.js";
import { polygonArea, polygonLabelPoint } from "../geometry/polygon.js";
import { maxOf, minOf, pushAll } from "../many.js";
import { BIDI_CONTROLS } from "../diagnostics-format.js";
import { plainText } from "../text-safe.js";
import { OUTDOOR_LAYERS } from "../elements/outdoor.js";
import { cellChars, cellsOf } from "./cell-width.js";

// RTL letters and Arabic numbers can carry a neutral wall into the same directional run.
// Check only the visible part of a name after cutting it to its floor.
const RTL =
  /[\u05be\u05c0\u05c3\u05c6\u05d0-\u05ea\u05ef-\u05f4\u0600-\u0605\u0608\u060b\u060d\u061b-\u064a\u0660-\u0669\u066b-\u066f\u0671-\u06d5\u06dd\u06e5\u06e6\u06ee\u06ef\u06fa-\u070d\u070f\u0710\u0712-\u072f\u074d-\u07a5\u07b1\u07c0-\u07ea\u07f4\u07f5\u07fa\u07fe-\u0815\u081a\u0824\u0828\u0830-\u083e\u0840-\u0858\u085e\u0860-\u086a\u0870-\u088f\u08a0-\u08c9\ufb1d\ufb1f-\ufbc2\ufbd3-\ufd3d\ufd50-\ufdc7\ufdf0-\ufdfc\ufe70-\ufefc\u{10800}-\u{10d23}\u{10e80}-\u{10fff}\u{1e800}-\u{1e943}\u{1e94b}-\u{1e95f}\u{1ec71}-\u{1eebb}]/u;

export interface AsciiOptions {
  /** Target grid width in characters (default 80). Clamped to ≥ 1. */
  cols?: number;
  /** Glyph set: box-drawing `unicode` (default) or portable `ascii`. */
  charset?: "unicode" | "ascii";
}

/** The glyph roles per charset: horizontal wall, vertical wall, crossing, door, window, and the end of a cut name. */
interface Glyphs {
  h: string;
  v: string;
  x: string;
  door: string;
  window: string;
  cut: string;
  /** Membership test set for "is this cell currently a wall glyph?" (junction logic). */
  walls: Set<string>;
}

const UNICODE: Glyphs = { h: "─", v: "│", x: "┼", door: "·", window: "=", cut: "…", walls: new Set(["─", "│", "┼"]) };
const ASCII: Glyphs = { h: "-", v: "|", x: "+", door: "o", window: "=", cut: "~", walls: new Set(["-", "|", "+"]) };

const SPACE = " ";
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** First alphanumeric of a string, uppercased — the furniture marker glyph. */
function firstAlnum(s: string): string {
  const m = /[A-Za-z0-9]/.exec(s);
  return m ? m[0]!.toUpperCase() : "*";
}

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Walk from one jamb to the other on both faces. A reversed joined cut
 * starts with a jamb. One face can cross a join the other never reaches. */
function sectorCentreline(loop: PathLoop | undefined): Array<[Point, Point]> {
  if (!loop) return [];
  const first = loop.edges[0];
  const reverseStart = first?.t === "line";
  const edges = reverseStart ? [...loop.edges.slice(1), first] : loop.edges;
  let from = reverseStart ? first.to : loop.start;
  const faces: Point[][] = [[]];
  for (const e of edges) {
    if (e.t === "line") faces.push([]);
    else {
      const arc = arcFromPrimitive({ center: e.center, r: e.r, start: from, end: e.to, sweep: e.sweep });
      for (let i = 0; i <= 8; i++) faces[faces.length - 1]!.push(arcPointAt(arc, i / 8));
    }
    from = e.to;
  }
  const [out, back] = faces;
  if (faces.length !== 3 || !out?.length || !back?.length) return [];
  back.reverse();
  if (out.length === back.length) {
    const mids = out.map((p, i) => midpoint(p, back[i]!));
    return mids.slice(1).map((p, i) => [mids[i]!, p]);
  }
  // Pair equal fractions of distance, not vertex indices. Each cursor
  // advances once along its face, including repeated points at joins.
  const walk = (pts: Point[]) => {
    const length = (i: number) => Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    const total = pts.reduce((sum, _, i) => (i ? sum + length(i) : 0), 0);
    let i = 1,
      start = 0;
    return (fraction: number) => {
      const d = fraction * total;
      while (i < pts.length - 1 && start + length(i) < d) start += length(i++);
      const a = pts[i - 1]!,
        b = pts[i]!;
      const t = length(i) ? (d - start) / length(i) : 0;
      return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
    };
  };
  const outer = walk(out),
    inner = walk(back);
  const count = Math.max(out.length, back.length) - 1;
  const mids = Array.from({ length: count + 1 }, (_, i) => midpoint(outer(i / count), inner(i / count)));
  return mids.slice(1).map((p, i) => [mids[i]!, p]);
}

/** All defining points of a primitive (for bounding-box accumulation). */
function pointsOf(prim: ScenePrim): Point[] {
  switch (prim.t) {
    case "polygon":
      return prim.pts;
    case "line":
      return [prim.a, prim.b];
    case "region":
      return prim.loops.flat();
    // Its vertices plus each arc's APEX — the drawn curve, never an arc's centre. A path is a
    // closed outline, so the centre is a construction point: a four-centre oval's side arcs
    // (a fixture glyph's WC bowl) are centred OUTSIDE the shape, and boxing them would drag a
    // furniture marker off its symbol. The `arc` case below keeps its centre — a door swing's
    // centre is its hinge, which is drawn. Same rule as `label-placement.ts`'s `primBBox`.
    case "path":
      return prim.loops.flatMap((lp) => {
        const pts: Point[] = [lp.start];
        let from = lp.start;
        for (const e of lp.edges) {
          if (e.t === "arc") {
            const mx = from.x + e.to.x - 2 * e.center.x;
            const my = from.y + e.to.y - 2 * e.center.y;
            const len = Math.hypot(mx, my);
            if (len > 0) pts.push({ x: e.center.x + (mx / len) * e.r, y: e.center.y + (my / len) * e.r });
          }
          pts.push(e.to);
          from = e.to;
        }
        return pts;
      });
    case "hatch":
      return prim.region.flat();
    case "arc":
      return [prim.start, prim.end, prim.center];
    case "circle":
      return [
        { x: prim.center.x - prim.r, y: prim.center.y - prim.r },
        { x: prim.center.x + prim.r, y: prim.center.y + prim.r },
      ];
    case "text":
      return [prim.at];
  }
}

/** Closed/open polylines a primitive contributes as *strokable* wall linework. */
function polylinesOf(prim: ScenePrim): Array<{ pts: Point[]; closed: boolean }> {
  switch (prim.t) {
    case "polygon":
      return [{ pts: prim.pts, closed: true }];
    case "region":
      return prim.loops.map((l) => ({ pts: l, closed: true }));
    // One closed polyline per loop. A curved edge rasterizes as its TESSELLATION, the
    // same concession the `arc` case below makes — the ASCII grid has no curve to draw
    // with, and the tessellator is the one in `geometry/arc.ts` so the vertex-count rule
    // is shared rather than re-invented here.
    case "path":
      return prim.loops.map((lp) => {
        const pts: Point[] = [lp.start];
        let from = lp.start;
        for (const e of lp.edges) {
          if (e.t === "arc") {
            const tess = arcTessellate(
              arcFromPrimitive({ center: e.center, r: e.r, start: from, end: e.to, sweep: e.sweep }),
            );
            for (let i = 1; i < tess.length; i++) pts.push(tess[i]!);
          } else {
            pts.push(e.to);
          }
          from = e.to;
        }
        // The closing edge is already present, so its endpoint duplicates the start.
        if (pts.length > 1) pts.pop();
        return { pts, closed: true };
      });
    case "hatch":
      return prim.region.map((l) => ({ pts: l, closed: true }));
    case "line":
      return [{ pts: [prim.a, prim.b], closed: false }];
    case "arc":
      // A CURVED WALL FACE rasterizes as its tessellation. This is reached only for arcs
      // on the wall passes (the caller filters to `wallFill`/`wallFace`); a door swing
      // arc lives on the `doors` pass and never reaches here, so a plan with no curved
      // walls rasterizes exactly as if this arm did not exist.
      return [{ pts: arcTessellate(arcFromPrimitive(prim)), closed: false }];
    default:
      return []; // text contributes no wall linework
  }
}

type TextPrim = Extract<ScenePrim, { t: "text" }>;

/** A room's floor, with the name and the area figure the drawing wrote for it. */
interface RoomFloor {
  node: SceneNode;
  name?: TextPrim;
  stamp?: TextPrim;
}

/**
 * Every room's floor with its own label. A room draws one floor outline (a hatch over it is not one)
 * and, on the `labels` pass, its name when it has one and then always its area figure, the one text
 * with no `weight`. Under `annotate` the two are paired by `elementId`. Without it by order: rooms are
 * drawn one after another, so the k-th figure ends the k-th room's label. A Scene whose figures do
 * not match its floors (built by hand) gives each name to the first unnamed floor it stands on.
 */
function roomFloors(nodes: readonly SceneNode[], isGround: (n: SceneNode) => boolean): RoomFloor[] {
  const rooms: RoomFloor[] = [];
  const byId = new Map<string, RoomFloor>();
  for (const node of nodes) {
    if (node.layer !== "floor" || node.prim.t === "hatch" || isGround(node)) continue;
    const room: RoomFloor = { node };
    rooms.push(room);
    if (node.elementId !== undefined) byId.set(node.elementId, room);
  }
  const unowned: Omit<RoomFloor, "node">[] = [];
  let open: Omit<RoomFloor, "node"> | undefined;
  for (const node of nodes) {
    const { prim, elementId } = node;
    if (node.layer !== "labels" || prim.t !== "text" || isGround(node)) continue;
    const part: Omit<RoomFloor, "node"> = prim.weight === undefined ? { stamp: prim } : { name: prim };
    if (elementId !== undefined) Object.assign(byId.get(elementId) ?? {}, part);
    else if (part.name || !open) {
      unowned.push(part);
      open = part.name && part;
    } else {
      open.stamp = part.stamp;
      open = undefined;
    }
  }
  const inOrder = unowned.length === rooms.length && unowned.every((l) => l.stamp);
  unowned.forEach((label, k) => {
    const { name } = label;
    const room = inOrder ? rooms[k] : name && rooms.find((r) => !r.name && standsOn(r.node.prim, name.at));
    if (room) Object.assign(room, label);
  });
  return rooms;
}

/** The stretches of a floor along the row at `y`, left to right: each from where it is entered to where it is left. */
function floorSpans(prim: ScenePrim, y: number): [number, number][] {
  if (prim.t === "circle") {
    const half = Math.sqrt(prim.r * prim.r - (y - prim.center.y) ** 2);
    return half > 0 ? [[prim.center.x - half, prim.center.x + half]] : []; // a row past the circle is NaN
  }
  const xs: number[] = [];
  for (const { pts } of polylinesOf(prim)) {
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [a, b] = [pts[i]!, pts[j]!];
      if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
    }
  }
  xs.sort((a, b) => a - b);
  return xs.flatMap((x, k): [number, number][] => (k % 2 === 0 ? [[x, xs[k + 1]!]] : []));
}

/** A floor's area, to tell a room from the one it lies in. */
const floorArea = (prim: ScenePrim): number =>
  prim.t === "circle" ? Math.PI * prim.r * prim.r : polygonArea(polylinesOf(prim)[0]?.pts ?? []);

/** Does `p` stand on the floor? */
const standsOn = (prim: ScenePrim, p: Point): boolean => floorSpans(prim, p.y).some(([l, r]) => l <= p.x && p.x < r);

/** A point on the floor from its shape: where the drawing would first put a label. */
const floorPoint = (prim: ScenePrim): Point =>
  prim.t === "circle" ? prim.center : polygonLabelPoint(polylinesOf(prim)[0]?.pts ?? []);

/**
 * Render a {@link Scene} to a fixed-width ASCII floor plan (trailing newline).
 * Pure & deterministic; see the module header for the exact mm→cell rule.
 */
export function renderAscii(scene: Scene, opts: AsciiOptions = {}): string {
  const g = opts.charset === "ascii" ? ASCII : UNICODE;
  const b = scene.bounds;
  const W = Math.max(1, b.maxX - b.minX);
  const H = Math.max(1, b.maxY - b.minY);

  // Grid dimensions (aspect-preserving; char cell ≈ 2:1 tall). If rows would exceed
  // the cap, clamp rows and recompute cols from rows so the plan scales, not squashes.
  const ROW_CAP = 48;
  let cols = Math.max(1, Math.floor(opts.cols ?? 80));
  let rows = Math.max(1, Math.round((cols * H * 0.5) / W));
  if (rows > ROW_CAP) {
    rows = ROW_CAP;
    cols = Math.max(1, Math.round((rows * W * 2) / H));
  }

  // The single, accumulation-free mm→cell map (see header).
  const colOf = (x: number): number => clamp(Math.floor(((x - b.minX) * cols) / W), 0, cols - 1);
  const rowOf = (y: number): number => clamp(Math.floor(((y - b.minY) * rows) / H), 0, rows - 1);

  const grid: string[][] = Array.from({ length: rows }, () => new Array<string>(cols).fill(SPACE));
  const inB = (c: number, r: number): boolean => r >= 0 && r < rows && c >= 0 && c < cols;

  /** Set a wall cell, resolving crossings to the junction glyph. */
  const plotWall = (c: number, r: number, glyph: string): void => {
    if (!inB(c, r)) return;
    const cur = grid[r]![c]!;
    if (cur === SPACE || cur === glyph) {
      grid[r]![c] = glyph;
    } else if (g.walls.has(cur)) {
      grid[r]![c] = g.x; // two wall runs meet → crossing
    } else {
      grid[r]![c] = glyph;
    }
  };

  /** Overwrite a cell unconditionally (openings, furniture, labels). */
  const plotOver = (c: number, r: number, ch: string): void => {
    if (inB(c, r)) grid[r]![c] = ch;
  };

  /** Bresenham raster of a cell segment, calling `plot` on each cell. */
  const line = (c0: number, r0: number, c1: number, r1: number, plot: (c: number, r: number) => void): void => {
    const dx = Math.abs(c1 - c0);
    const dy = Math.abs(r1 - r0);
    const sx = c0 < c1 ? 1 : -1;
    const sy = r0 < r1 ? 1 : -1;
    let err = dx - dy;
    let c = c0;
    let r = r0;
    for (;;) {
      plot(c, r);
      if (c === c1 && r === r1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        c += sx;
      }
      if (e2 < dx) {
        err += dx;
        r += sy;
      }
    }
  };

  /** Stroke one polyline as wall linework (glyph chosen per edge's dominant axis). */
  const strokeWall = (pts: Point[], closed: boolean): void => {
    const n = pts.length;
    if (n < 2) return;
    const edge = (a: Point, b: Point): void => {
      const c0 = colOf(a.x);
      const r0 = rowOf(a.y);
      const c1 = colOf(b.x);
      const r1 = rowOf(b.y);
      const glyph = Math.abs(c1 - c0) >= Math.abs(r1 - r0) ? g.h : g.v;
      line(c0, r0, c1, r1, (c, r) => plotWall(c, r, glyph));
    };
    for (let i = 0; i + 1 < n; i++) edge(pts[i]!, pts[i + 1]!);
    if (closed && n > 2) edge(pts[n - 1]!, pts[0]!);
  };

  // ---- Pass 1: walls (base linework) ----
  for (const node of scene.nodes) {
    if (node.layer !== "wallFill" && node.layer !== "wallFace") continue;
    // A `load_bearing` wall's core band (RM9.63) is fills, not wall linework: a text plan has no
    // way to show the annotation, so the wall reads as it does without it.
    if (isCoreBand(node)) continue;
    for (const pl of polylinesOf(node.prim)) strokeWall(pl.pts, pl.closed);
  }

  // ---- Pass 2: openings (overwrite wall cells along each opening centerline) ----
  for (const node of scene.nodes) {
    // A cased `opening` is a leaf-less *gap*, so it carves the wall exactly like a
    // doorway — it must not read as the window glyph (which is what an `openings`
    // node on the old `windows` pass used to draw).
    const ch =
      node.layer === "doors" || node.layer === "openings" ? g.door : node.layer === "windows" ? g.window : null;
    // The cover polygon only — and the cover is the opening's one UNSTROKED polygon. Every
    // other polygon on these passes is drawn ink with a stroke (a hinged leaf slab, a
    // sliding/barn/bifold/pocket/garage panel, a garage door's overhead projection, a
    // window sill), and its axis is not the doorway: read as one, a leaf standing open in
    // the room or a projection parked across a garage carved a row of `·` through the floor.
    if (ch === null || node.paint.stroke !== undefined) continue;
    // On a curved wall the cover is an annular sector (`spanSectorLoop`): carve along its centreline.
    if (node.prim.t === "path") {
      for (const [a, c] of sectorCentreline(node.prim.loops[0])) {
        line(colOf(a.x), rowOf(a.y), colOf(c.x), rowOf(c.y), (cc, rr) => plotOver(cc, rr, ch));
      }
      continue;
    }
    if (node.prim.t !== "polygon") continue;
    const p = node.prim.pts;
    if (p.length < 4) continue;
    const a = midpoint(p[0]!, p[3]!); // jamb A (mid of the two "start" corners)
    const c = midpoint(p[1]!, p[2]!); // jamb B (mid of the two "end" corners)
    line(colOf(a.x), rowOf(a.y), colOf(c.x), rowOf(c.y), (cc, rr) => plotOver(cc, rr, ch));
  }

  /** The cells of a wall, door or window glyph, which a room's name keeps off. */
  const taken = grid.map((row) => row.map((c) => c !== SPACE));

  // ---- Pass 3: furniture (one uppercase marker per item, later element wins) ----
  interface FurnGroup {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    label?: string;
    idKey?: string;
  }
  const furn = new Map<string, FurnGroup>();
  let anon = 0;
  /**
   * Is this node part of the GROUND layer — an `outdoor` surface, a balcony rail or
   * a `fence`?
   *
   * Read by two passes below, which is why it is one predicate rather than two copies of
   * a layer-name test: pass 3 must not read a fence as furniture, and pass 4 must not
   * read a lawn as a room or borrow its name for one.
   */
  const isGround = (n: SceneNode): boolean => n.layerName !== undefined && OUTDOOR_LAYERS.includes(n.layerName);
  for (const node of scene.nodes) {
    if (node.layer !== "furniture") continue;
    // A `fence` and a balcony RAIL ride this pass for z-order (above the ground fills,
    // below the wall poché) and are not furniture. Without this they were reduced to a
    // single letter at the centre of the run — an `F` floating in the middle of a garden,
    // which reads as a piece of furniture that is not there. The ground has no ASCII
    // representation at all, by the same rule that omits fixture glyphs: this backend
    // draws walls, openings, room names and labelled furniture, and nothing else.
    if (isGround(node)) continue;
    // Group a fixture's several glyph primitives into one item via the annotate id;
    // without annotate, only a labelled item's text node identifies an item.
    const key = node.elementId ?? (node.prim.t === "text" ? `#${anon++}` : null);
    if (key === null) continue; // fixture glyph without annotate → not identifiable, skip
    let grp = furn.get(key);
    if (!grp) {
      grp = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, idKey: node.elementId };
      furn.set(key, grp);
    }
    for (const pt of pointsOf(node.prim)) {
      if (pt.x < grp.minX) grp.minX = pt.x;
      if (pt.y < grp.minY) grp.minY = pt.y;
      if (pt.x > grp.maxX) grp.maxX = pt.x;
      if (pt.y > grp.maxY) grp.maxY = pt.y;
    }
    if (node.prim.t === "text") grp.label = node.prim.value;
  }
  // Insertion order == scene (source) order, so a later, overlapping item overwrites.
  for (const grp of furn.values()) {
    if (!Number.isFinite(grp.minX)) continue;
    const src = grp.label ?? grp.idKey ?? "";
    const cx = (grp.minX + grp.maxX) / 2;
    const cy = (grp.minY + grp.maxY) / 2;
    plotOver(colOf(cx), rowOf(cy), firstAlnum(src));
  }

  // ---- Pass 4: room labels (drawn LAST so they stay readable) ----
  //
  // Each room's floor is paired with the label the drawing gave THAT room (`roomFloors`), and the name
  // is written where the drawing wrote it. Never by a box: an L-shaped room's box holds the room in
  // its notch, whose name it then took, and a lawn's box holds the whole house. The ground (an
  // `outdoor` surface) rides both passes too, and is neither a room to be named nor a name to borrow.
  const rowMiddle = (row: number): number => b.minY + ((row + 0.5) * H) / rows;
  /** The rows a floor reaches into. */
  const rowsOf = (floor: ScenePrim): number[] => {
    const ys = floor.t === "circle" ? [floor.center.y - floor.r, floor.center.y + floor.r] : [];
    for (const { pts } of polylinesOf(floor)) for (const p of pts) ys.push(p.y);
    if (ys.length === 0) return [];
    const top = rowOf(minOf(ys));
    return Array.from({ length: rowOf(maxOf(ys)) - top + 1 }, (_, i) => top + i);
  };
  // A name's own point, or the area figure's where the room has no name. A label the drawing led off its
  // floor has a leader there and none here, where it would name the neighbour it stands on: it goes back
  // to its own floor.
  const rooms = roomFloors(scene.nodes, isGround).map((room) => {
    const drawnAt = (room.name ?? room.stamp)?.at;
    return { ...room, at: drawnAt && standsOn(room.node.prim, drawnAt) ? drawnAt : floorPoint(room.node.prim) };
  });
  /** The area of the smallest room each cell belongs to: a room inside another keeps its cells for its own name. */
  const smallest = grid.map((row) => row.map(() => Infinity));
  for (const { node, at } of rooms) {
    const area = floorArea(node.prim);
    const claim = (row: number, y: number): void => {
      for (const [l, r] of floorSpans(node.prim, y))
        for (let c = colOf(l); c <= colOf(r); c++) smallest[row]![c] = Math.min(smallest[row]![c]!, area);
    };
    for (const row of rowsOf(node.prim)) claim(row, rowMiddle(row));
    claim(rowOf(at.y), at.y); // a floor thinner than a row may miss every row's middle
  }
  /** The cells of the names written so far, each with a cell of space at both ends. */
  const named = grid.map((row) => row.map(() => false));
  /** A stretch of cells for a name, and how far it stands from where the name would have been centred. */
  interface Spot {
    row: number;
    start: number;
    len: number;
    far: number;
  }
  /**
   * Where a name of `length` cells goes: the row, its first cell and how many cells it has. It stands on
   * the floor, a cell clear of the floor's edge, on no wall, door or window glyph, in no smaller room
   * that lies on the same floor, and off every name written before. Centred on `at` in its own row if it is whole there; else whole in the nearest row
   * that takes it, a row counting as two columns (the shape of a cell); else where the most of it shows.
   * A floor with no such cell at all (a corridor as thin as its walls' row) has it in its own row, over
   * the glyphs there but never over a name.
   */
  const nameSpot = (floor: ScenePrim, at: Point, length: number): Spot | undefined => {
    const [col, own, area] = [colOf(at.x), rowOf(at.y), floorArea(floor)];
    const spotsIn = (row: number, y: number, clear: boolean): Spot[] => {
      const out: Spot[] = [];
      for (const [l, r] of floorSpans(floor, y)) {
        const end = colOf(r);
        const free = (c: number): boolean =>
          c < end && !named[row]![c] && !(clear && (taken[row]![c] || smallest[row]![c]! < area));
        for (let c = colOf(l) + 1; c < end; c++) {
          const from = c;
          while (free(c)) c++;
          if (c === from) continue;
          const len = Math.min(length, c - from);
          const centred = col - Math.floor(len / 2);
          const start = clamp(centred, from, c - len);
          out.push({ row, start, len, far: 2 * Math.abs(row - own) + Math.abs(start - centred) });
        }
      }
      return out;
    };
    const best = (spots: readonly Spot[]): Spot | undefined =>
      spots.reduce<Spot | undefined>(
        (a, s) => (!a || s.len > a.len || (s.len === a.len && s.far < a.far) ? s : a),
        undefined,
      );
    const here = best(spotsIn(own, at.y, true));
    if (here?.len === length) return here;
    const spots = here ? [here] : [];
    for (const row of rowsOf(floor)) if (row !== own) pushAll(spots, spotsIn(row, rowMiddle(row), true));
    return best(spots) ?? best(spotsIn(own, at.y, false));
  };
  // A paragraph break ends the isolate just as surely as an authored PDI.
  const clean = (s?: string) => s?.replaceAll(BIDI_CONTROLS, "").replaceAll("\u2029", "");
  for (const { node, name, at } of rooms) {
    const label = clean(name?.value) || clean(node.elementId); // fall back to the room id (annotate)
    if (!label) continue;
    // The cells a terminal draws it in (`cell-width.ts`: two for a Chinese character), and never a
    // control character: a label reaches the grid verbatim from source, where a newline would split a
    // row (breaking the fixed-width grid) and an ESC would drive the terminal this text is printed to.
    // Whole clusters, so a cut cannot strand an accent or part of a joined emoji.
    const chars = cellChars(plainText(label, "?"), cols);
    const cells = cellsOf(chars);
    const spot = nameSpot(node.prim, at, cells);
    if (!spot) continue;
    // A name too long for its floor is cut, and says so. Where the mark leaves room for no character, the
    // first stands alone if it fits (one cell holds a letter, two a Chinese one), else the mark does.
    let text = chars;
    if (cells > spot.len) {
      let n = 0;
      for (let left = spot.len - 1; n < chars.length && chars[n]!.cells <= left; n++) left -= chars[n]!.cells;
      const cut = { text: g.cut, cells: 1 as const };
      text = n > 0 ? [...chars.slice(0, n), cut] : [chars[0]!.cells <= spot.len ? chars[0]! : cut];
    }
    let end = spot.start;
    let rtl = false;
    for (const ch of text) {
      rtl ||= RTL.test(ch.text);
      plotOver(end, spot.row, ch.text);
      // The cluster itself fills all its following cells when printed.
      if (ch.cells > 1) grid[spot.row]!.fill("", end + 1, end + ch.cells);
      end += ch.cells;
    }
    if (rtl) {
      // FSI … PDI let the name choose its own direction while the neutral wall between
      // two such names stays in the grid's LTR paragraph. Neither isolate uses a cell.
      const row = grid[spot.row]!;
      row[spot.start] = "\u2068" + row[spot.start]!;
      row[end - 1] += "\u2069";
    }
    named[spot.row]!.fill(true, Math.max(0, spot.start - 1), end + 1);
  }

  // rstrip each row (trailing spaces carry no information and bloat goldens).
  return grid.map((row) => row.join("").replace(/\s+$/, "")).join("\n") + "\n";
}
