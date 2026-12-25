/**
 * `archlang doctor`: what this install can do, read-only (backlog U.15). It reports the Node
 * version, the optional PNG and PDF backends, the fonts, which program `archlang` and `arch` run
 * from the PATH, the installed MCP shim, and installed skills or plugins that do not match this CLI.
 *
 * It never writes, and it goes online only when the caller passes `--check-updates`. Everything it
 * reads from the machine goes through {@link DoctorEnv}, so a test can stand in an old Node, a
 * missing backend or a registry that does not answer.
 */

import { accessSync, constants, existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, delimiter, dirname, join, relative, resolve as resolvePath } from "node:path";
import { spawnSync } from "node:child_process";
import { bundledFontPath, CJK_FONT_PACKAGE, cjkFont } from "../backends/font.js";
import { CLI_NAME } from "../manifest.js";
import { detectPackageManager } from "./serialize.js";
import { type Args, type CliIo, EXIT, HERE, VERSION, emitJson, isRecord } from "./io.js";

const CORE = "@chanmeng666/archlang";
const MCP_SHIM = "@chanmeng666/archlang-mcp";

/**
 * `ok`; `note`: works, but worth knowing; `missing`: an optional part is not installed; `unknown`:
 * could not be found out; `skipped`: not asked for; `fail`: something that should work does not (the
 * only one that makes the report `ok: false`).
 */
export type CheckStatus = "ok" | "note" | "missing" | "unknown" | "skipped" | "fail";

export interface DoctorCheck {
  id: string;
  status: CheckStatus;
  message: string;
  /** The version found, where the check is about one. */
  found?: string;
  /** What to do about it. */
  fix?: string;
  /** (skills) each installed copy that was looked at. */
  items?: { path: string; status: CheckStatus; message: string }[];
}

/** Where this copy of the package is installed, which decides the command that repairs it. */
export type InstallKind = "npx" | "project" | "global" | "checkout";

/** Everything the report reads from the machine. */
export interface DoctorEnv {
  version: string;
  nodeVersion: string;
  /** The package root of the running CLI (a real path). */
  root: string;
  cwd: string;
  home?: string;
  path: string;
  /** What started this process, when a package manager did (`npm_config_user_agent`), else `""`. */
  userAgent: string;
  platform: NodeJS.Platform;
  /** Loads an optional package as the backends do; rejects when it cannot be loaded. */
  load(pkg: string): Promise<unknown>;
  /** The bundled Latin face; rejects when the file is gone. */
  latinFont(): Promise<unknown>;
  /** The CJK face, or `null` when its package is absent or unusable. */
  cjkFont(): Promise<unknown>;
  /** The latest published version, or `null` when it cannot be found out. Called only for `--check-updates`. */
  latest(): string | null;
}

const readText = (path: string): string | null => {
  try {
    return readFileSync(path, "utf8").replaceAll("\r\n", "\n");
  } catch {
    return null;
  }
};

const readJson = (path: string): Record<string, unknown> | null => {
  try {
    const v: unknown = JSON.parse(readFileSync(path, "utf8"));
    return isRecord(v) ? v : null;
  } catch {
    return null;
  }
};

const realOf = (path: string): string => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

const versionIn = (dir: string): string | undefined => {
  const v = readJson(join(dir, "package.json"))?.version;
  return typeof v === "string" ? v : undefined;
};

/** The folder an `import` in `from` loads `pkg` from (the nearest `node_modules` upwards), or `null`. */
function packageDir(pkg: string, from: string): string | null {
  for (let at = from; ; at = dirname(at)) {
    const dir = join(at, "node_modules", pkg);
    if (existsSync(join(dir, "package.json"))) return realOf(dir);
    if (dirname(at) === at) return null;
  }
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.+-]+)?$/;

/** `a` against `b` by major, minor and patch: negative, 0 or positive; `null` when either is not a version. */
export function compareVersions(a: string, b: string): number | null {
  const [x, y] = [SEMVER.exec(a), SEMVER.exec(b)];
  if (!x || !y) return null;
  for (const i of [1, 2, 3]) if (x[i] !== y[i]) return Number(x[i]) - Number(y[i]);
  return 0;
}

