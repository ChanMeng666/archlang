/**
 * Release gate: refuse to publish the shim when the oldest core its dependency range admits does
 * not export every core subpath the server loads.
 *
 *   npx tsx packages/mcp/scripts/check-core-exports.ts
 *
 * The server loads subpaths such as `@chanmeng666/archlang/link` lazily, so a shim pinned to a
 * core without them publishes cleanly and only fails at the first call. `release.yml` skips a core
 * version npm already has, so a `workflow_dispatch` run can publish a new shim against an old core;
 * this asks npm what that core actually exports. It runs after the core publish step, so a core
 * published in the same run is the one asked about (with retries while the registry catches up).
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { NPM_WAIT_MS } from "../../../scripts/check-npm-version.mjs";

export const CORE = "@chanmeng666/archlang";

/**
 * npm answers "Your package is being processed and may take a few minutes to become available"
 * after a publish. `NPM_WAIT_MS` is the one length for every such wait; this one asks every 15 s.
 */
const VIEW_INTERVAL_MS = 15_000;
const VIEW_ATTEMPTS: number = NPM_WAIT_MS / VIEW_INTERVAL_MS;

/**
 * Every `./<sub>` of the core the server loads at RUNTIME: a static `import … from` (not
 * `import type`) or an `import("…")` call. A type-only `typeof import("…")` loads nothing.
 */
export function coreSubpaths(serverSource: string): string[] {
  const out = new Set<string>();
  const sub = String.raw`@chanmeng666\/archlang\/([\w./-]+)`;
  for (const m of serverSource.matchAll(new RegExp(String.raw`(?<!typeof\s*)\bimport\(\s*["']${sub}["']\s*\)`, "g")))
    out.add(`./${m[1]}`);
  for (const m of serverSource.matchAll(new RegExp(String.raw`^import(?!\s+type\b)[^;]*?["']${sub}["']`, "gm")))
    out.add(`./${m[1]}`);
  return [...out].sort();
}

/** The transport and the shared handlers both load core modules lazily. */
export function serverCoreSubpaths(mcp: string): string[] {
  const sources = ["server.ts", "tools.ts"].map((file) => readFileSync(resolve(mcp, "src", file), "utf8"));
  return coreSubpaths(sources.join("\n"));
}

/** The lowest version a `^x.y.z` / `~x.y.z` / `x.y.z` range admits. Anything else is refused. */
export function rangeMinimum(range: string): string {
  const v = range.trim().replace(/^[\^~]/, "");
  if (!/^\d+\.\d+\.\d+$/.test(v)) throw new Error(`cannot take the minimum of the core range "${range}"`);
  return v;
}

/**
 * The subpaths a core's `exports` field (as `npm view … exports --json` prints it) lacks. npm 12 prints
 * the field inside an array of one; npm 10 and 11 print it alone.
 */
export function missingExports(subpaths: readonly string[], printed: unknown): string[] {
  const exportsField: unknown = Array.isArray(printed) && printed.length === 1 ? printed[0] : printed;
  const keys =
    exportsField !== null && typeof exportsField === "object" && !Array.isArray(exportsField)
      ? Object.keys(exportsField)
      : [];
  return subpaths.filter((s) => !keys.includes(s));
}

/** `npm view <core>@<version> exports --json`, or `undefined` while npm does not have that version. */
function viewExports(version: string): unknown {
  const r = spawnSync("npm", ["view", `${CORE}@${version}`, "exports", "--json"], {
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  const text = (r.stdout ?? "").trim();
  if (r.status !== 0 || text === "") return undefined;
  return JSON.parse(text);
}

const sleep = (ms: number): Promise<unknown> => new Promise((r) => setTimeout(r, ms));

/**
 * The `exports` field of the core at `version`, once npm shows it. Throws, naming the core and the wait, when it
 * never does. `view` and `pause` are replaceable in a test.
 */
export async function waitForCoreExports(
  version: string,
  view: (version: string) => unknown = viewExports,
  pause: (ms: number) => unknown = sleep,
): Promise<unknown> {
  for (let attempt = 1; attempt <= VIEW_ATTEMPTS; attempt++) {
    const exportsField = view(version);
    if (exportsField !== undefined) return exportsField;
    console.log(`check-core-exports: ${CORE}@${version} not on npm yet (attempt ${attempt}/${VIEW_ATTEMPTS})`);
    if (attempt < VIEW_ATTEMPTS) await pause(VIEW_INTERVAL_MS);
  }
  throw new Error(
    `${CORE}@${version} (the minimum of the shim's core range) is not on npm: ` +
      `waited ${NPM_WAIT_MS / 60_000} minutes for it.`,
  );
}

async function main(): Promise<void> {
  const mcp = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const pkg = JSON.parse(readFileSync(resolve(mcp, "package.json"), "utf8"));
  const subpaths = serverCoreSubpaths(mcp);
  if (subpaths.length === 0) {
    console.log("check-core-exports: the server loads no core subpath; nothing to check");
    return;
  }
  const min = rangeMinimum(String(pkg.dependencies?.[CORE] ?? ""));
  let exportsField: unknown;
  try {
    exportsField = await waitForCoreExports(min);
  } catch (e) {
    console.error(`::error::${(e as Error).message}`);
    process.exit(1);
  }
  const missing = missingExports(subpaths, exportsField);
  if (missing.length > 0) {
    console.error(
      `::error::${CORE}@${min} does not export ${missing.join(", ")}, which the shim loads. ` +
        "Publish a core that exports it and pin the shim's range to it before publishing the shim.",
    );
    process.exit(1);
  }
  console.log(`check-core-exports: ${CORE}@${min} exports ${subpaths.join(", ")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
