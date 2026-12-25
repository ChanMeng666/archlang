/**
 * **Reach-in closets** (card RM9.35): a storage room so shallow that nobody walks into it. What is kept there is
 * reached from the room its doors open off, so a wardrobe across the doorway, on the closet's side of the wall,
 * is what the closet is for, and blocks nothing. `W_DOORWAY_BLOCKED` ({@link storedBehind}), the walks
 * `W_PATH_TOO_NARROW` measures ({@link walkedRound}), `describe --facts clearances` and `repair` read the one test.
 *
 * A room is one when all of these hold:
 *
 *  1. it is a rectangle, and `storage` is its only use;
 *  2. straight walls run the whole of its four sides, on the room's edge by their centreline or a face;
 *  3. it has a door or cased opening, and all of them stand in the wall of one long side (no shorter than
 *     the room is deep), join it to one and the same room, and none leads outside: a closet with a way out at
 *     the back or the end is a passage;
 *  4. no stair or shaft reaches it;
 *  5. between the faces of the walls on its two long sides it is at most `minPathClearWidthMm` deep: with less
 *     floor than a walk is wide, it is not walked into even when it is empty.
 *
 * Only furniture standing wholly inside is set aside. A column is not (it is no content of the closet), nor
 * a piece on the other side of the wall or reaching into the doorway.
 *
 * Bounded: the test runs under a step meter of the storey's own, charged before each piece of work, and only
 * where a furnished storey has a rectangular storage room. Past it no room is a closet, and every warning stays.
 */

import { rectOf, roomUses } from "../analyze.js";
import { charge } from "../analyze/charged-slabs.js";
import { edgeIds } from "../analyze/door-pairs.js";
import { costedOverlapIndex, type GridBox } from "../geometry/grid-index.js";
import type { BBox } from "../geometry/rect.js";
import { rectsOverlap } from "../geometry/rect.js";
import type { RDoor, RFurniture, ROpening, RRoom } from "../ir.js";
import type { LintContext } from "./context.js";
import { WALL_COLLISION_SLACK_MM } from "./measure.js";
import { drawStorey } from "./plan-steps.js";

/** How far a stored piece may reach past the closet's outline (mm): the 1 mm {@link rectsOverlap} allows. */
const EDGE_MM = 1;

/** A reach-in closet, by where its contents stand. */
interface Closet {
  /** From the wall's face on the doors' side to the room's other three edges. */
  inside: GridBox;
}

interface Closets {
  /** By the id of each door and opening into it. */
  byConnector: ReadonlyMap<string, Closet>;
  /** The pieces of furniture standing wholly in one. */
  stored: ReadonlySet<RFurniture>;
}

const NONE: Closets = { byConnector: new Map(), stored: new Set() };
const READ = new WeakMap<LintContext, Closets>();

/** Does `r` stand wholly in the closet? */
const holds = ({ inside: b }: Closet, r: BBox): boolean =>
  r.x >= b.minX - EDGE_MM && r.y >= b.minY - EDGE_MM && r.x + r.w <= b.maxX + EDGE_MM && r.y + r.h <= b.maxY + EDGE_MM;

/** One straight wall lying along a line: the stretch it covers, and how far its near face stands past the line. */
interface Along {
  lo: number;
  hi: number;
  past: number;
}

type Axis = "x" | "y";
const lineKey = (axis: Axis, at: number): string => `${axis}${Math.round(at * 1000)}`;

/** Every axis-aligned straight wall, by the lines its centreline and its two faces lie on. */
function wallLines(ctx: LintContext): Map<string, Along[]> {
  const out = new Map<string, Along[]>();
  charge(3 * ctx.wallSegs.length);
  for (const { a, b, thickness, arc } of ctx.wallSegs) {
    const axis: Axis | null = arc ? null : a.y === b.y ? "y" : a.x === b.x ? "x" : null;
    if (axis === null) continue;
    const [p, q] = axis === "y" ? [a.x, b.x] : [a.y, b.y];
    const half = thickness / 2;
    for (const [at, past] of [
      [a[axis], half],
      [a[axis] - half, 0],
      [a[axis] + half, 0],
    ] as const) {
      const key = lineKey(axis, at);
      const row = { lo: Math.min(p, q), hi: Math.max(p, q), past };
      const line = out.get(key);
      if (line) line.push(row);
      else out.set(key, [row]);
    }
  }
  return out;
}

