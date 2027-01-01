/**
 * Where a room meets the face of a wall, by the lengths as written (RM9.839).
 *
 * An imperial literal rounds to a whole millimetre on its own (`src/num-format.ts`), so a wall and
 * a room that meet in inches can be drawn a millimetre or more apart: `16in` centred on `8ft` ends
 * at 2641, a room from `8ft8in` starts at 2642. No tolerance tells that from a real gap. Here the
 * same source is resolved once more with every imperial literal as its exact decimal. An edge that
 * meets a wall's face there, and is drawn too far from it to count, is read by the analysis as
 * standing on the face drawn ({@link RRoom._contact}, `roomBox`). `let`s, parameters, loops, sums
 * and `place` frames need no case of their own: the resolver evaluates them.
 *
 * Only the analysis reads `_contact`: the drawing and every printed size stay the rounded ones. A
 * contact already read from the drawing is never taken away. A plan with no imperial literal (Plan
 * JSON and `fmt` write millimetres) returns at the first line.
 *
 * Pure. Each resolution opens its own step meter, and {@link contactsOf} a third: past any of them
 * the drawn reading stands.
 */

import type { Point } from "../ast.js";
import { chargeSteps, withStepMeter } from "../expr.js";
import { segmentsOfWall, type WallSegment } from "../geometry.js";
import { GridIndex } from "../geometry/grid-index.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { ringOfCircle, roomExtent, roomRing, type RoomShape } from "../geometry/room-ring.js";
import type { PlanResolution, ResolvedPlan, RRoom } from "../ir.js";
import { lex } from "../lexer.js";
import { maxOf, minOf } from "../many.js";
import type { World } from "../world.js";
import { DEFAULT_TOL, wallReach } from "./rooms.js";

type Contact = NonNullable<RRoom["_contact"]>;

/** Millimetres, as an exact decimal, of `12ft6in`, `12ft` or `6in`. */
function exactMm(literal: string): string {
  const [, ft = "0", inches = "0"] = /^(?:([\d.]+)ft)?(?:([\d.]+)in)?$/.exec(literal)!;
  const places = Math.max(...[ft, inches].map((s) => s.split(".")[1]?.length ?? 0));
  const scaled = (s: string): bigint => {
    const [whole = "", part = ""] = s.split(".");
    return BigInt(whole + part.padEnd(places, "0"));
  };
  const mm = String((12n * scaled(ft) + scaled(inches)) * 254n).padStart(places + 2, "0");
  return `${mm.slice(0, -places - 1)}.${mm.slice(-places - 1)}mm`;
}

/** `src` with each imperial literal written as its exact millimetres. A `site datum`, which takes
 *  three decimals at most and places no wall, keeps its rounded reading. */
export function writtenSource(src: string): string {
  const { tokens, imperial } = lex(src);
  if (!imperial) return src;
  let out = "";
  let from = 0;
  tokens.forEach((t, i) => {
    if ((t.type !== "number" && t.type !== "dimension") || tokens[i - 1]?.value === "datum") return;
    const sides = t.value.split("x");
    if (!sides.some((s) => /(?:ft|in)$/.test(s))) return;
    out += src.slice(from, t.start) + sides.map((s) => (/(?:ft|in)$/.test(s) ? exactMm(s) : s)).join("x");
    from = t.end;
  });
  return out + src.slice(from);
}

/** A world whose modules are read by {@link writtenSource}. */
export const writtenWorld = (world: World): World =>
  Object.assign(Object.create(world) as World, {
    read: (path: string) => {
      const src = world.read(path);
      return src === null ? null : writtenSource(src);
    },
  });

interface Line {
  a: Point;
  /** Unit direction. */
  u: Point;
  len: number;
}

function lineOf(a: Point, b: Point): Line {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return { a, u: { x: (b.x - a.x) / len, y: (b.y - a.y) / len }, len };
}

/** `p` along and across a line, the latter positive on its (-y, x) side. */
const along = (l: Line, p: Point): number => (p.x - l.a.x) * l.u.x + (p.y - l.a.y) * l.u.y;
const across = (l: Line, p: Point): number => (p.y - l.a.y) * l.u.x - (p.x - l.a.x) * l.u.y;

