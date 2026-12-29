#!/usr/bin/env node
/**
 * VitePress bridge for deploy.yml. Prepare before either upload, then wait for the bridge
 * and verify the final version after smoke. Only the workflow publishes anything.
 */
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
  arrived,
  docsAsset,
  MAX_BYTES,
  MAX_FILES,
  PARALLEL,
  READ_CAP_MS,
  settleAssets,
  TIMEOUT_MS,
  TRIES,
} from "./deploy-bridge.mjs";
import { docsScriptUrls } from "./smoke.mjs";

// Use the smaller Workers file-count allowance. The size limit is per file, not per directory.
const MAX_ASSETS = 20_000;
const MAX_ASSET_BYTES = 25 * 1024 * 1024;
const MAP_START = "window.__VP_HASH_MAP__=JSON.parse(";
const SCRIPT = /^\/assets\/(?:chunks\/)?[@\w-][\w.-]{0,200}\.[\w-]{8}(?:\.lean)?\.js$/;
const THEME = /^\/assets\/[\w-][\w.-]{0,200}\.[\w-]{8}\.(?:css|woff2?|ttf|otf)$/;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The same map is in every page. It names the full page modules for client-side navigation.
 * Cold loads use the .lean.js files linked by the individual pages. Never evaluate live code. */
function manifest(html) {
  const start = html.indexOf(MAP_START);
  const end = html.indexOf(");", start + MAP_START.length);
  if (start < 0 || end < 0 || end - start > 128_000) throw new Error("missing or oversized VitePress page map");
  const json = JSON.parse(html.slice(start + MAP_START.length, end));
  if (typeof json !== "string") throw new Error("invalid VitePress page map");
  const hashes = JSON.parse(json);
  const pages = new Map([["/404", "404.html"]]);
  const names = new Set();
  for (const [key, hash] of Object.entries(hashes)) {
    // VitePress flattens nested paths (adr/0001-... becomes adr_0001-...). Accept only
    // this site's slug alphabet, never arbitrary URLs or filesystem paths from a response.
    if (!/^[a-z0-9-]+(?:_[a-z0-9-]+)*\.md$/.test(key) || typeof hash !== "string" || !/^[\w-]{8}$/.test(hash))
      throw new Error("unexpected VitePress page name or hash");
    const slug = key.slice(0, -3).replaceAll("_", "/");
    if (slug === "404" || slug.length > 180) throw new Error("invalid VitePress page path");
    pages.set(slug === "index" ? "/" : `/${slug}`, join(`${slug}.html`));
    names.add(`${key}.${hash}.js`);
    if (pages.size > MAX_FILES) throw new Error("too many docs pages");
  }
  if (!pages.has("/")) throw new Error("no homepage in VitePress page map");
  return { pages, names, json, stamp: html.slice(start, end + 2) };
}

function addAsset(names, path, pattern) {
  if (!pattern.test(path)) throw new Error("unexpected docs asset path");
  names.add(path.slice("/assets/".length));
  if (names.size > MAX_FILES) throw new Error(`more than ${MAX_FILES} docs assets`);
}

function themeAsset(names, base, spec) {
  const url = new URL(spec, base);
  if (url.origin !== base.origin || url.username || url.password || !url.pathname.startsWith("/assets/")) return;
  if (/\.(?:css|woff2?|ttf|otf)$/.test(url.pathname)) addAsset(names, url.pathname, THEME);
}

