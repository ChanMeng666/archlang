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
