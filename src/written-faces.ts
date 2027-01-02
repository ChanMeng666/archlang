/**
 * What the resolver reads of a wall and a room that meet by the lengths as written and are drawn apart
 * (RM9.945): `flush`, a fixture's derived turn and the side a door swings to are decided while a plan
 * resolves, before anything can compare it with its exact twin (`src/analyze/written-contacts.ts`).
 *
 * So a plan whose resolution asked ({@link asksWritten}) is resolved once more with the answers
 * ({@link answerWritten}, `src/written-reading.ts`). They travel with the `World` of that resolution,
 * an object no other resolution has, and so are part of what a stage memo knows it by. Nothing here is
 * read for a plan without an imperial literal. Side tables only: no geometry and no steps.
 */
import type { WallSegment } from "./geometry.js";
import type { ResolvedPlan, RRoom } from "./ir.js";
import type { World } from "./world.js";

/** A room that stands on a wall's face by its written lengths and is drawn off it. */
export interface WrittenRoom {
  /** Its floor, moved onto the faces drawn. */
  shape: NonNullable<RRoom["_contact"]>;
  /** How far off the face its edge is drawn, by wall segment ({@link segKey}). */
  gaps: ReadonlyMap<string, number>;
}

/** Those rooms, by storey (`undefined` for a plan without `level`) and by id. */
export type WrittenRooms = Map<number | undefined, ReadonlyMap<string, WrittenRoom>>;

export const segKey = (wallId: string, index: number): string => `${wallId}#${index}`;

const answers = new WeakMap<World, WrittenRooms>();
/** Have the resolution under `world`, which nothing else may use, read `rooms`. */
export const answerWritten = (world: World, rooms: WrittenRooms): World => {
  answers.set(world, rooms);
  return world;
};
export const writtenAnswers = (world: World, level?: number): ReadonlyMap<string, WrittenRoom> | undefined =>
  answers.get(world)?.get(level);

const asked = new WeakSet<ResolvedPlan>();
export const noteAsked = (ir: ResolvedPlan): void => {
  asked.add(ir);
};
/** Would an answer change how this storey is resolved? */
export const asksWritten = (ir: ResolvedPlan): boolean => asked.has(ir) || ir.openingSchedule === true;

/** How far off the face of a wall segment a room's edge is drawn, where the written lengths meet. */
export type WrittenGap = (room: RRoom, seg: Pick<WallSegment, "wallId" | "index">) => number | undefined;
const gapsOfRooms = new WeakMap<readonly RRoom[], WrittenGap>();
export const setWrittenGap = (rooms: readonly RRoom[], gap: WrittenGap): void => {
  gapsOfRooms.set(rooms, gap);
};
/** The reader for a group's rooms (`ResolveCtx.rooms`); absent on a plan with no imperial literal. Calling it is asking. */
export const writtenGapOf = (rooms: readonly RRoom[]): WrittenGap | undefined => gapsOfRooms.get(rooms);
