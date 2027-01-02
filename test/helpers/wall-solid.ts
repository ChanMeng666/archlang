import { resolvePlan } from "../../src/resolve-full.js";
import { exampleNames } from "./corpus.js";
import { readFileSync } from "node:fs";
import { navExtent, rasteriseWallSegments } from "../../src/analyze/circulation.js";
import type { Point } from "../../src/ast.js";
import { distPointToWallSegment, segmentDirAt, segmentsOfWall } from "../../src/geometry.js";
import { arcContainsRay } from "../../src/geometry/arc.js";
import { loopBBox, loopsContain, PointInterner, wallBand, type EdgeLoop } from "../../src/geometry/band.js";
import type { ResolvedPlan, RWall, RRoom } from "../../src/ir.js";
import { wallEndsOf } from "../../src/ir/side-tables.js";
import { MITER_LIMIT } from "../../src/scene.js";
import type { World } from "../../src/world.js";

/**
 * Shared machinery for `test/nav-grid-residual.test.ts` — the gate that compares the nav
 * grid's WALL MASK against the DRAWN wall solid.
 *
 * Not a `.test.ts`, so vitest does not collect it (the `test/helpers/joinery-laws.ts` precedent).
 *
 * ## Why the comparands are what they are
 *
 * THE MASK is `rasteriseWallSegments` run into a mask of its own, over the full
 * `navExtent`. It is deliberately NOT `NavGrid.free`: that array conflates room
 * membership, furniture erosion and carved thresholds, and it is `0` everywhere outside
 * the room boxes — so most of every wall's rasterisation is invisible in it, and a gate
 * reading it would examine only the fraction of each wall that happens to overlap a room
 * rectangle.
 *
 * THE SOLID is the union of UN-CUT `wallBand` loops. Three deliberate choices:
 *
 *  - **No opening cuts.** The nav grid does not subtract openings either — it models them
 *    separately, as thresholds carved from the access graph's connectors. So the pre-carve
 *    mask and the un-cut band union are like for like, and no neighbourhood around a door
 *    or window has to be excluded. That matters: a doorway is exactly where an excluded
 *    neighbourhood would hide a chord error.
 *  - **The per-wall union, not `joinWalls`' outline.** A junction trim deletes a FACE LINE,
 *    never solid — `joinWalls` keeps an edge iff exactly one side has an owner — so
 *    `{inside the joined outline}` and `{inside some band}` are the same point set. The
 *    union is equal, faster, and naturally windowed per wall.
 *  - **`EdgeLoop`s, never the emitted Scene `path`.** Every arc in a `path` is split into
 *    minor arcs of at most 120 degrees for the backends' large-arc flag; the loops carry the
 *    un-split signed `Arc`.
 *
 * ## The two exclusions, both structural
 *
 * VERTEX DISCS. `wallBand` extends an open run's end faces by `h` along their tangents, so
 * the drawn square cap CONTAINS the mask's round one; and a mitre reaches at most
 * `MITER_LIMIT * h` from a vertex before it bevels. Away from a vertex the two predicates
 * are literally the same formula — distance to the same centreline against the same `h`.
 * So the disc radius is `MITER_LIMIT * h + cell`, read off those stated constants rather
 * than tuned, applied at every point of `w.points` (interior vertex, capped end and closing
 * vertex alike) but two kinds. A FREE end is drawn flush on its last point (ADR 0027), so there
 * is no cap for the two shapes to disagree about, and the mask must stop where the drawing does:
 * a disc there hid half a wall's thickness of blocked floor past every free end (RM9.600). And
 * a vertex the wall runs STRAIGHT THROUGH, or a point written twice, has no mitre: its disc hid
 * a free end a short piece further on.
 *
 * BOUNDARY TIES. On the corpus's `thickness 100` walls (`h = 50`) laid on a 100 mm grid,
 * cell centres land at distance EXACTLY `50` from the centreline. The mask's `d <= half` is
 * inclusive; `loopsContain` answers by a half-open crossing rule. The predicate is simply
 * undefined on that measure-zero set, so cells within `EPS_MM` of a drawn face are counted
 * separately and reported — never folded into a tolerance.
 *
 * ## Why there is no magnitude tolerance at all
 *
 * Because one could not work. In the OVER direction a chord error is large and obvious
 * (`library`'s eight-arc drum has its chords sitting hundreds of mm inside the true
 * circle). In the UNDER direction the residual is capped by the wall's own half-thickness:
 * a cell in the middle of a `thickness 200` drum is only 100 mm from the boundary, so a
 * blanket tolerance able to admit a legitimate 90-degree mitre — which reaches
 * `sqrt(2) * h` past the faces, and up to `MITER_LIMIT * h` at an acute one — would
 * already swallow it. **A blanket magnitude tolerance would have to be at least
 * `MITER_LIMIT * h` = 400 mm on a 200 mm wall, which exceeds `library`'s own chord
 * residual, which is why this gate excludes by geometry instead** and then asserts exact
 * equality on what is left.
 */

