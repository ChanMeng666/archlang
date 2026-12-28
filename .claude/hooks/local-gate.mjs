#!/usr/bin/env node
// PreToolUse hook (Bash | PowerShell): the local gate is `check:quick` (+ `docs:build`).
// Heavy suites are CI's. A local exception under docs/agents/cloud.md carries the
// comment token `#allow-local-heavy` with a reason; it is a comment in both shells.
// The gate covers THIS repository only: a command that runs in another repository (a leading
// `cd`, `Set-Location` or `pushd`, `npm --prefix` or `npm -C`) is that repository's business.
// A heavy call is read where it runs: bare, or in quoted text another command runs (`launched`):
// `bash -c '…'` (and `sh`, `zsh`, options before `-c`), `pwsh`/`powershell -Command`/`-CommandWithArgs`,
// `cmd /c "…"`, `Invoke-Expression '…'`, `npx -c '…'`, also after `$x =`, `X=1` or a prefix command
// (`timeout 900`, `env`, `time`, `nohup`, `xargs`); and a quoted argument that starts with a heavy
// call, handed to a script run by path (`& x.ps1 -Cmd 'npx vitest run'`, `bash x.sh "npm test"`) or
// after a launcher's command (`cmd /c "echo a" "npm test"`).
// NOT read, so not blocked: what a script file does with its arguments or runs of its own, a command
// a shell reads from stdin (`… | bash`, `bash <<< '…'`, `pwsh -Command -`), `Start-Process`,
// `node -e "execSync(…)"`, `-EncodedCommand`, a quoted script name (`npm run "e2e"`), `npm t`, `env -S '…'`, a git `!` alias, and command text built at
// run time (`iex $c`, `iex ("npx " + …)`, `[scriptblock]::Create(…)`). Those routes are closed by the
// executor briefs alone: a blocked call is never routed through a wrapper.
//
// It also runs for Edit | Write | MultiEdit | NotebookEdit, and holds `RULES`: the recurring
// mistakes it refuses outright, whatever `#allow-local-heavy` says (see `RULES` below). Last, in the
// same process, a Bash | PowerShell call that may run `gh pr merge` passes through `red-main-gate.mjs`
// (no merge onto a red `main`), loaded only then and failing open (`redMainExit`).
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Words of one command: no pattern below crosses a newline or a separator (join continued lines first).
const GAP = String.raw`[^\S\n]+`;
const WORD = String.raw`[^\s;&|]`;
/** npm's options that take the next word as their value, those a command here is likely to carry. */
const VALUED =
  "(?:--prefix|-C|-w|--(?:workspace|loglevel|registry|cache|userconfig|globalconfig|script-shell|node-options|include|omit))";
/**
 * npm's options where npm takes them, before `run` and before the script's name: a {@link VALUED} one with its
 * value (or `=value`), any other as one word (`-ws`, `--silent`, `--if-present`), then a `--`. At most 20: a
 * pattern without a bound reads a long command once per `npm` in it.
 */
const OPTS =
  `(?:${VALUED}(?:=|${GAP})${WORD}+${GAP}|(?!${VALUED}[=\\s])--?\\w[\\w-]*(?:=${WORD}*)?${GAP}){0,20}` +
  `(?:--${GAP})?`;
/**
 * `npm [options] run [options] ` and its aliases, up to the script's name. Before `run` any option may take
 * the next word as its value; after it only the {@link VALUED} ones, since the next word is the script.
 */
const NPM_RUN =
  `\\bnpm(?:\\.cmd)?${GAP}(?:-${WORD}+${GAP}(?:[^-\\s;&|]${WORD}*${GAP})?){0,20}` +
  `(?:run(?:-script)?|rum|urn)${GAP}${OPTS}`;

