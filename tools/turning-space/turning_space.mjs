// The largest circle that lies on each room's free floor, against diameters YOU assume. A sample
// that works outside the compiler, from public facts. It knows no regulation: it gives no diameter,
// and "fits" is a statement about a drawing, never about a rule or about whether a person can turn.
//
//   node turning_space.mjs plan.arch --diameter 1400 --diameter 1600 > circles.json
//
// Free floor = the room's net floor (`describe()`'s `net_floor_rings`, walls already out) less the
// pieces, columns, stairs, lifts, floor voids and fences on it. The search is a count-bounded branch
// and bound that keeps a lower and an upper bound, so what is not settled is said, not guessed.
//
// It is a plan view. Heights are not read: a circle can lie under a low sloped ceiling, a stair or a
// worktop. Pieces that hang above the floor are named, but the plan does not say how high.
//
// Imports only the package root, `@chanmeng666/archlang`, and Node's own modules.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, doorLeaves, formatDiagnostic, resolvePlan } from "@chanmeng666/archlang";

/** The search stops when the two bounds on the diameter are this close, mm. A circle whose upper
 *  bound reaches the assumed diameter counts as fitting, so a verdict is right to this figure. */
export const PRECISION_MM = 0.1;
/** Distance readings one circle or one area may take, and a whole run. Counts, never time. */
export const ROOM_READS = 8_000_000;
export const RUN_READS = 15_000_000;
/** Categories that hang above the floor, and ones that are walked on. No public fact says so: these are
 *  the script's own lists, and `--ignore` replaces what they leave off the floor. */
export const ABOVE_FLOOR =
  "upper_cabinet wall_cabinet mirror range_hood wall_ac split_ac air_conditioner ac_indoor wall_art artwork painting picture".split(
    " ",
  );
export const NOT_IN_THE_WAY = ["rug", "carpet", ...ABOVE_FLOOR];
/** Categories whose symbol fills the whole box the plan gives, but for its rounded corners
 *  ({@link sureBox}). Of any other word (a round stool, an L of a sofa, a word the catalogue does not
 *  have) the box is only what the piece fits in. The script's own list again. */
export const FILLS_ITS_BOX =
  `fridge refrigerator oven dishwasher washer washing_machine dryer microwave kitchen_sink sink counter worktop
  stove hob cooktop island pantry tall_cabinet larder wine_fridge wine_cooler chest_freezer basin lavatory vanity bathtub
  tub bath laundry_sink laundry_tub bed double_bed bunk_bed crib cot daybed day_bed hospital_bed nightstand
  bedside_table wardrobe robe closet dresser chest_of_drawers dressing_table sofa couch loveseat sofa_2 armchair
  chaise tv_unit coffee_table side_table end_table console_table table bench desk bookshelf bookcase shelf
  sideboard buffet shoe_cabinet display_cabinet vitrine curio_cabinet filing_cabinet locker server_rack printer copier
  pool_table radiator`.split(/\s+/);

const hyp = Math.hypot;
const TAU = 2 * Math.PI;
const CLOSE = 0.01;

// ── Shapes. A region is a list of closed loops of edges, `{ t: "line", a, b }` or
// `{ t: "arc", arc: { center, r, a, b, sweep, start } }`, the form `net_floor_rings` has.

function toSegment(x, y, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
  return hyp(x - a.x - t * dx, y - a.y - t * dy);
}

function toEdge(x, y, e) {
  if (e.t === "line") return toSegment(x, y, e.a, e.b);
  const { center: c, r, a, b, sweep, start } = e.arc;
  const turn = (Math.atan2(y - c.y, x - c.x) - start) * Math.sign(sweep);
  if (((turn % TAU) + TAU) % TAU <= Math.abs(sweep)) return Math.abs(hyp(x - c.x, y - c.y) - r);
  return Math.min(hyp(x - a.x, y - a.y), hyp(x - b.x, y - b.y));
}

