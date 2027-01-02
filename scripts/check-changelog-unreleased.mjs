#!/usr/bin/env node
/**
 * A pull request's CHANGELOG lines land under `## [Unreleased]`, and it deletes no released line.
 *
 * Why: a branch cut before a release merges `main` cleanly and leaves its entry inside the new
 * `## [x.y.z]` section, which the release has already shipped (B3b, #337; `docs/agents/gotchas.md`).
 * The diff shows it and the merge does not.
 *
 * Rules, read from the full-context diff of `CHANGELOG.md` (`git diff -U… <base>...HEAD`), tracking
 * the `## ` heading each line sits under in the new file (added lines) and the old file (deleted ones):
 *   - in the root file, links touching added prose must be absolute. The release copies it verbatim.
 *     So must every link of its newest section with an entry, whoever wrote it (`newestSectionLinks`): one that came
 *     in another way would break on the Release page (card TR62).
 *   - every ADDED line sits under `## [Unreleased]`, or under a `## [x.y.z]` heading the same diff
 *     ADDS (a release PR cutting its section). A line added under an older, already-released heading
 *     fails even in a release PR;
 *   - no DELETED line sat under a released heading (or above the first heading). Rewording or
 *     removing an `[Unreleased]` entry is an ordinary edit and passes.
 *
 * Escape: a deliberate edit of released history (scrubbing a released entry, a truth-sync of an old
 * section) carries the PR label `changelog-exempt`; CI then passes `--exempt`, and the script prints
 * what it would have refused and exits 0.
 *
 *   node scripts/check-changelog-unreleased.mjs [base] [--exempt]    (default base origin/main)
 *   node scripts/check-changelog-unreleased.mjs --links
 *
 * `--links` reads that section alone, in the working tree, uncommitted lines included: `check:quick`'s step, which needs
 * no base. Where a line sits stays CI's to judge, which knows the label.
 *
 * CI runs it on every pull request with base `HEAD^1`: the checkout is the PR's merge commit, whose
 * first parent is the base branch's tip, so the diff is exactly what merging the PR adds.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const UNRELEASED = /^## \[Unreleased\]/i;
const RELEASE_HEADING = /^## \[\d+\.\d+\.\d+\]/;

// A backtick run closes only a run of the same length. Leave unmatched runs literal.
// Mask spans across paragraph lines without changing their line numbers.
function maskCode(text) {
  const ticks = [...text.matchAll(/`+/g)];
  const next = new Map();
  const ends = [];
  for (let i = ticks.length - 1; i >= 0; i--) {
    const width = ticks[i][0].length;
    // Outside code a backslash can escape the first tick. Inside code it is literal,
    // so the full run remains available to close an earlier span.
    let from = ticks[i].index;
    while (from > 0 && text[from - 1] === "\\") from--;
    const escaped = (ticks[i].index - from) % 2;
    ends[i] = next.get(width - escaped);
    next.set(width, i);
  }
  const parts = [];
  let start = 0;
  for (let i = 0; i < ticks.length; i++) {
    if (ends[i] === undefined) continue;
    const open = ticks[i].index;
    i = ends[i];
    const end = ticks[i].index + ticks[i][0].length;
    parts.push(text.slice(start, open), text.slice(open, end).replaceAll(/[^\n]/g, " "));
    start = end;
  }
  return parts.join("") + text.slice(start);
}

// The Release has no directory from which to resolve a Markdown destination.
function absoluteExample(target) {
  const repo = "https://github.com/ChanMeng666/archlang";
  if (target.length > 512) return `${repo}/blob/main/docs/testing.md`;
  if (target.startsWith("//")) return `https:${target}`;
  const path = target.replaceAll("\\", "/").trim().replaceAll(/^\/+/g, "/");
  const url = new URL(path, "https://github.com/CHANGELOG.md");
  const kind = url.pathname.endsWith("/") ? "tree" : "blob";
  return `${repo}/${kind}/main${url.pathname}${url.search}${url.hash}`;
}

/** Half-open spans in a masked paragraph, including the label, destination and optional title. */
function* relativeLinks(text) {
  const absolute = /^[a-z][a-z\d+.-]*:/i;
  // A bracketed prose prefix is ambiguous. Require a path or an explicit angle destination,
  // and leave footnote bodies to the ordinary inline scan.
  const definition =
    /^ {0,3}\[(?!\^)[^\]\n]+\]:[ \t]*(?:<([^<>\n]*)>|([^\s<>]+))(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?[ \t]*$/gm;
  for (const m of text.matchAll(definition)) {
    const dest = m[1] ?? m[2];
    if (!absolute.test(dest) && (m[1] !== undefined || /[./?#]/.test(dest))) {
      yield { start: m.index, end: m.index + m[0].length, dest };
    }
  }

  const token = /\\.|\[|\](\(\s*)?/g;
  const destination = /<([^<>\n]*)>|((?:\\.|[^\s()<>\\]|\([^()\s]*\))+)/y;
  const close = /\s*(?:(?:"[^"]*"|'[^']*'|\([^()]*\))\s*)?\)/y;
  const openings = [];
  for (let m = token.exec(text); m; m = token.exec(text)) {
    if (m[0] === "[") openings.push(m.index);
    if (m[0][0] !== "]" || !openings.length) continue;
    const start = openings.pop();
    if (!m[1]) continue;
    let dest = "";
    close.lastIndex = token.lastIndex;
    if (text[token.lastIndex] !== ")") {
      destination.lastIndex = token.lastIndex;
      const match = destination.exec(text);
      if (!match) continue;
      dest = match[1] ?? match[2];
      close.lastIndex = destination.lastIndex;
    }
    if (!close.test(text)) continue;
    token.lastIndex = close.lastIndex;
    if (!absolute.test(dest)) yield { start, end: token.lastIndex, dest };
  }
}

/** A reader of consecutive lines that says of each whether it is part of a fenced code block, its fences included. */
function codeBlocks() {
  let fence;
  return (text) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
    if (fence) {
      if (marker?.[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
      return true;
    }
    if (!marker || (marker[1][0] === "`" && marker[2].includes("`"))) return false;
    fence = marker[1];
    return true;
  };
}

/** Context can open or close a code block. Only added prose can produce a finding. */
function checkLinks(rows, file, violations) {
  const inCode = codeBlocks();
  let paragraph = [];
  const flush = () => {
    const added = [];
    let offset = 0;
    for (const row of paragraph) {
      const end = offset + row.text.length;
      if (row.added) added.push({ start: offset, end, number: row.number });
      offset = end + 1;
    }
    if (added.length) {
      const text = maskCode(paragraph.map((row) => row.text).join("\n"));
      for (const link of relativeLinks(text)) {
        // Find the first added row overlapping this link, even if both ends are context.
        let lo = 0;
        let hi = added.length;
        while (lo < hi) {
          const mid = Math.floor((lo + hi) / 2);
          if (added[mid].end <= link.start) lo = mid + 1;
          else hi = mid;
        }
        if (lo < added.length && added[lo].start < link.end) added[lo].dest ??= link.dest;
      }
      for (const { number, dest } of added) {
        if (dest === undefined) continue;
        violations.push(
          `${file}:${number}: relative link in GitHub Release notes. Use an absolute URL such as ${absoluteExample(dest)}`,
        );
      }
    }
    paragraph = [];
  };
  for (const row of rows) {
    const { text } = row;
    if (inCode(text)) {
      flush();
      continue;
    }
    if (!text.trim() || /^ {0,3}(?:#{1,6}|[-+*])\s/.test(text)) flush();
    if (!text.trim() || (!paragraph.length && /^(?: {4}|\t)/.test(text))) continue;
    paragraph.push(row);
  }
  flush();
}

/**
 * Check a full-context unified diff of CHANGELOG.md. Returns `{ release, violations }`: `release`
 * says the diff adds a `## [x.y.z]` heading; each violation names the line (new-file number for an
 * added line, base-file number for a deleted one). Link failures suggest an absolute URL.
 * `file` names the changelog.
 */
export function checkChangelogDiff(diff, file = "CHANGELOG.md") {
  const { release, violations } = inspectChangelogDiff(diff, file);
  return { release, violations };
}

function inspectChangelogDiff(diff, file) {
  const violations = [];
  const rows = [];
  let release = false;
  let newHeading = null;
  let newHeadingAdded = false;
  let oldHeading = null;
  let newLine = 0;
  let oldLine = 0;
  let inHunk = false;
  const newCode = codeBlocks();
  const oldCode = codeBlocks();
  // A `## ` inside a code block is no heading. A release's heading that the diff leaves in place stays one, so a
  // block left open under `[Unreleased]` does not unlock the history below it.
  const isHeading = (text, code, moved) => text.startsWith("## ") && (!code || (!moved && RELEASE_HEADING.test(text)));
  const where = (h) => (h === null ? "above the first heading" : `under "${h}"`);
  for (const line of diff.replace(/\r\n/g, "\n").split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      // A full-context diff has one hunk from line 1. A partial hunk's lines before its first
      // heading read as "above the first heading", so a partial diff fails closed.
      oldLine = Number(hunk[1]) - 1;
      newLine = Number(hunk[2]) - 1;
      inHunk = true;
      continue;
    }
    if (!inHunk || line.startsWith("\\")) continue;
    const mark = line[0];
    const text = line.slice(1);
    if (file === "CHANGELOG.md" && (mark === "+" || mark === " "))
      rows.push({ number: newLine + 1, text, added: mark === "+" });
    if (mark === "+") {
      newLine++;
      if (isHeading(text, newCode(text), true)) {
        newHeading = text;
        newHeadingAdded = true;
        if (RELEASE_HEADING.test(text)) release = true;
      }
      const unreleased = newHeading !== null && UNRELEASED.test(newHeading);
      const newRelease = newHeading !== null && newHeadingAdded && RELEASE_HEADING.test(newHeading);
      if (!unreleased && !newRelease) {
        violations.push(`${file}:${newLine}: added ${where(newHeading)}: ${text}`);
      }
    } else if (mark === "-") {
      oldLine++;
      if (isHeading(text, oldCode(text), true)) oldHeading = text;
      if (oldHeading === null || !UNRELEASED.test(oldHeading)) {
        violations.push(`${file} (base):${oldLine}: deleted ${where(oldHeading)}: ${text}`);
      }
    } else if (mark === " ") {
      newLine++;
      oldLine++;
      if (isHeading(text, newCode(text), false)) {
        newHeading = text;
        newHeadingAdded = false;
      }
      if (isHeading(text, oldCode(text), false)) oldHeading = text;
    }
  }
  const placements = violations.length;
  checkLinks(rows, file, violations);
  return { release, violations, placement: placements > 0, links: violations.length > placements };
}

/**
 * The relative links of the newest section of the root changelog's `text` that has an entry: `[Unreleased]`, or the
 * newest `## [x.y.z]` while that is empty, as it is in a release PR. Each is a line for the reader.
 */
export function newestSectionLinks(text, file = "CHANGELOG.md") {
  let rows = [];
  let inside = false;
  const inCode = codeBlocks();
  for (const [i, line] of text.replaceAll("\r\n", "\n").split("\n").entries()) {
    if (!inCode(line) && line.startsWith("## ")) {
      if (rows.some((r) => r.text.trim() !== "" && !r.text.startsWith("#"))) break;
      rows = [];
      inside = UNRELEASED.test(line) || RELEASE_HEADING.test(line);
    } else if (inside) rows.push({ number: i + 1, text: line, added: true });
  }
  const violations = [];
  checkLinks(rows, file, violations);
  return violations;
}

/** The exit code and the lines to print for a diff; `exempt` (the PR label) turns a refusal into notices. */
export function changelogVerdict(diff, { exempt = false, file = "CHANGELOG.md" } = {}) {
  if (diff.trim() === "") return { code: 0, out: [`check-changelog-unreleased: ${file} unchanged.`] };
  const { release, violations, placement, links } = inspectChangelogDiff(diff, file);
  const kind = release ? "a release PR may also add a new `## [x.y.z]` section" : "not a release PR";
  if (violations.length === 0) {
    return { code: 0, out: [`check-changelog-unreleased: every changed CHANGELOG line is in place (${kind}).`] };
  }
  if (exempt) {
    return {
      code: 0,
      out: [
        "check-changelog-unreleased: labelled `changelog-exempt`; these lines would otherwise be refused:",
        ...violations.map((v) => `  ${v}`),
      ],
    };
  }
  return {
    code: 1,
    placement,
    links,
    out: [
      `CHANGELOG check failed (${kind}).`,
      ...(links ? ["Use absolute links in the root CHANGELOG.md for GitHub Releases."] : []),
      ...(placement
        ? [
            "Put new entries under `## [Unreleased]`.",
            "Label a deliberate edit of released history `changelog-exempt` and re-run the job.",
          ]
        : []),
      ...violations.map((v) => `  ${v}`),
    ],
  };
}

function main() {
  const args = process.argv.slice(2);
  const links = newestSectionLinks(readFileSync("CHANGELOG.md", "utf8"));
  if (args.includes("--links")) {
    for (const line of links) console.error(line);
    if (links.length === 0) console.log("check-changelog-unreleased: every link of the newest section is absolute.");
    process.exit(links.length === 0 ? 0 : 1);
  }
  const exempt = args.includes("--exempt");
  const base = args.find((a) => !a.startsWith("--")) ?? "origin/main";
  let diff;
  try {
    diff = execFileSync(
      "git",
      ["diff", "--no-color", "--no-ext-diff", "--unified=1000000", `${base}...HEAD`, "--", "CHANGELOG.md"],
      { encoding: "utf8", maxBuffer: 1 << 28 },
    );
  } catch (e) {
    console.error(`check-changelog-unreleased: cannot diff against ${base}: ${e.message}`);
    process.exit(2);
  }
  const { code, out } = changelogVerdict(diff, { exempt });
  for (const line of out) (code === 0 ? console.log : console.error)(line);
  // A link the diff did not touch: named apart, since the rules above read the diff alone.
  const older = links.filter((l) => !out.some((o) => o.trim() === l));
  for (const line of older) (exempt ? console.log : console.error)(line);
  process.exit(older.length > 0 && !exempt ? 1 : code);
}

const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) main();
