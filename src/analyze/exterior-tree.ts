/**
 * **The exterior walls as a tree of loops**: one storey's `exterior` walls joined as the drawing
 * joins them, before any opening is cut, and the joined outline's loops nested. Three readers: the
 * gross internal area and the open-shell reading (`./gross-area.ts`, where the rule is written
 * out), the buildings' outlines (`./building-outlines.ts`), and the site keeps
 * (`src/keep-site.ts`), which read {@link exteriorBuildings} inside a compile handed their reader
 * (ADR 0038). None of them is on the playground's compile path (`src/compile-path.ts`): the site
 * keeps' reader is handed to the resolver, not imported by it, and loads apart
 * (`src/site-keeps-path.ts`).
 *
 * Bounded: the segments and segment contacts are counted and capped before the joinery, the
 * containment tests (loops × outline edges) before the nesting pass. Past a cap the result is
 * `"too-much-work"`.
 */

import { hasClosingSegment } from "../geometry.js";
import { type EdgeLoop, edgeMid, loopArea, loopBBox, loopWinding } from "../geometry/band.js";
import type { GridBox } from "../geometry/grid-index.js";
import type { RWall } from "../ir.js";
import { joinWallSet } from "../wall-join.js";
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

/** A closed building of the exterior walls: its outer face, and the rings standing free inside it. */
export interface ExteriorBuilding {
  outer: EdgeLoop;
  /** What each ring standing inside the building encloses (the ring's own inner face), with the
   *  buildings standing inside that again. Whether it is a court open to the sky or floor behind
   *  an inner leaf is not something the walls say: the reader decides, by what stands in it. */
  enclosed: { loop: EdgeLoop; buildings: ExteriorBuilding[]; hollow: number }[];
}

/** The outlines of `buildingOutlines` (`./building-outlines.ts`) with their structure kept, for a reader that decides what a ring inside
 *  a building is. `hollow` counts the outermost loops that enclose nothing (an open run, a garden
 *  wall): the walls there are no building, and the reader says so. Always metered, never kept. */
export function exteriorBuildings(
  walls: readonly RWall[],
  meter: TreeMeter,
): { buildings: ExteriorBuilding[]; hollow: number } | "too-much-work" {
  const tree = buildExteriorTree(walls, meter);
  if (tree === "too-much-work") return tree;
  if (!tree) return { buildings: [], hollow: 0 };
  const { outline, parent, children } = tree;
  // One visit per loop: the tree was paid for loop by loop when it was nested.
  const among = (loops: readonly number[]): { buildings: ExteriorBuilding[]; hollow: number } => {
    const buildings: ExteriorBuilding[] = [];
    let hollow = 0;
    for (const b of loops) {
      if (!children[b]!.length) {
        hollow++;
        continue;
      }
      const enclosed: ExteriorBuilding["enclosed"] = [];
      for (const floor of children[b]!)
        for (const island of children[floor]!)
          for (const inner of children[island]!) enclosed.push({ loop: outline[inner]!, ...among(children[inner]!) });
      buildings.push({ outer: outline[b]!, enclosed });
    }
    return { buildings, hollow };
  };
  return among(outline.flatMap((_, i) => (parent[i] === -1 ? [i] : [])));
}
