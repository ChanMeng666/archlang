#!/usr/bin/env node
// PreToolUse hook (Bash | PowerShell): no `gh pr merge` into this repository while `main` is red
// (`scripts/main-red.mjs` defines red). A merge that IS the fix carries the comment token
// `#fixes-red-main`, a comment in both shells. Only a command that runs `gh pr merge` pays for the
// check (one `gh api` call, at most `GH_TIMEOUT_MS`); every other command leaves at a text test.
// Fails open: no `gh`, no auth, a rate limit, a timeout or an odd answer lets the merge through with
// one warning line on stderr.
// Read: `gh pr merge` as a simple command (after `X=1`, `env`, `timeout <n>`, …) or inside a command
// another one runs (`bash -c '…'`, `pwsh -Command '…'`: `launched` of local-gate.mjs). Its repository is
// the `-R`/`--repo` value or a PR URL's, else that of a leading `cd`/`Set-Location`, else the cwd's.
// NOT read: `gh api …/merge`, and command text built at run time.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FIXES_TOKEN, readMainState, redMessage } from "../../scripts/main-red.mjs";
import { launched, shellCommands } from "./local-gate.mjs";

/** The cheap first test: no match, no parse and no spawn. */
const MAYBE = /\bgh(?:\.exe)?["']?\s+pr\s+merge\b/i;
/** Words that may stand before `gh` in its simple command: `X=1`, a prefix command and its options. */
const PREFIX_WORD = /^(?:[A-Za-z_]\w*=.*|env|time|nohup|command|exec|timeout|\d+(?:\.\d+)?[smhd]?|-\S+)$/;
const LEAD_DIR =
  /^\s*(?:cd|Set-Location|sl|Push-Location|pushd)\s+(?:-(?:Literal)?Path\s+)?(["']?)([^"'&;|\r\n]+?)\1\s*(?:&&|;)/i;

/** `owner/name` (lower case) of a `-R` value or a GitHub URL: its last two path segments. */
const ownerName = (s) => {
  const parts = String(s)
    .replace(/^https?:\/\//, "")
    .replace(/\.git$/, "")
    .split("/")
    .filter(Boolean);
  const pull = parts.indexOf("pull");
  const [owner, name] = pull >= 2 ? parts.slice(pull - 2, pull) : parts.slice(-2);
  return owner && name ? `${owner}/${name}`.toLowerCase() : null;
};

/**
 * Every `gh pr merge` that `command` runs, each `{ repo }`: the repository it names (`-R`/`--repo`, or a
 * PR URL), lower case, else null (the repository of the directory it runs in).
 */
export function prMerges(command) {
  if (!MAYBE.test(command)) return [];
  const out = [];
  for (const text of [command, ...launched(command).map((b) => b.body)]) {
    for (const { words } of shellCommands(text)) {
      const w = words.map((x) => x.text);
      let i = 0;
      while (i < w.length && PREFIX_WORD.test(w[i])) i++;
      if (
        !/^gh(?:\.exe)?$/i.test(basename((w[i] ?? "").replace(/\\/g, "/"))) ||
        w[i + 1] !== "pr" ||
        w[i + 2] !== "merge"
      )
        continue;
      let repo = null;
      const args = w.slice(i + 3);
      for (let j = 0; j < args.length; j++) {
        const a = args[j];
        if (a === "-R" || a === "--repo") repo = ownerName(args[++j] ?? "");
        else if (/^--repo=|^-R./.test(a)) repo = ownerName(a.replace(/^--repo=|^-R/, ""));
        else if (/^https?:\/\/[^/]+\/[^/]+\/[^/]+\/pull\/\d+/.test(a)) repo ??= ownerName(a);
      }
      out.push({ repo });
    }
  }
  return out;
}

/** `owner/name` (lower case) of `dir`'s `origin` remote, or null. */
function originOf(dir) {
  try {
    const url = execFileSync("git", ["-C", dir, "remote", "get-url", "origin"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 2000,
    }).trim();
    return ownerName(url.replace(/^[^@/]+@([^:]+):/, "$1/"));
  } catch {
    return null;
  }
}

/**
 * The block message for this hook input, or null to let it run. `opts`: `hookRepo`, `readState(repo)`
 * (default `readMainState`), `warn(line)`.
 */
export function gate(input, { hookRepo, readState = (repo) => readMainState(repo, { cwd: hookRepo }), warn }) {
  const command = String(input?.tool_input?.command ?? "");
  const merges = prMerges(command);
  if (merges.length === 0 || command.includes(FIXES_TOKEN)) return null;
  const repo = originOf(hookRepo);
  if (!repo) {
    warn("cannot read this repository's origin; not checking main");
    return null;
  }
  const cwd = input?.cwd || process.cwd();
  const lead = LEAD_DIR.exec(command)?.[2];
  const here = merges.some((m) => (m.repo ?? originOf(lead ? resolve(cwd, lead.trim()) : cwd)) === repo);
  if (!here) return null;
  const v = readState(repo);
  if (v.red === null) warn(`could not tell whether main is red (${v.why}); not blocking`);
  return v.red ? redMessage(v, `the comment token \`${FIXES_TOKEN}\` at the end of the command`) : null;
}

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return;
  }
  const warn = (l) => process.stderr.write(`red-main-gate.mjs: ${l}\n`);
  const hookRepo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
  let reason = null;
  try {
    reason = gate(input, { hookRepo, warn });
  } catch (e) {
    warn(`failed (${e?.message ?? e}); not blocking`);
  }
  if (!reason) return;
  process.stderr.write(`Blocked by .claude/hooks/red-main-gate.mjs: ${reason}.\n`);
  process.exitCode = 2;
}

// Compare real paths: started through a junction or symlink, argv[1] keeps the link path.
const isEntry = (() => {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
})();
if (isEntry) main();
