/**
 * Where the labels of the `headroom` overlay's lines stand (card RM9.201). `src/overlays/headroom.ts` finds the
 * lines and draws; this decides, for every label of a storey at once, a place or the reason it has none.
 *
 * What is already on the page never moves. A label stands clear of every wall band, furniture and fixture symbol, door
 * leaf with its swing, text, headroom line, ridge, and every other label and leader of the overlay. The places are a
 * finite list, tried in this order:
 *  1. beside its own line: centred, at the line's start, at its end, then the nearest free gaps to the middle
 *     ({@link MAX_GAPS}), worked out from what stands along the line. Where the line is broken at a text, all
 *     of these are tried first for a place with drawn line beside the label's whole length, then again for one with
 *     drawn line beside at least half of it, so that it does not read as a part of that text (RM9.588);
 *  2. off the line on a short leader square to it, from one of {@link STATIONS} points of the line, up to
 *     {@link REACH} text heights out; on a broken line only from points that are drawn, the middle of its longest
 *     piece among them. The text itself may stand off a gap then: a last resort, its leader showing the line;
 *  3. the same with one bend, the text beside the leader's end;
 *  4. beside its own line, where one label placed before it stands in the way and has another place beside its own.
 * Every label is tried beside its line before any leader is drawn. Labels with fewer free places go first, then the
 * order of the lines. A leader crosses no text, door, headroom line, ridge or other leader. One that crosses nothing at
 * all is preferred; failing that it may cross a symbol. Only where the line's own room has no such place, and step 4 none
 * either, may the label stand on the floor of the room next to it, its leader through the wall between them.
 *
 * What stands turned (a slanted wall, a text along one) is read as the turned rectangle it is, not as its bounding box.
 *
 * A line too short to hold its label needs none where another line of its room and height that has one goes on from its
 * end, directly or over other such short lines.
 *
 * Bounded: every read (a grid cell, an entry of one, a ring's vertex) is charged before it is made. A quarter of the
 * reads is kept for the last step, which tests every placed label again by the same rule. The answer for a label
 * without a place is why: `invalid` (its line has no length or is not finite), `no-space` (every place was tried),
 * `budget` (the reads ran out first), `strokes` (a place needs a leader and the drawing budget has none left) or
 * `recheck` (the last test refused the place).
 */

import type { Point } from "../ast.js";
import { LABEL_CLEAR, labelPrim } from "../elements/route.js";
import { cellsFilled, GridIndex } from "../geometry/grid-index.js";
import { convexMeet, pointInPolygon } from "../geometry/polygon.js";
import { segmentEntersRing, segmentsCross } from "../label-fit.js";
import { maxOf, minOf } from "../many.js";
import type { RenderSizes } from "../scene.js";
import { inkWidth } from "../text-metrics.js";
import { type Box, boxesMeet, textBox } from "../text-layout.js";

/** The free gaps beside a line tried after its middle and its two ends. */
export const MAX_GAPS = 8;
/** The points of a line a leader may start from. */
export const STATIONS = 13;
/** How far out a leader's label may stand, in text heights past its place beside the line. */
export const REACH = 8;
/** The places beside its line a label may take from a neighbour that can move. */
const MAX_SWAPS = 8;

type TextPrim = ReturnType<typeof labelPrim>;
export type LabelMiss = "invalid" | "no-space" | "budget" | "strokes" | "recheck";

/** A line to label. `up`: the side with headroom of a line along x or y (`1`: the larger coordinate). */
export interface LabelledLine {
  a: Point;
  b: Point;
  value: string;
  /** Its room, an index into {@link LabelPage.rings}. */
  room: number;
  up?: 1 | -1;
  /** Where the line is broken: the pieces of it that are drawn, in order from `a` to `b`. Absent: drawn whole. */
  drawn?: readonly (readonly [Point, Point])[];
}

/** `wall` and `symbol` may be crossed by a leader when nothing else is free; `door` and `text` never. */
export type ObstacleKind = "wall" | "symbol" | "door" | "text";

export interface LabelPage {
  sizes: RenderSizes;
  rings: readonly (readonly Point[])[];
  /** `ring`: the rectangle itself, where it stands turned in its `box`. */
  boxes: readonly { box: Box; kind: ObstacleKind; ring?: readonly Point[] }[];
  /** Ridges and any other line a label must not stand across. The labelled lines themselves are read too. */
  lines: readonly { a: Point; b: Point }[];
}

