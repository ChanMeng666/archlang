/**
 * Worker side of the nightly coverage summary. Vitest 3 reports a group of hooks as one pair
 * of events, without their limits or timestamps. Time each already-wrapped callback where it
 * runs. Keep its timeout, result (including a cleanup callback), errors and cleanup metadata.
 */
import { performance } from "node:perf_hooks";
import { getFn, getHooks, setFn } from "@vitest/runner";
import { VitestTestRunner } from "vitest/runners";
import { COVERAGE_SHARE } from "./slow-tests-reporter.mjs";

export default class CoverageHooks extends VitestTestRunner {
  // Vitest 3's withTimeout sets this just before calling a timed function and clears it on
  // return, even on a synchronous return. Remember the write as well as preserving the value.
  // Reading the limit immediately after the call, before awaiting, isolates concurrent hooks.
  set _currentTaskTimeout(ms) {
    this.currentLimit = ms;
    if (ms !== undefined) this.startedLimit = ms;
  }

  get _currentTaskTimeout() {
    return this.currentLimit;
  }

  async onBeforeRunTask(task) {
    await super.onBeforeRunTask(task);
    const body = getFn(task);
    if (!body) return;
    // result.duration includes setup, teardown and retries. Only the body spends testTimeout.
    task.meta.bodyMs = 0;
    setFn(task, async (...args) => {
      const start = performance.now();
      try {
        return await body(...args);
      } finally {
        task.meta.bodyMs = Math.max(task.meta.bodyMs, performance.now() - start);
      }
    });
  }

  async onBeforeRunSuite(suite) {
    await super.onBeforeRunSuite(suite);
    this.timeHooks(suite, getHooks(suite) ?? {});
  }

  timeHooks(suite, groups, now = () => performance.now()) {
    for (const [kind, hooks] of Object.entries(groups)) {
      hooks.forEach((hook, i) => {
        const timed = async (...args) => {
          this.startedLimit = undefined; // an unlimited callback makes no write
          const start = now();
          const result = hook(...args);
          const limit = this.startedLimit;
          try {
            return await result;
          } finally {
            const ms = now() - start;
            if (limit > 0 && ms >= limit * COVERAGE_SHARE) {
              const task = kind.endsWith("Each") ? args[0].task : suite;
              const name = hooks.length > 1 ? `${kind} #${i + 1}` : kind;
              task.meta.nearHooks ??= [];
              task.meta.nearHooks.push({ name, ms, limit });
            }
          }
        };
        hooks[i] = Object.assign(timed, hook);
      });
    }
  }
}
