/**
 * The command for the window check: `node --import tsx scripts/dxf-receiver/window-check.ts`.
 * The elevation is drawn by `packages/archlang-3d`, which reads the core from `dist/`, while the plan and
 * the schedule here come from `src/`. With `dist/` missing or built from another `src/`, the three
 * drawings would not be of one compiler, so this stops and says so before loading anything.
 */
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDirectRun } from "../direct-run.js";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { distNote, distState } from "../dist-fresh.mjs";

/** Why the check cannot run from `root` as it stands, or undefined when `dist/` is this `src/` built. */
export function buildFirst(root: string): string | undefined {
  // `resolve` drops a trailing separator: the record is a digest over paths relative to the root.
  const state: "missing" | "behind" | "fresh" = distState(resolve(root));
  if (state === "fresh") return undefined;
  return `window-check: dist/ is ${state === "missing" ? "missing" : "built from another src/"}. Run \`npm run build\` first.\n(${distNote(state)})`;
}

if (isDirectRun(import.meta.url)) {
  const stop = buildFirst(fileURLToPath(new URL("../..", import.meta.url)));
  if (stop !== undefined) {
    console.error(stop);
    process.exitCode = 2;
  } else {
    const { report } = await import("./window-views.js");
    const result = report();
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  }
}