/** The folders `npx`, `pnpm dlx` and `yarn dlx` fetch a package into for one run. */
const RUN_ONCE = /[\\/](?:_npx|pnpm[\\/]dlx|dlx-\d+)[\\/]/;

/** How the package at `root` was installed, and the folder that holds its `node_modules`. */
export function installOf(root: string): { kind: InstallKind; dir: string } {
  // pnpm's global folder keeps the packages in `.pnpm`, beside its `node_modules` and not inside.
  const at = root.search(/[\\/](?:node_modules|\.pnpm)[\\/]/);
  if (at < 0) return { kind: "checkout", dir: root };
  const dir = root.slice(0, at) || "/";
  if (RUN_ONCE.test(root)) return { kind: "npx", dir };
  // pnpm's global folder is `<PNPM_HOME>/global/<layout number>`; both hold a package.json, as a project does.
  if (/[\\/](?:(?:pnpm|yarn)[\\/]global(?:[\\/]|$)|global[\\/]v?\d+$)/i.test(dir)) return { kind: "global", dir };
  return { kind: existsSync(join(dir, "package.json")) ? "project" : "global", dir };
}

/** Where this copy is installed, and the package manager that put it there. */
interface Install {
  kind: InstallKind;
  dir: string;
  pm: "npm" | "pnpm" | "yarn";
}

const GLOBAL_ADD = { npm: "npm install -g", pnpm: "pnpm add -g", yarn: "yarn global add" };
const PROJECT_ADD = { npm: "npm install", pnpm: "pnpm add", yarn: "yarn add" };

function installedBy(env: DoctorEnv): Install {
  const at = installOf(env.root);
  // Whoever started this run says nothing about a global install: the lockfile in its folder does.
  const pm = detectPackageManager(at.kind === "global" ? "" : env.userAgent, at.dir);
  // Only Yarn 2 and later has `dlx`, and it has no global installs.
  return { ...at, pm: at.kind === "npx" && pm === "yarn" ? "npm" : pm };
}

/** The command that puts the CLI itself on the user's own PATH. */
const installGlobally = (pm: Install["pm"]): string =>
  `run \`${GLOBAL_ADD[pm]} ${CORE}${pm === "npm" ? " --include=optional" : ""}\``;

/** The command that puts `spec` where this copy of the CLI looks for it. */
function installCommand(spec: string, at: Install): string {
  switch (at.kind) {
    case "checkout":
      return `run \`npm install\` in ${at.dir}`;
    case "project":
      return `run \`${PROJECT_ADD[at.pm]} "${spec}"\` in ${at.dir}`;
    case "global":
      return `run \`${GLOBAL_ADD[at.pm]} "${spec}"\``;
    case "npx":
      return `a run-once copy goes without it: ${installGlobally(at.pm)}, then \`${CLI_NAME}\``;
  }
}

/** What to do when this CLI is the older side. */
const UPDATE_CLI = `install ${CORE}@latest the way you installed this copy`;

interface Ctx {
  env: DoctorEnv;
  pkg: Record<string, unknown>;
  at: Install;
}

/** `name@range`, with the range this version of the CLI declares. */
function specOf(ctx: Ctx, name: string): string {
  const range = isRecord(ctx.pkg.optionalDependencies) ? ctx.pkg.optionalDependencies[name] : undefined;
  return typeof range === "string" ? `${name}@${range}` : name;
}

function checkNode({ env, pkg }: Ctx): DoctorCheck {
  const wants = isRecord(pkg.engines) && typeof pkg.engines.node === "string" ? pkg.engines.node : undefined;
  const min = Number(wants?.match(/^>=\s*(\d+)/)?.[1]);
  const major = Number(env.nodeVersion.split(".")[0]);
  const base = { id: "node", found: env.nodeVersion };
  if (!Number.isFinite(min) || !Number.isFinite(major))
    return { ...base, status: "unknown", message: `Node ${env.nodeVersion}` };
  if (major < min)
    return {
      ...base,
      status: "fail",
      message: `Node ${env.nodeVersion} is too old: this version needs Node ${min} or later`,
      fix: `install Node ${min} or later from https://nodejs.org`,
    };
  return { ...base, status: "ok", message: `Node ${env.nodeVersion} (needs ${min} or later)` };
}

