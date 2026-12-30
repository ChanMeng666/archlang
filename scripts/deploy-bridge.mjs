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
 *            the new build those it lacks. It then writes the BRIDGE: the new build, its example
 *            pages included, with the live `index.html` and `embed.html` in place of its own.
 *   settle   after the bridge is deployed, waits until the new pages' scripts have answered 200
 *            without a miss for a while.
 *   arrived  waits for the new HTML and its scripts. In the deploy job `--smoke` also requires the
 *            final build's marker, then runs every playground smoke check even on an arrival failure.
 *
 * Live → bridge leaves those two pages alone, and the bridge has every file the live ones name;
 * bridge → new changes them, and both versions hold both sets of files.
 *
 *   node scripts/deploy-bridge.mjs prepare --base <url> --dist <dir> --out <dir>
 *   node scripts/deploy-bridge.mjs settle  --base <url> --dist <dir>
 *   node scripts/deploy-bridge.mjs arrived --base <url> --dist <dir> [--smoke]
 *
 * `prepare` prints `bridge=true|false` to $GITHUB_OUTPUT. False: both live pages are already the new
 * build's; or, with a `::warning::`, the live site could not be read in time, or a live page has no
 * entry script or names a file that is not served (a bridge would publish that broken page to
 * everyone). The deploy then goes on as a single step. `prepare` and `settle` never fail a deploy;
 * `arrived` exits 1 when the new pages do not show up. Zero-dependency Node; plain GETs, bounded in
 * files, bytes and time.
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
/** The longest `prepare` reads the live site for before it gives the bridge up. */
export const READ_CAP_MS = 120_000;
export const TIMEOUT_MS = 15_000;
export const TRIES = 3;
export const PARALLEL = 8;

/** The old smoke logs saw delays up to 26.5 s. The first bridge saw a miss about 50 s in (#2146). */
export const QUIET_MS = 45_000;
export const SETTLE_CAP_MS = 120_000;
/** The longest `arrived` waits for the new pages before the job fails. */
export const ARRIVE_CAP_MS = 120_000;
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

/** The hashed script a page loads, as a path (`/assets/…js`), or null. */
export function entryOf(html) {
  const m = /<script\b[^>]*\bsrc="\.?(\/assets\/[^"]+\.js)"/.exec(html);
  return m ? m[1] : null;
}

