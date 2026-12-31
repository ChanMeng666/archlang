/**
 * The merged outside contributions as the docs site reads them (card RM9.876). `gen:doors` and
 * `docs:build` import this module, never `scripts/sync-contributions.mjs`: that script writes
 * `site-shared/contributions.json`, and a generator whose import graph both reads and writes a path
 * the self-read scan cannot place is treated as reading every file it writes.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const SOURCE = "site-shared/contributions.json";
/** Where `scripts/templates/extend.md` takes the list. */
export const SLOT = "<!-- contributions -->";
export const COMMENT =
  "The merged pull requests of people outside the project, shown on the docs site's /extend page. `npm run sync:contributions` writes `pr`, `author` and `url` from GitHub. `lets` is written by hand after reading the pull request: one sentence, ending in a full stop, on what the change lets a reader do. A row without it stops `npm run gen:doors` and the docs build.";

/**
 * @typedef {{ pr: number, author: string, url: string, lets: string }} Contribution
 * @typedef {{ $comment?: string, repository: string, merged: Contribution[] }} Contributions
 */

const pullUrl = (repository, pr) => `https://github.com/${repository}/pull/${pr}`;
const ownerOf = (repository) => repository.split("/")[0];

/** Whether a login is the repository's owner or a bot: neither is an outside contributor. */
export const isInside = (repository, login, type) =>
  login.toLowerCase() === ownerOf(repository).toLowerCase() || type === "Bot" || login.endsWith("[bot]");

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
