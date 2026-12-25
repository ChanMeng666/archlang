/**
 * Where each `place` of a Plan JSON document is printed among the root statements (RM3.1, PS3.13).
 *
 * The document holds a placed instance's elements as flattened rows marked `instance`, in the order
 * the resolver holds them, which is source order: a `place` expands where it stands. The way back
 * prints the root rows in one fixed order ({@link ROW_ORDER}) and each `place` as one statement, so
 * a `place` must be printed between the root rows its marked rows stood between. This module reads
 * that position off the rows, and says whether it restates the order the plan drew in.
 *
 * The rule: each `place` is printed as late as its rows allow, which is before the first root row
 * that follows one of its rows in the same array (doors, windows and cased openings are the one
 * `openings` array, which holds the three in source order), and never before a `place` written
 * before it. One that no root row follows is
 * printed after the last root row, where PS3.9 printed them all.
 *
 * What has to come back is the order within each drawing pass, since the scene keeps source order
 * within a pass. Rooms and `outdoor` share a pass, and so do furniture, columns and fences
 * ({@link PASSES}). Doors, windows and cased openings draw in three passes but are one order
 * here: `lint` reads the three together (two openings that overlap are named in that order), so
 * a `place` with a door stands where it stood among the root's windows too. The document
 * holds each kind in its own array, so the order of two kinds within a pass is not in it. The
 * caller that knows it (`planToJson`, which holds the resolved elements) passes `position`, and
 * {@link placeOrder} then says whether the printed order is that order (`exact`), one step per row.
 * The walls are no pass here: the resolver holds every instance's walls before the root's,
 * wherever the `place` is written.
 *
 * What this module does not see, and `planToJson` checks beside it: the root's
 * `walls from rooms`, which the way back writes before every `place`; an opening an instance's
 * own `open between` derives, which has no row (the caller passes a document that lists it and
 * asks for the same slots); and the order of dimensions, which `lint` reads by statement. So
 * `exact` here is a statement about the rows it was given, not yet about the plan.
 *
 * Invariant: pure, and linear in the rows and instances it is given (one sort of each shared pass
 * when `position` is given). It charges nothing to the step meter: its input is a document already
 * built (`resolvedToJson`) or validated (`from-json.ts`).
 */

import type { InstanceMark, PlanBodyJson } from "./types.js";

/** A root row array of the document, as `emit.ts` prints them, in the order it prints them. */
export const ROW_ORDER = ["walls", "rooms", "outdoor", "openings", "furniture", "columns", "fences", "dims"] as const;
export type RowKey = (typeof ROW_ORDER)[number];

type Row = InstanceMark;

/** The arrays a `place` is ordered in. */
const KINDS: readonly RowKey[] = ["rooms", "outdoor", "furniture", "columns", "fences", "openings", "dims"];

/** The orders that have to come back, as the {@link KINDS} each holds in document order. */
const PASSES: ReadonlyArray<readonly number[]> = [[0, 1], [2, 3, 4], [5], [6]];

/** One entry of a pass: a root row by its print index, or an instance by its index in `instances`. */
type Token = { root: number; row: Row } | { place: number; row: Row };

export interface PlaceOrder {
  /**
   * For each instance, in `instances` order, the number of root rows printed before its `place`
   * (counted over {@link ROW_ORDER}, a root row being one that carries no `instance`). Never
   * decreasing: the `place`s keep their own order.
   */
  slots: number[];
  /** Whether printing each `place` there restates the order within every pass. */
  exact: boolean;
}

/**
 * Where to print each `place` of `doc` (the root rows and `instances`), and whether that restates
 * the order the plan drew in. `position` is where a row of a shared pass stood among the plan's
 * elements; without it two kinds of one pass are taken in the document's order, one after the other.
 * With no marked row for an instance (a component that draws nothing the document lists), its
 * `place` goes after the last root row, or with the next one.
 */
export function placeOrder(
  doc: PlanBodyJson,
  instances: ReadonlyArray<{ name: string }>,
  position?: (row: object) => number,
): PlaceOrder {
  const names = new Map(instances.map((p, i) => [p.name, i]));
  const indexOf = new Map<Row, number>();
  let rootCount = 0;
  for (const key of ROW_ORDER)
    for (const row of (doc[key] ?? []) as Row[]) if (row.instance === undefined) indexOf.set(row, rootCount++);
  const kinds = KINDS.map((key) => {
    const list: Token[] = [];
    for (const row of (doc[key] ?? []) as Row[]) {
      if (row.instance === undefined) list.push({ root: indexOf.get(row)!, row });
      else {
        // A row that names no instance of the document is refused by the validator.
        const place = names.get(row.instance);
        if (place !== undefined) list.push({ place, row });
      }
    }
    return list;
  });
  // The latest slot each `place` may take: before the first root row that follows one of its rows.
  const slots = instances.map(() => rootCount);
  for (const list of kinds) {
    let next = rootCount;
    for (let i = list.length - 1; i >= 0; i--) {
      const t = list[i]!;
      if ("root" in t) next = t.root;
      else slots[t.place] = Math.min(slots[t.place]!, next);
    }
  }
  for (let i = slots.length - 2; i >= 0; i--) slots[i] = Math.min(slots[i]!, slots[i + 1]!);
  // Read each pass back off the printed order (the root rows by index, each `place` before the root
  // row of its slot and after the `place`s before it) against the order the plan held.
  let exact = true;
  for (const pass of PASSES) {
    const held = pass.flatMap((k) => kinds[k]!);
    if (position && pass.length > 1) {
      const at = new Map(held.map((t) => [t, position(t.row)]));
      held.sort((a, b) => at.get(a)! - at.get(b)!);
    }
    const places = [...new Set(held.flatMap((t) => ("place" in t ? [t.place] : [])))].sort((a, b) => a - b);
    const roots = held.flatMap((t) => ("root" in t ? [t.root] : [])).sort((a, b) => a - b);
    // The printed pass, as signed entries: a root row is its index, a `place` is `-1 - index`.
    const printed: number[] = [];
    let p = 0;
    for (const root of roots) {
      while (p < places.length && slots[places[p]!]! <= root) printed.push(-1 - places[p++]!);
      printed.push(root);
    }
    while (p < places.length) printed.push(-1 - places[p++]!);
    let at = 0;
    let last: number | undefined;
    for (const t of held) {
      const entry = "root" in t ? t.root : -1 - t.place;
      // One `place` is one statement: its consecutive rows are one entry of the pass.
      if (entry < 0 && entry === last) continue;
      last = entry;
      if (printed[at++] !== entry) exact = false;
    }
    if (at !== printed.length) exact = false;
    if (!exact) break;
  }
  return { slots, exact };
}
