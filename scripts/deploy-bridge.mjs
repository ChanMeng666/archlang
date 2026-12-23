#!/usr/bin/env node
/**
 * Deploy the playground in two versions, so no visitor asks a version for a file it lacks (RM9.442).
 *
 * For some seconds after `wrangler deploy` the edge answers from the old version and from the new
 * one. A page names its script by content hash (`/assets/index-<hash>.js`), and one version holds
 * only its own hashes: a page from one version whose script request reaches the other gets a 404,
 * and the page stays blank. So, between the build and the deploy:
 *
 *   prepare  reads the live site's two pages, follows the hashed files they name, and copies into
 *            the new build those it lacks. It then writes the BRIDGE: the new build with the two
 *            LIVE pages in place of its own.
 *   settle   after the bridge is deployed, waits until the new build's scripts have answered 200
 *            without a miss for a while.
 *
 * Then the new build is deployed. Live → bridge changes no page, and the bridge has every file the
 * live pages name; bridge → new changes the pages, and both versions hold both sets of files.
 *
 *   node scripts/deploy-bridge.mjs prepare --base <url> --dist <dir> --out <dir>
 *   node scripts/deploy-bridge.mjs settle  --base <url> --dist <dir>
 *
 * `prepare` prints `bridge=true|false` to $GITHUB_OUTPUT: false when both live pages are already the
 * new build's, or when the live site could not be read (a `::warning::`; the deploy goes on as a
 * single step). Neither command fails a deploy; `scripts/smoke.mjs` is the check. Zero-dependency
 * Node; plain GETs, bounded in files, bytes and time.
 */
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The two pages Vite builds; every hashed file is reached from one of them. */
export const PAGES = ["index.html", "embed.html"];

export const MAX_FILES = 500;
export const MAX_BYTES = 64 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const TRIES = 3;
const PARALLEL = 8;

/** The longest a new file was seen missing after a deploy is 26.5 s (954 deploy logs, to 2026-12-23). */
export const QUIET_MS = 45_000;
export const SETTLE_CAP_MS = 120_000;
const POLL_MS = 3_000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The hashed files a page, script or stylesheet names: a quoted, bracketed or path-final
 * `<name>-<8-character hash>.<ext>`, as Vite writes them. A look-alike costs one 404. No slash can
 * be part of a name, so a name never leaves `assets/`.
 */
