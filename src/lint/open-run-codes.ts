/**
 * The warnings that say how a person gets from room to room, or that two rooms are parted: each reads
 * what demolished walls leave open (`openRunsRead`, `src/analyze/demolished-runs.ts`). On a storey where
 * those were too many to read within the step budget, none of them is reported (`lintOne`,
 * `src/lint.ts`), and the rules that raise them file `open-run-budget` or `plan-budget`: a room behind an
 * unread wall is not a room without a way in.
 */
export const OPEN_RUN_CODES: ReadonlySet<string> = new Set([
  "W_BATH_VIA_BEDROOM",
  "W_BOUNDARY_NO_WALL",
  "W_CIRCUITOUS_PATH",
  "W_CORRIDOR_DRAWN_INSIDE",
  "W_ENTRANCE_INTO_PRIVATE",
  "W_PATH_TOO_NARROW",
  "W_ROOM_DISCONNECTED",
  "W_ROOM_NOT_ENCLOSED",
  "W_ROOM_UNREACHABLE",
  "W_ROOM_VIA_PRIVATE",
  "W_WET_ROOM_DOOR",
]);