/** Which side of the line through `a` and `b` a point is on, 1 or -1, never 0: a point on the line goes
 *  the way {@link inRegion}'s crossing test sends it, by the same sum, so the two cannot disagree. */
function sideOf(x, y, a, b) {
  if (a.y === b.y) return y >= a.y === b.x > a.x ? 1 : -1;
  return x < a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y) === b.y > a.y ? 1 : -1;
}

/** Even-odd: the chords' crossings, and for an arc whether the point is between it and its chord. */
function inRegion(x, y, edges) {
  let inside = false;
  for (const e of edges) {
    const { a, b } = e.t === "line" ? e : e.arc;
    if (a.y > y !== b.y > y && x < a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y)) inside = !inside;
    if (e.t !== "arc") continue;
    const { center: c, r, sweep, start } = e.arc;
    if (hyp(x - c.x, y - c.y) >= r) continue;
    const mid = start + sweep / 2;
    const whole = Math.abs(sweep) >= TAU - 1e-9;
    if (whole || sideOf(x, y, a, b) === sideOf(c.x + r * Math.cos(mid), c.y + r * Math.sin(mid), a, b))
      inside = !inside;
  }
  return inside;
}

/** Distance to a rectangle, negative inside it. */
function toRect(x, y, r) {
  const dx = Math.max(r.x - x, x - r.x - r.w);
  const dy = Math.max(r.y - y, y - r.y - r.h);
  return dx > 0 && dy > 0 ? hyp(dx, dy) : Math.max(dx, dy);
}

function toObstacle(x, y, o) {
  if (o.rect) return toRect(x, y, o.rect);
  let d = Infinity;
  for (const e of o.edges) d = Math.min(d, toEdge(x, y, e));
  return !o.thin && inRegion(x, y, o.edges) ? -d : d;
}

const loop = (points) => points.map((a, i) => ({ t: "line", a, b: points[(i + 1) % points.length] }));

function boxOf(edges) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x, y) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const e of edges) {
    if (e.t === "arc") {
      // The whole circle's box: larger than the arc's, which only costs a few cells.
      const { center: c, r } = e.arc;
      add(c.x - r, c.y - r);
      add(c.x + r, c.y + r);
    } else {
      add(e.a.x, e.a.y);
      add(e.b.x, e.b.y);
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// ── The search.

/** A binary heap, the largest upper bound first and the smaller cell on a tie, so a corridor whose
 *  every place is as good as the next is settled at one place. */
function makeHeap() {
  const h = [];
  const before = (a, b) => a.top > b.top || (a.top === b.top && a.half < b.half);
  return {
    peek: () => h[0],
    push(c) {
      let i = h.push(c) - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (!before(c, h[p])) break;
        h[i] = h[p];
        i = p;
      }
      h[i] = c;
    },
    pop() {
      const first = h[0];
      const last = h.pop();
      if (h.length === 0) return first;
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= h.length) break;
        if (k + 1 < h.length && before(h[k + 1], h[k])) k++;
        if (!before(h[k], last)) break;
        h[i] = h[k];
        i = k;
      }
      h[i] = last;
      return first;
    },
  };
}

/** A distance to a convex set, whose largest value over a square is at a corner. */
const isConvex = (f) => f.edge?.t === "line" || f.obstacle?.rect !== undefined;

/**
 * The largest circle inside `ring` and outside every obstacle: `{ low, high, at }`, bounds on its
 * diameter and the centre of the circle that has the lower one. `meter` is charged one per distance.
 */