/** How far into the room the walls along one side of it reach, by the thinnest of them; `null` where they
 *  leave some of the side open. */
function sideReach(lines: ReadonlyMap<string, Along[]>, axis: Axis, at: number, lo: number, hi: number): number | null {
  const all = lines.get(lineKey(axis, at)) ?? [];
  charge(all.length);
  const on = all.filter((w) => w.lo < hi && w.hi > lo).sort((p, q) => p.lo - q.lo);
  charge(on.length * Math.ceil(Math.log2(on.length + 1)));
  let to = lo;
  let past = Number.POSITIVE_INFINITY;
  for (const w of on) {
    if (w.lo > to) return null;
    to = Math.max(to, w.hi);
    past = Math.min(past, w.past);
  }
  return to >= hi ? past : null;
}

/** The connectors into each candidate room, or `null` for one a connector rules out: a way outside, one that
 *  joins three rooms or none, one on a stair landing, and a stretch a demolished wall leaves open. */
function connectorsInto(ctx: LintContext, rooms: ReadonlySet<string>) {
  const out = new Map<string, Array<{ c: RDoor | ROpening; other: string }> | null>();
  const edges = ctx.access().edges;
  charge(edges.length + ctx.connectors.length);
  const byId = new Map(ctx.connectors.map((c) => [c.id, c]));
  for (const e of edges)
    for (const id of new Set([...e.between, ...(e.straddles ?? [])])) {
      if (!rooms.has(id) || out.get(id) === null) continue;
      const [a, b] = e.between;
      const cs = edgeIds(e).map((x) => byId.get(x));
      if (e.exterior || e.ambiguous || e.straddles || e.onto || e.on || cs.some((c) => !c?.host)) {
        out.set(id, null);
        continue;
      }
      const into = out.get(id) ?? [];
      for (const c of cs) into.push({ c: c!, other: a === id ? b : a });
      out.set(id, into);
    }
  return out;
}

/** The closet `r` is, with the connectors `into` it, or `null`. */
function closetOf(
  ctx: LintContext,
  r: RRoom,
  into: ReadonlyArray<{ c: RDoor | ROpening; other: string }>,
  lines: ReadonlyMap<string, Along[]>,
): Closet | null {
  if (into.length === 0 || into.some((x) => x.other !== into[0]!.other)) return null;
  const { a, b } = into[0]!.c.host!;
  const axis: Axis | null = a.y === b.y ? "y" : a.x === b.x ? "x" : null;
  if (axis === null) return null;
  const o: Axis = axis === "y" ? "x" : "y";
  const size = { x: r.size.w, y: r.size.h };
  if (size[o] < size[axis]) return null;
  const [lo, hi] = [r.at[axis], r.at[axis] + size[axis]];
  const [from, to] = [r.at[o], r.at[o] + size[o]];
  // The side the doors are in: the one nearer the first door's wall, and every other door's too.
  const low = Math.abs(a[axis] - lo) <= Math.abs(a[axis] - hi);
  const edge = low ? lo : hi;
  charge(into.length);
  for (const { c } of into) {
    const h = c.host!;
    if (h.arc || h.a[axis] !== h.b[axis]) return null;
    if (Math.abs(h.a[axis] - edge) > h.thickness / 2 + EDGE_MM) return null;
  }
  const near = sideReach(lines, axis, edge, from, to);
  const far = sideReach(lines, axis, low ? hi : lo, from, to);
  if (near === null || far === null) return null;
  if (hi - lo - near - far > ctx.rules.minPathClearWidthMm) return null;
  if (sideReach(lines, o, from, lo, hi) === null || sideReach(lines, o, to, lo, hi) === null) return null;
  const box: BBox = { x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h };
  charge(ctx.verticals.length);
  if (ctx.verticals.some((v) => rectsOverlap(box, { x: v.at.x, y: v.at.y, w: v.size.w, h: v.size.h }))) return null;
  // A piece may stand into the wall's face as far as `W_FURNITURE_WALL_COLLISION` lets it.
  const reach = Math.max(0, near - WALL_COLLISION_SLACK_MM);
  const [u, v] = low ? [lo + reach, hi] : [lo, hi - reach];
  return {
    inside: axis === "y" ? { minX: from, maxX: to, minY: u, maxY: v } : { minX: u, maxX: v, minY: from, maxY: to },
  };
}

