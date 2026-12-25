/**
 * A room written by its clear size (`clear <W>x<D>`, ADR 0039): what the room resolver assumed
 * about each edge's wall when it turned the tape reading into the centreline rectangle, kept
 * beside the resolved room so `walls from rooms` can hold each assumption to the wall it then
 * derives. A leaf: the room and the wall-deriving statement both read it, neither the other.
 *
 * Kept in a side table, never on the room: a room written with `clear` resolves to the same
 * object, key for key, as the room `size` would have written.
 */

import type { RelDir, RoomEdge, RoomFaceClass } from "./ast.js";
import type { Diagnostic, Span } from "./diagnostics.js";

/** The thicknesses a group's wall-deriving statement will give its walls, read before it resolves. */
export interface WallsToCome {
  /** The exterior ring's thickness, mm; `NaN` when it could not be read. */
  exterior: number;
  /** A partition's thickness, mm; `NaN` when it could not be read. */
  partition: number;
  /** Each `between <A> and <B> thickness <mm>` clause, under `"<A> <B>"` and `"<B> <A>"`. */
  pairs: ReadonlyMap<string, number>;
  /**
   * For each room another room of the group is placed against (`right-of l` names `l`): the edge
   * of it each such placement names, and the rooms that name it. Read off the statements, never
   * the geometry. Filled by the resolver, not the statement.
   */
  named?: ReadonlyMap<string, ReadonlyMap<RoomEdge, readonly string[]>>;
}

/** What a `clear` room took one edge's wall to be. */
export interface ClearEdge {
  as: RoomFaceClass;
  /** The thickness it took, mm (0 where the statement's own thickness was refused). */
  thickness: number;
  /** The `faces` clause, when one decided it. */
  span?: Span;
}

export interface ClearInput {
  edges: Record<RoomEdge, ClearEdge>;
  /** The written `clear` value. */
  span: Span | undefined;
}

/** The edge of a room its relational placement shares with the room it names. */
export const SHARED_EDGE: Readonly<Record<RelDir, RoomEdge>> = {
  "right-of": "left",
  "left-of": "right",
  below: "top",
  above: "bottom",
};

/** The edge of the room a relational placement names that the placed room stands against. */
export const NAMED_EDGE: Readonly<Record<RelDir, RoomEdge>> = {
  "right-of": "right",
  "left-of": "left",
  below: "bottom",
  above: "top",
};

const CLEAR_INPUTS = new WeakMap<object, ClearInput>();

/** What `room` assumed when it was sized from `clear`; undefined for a room written with `size`. */
export function clearInputOf(room: object): ClearInput | undefined {
  return CLEAR_INPUTS.get(room);
}

/** Record what a room sized from `clear` assumed. */
export function recordClearInput(room: object, input: ClearInput): void {
  CLEAR_INPUTS.set(room, input);
}

/**
 * `clear` or `faces` where the form does not apply (`E_ROOM_CLEAR`): one wording for every
 * refusal, and one of two ways out (`drop`: the clause goes; else the room is written by `size`).
 * The room is still drawn.
 */
export function refuseClear(
  ctx: { diag(d: Diagnostic): void },
  id: string,
  why: string,
  span: Span | undefined,
  drop = false,
): void {
  ctx.diag({
    severity: "error",
    code: "E_ROOM_CLEAR",
    message: `Room "${id}" cannot be written by its clear size here: ${why}`,
    span,
    hints: [drop ? "Delete the clause." : BY_SIZE],
  });
}

/** The way out of every clear size that cannot stand. */
export const BY_SIZE = "Write the room's centreline `size`: the clear size plus half of each wall.";
