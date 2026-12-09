// The red-main gate, run by `local-gate.mjs` (PreToolUse, Bash | PowerShell) in its own process: no
// `gh pr merge` into this repository while `main` is red (`scripts/main-red.mjs` defines red). A merge
// that IS the fix ends its command line with the comment `#fixes-red-main` (a comment in both shells).
// Only a command that runs `gh pr merge` pays for the check: up to two `git remote` reads (2 s cap each)
// and one `gh api` call (`GH_TIMEOUT_MS`); every other command leaves at a text test.
// Fails open: no `gh`, no auth, a rate limit, a timeout or an odd answer lets the merge through with
// one warning line on stderr.
// Read: `gh pr merge` as a simple command (after `X=1`, `env`, `timeout <n>`, …; flags such as `-R` may
// stand between `gh`, `pr` and `merge`) or inside a command another one runs (`bash -c '…'`,
// `pwsh -Command '…'`: `launched` of local-gate.mjs); heredoc bodies are data. Its repository is the
// `-R`/`--repo` value or a PR URL's, else that of a leading `cd`/`Set-Location`, else the cwd's.
// NOT read: `gh api …/merge`, and command text built at run time.
// Accepted misses (fail open): a `GH_REPO=…` prefix, `cd "$VAR" && …`, a fork clone's `upstream` remote.
import { execFileSync } from "node:child_process";
import { basename, resolve } from "node:path";
import { FIXES_TOKEN, readMainState, redMessage } from "../../scripts/main-red.mjs";
import { dropHeredocs, launched, shellCommands } from "./local-gate.mjs";

/** The cheap first test (three linear searches): no match, no parse and no spawn. */
const maybe = (c) => /\bgh\b/i.test(c) && /\bpr\b/.test(c) && /\bmerge\b/.test(c);
/** Words that may stand before `gh` in its simple command: `X=1`, a prefix command and its options. */
const PREFIX_WORD = /^(?:[A-Za-z_]\w*=.*|env|time|nohup|command|exec|timeout|\d+(?:\.\d+)?[smhd]?|-\S+)$/;
const LEAD_DIR =
  /^\s*(?:cd|Set-Location|sl|Push-Location|pushd)\s+(?:-(?:Literal)?Path\s+)?(["']?)([^"'&;|\r\n]+?)\1\s*(?:&&|;)/i;
/** The fix declared: the token as the command's last word, a trailing comment. */
const DECLARED = new RegExp(`(?:^|\\s)${FIXES_TOKEN}$`);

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
  const text0 = dropHeredocs(command);
  if (!maybe(text0)) return [];
  const out = [];
  for (const text of [text0, ...launched(text0).map((b) => b.body)]) {
    for (const { words } of shellCommands(text)) {
      const w = words.map((x) => x.text);
      let j = 0;
      while (j < w.length && PREFIX_WORD.test(w[j])) j++;
      if (!/^gh(?:\.exe)?$/i.test(basename((w[j] ?? "").replace(/\\/g, "/")))) continue;
      let repo = null;
      let url = null;
      /** Reads the flag at `w[j]` (and a `-R`/`--repo` value), moving past it; false for a non-flag. */
      const flag = () => {
        const a = w[j] ?? "";
        if (!a.startsWith("-")) return false;
        const m = /^(?:-R|--repo)(?:=(.*))?$/.exec(a) ?? /^-R(.+)$/.exec(a);
        if (m) repo = ownerName(m[1] ?? w[++j] ?? "");
        j++;
        return true;
      };
      j++;
      while (flag());
      if (w[j++] !== "pr") continue;
      while (flag());
      if (w[j++] !== "merge") continue;
      while (j < w.length) {
        if (flag()) continue;
        if (/^https?:\/\/[^/]+\/[^/]+\/[^/]+\/pull\/\d+/.test(w[j])) url ??= ownerName(w[j]);
        j++;
      }
      out.push({ repo: repo ?? url });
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
  if (merges.length === 0 || DECLARED.test(command.trimEnd())) return null;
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
  return v.red ? redMessage(v, `the comment \`${FIXES_TOKEN}\` at the end of the command line`) : null;
}

/** The hook's exit code for this input (2 blocks), its messages on stderr. Never throws. */
export function redMainHook(input, hookRepo) {
  const warn = (l) => process.stderr.write(`red-main-gate.mjs: ${l}\n`);
  let reason = null;
  try {
    reason = gate(input, { hookRepo, warn });
  } catch (e) {
    warn(`failed (${e?.message ?? e}); not blocking`);
  }
  if (!reason) return 0;
  process.stderr.write(`Blocked by .claude/hooks/red-main-gate.mjs: ${reason}.\n`);
  return 2;
}