/** A label's place; `leader` runs from the line to the text, with one bend at most. */
export interface LabelPlace {
  prim: TextPrim;
  leader?: Point[];
}

/** `with`: too short to hold a label, the line goes on, end to end, as another of its room and height that has one. */
export type LabelAnswer = LabelPlace | { with: number } | { miss: LabelMiss };

interface Mark {
  box: Box;
  ring?: readonly Point[];
  kind: ObstacleKind | "label";
  /** The label's line. */
  of?: number;
  gone?: true;
}
interface Stroke {
  a: Point;
  b: Point;
  /** The line itself, or the line whose leader this is. */
  of?: number;
  leader?: true;
}
/** Thrown when the reads run out: every search ends there. */
const SPENT = Symbol("spent");
type Span = [number, number];

/** How much of a label beside a broken line has drawn line next to it: the whole length if it can, then half. */
const SHARES = [1, 0.5] as const;
/** What a share gives way to rounding: in the search, and twice that where a place is tested. */
const ROUNDING = 1e-6;

/** The slides of a label `ink` long at which less than `need` of it stands beside the `pieces` of its line. The length
 *  beside one piece grows, holds and falls again as the label slides past it, so its rate turns four times a piece. */
function unseen(pieces: readonly Span[], ink: number, need: number): Span[] {
  const half = ink / 2;
  const turns = pieces.flatMap(([lo, hi]): Span[] => [
    [lo - half, 1],
    [hi - half, -1],
    [lo + half, -1],
    [hi + half, 1],
  ]);
  turns.sort((p, q) => p[0] - q[0]);
  const out: Span[] = [];
  let from: number | undefined = -Infinity;
  let [at, length, slope] = [0, 0, 0];
  for (const [s, turn] of turns) {
    const next: number = slope === 0 ? length : length + slope * (s - at);
    if (from !== undefined && next >= need) {
      out.push([from, at + (need - length) / slope]);
      from = undefined;
    } else if (from === undefined && next < need) from = at + (need - length) / slope;
    [at, length, slope] = [s, next, slope + turn];
  }
  if (from !== undefined) out.push([from, Infinity]);
  return out;
}

const boxOf = (pts: readonly Point[]): Box => {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of pts) {
    box.minX = Math.min(box.minX, p.x);
    box.minY = Math.min(box.minY, p.y);
    box.maxX = Math.max(box.maxX, p.x);
    box.maxY = Math.max(box.maxY, p.y);
  }
  return box;
};
const ringOf = (b: Box): Point[] => [
  { x: b.minX, y: b.minY },
  { x: b.maxX, y: b.minY },
  { x: b.maxX, y: b.maxY },
  { x: b.minX, y: b.maxY },
];
/** `rect` where neither of its sides runs along x or y, so that its box holds more than it does. */
export const turnedRect = <T extends readonly Point[]>(rect: T): T | undefined => {
  const [p, q] = [rect[0]!, rect[1]!];
  return Math.abs(q.x - p.x) > 1e-6 && Math.abs(q.y - p.y) > 1e-6 ? rect : undefined;
};
const shapeOf = (m: Mark): readonly Point[] => m.ring ?? ringOf(m.box);
/** Does a label, `rect` in `box`, meet the mark? */
const meetsMark = (rect: readonly Point[], box: Box, m: Mark): boolean =>
  boxesMeet(box, m.box) && ((!m.ring && !turnedRect(rect)) || convexMeet(rect, shapeOf(m)));
const along = (p: Point, d: Point, t: number): Point => ({ x: p.x + d.x * t, y: p.y + d.y * t });
const pairs = (pts: readonly Point[]): [Point, Point][] => pts.slice(1).map((p, i) => [pts[i]!, p]);
const isPlace = (a: LabelAnswer | undefined): a is LabelPlace => a !== undefined && "prim" in a;
const finite = (p: Point): boolean => Number.isFinite(p.x) && Number.isFinite(p.y);

/** The label at each of `lines`, or why it has none, for at most `reads` reads. `strokes` takes a leader's primitives
 *  from what the drawing may still draw. */
