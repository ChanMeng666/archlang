/**
 * The page's load of `schedule openings` (opening-schedule-core.ts), the first time a source
 * writes the clause. Page only: it holds a literal `import()`, which no worker may run.
 */

export const writesOpeningSchedule = (source: string): boolean => /\bschedule\s+openings\b/.test(source);

let url: string | undefined;
let loading: Promise<string> | undefined;
let api: typeof import("./opening-schedule-core.js").OPENING_SCHEDULE | undefined;

export const openingScheduleNow = () => api;

/** The URL the compile job loads the schedule from, or undefined when the source writes none. */
export function openingScheduleUrlFor(source: string): Promise<string> | string | undefined {
  if (!writesOpeningSchedule(source)) return undefined;
  if (url !== undefined) return url;
  loading ??= import("./opening-schedule-core.js").then(
    (m) => {
      api = m.OPENING_SCHEDULE;
      url = m.OPENING_SCHEDULE_URL;
      return url;
    },
    (err: unknown) => {
      loading = undefined;
      throw err;
    },
  );
  return loading;
}

/** A promise of the API for a source that writes the clause, until it has loaded. */
export function openingScheduleFor(source: string): Promise<unknown> | undefined {
  const next = openingScheduleUrlFor(source);
  return typeof next === "string" || next === undefined ? undefined : next;
}