/** An optional export backend: absent, installed but not loading (a missing native part), or ready. */
async function checkBackend(ctx: Ctx, id: "png" | "pdf", name: string): Promise<DoctorCheck> {
  const dir = packageDir(name, ctx.env.root);
  const found = dir === null ? undefined : versionIn(dir);
  const base = { id, ...(found === undefined ? {} : { found }) };
  const what = id.toUpperCase();
  const fix = installCommand(specOf(ctx, name), ctx.at);
  try {
    await ctx.env.load(name);
  } catch (e) {
    if (dir === null)
      return { ...base, status: "missing", message: `no ${what} output: ${name} is not installed`, fix };
    const why = String((e as Error)?.message ?? e).split("\n")[0]!;
    return {
      ...base,
      status: "fail",
      message: `no ${what} output: ${name} is installed but does not load (${why})`,
      fix,
    };
  }
  return { ...base, status: "ok", message: `${what} output works (${name}${found ? ` ${found}` : ""})` };
}

async function checkLatinFont({ env, at }: Ctx): Promise<DoctorCheck> {
  try {
    await env.latinFont();
    return { id: "font", status: "ok", message: "the bundled Roboto font is in place" };
  } catch {
    return {
      id: "font",
      status: "fail",
      message: "the bundled Roboto font is missing, so PNG and PDF output fails: this install is damaged",
      fix: at.kind === "checkout" ? `run \`npm run build\` in ${at.dir}` : installCommand(CORE, at),
    };
  }
}

async function checkCjkFont(ctx: Ctx): Promise<DoctorCheck> {
  const dir = packageDir(CJK_FONT_PACKAGE, ctx.env.root);
  const found = dir === null ? undefined : versionIn(dir);
  const base = { id: "font-cjk", ...(found === undefined ? {} : { found }) };
  if ((await ctx.env.cjkFont()) !== null)
    return { ...base, status: "ok", message: "Chinese, Japanese and Korean text draws in PNG and PDF" };
  const boxes = "Chinese, Japanese and Korean text comes out as empty boxes in PNG and PDF (SVG is not affected)";
  const fix = installCommand(specOf(ctx, CJK_FONT_PACKAGE), ctx.at);
  return dir === null
    ? { ...base, status: "missing", message: `${boxes}: ${CJK_FONT_PACKAGE} is not installed`, fix }
    : { ...base, status: "fail", message: `${boxes}: ${CJK_FONT_PACKAGE} is installed but cannot be read`, fix };
}

// ---------------------------------------------------------------------------
// The two commands on the PATH (backlog U.19: `arch` is also a coreutils program).

/** npm, pnpm and Yarn launchers are short scripts; a file longer than this is not read as one. */
const LAUNCHER_MAX_BYTES = 65_536;
/** How many launchers may stand before the package (Yarn on Windows writes two). */
const LAUNCHER_DEPTH = 4;

interface OnPath {
  file: string;
  /**
   * `this`: the running copy; `copy`: another ArchLang install; `other`: some other program;
   * `unknown`: nothing in the file says (a version manager's shim, a hand-written wrapper).
   */
  owner: "this" | "copy" | "other" | "unknown";
  version?: string;
}

/** The root of the package that the program `real` belongs to, or `null` when it is in none. */
function packageOf(real: string): string | null {
  const own = resolvePath(dirname(real), ".."); // `<package>/dist/cli.js`, in a checkout too
  if (readJson(join(own, "package.json"))?.name === CORE) return own;
  // Not `node_modules/.bin/…`, which holds launchers.
  return /^.*[\\/]node_modules[\\/](?!\.)(?:@[^\\/]+[\\/])?[^\\/]+(?=[\\/])/.exec(real)?.[0] ?? null;
}

