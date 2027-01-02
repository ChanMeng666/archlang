/**
 * The `furniture` list of a `describe()` summary: {@link furnitureSummaries}, one
 * {@link FurnitureSummary} per piece, with the `clear` zone facts when a piece declares one.
 * Moved out of `summarize`.
 *
 * Pure. Comparisons, clips, swing tests and column reads for a `clear` zone draw from
 * a storey's allowance and a total over the storeys, as `lint()` draws them (`src/lint/plan-steps.ts`).
 */

import { CLEAR_ZONES, type Point } from "../ast.js";
import { frontsOfBack } from "../elements/back-line.js";
import { seatingOf } from "../elements/seating.js";
import { channelOf } from "../elements/shower-drain.js";
import type { RBackLine, RColumn, RDoor, RFurniture, RSeating, RWall as RWallFact } from "../ir.js";
import { clearCorners, measureCorner } from "../furniture-corners.js";
import { type DeclaredWorld, clearWorldOf, measureClear } from "../furniture-relation.js";
import { RING_READS_PER_STEP } from "../geometry/polygon.js";
import { pushAll } from "../many.js";
import { roundAway } from "../num-format.js";
import type { PlanSteps } from "../lint/plan-steps.js";
import { type StoreyAllowance, pairAllowance, storeyAllowance } from "../lint/storey-allowance.js";
import { measureBehind } from "../seating-clear.js";
import { withStools } from "../seating-stools.js";
import type { ClearFact, FurnitureSummary } from "./types.js";
import { instanceOf } from "./shared-rows.js";

/** One summary per piece, in element order; `walls`, `doorEls` and `columns` are the obstacles of the `clear` world. */
export function furnitureSummaries(
  furnEls: RFurniture[],
  walls: readonly RWallFact[],
  doorEls: readonly RDoor[],
  columns: readonly RColumn[],
  plan?: PlanSteps,
  listPlan?: PlanSteps,
): FurnitureSummary[] {
  // The `clear` measure's obstacle world, built only when a piece declares a zone, so a plan
  // without one does no new work.
  const clearWorld = furnEls.some((f) => f._clear || f._seating?.behind !== undefined)
    ? clearWorldOf(withStools(furnEls), walls, doorEls, columns)
    : undefined;
  const allowance = storeyAllowance(plan);
  const pairs = pairAllowance(plan);
  const lists = pairAllowance(listPlan);
  const furniture: FurnitureSummary[] = furnEls.map((f) => {
    const free: number[] = [];
    return {
      id: f.id,
      category: f.category,
      ...(f.poly ? { polygon: f.poly.map((p) => ({ ...p })) } : {}),
      ...(f.label !== undefined ? { label: f.label } : {}),
      ...(f.room !== undefined ? { room: f.room } : {}),
      ...(f.rotate ? { rotate: f.rotate } : {}),
      ...instanceOf(f),
      ...(f._relation !== undefined ? { relation: f._relation } : {}),
      ...(f._facing !== undefined ? { facing: f._facing } : {}),
      ...(f._clear && clearWorld ? { clear: clearFacts(f, f._clear, clearWorld, allowance, pairs, lists, free) } : {}),
      ...(f._seating ? seatingFacts(f, f._seating, clearWorld, pairs) : {}),
      ...(f._drain ? { drain: drainFact(f) } : {}),
      ...(f.sections
        ? {
            height_mm: f.sections.height,
            sections: f.sections.items.map(({ kind, base, height }) => ({ kind, base_mm: base, height_mm: height })),
          }
        : {}),
      ...(f._back ? backFacts(f._back, free) : {}),
    };
  });
  return furniture;
}

/** The same rows as objects of their own: the top level repeats the lowest storey's. */
export function copyFurnitureRows(rows: readonly FurnitureSummary[]): FurnitureSummary[] {
  return rows.map((row) => {
    const copy = { ...row, ...(row.polygon ? { polygon: row.polygon.map((p) => ({ ...p })) } : {}) };
    if (row.sections) copy.sections = row.sections.map((s) => ({ ...s }));
    if (row.cabinet) copy.cabinet = row.cabinet.map((p) => ({ ...p }));
    if (row.seating)
      copy.seating = row.seating.map((s) => ({
        ...s,
        from: { ...s.from },
        to: { ...s.to },
        stools: s.stools.map((p) => ({ ...p })),
        facing: { ...s.facing },
        ...(s.clear ? { clear: { ...s.clear } } : {}),
        ...(s.clear_omitted ? { clear_omitted: { ...s.clear_omitted } } : {}),
      }));
    if (row.drain) copy.drain = { ...row.drain, at: { ...row.drain.at } };
    if (row.back) copy.back = { ...row.back, points: row.back.points.map((p) => ({ ...p })) };
    if (row.fronts)
      copy.fronts = row.fronts.map((r) => ({ ...r, from: { ...r.from }, to: { ...r.to }, facing: { ...r.facing } }));
    if (!row.clear) return copy;
    const clear: NonNullable<FurnitureSummary["clear"]> = {};
    for (const zone of CLEAR_ZONES) {
      const fact = row.clear[zone];
      if (fact) clear[zone] = copyFact(fact);
    }
    for (const zone of CLEAR_ZONES) {
      const omitted = row.clear[`${zone}_omitted`];
      if (omitted) clear[`${zone}_omitted`] = { ...omitted };
    }
    const { corners, corners_omitted: missed } = row.clear;
    if (corners)
      clear.corners = Object.fromEntries(Object.entries(corners).map(([side, fact]) => [side, copyFact(fact)]));
    if (missed) clear.corners_omitted = { ...missed };
    return { ...copy, clear };
  });
}