export function largestCircle(ring, obstacles, meter) {
  const box = boxOf(ring);
  const all = [...ring.map((edge) => ({ edge })), ...obstacles.map((obstacle) => ({ obstacle }))];
  const limit = Math.min(meter.left, ROOM_READS);
  let reads = 0;
  let best = 0;
  let at = null;
  const read = (f, x, y) => {
    reads += f.obstacle?.edges?.length ?? 1;
    return f.edge ? toEdge(x, y, f.edge) : toObstacle(x, y, f.obstacle);
  };
  const heap = makeHeap();
  const visit = (x, y, half, features, parent) => {
    const reach = half * Math.SQRT2;
    const d = features.map((f) => read(f, x, y));
    let wall = Infinity;
    let near = Infinity;
    features.forEach((f, i) => {
      if (f.edge) wall = Math.min(wall, d[i]);
      else near = Math.min(near, d[i]);
    });
    // A child stays on the parent's side of the walls unless a wall is nearer than its centre moved.
    let inside = parent?.inside;
    if (!parent || parent.wall <= reach + CLOSE) {
      reads += ring.length;
      inside = inRegion(x, y, ring);
    }
    const f = Math.min(inside ? wall : -wall, near);
    if (f > best) {
      best = f;
      at = { x, y };
    }
    let top = f + reach;
    if (top <= best) return;
    // Only these can be the nearest thing to some place in this square.
    const kept = [];
    const convex = [];
    let n = -1;
    features.forEach((feature, i) => {
      if (d[i] > f + 2 * reach) return;
      kept.push(feature);
      if (!isConvex(feature)) return;
      if (n < 0 || d[i] < convex[n].d) n = convex.length;
      convex.push({ feature, d: d[i] });
    });
    // The nearest thing and one other: a circle's radius is at most half the sum of its distances to
    // the two, and that sum is largest at a corner. Between two parallel faces it is their distance.
    if (convex.length > 1) {
      const corners = convex.map(({ feature }) =>
        [-half, half].flatMap((dx) => [-half, half].map((dy) => read(feature, x + dx, y + dy))),
      );
      corners.forEach((c, i) => {
        const sum = Math.max(...c.map((v, k) => v + corners[n][k]));
        if (i !== n) top = Math.min(top, sum / 2);
      });
    }
    if (top > best) heap.push({ x, y, half, top, features: kept, wall, inside });
  };
  const side = Math.min(box.w, box.h);
  if (!(side > 0)) return { low: 0, high: 0, at: null };
  // A strip however long starts as at most 64 squares.
  const half = Math.max(side, Math.max(box.w, box.h) / 64) / 2;
  for (let x = box.x + half; x - half < box.x + box.w; x += 2 * half)
    for (let y = box.y + half; y - half < box.y + box.h; y += 2 * half) visit(x, y, half, all, null);
  while (heap.peek() && 2 * (heap.peek().top - best) > PRECISION_MM && reads < limit) {
    const c = heap.pop();
    const q = c.half / 2;
    for (const dx of [-q, q]) for (const dy of [-q, q]) visit(c.x + dx, c.y + dy, q, c.features, c);
  }
  meter.left -= reads;
  return { low: 2 * best, high: 2 * Math.max(best, heap.peek()?.top ?? 0), at };
}

// ── The free area.

/** Straight chords for an edge: an arc in steps of at most 1°. */
function chords(e) {
  if (e.t === "line") return [[e.a, e.b]];
  const { center: c, r, sweep, start } = e.arc;
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 180)));
  const p = Array.from({ length: n + 1 }, (_, i) => ({
    x: c.x + r * Math.cos(start + (sweep * i) / n),
    y: c.y + r * Math.sin(start + (sweep * i) / n),
  }));
  return p.slice(1).map((b, i) => [p[i], b]);
}

/** mm² of `ring` under no obstacle, or `null` past the allowance. Cut into upright strips at every
 *  corner and crossing: between two cuts the free length is linear, so its middle gives the strip. */
