#!/usr/bin/env node
/**
 * release.yml: print the package's version on an exact match, "absent" only on HTTP 404.
 * With --wait, check all package directories concurrently and require every version.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

export async function published({ name, version }, request = fetch) {
  if (!name || !version) throw new Error("expected a package name and version");
  const response = await request(`https://registry.npmjs.org/${name}/${version}`, {
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return false;
  if (response.status !== 200) throw new Error(`registry returned HTTP ${response.status}`);
  const data = await response.json();
  if (data?.name !== name || data.version !== version) throw new Error("unexpected registry metadata");
  return true;
}

/** Keep the existing ten-minute polling window for every package, including the faster core poll. */
export async function waitForVersions(packages, request = fetch, pause = sleep, waitForCore = false) {
  const attempts = waitForCore ? 60 : 30;
  const interval = 600_000 / attempts;
  const results = await Promise.allSettled(
    packages.map(async (pkg) => {
      for (let i = 1; i <= attempts; i++) {
        const start = performance.now();
        if (await published(pkg, request)) return;
        if (i < attempts) await pause(Math.max(0, interval - (performance.now() - start)));
      }
      throw new Error(`still absent after ${attempts} checks`);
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
