/**
 * The columns of a storey as a door's leaf meets them (card RM9.469). The parts of each column that stand
 * clear of the walls are `src/analyze/column-parts.ts`'s; this holds them once per storey, with the counts
 * that bound the reads.
 */

import { type ColumnPart, columnParts, doorwayBox, type WalkSolids, walkSolids } from "../analyze/column-parts.js";
import { swingStandoff } from "../furniture-relation.js";
import type { DoorSwing } from "../geometry.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { type BBox, rectOverlapAmounts } from "../geometry/rect.js";
import { inflateSwing } from "../geometry/swing-overlap.js";
import type { RColumn, RDoor, ROpening } from "../ir.js";
import { hasColumnBox } from "../plugin-shape.js";
import type { LintContext } from "./context.js";
import { distPointToRect } from "./measure.js";
import { pairAllowance, pairReads, type StoreyAllowance } from "./plan-steps.js";

/** File why columns went unread: one with no size, or an allowance that ran short. */
function fileSkips(ctx: LintContext, allowance: StoreyAllowance): void {
  if (ctx.columns.some((c) => !hasColumnBox(c))) ctx.skip("unsized-column");
  for (const stop of allowance.refused) ctx.skip(stop === "budget" ? "column-budget" : stop);
}

/** The least a piece is drawn into a column, on both axes, to overlap it (mm): touching is contact. */
const INTO_COLUMN_MM = 1;

/** Is a footprint drawn into this column? One a plugin draws with no size holds nothing. The one test
 *  behind `W_FURNITURE_OVERLAP`'s columns, the suggested positions and repair's census. */
export function onColumn(r: BBox, c: RColumn): boolean {
  if (!hasColumnBox(c)) return false;
  const { ox, oy } = rectOverlapAmounts(r, { x: c.at.x, y: c.at.y, w: c.size.w, h: c.size.h });
  return Math.min(ox, oy) >= INTO_COLUMN_MM - VERTEX_EPS;
}

const WALKS = new WeakMap<LintContext, WalkSolids>();

/** What a walk on this storey goes around: its furniture and its columns. */
export function walkOf(ctx: LintContext): WalkSolids {
  let walk = WALKS.get(ctx);
  if (!walk) {
    const allowance = pairAllowance(ctx.building.planSteps);
    walk = walkSolids(ctx.furniture, ctx.columns, { ...ctx, walls: ctx.ir.walls }, (n) => allowance.take(n));
    fileSkips(ctx, allowance);
    WALKS.set(ctx, walk);
  }
  return walk;
}

/** The steps one leaf measured in full against one part of a column costs: 2.2 to 3.8 microseconds when
 *  measured, against the 140 ns a step is calibrated to (14 reads of 10 ns). A count. */
const LEAF_STEPS = 28;

/** A column a leaf meets, and how far the nearest part it meets stands from the hinge. */
export interface ColumnHit {
  column: RColumn;
  distance: number;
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
  /** File what went unread. Call it when the rule is done. */
  file(): void;
}

const NONE: LeafColumns = { hits: () => [], clears: () => () => true, offDoorway: () => true, file: () => {} };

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
  const whole = ctx.columns.flatMap((column): ColumnPart[] =>
    hasColumnBox(column)
      ? [{ column, rect: { x: column.at.x, y: column.at.y, w: column.size.w, h: column.size.h } }]
      : [],
  );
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
        if (last?.column === p.column) last.distance = Math.min(last.distance, distance);
        else out.push({ column: p.column, distance });
      }
      return out;
    },
    clears(at, reach, tries) {
      const close = near(at, reach + clr, tries);
      return (s) => close !== null && !close.some((p) => meets(s, p));
    },
    offDoorway(moved) {
      if (!allowance.take(pairReads(whole.length))) return false;
      const d = doorwayBox(moved);
      return (
        d !== null &&
        !whole.some(({ rect: r }) => r.x < d.x + d.w && r.x + r.w > d.x && r.y < d.y + d.h && r.y + r.h > d.y)
      );
    },
    file: () => fileSkips(ctx, allowance),
  };
}
