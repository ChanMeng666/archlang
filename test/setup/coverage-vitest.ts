/**
 * What `import … from "vitest"` gives a test file under `npm run test:coverage`: Vitest itself, with every written
 * time limit multiplied (`coverage-timeouts.ts` says why). `vitest.coverage.config.ts` resolves the name to this file.
 */
import * as vitest from "vitest";
import { COVERAGE_TIMEOUT_FACTOR as FACTOR, restoreSetTimeout, scaleHook, scaleTestApi } from "./coverage-timeouts.js";

restoreSetTimeout();

export * from "vitest";
export const it = scaleTestApi(vitest.it, FACTOR);
export const test = scaleTestApi(vitest.test, FACTOR);
export const describe = scaleTestApi(vitest.describe, FACTOR);
export const suite = scaleTestApi(vitest.suite, FACTOR);
export const beforeAll = scaleHook(vitest.beforeAll, FACTOR);
export const beforeEach = scaleHook(vitest.beforeEach, FACTOR);
export const afterAll = scaleHook(vitest.afterAll, FACTOR);
export const afterEach = scaleHook(vitest.afterEach, FACTOR);
export const onTestFinished = scaleHook(vitest.onTestFinished, FACTOR);
export const onTestFailed = scaleHook(vitest.onTestFailed, FACTOR);
