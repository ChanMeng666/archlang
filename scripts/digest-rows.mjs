/**
 * The lines a branch adds that the nightly secret scan is likely to read as a key: a name holding `access`, `key`,
 * `token` or the like beside 64 hex digits (card RM9.591). They are digest rows (`["examples/accessible.arch",
 * "<sha256>"]`), they were found only by the nightly run after they had been pushed, and `npm run check:quick` names
 * them before the push. It reports and never fails the gate: a row that must stay where it is needs a fingerprint
 * from the coordinator, which only exists once the commit does.
 *
 * It reads added lines only (each commit of the branch, the uncommitted changes, the untracked files), runs no
 * gitleaks and opens no connection. What it copies is the part of gitleaks' `generic-api-key` rule (8.24.3) that can
 * meet a 64-hex value; every other shape of secret stays the nightly scan's. What is exempt is read from
 * `.gitleaks.toml` and `.gitleaksignore`, never retyped here.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const RULE = "generic-api-key";
/** The rule's name, separator and opening quote, up to the value: `accessible.arch", "`. `api` is case-bound there. */
const NAME = "(?:access|auth|credential|creds|key|passw(?:or)?d|secret|token)";
const TAIL = "[ \\t\\w.-]{0,20}[\\s'\"]{0,3}(?::{1,3}=|=>|\\?=|\\|\\||[=>:,])[`'\"\\s=]{0,5}$";
const BEFORE = [new RegExp(NAME + TAIL, "i"), new RegExp(`(?:[Aa]pi|API)${TAIL}`)];
/** How far back a match can reach: the name's 50 leading characters, the name, 20 + 3 + 3 + 5 more. */
const REACH = 100;
/** Names the rule lets through, of those a digest's key can plausibly hold (its own list, shortened: it errs to reporting). */
const LET_THROUGH =
  /access(?:ibility|or)|access[_.-]?id|random[_.-]?access|api[_.-]?(?:id|name|version)|rapid|capital|author|(?:bucket|foreign|hot|idx|natural|primary|pub(?:lic)?|schema|sequence)[_.-]?key|turkey|monkey|keying|key[_.-]?(?:alias|board|code|frame|id|length|mesh|name|pair|press(?:ed)?|ring|selector|signature|size|stone|storetype|word|up|down|left|right)|secret[_.-]?(?:length|name|size)|csrf[_.-]?token|(?:key|token)[_.-]?file|public[_.-]?token/i;
const HEX = /(?<![\w.+/-])[0-9a-f]{64}(?=[`'"\s;]|\\[nr]|$)/gi;

/** The rows of `text` (added lines, joined) that read as a key: `{ line, name, digest, whole }`, `line` 0-based. */
export function digestRows(text) {
  const out = [];
  // Where each line starts, so a table of any length is counted once.
  const starts = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
  const lineOf = (at) => {
    let lo = 0;
    for (let hi = starts.length - 1; lo < hi; ) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  for (const m of text.matchAll(HEX)) {
    const before = text.slice(Math.max(0, m.index - REACH), m.index);
    const hit = BEFORE.map((re) => re.exec(before)).find((x) => x !== null);
    if (!hit) continue;
    const lead = /[\w.-]{0,50}$/.exec(before.slice(0, hit.index))[0];
    if (LET_THROUGH.test(lead + hit[0])) continue;
    // gitleaks calls the line where the match begins the finding's line; the name can sit one line above its value.
    const at = m.index - hit[0].length - lead.length;
    const line = lineOf(at);
    const from = starts[line];
    const end = starts[lineOf(m.index) + 1];
    const quoted = /(["'`])([^"'`\n]*)\1\s*[:,=]>?\s*["'`]?$/.exec(text.slice(Math.max(from, m.index - 300), m.index));
    out.push({
      line,
      name: quoted?.[2],
      digest: m[0],
      whole: text.slice(from, end === undefined ? undefined : end - 1),
    });
  }
  return out;
}

/** The added lines of a `git … -p -U0` output, one block per hunk: `{ commit, file, start, text }`. */
export function addedBlocks(patch) {
  const out = [];
  let commit;
  let file;
  let block;
  let left = 0; // lines of the hunk still to come: content that looks like a header stays content
  let gone = 0;
  for (const l of patch.split("\n")) {
    if (left > 0 || gone > 0) {
      if (l.startsWith("-")) gone--;
      else if (l.startsWith("+")) {
        left--;
        block.lines.push(l.slice(1));
      }
      continue;
    }
    if (l.startsWith("\0")) commit = l.slice(1).trim();
    else if (l.startsWith("+++ ")) file = l.startsWith("+++ b/") ? l.slice(6).replace(/\t$/, "") : undefined;
    else {
      const h = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l);
      if (!h) continue;
      gone = Number(h[1] ?? 1);
      left = Number(h[3] ?? 1);
      block = { commit, file, start: Number(h[2]), lines: [] };
      if (left > 0 && file !== undefined) out.push(block);
    }
  }
  return out.map(({ lines, ...b }) => ({ ...b, text: lines.join("\n") }));
}