export function freeArea(ring, obstacles, meter) {
  const shapes = [ring, ...obstacles.filter((o) => !o.thin).map((o) => o.edges ?? rectEdges(o.rect))].map((s) =>
    s.flatMap(chords),
  );
  const segs = shapes.flat();
  let allowed = Math.min(meter.left, ROOM_READS);
  // Refused work is not done, so it is not charged: the next room still has its share.
  const spend = (n) => {
    if (n > allowed) return false;
    allowed -= n;
    meter.left -= n;
    return true;
  };
  if (!spend((segs.length * segs.length) / 2)) return null;
  const xs = segs.flatMap(([a, b]) => [a.x, b.x]);
  segs.forEach(([a, b], i) => {
    for (const [c, d] of segs.slice(i + 1)) {
      const k = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
      if (k === 0) continue;
      const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / k;
      const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / k;
      if (t > 0 && t < 1 && u > 0 && u < 1) xs.push(a.x + t * (b.x - a.x));
    }
  });
  const cuts = [...new Set(xs)].sort((p, q) => p - q);
  if (!spend(cuts.length * segs.length)) return null;
  let area = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const x = (cuts[i] + cuts[i + 1]) / 2;
    const spans = shapes.map((shape) => {
      const ys = [];
      for (const [a, b] of shape) if (a.x > x !== b.x > x) ys.push(a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x));
      return ys.sort((p, q) => p - q);
    });
    // Walk up the strip counting what lies over the floor.
    const events = spans.flatMap((ys, s) => ys.map((y, k) => ({ y, floor: s === 0, step: k % 2 ? -1 : 1 })));
    events.sort((p, q) => p.y - q.y);
    let floor = 0;
    let over = 0;
    events.forEach((e, k) => {
      if (e.floor) floor += e.step;
      else over += e.step;
      if (floor > 0 && over === 0 && k + 1 < events.length) area += (events[k + 1].y - e.y) * (cuts[i + 1] - cuts[i]);
    });
  }
  return area;
}

const rectEdges = ({ x, y, w, h }) =>
  loop([
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ]);

// ── The facts.

/** The part of a piece's box its symbol surely covers: less 20 mm, or a twentieth of its short side, all
 *  round for rounded corners. `null` where the category says nothing of the outline. */
function sureBox(category, { x, y, w, h }) {
  if (!FILLS_ITS_BOX.includes(category)) return null;
  const i = Math.max(20, Math.min(w, h) / 20);
  return w > 2 * i && h > 2 * i ? { x: x + i, y: y + i, w: w - 2 * i, h: h - 2 * i } : null;
}

const box = (at, size) => ({ x: at.x, y: at.y, w: size.w, h: size.h });

/** What stands on a storey's floor, and what the doors sweep. */
function storeyObstacles(summary, ir, ignore) {
  const solids = [];
  const above = [];
  const notCounted = [];
  const add = (kind, id, rect) => solids.push({ kind, id, rect });
  for (const e of ir.elements) {
    if (e.kind === "furniture") {
      const piece = { kind: "furniture", id: e.id, rect: box(e.at, e.size) };
      if (!ignore.has(e.category)) solids.push({ ...piece, sure: sureBox(e.category, piece.rect) });
      else {
        notCounted.push(e.id);
        if (ABOVE_FLOOR.includes(e.category)) above.push(piece);
      }
    } else if (e.kind === "column") add("column", e.id, box(e.at, e.size));
    else if (e.kind === "fence") {
      const edges = loop(e.points).slice(0, e.closed ? undefined : -1);
      solids.push({ kind: "fence", id: e.id, thin: true, edges });
    }
  }
  // A turning stair's `bbox` holds floor that is no stair.
  for (const v of summary.verticals ?? [])
    for (const p of v.flights ? [...v.flights, ...(v.landings ?? [])] : [v]) add(v.kind, v.id, p.bbox);
  for (const v of summary.voids ?? []) {
    if (v.polygon) solids.push({ kind: "void", id: v.id, edges: loop(v.polygon) });
    else add("void", v.id, box(v.at, v.size));
  }
  const swings = [];
  const noSwing = [];
  for (const d of ir.elements.filter((e) => e.kind === "door")) {
    const leaves = doorLeaves(d);
    if (leaves.length === 0) noSwing.push(d.id);
    for (const s of leaves) {
      const start = Math.atan2(s.leafEnd.y - s.hinge.y, s.leafEnd.x - s.hinge.x);
      const arc = {
        center: s.hinge,
        r: s.radius,
        a: s.leafEnd,
        b: s.farJamb,
        start,
        sweep: s.sweep ? Math.PI / 2 : -Math.PI / 2,
      };
      const edges = [
        { t: "line", a: s.hinge, b: s.leafEnd },
        { t: "arc", arc },
        { t: "line", a: s.farJamb, b: s.hinge },
      ];
      swings.push({ kind: "swing", id: d.id, edges });
    }
  }
  for (const o of [...solids, ...above, ...swings]) o.box = o.rect ?? boxOf(o.edges);
  return { solids, above, swings, notCounted, noSwing };
}

