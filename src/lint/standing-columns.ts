/**
 * The columns of a storey as a door's leaf meets them (card RM9.469). The parts of each column that stand
 * clear of the walls are `src/analyze/column-parts.ts`'s; this holds them once per storey, with the counts
 * that bound the reads.
 */

import { type ColumnPart, columnParts, doorwayBox, type WalkSolids, walkSolids } from "../analyze/column-parts.js";
import { wholeColumns } from "../analyze/column-inside.js";
import { columnWidthReads, doorColumnWidths } from "../analyze/door-column-width.js";
import { swingStandoff } from "../furniture-relation.js";
import type { DoorSwing } from "../geometry.js";
import { type BBox, rectsOverlap } from "../geometry/rect.js";
import { inflateSwing, swingGap } from "../geometry/swing-overlap.js";
import type { RColumn, RDoor, ROpening } from "../ir.js";
import { hasColumnBox } from "../plugin-shape.js";
import type { LintContext } from "./context.js";
import { distPointToRect } from "./measure.js";
import type { StepStop } from "./plan-steps.js";
import { pairAllowance, type StoreyAllowance } from "./storey-allowance.js";
import { pairReads } from "./pair-steps.js";

/** File why columns went unread: one with no size, or an allowance that ran short. */
function fileSkips(ctx: LintContext, allowance: StoreyAllowance, sized = ctx.columns.every(hasColumnBox)): void {
  if (!sized) ctx.skip("unsized-column");
  for (const stop of allowance.refused) ctx.skip(stop === "budget" ? "column-budget" : stop);
}

/** The columns of a storey as a piece of furniture meets them. */
export interface FloorColumns {
  /** The parts that stand clear of the walls, a column's own next to each other; the whole columns when
   *  the walls were too many to read, so a suggested position still keeps off every one. */
  parts: readonly ColumnPart[];
  /** Which count ran short, when the walls were not read. */
  stop?: StepStop;
}

/** Kept by the storey's column list, which every copy of its context shares. */
const FLOOR = new WeakMap<readonly RColumn[], FloorColumns>();

export function floorColumns(ctx: LintContext): FloorColumns {
  let floor = FLOOR.get(ctx.columns);
  if (!floor) {
    const allowance = pairAllowance(ctx.building.planSteps);
    const parts = columnParts(ctx.columns, ctx.ir.walls, [...ctx.doors, ...ctx.openings], (n) => allowance.take(n));
    floor = parts ? { parts } : { parts: wholeColumns(ctx.columns), stop: allowance.stop };
    FLOOR.set(ctx.columns, floor);
  }
  return floor;
}

const WALKS = new WeakMap<LintContext, { walk: WalkSolids; allowance: StoreyAllowance; filed?: true }>();

function walkRead(ctx: LintContext) {
  let read = WALKS.get(ctx);
  if (!read) {
    const allowance = pairAllowance(ctx.building.planSteps);
    const walk = walkSolids(ctx.furniture, ctx.columns, { ...ctx, walls: ctx.ir.walls }, (n) => allowance.take(n));
    read = { walk, allowance };
    WALKS.set(ctx, read);
  }
  return read;
}

/** {@link walkOf} with nothing filed: for a storey read before its rules run. */
export const readWalk = (ctx: LintContext): WalkSolids => walkRead(ctx).walk;

/** What a walk on this storey goes around: its furniture and its columns. */
export function walkOf(ctx: LintContext): WalkSolids {
  const read = walkRead(ctx);
  if (!read.filed) {
    read.filed = true;
    fileSkips(ctx, read.allowance);
  }
  return read.walk;
}

/** The steps one leaf measured in full against one part of a column costs: 2.2 to 3.8 microseconds when
 *  measured, against the 140 ns a step is calibrated to (14 reads of 10 ns). A count. */
const LEAF_STEPS = 28;

/** Of the exposed parts hit, keep the rectangle nearest the leaf for clearance
 *  and the minimum hinge distance for the original contact message. */
export interface ColumnHit {
  column: RColumn;
  distance: number;
  rect: ColumnPart["rect"];
}

/** The columns as a door's leaf meets them. */
export interface LeafColumns {
  /** The columns the leaf `s`, grown by the ruleset's clearance, shares area with, in source order.
   *  One the leaf only touches is clear of it. Nothing once the allowance is short. */
  hits(s: DoorSwing): ColumnHit[];
  /** A test for the leaves a remedy tries, at most `tries` of them, all within `reach` of `at`: does this
   *  one miss every column? Refuses every leaf when the allowance is short. */
  clears(at: { x: number; y: number }, reach: number, tries: number): (s: DoorSwing) => boolean;
  /** Does the doorway of an opening moved along its wall miss every column? Reads whole columns: the walls
   *  are cut at the openings' present places, so one inside the wall has no part there yet. False when the
   *  allowance is short. */
  offDoorway(moved: RDoor | ROpening): boolean;
  /** Is the allowance short, so that a leaf {@link clears} refuses may be clear all the same? */
  short(): boolean;
  /** File what went unread. Call it when the rule is done. */
  file(): void;
}

const NONE: LeafColumns = {
  hits: () => [],
  clears: () => () => true,
  offDoorway: () => true,
  short: () => false,
  file: () => {},
};

const READ = new WeakMap<LintContext, LeafColumns>();

/** The storey's columns, for every leaf its rules ask about: one allowance, and the walls read once. */
export function leafColumns(ctx: LintContext): LeafColumns {
  if (ctx.columns.length === 0) return NONE;
  const read = READ.get(ctx) ?? readColumns(ctx);
  READ.set(ctx, read);
  return read;
}

