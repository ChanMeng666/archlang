/**
 * `schedule openings` (`OPENING_SCHEDULE`), behind a door of its own: the compiler chunk
 * takes none of it (`src/opening-schedule-path.ts`). The page loads this chunk the first
 * time a source writes the clause, and the compile worker imports the same file by its URL.
 *
 * By URL in the worker, not a literal `import()`, for lint-core.ts's reason. The worker
 * reads the API from `globalThis[OPENING_SCHEDULE_KEY]`.
 */
import { OPENING_SCHEDULE } from "archlang/opening-schedule-path";

export { OPENING_SCHEDULE } from "archlang/opening-schedule-path";

export const OPENING_SCHEDULE_KEY = "__archlangOpeningSchedule";
(globalThis as Record<string, unknown>)[OPENING_SCHEDULE_KEY] = OPENING_SCHEDULE;

export const OPENING_SCHEDULE_URL = import.meta.url;