/** `.gitleaks.toml`'s one exception as a test of a path and a line; without a readable one, nothing is exempt. */
export function exemption(toml) {
  const one = (key) => new RegExp(`^${key} = \\['''([^']*)'''\\]\\r?$`, "m").exec(toml)?.[1];
  const [path, line] = [one("paths"), one("regexes")];
  if (path === undefined || line === undefined) return () => false;
  const [place, row] = [new RegExp(path), new RegExp(line)];
  return (file, text) => place.test(file) && row.test(text);
}

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};
/** Past this an untracked file is no hand-kept table. */
const MAX_UNTRACKED = 4_000_000;

/** The branch's added rows the nightly scan is likely to report: `{ file, line, name, digest, commit?, fingerprint?, standard? }`. */
export function branchDigestRows(ROOT, mergeBase) {
  const git = (...args) =>
    execFileSync("git", ["-c", "core.quotePath=false", ...args], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 29 });
  const patch = ["-p", "-U0", "--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=a/", "--dst-prefix=b/"];
  const blocks = [
    // Every commit, as the scan reads them: a row a later commit took out is still in the history. Not the
    // commits of a branch merged in (a train head): their rows are that branch's.
    ...addedBlocks(git("log", ...patch, "--first-parent", "--no-merges", "--format=%x00%H", `${mergeBase}..HEAD`)),
    ...addedBlocks(git("diff", ...patch, "HEAD")),
  ];
  for (const file of git("ls-files", "-z", "--others", "--exclude-standard").split("\0")) {
    if (file === "" || file.endsWith("/") || file.startsWith(".claude/worktrees/")) continue;
    const size = statSync(join(ROOT, file), { throwIfNoEntry: false });
    if (size?.isFile() && size.size <= MAX_UNTRACKED) blocks.push({ file, start: 1, text: read(join(ROOT, file)) });
  }
  const exempt = exemption(read(join(ROOT, ".gitleaks.toml")));
  const named = new Set(
    read(join(ROOT, ".gitleaksignore"))
      .split("\n")
      .map((l) => l.trim()),
  );
  const out = [];
  for (const { commit, file, start, text } of blocks)
    for (const { line, name, digest, whole } of digestRows(text)) {
      if (exempt(file, `\n${whole}`)) continue;
      const row = { file, line: start + line, name, digest };
      const standard = `["${name}", "${digest}"],`;
      if (name !== undefined && exempt("test/x.ts", standard)) row.standard = true;
      if (commit) {
        row.commit = commit;
        row.fingerprint = `${commit}:${file}:${RULE}:${row.line}`;
        if (named.has(row.fingerprint)) continue;
      }
      out.push(row);
    }
  return out;
}

/** Rows named one by one; the rest are counted. */
const SHOWN = 20;

/** What the gate prints for `rows`, or undefined for none. A digest is cut to its first eight digits. */
export function digestRowReport(rows) {
  if (rows.length === 0) return undefined;
  const cut = (s) => (s.length > 80 ? `${s.slice(0, 80)}…` : s);
  const one = (r) =>
    `  - ${r.file}:${r.line} ${r.name === undefined ? "a name" : `"${cut(r.name)}"`}` +
    (r.commit ? ` (in commit ${r.commit.slice(0, 9)}; fingerprint ${r.fingerprint})` : " (not committed)");
  const open = rows.filter((r) => !r.commit);
  const std = open.find((r) => r.standard);
  const lines = [
    // First, since nothing here can tell a digest from a key: what follows is for a digest alone.
    "check:quick: If it is not the digest of a public artifact, do not commit it: delete it. One already pushed must be " +
      "revoked and issued again.",
    `  ${rows.length} added line${rows.length === 1 ? "" : "s"} the nightly secret scan is likely to report as a key ` +
      "(a name with `access`, `key`, `token` or the like beside 64 hex digits):",
    ...rows.slice(0, SHOWN).map(one),
  ];
  if (rows.length > SHOWN) lines.push(`  … and ${rows.length - SHOWN} more`);
  if (std)
    lines.push(
      "  For a digest not yet committed: put the row in a file directly under test/ (test/<name>.ts), alone on its line, with no comment " +
        `after it: \`["${cut(std.name)}", "<64 lowercase hex>"],\`. \`.gitleaks.toml\` lets that one form through.`,
    );
  if (open.some((r) => !r.standard))
    lines.push(
      "  For a digest whose name does not begin with `access`, no form passes: key the row by another name, or commit it and " +
        "ask for its fingerprint (the next run prints it).",
    );
  if (rows.some((r) => r.commit))
    lines.push(
      "  A committed line stays in the history whatever a later commit does. Not pushed yet: amend the commit. For a digest " +
        "that is pushed, or whose table must stay where it is: give the coordinator the fingerprint above for `.gitleaksignore`.",
    );
  lines.push("  This does not fail the gate; the nightly run is likely to, once the line is pushed.");
  return lines.join("\n");
}