/** Is `p` within `tol` of the endless line through `a` and `b`? */
const onLine = (p, a, b, tol) =>
  Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) <= tol * hyp(b.x - a.x, b.y - a.y);

/**
 * How much of a room's net floor ends with no wall, mm: where the floor goes on into the next space.
 * No public fact says it, so it is read back: an edge still on the room's own outline has had no
 * half wall taken off it, and no wall's face lies along it.
 */
function openEdgeLength(ring, room, walls, meter) {
  const outline = room.floor_polygon ?? [];
  const curves = [
    ...(room.floor_circle
      ? [{ center: { x: room.floor_circle.cx, y: room.floor_circle.cy }, r: room.floor_circle.r }]
      : []),
    ...(room.floor_arcs ?? []),
  ];
  let open = 0;
  // The part of a run `length` long that no span covers.
  const bare = (length, spans) => {
    let end = 0;
    let left = 0;
    for (const [from, to] of spans.sort((m, n) => m[0] - n[0])) {
      if (from > end) left += Math.min(from, length) - Math.min(end, length);
      end = Math.max(end, to);
    }
    return left + Math.max(0, length - end);
  };
  const beside = (o, c) => hyp(o.x - c.x, o.y - c.y) < CLOSE;
  for (const e of ring) {
    meter.left -= outline.length + curves.length;
    if (e.t === "arc") {
      const { center: c, r, sweep, start } = e.arc;
      if (!curves.some((o) => beside(o.center ?? { x: o.cx, y: o.cy }, c) && Math.abs(o.r - r) < CLOSE)) continue;
      // The parts of the arc a concentric wall runs along, as turns from its start.
      const turn = Math.abs(sweep);
      const faced = [];
      for (const w of walls) {
        meter.left -= w.arcs?.length ?? 0;
        for (const a of w.arcs ?? []) {
          if (!a || !beside(a.center, c) || Math.abs(a.r - r) > w.thickness / 2 + CLOSE) continue;
          const first = a.sweep * sweep > 0 ? a.start : a.start + a.sweep;
          const from = ((((first - start) * Math.sign(sweep)) % TAU) + TAU) % TAU;
          faced.push([from, from + Math.abs(a.sweep)], [from - TAU, from - TAU + Math.abs(a.sweep)]);
        }
      }
      open += r * bare(turn, faced);
      continue;
    }
    const length = hyp(e.b.x - e.a.x, e.b.y - e.a.y);
    if (length < CLOSE) continue;
    const mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
    const on = outline.some((p, i) => {
      const q = outline[(i + 1) % outline.length];
      return toSegment(mid.x, mid.y, p, q) < CLOSE && onLine(e.a, p, q, CLOSE) && onLine(e.b, p, q, CLOSE);
    });
    if (!on) continue;
    // The parts of the edge a wall's face runs along.
    const t = (p) => ((p.x - e.a.x) * (e.b.x - e.a.x) + (p.y - e.a.y) * (e.b.y - e.a.y)) / length;
    const faced = [];
    for (const w of walls) {
      meter.left -= w.points.length;
      w.points.forEach((p, k) => {
        const q = w.points[k + 1] ?? (w.closed ? w.points[0] : null);
        if (!q || w.arcs?.[k]) return;
        const reach = w.thickness / 2 + CLOSE;
        if (onLine(p, e.a, e.b, reach) && onLine(q, e.a, e.b, reach)) faced.push([t(p), t(q)].sort((m, n) => m - n));
      });
    }
    open += bare(length, faced);
  }
  return open < CLOSE ? 0 : open;
}

