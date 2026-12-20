/** A roof can remove a joint even when both wall centrelines still meet in the plan.
 * Keep the core's join everywhere above the floor. In cells of zero height, the core
 * joins the walls that keep their height, in their original order. */
import type { RWall } from "@chanmeng666/archlang";
import { tessellateLoops } from "../curves.js";
import { reachesFloor, roofField, roofsOver, wallFollows } from "../mesh/roof.js";
import { cutUnder, planArea } from "../mesh/slab.js";
import { overlapArea } from "../scene3d/overlap.js";
import type { Assumption, Level, Polygon, Wall } from "../scene3d/types.js";
import { umPoint } from "../units.js";
import { type Piece, type measureJoints, wallOwnership } from "./ownership.js";

const polygon = ({ outer, holes }: Piece): Polygon => ({
  outer: outer.map(umPoint),
  ...(holes.length ? { holes: holes.map((r) => r.map(umPoint)) } : {}),
});

type Measure = Parameters<typeof measureJoints>[1];

export function roofJoints(
  lv: Level,
  levels: readonly Level[],
  walls: readonly RWall[],
  tol: number,
  ledger: Assumption[],
): Measure {
  if (walls.length < 2) return;
  const roofs = roofsOver(lv, levels);
  if (!roofs.some(reachesFloor)) return;
  const field = roofField(roofs);
  if (!field) return;
  const following = new Set<number>();
  const vacant: Polygon[] = [];
  const cuts = new Map(lv.openings.map((o) => [o.id, { outer: o.cut }]));
  lv.walls.forEach((w, i) => {
    const plan = [...w.body, ...w.cuts.flatMap((id) => cuts.get(id) ?? [])];
    if (!wallFollows(field, w, plan)) return;
    following.add(i);
    // The same snapped cells the mesher tests at the wall's foot. A positive
    // cap above the floor cannot turn a standing cell into an empty one.
    for (const p of plan) field.solid(p, 0, 0, { outside: w.height, empty: vacant, thickness: w.thickness });
  });
  if (!following.size) return;
  if (vacant.length && following.size < walls.length) {
    const standing = walls.filter((_, i) => !following.has(i));
    const joined = wallOwnership(standing, (loops) => tessellateLoops(loops, tol));
    const recipients = lv.walls.filter((_, i) => !following.has(i));
    const restored = new Map<Wall, Pick<Wall, "footprint" | "body">>();
    const overlaps = (p: Polygon, region: Polygon[]) => region.some((q) => overlapArea(p, q) > 0);
    // Clip the new join to the old share plus the empty cells. Keep a whole
    // piece verbatim when it all fits, including a closed flue's inner ring.
    const restore = (pieces: Piece[], old: Polygon[]): Polygon[] | undefined => {
      const out: Polygon[] = [];
      for (const p of pieces.map(polygon)) {
        const region = [...old, ...vacant].filter((q) => overlapArea(p, q) > 0);
        const split = cutUnder(p, region, "roof");
        if (!split) return;
        out.push(...(split.clear.length ? split.under : [p]));
      }
      return out;
    };
    const unresolved = (w: Wall): undefined => {
      ledger.push({
        kind: "wall",
        id: w.id,
        field: `joint(L${lv.level})`,
        value: "plan ownership retained",
        provenance: "derived",
        rule: "roof-joint-cut-unresolved",
      });
    };
    for (const o of joined.owned) {
      const w = recipients[o.index];
      if (!w || !o.pieces.some((p) => overlaps(polygon(p), vacant))) continue;
      const footprint = restore(o.pieces, w.footprint);
      const body = restore(o.body, w.body);
      if (!footprint || !body) return unresolved(w);
      restored.set(w, { footprint, body });
    }
    // Give up only the pieces actually reclaimed. Keep the level outline for
    // the floor slab and keep the cut walls for the roof and opening ledger.
    const claimed = [...restored.values()].flatMap((w) => w.footprint);
    const release = (polys: Polygon[]): Polygon[] | undefined => {
      const out: Polygon[] = [];
      for (const p of polys) {
        const here = claimed.filter((q) => overlapArea(p, q) > 0);
        if (!here.length) {
          out.push(p);
          continue;
        }
        const split = cutUnder(p, here, "roof");
        if (!split) return;
        out.push(...split.clear);
      }
      return out;
    };
    for (const i of following) {
      const w = lv.walls[i] as Wall;
      if (!w.footprint.some((p) => overlaps(p, claimed))) continue;
      const footprint = release(w.footprint);
      const body = release(w.body);
      if (!footprint || !body) return unresolved(w);
      restored.set(w, { footprint, body });
    }
    // Giving up or gaining even one leg of a flue can cross the half-coverage
    // threshold in either direction. Preserve the decision through Scene3D round trips.
    lv.walls.forEach((wall, i) => {
      const parts = restored.get(wall);
      if (parts) Object.assign(wall, parts, { followsRoof: following.has(i) });
    });
  }
  // Measure the pair's loss at the joint itself. A wall can meet two others
  // at different heights, or lose only the far end of a single crossing.
  return (lower, taller, alone, kept) => {
    if (!following.has(lower.index) && !following.has(taller.index)) return;
    const joint: Polygon[] = [];
    const retained = kept.pieces.map(polygon);
    for (const p of alone.pieces) {
      const split = cutUnder(polygon(p), retained, "roof");
      if (!split) return;
      joint.push(...split.clear);
    }
    let high = 0;
    const empty: Polygon[] = [];
    const outside = (following.has(lower.index) ? lower : taller).wall.height * 1000;
    for (const p of joint) high = Math.max(high, field.solid(p, 0, 0, { outside, empty }).high);
    // The pair alone includes cells owned by a third wall. Those cells never
    // entered vacant, but a joint wholly below the floor still has no notch.
    if (high === 0) return { area: 0, height: 0 };
    // A narrow notch may itself fall below the roof overlap tolerance. When
    // the owner follows the roof, use the very cells it gave up above.
    const gone = following.has(lower.index)
      ? joint.reduce((s, p) => s + vacant.reduce((t, q) => t + overlapArea(p, q), 0), 0)
      : planArea(empty);
    return {
      area: (planArea(joint) - gone) / 1e6,
      height: following.has(lower.index) ? high / 1000 : lower.wall.height,
    };
  };
}