/** Exported for `test/agent-docs-gate.test.ts`, which holds the agent docs to the same rows. */
export const HEAVY = [
  [/(?:^|[;&|(]|\bnpx|\bpnpm|\byarn|\bbunx|\.bin[\\/])\s*vitest\b/, "vitest"],
  [new RegExp(`(?:\\bnpm(?:\\.cmd)?${GAP}${OPTS}|${NPM_RUN})test\\b`), "npm test"],
  [new RegExp(String.raw`${NPM_RUN}check(?![\w:-])`), "npm run check"],
  [/\bcheck:drift\b/, "check:drift (check:quick runs it)"],
  [/\btypecheck:all\b/, "typecheck:all"],
  [/\bcheck:3d\b/, "check:3d"],
  [new RegExp(String.raw`${NPM_RUN}(?:e2e|bench)\b|\bplaywright\s+test\b`), "e2e / bench"],
  // The 3D package's suite started without npm (its `e2e` script is `tsx …/e2e.ts`): tsx where a command
  // starts, then the file. `runs` reads tsx behind npx's options, a prefix command, a path or `node --import`.
  [
    new RegExp(
      `(?:^|[;&|({\\n])[^\\S\\n]*(?:npx${GAP})?tsx(?:\\.cmd)?(?:${GAP}${WORD}+){0,20}?(?:${GAP}|[\\\\/])e2e\\.ts\\b`,
    ),
    "e2e / bench",
  ],
];

/** Git Bash writes `/d/x`; Node on Windows wants `D:/x`. */
export function nativePath(p) {
  const m = /^\/([a-zA-Z])(\/.*)?$/.exec(p);
  return process.platform === "win32" && m ? `${m[1].toUpperCase()}:${m[2] ?? "/"}` : p;
}

const DIR_CHANGE = /(?:^|&&|;|\|\||\||\()\s*(?:cd|chdir|Set-Location|sl|Push-Location|pushd|Pop-Location|popd)\b/gi;

/**
 * The folders npm's `-C` (short for `--prefix`) names in `command`: only an `npm` call's own, before a `--`
 * (what follows is the script's), so never `git -C`.
 */
function npmDirs(command) {
  const out = [];
  if (!/-C/.test(command)) return out;
  for (const { words } of shellCommands(dropHeredocs(command))) {
    const at = words.findIndex((w) => commandName(w.text) === "npm");
    for (let i = at + 1; at >= 0 && i < words.length && words[i].text !== "--"; i++) {
      if (words[i].text === "-C") out.push(words[++i]?.text ?? "");
      else if (words[i].text.startsWith("-C=")) out.push(words[i].text.slice(3));
    }
  }
  return out;
}

/**
 * The directory a command runs in: its leading `cd`/`Set-Location`/`sl`/`Push-Location`/`pushd`,
 * else `npm --prefix` or `npm -C`, else cwd. Null when that cannot be told from the text: more than one
 * directory change, `||` before the heavy call, a `cd` together with `--prefix`, or more than one
 * `--prefix` (`-C` counts as one). Counting reads `bare` (quotes stripped), so a commit message never counts;
 * `heavyAt` is where the heavy call starts in `bare`; without `npm`, npm's folder options are not read.
 */
function targetDir(command, cwd, bare = command, heavyAt = Number.POSITIVE_INFINITY, npm = true) {
  const lead =
    /^\s*(?:cd|Set-Location|sl|Push-Location|pushd)\s+(?:-(?:Literal)?Path\s+)?(["']?)([^"'&;|\r\n]+?)\1\s*(?:&&|;|$)/i.exec(
      command,
    );
  const prefixes = npm ? [...bare.matchAll(/--prefix[=\s]+(\S+)/g)] : [];
  const shorts = npm ? npmDirs(command) : [];
  const moves = prefixes.length + shorts.length;
  const changes = bare.match(DIR_CHANGE)?.length ?? 0;
  const orAt = bare.indexOf("||");
  const orFirst = orAt !== -1 && orAt < heavyAt;
  if (changes > 1 || orFirst || moves > 1 || (changes > 0 && moves > 0)) return null;
  if (changes === 1 && !lead) return null;
  // `--prefix` moves only the npm call that carries it, so it decides only a single-call command.
  if (moves === 1 && (bare.match(/\b(?:npm|npx|vitest|tsx|node)\b/g)?.length ?? 0) > 1) return null;
  const prefixRaw = prefixes.length === 1 ? /--prefix[=\s]+(["']?)([^"'\s&;|]+)\1/.exec(command)?.[2] : shorts[0];
  const raw = lead?.[2] ?? prefixRaw;
  return raw ? resolve(cwd, nativePath(raw.trim())) : cwd;
}

/** The git common dir (shared by a repository's checkout and all its worktrees), or null. */
function repoId(dir) {
  try {
    const out = execFileSync("git", ["-C", dir, "rev-parse", "--path-format=absolute", "--git-common-dir"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return resolve(out.trim()).toLowerCase();
  } catch {
    return null;
  }
}

/** Heredoc bodies are data, not commands. */
export const dropHeredocs = (command) => command.replace(/<<-?\s*['"]?\w+['"]?[\s\S]*$/, "");
/** A quoted string: double quotes (a backslash escapes) or single. */
const QUOTED = /"(?:\\.|[^"\\])*"|\$'(?:\\[\s\S]|[^'\\])*'|'[^']*'/g;

/** The closing quote of Bash's $'...' (an escaped apostrophe is data). */
function ansiEnd(text, start) {
  for (let i = start + 2; i < text.length; i++) {
    if (text[i] === "\\") i++;
    else if (text[i] === "'") return i;
  }
  return -1;
}

/**
 * For `text`, read left to right: where the PowerShell here-string opened at `i` (`@"` or `@'`
 * ending its line, at the start of a token: after the text's start, whitespace, `=`, `(`, `,`, `;`,
 * `|` or `&`) closes, the index just past its `"@`/`'@` (which starts a line); -1 when `i` opens none
 * or it never closes. So `echo '@'` opens none: its `@'` is inside a quoted string. Each search is
 * remembered, so a text of many unclosed openers is read once, not once per opener.
 */
function hereStrings(text) {
  const next = { '"': -2, "'": -2 }; // the last closer found for each quote; -1: none is left
  return (i) => {
    const q = text[i + 1];
    if (text[i] !== "@" || (q !== '"' && q !== "'")) return -1;
    if (i > 0 && !/[\s=(,;|&]/.test(text[i - 1])) return -1;
    const eol = text[i + 2] === "\r" ? i + 3 : i + 2;
    if (text[eol] !== "\n") return -1;
    if (next[q] !== -1 && next[q] < eol) next[q] = text.indexOf(`\n${q}@`, eol);
    return next[q] < 0 ? -1 : next[q] + 3;
  };
}

/** `command` with each PowerShell here-string replaced by `""`: its text is data. */
function dropHereStrings(command) {
  let out = "";
  let from = 0;
  const hereStringEnd = hereStrings(command);
  for (let i = command.indexOf("@"); i >= 0; i = command.indexOf("@", i + 1)) {
    const end = hereStringEnd(i);
    if (end < 0) continue;
    out += `${command.slice(from, i)}""`;
    from = end;
    i = end - 1;
  }
  return out + command.slice(from);
}

/** An escaped newline vanishes, including in the middle of a word. Do this
 * before the cheap prefilters and the launcher split, so they see the same
 * command. Replace PowerShell block comments with whitespace in the same
 * pass, so their quotes cannot affect this scan or any later reader.
 * Null means the boundary is unclear. A launcher reads its script afresh. */
function joinLines(text, shell, { onBlock, blocks = shell === "PowerShell" && text.includes("<#") } = {}) {
  // A continuation preserves the preceding token. Only a confirmed block
  // supplies a new boundary, even though both advance the slice start.
  let boundary = true;
  let canMask = true;
  if (!blocks && !/[\\`]\r?\n/.test(text)) return text;
  let from = 0;
  let out = "";
  let quote = "";
  const hereStringEnd = hereStrings(text);
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const start = boundary;
    if (blocks) {
      boundary = /[\s;&|(){}]/.test(c);
      // A multiline quote can make a line comment look like code.
      if (quote && c === "\n") canMask = false;
    }
    if (blocks && !quote && c === "<" && text[i + 1] === "#") {
      // In a bare argument '<' can be literal. Never hide a command by
      // guessing where an embedded or nested comment starts or ends.
      if (!start) {
        // A comma separates array entries but can belong to a native
        // argument. Read both ways without masking any more commands.
        if (text[i - 1] !== ",") return null;
        canMask = false;
      }
      const end = text.indexOf("#>", i + 2);
      if (end < 0 || text.slice(i + 2, end).includes("<#")) return null;
      if (canMask) onBlock?.(i, end + 2);
      boundary = true;
      out += text.slice(from, i) + " ";
      i = end + 1;
      from = i + 1;
    } else if (!quote && c === "@" && shell !== "Bash") {
      const end = hereStringEnd(i);
      if (end >= 0) i = end - 1;
    } else if (!quote && c === "$" && text[i + 1] === "'" && shell === "Bash") {
      const end = ansiEnd(text, i);
      if (end < 0) break;
      i = end;
    } else if (c === quote) quote = "";
    else if (quote === "'") continue;
    else if ((c === "\\" && shell !== "PowerShell") || (c === "`" && shell !== "Bash")) {
      const end = text[i + 1] === "\r" ? i + 2 : i + 1;
      if (text[end] === "\n") {
        boundary = start;
        out += text.slice(from, i);
        i = end;
        from = end + 1;
      } else if (blocks || c === text[i + 1] || /["']/.test(text[i + 1])) i++;
    } else if (!quote && (c === "'" || c === '"')) quote = c;
    else if (
      !quote &&
      (blocks ? c === "#" || text.startsWith("--%", i) : c === "#" && (!i || /[\s;&|()]/.test(text[i - 1])))
    ) {
      // Preserve the literal line (including --% arguments) for the normal
      // command checks. No marker here can hide a later physical line.
      const end = text.indexOf("\n", i);
      if (end < 0) break;
      boundary = true;
      i = end;
    }
  }
  return out + text.slice(from);
}

/** Invocations, not mentions: heredoc bodies dropped, every quoted string emptied. */
const bareOf = (command) => dropHereStrings(dropHeredocs(command)).replace(QUOTED, '""');

/**
 * The simple commands of `text`, best effort, each `{ at, words, orBefore }`: `at` is where its
 * first word starts, `orBefore` whether an unquoted `||` comes before it, each word `{ text, quoted }` with its quotes removed (`quoted` when any part of it was
 * quoted or escaped). It splits on unquoted `;`, `|`, `&` (not the `&` of `2>&1` or `&>`), `(`, `)`,
 * `{`, `}` and newlines; a `#` that starts a word starts a comment. Quotes: `'…'`, `$'…'`, `"…"` (a
 * backslash or backtick before `"`, `\`, `` ` `` or `$` escapes it) and PowerShell here-strings. Outside
 * quotes a backslash escapes only a space or a quote, so a Windows path keeps its backslashes. An
 * unclosed quote runs to the end as plain text.
 */
export function shellCommands(text) {
  const out = [];
  let words = [];
  let word = null;
  let at = -1;
  let or = false;
  let orBefore = false;
  const hereStringEnd = hereStrings(text);
  const add = (s, quoted, i) => {
    if (word === null) word = { text: "", quoted: false };
    if (at < 0) {
      at = i;
      orBefore = or;
    }
    word.text += s;
    word.quoted ||= quoted;
  };
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0) out.push({ at, words, orBefore });
    words = [];
    at = -1;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const here = c === "@" ? hereStringEnd(i) : -1;
    if (here >= 0) {
      add(text.slice(text.indexOf("\n", i) + 1, here - 3), true, i);
      i = here - 1;
    } else if (c === "'" || (c === "$" && text[i + 1] === "'")) {
      const from = c === "$" ? i + 2 : i + 1;
      const j = c === "$" ? ansiEnd(text, i) : text.indexOf("'", from);
      if (j < 0) {
        add(text.slice(i), false, i);
        break;
      }
      add(text.slice(from, j), true, i);
      i = j;
    } else if (c === '"') {
      let s = "";
      let j = i + 1;
      for (; j < text.length && text[j] !== '"'; j++) {
        if ((text[j] === "\\" || text[j] === "`") && '"\\`$'.includes(text[j + 1] ?? "")) j++;
        s += text[j];
      }
      if (j >= text.length) {
        add(text.slice(i), false, i);
        break;
      }
      add(s, true, i);
      i = j;
    } else if (c === "\\" && " \"'".includes(text[i + 1] ?? "x")) {
      add(text[i + 1], true, i);
      i++;
    } else if (c === "#" && word === null) {
      const j = text.indexOf("\n", i);
      if (j < 0) break;
      i = j - 1;
    } else if (c === "&" && (text[i - 1] === ">" || text[i + 1] === ">")) {
      add(c, false, i);
    } else if (";&|(){}\n".includes(c)) {
      if (c === "|" && text[i + 1] === "|") or = true;
      endCommand();
    } else if (/\s/.test(c)) {
      endWord();
    } else {
      add(c, false, i);
    }
  }
  endCommand();
  return out;
}

/** How many launchers deep `verdict` reads (`bash -c "pwsh -c '…'"` is two). */
const LAUNCH_DEPTH = 3;

/**
 * Commands that run the command after them: each name's options that take a separate value, and
 * whether a non-option word (`timeout`'s duration) comes before the command.
 */
const PREFIX = new Map([
  ["time", { values: /^-[fo]$/, lead: 0 }],
  ["nohup", { values: /^$/, lead: 0 }],
  ["exec", { values: /^-a$/, lead: 0 }],
  ["command", { values: /^$/, lead: 0 }],
  ["nice", { values: /^-n$/, lead: 0 }],
  ["sudo", { values: /^-[ugCDhpRrTU]$/, lead: 0 }],
  ["env", { values: /^-[uCS]$|^--(?:unset|chdir|split-string)$/, lead: 0 }],
  ["timeout", { values: /^-[sk]$|^--(?:signal|kill-after)$/, lead: 1 }],
  ["xargs", { values: /^-[IinPLdsEa]$/, lead: 0 }],
  ["wsl", { values: /^-[du]$|^--(?:distribution|user|cd)$/, lead: 0 }],
]);
const SH = new Set(["bash", "sh", "zsh", "dash", "ksh"]);
const PWSH = new Set(["pwsh", "powershell"]);
/**
 * PowerShell's options that take a separate value (`-ExecutionPolicy Bypass`, `-wd D:/x`), each with
 * the shortest prefix that names it alone: pwsh takes any unique prefix (`-Exec Bypass`,
 * `-WindowS Hidden`), so an option matches by prefix from that length on.
 */
const PWSH_VALUED = [
  ["executionpolicy", 2],
  ["windowstyle", 1],
  ["workingdirectory", 2],
  ["configurationname", 14],
  ["configurationfile", 14],
  ["custompipename", 2],
  ["inputformat", 3],
  ["outputformat", 1],
  ["settingsfile", 3],
  ["psconsolefile", 2],
  ["version", 1],
];
/** PowerShell's aliases for those options that are no prefix of their name. */
const PWSH_VALUED_ALIASES = new Set(["ep", "wd", "if", "of", "config", "settings"]);
/** Whether pwsh option word `a` takes the next word as its value (not when written `-Name:value`). */
const takesValue = (a) => {
  if (a.includes(":")) return false;
  const n = a.replace(/^-+/, "").toLowerCase();
  return PWSH_VALUED_ALIASES.has(n) || PWSH_VALUED.some(([name, min]) => n.length >= min && name.startsWith(n));
};
/** A script file by its name. */
const SCRIPT = /\.(?:ps1|psm1|cmd|bat|sh|bash)$/i;

/** The texts of the quoted words of `words`. */
const quotedTexts = (words) => words.filter((w) => w.quoted).map((w) => w.text);

/**
 * Whether `text` starts with a heavy call (after whitespace, or after a `;`, `&` or `|` of its own):
 * a script argument such as `-Cmd 'npx vitest run'`, as opposed to one that only mentions one
 * (`-Message 'ran npm test'`).
 */
function startsHeavy(text) {
  return lineReadings(text).some((line) => line === null || startsHeavyCommand(line));
}

// A quoted argument to a shell script may contain a literal issue reference
// such as 'Fixes <#12>'. Bash has no PowerShell block delimiters.
function startsBashCommand(text) {
  return text.includes("<#") ? startsHeavyCommand(joinLines(text, "Bash")) : startsHeavy(text);
}

function startsHeavyCommand(text) {
  const bare = bareOf(text);
  const at = Math.min(...HEAVY.map(([re]) => bare.search(re)).filter((i) => i >= 0));
  if (!Number.isFinite(at)) return false;
  const before = bare.slice(0, at).trimEnd();
  return before === "" || /[;&|(]$/.test(before) || /[;&|(]/.test(bare[at] ?? "");
}

/**
 * What a launcher handed `rest` runs: a quoted first word is a command, read whole, with each later
 * quoted word that starts with a heavy call (`cmd /c "echo a" "npm test"`). An unquoted first word
 * starts a command line written out (`cmd /c findstr /s "npx vitest" *.md`): its quoted words are
 * that command's arguments, and its bare words the bare reading of the whole command already sees.
 */
const commandOf = (rest) => (rest[0]?.quoted ? [rest[0].text, ...quotedTexts(rest.slice(1)).filter(startsHeavy)] : []);

/** The heavy suite a program and its arguments start, quoted or not: `vitest`, or `tsx` on an `e2e.ts`. */
function suiteOf(words) {
  // `npx tsx@4` names a version.
  const name = commandName((words[0]?.text ?? "").replace(/(?<=.)@[^@\\/]*$/, ""));
  if (name === "vitest") return ["vitest"];
  return name === "tsx" && words.slice(1).some((w) => commandName(w.text) === "e2e.ts") ? ["tsx e2e.ts"] : [];
}

/** Drop assignments and prefix commands before identifying the child shell. */
function launchWords(words) {
  const all = words.filter((x) => x.text !== "" || x.quoted);
  // `s` walks past the prefixes; the array is sliced once, after them.
  let s = 0;
  for (;;) {
    const first = all[s];
    if (first === undefined) return [];
    if (!first.quoted && /^\$[\w:]+$/.test(first.text) && all[s + 1]?.text === "=") s += 2;
    // `$x=bash -c '…'` assigns what `bash` prints; `X=1 bash` sets a variable for `bash`.
    else if (!first.quoted && /^\$[\w:]+=./.test(first.text))
      all[s] = { text: first.text.slice(first.text.indexOf("=") + 1), quoted: false };
    else if (!first.quoted && /^(?:\$[\w:]+|[A-Za-z_]\w*)=/.test(first.text)) s += 1;
    else if (!first.quoted && first.text === ".") s += 1;
    else if (!first.quoted && PREFIX.has(commandName(first.text))) {
      const { values, lead } = PREFIX.get(commandName(first.text));
      let i = s + 1;
      for (; i < all.length && !all[i].quoted && /^-/.test(all[i].text); i++) if (values.test(all[i].text)) i++;
      if (commandName(first.text) === "env") while (i < all.length && /^[A-Za-z_]\w*=/.test(all[i].text)) i++;
      s = i + lead;
    } else break;
  }
  return all.slice(s);
}

/**
 * What one simple command runs that the hook must read, as command texts: `[]` for an ordinary
 * command. After `$x =`, `X=1`, `.` and the prefix commands in `PREFIX`:
 * - a shell with a `-c` option (`bash -o pipefail -c '…'`): its command word, and its quoted
 *   arguments that start with a heavy call; without `-c`, a script (`bash x.sh "npx vitest"`): those
 *   arguments;
 * - `pwsh`/`powershell` after `-Command` (any prefix down to `-c`), `-CommandWithArgs`/`-cwa` or a
 *   `powershell` positional, `cmd /c` or `/k`, and `Invoke-Expression`/`iex`: what `commandOf` reads;
 *   `pwsh`/`powershell` after `-File` or a `pwsh` positional (a script): the quoted arguments that
 *   start with a heavy call;
 * - `npx -c`/`npm exec -c` (`--call`): its command; `npx`, `npm exec`, `pnpm exec`/`dlx`, `yarn
 *   exec`/`dlx` or `bunx` naming `vitest` or `tsx … e2e.ts` past their options, a bare `tsx`, and
 *   `node --import tsx`: `suiteOf`;
 * - a script by its name (`x.ps1`, `./x.sh`, `x.cmd`): its quoted arguments that start with a heavy call.
 */
function runs(w, name) {
  const head = w[0];
  if (!head) return [];
  const args = w.slice(1);
  if (SH.has(name)) {
    let i = 0;
    let c = false;
    for (; i < args.length && !args[i].quoted && /^[-+]./.test(args[i].text); i++) {
      const a = args[i].text;
      if (a === "--") {
        i++;
        break;
      }
      if (/^[-+][oO]$|^--(?:rcfile|init-file)$/.test(a)) i++;
      else if (/^-[A-Za-z]*c[A-Za-z]*$/.test(a)) c = true;
    }
    const rest = args.slice(i);
    const extra = quotedTexts(rest.slice(1)).filter(startsBashCommand);
    return c && rest.length > 0 ? [rest[0].text, ...extra] : extra;
  }
  if (PWSH.has(name)) {
    for (let i = 0; i < args.length; i++) {
      const a = args[i].text;
      if (args[i].quoted || !a.startsWith("-")) {
        // The positional parameter: a command for `powershell`, a script file for `pwsh`.
        return name === "powershell" ? commandOf(args.slice(i)) : quotedTexts(args.slice(i + 1)).filter(startsHeavy);
      }
      if (/^-(?:c|co|com|comm|comma|comman|command|cwa|commandwithargs)$/i.test(a)) return commandOf(args.slice(i + 1));
      if (/^-(?:f|fi|fil|file)$/i.test(a)) return quotedTexts(args.slice(i + 2)).filter(startsHeavy);
      if (/^-(?:e|ec|en|enc|enco|encod|encode|encoded|encodedc\w*)$/i.test(a)) return []; // base64: not read
      if (takesValue(a)) i++;
    }
    return [];
  }
  if (name === "cmd") {
    // The `/c` or `/k` switch, also after glued switches (`/d/c`).
    const sw = /^(?:\/[a-z](?::[^/\s]*)?)*?\/[ck]/i;
    const at = args.findIndex((x) => sw.test(x.text));
    if (at < 0) return [];
    // `/c"npx vitest"` glues the switch to its command.
    const glued = args[at].text.replace(sw, "");
    if (args[at].quoted) return [glued, ...quotedTexts(args.slice(at + 1)).filter(startsHeavy)];
    return commandOf(args.slice(at + 1));
  }
  if (name === "iex" || name === "invoke-expression")
    return commandOf(!args[0]?.quoted && /^-c/i.test(args[0]?.text ?? "") ? args.slice(1) : args);
  const runner = name === "npm" || name === "pnpm" || name === "yarn" ? args[0]?.text : "";
  if (name === "npx" || name === "bunx" || (runner && /^(?:exec|x|dlx)$/.test(runner))) {
    const opts = name === "npx" || name === "bunx" ? args : args.slice(1);
    for (let i = 0; i < opts.length; i++) {
      const a = opts[i].text;
      if (/^(?:-c|--call)$/.test(a)) return [opts[i + 1]?.text ?? ""];
      if (/^--call=/.test(a)) return [a.slice("--call=".length)];
      if (a === "--") return suiteOf(opts.slice(i + 1));
      if (/^(?:-p|--package)$/.test(a)) i++;
      else if (!a.startsWith("-")) return suiteOf(opts.slice(i));
    }
    return [];
  }
  if (name === "tsx") return suiteOf(w);
  // `node --import tsx …/e2e.ts` (also `--import=tsx`, `--require tsx/cjs`).
  if (name === "node") {
    const at = args.findIndex((x) => /^(?:(?:--import|--require|--loader)=)?tsx(?:\/\w+)?$/.test(x.text));
    return at < 0 ? [] : suiteOf([{ text: "tsx" }, ...args.slice(at + 1)]);
  }
  if (SCRIPT.test(head.text))
    return quotedTexts(args).filter(/\.(?:sh|bash)$/i.test(head.text) ? startsBashCommand : startsHeavy);
  return [];
}

/**
 * The commands `command`'s simple commands run that a bare reading does not see (`runs`), each
 * `{ at, body, orBefore, shell }`: `body` the texts joined by `;`, `at` where its simple command starts
 * in `command`, `orBefore` whether an unquoted `||` comes before it.
 * Not read, so never blocked here: a command a shell reads from stdin (`… | bash`, `bash <<< '…'`,
 * `pwsh -Command -`), `Start-Process`, `node -e "execSync(…)"`, `-EncodedCommand`, `env -S '…'`, a git
 * `!` alias, and command text built at run time (`iex $c`, `iex ("npx " + …)`, `[scriptblock]::Create(…)`).
 */
export function launched(command) {
  const out = [];
  // `iex ('…')`: the parenthesis splits the quoted command off into a group of its own.
  let afterIex = false;
  for (const { at, words, orBefore } of shellCommands(dropHeredocs(command))) {
    const args = launchWords(words);
    const name = commandName(args[0]?.text ?? "");
    const texts = [...runs(args, name), ...(afterIex ? quotedTexts(words) : [])].filter((t) => t.trim() !== "");
    if (texts.length > 0) {
      let shell;
      if (SH.has(name)) shell = "Bash";
      else if (PWSH.has(name) || afterIex || name === "iex" || name === "invoke-expression") shell = "PowerShell";
      out.push({ at, body: texts.join("; "), orBefore, shell });
    }
    const last = words[words.length - 1];
    afterIex = !last.quoted && /^(?:iex|invoke-expression)$/i.test(last.text);
  }
  return out;
}

// Removing even a real comment can pair two previously unrelated quotes in
// the later shell split. Keep the pre-block reading too, masking only command
// names inside confirmed blocks. Quotes, separators and continuations stay put.
function powerShellReadings(text) {
  if (!text.includes("<#")) return [joinLines(text, "PowerShell")];
  let masked = "";
  let from = 0;
  const clean = joinLines(text, "PowerShell", {
    onBlock(start, end) {
      masked += text.slice(from, start) + text.slice(start, end).replaceAll(/[a-z]/gi, "_");
      from = end;
    },
  });
  if (clean === null) return [null];
  const prior = joinLines(masked + text.slice(from), "PowerShell", { blocks: false });
  return clean === prior ? [clean] : [clean, prior];
}

// A generic launcher can run either shell. A literal newline can start
// another command, so never discard that reading when the shell is unknown.
function lineReadings(text, shell) {
  if (shell === "Bash") return [joinLines(text, shell)];
  if (shell === "PowerShell") return powerShellReadings(text);
  if (!text.includes("<#") && !/[\\`]\r?\n/.test(text)) return [text];
  return [...new Set([text, joinLines(text, "Bash"), ...powerShellReadings(text)])];
}

const UNCLEAR_BLOCK = "ambiguous or unterminated PowerShell block comment";

/**
 * The heavy suite `command` runs in this repository (its `HEAVY` label), or null. A command that
 * names a heavy call only inside a quoted string (a commit message, a search pattern) runs none,
 * unless that string is a command another command runs (`launched`): it is then read as one too,
 * from the directory the launcher runs in. What `launched` does not read is guarded by the
 * executor briefs alone (a blocked call is never routed through a wrapper).
 */
export function verdict(raw, cwd, hookRepo, depth = 0, shell) {
  if (!raw) return null;
  const allow = "#allow-local-heavy";
  for (const command of lineReadings(raw, shell)) {
    if (command === null) return UNCLEAR_BLOCK;
    // A block in a quoted child script belongs to that child. Its text cannot exempt the parent.
    if (raw.includes(allow) && (raw.includes("<#") ? bareOf(command) : command).includes(allow)) continue;
    const hit = commandVerdict(command, cwd, hookRepo, depth);
    if (hit) return hit;
  }
  return null;
}

function commandVerdict(command, cwd, hookRepo, depth) {
  // Match invocations, not mentions: drop heredoc bodies and quoted strings first.
  const bare = bareOf(command);
  const hit = HEAVY.find(([re]) => re.test(bare));
  if (hit) {
    const heavyAt = Math.min(...HEAVY.map(([re]) => bare.search(re)).filter((i) => i >= 0));
    const dir = targetDir(command, cwd, bare, heavyAt);
    const here = dir === null ? null : repoIdOf(dir);
    // Another repository runs under its own rules. An ambiguous command, a directory outside any
    // repository, or one that cannot be read is treated as this one: the gate fails closed.
    if (here === null || here === repoIdOf(hookRepo)) return hit[1];
  }
  if (depth >= LAUNCH_DEPTH) return null;
  const bodies = launched(command);
  if (bodies.length === 0) return null;
  // The launcher runs where a leading `cd` leaves it; `--prefix` moves only its own npm call, so
  // with one in the command, or when the directory cannot be told, the body is read from this
  // repository (failing closed, as above) unless it changes directory itself. A launcher's own
  // working-directory option (`pwsh -wd`) is not read: the body is still this repository's. Of a
  // body's place, `targetDir` reads only whether a `||` comes first, so both answers are taken once.
  const prefix = /--prefix[=\s]/.test(bare) || npmDirs(command).length > 0;
  const afterOr = prefix ? null : targetDir(command, cwd, bare, Number.POSITIVE_INFINITY);
  const noOr = prefix ? null : targetDir(command, cwd, bare, -1);
  for (const { body, orBefore, shell } of bodies) {
    const dir = orBefore ? afterOr : noOr;
    const inner = verdict(body, dir ?? hookRepo, hookRepo, depth + 1, shell);
    if (inner) return inner;
  }
  return null;
}

// ---- RULES: recurring mistakes, refused outright ------------------------------------------------
//
// Each row: the tools it reads, why it exists (the incident), and `check(call)`, which returns the
// reason to refuse or null. `call` is `{ tool, input, cwd, hookRepo, env }` (`input` is the hook's
// `tool_input`). `#allow-local-heavy` does not lift a rule. Every row is exercised by
// `test/local-gate-hook.test.ts`, refused and allowed.

const SHELLS = ["Bash", "PowerShell"];
const EDITS = ["Edit", "Write", "MultiEdit", "NotebookEdit"];

const slash = (p) => p.replace(/\\/g, "/");
const fold = (p) => (process.platform === "win32" ? p.toLowerCase() : p);

const REPO_IDS = new Map();
/** `repoId`, remembered: a hook process answers one call, but a test asks many. */
const repoIdOf = (dir) => {
  if (!REPO_IDS.has(dir)) REPO_IDS.set(dir, repoId(dir));
  return REPO_IDS.get(dir);
};

/**
 * A best-effort shell split: the simple commands of `command` (split on unquoted `;`, `&`, `|`,
 * parentheses and newlines), each as its words with the quotes removed. Bash escapes with `\`;
 * PowerShell with a backtick, its backslash being a path separator. A `#` that starts a word starts a
 * comment. Redirections (`2>&1`, `> f`) are dropped. A word holding `$` keeps it, so a rule can tell
 * it cannot read the word.
 */
function simpleCommands(command, shell) {
  const esc = shell === "PowerShell" ? "`" : "\\";
  const s = dropHeredocs(command);
  const out = [];
  let words = [];
  let word = "";
  let inWord = false;
  const endWord = () => {
    if (inWord) words.push(word);
    word = "";
    inWord = false;
  };
  const endCommand = () => {
    endWord();
    const kept = [];
    // `> f` and `2> f` drop the file word too; `2>&1` and `>f` drop only themselves.
    for (let i = 0; i < words.length; i++) {
      if (/^(?:\d*|&)>>?$|^<$/.test(words[i])) i++;
      else if (!/^(?:\d*|&)>>?|^</.test(words[i])) kept.push(words[i]);
    }
    if (kept.length > 0) out.push(kept);
    words = [];
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === esc && i + 1 < s.length) {
      if (s[i + 1] !== "\n") word += s[i + 1];
      i++;
      inWord = inWord || s[i] !== "\n";
    } else if (c === "'") {
      const j = s.indexOf("'", i + 1);
      const end = j < 0 ? s.length : j;
      word += s.slice(i + 1, end);
      i = end;
      inWord = true;
    } else if (c === '"') {
      for (i++; i < s.length && s[i] !== '"'; i++) {
        if (s[i] === esc && i + 1 < s.length && (shell === "PowerShell" || '"\\$`'.includes(s[i + 1]))) i++;
        word += s[i];
      }
      inWord = true;
    } else if (c === "#" && !inWord) {
      const j = s.indexOf("\n", i);
      if (j < 0) break;
      i = j - 1;
    } else if (c === "&" && (s[i - 1] === ">" || s[i + 1] === ">")) {
      word += c;
      inWord = true;
    } else if (";&|()\n".includes(c)) {
      endCommand();
    } else if (/\s/.test(c)) {
      endWord();
    } else {
      word += c;
      inWord = true;
    }
  }
  endCommand();
  return out;
}

/** The command's own name: `node_modules/.bin/vitest.cmd` → `vitest`. */
const commandName = (word) =>
  basename(slash(word))
    .toLowerCase()
    .replace(/\.(?:cmd|exe|ps1)$/, "");

/**
 * The directory a command runs in, for a rule: its leading `cd`, else `cwd` (also when unclear). npm's own
 * folder option moves no other command, so it is not read here.
 */
function runDir(command, cwd) {
  return targetDir(command, cwd, bareOf(command), Number.POSITIVE_INFINITY, false) ?? cwd;
}

/** Whether `command` runs in another repository than the hook's (unclear counts as this one). */
function elsewhere(command, cwd, hookRepo) {
  const dir = targetDir(command, cwd, bareOf(command));
  const here = dir === null ? null : repoIdOf(dir);
  return here !== null && here !== repoIdOf(hookRepo);
}

// -- rule: a hand edit of a generated file --

const ARTIFACTS_JSON = ".claude/hooks/generated-artifacts.json";

/**
 * `{ "<path>": "<gen:script>" }` for every generated artifact: `GENERATORS` in
 * `scripts/generators.ts` (the table `check:drift` runs), rendered as JSON by
 * `npm run gen:generated-artifacts` because this hook cannot import TypeScript. Empty if unreadable.
 */
export function generatedArtifacts(repo) {
  try {
    return JSON.parse(readFileSync(resolve(repo, ARTIFACTS_JSON), "utf8")).artifacts ?? {};
  } catch {
    return {};
  }
}

/** The checkout `file` belongs to (its nearest existing folder's `git rev-parse --show-toplevel`), or null. */
function toplevelOf(file) {
  let dir = dirname(file);
  while (!existsSync(dir) && dirname(dir) !== dir) dir = dirname(dir);
  try {
    const out = execFileSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return resolve(nativePath(out.trim()));
  } catch {
    return null;
  }
}

function generatedEdit({ input, cwd, hookRepo, env }) {
  const raw = input?.file_path ?? input?.notebook_path;
  if (typeof raw !== "string" || raw === "" || env.ARCHLANG_ALLOW_GENERATED_EDIT === "1") return null;
  const abs = resolve(cwd, nativePath(raw));
  const artifacts = generatedArtifacts(hookRepo);
  // A cheap text test first, so an ordinary edit spawns no git.
  const tail = fold(slash(abs));
  if (!tail.includes("/dist/") && !Object.keys(artifacts).some((a) => tail.endsWith(`/${fold(a)}`))) return null;
  const top = toplevelOf(abs);
  if (top === null || repoIdOf(top) !== repoIdOf(hookRepo)) return null; // every worktree of this repository counts
  const rel = slash(relative(top, abs));
  const key = Object.keys(artifacts).find((a) => fold(a) === fold(rel));
  if (key) return `${key} is generated by \`npm run ${artifacts[key]}\`; edit the generator or its source, then run it`;
  const parts = rel.split("/");
  if (parts.includes("dist") && !parts.includes("node_modules") && !parts.includes("..")) {
    return `${rel} is build output under dist/; edit the source and rebuild (\`npm run build\`)`;
  }
  return null;
}

// -- rule: a filtered snapshot update --

/** The arguments a simple command passes to vitest (`npx vitest …`, `npm test -- …`), or null. */
function vitestArgs(words) {
  const at = words.findIndex((w) => commandName(w) === "vitest");
  if (at >= 0) return words.slice(at + 1);
  if (commandName(words[0] ?? "") !== "npm") return null;
  // `--prefix <dir>` and `--prefix=<dir>` move the call, not its arguments: drop the flag and its value.
  const rest = [];
  for (let i = 1; i < words.length; i++) {
    if (words[i] === "--prefix" || words[i] === "-C") i++;
    else if (!words[i].startsWith("--prefix=")) rest.push(words[i]);
  }
  const i = rest[0] === "run" || rest[0] === "run-script" ? 1 : 0;
  return rest[i] === "test" || rest[i] === "t" ? rest.slice(i + 1) : null;
}

/** Vitest flags that take the next word as their value (so it is not a file filter). */
const VITEST_VALUE_FLAG =
  /^(?:-c|--config|-r|--root|--dir|--project|--shard|--reporter|--outputFile|--environment|--pool|--mode|--exclude)$/;
/** The one scoped update `docs/testing.md` § 3 allows: groups 2–4 of fixture-byte-identity. */
const REBLESS = "re-blessed when redrawn";
const FIXTURE_PINS = "fixture-byte-identity";
const PINS_FILE = `test/${FIXTURE_PINS}.test.ts`;

/**
 * Whether a vitest file filter selects the pins file. Vitest matches a filter as a substring of the
 * path, so `fixture-byte`, `byte-identity` or `test/fixture-byte-identity` select it as surely as the
 * full name; a filter with no part of its stem (`test`) selects the whole suite, an unfiltered run.
 */
const selectsPins = (f) => {
  const p = f.replace(/^(?:\.\/)+/, "");
  return p.includes(FIXTURE_PINS) || (PINS_FILE.includes(p) && /fixture|byte|ident/.test(p));
};

/** `{ update, filter, files }` read from vitest's arguments. */
function vitestRun(args) {
  const run = { update: false, filter: undefined, files: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const eq = /^(-t|--testNamePattern)=([\s\S]*)$/.exec(a);
    if (a === "-u" || a === "--update" || /^--update=(?!false$)/.test(a)) run.update = true;
    else if (eq) run.filter = eq[2];
    else if (a === "-t" || a === "--testNamePattern") run.filter = args[++i] ?? "";
    else if (VITEST_VALUE_FLAG.test(a)) i++;
    else if (!a.startsWith("-") && a !== "run" && a !== "watch") run.files.push(slash(a));
  }
  return run;
}

function filteredUpdate({ tool, input, cwd, hookRepo }) {
  const command = typeof input?.command === "string" ? input.command : "";
  if (!/(?:^|\s)(?:-u|--update)(?:\s|=|$)/.test(command)) return null;
  for (const words of simpleCommands(command, tool)) {
    const args = vitestArgs(words);
    if (!args) continue;
    const { update, filter, files } = vitestRun(args);
    if (!update) continue;
    const pins = files.some(selectsPins);
    let reason = null;
    if (filter !== undefined) {
      const scoped = filter === REBLESS && files.length > 0 && files.every((f) => f.includes(FIXTURE_PINS));
      if (!scoped)
        reason =
          "a filtered snapshot update (`-u` with `-t`) deletes every snapshot the filter skipped as obsolete; " +
          `run \`-u\` unfiltered and read the diff. The one scoped form is \`-u -t "${REBLESS}" test/${FIXTURE_PINS}.test.ts\``;
    } else if (pins) {
      reason =
        `\`-u\` on ${FIXTURE_PINS} rewrites its PERMANENT group 1 too; scope it: ` +
        `\`-u -t "${REBLESS}" test/${FIXTURE_PINS}.test.ts\`, then confirm group 1 is untouched in the diff`;
    }
    if (reason && !elsewhere(command, cwd, hookRepo)) return reason;
  }
  return null;
}

// -- rule: a recursive delete through a junction or symlink --

const PS_REMOVE = new Set(["remove-item", "rm", "ri", "del", "erase", "rd", "rmdir"]);
const PS_RECURSE = /^-r(?:e(?:c(?:u(?:r(?:se?)?)?)?)?)?(?::\$true)?$/i;
const PS_PATH = /^-(?:path|literalpath|lp|pspath)$/i;
const PS_VALUE = /^-(?:filter|include|exclude|credential|stream)$/i;

/**
 * The paths a command deletes recursively, best effort: `rm -r…` (Bash), `Remove-Item … -Recurse`
 * and its aliases (PowerShell), `git worktree remove` (with or without `--force`; it deletes the
 * worktree folder either way) and `[System.IO.Directory]::Delete(<literal>, $true)`. Each is
 * `{ path, base? }`; `base` is a `git -C` folder.
 */
function deleteTargets(command, shell) {
  const targets = [];
  for (const raw of simpleCommands(command, shell)) {
    const start = raw.findIndex((w) => !/^[A-Za-z_]\w*=/.test(w)); // drop `X=1` prefixes
    if (start < 0) continue;
    const words = raw.slice(start);
    const name = commandName(words[0] ?? "");
    if (name === "git") {
      let base;
      let i = 1;
      for (; i < words.length && words[i].startsWith("-"); i++) if (words[i] === "-C") base = words[++i];
      if (words[i] === "worktree" && words[i + 1] === "remove") {
        for (const a of words.slice(i + 2)) if (!a.startsWith("-")) targets.push({ path: a, base });
      }
    } else if (shell !== "PowerShell" && name === "rm") {
      let options = true;
      let recursive = false;
      const paths = [];
      for (const a of words.slice(1)) {
        if (options && a === "--") options = false;
        else if (options && a === "--recursive") recursive = true;
        else if (options && /^-[A-Za-z]+$/.test(a)) recursive ||= /[rR]/.test(a);
        else if (!(options && a.startsWith("--"))) paths.push(a);
      }
      if (recursive) for (const path of paths) targets.push({ path });
    } else if (shell === "PowerShell" && PS_REMOVE.has(name)) {
      let recursive = false;
      const paths = [];
      for (let i = 1; i < words.length; i++) {
        const a = words[i];
        const named = /^(-\w+):(.+)$/.exec(a);
        if (PS_RECURSE.test(a)) recursive = true;
        else if (named && PS_PATH.test(named[1])) paths.push(...named[2].split(","));
        else if (PS_PATH.test(a)) paths.push(...(words[++i] ?? "").split(","));
        else if (PS_VALUE.test(a)) i++;
        else if (!a.startsWith("-")) paths.push(...a.split(","));
      }
      if (recursive) for (const path of paths) if (path) targets.push({ path });
    }
  }
  const dotnet = /\[(?:System\.)?IO\.Directory\]::Delete\(\s*(["'])([^"']+)\1\s*,\s*\$true\s*\)/gi;
  for (const m of dropHeredocs(command).matchAll(dotnet)) targets.push({ path: m[2] });
  return targets;
}

/** How many folder entries one check reads at most; a larger tree is read only that far. */
const LINK_SCAN_LIMIT = 5000;

/** How deep below a delete's target the link check reads (a scratch folder holds worktrees 2–4 down). */
const LINK_SCAN_DEPTH = 6;

/**
 * The junctions and symlinks at `path` or below it to `depth` levels, never following one. Read
 * breadth-first, so the scan cap is spent on the shallow levels, where a worktree's `node_modules`
 * sits, before a deep tree. On Windows, Node reports a junction as a symbolic link.
 */
function linksUnder(path, depth = LINK_SCAN_DEPTH) {
  let st;
  try {
    st = lstatSync(path);
  } catch {
    return [];
  }
  if (st.isSymbolicLink()) return [path];
  if (!st.isDirectory()) return [];
  const found = [];
  let read = 0;
  let level = [path];
  for (let d = 0; d < depth && level.length > 0; d++) {
    const next = [];
    for (const dir of level) {
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        if (++read > LINK_SCAN_LIMIT) return found;
        const child = resolve(dir, e.name);
        if (e.isSymbolicLink()) found.push(child);
        else if (e.isDirectory()) next.push(child);
      }
    }
    level = next;
  }
  return found;
}

/** The absolute paths a target word names (a `*`/`?` in its last segment expanded), or [] if unreadable. */
function expandTarget(word, base) {
  if (word === "" || /[$`%]/.test(word)) return []; // a variable or a substitution: cannot tell
  const abs = resolve(base, nativePath(word.replace(/^~(?=$|[\\/])/, homedir())));
  if (!/[*?]/.test(abs)) return [abs];
  const dir = dirname(abs);
  if (/[*?]/.test(dir)) return [];
  const glob = basename(abs)
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  const re = new RegExp(`^${glob}$`, process.platform === "win32" ? "i" : "");
  try {
    return readdirSync(dir)
      .filter((n) => re.test(n))
      .map((n) => resolve(dir, n));
  } catch {
    return [];
  }
}

function deleteThroughLink({ tool, input, cwd }) {
  const command = typeof input?.command === "string" ? input.command : "";
  if (!/\b(?:rm|Remove-Item|ri|del|erase|rd|rmdir)\b|worktree\s+remove|Directory\]::Delete/i.test(command)) return null;
  const here = runDir(command, cwd);
  for (const { path, base } of deleteTargets(command, tool)) {
    const from = base ? resolve(here, nativePath(base)) : here;
    for (const abs of expandTarget(path, from)) {
      const links = linksUnder(abs);
      if (links.length === 0) continue;
      const more = links.length > 1 ? ` (and ${links.length - 1} more: ${links.slice(1, 4).join(", ")})` : "";
      return (
        `a recursive delete of ${abs} would follow the link ${links[0]}${more}; ` +
        `unlink the junction first: \`[System.IO.Directory]::Delete('${links[0]}')\` (never recursive), then delete`
      );
    }
  }
  return null;
}

export const RULES = [
  {
    id: "generated-edit",
    tools: EDITS,
    why:
      "A hand edit of a generated file is overwritten by its `gen:*` and was caught only by CI's drift gate. " +
      "A hook sees only `tool_input` (no comment channel), so the escape is the environment: " +
      "ARCHLANG_ALLOW_GENERATED_EDIT=1 in the shell that starts Claude Code.",
    check: generatedEdit,
  },
  {
    id: "filtered-update",
    tools: SHELLS,
    why:
      "A filtered `vitest -u -t` deleted snapshot.test.ts's multi-level plans, and a scoped `-u` on " +
      "fixture-byte-identity rewrites its PERMANENT group 1 (docs/testing.md § 3). `#allow-local-heavy` does not lift it.",
    check: filteredUpdate,
  },
  {
    id: "delete-through-link",
    tools: SHELLS,
    why:
      "A recursive delete follows a worktree's node_modules junction into the primary checkout. " +
      "The PowerShell tool blocks `cmd /c rmdir`.",
    check: deleteThroughLink,
  },
];

function continuedInput(input) {
  const raw = input?.tool_input?.command;
  if (!SHELLS.includes(input?.tool_name) || typeof raw !== "string") return input;
  return { ...input, tool_input: { ...input.tool_input, command: joinLines(raw, input.tool_name) } };
}

/** The first rule that refuses this hook input (`{ tool_name, tool_input, cwd }`), or null. */
export function decide(input, hookRepo, env = process.env) {
  const call = {
    tool: String(input?.tool_name ?? ""),
    input: continuedInput(input)?.tool_input ?? {},
    cwd: input?.cwd || process.cwd(),
    hookRepo,
    env,
  };
  for (const rule of RULES) {
    if (!rule.tools.includes(call.tool)) continue;
    const reason = rule.check(call);
    if (reason) return { rule: rule.id, reason, why: rule.why };
  }
  return null;
}

/**
 * The red-main gate's exit code (2 blocks) for a shell call that may run `gh pr merge`. The gate is
 * loaded only then, and guarded: one that cannot load (a syntax error or a conflict marker mid-merge)
 * warns and lets the call run, and never costs the rules above. `load` replaces the import in tests.
 */
export async function redMainExit(raw, hookRepo, load = () => import("./red-main-gate.mjs")) {
  const input = continuedInput(raw);
  const command = String(input?.tool_input?.command ?? "");
  if (!SHELLS.includes(input?.tool_name) || !/\bgh\b/i.test(command) || !/\bmerge\b/.test(command)) return 0;
  try {
    return (await load()).redMainHook(input, hookRepo);
  } catch (e) {
    process.stderr.write(`local-gate.mjs: the red-main gate did not load (${e?.message ?? e}); not checking main.\n`);
    return 0;
  }
}

async function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    process.exit(0);
  }
  const hookRepo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
  let hit = null;
  try {
    hit = decide(input, hookRepo);
  } catch (e) {
    // A rule that cannot read its input never blocks the tool; it says so.
    process.stderr.write(`local-gate.mjs: a rule failed (${e?.message ?? e}); not blocking.\n`);
  }
  if (hit) {
    process.stderr.write(`Blocked by .claude/hooks/local-gate.mjs [${hit.rule}]: ${hit.reason}.\nWhy: ${hit.why}\n`);
    process.exit(2);
  }
  const reason = verdict(
    String(input?.tool_input?.command ?? ""),
    input?.cwd || process.cwd(),
    hookRepo,
    0,
    input?.tool_name,
  );
  // No heavy call: the red-main gate (`red-main-gate.mjs`) reads the same input in this process.
  if (!reason) process.exit(await redMainExit(input, hookRepo));
  if (reason === UNCLEAR_BLOCK) {
    process.stderr.write(
      `Blocked by .claude/hooks/local-gate.mjs: ${reason}. Start <# on its own, avoid nesting and close with #>.\n`,
    );
    process.exit(2);
  }
  process.stderr.write(
    `Blocked by .claude/hooks/local-gate.mjs: ${reason} is CI's job, not a local gate.\n` +
      "Run `npm run check:quick` (+ `npm run docs:build` for docs), push, and read the PR's CI.\n" +
      "Use `#allow-local-heavy <reason>` only for the marked release gates and live @prod check for " +
      "a release the coordinator is shipping, or for one scoped golden update with a decision link in the brief " +
      "(docs/agents/cloud.md).\n",
  );
  process.exit(2);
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
