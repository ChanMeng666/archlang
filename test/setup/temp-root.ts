/**
 * A private temp root for one test run, registered by `vitest.config.ts` `globalSetup`.
 *
 * Many tests make fixtures with `mkdtempSync(join(tmpdir(), …))` and some never remove them, so
 * every run used to leave thousands of `archlang-*` / `arch-*` folders in the system temp folder.
 * Global setup runs in the main process before any worker starts, so pointing `TMPDIR`, `TEMP` and
 * `TMP` at a fresh folder here moves every fixture, in every pool and in every child process a
 * test spawns, under that folder (`os.tmpdir()` reads these variables on each call). The returned
 * teardown deletes the folder after the run and restores the variables.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const KEYS = ["TMPDIR", "TEMP", "TMP"] as const;

export default function setup(): () => void {
  const saved = KEYS.map((k) => [k, process.env[k]] as const);
  const root = mkdtempSync(join(tmpdir(), "archlang-tests-"));
  for (const k of KEYS) process.env[k] = root;
  return () => {
    for (const [k, v] of saved) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
}