/** The storey's reach-in closets, read once. */
function closetsOf(ctx: LintContext): Closets {
  const known = READ.get(ctx);
  if (known) return known;
  let out = NONE;
  const rooms =
    ctx.furniture.length === 0
      ? []
      : ctx.rooms.filter((r) => {
          if (r.poly || r.circle || r.edges) return false;
          const uses = roomUses(r);
          return uses.size === 1 && uses.has("storage");
        });
  if (rooms.length > 0) {
    const run = drawStorey(ctx.building.planSteps, 0, (): Closets => {
      const into = connectorsInto(ctx, new Set(rooms.map((r) => r.id)));
      const lines = wallLines(ctx);
      const byConnector = new Map<string, Closet>();
      const all: Closet[] = [];
      for (const r of rooms) {
        const cs = into.get(r.id);
        const closet = cs ? closetOf(ctx, r, cs, lines) : null;
        if (!closet) continue;
        all.push(closet);
        for (const { c } of cs!) byConnector.set(c.id, closet);
      }
      if (all.length === 0) return NONE;
      const near = costedOverlapIndex(
        all.map((c) => c.inside),
        charge,
      );
      const stored = new Set<RFurniture>();
      for (const f of ctx.furniture) {
        const r = rectOf(f);
        const [x, y] = [r.x + r.w / 2, r.y + r.h / 2];
        if (near({ minX: x, maxX: x, minY: y, maxY: y }).some((i) => holds(all[i]!, r))) stored.add(f);
      }
      return { byConnector, stored };
    });
    if (!run.stop) out = run.value;
  }
  READ.set(ctx, out);
  return out;
}

/** Is the footprint `r` in the reach-in closet the door or opening `c` leads into, so that it blocks no one there? */
export function storedBehind(ctx: LintContext, c: RDoor | ROpening, r: BBox): boolean {
  const closet = closetsOf(ctx).byConnector.get(c.id);
  return closet !== undefined && holds(closet, r);
}

/** What a walk goes round, of `solids`: all but the contents of the reach-in closets. The same array with none. */
export function walkedRound(ctx: LintContext, solids: RFurniture[]): RFurniture[] {
  const { stored } = closetsOf(ctx);
  return stored.size === 0 ? solids : solids.filter((f) => !stored.has(f));
}

/** `landing`, the approach of `c`, without the part of it inside the reach-in closet `c` leads into. */
export function landingOutside(ctx: LintContext, c: RDoor | ROpening, landing: BBox): BBox {
  const b = closetsOf(ctx).byConnector.get(c.id)?.inside;
  if (!b) return landing;
  const [x0, y0, x1, y1] = [landing.x, landing.y, landing.x + landing.w, landing.y + landing.h];
  if (c.host!.a.y === c.host!.b.y)
    return c.at.y < (b.minY + b.maxY) / 2 ? { ...landing, h: b.minY - y0 } : { ...landing, y: b.maxY, h: y1 - b.maxY };
  return c.at.x < (b.minX + b.maxX) / 2 ? { ...landing, w: b.minX - x0 } : { ...landing, x: b.maxX, w: x1 - b.maxX };
}