/** GET a file: its bytes, or null for a 404. Any other answer is retried, then thrown. `stop` ends it all. */
async function get(url, fetchImpl, retryMs, stop) {
  let last = "";
  for (let i = 0; i < TRIES; i++) {
    if (i > 0) await sleep(retryMs);
    if (stop.aborted) throw new Error("out of time reading the live site");
    try {
      const res = await fetchImpl(url, {
        headers: { "user-agent": "archlang-deploy-bridge/1" },
        signal: AbortSignal.any([stop, AbortSignal.timeout(TIMEOUT_MS)]),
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
export async function readLive(base, has, { fetchImpl = fetch, retryMs = 2000, capMs = READ_CAP_MS } = {}) {
  const stop = AbortSignal.timeout(capMs);
  const pages = new Map();
  for (const page of PAGES) {
    const body = await get(`${base}/${page}`, fetchImpl, retryMs, stop);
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
      const bodies = await Promise.all(names.map((n) => get(`${base}/assets/${n}`, fetchImpl, retryMs, stop)));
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

/** Why the live pages may not be published again, or null: each needs its entry script and every file it names. */
function broken(live, has) {
  for (const [page, body] of live.pages) {
    const html = body.toString("utf8");
    const names = hashedNames(html);
    const entry = entryOf(html);
    if (!entry || !names.includes(entry.slice("/assets/".length)))
      return `the live ${page} names no hashed entry script`;
    const gone = names.filter((n) => !live.files.has(n) && !has(n));
    if (gone.length > 0) return `the live ${page} names files that are not served: ${gone.join(", ")}`;
  }
  return null;
}

/** Carry the live files into `dist` and write the bridge to `out`. `bridge` is false when no page changes; throws, touching nothing, when a live page is broken. */
export async function prepare({ base, dist, out }, opts = {}) {
  const has = (name) => existsSync(join(dist, "assets", name));
  const live = await readLive(base, has, opts);
  const changed = PAGES.filter((p) => !live.pages.get(p).equals(readFileSync(join(dist, p))));
  if (changed.length === 0) return { bridge: false, changed, carried: [], missing: live.missing };
  const why = broken(live, has);
  if (why) throw new Error(why);
  mkdirSync(join(dist, "assets"), { recursive: true });
  for (const [name, body] of live.files) writeFileSync(join(dist, "assets", name), body);
  rmSync(out, { recursive: true, force: true });
  cpSync(dist, out, { recursive: true });
  for (const page of PAGES) writeFileSync(join(out, page), live.pages.get(page));
  return { bridge: true, changed, carried: [...live.files.keys()], missing: live.missing };
}

/**
 * Poll the scripts the new pages name until every one has answered 200 for `quietMs` on end; one
 * miss starts the count again. Gives up at `capMs`, and at once when a page names no entry script.
 * Returns whether it settled.
 */
export async function settle({ base, dist }, opts = {}) {
  const pages = PAGES.map((p) => readFileSync(join(dist, p), "utf8"));
  const entries = pages.map(entryOf);
  if (entries.includes(null)) return { settled: false, misses: 0, names: [] };
  const scripts = pages.flatMap(hashedNames).filter((n) => n.endsWith(".js"));
  const names = [...new Set([...entries.map((e) => e.slice("/assets/".length)), ...scripts])];
  return settleAssets(base, names, opts);
}

/** Cloudflare redirects a literal @ to %40. Use the canonical URL for both docs reads, but
 * keep the original name on disk so VitePress's relative imports still resolve. */
export function docsAsset(name) {
  const path = `/assets/${name.replaceAll("@", "%40")}`;
  if (name.endsWith(".js")) return { path, type: /javascript/i, kind: "scripts" };
  if (name.endsWith(".css")) return { path, type: /^text\/css\b/i, kind: "stylesheets" };
  return { path, type: /^(?:font\/|application\/(?:font-woff|octet-stream))/i, kind: "fonts" };
}

/** Keep response metadata even if reading the body fails. Never log bodies or exception text. */
async function docsMiss(base, name, fetchImpl) {
  const { path, type, kind } = docsAsset(name);
  let status;
  let contentType = "";
  const miss = (reason) => ({ status, contentType: contentType.slice(0, 120), reason });
  try {
    const res = await fetchImpl(base + path, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "manual" });
    status = res.status;
    contentType = res.headers.get("content-type") ?? "";
    const size = kind === "fonts" ? (await res.arrayBuffer()).byteLength : (await res.text()).trim().length;
    if (status !== 200) return miss("expected 200");
    if (!type.test(contentType)) return miss("wrong content type");
    return size > 0 ? null : miss("empty body");
  } catch {
    return miss(status === undefined ? "fetch failed" : "body read failed");
  }
}

/** Both sites use the same quiet period and deadline. Limit concurrent reads on larger sites. */
export async function settleAssets(
  base,
  names,
  {
    fetchImpl = fetch,
    quietMs = QUIET_MS,
    capMs = SETTLE_CAP_MS,
    pollMs = POLL_MS,
    now = Date.now,
    wait = sleep,
    docs = false,
    onDocsPoll,
  } = {},
) {
  if (!names.length) return { settled: false, misses: 0, names };
  const width = docs ? PARALLEL : names.length;
  const start = now();
  let since = null;
  let misses = 0;
  while (now() - start < capMs) {
    const at = now();
    const ok = [];
    const results = [];
    for (let i = 0; i < names.length; i += width) {
      if (docs && now() - start >= capMs) break;
      const batch = await Promise.all(
        names.slice(i, i + width).map(async (n, offset) => {
          if (docs) {
            const miss = await docsMiss(base, n, fetchImpl);
            results[i + offset] = miss;
            return !miss;
          }
          try {
            const signal = AbortSignal.timeout(TIMEOUT_MS);
            const res = await fetchImpl(`${base}/assets/${n}`, { signal });
            await res.arrayBuffer();
            return res.status === 200;
          } catch {
            return false;
          }
        }),
      );
      ok.push(...batch);
    }
    const clean = ok.every(Boolean);
    if (!clean) misses++;
    if (docs) {
      // A partial poll can record a miss but can never establish a quiet period.
      onDocsPoll?.(results, now() - at);
      if (results.length < names.length || now() - start >= capMs) return { settled: false, misses, names };
    }
    if (clean) {
      since ??= docs ? now() : at;
      if (now() - since >= quietMs) return { settled: true, misses, names };
    } else since = null;
    await wait(pollMs);
  }
  return { settled: false, misses, names };
}

/** The URL each page is served at. */
const SERVED = { "index.html": "/", "embed.html": "/embed.html" };

/**
 * In one round both pages must match dist and their entries must answer 200. A Worker-only or
 * examples-only change leaves both pages identical, so the job also checks a file written AFTER
 * the bridge was copied. A standalone check of an unmarked local build compares just the pages.
 */
export async function arrived(
  { base, dist, smoke, served = SERVED },
  { fetchImpl = fetch, capMs = ARRIVE_CAP_MS, pollMs = POLL_MS, now = Date.now, wait = sleep } = {},
) {
  const want = Object.entries(served).map(([p, path]) => {
    const html = readFileSync(join(dist, p), "utf8");
    return { path, html, entry: entryOf(html) };
  });
  const marker = "deploy-id.txt";
  if (smoke || existsSync(join(dist, marker))) {
    const id = readFileSync(join(dist, marker), "utf8");
    if (!id.trim()) throw new Error("empty deploy ID");
    want.push({ path: `/${marker}`, id });
  }
  const ask = async (path) => {
    const res = await fetchImpl(base + path, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { status: res.status, body: await res.text() };
  };
  const look = async ({ path, html, entry, id }) => {
    if (!id && !entry) return `the new build's page for ${path} names no entry script`;
    try {
      const page = await ask(path);
      if (page.status !== 200) return `${path} is HTTP ${page.status}`;
      if (id) return page.body === id ? null : `${path} does not match this deploy`;
      const got = entryOf(page.body);
      if (got !== entry) return `${path} names ${got ?? "no script"}, not ${entry}`;
      if (page.body !== html) return `${path} names ${entry} but its HTML differs from the new build`;
      const script = await ask(entry);
      return script.status === 200 ? null : `${path} is the new page, but ${entry} is HTTP ${script.status}`;
    } catch (e) {
      return `${path}: ${e.message}`;
    }
  };
  const start = now();
  for (;;) {
    const wrong = (await Promise.all(want.map(look))).filter(Boolean);
    if (wrong.length === 0) return { arrived: true, wrong };
    if (now() - start + pollMs >= capMs) return { arrived: false, wrong };
    await wait(pollMs);
  }
}

function parse(argv) {
  const opts = { command: argv[0] };
  for (let i = 1; i < argv.length; i += 2) {
    if (opts.command === "arrived" && argv[i] === "--smoke" && i === argv.length - 1) {
      opts.smoke = true;
      break;
    }
    const key = /^--(base|dist|out)$/.exec(argv[i])?.[1];
    if (!key || argv[i + 1] === undefined) throw new Error(`unexpected argument ${argv[i]}`);
    opts[key] = argv[i + 1].replace(/\/+$/, "");
  }
  const need = { prepare: ["base", "dist", "out"], settle: ["base", "dist"], arrived: ["base", "dist"] }[opts.command];
  if (!need || need.some((k) => !opts[k]))
    throw new Error("usage: prepare --base --dist --out | settle|arrived --base --dist");
  return opts;
}

/** Run a command; returns the exit code. `deps` replaces the network and the clock in a test. */
export async function main(argv, deps = {}) {
  let opts;
  try {
    opts = parse(argv);
  } catch (e) {
    console.error(e.message);
    return 2;
  }
  if (opts.command === "settle") {
    const { settled, misses, names } = await settle(opts, deps);
    const what = `${names.length} scripts of the new build, ${misses} polls with a miss`;
    if (settled) console.log(`settled: ${what}`);
    else
      console.log(
        `::warning::the bridge did not settle (at most ${SETTLE_CAP_MS / 1000} s; ${what}); deploying anyway.`,
      );
    return 0;
  }
  if (opts.command === "arrived") {
    let ok = false;
    try {
      const r = await arrived(opts, deps);
      ok = r.arrived;
      if (ok) console.log("arrived: both pages match the new build and their scripts answer 200");
      else
        console.log(
          `::error::the new build is not being served after ${ARRIVE_CAP_MS / 1000} s: ${r.wrong.join("; ")}`,
        );
    } catch (e) {
      console.log(`::error::arrival check failed: ${e.message}`);
    }
    if (!opts.smoke) return ok ? 0 : 1;
    // Keep both verdicts. Returning early on a timeout used to skip the entire smoke step.
    const smoke = deps.smoke ?? (await import("./smoke.mjs")).runSmoke;
    const status = await smoke({ site: "playground", base: opts.base });
    return ok && status === 0 ? 0 : 1;
  }
  let bridge = false;
  try {
    const r = await prepare(opts, deps);
    bridge = r.bridge;
    console.log(
      bridge
        ? `bridge: ${r.changed.join(", ")} change; carried ${r.carried.length} live files the new build lacks`
        : "no bridge: the live pages are already this build's",
    );
    if (r.missing.length > 0)
      console.log(`::warning::reached from the live pages but not served: ${r.missing.join(", ")}`);
  } catch (e) {
    console.log(`::warning::no bridge: ${e.message}; deploying in one step.`);
  }
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `bridge=${bridge}\n`);
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