/** The package that `file` runs, through symbolic links and the paths written in launchers, or `null`. */
function programOf(file: string, name: string, depth = LAUNCHER_DEPTH): string | null {
  const real = realOf(file);
  const found = packageOf(real);
  if (found !== null) return found;
  const text = depth > 0 && statSync(real).size <= LAUNCHER_MAX_BYTES ? readText(real) : null;
  if (text === null || text.includes("\0")) return null;
  for (const [, quoted] of text.matchAll(/"([^"\n]+)"/g)) {
    // A launcher names its target from its own folder: `$basedir/…` (sh), `%~dp0\\…` or `%dp0%\\…` (cmd).
    const own = /^(?:\$basedir|%~dp0|%dp0%)[\\/]*(.*)$/.exec(quoted!);
    const target = resolvePath(dirname(file), own ? own[1]!.replaceAll("\\", "/") : quoted!);
    if (!/[\\/]/.test(quoted!) || !existsSync(target) || !statSync(target).isFile()) continue;
    const isLauncher = basename(target).replace(/\.(?:cmd|bat|exe)$/i, "") === name;
    const next = isLauncher ? programOf(target, name, depth - 1) : packageOf(realOf(target));
    if (next !== null) return next;
  }
  return null;
}

/** Whether `file` is the operating system's own `arch`: a program, not a script, where systems keep theirs. */
function isSystemArch(file: string): boolean {
  const real = realOf(file);
  if (readText(real)?.startsWith("#!")) return false;
  return (
    /^(?:coreutils|busybox|toybox)(?:\.exe)?$/i.test(basename(real)) || /(?:^|[\\/]usr)[\\/]bin$/i.test(dirname(real))
  );
}

function ownerOf(file: string, name: string, root: string): OnPath {
  const program = programOf(file, name);
  if (program === null) return { file, owner: name === "arch" && isSystemArch(file) ? "other" : "unknown" };
  const pkg = readJson(join(program, "package.json"));
  if (pkg === null) return { file, owner: "unknown" };
  if (pkg.name !== CORE) return { file, owner: "other" };
  const version = versionIn(program);
  return { file, owner: realOf(program) === root ? "this" : "copy", ...(version === undefined ? {} : { version }) };
}

/**
 * The PATH of the user's own shell. A package manager puts folders in front for the program it runs
 * (`npx`, `npm run` and their pnpm and Yarn forms): `node_modules/.bin` of the project and of every
 * folder above it, and temporary ones. What is found only there cannot be typed in a terminal.
 * Yarn's global folder is the exception: people put its `.bin` on their PATH themselves.
 */
function shellPath(env: DoctorEnv): string[] {
  const dirs = env.path.split(delimiter);
  if (env.userAgent === "") return dirs;
  const added = /(?:[\\/]node_modules[\\/]\.bin|[\\/](?:xfs-[0-9a-f]+|yarn--[\d.-]+))[\\/]?$/;
  return dirs.filter((d) => !added.test(d) || /[\\/]yarn[\\/](?:Data[\\/])?global[\\/]/i.test(d));
}

/** Every file the shell could run for `name`, in PATH order. */
function onPath(env: DoctorEnv, name: string): OnPath[] {
  const exts = env.platform === "win32" ? [".exe", ".cmd", ".bat"] : [""];
  const out: OnPath[] = [];
  const seen = new Set<string>();
  for (const dir of shellPath(env))
    for (const ext of exts) {
      const file = resolvePath(env.cwd, dir, name + ext);
      if (seen.has(file)) continue;
      seen.add(file);
      try {
        if (!statSync(file).isFile()) continue;
        accessSync(file, constants.X_OK);
        out.push(ownerOf(file, name, env.root));
      } catch {
        // not there, or not runnable: the shell passes it over too
      }
    }
  return out;
}

const copyText = (p: OnPath): string => `another copy of ArchLang${p.version ? ` (${p.version})` : ""}`;

