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
 *   - added Markdown links must be absolute outside code. The release copies this text verbatim.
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
 *
 * CI runs it on every pull request with base `HEAD^1`: the checkout is the PR's merge commit, whose
 * first parent is the base branch's tip, so the diff is exactly what merging the PR adds.
 */
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const UNRELEASED = /^## \[Unreleased\]/i;
const RELEASE_HEADING = /^## \[\d+\.\d+\.\d+\]/;

// A backtick run closes only a run of the same length. Leave unmatched runs literal.
// Mask spans across paragraph lines without changing their line numbers.
function maskCode(text) {
  const ticks = [...text.matchAll(/\\.|`+/g)].filter((m) => m[0][0] === "`");
  const next = new Map();
  const ends = [];
  for (let i = ticks.length - 1; i >= 0; i--) {
    const width = ticks[i][0].length;
    ends[i] = next.get(width);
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

// Resolve from the file in the checkout, including a package's own CHANGELOG.
// The Release has no directory from which to resolve a Markdown destination.
function absoluteExample(target, file) {
  const repo = "https://github.com/ChanMeng666/archlang";
  if (target.length > 512) return `${repo}/blob/main/docs/testing.md`;
  if (target.startsWith("//")) return `https:${target}`;
  const path = target.replaceAll("\\", "/").trim().replaceAll(/^\/+/g, "/");
  const url = new URL(path, new URL(file, "https://github.com/"));
  const kind = url.pathname.endsWith("/") ? "tree" : "blob";
  return `${repo}/${kind}/main${url.pathname}${url.search}${url.hash}`;
}

/** The first relative Markdown link, image or reference definition on a prose line. */
function relativeLink(text) {
  const definition = /^ {0,3}\[[^\]\n]+\]:[ \t]*(?:<([^<>]*)>|([^\s<>]+))/.exec(text);
  const absolute = /^[a-z][a-z\d+.-]*:/i;
  if (definition) {
    const dest = definition[1] ?? definition[2];
    if (!absolute.test(dest)) return dest;
  }
  // Consume leading whitespace just once. Keep the optional title out of the URL.
  const token = /\\.|\[|\](\([ \t]*)?/g;
  const destination = /<([^<>]*)>|((?:\\.|[^\s()<>\\]|\([^()\s]*\))+)/y;
  const close = /[ \t]*(?:(?:"[^"]*"|'[^']*'|\([^()]*\))[ \t]*)?\)/y;
  let depth = 0;
  for (let m = token.exec(text); m; m = token.exec(text)) {
    if (m[0] === "[") depth++;
    if (m[0][0] !== "]" || !depth) continue;
    depth--;
    if (!m[1]) continue;
    if (text[token.lastIndex] === ")") return "";
    destination.lastIndex = token.lastIndex;
    const match = destination.exec(text);
    if (!match) continue;
    close.lastIndex = destination.lastIndex;
    if (!close.test(text)) continue;
    const dest = match[1] ?? match[2];
    if (!absolute.test(dest)) return dest;
    token.lastIndex = close.lastIndex;
  }
}

/** Context can open or close a code block. Only added prose can produce a finding. */
function checkLinks(rows, file, violations) {
  let fence;
  let paragraph = [];
  const flush = () => {
    if (paragraph.some((row) => row.added)) {
      const lines = maskCode(paragraph.map((row) => row.text).join("\n")).split("\n");
      for (const [i, row] of paragraph.entries()) {
        if (!row.added) continue;
        const dest = relativeLink(lines[i]);
        if (dest !== undefined) {
          violations.push(
            `${file}:${row.number}: relative link in GitHub Release notes. Use an absolute URL such as ${absoluteExample(dest, file)}`,
          );
        }
      }
    }
    paragraph = [];
  };
  for (const row of rows) {
    const { text } = row;
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text);
    if (fence) {
      if (marker?.[1].startsWith(fence) && !marker[2].trim()) fence = undefined;
      continue;
    }
    if (marker && (marker[1][0] === "~" || !marker[2].includes("`"))) {
      flush();
      fence = marker[1];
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
  const violations = [];
  const rows = [];
  let release = false;
  let newHeading = null;
  let newHeadingAdded = false;
  let oldHeading = null;
  let newLine = 0;
  let oldLine = 0;
  let inHunk = false;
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
    if (mark === "+" || mark === " ") rows.push({ number: newLine + 1, text, added: mark === "+" });
    if (mark === "+") {
      newLine++;
      if (text.startsWith("## ")) {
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
      if (text.startsWith("## ")) oldHeading = text;
      if (oldHeading === null || !UNRELEASED.test(oldHeading)) {
        violations.push(`${file} (base):${oldLine}: deleted ${where(oldHeading)}: ${text}`);
      }
    } else if (mark === " ") {
      newLine++;
      oldLine++;
      if (text.startsWith("## ")) {
        newHeading = text;
        newHeadingAdded = false;
        oldHeading = text;
      }
    }
  }
  checkLinks(rows, file, violations);
  return { release, violations };
}

/** The exit code and the lines to print for a diff; `exempt` (the PR label) turns a refusal into notices. */
export function changelogVerdict(diff, { exempt = false, file = "CHANGELOG.md" } = {}) {
  if (diff.trim() === "") return { code: 0, out: [`check-changelog-unreleased: ${file} unchanged.`] };
  const { release, violations } = checkChangelogDiff(diff, file);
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
    out: [
      `CHANGELOG check failed (${kind}). Use absolute links and put new entries under \`## [Unreleased]\`.`,
      "Label a deliberate edit of released history `changelog-exempt` and re-run the job.",
      ...violations.map((v) => `  ${v}`),
    ],
  };
}

function main() {
  const args = process.argv.slice(2);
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
  process.exit(code);
}

const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) main();
