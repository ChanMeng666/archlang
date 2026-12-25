/**
 * One turn of the event loop, for a test that runs synchronously for a long time.
 *
 * Vitest 3's worker waits at most 60 s for the main process to answer each message it sends (birpc's
 * default, not configurable before Vitest 4), and it sends one as each test starts and ends. A worker
 * that never returns to the event loop reads no reply, and once it does, the expired timer runs before
 * the reply is read: the run fails with `[vitest-worker]: Timeout calling "onTaskUpdate"` though every
 * test passed. Awaiting this lets the worker read the replies that have arrived.
 *
 * `setImmediate` runs after the poll phase, where a reply is read. It is taken when this module loads,
 * so a test that fakes the timers (`vi.useFakeTimers`) cannot stall the yield.
 */
const realSetImmediate = globalThis.setImmediate;
/** Taken when this module loads, like `setImmediate`: a test may fake the clock. */
const realNow = performance.now.bind(performance);

/** The longest stretch since the last {@link startStretch} in which nothing returned to the event loop. */
let lastTurn = realNow();
let longest = 0;

/** The event loop turned: the stretch up to here ends. */
export function noteTurn(now: number = realNow()): void {
  longest = Math.max(longest, now - lastTurn);
  lastTurn = now;
}

/** Forget what came before: the next stretch starts here. */
export function startStretch(now: number = realNow()): void {
  longest = 0;
  lastTurn = now;
}

/** The longest stretch since {@link startStretch}, in milliseconds, the one still running included. */
export function longestStretch(now: number = realNow()): number {
  return Math.max(longest, now - lastTurn);
}

/** Half of the worker's 60 s: past it, a slower runner (Windows takes up to 16 times as long) may miss the limit. */
export const LONG_STRETCH_MS = 30_000;

/** What a test that held the event loop for `ms` is told, or undefined for a short one. A hint: it fails nothing. */
export function stretchHint(file: string, test: string, ms: number): string | undefined {
  if (ms < LONG_STRETCH_MS) return undefined;
  return (
    `${file} > ${test}: ran ${(ms / 1000).toFixed(1)} s without returning to the event loop. At 60 s Vitest's worker ` +
    `fails the whole run with \`Timeout calling "onTaskUpdate"\`, naming no test. Start the test with ` +
    "`await settleWorkerRpc()` and `await yieldToEventLoop()` between its inputs (test/helpers/event-loop.ts), or split it."
  );
}

export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    realSetImmediate(() => {
      noteTurn();
      resolve();
    });
  });
}

const realSetTimeout = globalThis.setTimeout;

/**
 * Lets the worker finish talking to the main process before a long synchronous stretch: awaited as the
 * first statement of a test that may run synchronously for tens of seconds on a slow runner.
 *
 * The worker sends a task update as each test starts and ends, at most one per 100 ms; an update inside
 * that window waits on a 100 ms timer instead (vitest's `sendTasksUpdateThrottled`). So when a test
 * starts, the previous test's update may still await its reply, and this test's own update may still be
 * waiting on that timer. Two loop turns around a real wait (default 500 ms) give the timer and
 * replies a chance to run. A slow reply can still be outstanding. Like `setImmediate`, the timer
 * is captured when this module loads.
 *
 * Use {@link yieldToEventLoop} between independent inputs. If a single synchronous call can take
 * 60 s, also await the test context's `annotate(message)` immediately before that call.
 * Vitest 3's `annotate` flushes task updates and awaits their replies via `finishSendTasksUpdate`
 * (see the 900-window reissue in `test/sheet-annotations.test.ts`).
 */
export async function settleWorkerRpc(ms = 500): Promise<void> {
  await yieldToEventLoop();
  await new Promise<void>((resolve) => {
    realSetTimeout(() => resolve(), ms);
  });
  await yieldToEventLoop();
}