function checkCommand({ env, at }: Ctx): DoctorCheck {
  const first = onPath(env, CLI_NAME)[0];
  if (first === undefined)
    return {
      id: "command",
      status: "note",
      message: `\`${CLI_NAME}\` is not on the PATH; this copy runs from ${env.root}`,
      ...(at.kind === "project" ? { fix: `in this project, type \`npx ${CLI_NAME}\`` } : {}),
      ...(at.kind === "npx" ? { fix: `to have the command, ${installGlobally(at.pm)}` } : {}),
    };
  const base = { id: "command", ...(first.version === undefined ? {} : { found: first.version }) };
  if (first.owner === "this")
    return { ...base, status: "ok", message: `\`${CLI_NAME}\` runs this copy (${first.file})` };
  if (first.owner === "unknown")
    return {
      ...base,
      status: "unknown",
      message: `cannot tell which program \`${CLI_NAME}\` runs: ${first.file} does not name one (a version manager's shim, or a wrapper)`,
      fix: `compare \`${CLI_NAME} --version\` with this copy, ${env.version}`,
    };
  return {
    ...base,
    status: "note",
    message: `\`${CLI_NAME}\` runs ${first.owner === "copy" ? copyText(first) : "a different program"} at ${first.file}, not the one reporting (${env.version}, ${env.root})`,
  };
}

function checkAlias({ env }: Ctx): DoctorCheck {
  const all = onPath(env, "arch");
  const first = all[0];
  if (first === undefined)
    return { id: "alias", status: "ok", message: `no \`arch\` on the PATH; \`${CLI_NAME}\` is the command to type` };
  if (first.owner === "other")
    return {
      id: "alias",
      status: "note",
      message: `\`arch\` runs another program (${first.file}); on Linux, macOS and Git Bash it prints the processor type`,
      fix: `type \`${CLI_NAME}\``,
    };
  if (first.owner === "unknown")
    return {
      id: "alias",
      status: "unknown",
      message: `cannot tell which program \`arch\` runs: ${first.file} does not name one (a version manager's shim, or a wrapper)`,
      fix: `type \`${CLI_NAME}\``,
    };
  const hidden = all.find((p) => p.owner === "other");
  if (hidden)
    return {
      id: "alias",
      status: "note",
      message: `\`arch\` runs ArchLang (${first.file}) and hides ${hidden.file} from scripts that expect the system's own`,
      fix: `in such a script, write ${hidden.file} in full`,
    };
  return { id: "alias", status: "ok", message: `\`arch\` is an alias of \`${CLI_NAME}\` here (${first.file})` };
}

// ---------------------------------------------------------------------------
// What was installed beside the CLI: the MCP shim, and the skills and plugins of agent hosts.

function checkMcp({ env }: Ctx): DoctorCheck {
  const dir = packageDir(MCP_SHIM, env.root) ?? packageDir(MCP_SHIM, env.cwd);
  if (dir === null)
    return {
      id: "mcp",
      status: "ok",
      message: `${MCP_SHIM} is not installed beside this CLI; \`npx -y ${MCP_SHIM}\` fetches the latest`,
    };
  const found = versionIn(dir);
  const base = { id: "mcp", ...(found === undefined ? {} : { found }) };
  const coreDir = packageDir(CORE, dir);
  const core = coreDir === null ? undefined : versionIn(coreDir);
  const name = `${MCP_SHIM}${found ? ` ${found}` : ""}`;
  if (core === undefined)
    return { ...base, status: "unknown", message: `${name}: cannot tell which compiler version it loads` };
  if (core === env.version) return { ...base, status: "ok", message: `${name} loads this compiler version (${core})` };
  return {
    ...base,
    status: "note",
    message: `${name} loads compiler ${core} and this CLI is ${env.version}, so the two can answer differently`,
    fix: `install the latest of both: ${CORE} and ${MCP_SHIM}`,
  };
}

/** Folders under the project and the home folder where agent hosts keep skills. */
const SKILL_DIRS = [".agents/skills", ".claude/skills", ".codex/skills", ".cursor/skills", ".gemini/skills"];
const UPDATE_SKILLS = "run `npx skills add ChanMeng666/archlang` again, or update the plugin in your agent";

type Item = NonNullable<DoctorCheck["items"]>[number];
/** Which side of a mismatch is behind; `text`: the texts differ, and nothing says which is newer. */
type Behind = "copy" | "cli" | "text";
type Compared = Item & { behind?: Behind };

/** What to do, by the side that is behind. */
const SKILL_FIXES: Record<Behind, string> = {
  copy: `older than this CLI: ${UPDATE_SKILLS}`,
  cli: `newer than this CLI: ${UPDATE_CLI}`,
  text: `another text: it may be newer than this CLI, so see \`${CLI_NAME} doctor --check-updates\` first; if this CLI is the latest, ${UPDATE_SKILLS}`,
};

