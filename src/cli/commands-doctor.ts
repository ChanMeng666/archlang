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
import { delimiter, dirname, join, relative, resolve as resolvePath } from "node:path";
import { spawnSync } from "node:child_process";
import { bundledFontPath, CJK_FONT_PACKAGE, cjkFont } from "../backends/font.js";
import { CLI_NAME } from "../manifest.js";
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

/** How the package at `root` was installed, and the folder that holds its `node_modules`. */
export function installOf(root: string): { kind: InstallKind; dir: string } {
  const at = root.search(/[\\/]node_modules[\\/]/);
  if (at < 0) return { kind: "checkout", dir: root };
  const dir = root.slice(0, at) || "/";
  if (/[\\/]_npx[\\/]/.test(root)) return { kind: "npx", dir };
  if (/[\\/](?:pnpm|yarn)[\\/]global(?:[\\/]|$)/i.test(dir)) return { kind: "global", dir };
  return { kind: existsSync(join(dir, "package.json")) ? "project" : "global", dir };
}

/** The command that puts `spec` where this copy of the CLI looks for it. */
function installCommand(spec: string, at: { kind: InstallKind; dir: string }): string {
  switch (at.kind) {
    case "checkout":
      return `run \`npm install\` in ${at.dir}`;
    case "project":
      return `run \`npm install "${spec}"\` in ${at.dir}`;
    case "global":
      return `run \`npm install -g "${spec}"\``;
    case "npx":
      return `npx keeps its own copy without it: run \`npm install -g ${CORE} --include=optional\`, then \`${CLI_NAME}\``;
  }
}

interface Ctx {
  env: DoctorEnv;
  pkg: Record<string, unknown>;
  at: { kind: InstallKind; dir: string };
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

/** npm, pnpm and Yarn launchers are short scripts; a program longer than this is not one. */
const LAUNCHER_MAX_BYTES = 8192;

interface OnPath {
  file: string;
  /** `this`: the running copy; `copy`: another ArchLang install; `other`: some other program. */
  owner: "this" | "copy" | "other";
  version?: string;
}

function ownerOf(file: string, root: string): OnPath {
  // Unix: npm links the command to `<package>/dist/cli.js`.
  let pkgRoot: string | undefined = resolvePath(dirname(realOf(file)), "..");
  if (readJson(join(pkgRoot, "package.json"))?.name !== CORE) {
    // Windows, pnpm and Yarn write a launcher that names the package folder.
    pkgRoot = undefined;
    const text = statSync(file).size <= LAUNCHER_MAX_BYTES ? readText(file) : null;
    if (!text?.replaceAll("\\", "/").includes(`${CORE}/`)) return { file, owner: "other" };
    for (const near of ["node_modules", ".."]) {
      const dir = join(dirname(file), near, CORE);
      if (existsSync(dir)) pkgRoot ??= realOf(dir);
    }
  }
  if (pkgRoot === undefined) return { file, owner: "copy" };
  const version = versionIn(pkgRoot);
  return { file, owner: pkgRoot === root ? "this" : "copy", ...(version === undefined ? {} : { version }) };
}

/** Every file the shell could run for `name`, in PATH order. */
function onPath(env: DoctorEnv, name: string): OnPath[] {
  const exts = env.platform === "win32" ? [".exe", ".cmd", ".bat"] : [""];
  const out: OnPath[] = [];
  const seen = new Set<string>();
  for (const dir of env.path.split(delimiter))
    for (const ext of exts) {
      const file = resolvePath(env.cwd, dir, name + ext);
      if (seen.has(file)) continue;
      seen.add(file);
      try {
        if (!statSync(file).isFile()) continue;
        accessSync(file, constants.X_OK);
        out.push(ownerOf(file, env.root));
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
    };
  const base = { id: "command", ...(first.version === undefined ? {} : { found: first.version }) };
  if (first.owner === "this")
    return { ...base, status: "ok", message: `\`${CLI_NAME}\` runs this copy (${first.file})` };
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

/** A plugin or extension that declares a version, against the CLI's own. */
function declared(path: string, version: unknown, cli: string): Item {
  if (typeof version !== "string") return { path, status: "unknown", message: "declares no version" };
  const c = compareVersions(version, cli);
  // Another file wrote this text: only a version is repeated, never what else it may hold.
  if (c === null) return { path, status: "unknown", message: "declares no readable version" };
  if (c === 0) return { path, status: "ok", message: `declares ${version}, as this CLI` };
  return { path, status: "note", message: `declares ${version}, ${c < 0 ? "older" : "newer"} than this CLI (${cli})` };
}

function checkSkills({ env }: Ctx): DoctorCheck {
  const items: Item[] = [];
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
        items.push({
          path,
          status: same ? "ok" : "note",
          message: same ? "the same text as this CLI ships" : "not the text this CLI ships",
        });
      }
  if (env.home) {
    const gemini = join(env.home, ".gemini/extensions/archlang/gemini-extension.json");
    if (existsSync(gemini)) items.push(declared(gemini, readJson(gemini)?.version, env.version));
    const plugins = readJson(join(env.home, ".claude/plugins/installed_plugins.json"))?.plugins;
    for (const [key, value] of Object.entries(isRecord(plugins) ? plugins : {})) {
      if (!key.startsWith("archlang@")) continue;
      for (const p of Array.isArray(value) ? value : [value])
        if (isRecord(p) && typeof p.installPath === "string")
          items.push(declared(p.installPath, p.version, env.version));
    }
  }
  if (items.length === 0)
    return {
      id: "skills",
      status: "ok",
      message: "no installed ArchLang skill or plugin found here or in the home folder",
    };
  const off = items.filter((i) => i.status !== "ok").length;
  return off === 0
    ? { id: "skills", status: "ok", message: `${items.length} installed skill or plugin file(s) match this CLI`, items }
    : {
        id: "skills",
        status: "note",
        message: `${off} of ${items.length} installed skill or plugin file(s) do not match this CLI`,
        fix: UPDATE_SKILLS,
        items,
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
      fix: `install ${CORE}@latest the way you installed this copy`,
    };
  return { id: "latest", status: "ok", found: latest, message: `${env.version} is up to date (npm has ${latest})` };
}

/** The whole report, in a fixed order. */
export async function diagnose(env: DoctorEnv, checkUpdates: boolean): Promise<DoctorCheck[]> {
  const ctx: Ctx = { env, pkg: readJson(join(env.root, "package.json")) ?? {}, at: installOf(env.root) };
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
    platform: process.platform,
    load: (pkg) => import(pkg),
    latinFont: bundledFontPath,
    cjkFont,
    latest: () => {
      const r = spawnSync("npm", ["view", CORE, "version"], {
        cwd: io.cwd(),
        env: { ...io.env },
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
