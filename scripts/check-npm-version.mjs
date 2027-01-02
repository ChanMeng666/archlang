#!/usr/bin/env node
/**
 * release.yml: print the package's version on an exact match, "absent" only on HTTP 404.
 * With --wait, check all package directories concurrently and require every version.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

/**
 * How long a release waits for npm to show a version it has just published: every wait in `release.yml` that
 * uses this script, and `packages/mcp/scripts/check-core-exports.ts`. At 1.92.0 the core took 12.5 minutes.
 * The `verify` job's `timeout-minutes` must leave room for it (test/release-workflow.test.ts).
 */
export const NPM_WAIT_MS = 20 * 60_000;

async function registryDocument(path, request, signal) {
  const response = await request(`https://registry.npmjs.org/${path}`, { redirect: "error", signal });
  if (response.status === 404) return undefined;
  if (response.status !== 200) throw new Error(`registry returned HTTP ${response.status}`);
  return response.json();
}

export async function published({ name, version }, request = fetch, waitForCore = false) {
  if (!name || !version) throw new Error("expected a package name and version");
  const signal = AbortSignal.timeout(10_000);
  const data = await registryDocument(`${name}/${version}`, request, signal);
  if (data === undefined) return false;
  if (data?.name !== name || data.version !== version) throw new Error("unexpected registry metadata");
  if (!waitForCore) return true;

  // npm install resolves the core from the package document, which can lag the version URL.
  // Both reads share the same attempt's timeout.
  const doc = await registryDocument(name.replaceAll("/", "%2f"), request, signal);
  if (doc === undefined) return false;
  if (doc?.name !== name || !doc.versions || typeof doc.versions !== "object" || Array.isArray(doc.versions))
    throw new Error("unexpected registry package document");
  return Object.hasOwn(doc.versions, version) && doc.versions[version]?.version === version;
}

/** Poll every package for `NPM_WAIT_MS`: every 20 s, or every 10 s for the core. */
export async function waitForVersions(packages, request = fetch, pause = sleep, waitForCore = false) {
  const interval = waitForCore ? 10_000 : 20_000;
  const attempts = NPM_WAIT_MS / interval;
  const results = await Promise.allSettled(
    packages.map(async (pkg) => {
      let lastError;
      for (let i = 1; i <= attempts; i++) {
        const start = performance.now();
        try {
          if (await published(pkg, request, waitForCore)) return;
        } catch (e) {
          // A failed read cannot authorize publication. During a wait it costs one attempt.
          lastError = e.message;
        }
        if (i < attempts) await pause(Math.max(0, interval - (performance.now() - start)));
      }
      const detail = lastError ? ` (last registry error: ${lastError})` : "";
      throw new Error(`not visible after ${attempts} checks in ${NPM_WAIT_MS / 60_000} minutes${detail}`);
    }),
  );
  const errors = results.flatMap((r, i) =>
    r.status === "rejected" ? [`${packages[i].name}@${packages[i].version}: ${r.reason.message}`] : [],
  );
  if (errors.length > 0) throw new Error(errors.join("\n"));
}

async function main(args) {
  const wait = args[0] === "--wait" || args[0] === "--wait-core";
  const dirs = wait ? args.slice(1) : args;
  if (!dirs.length || (!wait && dirs.length !== 1)) throw new Error("expected a package directory");
  const packages = dirs.map((dir) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8")));
  if (wait) {
    await waitForVersions(packages, fetch, sleep, args[0] === "--wait-core");
    for (const pkg of packages) console.log(`${pkg.name}@${pkg.version} is on npm.`);
  } else {
    const [pkg] = packages;
    console.log((await published(pkg)) ? pkg.version : "absent");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`npm version check failed: ${e.message}`);
    process.exitCode = 1;
  });
}
