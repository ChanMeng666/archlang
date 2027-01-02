/**
 * SVG serialization with outdoor ordering for the package, PNG and PDF.
 * The page takes the same planner from its optional drawing tools.
 */
import { difference, pointAt, translated } from "../algebra/coordinates.js";
import { annotateSvg, accessibleSvg } from "../scene-annotations.js";
import type { Point } from "../ast.js";
import type { CompileOptions } from "../types.js";
import { layerOf, type Scene, type SceneNode } from "../scene.js";
import { type Box, boxesMeet, emptyBox, grow, inkExtent, textBox } from "../text-layout.js";
import type { DrawRoom } from "../draw-budget.js";
import { OUTDOOR_LAYERS } from "../elements/outdoor.js";
import { segmentRectangle } from "../geometry.js";
import { CELL_WALK_READS, fillReads, GridIndex } from "../geometry/grid-index.js";
import { arcFromChord, arcPointAt, distPointToArc, fullCircleArc } from "../geometry/arc.js";
import { type EdgeLoop, loopBBox, loopWinding } from "../geometry/band.js";
import { arcParamSigned, lineCircleParams, lineLineParams } from "../geometry/intersect.js";
import {
  distPointToSegment,
  distToPolygonEdge,
  pointInPolygon,
  polygonsOverlap,
  VERTEX_EPS,
} from "../geometry/polygon.js";
import { paintOrder } from "./paint-order.js";
import { effWidth, type LayerGroup, renderSvgWith } from "./svg-drawing.js";

export {
  effDash,
  KNOCKOUT_ID,
  KNOCKOUT_MARGIN_EM,
  KNOCKOUT_MAX_HOLES_PER_MASK,
  KNOCKOUT_MAX_HOLES,
  KNOCKOUT_MAX_WORK,
  knockoutBox,
  knockoutMasks,
  xml,
} from "./svg-drawing.js";

export function renderSvg(scene: Scene, opts: CompileOptions = {}, room?: DrawRoom): string {
  return renderSvgWith({ startGroundOrder, annotateSvg, accessibleSvg, paintOrder }, scene, opts, room);
}

type GroundFill = {
  box: Box;
  at?: number;
  tested?: Box;
} & ({ ring: Point[] } | { curve: EdgeLoop });

/** Compare with the actual circle or arc path. Its hatch chords can miss a thin overlap.
 * Cut each ground edge at the floor boundary. Winding is constant between cuts.
 * If no ground edge enters the room, only a room enclosed by the ground can overlap.
 * A point on an arc before its first contact distinguishes that case from tangency.
 */
function meetsCurve(ring: Point[], curve: EdgeLoop, pay: (reads: number) => void): boolean {
  pay(ring.length + curve.length);
  const witness = curve.find((e) => e.t === "arc");
  let first = 1;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const d = difference(ring[(i + 1) % ring.length]!, a);
    // At most two intersections per edge, plus the two ends.
    pay(2 + 8 * curve.length);
    const cuts = [0, 1];
    for (const e of curve) {
      if (e.t === "line") {
        const cut = lineLineParams(a, d, e.a, difference(e.b, e.a));
        if (cut && cut.u >= 0 && cut.u <= 1 && cut.s > 0 && cut.s < 1) cuts.push(cut.s);
      } else {
        for (const t of lineCircleParams(a, d, e.arc.center, e.arc.r)) {
          if (t < 0 || t > 1) continue;
          const u = arcParamSigned(e.arc, translated(a, d, t));
          if (u < 0 || u > 1) continue;
          if (e === witness && u > 0) first = Math.min(first, u);
          cuts.push(t);
        }
      }
    }
    pay(cuts.length * (1 + Math.ceil(Math.log2(cuts.length))));
    cuts.sort((a, b) => a - b);
    for (let j = 1; j < cuts.length; j++) {
      const lo = cuts[j - 1]!;
      const hi = cuts[j]!;
      if (lo === hi) continue;
      pay(8 * curve.length);
      const p = translated(a, d, (lo + hi) / 2);
      if (
        loopWinding(curve, p) &&
        curve.every((e) => (e.t === "line" ? distPointToSegment(p, e.a, e.b) : distPointToArc(p, e.arc)) > VERTEX_EPS)
      )
        return true;
    }
  }
  if (!witness) return false;
  pay(4 * ring.length);
  const p = arcPointAt(witness.arc, first / 2);
  return pointInPolygon(p.x, p.y, ring) && distToPolygonEdge(p, ring) > VERTEX_EPS;
}