/**
 * The ways through a room's walls, `{ width, because }`: doorways and cased openings, those that touch
 * on one wall taken as one, and last its bare edge, which may run on into the widest of them.
 */
function waysThrough(ir, summary, room, open, meter) {
  meter.left -= ir.elements.length;
  const ids = new Set(
    [...summary.doors, ...summary.openings].filter((o) => o.between?.includes(room.id)).map((o) => o.id),
  );
  const spans = new Map();
  for (const e of ir.elements) {
    if ((e.kind !== "door" && e.kind !== "opening") || !ids.has(e.id)) continue;
    const { a, b, wallId, index, arc } = e.host ?? {};
    // On a curve the middle is placed by its angle; off a wall it stands alone.
    const at = !a
      ? 0
      : arc
        ? (((((Math.atan2(e.at.y - arc.center.y, e.at.x - arc.center.x) - arc.start) * Math.sign(arc.sweep)) % TAU) +
            TAU) %
            TAU) *
          arc.r
        : ((e.at.x - a.x) * (b.x - a.x) + (e.at.y - a.y) * (b.y - a.y)) / hyp(b.x - a.x, b.y - a.y);
    const key = a ? `${wallId} ${index}` : e.id;
    const because = e.kind === "door" ? "doorway" : "floor-goes-on";
    spans.set(key, [...(spans.get(key) ?? []), { from: at - e.width / 2, to: at + e.width / 2, because: [because] }]);
  }
  const ways = [];
  for (const list of spans.values()) {
    let last;
    for (const s of list.sort((p, q) => p.from - q.from)) {
      if (last && s.from <= last.to + 1) {
        last.to = Math.max(last.to, s.to);
        last.because = [...new Set([...last.because, ...s.because])];
      } else {
        ways.push(s);
        last = s;
      }
    }
  }
  const out = ways.map((s) => ({ width: s.to - s.from, because: s.because }));
  if (open > 0) {
    out.push({ width: open, because: ["floor-goes-on"] });
    const wide = out.slice(0, -1).reduce((m, o) => (o.width > m.width ? o : m), { width: 0, because: [] });
    if (wide.width > 0)
      out.push({ width: open + wide.width, because: [...new Set(["floor-goes-on", ...wide.because])] });
  }
  return out;
}

// ── The answer.

const mm = (v) => Math.round(v * 10) / 10;
const bounds = (c) => ({
  // Rounded away from each other, so the pair still holds the figure.
  low_mm: Math.floor(c.low * 10 + 1e-6) / 10,
  high_mm: Math.ceil(c.high * 10 - 1e-6) / 10,
  at: c.at ? { x: mm(c.at.x), y: mm(c.at.y) } : null,
});

/** Does a circle of diameter `d` fit: true, false, or null where the search stopped too early. */
function fits(c, d) {
  if (c.low >= d - 1e-6) return true;
  if (c.high < d - 1e-6) return false;
  return c.high - c.low <= PRECISION_MM ? true : null;
}

/** How far a circle of diameter `d` can reach out through a gap: its own segment on that chord. */
function reachOut(d, gap) {
  const r = d / 2;
  return gap >= d ? r : r - Math.sqrt(r * r - (gap * gap) / 4);
}

/**
 * One assumed diameter against one room. `room.clear` leaves the pieces out, `room.swung` the door
 * swings too. `room.sure()` keeps only what surely stands there, and `room.under(swings)` also leaves out what
 * hangs above; both search only when asked.
 *
 * A room is said not to hold the circle only when no missing fact could change it. Shrunk by what it
 * reaches out through the widest way, a circle that fits with the ways open fits the room itself.
 */
