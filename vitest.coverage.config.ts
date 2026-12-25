/**
 * The suite under instrumentation: `npm run test:coverage`, the nightly's three coverage shards. It is
 * `vitest.config.ts` with every time limit relaxed, and nothing else: the reasons and the factor are in
 * `test/setup/coverage-timeouts.ts` (card RM9.591). No other command loads this file.
 */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { mergeConfig, type Plugin } from "vitest/config";
import base from "./vitest.config.js";
import { COVERAGE_TIMEOUT_FACTOR } from "./test/setup/coverage-timeouts.js";

const WRAPPER = resolve(__dirname, "test/setup/coverage-vitest.ts").replaceAll("\\", "/");

/** Loaded by each worker before Vitest itself. */
const WORKER = `${pathToFileURL(resolve(__dirname, "test/setup/coverage-worker.mjs")).href}?factor=${COVERAGE_TIMEOUT_FACTOR}`;

/** `vitest` is the wrapper for every module but the wrapper itself, which reads the real one. */
const relaxedLimits: Plugin = {
  name: "archlang-coverage-timeouts",
  enforce: "pre",
  resolveId: (id, importer) =>
    id === "vitest" && importer?.replaceAll("\\", "/").split("?")[0] !== WRAPPER ? WRAPPER : undefined,
};

export default mergeConfig(base, {
  plugins: [relaxedLimits],
  test: {
    // The defaults, for a test or hook with no limit of its own. RM-D308 gave the tests 30 s here (5 s elsewhere).
    testTimeout: 30_000,
    hookTimeout: 10_000 * COVERAGE_TIMEOUT_FACTOR,
    poolOptions: { forks: { execArgv: ["--import", WORKER] } },
  },
});