/**
 * Plan only the exceptions to one group per layer, before emitting any SVG.
 * A blocker must be earlier in paint order but later in group order. Only the
 * opaque ground tints block. A new part follows the last outdoor floor, even when
 * a rail or a label from a later pass is what first needs it.
 */
export function startGroundOrder({ nodes, sizes }: Scene, pay: (reads: number) => void) {
  const moved = new Map<SceneNode, LayerGroup>();
  const extra: LayerGroup[] = [];
  const base = new Map<string, number>();
  const index = () => ({ bounds: emptyBox(), grid: new GridIndex<GroundFill>(4000, true) });
  // Reserve the original slots first. A new ground layer can appear after a split.
  const groups = OUTDOOR_LAYERS.map(index);

  function extent(ring: Point[]) {
    pay(ring.length);
    const box = emptyBox();
    for (const p of ring) grow(box, p);
    return box;
  }

  function insert({ bounds, grid }: ReturnType<typeof index>, fill: GroundFill) {
    const { box } = fill;
    pay(2 + fillReads(box, grid.cellSize));
    grow(bounds, pointAt(box.minX, box.minY));
    grow(bounds, pointAt(box.maxX, box.maxY));
    grid.insert(box, fill);
  }

  function overlaps({ bounds, grid }: ReturnType<typeof index>, ring: Point[], box: Box, after = -1): boolean {
    if (!boxesMeet(bounds, box)) return false;
    if (!grid.takesFallback(box)) pay(grid.rangeCells(box) * CELL_WALK_READS);
    let hit = false;
    grid.forEachBucket(
      box,
      (bucket) => {
        if (hit) return;
        pay(bucket.length);
        hit = bucket.some((fill) => {
          if ((fill.at ?? 0) <= after || fill.tested === box || !boxesMeet(fill.box, box)) return false;
          fill.tested = box;
          if ("curve" in fill) return meetsCurve(ring, fill.curve, pay);
          // Ring scans, edge pairs and containment in both directions.
          const a = ring.length;
          const b = fill.ring.length;
          pay(4 * (a + b) + 5 * a * b);
          return polygonsOverlap(ring, fill.ring, VERTEX_EPS);
        });
      },
      pay,
    );
    return hit;
  }

  // Only the first proposed move needs to locate the insertion point.
  // If A-FLOR opens after the last outdoor group, no move can cross it.
  let lastOutdoor: string | undefined;
  let rooms: ReturnType<typeof index> | undefined;
  function locateFloors() {
    pay(nodes.length);
    const seen = new Set<string>();
    let firstRoom = nodes.length;
    let last = -1;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]!;
      if (node.layer !== "floor") continue;
      const name = layerOf(node);
      if (name === "A-FLOR") firstRoom = Math.min(firstRoom, i);
      if (OUTDOOR_LAYERS.includes(name) && !seen.has(name)) {
        seen.add(name);
        lastOutdoor = name;
        last = i;
      }
    }
    if (firstRoom > last) return;
    pay(nodes.length - firstRoom);
    rooms = index();
    for (let at = firstRoom; at < nodes.length; at++) {
      const node = nodes[at]!;
      if (node.layer !== "floor" || layerOf(node) !== "A-FLOR") continue;
      const { prim } = node;
      if (prim.t === "polygon") {
        insert(rooms, { at, box: extent(prim.pts), ring: prim.pts });
      } else if (prim.t === "circle" || prim.t === "path") {
        // A room has one closed boundary. Its hatch duplicates the floor.
        pay(8 * (prim.t === "circle" ? 1 : prim.loops[0]!.edges.length));
        const curve: EdgeLoop = [];
        if (prim.t === "circle") curve.push({ t: "arc", arc: fullCircleArc(prim.center, prim.r) });
        else {
          let start = prim.loops[0]!.start;
          for (const e of prim.loops[0]!.edges) {
            // Scene paths split all sweeps into minor arcs.
            const arc = e.t === "arc" && arcFromChord(start, e.to, e.r, e.sweep ? "cw" : "ccw", false);
            curve.push(arc ? { t: "arc", arc } : { t: "line", a: start, b: e.to });
            start = e.to;
          }
        }
        insert(rooms, { at, box: loopBBox(curve), curve });
      }
    }
  }

  function covered(first: number, ring: Point[], box: Box): boolean {
    for (let i = groups.length - 1; i > first; i--) {
      pay(1);
      if (overlaps(groups[i]!, ring, box)) return true;
    }
    return false;
  }

  function visit(node: SceneNode, layer: string, i: number) {
    pay(8);
    if (node.layer === "floor" && !base.has(layer)) base.set(layer, base.size);
    const first = base.get(layer);
    if (first === undefined) return; // This layer already opens above every floor.
    const { prim, paint } = node;
    let ring: Point[];
    if (prim.t === "line") {
      // Butt caps. Half the pen can be inside a lawn even with the centre on its edge.
      ring = segmentRectangle(prim.a, prim.b, effWidth(node, sizes), [0, 0]);
    } else if (prim.t === "text") {
      pay(prim.value.length);
      ring = textBox(prim, inkExtent(prim).w).rect;
    } else if (prim.t === "polygon" && paint.fill !== "none") {
      ring = prim.pts;
    } else if (prim.t === "path") {
      // The soil hatch carries the tessellated contour of a curved band.
      const hatch = nodes[i + 1]?.prim;
      if (hatch?.t !== "hatch") return;
      ring = hatch.region[0]!;
    } else if (prim.t === "hatch" || prim.t === "polygon") {
      // An outdoor tint, its pattern and its matching outline paint one
      // surface. Keep those together, including along a shared boundary.
      const part = moved.get(nodes[i - 1]!);
      if (part?.layer === layer) moved.set(node, part);
      return;
    } else return;

    const box = extent(ring);
    let target = first;
    // A retaining band also has a stroke on the tint itself.
    function touches(test: (r: Point[], b: Box) => boolean) {
      if (test(ring, box)) return true;
      if (!paint.stroke || prim.t === "line") return false;
      pay(8 * ring.length);
      return ring.some((p, j) => {
        const edge = segmentRectangle(p, ring[(j + 1) % ring.length]!, effWidth(node, sizes), [0, 0]);
        return test(edge, extent(edge));
      });
    }
    const hidden = touches((r, b) => covered(first, r, b));
    if (hidden && !lastOutdoor) locateFloors();
    // Leave a blocked patch in its original group and index it there.
    if (hidden && !(rooms && touches((r, b) => overlaps(rooms!, r, b, i)))) {
      let part = extra.at(-1);
      if (part?.layer !== layer) {
        pay(64);
        part = { layer, elements: [] };
        extra.push(part);
        groups.push(index());
      }
      moved.set(node, part);
      target = groups.length - 1;
    }
    // A retaining band is an annotation. It can move over paving, but
    // adding one must not regroup other marks such as balcony rails.
    if (node.layer === "floor" && prim.t === "polygon" && !paint.stroke) {
      insert(groups[target]!, { box, ring });
    }
  }

  return { visit, finish: () => ({ moved, extra, lastOutdoor }) };
}
