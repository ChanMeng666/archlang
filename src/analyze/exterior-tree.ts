/**
 * **The exterior walls as a tree of loops**: one storey's `exterior` walls joined as the drawing
 * joins them, before any opening is cut, and the joined outline's loops nested. Three readers: the
 * gross internal area and the open-shell reading (`./gross-area.ts`, where the rule is written
 * out), and the site keeps (`src/keep-site.ts`), which read {@link buildingOutlines} inside
 * `compile()`. This module is on the compile path for that reader alone; `./gross-area.ts`, which
 * only `describe()` and `lint()` read, is not.
 *
 * Bounded: the segments and segment contacts are counted and capped before the joinery, the
 * containment tests (loops × outline edges) before the nesting pass. Past a cap the result is
 * `"too-much-work"`.
 */

import { hasClosingSegment } from "../geometry.js";
import { type EdgeLoop, edgeMid, loopArea, loopBBox, loopWinding } from "../geometry/band.js";
import type { GridBox } from "../geometry/grid-index.js";
import type { RWall } from "../ir.js";
import { joinWallSet } from "../wall-lowering.js";
import { MAX_FACE_WALL_SEGMENTS, MAX_WALL_CONTACTS, wallContacts } from "./wall-faces.js";

/**
 * The most containment tests (outline loops × outline edges) one storey's figure may cost. The
 * exterior walls of a shipped storey join into a handful of loops; this is far above any.
 */
export const MAX_GROSS_AREA_TESTS = 4_000_000;

const segmentCount = (walls: readonly RWall[]): number =>
  walls.reduce((n, w) => n + (hasClosingSegment(w) ? w.points.length : Math.max(0, w.points.length - 1)), 0);

/**
 * A caller that pays for the reading as it is made (`compile()`'s step meter): `charge` is called
 * with each pass's count before the pass runs (the segments and their pairs, the contacts the
 * joinery cuts at, then the containment tests), and `cap` replaces {@link MAX_GROSS_AREA_TESTS}
 * for the containment tests.
 */
export interface TreeMeter {
  charge: (n: number) => void;
  cap: number;
}

/** The storey's exterior walls joined into nesting loops: one reading, two readers. */
export interface ExteriorTree {
  shell: RWall[];
  outline: EdgeLoop[];
  /** Each loop's signed area: positive for an outer loop, negative for a hole. */
  signed: number[];
  boxes: GridBox[];
  /** Each loop's parent in {@link outline}, `-1` for an outermost loop. */
  parent: number[];
  children: number[][];
  /** The edges of {@link outline}, the count the containment tests are charged by. */
  edges: number;
}

/**
 * One storey's tree, kept for the two readers of one `ir.walls`: `describe()` asks for the figure and
 * for what it leaves out, and the joinery need not run twice. That array is never written after resolve.
 */
const TREES = new WeakMap<readonly RWall[], ExteriorTree | "too-much-work" | null>();

/** {@link buildExteriorTree}, once per storey's walls. */
export function exteriorTree(walls: readonly RWall[]): ExteriorTree | "too-much-work" | null {
  if (!TREES.has(walls)) TREES.set(walls, buildExteriorTree(walls));
  return TREES.get(walls) ?? null;
}

/** The exterior outline as a tree (see the module header): `null` when the storey has no exterior
 *  band at all, `"too-much-work"` past a cap. */
function buildExteriorTree(walls: readonly RWall[], meter?: TreeMeter): ExteriorTree | "too-much-work" | null {
  const shell = walls.filter((w) => w.category === "exterior" && w.thickness > 0);
  if (shell.length === 0) return null;
  // Charged before the joinery, with the walled-face rules' own counts.
  if (segmentCount(shell) > MAX_FACE_WALL_SEGMENTS) return "too-much-work";
  const segments = segmentCount(shell);
  // The contact count tests every pair of segments: a metered caller pays for the pairs first.
  meter?.charge(segments + (segments * (segments - 1)) / 2);
  const contacts = wallContacts(shell, MAX_WALL_CONTACTS);
  if (contacts > MAX_WALL_CONTACTS) return "too-much-work";
  // The joinery cuts the walls where they meet: one more per contact.
  meter?.charge(contacts);
  // The band before any opening is cut: a door in the shell leaves the enclosure closed.
  const joined = joinWallSet(
    shell.map((w) => ({ ...w, openings: [] })),
    [],
  );
  if (!joined) return null;
  const outline = joined.result.outline.filter((l) => l.length > 0);
  const edges = outline.reduce((n, l) => n + l.length, 0);
  // Charged before the containment pass: each loop is tested against every larger loop.
  if (outline.length * edges > (meter?.cap ?? MAX_GROSS_AREA_TESTS)) return "too-much-work";
  meter?.charge(outline.length * edges);

  const signed = outline.map(loopArea);
  const boxes = outline.map(loopBBox);
  // Smallest first, so the first larger loop that winds round a point is its parent.
  const rank = outline.map((_, i) => i).sort((a, b) => Math.abs(signed[a]!) - Math.abs(signed[b]!) || a - b);
  const rankOf = new Array<number>(outline.length);
  rank.forEach((i, r) => {
    rankOf[i] = r;
  });
  // A loop's parent: the smallest other loop around the middle of its first edge. The loops
  // never cross, so every point of a loop has the same parent.
  const parent = outline.map((l, i) => {
    const p = edgeMid(l[0]!);
    for (let r = rankOf[i]! + 1; r < rank.length; r++) {
      const j = rank[r]!;
      const b = boxes[j]!;
      if (p.x < b.minX || p.x > b.maxX || p.y < b.minY || p.y > b.maxY) continue;
      if (loopWinding(outline[j]!, p) !== 0) return j;
    }
    return -1;
  });
  const children = outline.map(() => [] as number[]);
  parent.forEach((pj, i) => {
    if (pj >= 0) children[pj]!.push(i);
  });
  return { shell, outline, signed, boxes, parent, children, edges };
}

/** Outer faces of closed buildings, including the faces looking into a courtyard.
 * A detached run encloses nothing. A pavilion nested in a court is a building again. */
export function buildingOutlines(walls: readonly RWall[], meter?: TreeMeter): EdgeLoop[] | "too-much-work" {
  // A metered reading is built for its caller and not kept: its cap is the caller's own, and its
  // charges are the same whatever was read before.
  const tree = meter ? buildExteriorTree(walls, meter) : exteriorTree(walls);
  if (tree === "too-much-work") return tree;
  if (!tree) return [];
  const { outline, parent, children } = tree;
  const buildings = outline.flatMap((_, i) => (parent[i] === -1 ? [i] : []));
  const loops: EdgeLoop[] = [];
  for (const building of buildings) {
    if (!children[building]!.length) continue;
    loops.push(outline[building]!);
    for (const floor of children[building]!)
      for (const island of children[floor]!)
        for (const court of children[island]!) {
          loops.push(outline[court]!);
          for (const nested of children[court]!) buildings.push(nested);
        }
  }
  return loops;
}