/** Do two written runs lie along each other for a positive length? */
function alongside(l: Line, a: Point, b: Point): boolean {
  if (Math.abs(across(l, a) - across(l, b)) > VERTEX_EPS) return false;
  const [s, t] = [along(l, a), along(l, b)];
  return Math.min(l.len, Math.max(s, t)) - Math.max(0, Math.min(s, t)) > VERTEX_EPS;
}

const sidesOf = (ring: readonly Point[]) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]!] as const);

/** The ring with side `i` moved `shift[i]` across itself, every corner kept on both its sides. */
function shifted(ring: readonly Point[], shift: number[]): Point[] {
  const lines = sidesOf(ring).map(([a, b]) => lineOf(a, b));
  const n = ring.length;
  const turn = (i: number): number => {
    const [p, q] = [lines[(i + n - 1) % n]!.u, lines[i]!.u];
    return p.x * q.y - p.y * q.x;
  };
  // A vertex half way along a straight side moves with the whole of it, whichever part was found.
  for (let k = 0; k < 2 * n; k++) {
    const i = k % n;
    const before = (i + n - 1) % n;
    if (Math.abs(turn(i)) < 1e-9 && !shift[i]) shift[i] = shift[before]!;
    const j = n - 1 - i;
    if (Math.abs(turn((j + 1) % n)) < 1e-9 && !shift[j]) shift[j] = shift[(j + 1) % n]!;
  }
  return ring.map((p, i) => {
    const [s, t] = [shift[(i + n - 1) % n]!, shift[i]!];
    const [v, w] = [lines[(i + n - 1) % n]!.u, lines[i]!.u];
    if (!s && !t) return p;
    const det = turn(i);
    if (Math.abs(det) < 1e-9) return { x: p.x - w.y * t, y: p.y + w.x * t };
    return { x: p.x + (s * w.x - t * v.x) / det, y: p.y + (s * w.y - t * v.y) / det };
  });
}

