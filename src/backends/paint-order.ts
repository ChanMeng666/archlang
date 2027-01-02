/**
 * The SVG's layer groups, kept in the order the drawing is painted (card RM9.1069).
 *
 * The PDF paints a Scene pass by pass, node by node. The SVG puts the nodes of one CAD layer in one `<g>`, and the
 * groups stand in the order their layers are first met, so a node can land under something painted before it: a
 * `void` written first opens `A-FLOR-OVHD` ahead of `A-FLOR-STRS`, and the cross of every later void was then
 * covered by the stair it stands over. {@link paintOrder} finds such a node, whatever its layer, and puts it in a
 * further group of the same layer (`A-FLOR-OVHD-2`, the same `inkscape:label`).
 *
 * `renderSvgWith` (`svg-drawing.ts`) asks only when `mayReorder` says that boxes meet, and reaches this file through
 * `SHEET_RENDERERS`, so a page that draws loads it late.
 */

import { difference, pointAt, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { MAX_DRAW_UNITS } from "../draw-budget.js";
import { OUTDOOR_LAYERS } from "../elements/outdoor.js";
import { segmentRectangle } from "../geometry.js";
import { type Arc, ARC_MIN_STEPS, ARC_STEP_DEG, arcFromChord, arcTessellate, fullCircleArc } from "../geometry/arc.js";
import { CELL_WALK_READS, fillReads, GridIndex } from "../geometry/grid-index.js";
import { pointInPolygon, polygonSignedArea2, polygonsOverlap, segmentsProperlyCross } from "../geometry/polygon.js";
import { aiaLayer, type RenderSizes, type Scene, type SceneNode } from "../scene.js";
import { type Box, boxesMeet, emptyBox, grow, inkExtent, textBox } from "../text-layout.js";
import type { startGroundOrder } from "./svg.js";
import { effWidth, type LayerGroup } from "./svg-drawing.js";

/** Ink shallower than this (mm) is no overlap: the file's own rounding. */
const INK_EPS = 0.01;

/**
 * The reads (a count, never a time) one page may spend: a base, and so many more for each of its nodes, up to what
 * `startGroundOrder` may spend on a whole drawing (64 reads a unit). Past it, or past {@link PAINT_ORDER_PIECES},
 * nothing more is measured: every node is taken to overlap all that is painted, which still draws the right picture,
 * in more groups (never more than the drawing has nodes).
 */
const PAINT_ORDER_READS = 100_000;
const PAINT_ORDER_READS_PER_NODE = 1024;
const PAINT_ORDER_MAX_READS = 64 * MAX_DRAW_UNITS;

/** Bounded work: the most pieces of ink (a side of an outline each) one page keeps, counted before they are built. */
export const PAINT_ORDER_PIECES = 1 << 16;

/** One colour of a node's ink: a fill with its loops, or one segment of its stroke. */
interface Ink {
  colour: string;
  loops: Point[][];
  box: Box;
}

interface Painted {
  node: SceneNode;
  box: Box;
  /** The place of its group down the page's groups. */
  at: number;
  /** What `startGroundOrder` (`svg.ts`) orders it against: {@link OUTDOORS}, {@link FLOORS}, both or neither. */
  ground: number;
  ink?: Ink[];
  tested?: Painted;
}

const boxOf = (loops: readonly Point[][]): Box => {
  const box = emptyBox();
  for (const loop of loops) for (const p of loop) grow(box, p);
  return box;
};

/** The outline a node is drawn along, its curves as chords. */
function outline({ prim }: SceneNode): Point[][] {
  const chords = (arc: Arc | null, a: Point, b: Point): Point[] => (arc ? arcTessellate(arc) : [a, b]);
  const minor = (a: Point, b: Point, r: number, sweep: 0 | 1): Point[] =>
    chords(arcFromChord(a, b, r, sweep ? "cw" : "ccw", false), a, b);
  switch (prim.t) {
    case "polygon":
      return [prim.pts];
    case "line":
      return [[prim.a, prim.b]];
    case "region":
      return prim.loops;
    case "hatch":
      return prim.region;
    case "circle":
      return [arcTessellate(fullCircleArc(prim.center, prim.r))];
    case "arc":
      return [minor(prim.start, prim.end, prim.r, prim.sweep)];
    case "path":
      return prim.loops.map((loop) => {
        const ring = [loop.start];
        for (const e of loop.edges) {
          const from = ring.at(-1)!;
          if (e.t === "line") ring.push(e.to);
          else for (const p of minor(from, e.to, e.r, e.sweep).slice(1)) ring.push(p);
        }
        return ring;
      });
    case "text":
      return [textBox(prim, inkExtent(prim).w).rect];
  }
}

/** At least as many points as {@link outline} gives, without drawing it: an arc there is half a turn at most. */
function pointCount({ prim }: SceneNode): number {
  const arc = (turn: number) => Math.max(ARC_MIN_STEPS, Math.ceil(turn / ARC_STEP_DEG)) + 1;
  const sum = (loops: readonly Point[][]) => loops.reduce((n, l) => n + l.length, 0);
  switch (prim.t) {
    case "polygon":
      return prim.pts.length;
    case "region":
      return sum(prim.loops);
    case "hatch":
      return sum(prim.region);
    case "circle":
      return arc(360);
    case "arc":
      return arc(180);
    case "path":
      return prim.loops.reduce((n, l) => l.edges.reduce((k, e) => k + (e.t === "line" ? 1 : arc(180)), n + 1), 0);
    default:
      return 4;
  }
}

/** A box round all the ink of `node`. */
function nodeBox(node: SceneNode, sizes: RenderSizes): Box {
  const { prim } = node;
  const box = emptyBox();
  const pad = (p: Point, r: number) => {
    grow(box, pointAt(p.x - r, p.y - r));
    grow(box, pointAt(p.x + r, p.y + r));
  };
  const half = effWidth(node, sizes) / 2;
  // An arc of half a turn at most stays within the circle on its chord.
  const arc = (a: Point, b: Point) =>
    pad(pointAt((a.x + b.x) / 2, (a.y + b.y) / 2), half + Math.hypot(a.x - b.x, a.y - b.y) / 2);
  const all = (pts: readonly Point[]) => {
    for (const p of pts) pad(p, half);
  };
  switch (prim.t) {
    case "polygon":
      all(prim.pts);
      break;
    case "line":
      all([prim.a, prim.b]);
      break;
    case "region":
      prim.loops.forEach(all);
      break;
    case "hatch":
      prim.region.forEach(all);
      break;
    case "circle":
      pad(prim.center, prim.r + half);
      break;
    case "arc":
      arc(prim.start, prim.end);
      break;
    case "path":
      for (const { start, edges } of prim.loops) {
        let from = start;
        pad(from, half);
        for (const e of edges) {
          if (e.t === "arc") arc(from, e.to);
          pad(e.to, half);
          from = e.to;
        }
      }
      break;
    case "text":
      all(textBox(prim, inkExtent(prim).w).rect);
  }
  return box;
}

/** Every part of `node` that puts one colour on the page. A dashed line is taken whole. */
function inkOf(node: SceneNode, width: number): Ink[] {
  const { prim, paint } = node;
  const loops = outline(node);
  const open = prim.t === "line" || prim.t === "arc";
  const ink: Ink[] = [];
  const add = (colour: string, part: Point[][]) => ink.push({ colour, loops: part, box: boxOf(part) });
  if (!open && paint.fill && paint.fill !== "none") add(paint.fill, loops);
  if (prim.t !== "text" && paint.stroke && paint.stroke !== "none" && width > 0) {
    for (const loop of loops) {
      for (let i = open ? 1 : 0; i < loop.length; i++) {
        const a = loop[(i || loop.length) - 1]!;
        const b = loop[i]!;
        if (a.x !== b.x || a.y !== b.y) add(paint.stroke, [segmentRectangle(a, b, width, [0, 0])]);
      }
    }
  }
  return ink;
}

/** Does the filled area of `a` share any with that of `b`? Each may have holes (a wall round a court). */
function inkMeets(a: Ink, b: Ink, pay: (reads: number) => void): boolean {
  const cost = (m: Point[], l: Point[]) => pay(32 + 4 * (m.length + l.length) + 2 * m.length * l.length);
  const [m0, l0] = [a.loops[0]!, b.loops[0]!];
  if (a.loops.length === 1 && b.loops.length === 1) {
    cost(m0, l0);
    return polygonsOverlap(m0, l0, INK_EPS);
  }
  const holds = (m: Point[], l: Point[]): boolean => {
    cost(m, l);
    return l.every((p, i) => {
      const q = l[(i + 1) % l.length]!;
      const mid = translated(p, difference(q, p), 0.5);
      return (
        pointInPolygon(p.x, p.y, m, INK_EPS) &&
        pointInPolygon(mid.x, mid.y, m, INK_EPS) &&
        m.every((r, j) => !segmentsProperlyCross(p, q, r, m[(j + 1) % m.length]!))
      );
    });
  };
  for (const m of a.loops) {
    for (const l of b.loops) {
      cost(m, l);
      if (polygonsOverlap(m, l, INK_EPS) && !holds(m, l) && !holds(l, m)) return true;
    }
  }
  // No two outlines cross, so just inside each loop is wholly in or wholly out of either fill.
  const filled = ({ loops }: Ink, l: Point[]): boolean => {
    let turns = 0;
    for (const m of loops) if (m === l || holds(m, l)) turns += Math.sign(polygonSignedArea2(m));
    return turns !== 0;
  };
  return [...a.loops, ...b.loops].some((l) => filled(a, l) && filled(b, l));
}

/** On an outdoor layer: a surface, a fence, a rail. */
const OUTDOORS = 1;
/** The floor of a room, or a ground surface. */
const FLOORS = 2;

/** More groups than a drawing has nodes: the gap in the places that keeps room for `startGroundOrder`'s groups. */
const SLOT = 2 ** 30;

/**
 * `groupOf` gives the group each node goes in, asked once per node in paint order, and adds one to `groups` when it
 * needs it; `sort` then puts `groups` in their final order. A page that could not load this file draws with a
 * stand-in, which answers `undefined`: one group a layer.
 *
 * A node stays in `home`, its layer's first group (or the one `startGroundOrder` chose), unless ink of another
 * colour painted before it, under its own ink, is in a group further on; then it goes in the layer's last group if
 * that is far enough on, else in a new one at the end. Everything painted is in some group already, so the end is
 * always right. `ground` holds the groups `startGroundOrder` has planned, which will follow the group of
 * `lastOutdoor` and may be drawn in before that one opens, so a place is a number of its own, not an index. Two inks
 * of one colour look the same either way round and move nothing.
 *
 * Two things on outdoor layers, and a room's floor and a ground surface, are ordered by `startGroundOrder` alone: it
 * leaves the pens of surfaces that only share an edge as they are, and a room drawn over a lawn where it stands. What
 * this function has moved is no longer one of them.
 */
export function paintOrder(
  { nodes, bounds, sizes }: Scene & { sizes: RenderSizes },
  groups: LayerGroup[],
  ground?: ReturnType<ReturnType<typeof startGroundOrder>["finish"]> | null,
): { groupOf: (node: SceneNode, first: LayerGroup) => LayerGroup; sort: () => void } | undefined {
  // About sixteen nodes a cell, and at most 256 cells along the page.
  const [w, h] = [Math.max(bounds.maxX - bounds.minX, 1), Math.max(bounds.maxY - bounds.minY, 1)];
  const cell = Math.max(4 * Math.sqrt((w * h) / nodes.length), Math.max(w, h) / 256);
  let grid = new GridIndex<Painted>(cell, true);
  const place = new Map<LayerGroup, number>();
  /** The furthest group of each layer. */
  const tail = new Map<string, LayerGroup>();
  const put = (group: LayerGroup, at: number): void => {
    place.set(group, at);
    const last = tail.get(group.layer);
    if (!last || place.get(last)! < at) tail.set(group.layer, group);
  };
  const planned = ground?.extra ?? [];
  planned.forEach((group, i) => {
    put(group, SLOT + i);
    groups.push(group);
  });
  /** The next place before the planned groups, and after them. */
  let before = 0;
  let after = 2 * SLOT;
  let past = planned.length === 0;
  let seen = 0;
  const spent = Symbol();
  let reads = Math.min(PAINT_ORDER_READS + nodes.length * PAINT_ORDER_READS_PER_NODE, PAINT_ORDER_MAX_READS);
  let pieces = 0;
  /** The furthest group painted in, by {@link Painted.ground}, and of those `item` is ordered against here. */
  const top = [-1, -1, -1, -1];
  const furthestOf = (item: Painted): number =>
    top.reduce((at, t, ground) => (ground & item.ground ? at : Math.max(at, t)), item.at);
  const pay = (n: number): void => {
    reads -= n;
    if (reads < 0) throw spent;
  };
  const ink = (p: Painted): Ink[] => {
    if (p.ink) return p.ink;
    const count = pointCount(p.node);
    pieces += count;
    if (pieces > PAINT_ORDER_PIECES) throw spent;
    pay(16 * count);
    p.ink = inkOf(p.node, effWidth(p.node, sizes));
    return p.ink;
  };
  const covers = (a: Painted, b: Painted): boolean => {
    const [as, bs] = [ink(a), ink(b)];
    pay(as.length * bs.length);
    return as.some((x) => bs.some((y) => x.colour !== y.colour && boxesMeet(x.box, y.box) && inkMeets(x, y, pay)));
  };

  /** The furthest group that holds something `item` is painted over, or its own. */
  function furthest(item: Painted): number {
    pay(32 + pointCount(item.node));
    const box = nodeBox(item.node, sizes);
    item.box = box;
    let at = item.at;
    if (at < furthestOf(item)) {
      if (!grid.takesFallback(box)) pay(grid.rangeCells(box) * CELL_WALK_READS);
      grid.forEachBucket(
        box,
        (bucket) => {
          pay(bucket.length);
          for (const under of bucket) {
            if (under.at <= at || under.tested === item || item.ground & under.ground) continue;
            under.tested = item;
            if (boxesMeet(under.box, box) && covers(item, under)) at = under.at;
          }
        },
        pay,
      );
    }
    pay(fillReads(box, grid.cellSize));
    grid.insert(box, item);
    return at;
  }

  function groupOf(node: SceneNode, first: LayerGroup): LayerGroup {
    const home = ground?.moved.get(node) ?? first;
    for (; seen < groups.length; seen++) {
      const opening = groups[seen]!;
      if (place.has(opening)) continue;
      put(opening, past ? after++ : before++);
      if (opening.layer === ground?.lastOutdoor) past = true;
    }
    const outdoors = OUTDOOR_LAYERS.includes(home.layer) ? OUTDOORS : 0;
    const item: Painted = {
      node,
      box: emptyBox(),
      at: place.get(home)!,
      ground: outdoors | (node.layer === "floor" && (outdoors || home.layer === aiaLayer("floor")) ? FLOORS : 0),
    };
    let needed = furthestOf(item);
    if (reads >= 0) {
      try {
        needed = furthest(item);
      } catch (error) {
        if (error !== spent) throw error;
        reads = -1;
        grid = new GridIndex(cell, true); // and with it all the ink
      }
    }
    let group = home;
    if (needed > item.at) {
      group = tail.get(home.layer)!;
      if (place.get(group)! < needed) {
        group = { layer: home.layer, elements: [] };
        put(group, past || needed >= SLOT ? after++ : before++);
        groups.push(group);
      }
      item.at = place.get(group)!;
      item.ground = 0;
    }
    top[item.ground] = Math.max(top[item.ground]!, item.at);
    return group;
  }
  return { groupOf, sort: () => void groups.sort((a, b) => place.get(a)! - place.get(b)!) };
}