function pageAssets(site, base, path, html) {
  if (!html.includes(site.stamp)) throw new Error(`${path} has a different VitePress page map`);
  for (const url of docsScriptUrls(html, { base, path }))
    addAsset(site.names, new URL(url).pathname.replaceAll("%40", "@"), SCRIPT);
  const page = new URL(path, base);
  for (const [tag] of html.matchAll(/<link\s[^<>]*>/gi)) {
    if (!/\srel=["'][^"']*\b(?:stylesheet|preload)\b/i.test(tag)) continue;
    const href = /\shref=["']([^"']+)["']/i.exec(tag)?.[1];
    if (href) themeAsset(site.names, page, href);
  }
}

/** Follow relative imports including lazy search, and font URLs in the actual stylesheet.
 * A shared content-hashed asset in the new build already has its own dependencies. */
function dependencies(site, base, name, body) {
  const { path, kind } = docsAsset(name);
  if (!body?.length) throw new Error(`missing or empty docs asset: ${name}`);
  if (kind === "fonts") return;
  const source = body.toString();
  if (!source.trim()) throw new Error(`empty docs asset: ${name}`);
  const file = new URL(path, base);
  if (kind === "stylesheets") {
    for (const [, spec] of source.matchAll(/url\(\s*["']?([^\s"'()]{1,512})["']?\s*\)/gi))
      themeAsset(site.names, file, spec);
    return;
  }
  const re = /\b(?:from|import)\s*\(?["']((?:\.{1,2}\/|\/assets\/)[@%\w./-]{1,230}\.js)["']/g;
  for (const [, spec] of source.matchAll(re)) {
    addAsset(site.names, new URL(spec, file).pathname.replaceAll("%40", "@"), SCRIPT);
  }
}

/** Read the published build with one shared byte and time budget, including HTML. */
function reader(base, { fetchImpl = fetch, retryMs = 2000, capMs = READ_CAP_MS }) {
  const stop = AbortSignal.timeout(capMs);
  let bytes = 0;
  return async (path, type) => {
    for (let i = 0; i < TRIES; i++) {
      if (i) await sleep(retryMs);
      stop.throwIfAborted();
      try {
        const res = await fetchImpl(base + path, {
          redirect: "manual",
          signal: AbortSignal.any([stop, AbortSignal.timeout(TIMEOUT_MS)]),
          headers: { "user-agent": "archlang-docs-bridge/1" },
        });
        if (res.status !== 200 || !type.test(res.headers.get("content-type") ?? "")) {
          await res.body?.cancel();
          if (res.status === 404) return null;
          throw new Error(res.status === 200 ? `expected ${type}` : `HTTP ${res.status}`);
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of res.body) {
          bytes += chunk.length;
          size += chunk.length;
          if (bytes > MAX_BYTES || size > MAX_ASSET_BYTES) throw new Error("docs bridge byte limit exceeded");
          chunks.push(chunk);
        }
        if (!size) throw new Error("empty response");
        return Buffer.concat(chunks, size);
      } catch (e) {
        if (bytes > MAX_BYTES || i === TRIES - 1) throw new Error(`${path}: ${e.message}`);
      }
    }
  };
}

/** Names may grow as each batch discovers imports. Each distinct name is visited once. */
async function batches(names, visit) {
  const it = names.values();
  let seen = 0;
  while (seen < names.size) {
    // Do not advance the iterator past the last item before this batch has appended its imports.
    const count = Math.min(PARALLEL, names.size - seen);
    await Promise.all(Array.from({ length: count }, () => visit(it.next().value)));
    seen += count;
  }
}

/** Conservative counts include the control files Wrangler consumes. */
export function measure(dir) {
  let files = 0;
  let bytes = 0;
  let largest = 0;
  const walk = (root) => {
    for (const item of readdirSync(root, { withFileTypes: true })) {
      const path = join(root, item.name);
      if (item.isDirectory()) walk(path);
      else {
        if (!item.isFile()) throw new Error(`not a regular file: ${path}`);
        const size = statSync(path).size;
        if (++files > MAX_ASSETS || size > MAX_ASSET_BYTES) throw new Error(`Workers asset limit exceeded: ${path}`);
        bytes += size;
        largest = Math.max(largest, size);
      }
    }
  };
  walk(dir);
  return { files, bytes, largest };
}

/** CI, preparation and the wait must agree on the assets reachable from a clean build.
 * Carried files are never roots, even on a retry from an interrupted rollout. */
function build(base, dist) {
  const home = readFileSync(join(dist, "index.html"), "utf8");
  const site = manifest(home);
  for (const [path, file] of site.pages) pageAssets(site, base, path, readFileSync(join(dist, file), "utf8"));
  for (const name of site.names) dependencies(site, base, name, readFileSync(join(dist, "assets", name)));
  return site;
}

// A redirect from a live route to a renamed page would hide the page during the wait.
// A retry must also be able to read that route from the bridge's original page map.
function deferRedirects(out, base, pages) {
  const file = join(out, "_redirects");
  if (!existsSync(file)) return;
  const routes = new Set();
  for (const path of pages.keys()) {
    routes.add(path);
    routes.add(path === "/" ? "/index.html" : `${path}.html`);
    if (path !== "/") routes.add(`${path}/`);
  }
  const lines = readFileSync(file, "utf8").split("\n");
  const keep = lines.filter((line) => {
    const source = line.trimStart().split(/\s+/, 1)[0];
    const path = source.startsWith(`${base}/`) ? source.slice(base.length) : source;
    return !routes.has(path);
  });
  if (keep.length !== lines.length) writeFileSync(file, keep.join("\n"));
}

export async function prepareDocs({ base, dist, out }, opts = {}) {
  const clean = measure(dist);
  const next = build(base, dist);
  const get = reader(base, opts);
  const home = await get("/", /text\/html/i);
  if (!home) {
    // One missing homepage is not enough to declare a first publish.
    if ((await get("/hashmap.json", /json/i)) || (await get("/sitemap.xml", /xml/i)))
      throw new Error("live docs homepage missing on an existing site");
    return { bridge: false, reason: "first publish", final: clean };
  }

  const live = manifest(home.toString());
  const pages = new Map();
  let changed = live.stamp !== next.stamp;
  await batches(new Set(live.pages.keys()), async (path) => {
    const body = path === "/" ? home : await get(path, /text\/html/i);
    if (!body) throw new Error(`missing live page: ${path}`);
    pageAssets(live, base, path, body.toString());
    const file = live.pages.get(path);
    if (!changed && !body.equals(readFileSync(join(dist, file)))) changed = true;
    pages.set(file, body);
  });
  if (!changed) return { bridge: false, reason: "identical pages", final: clean };

  const assets = new Map();
  const counts = { scripts: 0, stylesheets: 0, fonts: 0 };
  let carriedBytes = 0;
  await batches(live.names, async (name) => {
    if (existsSync(join(dist, "assets", name))) return;
    const { path, type, kind } = docsAsset(name);
    const body = await get(path, type);
    dependencies(live, base, name, body);
    assets.set(name, body);
    counts[kind]++;
    carriedBytes += body.length;
  });

  // Stage only after every read succeeded. Keep live HTML byte-for-byte so it still works
  // against the original site. Both uploads must also answer the old asset requests.
  mkdirSync(out);
  for (const [name, body] of assets) {
    const path = join(dist, "assets", name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body, { flag: "wx" });
  }
  const added = new Set([...next.pages.values()].filter((file) => !pages.has(file)));
  cpSync(dist, out, { recursive: true, filter: (path) => !added.has(relative(dist, path)) });
  deferRedirects(out, base, live.pages);
  for (const [file, html] of pages) {
    const path = join(out, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, html);
  }
  writeFileSync(join(out, "hashmap.json"), live.json);
  const bridgeSize = measure(out);
  const final = measure(dist);
  return { bridge: true, pages: pages.size, carried: assets.size, counts, carriedBytes, clean, bridgeSize, final };
}

async function settleDocs(base, names, deps) {
  // A deadline can cut the last poll short. Keep the latest observation for each asset,
  // clearing recovered misses and distinguishing untouched files from failed reads.
  const missing = new Map();
  // One miss per poll can be the same bad file every time or a different file each time.
  const failedReads = new Map();
  let seen = 0;
  let polls = 0;
  const onDocsPoll = (results, ms) => {
    seen = Math.max(seen, results.length);
    let count = 0;
    for (const [i, miss] of results.entries()) {
      const name = names[i];
      if (miss) {
        const failure = { ...miss, reads: (failedReads.get(name)?.reads ?? 0) + 1 };
        missing.set(name, failure);
        failedReads.set(name, failure);
        count++;
      } else missing.delete(name);
    }
    // At most 40 polls at the production interval, even if reads take no time.
    if (++polls <= 40)
      console.log(
        `docs bridge: poll ${polls}: ${count} missing, checked ${results.length}/${names.length} in ${ms} ms`,
      );
  };
  const { settled, misses } = await settleAssets(base, names, { ...deps, docs: true, onDocsPoll });
  console.log(`docs bridge: ${names.length} new build assets, ${misses} polls with a miss`);
  if (settled) return;
  console.log(
    `docs bridge: timeout, ${missing.size} missing at last check, ${names.length - seen} never checked, distinct files with misses: ${failedReads.size}`,
  );
  // The last poll may be clean without enough time left for a full quiet period.
  const sample = missing.size ? missing : failedReads;
  const label = missing.size ? "" : "recovered, last failure for ";
  let shown = 0;
  for (const [name, { status, contentType, reason, reads }] of sample) {
    // Keep untrusted headers on one line and out of Actions command syntax.
    const type = contentType.replaceAll(/[^ -~]|#/g, "?") || "(none)";
    console.log(
      `docs bridge: ${label}/assets/${name}: HTTP ${status ?? "n/a"}, content-type ${type} (${reason}), failed reads: ${reads}`,
    );
    if (++shown === 10) break;
  }
  throw new Error("docs bridge did not settle, keeping the bridge live");
}

export async function main([command, base, dist, out], deps = {}) {
  if (command === "check") {
    const site = build(base, dist);
    console.log(`docs build: ${site.pages.size} pages and ${site.names.size} referenced assets`);
  } else if (command === "prepare") {
    const result = await prepareDocs({ base, dist, out }, deps);
    console.log("docs bridge (files, total bytes, largest file in bytes)", result);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `bridge=${result.bridge}\n`);
  } else if (command === "settle") {
    await settleDocs(base, [...build(base, dist).names], deps);
  } else if (command === "arrived") {
    const served = { "index.html": "/", "showcase.html": "/showcase" };
    const result = await arrived({ base, dist, served }, deps);
    if (!result.arrived) throw new Error(`docs did not arrive: ${result.wrong.join(", ")}`);
    console.log("docs arrived: both pages match the build and their entry scripts answer 200");
  } else throw new Error("usage: docs-bridge.mjs check|prepare|settle|arrived <base> <dist> [out]");
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