/** The rooms of one storey to read on a wall's face, by index. `written` is the exact twin of `ir`. */
function contactsOf(ir: ResolvedPlan, written: ResolvedPlan): Map<number, Contact> {
  const out = new Map<number, Contact>();
  const roomsOf = (p: ResolvedPlan) => p.elements.filter((e): e is RRoom => e.kind === "room");
  const segsOf = (p: ResolvedPlan) =>
    p.walls.flatMap((w) => segmentsOfWall(w).map((s) => ({ s, stands: w.status !== "demolish" })));
  const rooms = roomsOf(ir);
  const exact = roomsOf(written);
  const segs = segsOf(ir);
  const exactSegs = segsOf(written);
  const sameWalls = segs.length === exactSegs.length && segs.every(({ s }, i) => s.wallId === exactSegs[i]!.s.wallId);
  if (!sameWalls || rooms.length !== exact.length || rooms.some((r, i) => r.id !== exact[i]!.id)) return out;

  chargeSteps(8 * (segs.length + rooms.length));
  const index = new GridIndex<number>(4000);
  exactSegs.forEach(({ s, stands }, i) => {
    if (!stands) return;
    const { a, b, arc } = s;
    const by = s.thickness / 2 + 1;
    const [p, q] = arc
      ? [
          { x: arc.center.x - arc.r, y: arc.center.y - arc.r },
          { x: arc.center.x + arc.r, y: arc.center.y + arc.r },
        ]
      : [a, b];
    index.insert(
      {
        minX: Math.min(p.x, q.x) - by,
        minY: Math.min(p.y, q.y) - by,
        maxX: Math.max(p.x, q.x) + by,
        maxY: Math.max(p.y, q.y) + by,
      },
      i,
    );
  });
  /** The walls near `box`, drawn and written, each paid for. */
  const near = (box: RoomShape): Array<[WallSegment, WallSegment]> => {
    const hits = index.queryBox(roomExtent(box));
    chargeSteps(hits.length);
    return hits.map((i) => [segs[i]!.s, exactSegs[i]!.s]);
  };

  rooms.forEach((r, k) => {
    const twin = exact[k]!;
    // An arc edge keeps its drawn reading: moving it would take a new centre.
    if (r.edges || r._unplaced || roomRing(r).length !== roomRing(twin).length) return;
    const walls = near(twin);
    if (r.circle && twin.circle) {
      const { c, r: radius } = r.circle;
      for (const [s, e] of walls) {
        if (!s.arc || !e.arc) continue;
        const off = (arc: NonNullable<WallSegment["arc"]>, at: Point) =>
          Math.hypot(arc.center.x - at.x, arc.center.y - at.y);
        const gap = Math.abs(e.arc.r - twin.circle.r) + off(e.arc, twin.circle.c) - e.thickness / 2;
        const drawn = s.arc.r - radius;
        if (gap > VERTEX_EPS || Math.abs(drawn) <= wallReach(s.thickness, DEFAULT_TOL, off(s.arc, c))) continue;
        const moved = s.arc.r - Math.sign(drawn) * (s.thickness / 2 - off(s.arc, c));
        out.set(k, {
          at: { x: c.x - moved, y: c.y - moved },
          size: { w: 2 * moved, h: 2 * moved },
          circle: { c, r: moved },
          poly: ringOfCircle(c, moved),
        });
        return;
      }
      return;
    }
    const ring = roomRing(r);
    const sides = sidesOf(ring);
    chargeSteps(walls.length * sides.length);
    const shift = sidesOf(roomRing(twin)).map(([a, b], i) => {
      const line = lineOf(a, b);
      const side = lineOf(...sides[i]!);
      let by = 0;
      for (const [s, e] of walls) {
        if (s.arc || e.arc || !alongside(line, e.a, e.b)) continue;
        if (Math.abs(across(line, e.a)) > e.thickness / 2 + VERTEX_EPS) continue;
        // The far end of a run drawn a little off parallel decides.
        const [p, q] = [across(side, s.a), across(side, s.b)];
        const d = Math.abs(p) > Math.abs(q) ? p : q;
        if (Math.abs(d) <= wallReach(s.thickness, DEFAULT_TOL)) continue;
        const move = d - (Math.sign(d) * s.thickness) / 2;
        if (Math.abs(move) > Math.abs(by)) by = move;
      }
      if (by === 0) return 0;
      // Moved off the side it shares with another room, it would stop being shared.
      chargeSteps(rooms.length);
      const shared = rooms.some((o, j) => {
        if (j === k || o._unplaced) return false;
        const box = roomExtent(o);
        const own = roomExtent(r);
        if (box.minX > own.maxX || box.maxX < own.minX || box.minY > own.maxY || box.maxY < own.minY) return false;
        chargeSteps(roomRing(o).length);
        return sidesOf(roomRing(o)).some(([p, q]) => Math.abs(across(side, p)) <= VERTEX_EPS && alongside(side, p, q));
      });
      return shared ? 0 : by;
    });
    if (!shift.some(Boolean)) return;
    const poly = shifted(ring, shift);
    const xs = poly.map((p) => p.x);
    const ys = poly.map((p) => p.y);
    const at = { x: minOf(xs), y: minOf(ys) };
    const size = { w: maxOf(xs) - at.x, h: maxOf(ys) - at.y };
    out.set(k, { at, size, ...(r.poly ? { poly } : {}) });
  });
  return out;
}

const storeysOf = ({ ir, levels }: PlanResolution): ResolvedPlan[] => (levels.length ? levels.map((l) => l.ir) : [ir]);

/**
 * `drawn`, or a fresh resolution of the same plan whose rooms carry the contacts the written lengths
 * prove. `written` resolves the twin and returns null when it has an error. `again` resolves the
 * plan anew: what the stage memo holds is shared with `compile()` and is never marked.
 */
export function withWrittenContacts(
  drawn: PlanResolution,
  written: () => PlanResolution | null,
  again: () => PlanResolution,
): PlanResolution {
  const twin = written();
  if (!twin) return drawn;
  const twins = storeysOf(twin);
  const found = storeysOf(drawn).map((ir, i) => {
    const run = twins[i] && withStepMeter(0, () => contactsOf(ir, twins[i]!));
    return run && "value" in run ? run.value : new Map<number, Contact>();
  });
  if (!found.some((m) => m.size)) return drawn;
  const fresh = again();
  storeysOf(fresh).forEach((ir, i) => {
    let k = 0;
    for (const e of ir.elements) {
      if (e.kind !== "room") continue;
      const contact = found[i]!.get(k++);
      if (contact) (e as RRoom)._contact = contact;
    }
  });
  return fresh;
}