/** Distance below which the two predicates are answering about the same face and may
 *  legitimately disagree — a boundary tie, not a residual. */
export const EPS_MM = 1e-6;

/** Vertex-disc radius for a wall: the furthest a mitre or a square cap can reach from a
 *  vertex, plus one cell so the containing cell is covered too. Derived, not tuned. */
export const vertexRadius = (thickness: number, cell: number): number => (MITER_LIMIT * thickness) / 2 + cell;

/** Does the wall run on through its point `i` without a turn, so that no mitre is drawn there? */
function straightThrough(w: RWall, i: number): boolean {
  const segs = segmentsOfWall(w).filter((s) => s.a.x !== s.b.x || s.a.y !== s.b.y);
  const p = w.points[i]!;
  const at = (q: Point): boolean => q.x === p.x && q.y === p.y;
  const into = segs.filter((s) => at(s.b));
  const outOf = segs.filter((s) => at(s.a));
  const ends = wallEndsOf(w);
  // The point of a free end written twice: the wall stops here, flush.
  if (into.length + outOf.length === 1) return (into.length === 1 ? ends?.end : ends?.start)?.free === true;
  if (into.length !== 1 || outOf.length !== 1) return false;
  const [u, v] = [segmentDirAt(into[0]!, p), segmentDirAt(outOf[0]!, p)];
  return u.x * v.x + u.y * v.y > 0 && Math.abs(u.x * v.y - u.y * v.x) < 1e-6;
}

export interface Storey {
  name: string;
  storey: number;
  ir: ResolvedPlan;
}

const world: World = {
  read: (p) => {
    try {
      return readFileSync(`examples/${p.replace(/^\.\//, "")}`, "utf8");
    } catch {
      return null;
    }
  },
};

/** Every shipped example, one entry per storey. */
export function shippedStoreys(): Storey[] {
  const out: Storey[] = [];
  for (const f of exampleNames().sort()) {
    const { ir, levels } = resolvePlan(readFileSync(`examples/${f}`, "utf8"), { world });
    if (!ir) continue;
    const name = f.replace(/\.arch$/, "");
    const irs = levels.length > 0 ? levels.map((l) => l.ir) : [ir];
    for (const [i, x] of irs.entries()) out.push({ name, storey: i, ir: x });
  }
  return out;
}