function readColumns(ctx: LintContext): LeafColumns {
  const clr = ctx.rules.swingClearanceMm;
  const allowance = pairAllowance(ctx.building.planSteps);
  const whole = wholeColumns(ctx.columns);
  let parts: ColumnPart[] | null | undefined;
  /** The parts whose rectangle comes within `reach` of `at` along both axes; `null` when short. The walls
   *  are read only once a leaf has a column beside it. */
  const near = (at: { x: number; y: number }, reach: number, tries: number): ColumnPart[] | null => {
    const beside = ({ rect: r }: ColumnPart): boolean =>
      r.x < at.x + reach && r.x + r.w > at.x - reach && r.y < at.y + reach && r.y + r.h > at.y - reach;
    if (allowance.refused.size > 0 || !allowance.take(pairReads(whole.length))) return null;
    if (!whole.some(beside)) return [];
    parts ??= columnParts(ctx.columns, ctx.ir.walls, [...ctx.doors, ...ctx.openings], (n) => allowance.take(n));
    if (parts === null || !allowance.take(pairReads(parts.length))) return null;
    const out = parts.filter(beside);
    return allowance.take(LEAF_STEPS * tries * out.length) ? out : null;
  };
  const meets = (s: DoorSwing, { rect: r }: ColumnPart): boolean =>
    swingStandoff({ face: r.x, u: { x: 1, y: 0 }, depth: r.w, lo: r.y, hi: r.y + r.h }, inflateSwing(s, clr)) !== null;
  return {
    hits(s) {
      const out: ColumnHit[] = [];
      for (const p of near(s.hinge, s.radius + clr, 1) ?? []) {
        if (!meets(s, p)) continue;
        const distance = distPointToRect(s.hinge, p.rect);
        const last = out[out.length - 1];
        if (last?.column === p.column) {
          last.distance = Math.min(last.distance, distance);
          // On a slanted wall the closest part to the hinge can miss the leaf.
          if (clr > 0 && swingGap(s, p.rect) < swingGap(s, last.rect)) last.rect = p.rect;
        } else out.push({ ...p, distance });
      }
      return out;
    },
    clears(at, reach, tries) {
      const close = near(at, reach + clr, tries);
      // The doorway rule can spend the remaining steps after the swing rule filed its skips.
      if (close === null) ctx.skip(allowance.stop === "budget" ? "column-budget" : "plan-budget");
      return (s) => close !== null && !close.some((p) => meets(s, p));
    },
    offDoorway(moved) {
      if (!allowance.take(pairReads(whole.length))) {
        ctx.skip(allowance.stop === "budget" ? "column-budget" : "plan-budget");
        return false;
      }
      const d = doorwayBox(moved);
      return (
        d !== null &&
        !whole.some(({ rect: r }) => r.x < d.x + d.w && r.x + r.w > d.x && r.y < d.y + d.h && r.y + r.h > d.y)
      );
    },
    short: () => allowance.refused.size > 0,
    file: () => fileSkips(ctx, allowance),
  };
}

/** The columns as a doorway's approach meets them (card RM9.491). */
export interface ApproachColumns {
  /** Longest span clear of columns at the threshold, or null if the read was refused. */
  gap(d: RDoor | ROpening, inside?: readonly BBox[]): number | null;
  /** The parts clear of the walls that stand in this landing, in source order; `null` when they could not
   *  all be read. A part that only touches it is clear of it. */
  inside(landing: BBox): ColumnPart[] | null;
  /** Every part clear of the walls, for a doorway moved along its wall; `null` when they could not all be
   *  read. A column inside the wall has none: {@link LeafColumns.offDoorway} asks for it at the new place. */
  standing(): readonly ColumnPart[] | null;
  /** Has a read come up short so far, or has a column no size, so that nothing found does not mean nothing there? */
  unread(): boolean;
  /** File what went unread. Call it when the rule is done. */
  file(): void;
}

const CLEAR: ApproachColumns = {
  gap: (d) => d.width,
  inside: () => [],
  standing: () => [],
  unread: () => false,
  file: () => {},
};

const APPROACH = new WeakMap<LintContext, ApproachColumns>();

/** The storey's columns, for every doorway its rules ask about: one allowance, and the walls read once. */
export function approachColumns(ctx: LintContext): ApproachColumns {
  if (ctx.columns.length === 0) return CLEAR;
  let read = APPROACH.get(ctx);
  if (!read) {
    const allowance = pairAllowance(ctx.building.planSteps);
    const sized = ctx.columns.every(hasColumnBox);
    const paid = <T>(from: readonly T[]): readonly T[] | null =>
      allowance.refused.size === 0 && allowance.take(pairReads(from.length)) ? from : null;
    const standing = (): readonly ColumnPart[] | null => {
      const { parts, stop } = floorColumns(ctx);
      return stop ? null : paid(parts);
    };
    let widths: ReturnType<typeof doorColumnWidths> | undefined;
    read = {
      gap(d, inside) {
        const parts = standing();
        if (!parts) return null;
        if (!widths) {
          if (!allowance.take(pairReads(columnWidthReads(parts.length, 0)))) return null;
          widths = doorColumnWidths(parts.map((p) => p.rect));
        }
        if (inside && !allowance.take(pairReads(columnWidthReads(parts.length + inside.length, 0)))) return null;
        return widths(d, inside);
      },
      inside: (landing) => standing()?.filter((p) => rectsOverlap(landing, p.rect)) ?? null,
      standing,
      unread: () => allowance.refused.size > 0 || floorColumns(ctx).stop !== undefined || !sized,
      file: () => {
        fileSkips(ctx, allowance, sized);
        const { stop } = floorColumns(ctx);
        if (stop) ctx.skip(stop === "budget" ? "column-budget" : stop);
      },
    };
    APPROACH.set(ctx, read);
  }
  return read;
}