const thousandths = (v: number): number => roundAway(v * 1000) / 1000 + 0;

/** The back line and its fronts; `free` is the depth measured ahead of each, or empty. */
function backFacts(back: RBackLine, free: readonly number[]): Pick<FurnitureSummary, "back" | "fronts"> {
  return {
    back: { points: back.points.map((p) => ({ ...p })), depth: back.depth, side: back.side },
    fronts: frontsOfBack(back).map((r, i) => ({ ...r, ...(free.length ? { measured: free[i]! } : {}) })),
  };
}

/** Where the channel of a shower lies, to a thousandth of a millimetre. */
function drainFact(f: RFurniture): NonNullable<FurnitureSummary["drain"]> {
  const { centre, along, length, width } = channelOf(f);
  return {
    kind: "channel",
    at: { x: thousandths(centre.x), y: thousandths(centre.y) },
    along,
    length: thousandths(length),
    width,
  };
}

/** The seated side of an island, to a thousandth of a millimetre; the direction keeps its digits. */
function seatingFacts(
  f: RFurniture,
  s: RSeating,
  world: DeclaredWorld | undefined,
  pairs: StoreyAllowance,
): Pick<FurnitureSummary, "seating" | "cabinet"> {
  const declared = s.behind;
  const free = world && declared !== undefined ? measureBehind(f, world, pairs) : undefined;
  const { from, to, out, centres, cabinet } = seatingOf(f)!;
  const at = (p: Point): Point => ({ x: thousandths(p.x), y: thousandths(p.y) });
  return {
    seating: [
      {
        from: at(from),
        to: at(to),
        overhang: s.overhang,
        stools: centres.map(at),
        facing: { x: 0 - out.x, y: 0 - out.y },
        ...(free && declared !== undefined ? { clear: { declared, measured: thousandths(free.measured) } } : {}),
        ...(free === null && declared !== undefined ? { clear_omitted: { declared, reason: pairs.stop! } } : {}),
      },
    ],
    cabinet: cabinet.map(at),
  };
}

const copyFact = <T extends Pick<ClearFact, "allowed">>(fact: T): T => ({
  ...fact,
  ...(fact.allowed ? { allowed: [...fact.allowed] } : {}),
});

const MAX_ALLOWED_IDS = 50;

/** Compare both sides with the final depth, then report each qualifying piece once in source order. */
function allowedIds(
  furniture: readonly RFurniture[],
  passed: ReadonlyMap<number, number>,
  measured: number,
  lists: StoreyAllowance,
): Pick<ClearFact, "allowed" | "allowed_omitted"> {
  if (!passed.size) return {};
  const indices: number[] = [];
  let count = 0;
  for (const [index, at] of passed) {
    if (at >= measured) continue;
    count++;
    if (lists.take(1)) indices.push(index);
  }
  if (!count) return {};
  // Bounded work.
  if (indices.length < count || !lists.take(Math.ceil((count * Math.ceil(Math.log2(count))) / RING_READS_PER_STEP)))
    return { allowed_omitted: count };
  indices.sort((a, b) => a - b);
  const allowed: string[] = [];
  for (const index of indices) {
    const id = furniture[index]!.id;
    if (allowed.length === MAX_ALLOWED_IDS || !lists.take(2 * (1 + id.length))) break;
    allowed.push(id);
  }
  const omitted = count - allowed.length;
  return { ...(allowed.length ? { allowed } : {}), ...(omitted ? { allowed_omitted: omitted } : {}) };
}

/** The declared clear zones of one piece, each with its measured free depth (ADR 0029 §4). */
function clearFacts(
  f: RFurniture,
  c: NonNullable<RFurniture["_clear"]>,
  world: DeclaredWorld,
  allowance: StoreyAllowance,
  pairs: StoreyAllowance,
  lists: StoreyAllowance,
  free: number[],
): NonNullable<FurnitureSummary["clear"]> {
  const out: NonNullable<FurnitureSummary["clear"]> = {};
  for (const zone of CLEAR_ZONES) {
    const declared = c[zone];
    if (declared === undefined) continue;
    const passed = c[`${zone}Allow`] && new Map<number, number>();
    const depth = measureClear(f, zone, declared, world, allowance, pairs, passed);
    if (!depth) {
      out[`${zone}_omitted`] = { declared, reason: pairs.stop! };
      continue;
    }
    const { measured, columnsOmitted } = depth;
    pushAll(free, depth.fronts ?? []);
    out[zone] = {
      declared,
      measured,
      ...(passed ? allowedIds(world.furniture, passed, measured, lists) : {}),
      ...(columnsOmitted ? { columns_omitted: columnsOmitted } : {}),
    };
  }
  for (const corner of clearCorners(f)) {
    const passed = c.cornersAllow && new Map<number, number>();
    const m = measureCorner(corner, f, world, pairs, undefined, passed);
    if (!m) {
      out.corners_omitted = { reason: pairs.stop! };
      break;
    }
    out.corners = {
      ...out.corners,
      [corner.side]: {
        side: corner.beside.depth,
        front: corner.ahead.depth,
        short: m.short,
        ...(passed ? allowedIds(world.furniture, passed, Number.POSITIVE_INFINITY, lists) : {}),
      },
    };
  }
  return out;
}
