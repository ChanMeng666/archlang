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

export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    realSetImmediate(() => resolve());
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