function verdict(d, room) {
  const say = (result, ...because) => ({ diameter_mm: d, result, because });
  const swung = fits(room.swung, d);
  const bare = fits(room.clear, d);
  if (swung === true) return say("fits", ...(fits(room.under(true), d) === true ? [] : ["piece-above-floor"]));
  if (bare === true && swung === false)
    return say("depends", "door-swing", ...(fits(room.under(false), d) === true ? [] : ["piece-above-floor"]));
  if (bare !== false) return say("unknown", "search-stopped");
  const least = (way) => d - 2 * reachOut(d, way.width) - 1e-6;
  const widest = room.ways.reduce((m, w) => (w.width > m.width ? w : m), { width: 0, because: [] });
  const sure = room.sure();
  if (sure.high < least(widest)) return say("does-not-fit");
  const alone = fits(sure, d);
  const because = [];
  if (alone !== false || room.clear.high < least(widest)) because.push("furniture-measured-as-box");
  if (alone === null) because.push("search-stopped");
  if (alone === false || room.clear.high >= least(widest)) {
    const by = (c) => room.ways.find((w) => c.high >= least(w));
    because.push(...(by(room.clear) ?? by(sure)).because);
  }
  return say("unknown", ...because);
}

function storeyRooms(level, summary, ir, diameters, ignore, meter) {
  const { solids, above, swings, notCounted, noSwing } = storeyObstacles(summary, ir, ignore);
  const rings = new Map((summary.quantities?.rooms ?? []).map((r) => [r.id, r]));
  const rooms = summary.rooms.map((room) => {
    const q = rings.get(room.id);
    const missing = (why) => ({ id: room.id, measured: false, missing: why });
    if (!q?.net_floor_rings) return missing(`net-floor-rings: ${q?.net_floor_rings_omitted ?? "absent"}`);
    const ring = q.net_floor_rings.flat();
    if (ring.length === 0) return missing("net-floor-rings: empty");
    const around = boxOf(ring);
    meter.left -= solids.length + above.length + swings.length;
    if (meter.left <= 0) return missing("run-allowance");
    const on = solids.filter((o) => meets(o.box, around) || o.thin);
    const swept = swings.filter((o) => meets(o.box, around));
    const over = above.filter((o) => meets(o.box, around));
    const open = openEdgeLength(ring, room, ir.walls, meter);
    const ways = waysThrough(ir, summary, room, open, meter);
    if (meter.left <= 0) return missing("run-allowance");
    const clear = largestCircle(ring, on, meter);
    const swung = swept.length > 0 ? largestCircle(ring, [...on, ...swept], meter) : clear;
    const area = freeArea(ring, on, meter);
    const found = {};
    const once = (key, search) => () => (found[key] ??= search());
    const sure = once("sure", () => {
      if (!on.some((o) => o.kind === "furniture")) return clear;
      const known = on.flatMap((o) => (o.kind !== "furniture" ? [o] : o.sure ? [{ ...o, rect: o.sure }] : []));
      return largestCircle(ring, known, meter);
    });
    const under = (withSwings) =>
      over.length === 0
        ? withSwings
          ? swung
          : clear
        : once(`under ${withSwings}`, () =>
            largestCircle(ring, [...on, ...over, ...(withSwings ? swept : [])], meter),
          )();
    const assumed = diameters.map((d) => verdict(d, { clear, swung, sure, under, ways }));
    const reaching = (list) => list.filter((o) => touches(o, ring, meter));
    return {
      id: room.id,
      measured: true,
      net_area_m2: room.net_area_m2,
      free_area_m2: area === null ? null : Math.round(area / 1e4) / 100,
      ...(ring.some((e) => e.t === "arc") ? { free_area_is_approximate: true } : {}),
      largest_circle: { doors_not_counted: bounds(clear), clear_of_door_swings: bounds(swung) },
      obstacles: reaching(on).map((o) => ({ kind: o.kind, id: o.id })),
      above_floor: reaching(over).map((o) => o.id),
      open_edge_mm: Math.round(open),
      assumed,
    };
  });
  return { level, rooms, missing: { not_counted: notCounted, doors_without_a_swing: noSwing } };
}