/** A plugin or extension that declares a version, against the CLI's own. */
function declared(path: string, version: unknown, cli: string): Compared {
  if (typeof version !== "string") return { path, status: "unknown", message: "declares no version" };
  const c = compareVersions(version, cli);
  // Another file wrote this text: only a version is repeated, never what else it may hold.
  if (c === null) return { path, status: "unknown", message: "declares no readable version" };
  if (c === 0) return { path, status: "ok", message: `declares ${version}, as this CLI` };
  return {
    path,
    status: "note",
    message: `declares ${version}, ${c < 0 ? "older" : "newer"} than this CLI (${cli})`,
    behind: c < 0 ? "copy" : "cli",
  };
}

function checkSkills({ env }: Ctx): DoctorCheck {
  const compared: Compared[] = [];
  let names: string[] = [];
  try {
    names = readdirSync(join(env.root, "skills")).sort();
  } catch {
    // a build with no skills folder: there is nothing to compare with
  }
  const bases = [...new Set([env.cwd, ...(env.home ? [env.home] : [])])];
  const seen = new Set<string>();
  for (const base of bases)
    for (const dir of SKILL_DIRS)
      for (const name of names) {
        const path = join(base, dir, name, "SKILL.md");
        const text = readText(path);
        // One copy linked into several hosts' folders is one item.
        if (text === null || seen.has(realOf(path))) continue;
        seen.add(realOf(path));
        const same = text === readText(join(env.root, "skills", name, "SKILL.md"));
        compared.push({
          path,
          status: same ? "ok" : "note",
          message: same ? "the same text as this CLI ships" : "not the text this CLI ships (newer, older or edited)",
          ...(same ? {} : { behind: "text" as const }),
        });
      }
  if (env.home) {
    const gemini = join(env.home, ".gemini/extensions/archlang/gemini-extension.json");
    if (existsSync(gemini)) compared.push(declared(gemini, readJson(gemini)?.version, env.version));
    const plugins = readJson(join(env.home, ".claude/plugins/installed_plugins.json"))?.plugins;
    for (const [key, value] of Object.entries(isRecord(plugins) ? plugins : {})) {
      if (!key.startsWith("archlang@")) continue;
      for (const p of Array.isArray(value) ? value : [value])
        if (isRecord(p) && typeof p.installPath === "string")
          compared.push(declared(p.installPath, p.version, env.version));
    }
  }
  if (compared.length === 0)
    return {
      id: "skills",
      status: "ok",
      message: "no installed ArchLang skill or plugin found here or in the home folder",
    };
  const items = compared.map(({ behind: _behind, ...item }) => item);
  const base = { id: "skills", items };
  const count = (status: CheckStatus): number => items.filter((i) => i.status === status).length;
  const [same, off, undeclared] = [count("ok"), count("note"), count("unknown")];
  const rest = undeclared === 0 ? "" : `; ${undeclared} declare(s) no version, so not compared`;
  if (off > 0) {
    const sides = (["copy", "cli", "text"] as const).filter((side) => compared.some((i) => i.behind === side));
    return {
      ...base,
      status: "note",
      message: `${off} of ${same + off} installed skill or plugin file(s) do not match this CLI${rest}`,
      fix: sides.map((side) => SKILL_FIXES[side]).join("; "),
    };
  }
  if (same > 0)
    return { ...base, status: "ok", message: `${same} installed skill or plugin file(s) match this CLI${rest}` };
  return {
    ...base,
    status: "unknown",
    message: `${undeclared} installed plugin file(s) declare no version, so they cannot be compared`,
  };
}

function checkLatest({ env }: Ctx, asked: boolean): DoctorCheck {
  if (!asked)
    return { id: "latest", status: "skipped", message: "not checked (needs the network)", fix: "add --check-updates" };
  const latest = env.latest();
  // The registry's answer is outside data: a string that is not a version is never printed.
  const c = latest === null ? null : compareVersions(env.version, latest);
  if (latest === null || c === null)
    return {
      id: "latest",
      status: "unknown",
      message: "the npm registry did not answer; everything else here still holds",
    };
  if (c < 0)
    return {
      id: "latest",
      status: "note",
      found: latest,
      message: `${latest} is published and this is ${env.version}`,
      fix: UPDATE_CLI,
    };
  return { id: "latest", status: "ok", found: latest, message: `${env.version} is up to date (npm has ${latest})` };
}

