/**
 * A drawing without a room schedule measures its stamps under one building-wide count.
 * Storey readers share the remaining count and save their answers for sheet fit and drawing.
 */

import { tryChargeSteps, withStepMeter } from "../expr.js";
import type { ResolvedElement, ResolvedPlan, RRoom, RWall } from "../ir/types.js";
import { roomCurveCount } from "../geometry/room-ring.js";
import { netAreaBands, roomNetAreaMm2 } from "./net-area.js";

/** Extra work for stamps without a room schedule, across the entire drawing. */
export const MAX_STAMP_WORK = 350_000;
export type StampAreas = () => ReadonlyMap<string, number | undefined>;
export const stampAreasOf = new WeakMap<ResolvedPlan, StampAreas>();

/** Register levels lowest first. A sheet-fit or lint read of a later level first
 * consumes the same prefix as drawing the pages in order. Each level is measured once. */
export class StampAreaPlan {
  private left = MAX_STAMP_WORK;
  // Stamps may be read inside or after resolution. Give the extra neighbour and
  // interval checks one step meter across levels, independent of the reader.
  private steps = 0;
  private next = 0;
  private readonly pending: ((() => void) | undefined)[] = [];

  private charge = (total: number, edgeWork = 0): boolean => {
    const units = total - edgeWork;
    if (this.left === 0 || units > this.left || !tryChargeSteps(edgeWork)) {
      this.left = 0;
      return false;
    }
    this.left -= units;
    return true;
  };

  register(elements: readonly ResolvedElement[], walls: readonly RWall[]): StampAreas {
    const areas = new Map<string, number | undefined>();
    const index = this.pending.length;
    this.pending.push(() => {
      if (!this.left) return;
      const rooms = elements.filter((e): e is RRoom => e.kind === "room");
      if (!rooms.length) return;
      const standing = walls.filter((w) => w.status !== "demolish");
      const points = standing.reduce((n, w) => n + w.points.length, 0);
      if (!this.charge(points)) return;
      const bands = netAreaBands(standing);
      for (const room of rooms) {
        // Cover the room boundary and candidate wall-band scan even when the per-room
        // curve cap rejects the integral before it would charge any pair or probe work.
        if (!this.charge(1 + roomCurveCount(room) + points)) break;
        areas.set(room.id, roomNetAreaMm2(room, bands, this.charge));
      }
    });
    return () => {
      while (this.next <= index) {
        this.steps = withStepMeter(this.steps, this.pending[this.next]!).used;
        this.pending[this.next++] = undefined;
      }
      return areas;
    };
  }
}

export function storeyStampAreas(plan: ResolvedPlan): StampAreas {
  return stampAreasOf.get(plan) ?? new StampAreaPlan().register(plan.elements, plan.walls);
}
