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

import type { Point } from "../ast.js";
import type { PathLoop, Scene, SceneNode, ScenePrim } from "../scene.js";
import { arcFromPrimitive, arcPointAt, arcTessellate } from "../geometry/arc.js";
import { polygonLabelPoint } from "../geometry/polygon.js";
import { plainText } from "../text-safe.js";
import { OUTDOOR_LAYERS } from "../elements/outdoor.js";

export interface AsciiOptions {
  /** Target grid width in characters (default 80). Clamped to ≥ 1. */
  cols?: number;
  /** Glyph set: box-drawing `unicode` (default) or portable `ascii`. */
  charset?: "unicode" | "ascii";
}

/** The four glyph roles per charset: horizontal wall, vertical wall, crossing, door, window. */
interface Glyphs {
  h: string;
  v: string;
  x: string;
  door: string;
  window: string;
  /** Membership test set for "is this cell currently a wall glyph?" (junction logic). */
  walls: Set<string>;
}

const UNICODE: Glyphs = { h: "─", v: "│", x: "┼", door: "·", window: "=", walls: new Set(["─", "│", "┼"]) };
const ASCII: Glyphs = { h: "-", v: "|", x: "+", door: "o", window: "=", walls: new Set(["-", "|", "+"]) };

const SPACE = " ";
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** First alphanumeric of a string, uppercased — the furniture marker glyph. */
function firstAlnum(s: string): string {
  const m = /[A-Za-z0-9]/.exec(s);
  return m ? m[0]!.toUpperCase() : "*";
}

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * The centreline of an opening's cover on a curved wall, as short chords: the cover is an annular
 * sector (`spanSectorLoop`, `src/elements/glyph-lib.ts`), arc edges along one face, one radial
 * jamb, arc edges back along the other face, the other jamb. Each face is sampled at the same
 * eight steps a piece, so the midpoints pair up radially. Any other loop gives nothing to carve.
 */
function sectorCentreline(loop: PathLoop | undefined): Array<[Point, Point]> {
  if (!loop) return [];
  const faces: Point[][] = [[]];
  let from = loop.start;
  for (const e of loop.edges) {
    if (e.t === "line") faces.push([]);
    else {
      const arc = arcFromPrimitive({ center: e.center, r: e.r, start: from, end: e.to, sweep: e.sweep });
      for (let i = 0; i <= 8; i++) faces[faces.length - 1]!.push(arcPointAt(arc, i / 8));
    }
    from = e.to;
  }
  const [out, back] = faces;
  if (faces.length !== 3 || out!.length === 0 || out!.length !== back!.length) return [];
  back!.reverse();
  const mids = out!.map((p, i) => midpoint(p, back![i]!));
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
    const room = inOrder ? rooms[k] : name && rooms.find((r) => !r.name && floorChord(r.node.prim, name.at));
    if (room) Object.assign(room, label);
  });
  return rooms;
}

/** The stretch of a floor, from its left edge to its right, that `p` stands in along its own row. */
function floorChord(prim: ScenePrim, p: Point): [number, number] | undefined {
  if (prim.t === "circle") {
    const half = Math.sqrt(prim.r * prim.r - (p.y - prim.center.y) ** 2);
    const [l, r] = [prim.center.x - half, prim.center.x + half];
    return p.x >= l && p.x <= r ? [l, r] : undefined; // a row past the circle is NaN: neither
  }
  // The crossings nearest `p` on each side, and whether an odd number lie to its left (inside).
  let [l, r, inside] = [-Infinity, Infinity, false];
  for (const { pts } of polylinesOf(prim)) {
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [a, b] = [pts[i]!, pts[j]!];
      if (a.y > p.y === b.y > p.y) continue;
      const x = a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y);
      if (x <= p.x) {
        inside = !inside;
        if (x > l) l = x;
      } else if (x < r) r = x;
    }
  }
  return inside ? [l, r] : undefined;
}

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
  for (const { node, name, stamp } of roomFloors(scene.nodes, isGround)) {
    const label = name?.value ?? node.elementId; // fall back to the room id (annotate)
    if (!label) continue;
    // One CELL per code point, and never a control character: a label reaches the
    // grid verbatim from source, where a newline would split a row (breaking the
    // fixed-width grid) and an ESC would drive the terminal this text is printed
    // to. `Array.from` also keeps an astral character whole, so truncating can't
    // leave half a surrogate pair behind.
    const chars = Array.from(plainText(label, "?"));
    // The name's own point, or the area figure's where the room has no name. A label the drawing led
    // off its floor has a leader there and none here, where it would name the neighbour it stands on:
    // it goes back to its own floor. So does one too long for its row (the drawing wraps a name in a
    // narrow part of the room, a row of text cannot), where the floor is wider there.
    const spanAt = (at: Point) => {
      const chord = floorChord(node.prim, at);
      return chord && { at, c0: colOf(chord[0]), c1: colOf(chord[1]) };
    };
    const own = (name ?? stamp)?.at;
    let span = own && spanAt(own);
    if (!span || span.c1 - span.c0 - 1 < chars.length) {
      const back = spanAt(floorPoint(node.prim));
      if (back && (!span || back.c1 - back.c0 > span.c1 - span.c0)) span = back;
    }
    if (!span) continue;
    const { at, c0, c1 } = span;
    const usable = c1 - c0 - 1; // keep a cell clear of each wall
    if (usable <= 0) continue;
    const text = chars.length > usable ? chars.slice(0, usable) : chars;
    // Centred on its point, moved along the row only as far as keeps it on the floor.
    const start = clamp(colOf(at.x) - Math.floor(text.length / 2), c0 + 1, c1 - text.length);
    for (let i = 0; i < text.length; i++) plotOver(start + i, rowOf(at.y), text[i]!);
  }

  // rstrip each row (trailing spaces carry no information and bloat goldens).
  return grid.map((row) => row.join("").replace(/\s+$/, "")).join("\n") + "\n";
}