/** The whole report, in a fixed order. */
export async function diagnose(env: DoctorEnv, checkUpdates: boolean): Promise<DoctorCheck[]> {
  const ctx: Ctx = { env, pkg: readJson(join(env.root, "package.json")) ?? {}, at: installedBy(env) };
  return [
    checkNode(ctx),
    await checkBackend(ctx, "png", "@resvg/resvg-js"),
    await checkBackend(ctx, "pdf", "pdfkit"),
    await checkLatinFont(ctx),
    await checkCjkFont(ctx),
    checkCommand(ctx),
    checkAlias(ctx),
    checkMcp(ctx),
    checkSkills(ctx),
    checkLatest(ctx, checkUpdates),
  ];
}

/** How long `--check-updates` waits for the registry before it answers `unknown`. */
const REGISTRY_TIMEOUT_MS = 10_000;

/** The package root above this module (`dist/` when built, `src/cli/` from source). */
function packageRoot(): string {
  for (const rel of ["..", "../.."]) {
    const dir = resolvePath(HERE, rel);
    if (existsSync(join(dir, "package.json"))) return realOf(dir);
  }
  return HERE;
}

/** The real machine. `npm view` reads the user's own registry, proxy and certificate settings. */
export function machine(io: CliIo): DoctorEnv {
  return {
    version: VERSION,
    nodeVersion: process.versions.node,
    root: packageRoot(),
    cwd: io.cwd(),
    home: io.env.HOME ?? io.env.USERPROFILE,
    path: io.env.PATH ?? io.env.Path ?? "",
    userAgent: io.env.npm_config_user_agent ?? "",
    platform: process.platform,
    load: (pkg) => import(pkg),
    latinFont: bundledFontPath,
    cjkFont,
    latest: () => {
      const r = spawnSync("npm", ["view", CORE, "version"], {
        cwd: io.cwd(),
        // Windows looks in the current folder before the PATH: an `npm.cmd` lying there must not run.
        env: { ...io.env, ...(process.platform === "win32" ? { NoDefaultCurrentDirectoryInExePath: "1" } : {}) },
        encoding: "utf8",
        timeout: REGISTRY_TIMEOUT_MS,
        shell: process.platform === "win32",
        stdio: ["ignore", "pipe", "ignore"],
      });
      return r.status === 0 ? r.stdout.trim() : null;
    },
  };
}

const MARK: Record<CheckStatus, string> = { ok: "✓", note: "!", missing: "-", unknown: "?", skipped: "-", fail: "✗" };

/** A path below the working directory, shortened for the human report. */
const shown = (path: string, cwd: string): string => {
  const rel = relative(cwd, path);
  return rel !== "" && !rel.startsWith("..") ? rel : path;
};

/** `doctor`: the report. Exit 1 when a check fails, else 0; a missing optional part is not a failure. */
export async function cmdDoctor(args: Args, io: CliIo, env: DoctorEnv = machine(io)): Promise<number> {
  const checks = await diagnose(env, args.checkUpdates === true);
  const ok = checks.every((c) => c.status !== "fail");
  if (args.json) {
    const install = { ...installOf(env.root), root: env.root };
    emitJson(io, { ok, version: env.version, install, checks }, "environment");
  } else {
    const lines = [`${CLI_NAME} ${env.version} (${env.root})`];
    for (const c of checks) {
      lines.push(`${MARK[c.status]} ${c.id}: ${c.message}`);
      for (const i of c.items ?? [])
        if (i.status !== "ok") lines.push(`    ${MARK[i.status]} ${shown(i.path, env.cwd)}: ${i.message}`);
      if (c.fix) lines.push(`    → ${c.fix}`);
    }
    io.stdout.write(`${lines.join("\n")}\n`);
  }
  return ok ? EXIT.OK : EXIT.INTERNAL;
}
