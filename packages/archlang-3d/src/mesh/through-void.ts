/** A stack written below a void reaches the next storey's own roofs.
 * Require the whole outside section in the void and check the slab as
 * actually built too. A rejected void or a partly stopped wall cannot
 * open a roof. All heights here are absolute until the roof query. */
import type { Level, Polygon, Roof } from "../scene3d/types.js";
import { OVERLAP_MIN_UM2, roofField, type RoofCuts, type RoofField, type Underside } from "./roof.js";
import { rectPolygon } from "./slab.js";
import type { SlabCuts } from "./slab-cuts.js";

export interface RisingStack {
  level: number;
  wall: string;
  top: number;
  plan: Polygon;
}

export class ThroughVoid {
  private readonly stacks = new Map<Level, RisingStack[]>();
  private readonly fields = new Map<Level, RoofField | undefined>();

  at(level: Level): readonly RisingStack[] {
    return this.stacks.get(level) ?? [];
  }

  admits(upper: Level, plan: Polygon, slab: readonly Polygon[], cuts: SlabCuts): boolean {
    if (!cuts.charge(upper.voids.length + slab.length + plan.outer.length)) return false;
    const openings = upper.voids.map(({ at: [x, y], size: { w, h } }) => rectPolygon([x, y, x + w, y + h]));
    if (!cuts.covers(plan.outer, openings)) return false;
    for (const p of slab) {
      const area = cuts.shared(p, plan);
      if (area === undefined || area > OVERLAP_MIN_UM2) return false;
    }
    return true;
  }

  /** Keep the same stack for any flat roof, whose height is only known when laid. */
  add(upper: Level, stack: RisingStack, cuts: RoofCuts): Map<Roof, Underside> | undefined {
    const list = this.stacks.get(upper) ?? [];
    list.push(stack);
    this.stacks.set(upper, list);
    if (!cuts.charge(upper.roofs.length)) return;
    let edges = 0;
    for (const r of upper.roofs) {
      if (!cuts.charge(r.planes?.length ?? 0)) return;
      for (const p of r.planes ?? []) edges += p.ring.length;
    }
    if (!cuts.charge((edges + stack.plan.outer.length) ** 2)) return;
    if (!this.fields.has(upper)) this.fields.set(upper, roofField(upper.roofs));
    const ranges = new Map<Roof, Underside>();
    this.fields.get(upper)?.underside([stack.plan], ranges);
    return ranges;
  }
}