/** Does an obstacle reach a room's floor (its box only came near)? A corner of one inside the other,
 *  or two edges that cross. */
function touches(o, ring, meter) {
  const edges = o.rect ? rectEdges(o.rect) : o.edges;
  const of = (e) => (e.t === "line" ? [(e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2] : [e.arc.a.x, e.arc.a.y]);
  const pieces = edges.flatMap(chords);
  const walls = ring.flatMap(chords);
  meter.left -= 2 * edges.length * ring.length + pieces.length * walls.length;
  return (
    edges.some((e) => inRegion(...of(e), ring)) ||
    (!o.thin && ring.some((e) => inRegion(...of(e), edges))) ||
    walls.some(([a, b]) => pieces.some(([c, d]) => cross(a, b, c, d)))
  );
}

function cross(a, b, c, d) {
  const s = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
}

/**
 * Every room of one plan against the diameters in mm. `options.world` reads the files an `import`
 * names; `options.ignore` replaces {@link NOT_IN_THE_WAY}. A plan that does not compile gives
 * `ok: false` and its error diagnostics.
 */
export function turningSpace(source, diameters, options = {}) {
  if (diameters.length === 0 || !diameters.every((d) => Number.isFinite(d) && d > 0))
    throw new RangeError("turningSpace needs one or more diameters in mm, each above 0");
  const opts = options.world ? { world: options.world } : {};
  const summary = describe(source, { ...opts, facts: ["quantities"], netFloorRings: true });
  const resolved = resolvePlan(source, opts);
  const errors = summary.diagnostics.filter((d) => d.severity === "error");
  if (!summary.ok || errors.length > 0 || !resolved.ir) return { ok: false, errors };
  const ignore = new Set(options.ignore ?? NOT_IN_THE_WAY);
  const meter = { left: options.reads ?? RUN_READS };
  const storeys = summary.levels?.length
    ? summary.levels.map((s) => [s.level, s, resolved.levels.find((l) => l.level === s.level).ir])
    : [[1, summary, resolved.ir]];
  return {
    ok: true,
    plan: summary.plan,
    assumed_diameters_mm: diameters,
    precision_mm: PRECISION_MM,
    storeys: storeys.map(([level, s, ir]) => storeyRooms(level, s, ir, diameters, ignore, meter)),
  };
}

const USAGE =
  "usage: node turning_space.mjs <plan.arch> --diameter <mm> [--diameter <mm>]... [--ignore <category,...>]\n";

/** The command: `args` are its arguments, `out`/`err` write text; returns the exit code: 0 the plan
 *  was read (a room can still be `measured: false`), 1 it does not compile, 2 a usage error. It never
 *  says whether a circle fits. */
export function main(args, out, err) {
  const files = [];
  const diameters = [];
  let ignore;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--diameter") diameters.push(Number(args[++i] || NaN));
    else if (args[i] === "--ignore") ignore = (args[++i] ?? "").split(",").filter(Boolean);
    else files.push(args[i]);
  }
  if (
    files.length !== 1 ||
    files[0].startsWith("-") ||
    diameters.length === 0 ||
    !diameters.every((d) => d > 0 && Number.isFinite(d))
  ) {
    err(USAGE);
    return 2;
  }
  const source = readFileSync(files[0], "utf8");
  const result = turningSpace(source, diameters, ignore ? { ignore } : {});
  if (!result.ok) {
    for (const d of result.errors) err(`${formatDiagnostic(source, d)}\n`);
    return 1;
  }
  out(`${JSON.stringify(result, null, 2)}\n`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(
    process.argv.slice(2),
    (t) => process.stdout.write(t),
    (t) => process.stderr.write(t),
  );
}
