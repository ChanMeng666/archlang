/**
 * What the resolver reads of a wall and a room that meet by the lengths as written and are drawn apart
 * (RM9.945): `flush`, a fixture's derived turn and the side a door swings to are decided while a plan
 * resolves, before anything can compare it with its exact twin (`src/analyze/written-contacts.ts`).
 *
 * So a plan whose resolution asked ({@link asksReading}) is resolved once more with the answers
 * ({@link answerWritten}, `src/written-reading.ts`). They travel with the `World` of that resolution,
 * an object no other resolution has, and so are part of what a stage memo knows it by. Nothing here is
 * read for a plan without an imperial literal. Side tables only: no geometry and no steps.
 */
import type { WallSegment } from "./geometry.js";
import type { PlanNode } from "./ast.js";
import type { PlanResolution, ResolvedPlan, RRoom } from "./ir.js";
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

const gapsOfShape = new WeakMap<WrittenRoom["shape"], WrittenRoom["gaps"]>();
/** Mark a resolved room as one the written lengths put on a wall's face. */
export const markOnFaces = (room: RRoom, { shape, gaps }: WrittenRoom): void => {
  room._onFaces = shape;
  gapsOfShape.set(shape, gaps);
};
/** How far off the face of a wall segment the edge of a resolved room is drawn, for `innerFaceOfRoomEdge`. */
export const gapOfResolved = (room: RRoom | undefined) => {
  const gaps = room?._onFaces && gapsOfShape.get(room._onFaces);
  return gaps && ((s: Pick<WallSegment, "wallId" | "index">) => gaps.get(segKey(s.wallId, s.index)));
};

export const segKey = (wallId: string, index: number): string => `${wallId}#${index}`;

const answers = new WeakMap<World, WrittenRooms>();
/** Have the resolution under `world`, which nothing else may use, read `rooms`. */
export const answerWritten = (world: World, rooms: WrittenRooms): World => {
  answers.set(world, rooms);
  return world;
};
export const writtenAnswers = (world: World, level?: number): ReadonlyMap<string, WrittenRoom> | undefined =>
  answers.get(world)?.get(level);

const spent = new WeakMap<World, number>();
/** Have the resolutions under `world`, which nothing else may use, count on from `steps`: one budget for them all. */
export const startingAt = (world: World, steps: number): World => {
  spent.set(world, steps);
  return world;
};
export const stepsBeforeIn = (world: World): number => spent.get(world) ?? 0;

const asked = new WeakSet<ResolvedPlan>();
export const noteAsked = (ir: ResolvedPlan): void => {
  asked.add(ir);
};
export const isError = (d: { severity: string }): boolean => d.severity === "error";
/** No error but the one the written lengths can answer: a wall with floor on neither face, or both, as drawn. */
export const comparable = (res: PlanResolution): boolean =>
  !res.diagnostics.some((d) => isError(d) && d.code !== "E_SWING_SIDE");

/** Would an answer change how this plan is resolved? Not in millimetres, not with another error, and not unasked. */
export const asksReading = (plan: PlanNode, drawn: PlanResolution): boolean =>
  !!plan.imperial &&
  comparable(drawn) &&
  [drawn, ...drawn.levels].some(({ ir }) => asked.has(ir) || ir.openingSchedule === true);

/** How far off the face of a wall segment a room's edge is drawn, where the written lengths meet. */
export type WrittenGap = (room: RRoom, seg: Pick<WallSegment, "wallId" | "index">) => number | undefined;
const gapsOfRooms = new WeakMap<readonly RRoom[], WrittenGap>();
export const setWrittenGap = (rooms: readonly RRoom[], gap: WrittenGap): void => {
  gapsOfRooms.set(rooms, gap);
};
/** The reader for a group's rooms (`ResolveCtx.rooms`); absent on a plan with no imperial literal. Calling it is asking. */
export const writtenGapOf = (rooms: readonly RRoom[]): WrittenGap | undefined => gapsOfRooms.get(rooms);