export function placeHeadroomLabels(
  lines: readonly LabelledLine[],
  page: LabelPage,
  reads: number,
  strokes: (n: number) => boolean = () => true,
): { answers: LabelAnswer[]; spent: number } {
  const { sizes, rings } = page;
  const size = sizes.dimFont;
  const clear = LABEL_CLEAR * size;
  const keep = Math.floor(reads / 4);
  let spent = 0;
  let limit = reads - keep;
  const pay = (n: number): void => {
    if (spent + n > limit) throw SPENT;
    spent += n;
  };

  const marks = new GridIndex<Mark>(2 * size);
  const segments = new GridIndex<Stroke>(2 * size);
  const floors = new GridIndex<number>(16 * size);
  const insert = <T>(grid: GridIndex<T>, box: Box, item: T): void => {
    pay(cellsFilled(box, grid.cellSize));
    grid.insert(box, item);
  };
  /** Does any entry of the cells `box` touches satisfy `test`? One that lies in several cells is asked again. */
  const some = <T>(grid: GridIndex<T>, box: Box, test: (item: T) => boolean): boolean => {
    if (!grid.takesFallback(box)) pay(grid.rangeCells(box));
    let hit = false;
    grid.forEachBucket(
      box,
      (bucket) => {
        if (hit) return;
        pay(4 * bucket.length);
        hit = bucket.some(test);
      },
      pay,
    );
    return hit;
  };

  const answers: (LabelAnswer | undefined)[] = lines.map(({ a, b }) =>
    finite(a) && finite(b) && Number.isFinite(Math.hypot(b.x - a.x, b.y - a.y)) && (a.x !== b.x || a.y !== b.y)
      ? undefined
      : { miss: "invalid" },
  );
  const inks = new Map<string, number>();
  const inkOf = (value: string): number => {
    const ink = inks.get(value) ?? inkWidth(value, size);
    inks.set(value, ink);
    return ink;
  };
  const runOf = (l: LabelledLine): number => Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
  const unitOf = (l: LabelledLine): Point => ({ x: (l.b.x - l.a.x) / runOf(l), y: (l.b.y - l.a.y) / runOf(l) });
  const middleOf = (l: LabelledLine): Point => ({ x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 });
  const pieces = new Map<number, Span[]>();
  /** The drawn pieces of a broken line, as distances from its middle towards `b`; none of a line drawn whole. */
  const piecesOf = (i: number): Span[] | undefined => {
    const l = lines[i]!;
    if (!l.drawn) return undefined;
    let held = pieces.get(i);
    if (!held) {
      pay(l.drawn.length);
      const [mid, u] = [middleOf(l), unitOf(l)];
      const on = (p: Point): number => (p.x - mid.x) * u.x + (p.y - mid.y) * u.y;
      held = l.drawn.map(([a, b]): Span => [on(a), on(b)]);
      pieces.set(i, held);
    }
    return held;
  };
  const fits = (l: LabelledLine): boolean => runOf(l) >= inkOf(l.value) + 2 * clear;
  /** The sides a label may stand on: above the line as it reads, then below. */
  const sidesOf = (l: LabelledLine): { side: number; mid: TextPrim; out: Point; off: number }[] =>
    [1, -1].flatMap((side) => {
      const mid = labelPrim(l.value, l.a, l.b, sizes, side, 0);
      const d = { x: mid.at.x - (l.a.x + l.b.x) / 2, y: mid.at.y - (l.a.y + l.b.y) / 2 };
      const off = Math.hypot(d.x, d.y);
      if (l.up !== undefined && (l.a.y === l.b.y ? d.y : d.x) * l.up <= 0) return [];
      return [{ side, mid, out: { x: d.x / off, y: d.y / off }, off }];
    });

  const holds = (ring: readonly Point[], pts: readonly Point[]): boolean => {
    pay(ring.length * pts.length);
    return pts.every((p) => pointInPolygon(p.x, p.y, ring));
  };
  /** The whole of a label on the floor, no corner or notch of the room's outline reaching into it. */
  const holdsLabel = (ring: readonly Point[], rect: readonly Point[]): boolean => {
    if (!holds(ring, rect)) return false;
    pay(ring.length * rect.length);
    return !ring.some((p, k) => segmentEntersRing(p, ring[(k + 1) % ring.length]!, rect));
  };

  /** Whether line `i`'s label may stand as `prim`. `ignore`: a label about to move. `led`: it stands off the line. */
  const free = (i: number, prim: TextPrim, led: boolean, ignore?: number, onLabel?: (of: number) => void): boolean => {
    const { rect, box } = textBox(prim, inkOf(prim.value));
    let blocked = false;
    const hit = some(marks, box, (m) => {
      if (m.gone || m.of === i || (m.of !== undefined && m.of === ignore) || !meetsMark(rect, box, m)) return false;
      if (m.kind === "label" && onLabel) {
        onLabel(m.of!);
        blocked = true;
        return false;
      }
      return true;
    });
    if (hit || blocked) return false;
    return !some(
      segments,
      box,
      (s) =>
        !(s.of === i && (s.leader || !led)) &&
        !(s.leader && s.of === ignore) &&
        !dead.has(s) &&
        segmentEntersRing(s.a, s.b, rect),
    );
  };
  const dead = new Set<Stroke>();
  const drawnMarks = new Map<number, Mark>();
  const drawnStrokes = new Map<number, Stroke[]>();

  /** The places beside line `i`, in the order they are tried, each inside its room; `past`: labels can be moved. */
  function* beside(i: number, past = false): Generator<TextPrim> {
    const l = lines[i]!;
    if (!fits(l)) return;
    const ring = rings[l.room]!;
    const ink = inkOf(l.value);
    const sides = sidesOf(l);
    const u = unitOf(l);
    const drawn = piecesOf(i);
    const middle = middleOf(l);
    /** At least `part` of the label beside drawn line, to a rounding. */
    const seen = ({ at }: TextPrim, part: number): boolean => {
      if (!drawn) return true;
      pay(drawn.length);
      const s = (at.x - middle.x) * u.x + (at.y - middle.y) * u.y;
      const beside = drawn.reduce(
        (sum, [lo, hi]) => sum + Math.max(0, Math.min(hi, s + ink / 2) - Math.max(lo, s - ink / 2)),
        0,
      );
      return beside >= part * ink * (1 - 2 * ROUNDING);
    };
    const given: Point[] = [];
    /** Inside the room, `part` of it beside drawn line, and not given for a larger part already. */
    const inside = (p: TextPrim, part: number): boolean => {
      if (!seen(p, part) || !holdsLabel(ring, textBox(p, ink).rect)) return false;
      if (!drawn) return true;
      pay(given.length);
      if (given.some(({ x, y }) => x === p.at.x && y === p.at.y)) return false;
      given.push(p.at);
      return true;
    };
    const most = (runOf(l) - ink) / 2 - clear;
    let found: { side: number; mid: TextPrim; slides: number[][] }[] | undefined;
    for (const [pass, part] of (drawn ? SHARES : [1]).entries()) {
      for (const { side } of sides)
        for (const end of [0, -1, 1]) {
          const p = labelPrim(l.value, l.a, l.b, sizes, side, end);
          if (inside(p, part)) yield p;
        }
      found ??= sides.map(({ side, mid }) => ({ side, mid, slides: gapsOf(i, mid, u, most, ring, past) }));
      const gaps = found.flatMap(({ side, mid, slides }) => slides[pass]!.map((s) => ({ side, mid, s })));
      gaps.sort((p, q) => Math.abs(p.s) - Math.abs(q.s) || q.side - p.side || p.s - q.s);
      for (const { mid, s } of gaps.slice(0, MAX_GAPS)) {
        const p = { ...mid, at: along(mid.at, u, s) };
        if (inside(p, part)) yield p;
      }
    }
  }

  /** How far from the middle a label slid along its line first stands free of what is beside the line, a gap each: one
   *  list, or for a broken line one for each of {@link SHARES}. */
  function gapsOf(i: number, mid: TextPrim, u: Point, most: number, ring: readonly Point[], past: boolean): number[][] {
    const { box } = textBox(mid, inkOf(mid.value));
    const [ink, w] = [inkOf(mid.value), { x: -u.y, y: u.x }];
    const reach = boxOf([-most, most].flatMap((s) => ringOf(box).map((p) => along(p, u, s))));
    const shut: Span[] = [];
    /** The slides at which the label meets the stretch `a`–`b`; none where it passes beside it. */
    const slides = (a: Point, b: Point): [number, number] | undefined => {
      // In the line's frame about the middle place: how far along, how far off.
      const at = (p: Point): [number, number] => {
        const d = { x: p.x - mid.at.x, y: p.y - mid.at.y };
        return [d.x * u.x + d.y * u.y, d.x * w.x + d.y * w.y];
      };
      const [[s0, v0], [s1, v1]] = [at(a), at(b)];
      const h = size / 2;
      if (Math.max(v0, v1) <= -h || Math.min(v0, v1) >= h) return undefined;
      const cut = (v: number): number => (v1 === v0 ? 0 : Math.min(1, Math.max(0, (v - v0) / (v1 - v0))));
      const [t0, t1] = v1 === v0 ? [0, 1] : [cut(-h), cut(h)];
      const [p, q] = [s0 + (s1 - s0) * t0, s0 + (s1 - s0) * t1];
      return [Math.min(p, q) - ink / 2, Math.max(p, q) + ink / 2];
    };
    const stroke = (a: Point, b: Point): void => {
      const cut = slides(a, b);
      if (cut) shut.push(cut);
    };
    some(marks, reach, (m) => {
      if (m.gone || m.of === i || (past && m.kind === "label")) return false;
      // From the first of its sides the label meets to the last.
      const shape = shapeOf(m);
      const cuts = shape.flatMap((p, k) => {
        const cut = slides(p, shape[(k + 1) % shape.length]!);
        return cut ? [cut] : [];
      });
      if (cuts.length > 0) shut.push([minOf(cuts.map((c) => c[0])), maxOf(cuts.map((c) => c[1]))]);
      return false;
    });
    some(segments, reach, (s) => {
      if (s.of !== i && !dead.has(s)) stroke(s.a, s.b);
      return false;
    });
    pay(ring.length);
    ring.forEach((p, k) => {
      stroke(p, ring[(k + 1) % ring.length]!);
    });
    const drawn = piecesOf(i);
    const open = (shut: Span[]): number[] => {
      pay(shut.length * (1 + Math.ceil(Math.log2(shut.length + 1))));
      shut.sort((p, q) => p[0] - q[0]);
      const out: number[] = [];
      let from = -most;
      for (const [lo, hi] of [...shut, [Infinity, Infinity] as const]) {
        const to = Math.min(lo - clear, most);
        if (to >= from) out.push(Math.min(Math.max(0, from), to));
        from = Math.max(from, hi + clear);
      }
      return out;
    };
    if (!drawn) return [open(shut)];
    return SHARES.map((part) => {
      pay(shut.length + 4 * drawn.length * (1 + Math.ceil(Math.log2(4 * drawn.length + 1))));
      // These need no clearance: taken off here, it is added again in `open`.
      const over = unseen(drawn, ink, part * ink * (1 - ROUNDING)).map(([lo, hi]): Span => [lo + clear, hi - clear]);
      return open([...shut, ...over]);
    });
  }

  const take = (i: number, place: LabelPlace): void => {
    const { rect, box } = textBox(place.prim, inkOf(place.prim.value));
    const mark: Mark = { box, ring: turnedRect(rect), kind: "label", of: i };
    insert(marks, mark.box, mark);
    drawnMarks.set(i, mark);
    const held = place.leader ? pairs(place.leader).map(([a, b]): Stroke => ({ a, b, of: i, leader: true })) : [];
    for (const s of held) insert(segments, boxOf([s.a, s.b]), s);
    drawnStrokes.set(i, held);
    answers[i] = place;
  };
  const drop = (i: number): void => {
    const mark = drawnMarks.get(i);
    if (mark) mark.gone = true;
    for (const s of drawnStrokes.get(i) ?? []) dead.add(s);
  };

  /** Whether the leader may be drawn, and how well: 0 crosses nothing at all, 1 a symbol or a wall, 2 goes to another room. */
  const crossing = (i: number, pts: readonly Point[], host: readonly Point[]): 0 | 1 | 2 | undefined => {
    const own = rings[lines[i]!.room]!;
    let soft: 0 | 1 = 0;
    const walls: Mark[] = [];
    for (const [a, b] of pairs(pts)) {
      const box = boxOf([a, b]);
      const stop = some(marks, box, (m) => {
        if (m.gone || m.of === i || !segmentEntersRing(a, b, shapeOf(m))) return false;
        if (m.kind !== "wall" && m.kind !== "symbol") return true;
        if (m.kind === "wall") walls.push(m);
        soft = 1;
        return false;
      });
      if (stop) return undefined;
      if (some(segments, box, (s) => s.of !== i && !dead.has(s) && segmentsCross(a, b, s.a, s.b))) return undefined;
      // Never over a third room or out of the building: each point of it on either floor or in a wall it crosses.
      for (let k = 1; k < 8; k++) {
        const p = along(a, { x: b.x - a.x, y: b.y - a.y }, k / 8);
        if (holds(own, [p]) || (host !== own && holds(host, [p]))) continue;
        pay(walls.length);
        const inWall = ({ box: w, ring }: Mark): boolean =>
          ring ? pointInPolygon(p.x, p.y, ring) : p.x >= w.minX && p.x <= w.maxX && p.y >= w.minY && p.y <= w.maxY;
        if (!walls.some(inWall)) return undefined;
      }
    }
    return host === own ? soft : 2;
  };

  /** The floor a label stands on: its line's room, else another that holds it whole. */
  const hostOf = (i: number, rect: readonly Point[]): readonly Point[] | undefined => {
    const own = rings[lines[i]!.room]!;
    if (holdsLabel(own, rect)) return own;
    let host: readonly Point[] | undefined;
    some(floors, boxOf(rect), (k) => {
      if (!holdsLabel(rings[k]!, rect)) return false;
      host = rings[k]!;
      return true;
    });
    return host;
  };

  /** The place of line `i`'s label on a leader: straight, then bent; one that crosses nothing before one that does, and
   *  any in its own room before one in the next (`away`). */
  const led = (i: number): (LabelPlace & { away: boolean }) | undefined => {
    const l = lines[i]!;
    const [run, u, ink, sides] = [runOf(l), unitOf(l), inkOf(l.value), sidesOf(l)];
    const middle = middleOf(l);
    let spots = Array.from(
      { length: STATIONS },
      (_, k) => (((k % 2 ? 1 : -1) * Math.ceil(k / 2)) / (STATIONS - 1)) * 0.95 * run,
    );
    const drawn = piecesOf(i);
    if (drawn) {
      pay((STATIONS + 1) * drawn.length);
      const [lo, hi] = drawn.reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p));
      spots = spots.filter((s) => drawn.some(([from, to]) => s >= from && s <= to));
      spots.push((lo + hi) / 2);
    }
    const next: (LabelPlace | undefined)[] = [];
    for (const bends of [0, 1])
      for (let j = 1; j <= REACH; j++)
        for (const s of spots)
          for (const { mid, out, off } of sides)
            for (const turn of bends ? [1, -1] : [0]) {
              const from = along(middle, u, s);
              const elbow = along(from, out, off + j * size);
              const prim = { ...mid, at: along(elbow, u, turn * (ink / 2 + clear + size)) };
              const host = hostOf(i, textBox(prim, ink).rect);
              if (!host || !free(i, prim, true)) continue;
              const leader = bends
                ? [from, elbow, along(elbow, u, turn * size)]
                : [from, along(elbow, out, -(size / 2 + clear))];
              const tier = crossing(i, leader, host);
              if (tier === 0) return { prim, leader, away: false };
              if (tier !== undefined) next[tier] ??= { prim, leader };
            }
    const place = next[1] ?? next[2];
    return place && { ...place, away: !next[1] };
  };

  /** Room for line `i` beside it by moving the one label in the way to another place beside its own line. */
  const swap = (i: number): boolean => {
    let tries = 0;
    for (const prim of beside(i, true)) {
      const near = new Set<number>();
      if (free(i, prim, false, undefined, (of) => near.add(of)) || near.size !== 1) continue;
      if (++tries > MAX_SWAPS) return false;
      const other = [...near][0]!;
      const was = answers[other];
      if (!isPlace(was) || was.leader || !free(i, prim, false, other)) continue;
      const mark = drawnMarks.get(other)!;
      let moved = false;
      drop(other);
      try {
        take(i, { prim });
        for (const next of beside(other))
          if (free(other, next, false)) {
            take(other, { prim: next });
            moved = true;
            return true;
          }
      } finally {
        // No other place for it, or the reads ran out on the way: both as they were.
        if (!moved) {
          drop(i);
          answers[i] = undefined;
          mark.gone = undefined;
          drawnMarks.set(other, mark);
        }
      }
    }
    return false;
  };

  /** The line of the same room and height, with a label, that a line too short for one goes on as: end to end (to a
   *  millimetre), over other lines too short for one if need be. */
  const continued = (i: number): number | undefined => {
    if (fits(lines[i]!)) return undefined;
    const near = (p: Point, q: Point): boolean => Math.hypot(p.x - q.x, p.y - q.y) <= 1;
    const peers = contours.get(keyOf(lines[i]!))!;
    const chain = new Set([i]);
    for (const at of chain) {
      const l = lines[at]!;
      pay(peers.length);
      for (const k of peers) {
        const { a, b } = lines[k]!;
        if (chain.has(k) || ![a, b].some((p) => near(p, l.a) || near(p, l.b))) continue;
        if (isPlace(answers[k])) return k;
        if (!fits(lines[k]!)) chain.add(k);
      }
    }
    return undefined;
  };
  const keyOf = (l: LabelledLine): string => `${l.room} ${l.value}`;
  const contours = new Map<string, number[]>();

  /** The same rule over the finished page. */
  const stands = (i: number, { prim, leader }: LabelPlace): boolean => {
    const host = hostOf(i, textBox(prim, inkOf(prim.value)).rect);
    if (!host || !free(i, prim, leader !== undefined)) return false;
    return leader ? crossing(i, leader, host) !== undefined : host === rings[lines[i]!.room];
  };

  const todo = [...lines.keys()].filter((i) => !answers[i]);
  try {
    for (const { box, kind, ring } of page.boxes) insert(marks, box, { box, kind, ring });
    for (const { a, b } of page.lines) insert(segments, boxOf([a, b]), { a, b });
    for (const i of todo)
      insert(segments, boxOf([lines[i]!.a, lines[i]!.b]), { a: lines[i]!.a, b: lines[i]!.b, of: i });
    rings.forEach((ring, k) => {
      pay(ring.length);
      insert(floors, boxOf(ring), k);
    });
    pay(todo.length);
    for (const i of todo) {
      const key = keyOf(lines[i]!);
      const peers = contours.get(key);
      if (peers) peers.push(i);
      else contours.set(key, [i]);
    }
    // Labels with fewer free places first. Past a third of the reads the rest keep the order of the lines.
    const count = new Map<number, number>();
    for (const i of todo) {
      if (spent > limit / 3) break;
      let n = 0;
      for (const p of beside(i)) if (free(i, p, false)) n++;
      count.set(i, n);
    }
    pay(todo.length * (1 + Math.ceil(Math.log2(todo.length + 1))));
    todo.sort((i, j) => (count.get(i) ?? Infinity) - (count.get(j) ?? Infinity) || i - j || 0);
    for (const i of todo) {
      for (const p of beside(i))
        if (free(i, p, false)) {
          take(i, { prim: p });
          break;
        }
    }
    // The lines too short for a label last: another line's may speak for them.
    for (const i of [...todo.filter((k) => fits(lines[k]!)), ...todo.filter((k) => !fits(lines[k]!))]) {
      if (answers[i]) continue;
      const other = continued(i);
      if (other !== undefined) {
        answers[i] = { with: other };
        continue;
      }
      const place = led(i);
      if ((!place || place.away) && swap(i)) continue;
      // Its straight pieces and its dot.
      if (place && strokes(place.leader!.length)) take(i, { prim: place.prim, leader: place.leader });
      else if (!place || place.away || !swap(i)) answers[i] = { miss: place ? "strokes" : "no-space" };
    }
  } catch (e) {
    if (e !== SPENT) throw e;
  }
  // The same rule once more over the finished page, from the reads kept for it.
  limit = reads;
  const verdicts = answers.map((held, i): LabelAnswer => {
    if (!isPlace(held)) return held ?? { miss: "budget" };
    try {
      return stands(i, held) ? held : { miss: "recheck" };
    } catch (e) {
      if (e !== SPENT) throw e;
      return { miss: "budget" };
    }
  });
  // A short line leans on a label that is still there.
  const last = verdicts.map((held): LabelAnswer => {
    if (!("with" in held)) return held;
    const by = verdicts[held.with]!;
    return isPlace(by) ? held : (by as { miss: LabelMiss });
  });
  return { answers: last, spent };
}
