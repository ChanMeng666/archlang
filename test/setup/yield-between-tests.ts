/**
 * A turn of the event loop after every test, for every test file: `vitest.config.ts` `setupFiles` loads
 * `test/setup/fast-check.ts`, which imports this file.
 *
 * Between tests, the runner awaits only promises, so a file of synchronous tests never returns to the
 * event loop, and the worker reads no reply to the messages it sends as each test starts and ends. Once a
 * file's synchronous run passed 60 s, Vitest 3's reply timeout fired before the reply was read
 * (`test/helpers/event-loop.ts`). With this hook only one test longer than 60 s can still hit the
 * limit, and such a test yields inside (`yieldToEventLoop`).
 */
import { afterEach } from "vitest";
import { yieldToEventLoop } from "../helpers/event-loop.js";

afterEach(() => yieldToEventLoop());
