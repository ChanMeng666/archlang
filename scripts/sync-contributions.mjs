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
 * It needs the network, so it is not a `gen:*` row of `check:drift` (`docs/agents/commands.md`).
 * Everything after it is offline: `gen:doors` writes the list into the page and `docs:build`
 * (`docs-site/sync-docs.mjs`) reads the file again, and both stop at a row {@link problems} refuses.
 */

import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const SOURCE = "site-shared/contributions.json";
/** Where `scripts/templates/extend.md` takes the list. */
export const SLOT = "<!-- contributions -->";
const REPOSITORY = "ChanMeng666/archlang";
const COMMENT =
  "The merged pull requests of people outside the project, shown on the docs site's /extend page. `npm run sync:contributions` writes `pr`, `author` and `url` from GitHub. `lets` is written by hand after reading the pull request: one sentence, ending in a full stop, on what the change lets a reader do. A row without it stops `npm run gen:doors` and the docs build.";

/**
 * @typedef {{ pr: number, author: string, url: string, lets: string }} Contribution
 * @typedef {{ $comment?: string, repository: string, merged: Contribution[] }} Contributions
 * @typedef {{ number: number, html_url: string, user: { login: string, type: string } | null }} Item one search result
 */

const pullUrl = (repository, pr) => `https://github.com/${repository}/pull/${pr}`;
const ownerOf = (repository) => repository.split("/")[0];

/** Whether a login is the repository's owner or a bot: neither is an outside contributor. */
const isInside = (repository, login, type) =>
  login.toLowerCase() === ownerOf(repository).toLowerCase() || type === "Bot" || login.endsWith("[bot]");

/**
 * The outside contributions among `items`, newest first, each with the `lets` it already has in `old`.
 * @param {Item[]} items
 * @param {Contributions} old
 * @returns {Contributions}
 */
export function merge(items, old) {
  const lets = new Map(old.merged.map((r) => [r.pr, r.lets]));
  const merged = items
    // GitHub answers `user: null` for a deleted account, which leaves nobody to credit.
    .filter((i) => i.user !== null && !isInside(old.repository, i.user.login, i.user.type))
    .map((i) => ({ pr: i.number, author: i.user.login, url: i.html_url, lets: lets.get(i.number) ?? "" }))
    .sort((a, b) => b.pr - a.pr);
  return { $comment: COMMENT, repository: old.repository, merged };
}

/**
 * Why the page cannot be written from `data`, one line per fault; empty when it can.
 * @param {Contributions} data
 * @returns {string[]}
 */
export function problems(data) {
  const out = [];
  if (!Array.isArray(data.merged) || data.merged.length === 0) return ["no merged pull request"];
  const seen = new Set();
  for (const { pr, author, url, lets } of data.merged) {
    const say = (what) => out.push(`#${pr} by ${author}: ${what}`);
    if (!Number.isInteger(pr) || pr <= 0) say("`pr` is not a pull request number");
    if (seen.has(pr)) say("listed twice");
    seen.add(pr);
    if (typeof author !== "string" || !/^[A-Za-z0-9][\w-]*$/.test(author)) say("`author` is not a GitHub login");
    else if (isInside(data.repository, author, "User")) say("the owner and bots are not listed");
    if (url !== pullUrl(data.repository, pr)) say(`\`url\` is not ${pullUrl(data.repository, pr)}`);
    if (typeof lets !== "string" || lets.trim() === "")
      say("write `lets`, one sentence on what the change lets a reader do");
    // Characters that would break the list item, its link or the page's Vue template.
    else if (/[\r\n[\]|<>{}*]/.test(lets) || lets.split("`").length % 2 === 0)
      say("`lets` is one line, with no [ ] | < > { } * and every ` closed");
    else if (lets !== lets.trim() || !lets.endsWith(".")) say("`lets` is one sentence ending in a full stop");
  }
  return out;
}

/**
 * The checked data file. Throws, naming each row, when the page cannot be written from it.
 * @param {string} [root]
 * @returns {Contributions}
 */
export function loadContributions(root = ROOT) {
  const data = JSON.parse(readFileSync(join(root, SOURCE), "utf8"));
  const bad = problems(data);
  if (bad.length > 0) throw new Error(`${SOURCE}:\n  ${bad.join("\n  ")}`);
  return data;
}

/**
 * The list as Markdown: one run per person, newest work first, and no total (RM-D315).
 * @param {Contributions} data
 */
export function contributionsMarkdown(data) {
  /** @type {Map<string, Contribution[]>} */
  const people = new Map();
  for (const r of [...data.merged].sort((a, b) => b.pr - a.pr)) {
    const rows = people.get(r.author);
    if (rows) rows.push(r);
    else people.set(r.author, [r]);
  }
  return [...people]
    .map(([author, rows]) =>
      [
        `**[${author}](https://github.com/${author})**`,
        "",
        ...rows.map((r) => `- ${r.lets} [#${r.pr}](${r.url})`),
      ].join("\n"),
    )
    .join("\n\n");
}

/** `template` with its one {@link SLOT} filled. */
export function contributionsFilled(template, data) {
  if (template.split(SLOT).length !== 2) throw new Error(`scripts/templates/extend.md: keep ${SLOT} exactly once`);
  return template.replace(SLOT, () => contributionsMarkdown(data));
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
