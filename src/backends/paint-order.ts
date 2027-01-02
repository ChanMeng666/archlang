/**
 * The SVG's layer groups, kept in the order the drawing is painted (card RM9.1069).
 *
 * The PDF paints a Scene pass by pass, node by node. The SVG puts the nodes of one CAD layer in one `<g>`, and the
 * groups stand in the order their layers are first met, so a node can land under something painted before it: a
 * `void` written first opens `A-FLOR-OVHD` ahead of `A-FLOR-STRS`, and the cross of every later void was then
 * covered by the stair it stands over. {@link paintOrder} finds such a node, whatever its layer, and puts it in a
 * further group of the same layer (`A-FLOR-OVHD-2`, the same `inkscape:label`).
 */

import { difference, pointAt, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { OUTDOOR_LAYERS } from "../elements/outdoor.js";
import { segmentRectangle } from "../geometry.js";
import { type Arc, arcFromChord, arcTessellate, fullCircleArc } from "../geometry/arc.js";
import { CELL_WALK_READS, fillReads, GridIndex } from "../geometry/grid-index.js";
import { pointInPolygon, polygonSignedArea2, polygonsOverlap, segmentsProperlyCross } from "../geometry/polygon.js";
import { RENDER_PASSES, type Scene, type SceneNode, layerOf } from "../scene.js";
import { type Box, boxesMeet, emptyBox, grow, inkExtent, textBox } from "../text-layout.js";
import { effWidth, type LayerGroup } from "./svg-drawing.js";

/** Ink shallower than this (mm) is no overlap: the file's own rounding. */
const INK_EPS = 0.01;

/**
 * The reads (a count, never a time) one drawing may spend: a base, and so many more for each of its nodes. Past it
 * nothing more is measured: every node is taken to overlap all that is painted, which still draws the right picture,
 * in more groups (never more than the drawing has nodes).
 */
const PAINT_ORDER_READS = 100_000;
const PAINT_ORDER_READS_PER_NODE = 1024;

/** One colour of a node's ink: a fill with its loops, or one segment of its stroke. */
interface Ink {
  colour: string;
  loops: Point[][];
  box: Box;
}

interface Painted {
  node: SceneNode;
  box: Box;
  /** The place of its group among the groups. */
  at: number;
  /** A ground surface where `startGroundOrder` (`svg.ts`) left it. */
  ground: boolean;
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

/**
 * The group each node goes in, asked once per node in paint order; `undefined` when no layer is returned to after
 * another has opened, as on most plans. The answer adds a group to the end of `groups` when it needs one.
 *
 * A node stays in `home`, its layer's first group (or the one `startGroundOrder` chose), unless ink of another
 * colour painted before it, under its own ink, is in a group further on; then it goes in the layer's last group if
 * that is far enough on, else in a new one at the end. Everything painted is in some group already, so the end is
 * always right. Two inks of one colour look the same either way round and move nothing.
 *
 * Two ground surfaces are ordered by `startGroundOrder` alone: it leaves the pens of surfaces that only share an
 * edge as they are. A surface this function has moved is no longer such a one.
 */
export function paintOrder(
  { nodes, bounds, sizes }: Scene,
  groups: LayerGroup[],
): ((node: SceneNode, home: LayerGroup) => LayerGroup) | undefined {
  const opened = new Set<string>();
  let open: string | undefined;
  let returns = false;
  for (const pass of RENDER_PASSES) {
    for (const node of nodes) {
      if (node.layer !== pass) continue;
      const layer = layerOf(node);
      if (opened.has(layer)) returns ||= layer !== open;
      else open = layer;
      opened.add(layer);
    }
  }
  if (!returns) return undefined;

  // About sixteen nodes a cell, and at most 256 cells along the page.
  const [w, h] = [Math.max(bounds.maxX - bounds.minX, 1), Math.max(bounds.maxY - bounds.minY, 1)];
  const cell = Math.max(4 * Math.sqrt((w * h) / nodes.length), Math.max(w, h) / 256);
  const grid = new GridIndex<Painted>(cell, true);
  const place = new Map<LayerGroup, number>();
  const tail = new Map<string, LayerGroup>();
  const spent = Symbol();
  let reads = PAINT_ORDER_READS + nodes.length * PAINT_ORDER_READS_PER_NODE;
  /** The furthest group painted in, and the furthest holding more than ground surfaces left in place. */
  let top = -1;
  let topBuilt = -1;
  const pay = (n: number): void => {
    reads -= n;
    if (reads < 0) throw spent;
  };
  const ink = (p: Painted): Ink[] => (p.ink ??= inkOf(p.node, effWidth(p.node, sizes)));
  const covers = (a: Painted, b: Painted): boolean => {
    const [as, bs] = [ink(a), ink(b)];
    pay(as.length * bs.length);
    return as.some((x) => bs.some((y) => x.colour !== y.colour && boxesMeet(x.box, y.box) && inkMeets(x, y, pay)));
  };

  /** The furthest group that holds something `item` is painted over, or its own. */
  function furthest(item: Painted): number {
    const loops = outline(item.node);
    // Its outline now, and a rectangle for each side of it if its ink is ever read.
    pay(loops.reduce((n, l) => n + 16 * l.length, 32));
    const box = boxOf(loops);
    const half = effWidth(item.node, sizes) / 2;
    grow(box, pointAt(box.minX - half, box.minY - half));
    grow(box, pointAt(box.maxX + half, box.maxY + half));
    item.box = box;
    let at = item.at;
    if (at < (item.ground ? topBuilt : top)) {
      if (!grid.takesFallback(box)) pay(grid.rangeCells(box) * CELL_WALK_READS);
      grid.forEachBucket(
        box,
        (bucket) => {
          pay(bucket.length);
          for (const under of bucket) {
            if (under.at <= at || under.tested === item || (item.ground && under.ground)) continue;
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

  return (node, home) => {
    for (let i = place.size; i < groups.length; i++) {
      place.set(groups[i]!, i);
      tail.set(groups[i]!.layer, groups[i]!);
    }
    const item: Painted = {
      node,
      box: emptyBox(),
      at: place.get(home)!,
      ground: OUTDOOR_LAYERS.includes(home.layer),
    };
    let needed = Math.max(item.at, item.ground ? topBuilt : top);
    if (reads >= 0) {
      try {
        needed = furthest(item);
      } catch (error) {
        if (error !== spent) throw error;
      }
    }
    let group = home;
    if (needed > item.at) {
      group = tail.get(home.layer)!;
      if (place.get(group)! < needed) {
        group = { layer: home.layer, elements: [] };
        place.set(group, groups.length);
        tail.set(home.layer, group);
        groups.push(group);
      }
      item.at = place.get(group)!;
      item.ground = false;
    }
    top = Math.max(top, item.at);
    if (!item.ground) topBuilt = Math.max(topBuilt, item.at);
    return group;
  };
}