interface Band {
  w: RWall;
  loops: EdgeLoop[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function bandsOf(walls: readonly RWall[]): Band[] {
  const intern = new PointInterner();
  return walls.map((w) => {
    const bbs = wallBand(w, intern).map((l) => ({ l, b: loopBBox(l) }));
    return {
      w,
      loops: bbs.map((x) => x.l),
      minX: Math.min(...bbs.map((x) => x.b.minX), Infinity),
      minY: Math.min(...bbs.map((x) => x.b.minY), Infinity),
      maxX: Math.max(...bbs.map((x) => x.b.maxX), -Infinity),
      maxY: Math.max(...bbs.map((x) => x.b.maxY), -Infinity),
    };
  });
}

/** Distance from `p` to the nearest DRAWN face of a wall, its end faces included: read off the
 *  band's own edges, so a cell half a thickness past a flush end is not taken for one on a face.
 *  Only ever used to SIZE a disagreement the mask comparison has already found, and to
 *  recognise a boundary tie — never to decide one. */
function distToFace(p: Point, loops: readonly EdgeLoop[]): number {
  let best = Infinity;
  for (const loop of loops)
    for (const e of loop)
      best = Math.min(best, distPointToWallSegment(p, e.t === "line" ? e : { a: e.arc.a, b: e.arc.b, arc: e.arc }));
  return best;
}

export interface Cell {
  x: number;
  y: number;
  /** Signed: positive when the grid blocks and the drawing does not ("over"). */
  kind: "over" | "under";
  /** Distance (mm) from the cell centre to the nearest drawn wall face. */
  residualMm: number;
}

export interface Census {
  name: string;
  storey: number;
  /** Cells visited (the union of the per-wall windows). */
  cells: number;
  /** Visited, minus the vertex discs. */
  examined: number;
  agree: number;
  /** Disagreeing, but the centre lies within `EPS_MM` of a drawn face — a tie, not a residual. */
  onBoundary: number;
  /** The largest such tie's own offset from the face; measured headroom under `EPS_MM`. */
  maxOnBoundaryOffsetMm: number;
  /**
   * Blocked though the drawn solid misses its centre, because a THIN wall's centreline
   * passes through the cell (backlog C.1): the mask's cover for a wall thinner than
   * `cell·√2`, which the centre sample alone let a walk leak through. A structural class,
   * like the vertex disc — never a residual.
   */
  centrelineCover: number;
  /** Cells blocked because a straight wall stands in them, though it misses their centre. */
  bodyCover: number;
  /** Free wall ends, whose surroundings are compared like any run's. */
  freeEnds: number;
  /** Disagreeing and NOT on a face. Every one of these is a finding. */
  inexplicable: Cell[];
}

/**
 * Does some wall thinner than `cell·√2` have its CENTRELINE touch this cell's closed
 * square? Computed here from the segment geometry — a closed clip for a straight run, the
 * circle's crossings of the square's edges (within the sweep) or an end inside it for an
 * arc — not through the rasteriser's own predicate.
 */
function thinCentrelineTouches(walls: readonly RWall[], cell: number, x: number, y: number): boolean {
  const h = cell / 2;
  const [x0, y0, x1, y1] = [x - h, y - h, x + h, y + h];
  const inside = (q: Point): boolean => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1;
  for (const w of walls) {
    if (w.thickness / 2 >= cell * Math.SQRT1_2) continue;
    for (const s of segmentsOfWall(w)) {
      if (inside(s.a) || inside(s.b)) return true;
      if (!s.arc) {
        // Parametric clip against the four closed half-planes.
        let lo = 0;
        let hi = 1;
        const dx = s.b.x - s.a.x;
        const dy = s.b.y - s.a.y;
        const bounds: Array<[number, number]> = [
          [-dx, s.a.x - x0],
          [dx, x1 - s.a.x],
          [-dy, s.a.y - y0],
          [dy, y1 - s.a.y],
        ];
        let ok = true;
        for (const [p, q] of bounds) {
          if (p === 0) {
            if (q < 0) ok = false;
            continue;
          }
          if (p < 0) lo = Math.max(lo, q / p);
          else hi = Math.min(hi, q / p);
        }
        if (ok && lo <= hi) return true;
        continue;
      }
      const arc = s.arc;
      for (const [horizontal, fixed, a, b] of [
        [true, y0, x0, x1],
        [true, y1, x0, x1],
        [false, x0, y0, y1],
        [false, x1, y0, y1],
      ] as const) {
        const off = fixed - (horizontal ? arc.center.y : arc.center.x);
        const d2 = arc.r * arc.r - off * off;
        if (d2 < 0) continue;
        const mid = horizontal ? arc.center.x : arc.center.y;
        for (const t of [mid - Math.sqrt(d2), mid + Math.sqrt(d2)]) {
          if (t >= a && t <= b && arcContainsRay(arc, horizontal ? { x: t, y: fixed } : { x: fixed, y: t }))
            return true;
        }
      }
    }
  }
  return false;
}

/**
 * Is some of a straight wall's drawn body inside this cell's open square? One of its faces then runs through
 * the square, for the centre is not in the wall. Read from the drawn loops, not through the rasteriser's own
 * predicate. A face along the square's side does not count. `curved`: the straight faces of a wall with a
 * curve in it count too. Its straight runs block their cells whole, and its curves by the centre alone.
 */
function straightBodyInside(bands: readonly Band[], cell: number, x: number, y: number, curved: boolean): boolean {
  const h = cell / 2 - EPS_MM;
  return bands.some(
    (b) =>
      (curved || !b.w.arcs?.some(Boolean)) &&
      b.loops.some((loop) =>
        loop.some((e) => {
          if (e.t !== "line") return false;
          const [p, q] = [e.a, e.b];
          let [lo, hi] = [0, 1];
          for (const [d, from] of [
            [q.x - p.x, p.x - x],
            [q.y - p.y, p.y - y],
          ] as const) {
            if (d === 0) {
              if (Math.abs(from) >= h) return false;
              continue;
            }
            const [s, t] = [(-h - from) / d, (h - from) / d];
            lo = Math.max(lo, Math.min(s, t));
            hi = Math.min(hi, Math.max(s, t));
          }
          return lo < hi;
        }),
      ),
  );
}

/**
 * Walk one storey: the mask against the solid, cell by cell, over the union of the per-wall
 * windows. Cells outside every window are blocked by neither predicate, so restricting to
 * them is sound and complete.
 */
export function censusOf(s: Storey): Census | null {
  const rooms = s.ir.elements.filter((e): e is RRoom => e.kind === "room");
  const walls = s.ir.walls;
  const ex = navExtent(rooms);
  if (!ex || walls.length === 0) return null;

  const mask = new Uint8Array(ex.nx * ex.ny);
  rasteriseWallSegments(ex, walls, (k) => {
    mask[k] = 1;
  });
  const bands = bandsOf(walls);

  const seen = new Uint8Array(ex.nx * ex.ny);
  const out: Census = {
    name: s.name,
    storey: s.storey,
    cells: 0,
    examined: 0,
    agree: 0,
    onBoundary: 0,
    maxOnBoundaryOffsetMm: 0,
    centrelineCover: 0,
    bodyCover: 0,
    freeEnds: 0,
    inexplicable: [],
  };

  // Vertex discs, hashed into cell-sized buckets so the per-cell test is O(1).
  const discs = new Map<string, Array<{ x: number; y: number; r: number }>>();
  for (const w of walls) {
    const r = vertexRadius(w.thickness, ex.cell);
    const span = Math.ceil(r / ex.cell) + 1;
    const ends = wallEndsOf(w);
    for (const [i, p] of w.points.entries()) {
      if ((i === 0 && ends?.start?.free) || (i === w.points.length - 1 && ends?.end?.free)) {
        out.freeEnds++;
        continue;
      }
      if (straightThrough(w, i)) continue;
      const bx = Math.floor(p.x / ex.cell);
      const by = Math.floor(p.y / ex.cell);
      for (let dy = -span; dy <= span; dy++) {
        for (let dx = -span; dx <= span; dx++) {
          const key = `${bx + dx},${by + dy}`;
          const list = discs.get(key);
          if (list) list.push({ x: p.x, y: p.y, r });
          else discs.set(key, [{ x: p.x, y: p.y, r }]);
        }
      }
    }
  }
  const nearVertex = (x: number, y: number): boolean => {
    for (const d of discs.get(`${Math.floor(x / ex.cell)},${Math.floor(y / ex.cell)}`) ?? []) {
      if (Math.hypot(x - d.x, y - d.y) <= d.r) return true;
    }
    return false;
  };

  for (const bd of bands) {
    // The rasteriser's own per-wall span, unioned with the band bbox (a mitre or a square
    // cap can reach past the span) and widened by one cell.
    const half = bd.w.thickness / 2;
    let loX = bd.minX;
    let hiX = bd.maxX;
    let loY = bd.minY;
    let hiY = bd.maxY;
    for (const seg of segmentsOfWall(bd.w)) {
      for (const p of [seg.a, seg.b]) {
        loX = Math.min(loX, p.x - half);
        hiX = Math.max(hiX, p.x + half);
        loY = Math.min(loY, p.y - half);
        hiY = Math.max(hiY, p.y + half);
      }
    }
    const ix0 = Math.max(0, Math.floor((loX - ex.minX) / ex.cell) - 2);
    const ix1 = Math.min(ex.nx - 1, Math.ceil((hiX - ex.minX) / ex.cell) + 2);
    const iy0 = Math.max(0, Math.floor((loY - ex.minY) / ex.cell) - 2);
    const iy1 = Math.min(ex.ny - 1, Math.ceil((hiY - ex.minY) / ex.cell) + 2);
    for (let iy = iy0; iy <= iy1; iy++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const k = iy * ex.nx + ix;
        if (seen[k]) continue;
        seen[k] = 1;
        out.cells++;
        const x = ex.minX + (ix + 0.5) * ex.cell;
        const y = ex.minY + (iy + 0.5) * ex.cell;
        if (nearVertex(x, y)) continue;
        out.examined++;
        const blocked = mask[k] === 1;
        const p = { x, y };
        let drawn = false;
        for (const b of bands) {
          if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) continue;
          if (loopsContain(b.loops, p)) {
            drawn = true;
            break;
          }
        }
        // A cell a straight wall stands in is blocked, though the wall misses its centre (RM9.923).
        const bodyInside = !(drawn && blocked) && straightBodyInside(bands, ex.cell, x, y, blocked);
        if (blocked === drawn && !bodyInside) {
          out.agree++;
          continue;
        }
        let residualMm = Infinity;
        for (const b of bands) residualMm = Math.min(residualMm, distToFace(p, b.loops));
        // A cell left open with a straight wall in it is a finding, wherever its centre falls.
        if (residualMm <= EPS_MM && (blocked || !bodyInside)) {
          out.onBoundary++;
          if (residualMm > out.maxOnBoundaryOffsetMm) out.maxOnBoundaryOffsetMm = residualMm;
          continue;
        }
        if (blocked && thinCentrelineTouches(walls, ex.cell, x, y)) {
          out.centrelineCover++;
          continue;
        }
        if (blocked && bodyInside) {
          out.bodyCover++;
          continue;
        }
        out.inexplicable.push({ x, y, kind: blocked ? "over" : "under", residualMm });
      }
    }
  }
  return out;
}

/** One line per storey, for the census report. */
export function censusLine(c: Census): string {
  const worst = c.inexplicable.reduce((m, i) => Math.max(m, i.residualMm), 0);
  return (
    `${c.name.padEnd(18)} L${c.storey}  cells ${String(c.cells).padStart(7)}  examined ${String(c.examined).padStart(7)}` +
    `  agree ${String(c.agree).padStart(7)}  onBoundary ${String(c.onBoundary).padStart(5)}` +
    `  centrelineCover ${String(c.centrelineCover).padStart(5)}` +
    `  inexplicable ${String(c.inexplicable.length).padStart(5)}  worst ${worst.toFixed(1)} mm`
  );
}
