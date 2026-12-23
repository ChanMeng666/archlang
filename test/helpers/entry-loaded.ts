/**
 * Which package entry a spawned Node process ran, read from V8's own list of the scripts it executed
 * (`NODE_V8_COVERAGE`), not from the loader hook that is meant to redirect it. Where `dist/` is built
 * and the hook stops working, the child prints the same text from `dist/index.js`; this tells the two apart.
 * It says nothing about the package's `exports` map: the hook replaces that step.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ENTRIES = ["src/index.ts", "dist/index.js"] as const;
const ROOT = new URL("../../", import.meta.url).href.toLowerCase();

/** Run `spawn` with the variables it must give the child; returns its result and the entries the child ran. */
export function entriesRun<T>(spawn: (env: NodeJS.ProcessEnv) => T): { result: T; entries: string[] } {
  const dir = mkdtempSync(join(tmpdir(), "entry-loaded-"));
  try {
    const result = spawn({ ...process.env, NODE_V8_COVERAGE: dir });
    const urls = new Set<string>();
    for (const file of readdirSync(dir)) {
      const { result: scripts } = JSON.parse(readFileSync(join(dir, file), "utf8")) as { result: { url: string }[] };
      for (const s of scripts) urls.add(s.url.split("?")[0]!.toLowerCase());
    }
    return { result, entries: ENTRIES.filter((e) => urls.has(ROOT + e)) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
