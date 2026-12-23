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
  MAX_BYTES,
  MAX_FILES,
  PARALLEL,
  READ_CAP_MS,
  settleScripts,
  TIMEOUT_MS,
  TRIES,
} from "./deploy-bridge.mjs";
import { docsScriptUrls } from "./smoke.mjs";

// Use the smaller Workers file-count allowance. The size limit is per file, not per directory.
const MAX_ASSETS = 20_000;
const MAX_ASSET_BYTES = 25 * 1024 * 1024;
const MAP_START = "window.__VP_HASH_MAP__=JSON.parse(";
const SCRIPT = /^\/assets\/(?:chunks\/)?[@\w-][\w.-]{0,200}\.[\w-]{8}(?:\.lean)?\.js$/;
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

function addScript(names, path) {
  if (!SCRIPT.test(path)) throw new Error("unexpected docs script path");
  names.add(path.slice("/assets/".length));
  if (names.size > MAX_FILES) throw new Error(`more than ${MAX_FILES} docs scripts`);
}

function pageScripts(site, base, path, html) {
  if (!html.includes(site.stamp)) throw new Error(`${path} has a different VitePress page map`);
  for (const url of docsScriptUrls(html, { base, path })) addScript(site.names, new URL(url).pathname);
}

/** Follow only relative imports from the reached modules, including lazy search chunks.
 * A shared content-hashed module in the new build already has its own dependencies. */
function imports(names, file, source) {
  const re = /\b(?:from|import)\s*\(?["']((?:\.{1,2}\/|\/assets\/)[@\w./-]{1,230}\.js)["']/g;
  for (const [, spec] of source.matchAll(re)) {
    const url = new URL(spec, `https://docs.invalid/assets/${file}`);
    addScript(names, url.pathname);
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
        if (res.status !== 200 || !res.headers.get("content-type")?.toLowerCase().includes(type)) {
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

/** Verify the new script graph before either upload and use that same graph for the wait.
 * Carried scripts are never roots, even on a retry from an interrupted rollout. */
function build(base, dist) {
  const home = readFileSync(join(dist, "index.html"), "utf8");
  const site = manifest(home);
  for (const [path, file] of site.pages) pageScripts(site, base, path, readFileSync(join(dist, file), "utf8"));
  for (const name of site.names) {
    const source = readFileSync(join(dist, "assets", name), "utf8");
    if (!source.trim()) throw new Error(`empty build script: ${name}`);
    imports(site.names, name, source);
  }
  return { ...site, home };
}

// Keep the bridge styled when the theme changes. Use the new build's own stylesheet and font
// preloads for the old pages, without copying any old stylesheets, fonts or other site data.
function themeLinks(home) {
  const link = /<link rel="preload(?: stylesheet)?" href="\/assets\/([\w-]+)\.[\w-]{8}\.(css|woff2)"/g;
  const current = new Map();
  for (const [tag, name, ext] of home.matchAll(link)) current.set(`${name}.${ext}`, tag);
  return (html) => html.replace(link, (tag, name, ext) => current.get(`${name}.${ext}`) ?? tag);
}

export async function prepareDocs({ base, dist, out }, opts = {}) {
  const clean = measure(dist);
  const next = build(base, dist);
  const get = reader(base, opts);
  const home = await get("/", "text/html");
  if (!home) {
    // One missing homepage is not enough to declare a first publish.
    if ((await get("/hashmap.json", "json")) || (await get("/sitemap.xml", "xml")))
      throw new Error("live docs homepage missing on an existing site");
    return { bridge: false, reason: "first publish", final: clean };
  }

  const live = manifest(home.toString());
  const pages = new Map();
  let changed = live.stamp !== next.stamp;
  await batches(new Set(live.pages.keys()), async (path) => {
    const body = path === "/" ? home : await get(path, "text/html");
    if (!body) throw new Error(`missing live page: ${path}`);
    const html = body.toString();
    pageScripts(live, base, path, html);
    const file = live.pages.get(path);
    if (!changed && !body.equals(readFileSync(join(dist, file)))) changed = true;
    pages.set(file, html);
  });
  if (!changed) return { bridge: false, reason: "identical pages", final: clean };

  const scripts = new Map();
  let carriedBytes = 0;
  await batches(live.names, async (name) => {
    if (existsSync(join(dist, "assets", name))) return;
    const body = await get(`/assets/${name}`, "javascript");
    const source = body?.toString();
    if (!source?.trim()) throw new Error(`missing live script: ${name}`);
    scripts.set(name, body);
    carriedBytes += body.length;
    imports(live.names, name, source);
  });

  // Stage only after every read succeeded. Both uploads need the old scripts. Withhold new
  // routes until the second upload so their scripts cannot be requested from the original site.
  mkdirSync(out);
  for (const [name, body] of scripts) {
    const path = join(dist, "assets", name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body, { flag: "wx" });
  }
  const added = new Set([...next.pages.values()].filter((file) => !pages.has(file)));
  cpSync(dist, out, { recursive: true, filter: (path) => !added.has(relative(dist, path)) });
  const style = themeLinks(next.home);
  for (const [file, html] of pages) {
    const path = join(out, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, style(html));
  }
  writeFileSync(join(out, "hashmap.json"), live.json);
  const bridgeSize = measure(out);
  const final = measure(dist);
  return { bridge: true, pages: pages.size, carried: scripts.size, carriedBytes, clean, bridgeSize, final };
}

export async function main([command, base, dist, out], deps = {}) {
  if (command === "prepare") {
    const result = await prepareDocs({ base, dist, out }, deps);
    console.log("docs bridge (files, total bytes, largest file in bytes)", result);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `bridge=${result.bridge}\n`);
  } else if (command === "settle") {
    const names = [...build(base, dist).names];
    const { settled, misses } = await settleScripts(base, names, { ...deps, docs: true });
    console.log(`docs bridge: ${names.length} new build scripts, ${misses} polls with a miss`);
    if (!settled) throw new Error("docs bridge did not settle, keeping the bridge live");
  } else if (command === "arrived") {
    const served = { "index.html": "/", "showcase.html": "/showcase" };
    const result = await arrived({ base, dist, served }, deps);
    if (!result.arrived) throw new Error(`docs did not arrive: ${result.wrong.join(", ")}`);
    console.log("docs arrived: both pages match the build and their entry scripts answer 200");
  } else throw new Error("usage: docs-bridge.mjs prepare|settle|arrived <base> <dist> [out]");
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
