/**
 * A turn of the event loop after every test, for every test file: `vitest.config.ts` `setupFiles` loads
 * `test/setup/fast-check.ts`, which imports this file.
 *
 * Between tests, the runner awaits only promises, so a file of synchronous tests never returns to the
 * event loop, and the worker reads no reply to the messages it sends as each test starts and ends. Once a
 * file's synchronous run passed 60 s, Vitest 3's reply timeout fired before the reply was read
 * (`test/helpers/event-loop.ts`). With this hook only one test longer than 60 s can still hit the
 * limit, and such a test yields inside (`yieldToEventLoop`).
 *
 * That failure names no test, and first showed on a train's Windows shard, so the hooks also measure the
 * longest stretch each test held the event loop and print a hint, with the test and its seconds, past half
 * the limit (`stretchHint`); on GitHub it is a warning on the run's page too. It never fails a test. A slow
 * `tick` sees the turns a test takes by awaiting I/O; it is unref'd, so it keeps no worker alive.
 */
import { afterEach, beforeEach } from "vitest";
import { longestStretch, noteTurn, startStretch, stretchHint, yieldToEventLoop } from "../helpers/event-loop.js";

setInterval(() => noteTurn(), 250).unref();

beforeEach(() => startStretch());

// A setup file's `afterEach` runs after the test file's own, so a slow cleanup counts.
afterEach(async (ctx) => {
  const ms = longestStretch();
  const file = ctx?.task?.file?.name ?? "this file";
  const hint = stretchHint(file, ctx?.task?.name ?? "a test", ms);
  if (hint !== undefined) {
    console.warn(hint);
    if (process.env.GITHUB_ACTIONS) console.log(`::warning file=${file},title=Long synchronous test::${hint}`);
  }
  await yieldToEventLoop();
});
