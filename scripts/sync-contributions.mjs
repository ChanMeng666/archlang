#!/usr/bin/env node
/**
 * The merged pull requests of people outside the project, for the docs site's /extend page (card
 * RM9.876; RM-D477 lets a public page name the author of a merged pull request).
 *
 *   npm run sync:contributions      # then write each new row's `lets`, then: npm run gen:doors
 *
 * Asks GitHub's read-only search API which pull requests are merged and who wrote them, and writes
 * `site-shared/contributions.json`: the number, the author's GitHub login, the link, and `lets`, one
 * sentence on what the change lets a reader do. Only `lets` is written by hand, after reading the pull
 * request; a sync keeps every one it finds, adds a new pull request with an empty one and exits 1
 * naming it. Bots and the repository's owner are left out. No token is needed; `GH_TOKEN` or
 * `GITHUB_TOKEN`, when set, is sent to api.github.com and never printed.
 *
 * It needs the network, so it is not a `gen:*` row of `check:drift`. Everything after it is
 * offline: `gen:doors` writes the list into the page and `docs:build` (`docs-site/sync-docs.mjs`)
 * reads the file again, and both stop at a row `problems` refuses. Those readers import
 * `scripts/contributions.mjs`, which never writes the file.
 */

import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COMMENT, isInside, problems, SOURCE } from "./contributions.mjs";

export {
  COMMENT,
  contributionsFilled,
  contributionsMarkdown,
  isInside,
  loadContributions,
  problems,
  SLOT,
  SOURCE,
} from "./contributions.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPOSITORY = "ChanMeng666/archlang";

/**
 * @typedef {{ pr: number, author: string, url: string, lets: string }} Contribution
 * @typedef {{ $comment?: string, repository: string, merged: Contribution[] }} Contributions
 * @typedef {{ number: number, html_url: string, user: { login: string, type: string } | null }} Item one search result
 */

const ownerOf = (repository) => repository.split("/")[0];

/**
 * The outside contributions among `items`, newest first, each with the `lets` it already has in `old`.
 * @param {Item[]} items
 * @param {Contributions} old
 * @returns {Contributions}
 */
export function merge(items, old) {
  const lets = new Map(old.merged.map((r) => [r.pr, r.lets]));
  const merged = items
    // GitHub answers `user: null` or the placeholder `ghost` for a deleted account: nobody to credit.
    .filter((i) => i.user !== null && i.user.login !== "ghost" && !isInside(old.repository, i.user.login, i.user.type))
    .map((i) => ({ pr: i.number, author: i.user.login, url: i.html_url, lets: lets.get(i.number) ?? "" }))
    .sort((a, b) => b.pr - a.pr);
  return { $comment: COMMENT, repository: old.repository, merged };
}

/**
 * Every merged pull request the owner did not write, bots included. `get` fetches one page of results.
 * @param {string} repository
 * @param {(url: string) => Promise<{ total_count: number, incomplete_results: boolean, items: Item[] }>} get
 * @returns {Promise<Item[]>}
 */
export async function fetchMerged(repository, get) {
  const q = `repo:${repository} is:pr is:merged -author:${ownerOf(repository)}`;
  /** @type {Map<number, Item>} */
  const items = new Map();
  for (let page = 1; ; page++) {
    const query = new URLSearchParams({ q, sort: "created", order: "desc", per_page: "100", page: String(page) });
    const r = await get(`https://api.github.com/search/issues?${query}`);
    if (r.incomplete_results) throw new Error("GitHub answered with incomplete results; run the sync again");
    for (const i of r.items) items.set(i.number, i);
    if (items.size >= r.total_count) return [...items.values()];
    // The search API serves 1,000 results at most, and a short page means the list moved meanwhile.
    if (r.items.length === 0) throw new Error(`GitHub listed ${items.size} of ${r.total_count} pull requests`);
  }
}

async function getJson(url) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const res = await fetch(url, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "archlang-sync-contributions",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} ${res.statusText}`);
  return res.json();
}

async function main() {
  const path = join(ROOT, SOURCE);
  let old = { repository: REPOSITORY, merged: [] };
  try {
    old = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const items = await fetchMerged(old.repository, getJson);
  const next = merge(items, old);
  writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`);
  const people = new Set(next.merged.map((r) => r.author)).size;
  console.log(
    `✓ ${SOURCE}: ${next.merged.length} pull requests by ${people} people ` +
      `(${items.length} merged that the owner did not write, less ${items.length - next.merged.length} by bots or deleted accounts)`,
  );
  const listed = new Set(next.merged.map((r) => r.pr));
  for (const r of old.merged) if (!listed.has(r.pr)) console.log(`  dropped #${r.pr} by ${r.author}: ${r.lets}`);
  const bad = problems(next);
  if (bad.length === 0) return;
  console.error(`${SOURCE} is not ready for \`npm run gen:doors\`:\n  ${bad.join("\n  ")}`);
  process.exitCode = 1;
}

/** Real paths on both sides, so a start through a symlink still runs and an import never does. */
function isDirectRun() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isDirectRun())
  main().catch((e) => {
    console.error(`sync:contributions: ${e.message}`);
    process.exitCode = 1;
  });