export function hashedNames(text) {
  const re = /(?<=["'`(/])[A-Za-z0-9_][\w.-]*-[\w-]{8}\.(?:js|css|woff2?|ttf|wasm)(?=["'`)?#])/g;
  return [...new Set([...text.matchAll(re)].map((m) => m[0]))];
}

/** GET a file: its bytes, or null for a 404. Any other answer is retried, then thrown. */
async function get(url, fetchImpl, retryMs) {
  let last = "";
  for (let i = 0; i < TRIES; i++) {
    if (i > 0) await sleep(retryMs);
    try {
      const res = await fetchImpl(url, {
        headers: { "user-agent": "archlang-deploy-bridge/1" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 200) return Buffer.from(await res.arrayBuffer());
      await res.arrayBuffer();
      if (res.status === 404) return null;
      last = `HTTP ${res.status}`;
    } catch (e) {
      last = e.message;
    }
  }
  throw new Error(`${url}: ${last}`);
}

/**
 * The live pages, and every hashed file they reach that `has(name)` says the new build lacks. A
 * file the new build has is not followed: its name is a hash of what it names, too.
 */
export async function readLive(base, has, { fetchImpl = fetch, retryMs = 2000 } = {}) {
  const pages = new Map();
  for (const page of PAGES) {
    const body = await get(`${base}/${page}`, fetchImpl, retryMs);
    if (body === null) throw new Error(`${base}/${page}: HTTP 404`);
    pages.set(page, body);
  }
  const files = new Map();
  const missing = [];
  const seen = new Set();
  let bytes = 0;
  let next = [...pages.values()].flatMap((b) => hashedNames(b.toString("utf8")));
  while (next.length > 0) {
    const batch = [...new Set(next)].filter((n) => !seen.has(n) && !has(n));
    for (const n of batch) seen.add(n);
    if (seen.size > MAX_FILES) throw new Error(`the live pages reach more than ${MAX_FILES} files`);
    next = [];
    for (let i = 0; i < batch.length; i += PARALLEL) {
      const names = batch.slice(i, i + PARALLEL);
      const bodies = await Promise.all(names.map((n) => get(`${base}/assets/${n}`, fetchImpl, retryMs)));
      names.forEach((name, k) => {
        const body = bodies[k];
        if (body === null) {
          missing.push(name);
          return;
        }
        bytes += body.length;
        if (bytes > MAX_BYTES) throw new Error(`the live files are over ${MAX_BYTES} bytes`);
        files.set(name, body);
        if (/\.(js|css)$/.test(name)) next.push(...hashedNames(body.toString("utf8")));
      });
    }
  }
  return { pages, files, missing };
}

/** Carry the live files into `dist` and write the bridge to `out`. `bridge` is false when no page changes. */
export async function prepare({ base, dist, out }, opts = {}) {
  const live = await readLive(base, (name) => existsSync(join(dist, "assets", name)), opts);
  const changed = PAGES.filter((p) => !live.pages.get(p).equals(readFileSync(join(dist, p))));
  if (changed.length === 0) return { bridge: false, changed, carried: [], missing: live.missing };
  mkdirSync(join(dist, "assets"), { recursive: true });
  for (const [name, body] of live.files) writeFileSync(join(dist, "assets", name), body);
  rmSync(out, { recursive: true, force: true });
  cpSync(dist, out, { recursive: true });
  for (const page of PAGES) writeFileSync(join(out, page), live.pages.get(page));
  return { bridge: true, changed, carried: [...live.files.keys()], missing: live.missing };
}

/**
 * Poll the scripts the new pages name until every one has answered 200 for `quietMs` on end; one
 * miss starts the count again. Gives up at `capMs`. Returns whether it settled.
 */
export async function settle(
  { base, dist },
  { fetchImpl = fetch, quietMs = QUIET_MS, capMs = SETTLE_CAP_MS, pollMs = POLL_MS, now = Date.now, wait = sleep } = {},
) {
  const names = [...new Set(PAGES.flatMap((p) => hashedNames(readFileSync(join(dist, p), "utf8"))))].filter((n) =>
    n.endsWith(".js"),
  );
  const start = now();
  let since = null;
  let misses = 0;
  while (now() - start < capMs) {
    const at = now();
    const ok = await Promise.all(
      names.map(async (n) => {
        try {
          const res = await fetchImpl(`${base}/assets/${n}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
          await res.arrayBuffer();
          return res.status === 200;
        } catch {
          return false;
        }
      }),
    );
    if (ok.every(Boolean)) {
      since ??= at;
      if (now() - since >= quietMs) return { settled: true, misses, names };
    } else {
      since = null;
      misses++;
    }
    await wait(pollMs);
  }
  return { settled: false, misses, names };
}

function parse(argv) {
  const opts = { command: argv[0] };
  for (let i = 1; i < argv.length; i += 2) {
    const key = /^--(base|dist|out)$/.exec(argv[i])?.[1];
    if (!key || argv[i + 1] === undefined) throw new Error(`unexpected argument ${argv[i]}`);
    opts[key] = argv[i + 1].replace(/\/+$/, "");
  }
  const need = { prepare: ["base", "dist", "out"], settle: ["base", "dist"] }[opts.command];
  if (!need || need.some((k) => !opts[k])) throw new Error("usage: prepare --base --dist --out | settle --base --dist");
  return opts;
}

async function main() {
  let opts;
  try {
    opts = parse(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  if (opts.command === "settle") {
    const { settled, misses, names } = await settle(opts);
    const what = `${names.length} scripts of the new build, ${misses} polls with a miss`;
    if (settled) console.log(`settled: ${what}`);
    else console.log(`::warning::the bridge did not settle in ${SETTLE_CAP_MS / 1000} s (${what}); deploying anyway.`);
    return;
  }
  let bridge = false;
  try {
    const r = await prepare(opts);
    bridge = r.bridge;
    console.log(
      bridge
        ? `bridge: ${r.changed.join(", ")} change; carried ${r.carried.length} live files the new build lacks`
        : "no bridge: the live pages are already this build's",
    );
    if (r.missing.length > 0) console.log(`::warning::named by the live pages but not served: ${r.missing.join(", ")}`);
  } catch (e) {
    console.log(`::warning::no bridge: the live site could not be read (${e.message}); deploying in one step.`);
  }
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `bridge=${bridge}\n`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
