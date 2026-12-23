#!/usr/bin/env node
/**
 * What a visitor gets while the playground is being deployed (RM9.442): once a second, GET `/` and
 * `/embed.html`, then the script each page names, and print one line per answer.
 *
 *   node scripts/probe-deploy.mjs [--base <url>] [--seconds <n, default 60, at most 900>]
 *
 * Read-only: plain GETs, at most four a second. It starts no deploy: run it across one that is
 * happening anyway and set its times beside the Deploy run's log. Columns: UTC time, path, status,
 * `cf-cache-status`, `age`, `cf-ray`, and for a page the script it named. (`cf-cache-status` on a
 * Workers asset is Cloudflare's asset layer timing its own read, not a CDN cache's answer.) The end
 * lists every answer that was not a 200 and every script name each page gave: two names are two
 * versions. One place sees one Cloudflare location, so a clean run proves nothing about the others.
 * Behind a proxy set NODE_USE_ENV_PROXY=1.
 */
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const MAX_SECONDS = 900;
const PATHS = ["/", "/embed.html"];

/** The hashed script a page loads, as a path, or null. */
export function entryOf(html) {
  const m = /<script\b[^>]*\bsrc="\.?(\/assets\/[^"]+\.js)"/.exec(html);
  return m ? m[1] : null;
}

/** One GET, as a row. */
export async function look(base, path, fetchImpl = fetch) {
  const t = new Date().toISOString().slice(11, 23);
  try {
    const res = await fetchImpl(base + path, {
      headers: { "user-agent": "archlang-probe/1" },
      signal: AbortSignal.timeout(8000),
    });
    const body = await res.text();
    const h = (name) => res.headers.get(name) ?? "-";
    const row = { t, path, status: res.status, cache: h("cf-cache-status"), age: h("age"), ray: h("cf-ray") };
    return { ...row, entry: PATHS.includes(path) && res.status === 200 ? entryOf(body) : null };
  } catch (e) {
    return { t, path, status: `error: ${e.message}`, cache: "-", age: "-", ray: "-", entry: null };
  }
}

/** Once a second for `seconds`: each page, then the script it named. Never more than one round at a time. */
export async function probe(base, seconds, { fetchImpl = fetch, log = () => {}, tickMs = 1000 } = {}) {
  const rows = [];
  for (let i = 0; i < Math.min(seconds, MAX_SECONDS); i++) {
    const next = Date.now() + tickMs;
    await Promise.all(
      PATHS.map(async (path) => {
        const page = await look(base, path, fetchImpl);
        const got = page.entry ? [page, await look(base, page.entry, fetchImpl)] : [page];
        for (const r of got) {
          rows.push(r);
          log(r);
        }
      }),
    );
    await new Promise((r) => setTimeout(r, Math.max(0, next - Date.now())));
  }
  return rows;
}

async function main() {
  const args = process.argv.slice(2);
  let base = "https://playground.archlang.uk";
  let seconds = 60;
  for (let i = 0; i < args.length; i += 2) {
    if (args[i] === "--base" && args[i + 1]) base = args[i + 1].replace(/\/+$/, "");
    else if (args[i] === "--seconds" && Number(args[i + 1]) > 0) seconds = Number(args[i + 1]);
    else {
      console.error("usage: node scripts/probe-deploy.mjs [--base <url>] [--seconds <n>]");
      process.exit(2);
    }
  }
  const line = (r) => [r.t, r.path, r.status, r.cache, `age=${r.age}`, r.ray, r.entry ?? ""].join(" ").trim();
  const rows = await probe(base, seconds, { log: (r) => console.log(line(r)) });
  const bad = rows.filter((r) => r.status !== 200);
  console.log(`\n${rows.length} requests, ${bad.length} not 200`);
  for (const r of bad) console.log(`  ${line(r)}`);
  for (const path of PATHS) {
    const names = [...new Set(rows.filter((r) => r.path === path && r.entry).map((r) => r.entry))];
    console.log(`${path} named ${names.length} script(s): ${names.join(", ")}`);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
