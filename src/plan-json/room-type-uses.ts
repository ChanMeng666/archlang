/**
 * The `uses` a `room_type` implies, and the wire format's list of room types: what Plan JSON reads and writes.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import type { UseKind } from "../ast.js";
import type { RoomType } from "./room-types.js";

/** Every {@link RoomType} in canonical order (the enum the JSON schema advertises). */
export const ROOM_TYPES: readonly RoomType[] = [
  "LivingRoom",
  "MasterRoom",
  "Kitchen",
  "Bathroom",
  "DiningRoom",
  "ChildRoom",
  "StudyRoom",
  "SecondRoom",
  "GuestRoom",
  "Balcony",
  "Entrance",
  "Storage",
  "Room",
];

/**
 * The primary `uses` tag for each `room_type` — the inverse of {@link USE_TO_ROOM_TYPE}.
 * The RPLAN bedroom variants (`MasterRoom`/`ChildRoom`/`SecondRoom`/`GuestRoom`) all
 * map back to `bedroom`; `Balcony` has no direct ArchLang use so it maps to `utility`;
 * `Room` (the fallback) maps to `null` (no `uses` tag emitted).
 */
export const ROOM_TYPE_TO_USE: Readonly<Record<RoomType, UseKind | null>> = /* @__PURE__ */ Object.freeze({
  LivingRoom: "living",
  MasterRoom: "bedroom",
  Kitchen: "kitchen",
  Bathroom: "bath",
  DiningRoom: "dining",
  ChildRoom: "bedroom",
  StudyRoom: "office",
  SecondRoom: "bedroom",
  GuestRoom: "bedroom",
  Balcony: "utility",
  Entrance: "entry",
  Storage: "storage",
  Room: null,
});

/** The `uses` tag(s) a `room_type` implies (empty for `Room` / unknown). */
export function usesForRoomType(roomType: string): UseKind[] {
  if (!Object.hasOwn(ROOM_TYPE_TO_USE, roomType)) return [];
  const u = ROOM_TYPE_TO_USE[roomType as RoomType];
  return u ? [u] : [];
}
