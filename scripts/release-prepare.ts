/**
 * Prepare a release in one command: every version, every changelog section, every generated file.
 *
 *   npm run release:prepare -- <core version> [--date YYYY-MM-DD] [--set <package dir>=<x.y.z>]…
 *                              [--keep <package dir>]… [--dry-run]
 *
 * Run it on a clean `release/<core version>` branch cut from `main` (that prefix makes the PR run every
 * CI leg, so its merge can be tagged at once: `scripts/ci-proven.mjs`). It:
 *   1. sets the root version and re-pins the shim, `server.json`, the extension's core range and the
 *      lockfile (`scripts/bump-lockstep.ts`);
 *   2. bumps each package of {@link SATELLITES} whose shipped files changed since the last `v*` tag and
 *      whose version did not: minor when its own changelog has more than fixes (the extension also when
 *      the core moves a minor), else patch. `--set` names a version, `--keep` leaves a package alone.
 *      The CJK font is not one of them: its version, exact pin and hash move together, by hand;
 *   3. cuts `[Unreleased]` into a dated section in the three changelogs, one heading of each kind;
 *   4. builds the core, runs `gen:all`, and builds the shim and the extension (they bundle or read it).
 * It commits nothing and pushes nothing. Still a person's or an agent's work: read the new CHANGELOG
 * section as published text, and walk `.claude/commands/release-check.md`.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pinLockstep } from "./bump-lockstep.js";
import { isDirectRun } from "./direct-run.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SEMVER = /^\d+\.\d+\.\d+$/;

/** Packages versioned on their own that a core release publishes, and what of each one ships. */
export const SATELLITES = [
  {
    dir: "packages/archlang-3d",
    changelog: "packages/archlang-3d/CHANGELOG.md",
    ships: ["src", "tsup.config.ts", "package.json", "README.md", "THIRD_PARTY_NOTICES"],
    always: false,
  },
  {
    dir: "packages/web-component",
    changelog: null,
    ships: ["src", "scripts/build.ts", "package.json", "README.md"],
    always: false,
  },
  {
    dir: "packages/markdown",
    changelog: null,
    ships: ["src", "tsconfig.build.json", "tsconfig.json", "package.json", "README.md", "LICENSE"],
    always: false,
  },
  // The extension bundles the core, so every core release is a new extension.
  { dir: "editors/vscode", changelog: "editors/vscode/CHANGELOG.md", ships: [], always: true },
] as const;

/** The order of the headings a section usually has; any other heading follows, as written. */
const ORDER = ["Breaking", "Added", "Changed", "Deprecated", "Removed", "Fixed", "Security"];

const parts = (v: string): [number, number, number] => {
  if (!SEMVER.test(v)) throw new Error(`not a x.y.z version: ${v}`);
  return v.split(".").map(Number) as [number, number, number];
};

/** Is `a` a later version than `b`? */
export function isLater(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)];
  return (x[0] - y[0] || x[1] - y[1] || x[2] - y[2]) > 0;
}

export function bump(version: string, kind: "minor" | "patch"): string {
  const [major, minor, patch] = parts(version);
  return kind === "minor" ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
}

/** The text between `## [Unreleased]` and the next `## ` heading. */
export function unreleasedOf(changelog: string): string {
  const m = /^## \[Unreleased\][^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(changelog);
  if (!m) throw new Error("no `## [Unreleased]` section");
  return m[1]!.trim();
}

/**
 * `changelog` with its `[Unreleased]` text under `## [version] - date`, and an empty `[Unreleased]` on
 * top. Repeated `### Kind` headings become one, in the order of Keep a Changelog; text before the first
 * heading stays first. `fallback` is the section's body when nothing was written.
 */
export function cutSection(changelog: string, version: string, date: string, fallback?: string): string {
  if (changelog.includes(`\n## [${version}]`)) throw new Error(`the changelog already has a [${version}] section`);
  const body = unreleasedOf(changelog) || fallback;
  if (!body) throw new Error("`[Unreleased]` is empty: write the release's entries first");
  // The added newline keeps a body that opens with a heading from being read as the intro.
  const [intro, ...sections] = `\n${body}`.split(/^(?=### )/m);
  const kinds = new Map<string, string[]>();
  for (const s of sections) {
    const nl = s.indexOf("\n");
    const kind = (nl < 0 ? s : s.slice(0, nl)).slice(4).trim();
    const text = nl < 0 ? "" : s.slice(nl).trim();
    if (text) kinds.set(kind, [...(kinds.get(kind) ?? []), text]);
  }
  const blocks = [
    ...(intro!.trim() ? [intro!.trim()] : []),
    ...[...ORDER.filter((k) => kinds.has(k)), ...[...kinds.keys()].filter((k) => !ORDER.includes(k))].map(
      (k) => `### ${k}\n\n${kinds.get(k)!.join("\n")}`,
    ),
  ];
  const at = changelog.search(/^## \[Unreleased\]/m);
  const head = changelog.slice(at, changelog.indexOf("\n", at) + 1);
  const rest = changelog.slice(at + head.length);
  const next = rest.search(/^## /m);
  const tail = next < 0 ? "" : `\n${rest.slice(next)}`;
  return `${changelog.slice(0, at)}${head}\n## [${version}] - ${date}\n\n${blocks.join("\n\n")}\n${tail}`;
}

/** `text` with the `version` of one `package-lock.json` entry set. */
export function setLockVersion(text: string, dir: string, version: string): string {
  const at = text.indexOf(`\n    "${dir}": {`);
  const m = at < 0 ? null : /"version": "([^"]*)"/.exec(text.slice(at));
  if (!m) throw new Error(`package-lock.json: no entry for ${dir}`);
  const from = at + m.index;
  return `${text.slice(0, from)}"version": "${version}"${text.slice(from + m[0].length)}`;
}

const setVersion = (manifest: string, version: string): string =>
  manifest.replace(/^( {2}"version": ")[^"]*(")/m, (_, a, b) => `${a}${version}${b}`);

function run(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")}: ${r.stderr || r.error?.message}`);
  return r.stdout.trim();
}

/** `npm run <script>`, its output shown; `script` is one of this file's own constants. */
function npmRun(script: string): void {
  const r = spawnSync(`npm run ${script}`, { cwd: ROOT, stdio: "inherit", shell: true });
  if (r.status !== 0) throw new Error(`npm run ${script} failed`);
}

function main(argv: string[]): void {
  const all = (name: string) => argv.flatMap((a, i) => (a === name && argv[i + 1] ? [argv[i + 1]!] : []));
  const version = argv[0] ?? "";
  const dry = argv.includes("--dry-run");
  const date = all("--date")[0] ?? new Date().toISOString().slice(0, 10);
  const set = new Map(all("--set").map((s) => s.split("=") as [string, string]));
  const keep = new Set(all("--keep"));
  for (const dir of [...set.keys(), ...keep])
    if (!SATELLITES.some((s) => s.dir === dir)) throw new Error(`unknown package ${dir}`);

  const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");
  const write = (rel: string, text: string) => {
    if (!dry) writeFileSync(resolve(ROOT, rel), text);
  };
  const current = JSON.parse(read("package.json")).version as string;
  if (!isLater(version, current)) throw new Error(`${version} is not later than ${current}`);
  if (!dry && run("git", ["status", "--porcelain"])) throw new Error("the working tree is not clean");
  const tag = run("git", ["describe", "--tags", "--abbrev=0", "--match", "v[0-9]*"]);
  const minor = parts(version)[2] === 0;

  // Compute every changelog first, so an empty or malformed one stops before anything is written.
  const writes = new Map<string, string>();
  const cut = (file: string, to: string, fallback?: string) => {
    try {
      writes.set(file, cutSection(read(file), to, date, fallback));
    } catch (e) {
      throw new Error(`${file}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  cut("CHANGELOG.md", version);
  const bumps: { dir: string; from: string; to: string }[] = [];
  for (const { dir, changelog, ships, always } of SATELLITES) {
    const from = JSON.parse(read(`${dir}/package.json`)).version as string;
    const released = JSON.parse(run("git", ["show", `${tag}:${dir}/package.json`])).version as string;
    const shipped =
      ships.length > 0 && run("git", ["diff", "--name-only", tag, "--", ...ships.map((f) => `${dir}/${f}`)]);
    const wanted = set.get(dir);
    if (keep.has(dir)) continue;
    const text = changelog ? read(changelog) : "";
    const notes = changelog ? unreleasedOf(text) : "";
    if (!wanted && from !== released) {
      // An earlier PR moved the version; its notes still need their section.
      // Notes beside a section already cut for it would publish unannounced: `cut` refuses, naming the file.
      if (changelog && notes) cut(changelog, from);
      continue;
    }
    if (!wanted && !always && !shipped) continue;
    const grew = /^### (?!Fixed|Security)/m.test(notes);
    const to = wanted ?? bump(from, grew || (always && minor) ? "minor" : "patch");
    if (!isLater(to, from)) throw new Error(`${dir}: ${to} is not later than ${from}`);
    bumps.push({ dir, from, to });
    if (changelog) {
      // Only the extension has something to say when nobody wrote a line: it carries the new core.
      const rebundled = `### Changed\n\n- **Rebundled the core at \`@chanmeng666/archlang@${version}\`.**`;
      cut(changelog, to, always ? rebundled : undefined);
    }
  }

  write("package.json", setVersion(read("package.json"), version));
  // `--dry-run` left the root version alone; pinLockstep only reports then.
  for (const e of pinLockstep(ROOT, version, { write: !dry }))
    console.log(`${e.file} ${e.field}: ${e.from} -> ${e.to}`);
  for (const { dir, from, to } of bumps) {
    write(`${dir}/package.json`, setVersion(read(`${dir}/package.json`), to));
    write("package-lock.json", setLockVersion(read("package-lock.json"), dir, to));
    console.log(`${dir}: ${from} -> ${to}`);
  }
  for (const [file, text] of writes) {
    write(file, text);
    console.log(`${file}: section cut, dated ${date}`);
  }
  if (dry) return;
  try {
    for (const s of ["build", "gen:all", "mcp:build:only", "vscode:build:only"]) npmRun(s);
  } catch (e) {
    throw new Error(
      `${e instanceof Error ? e.message : String(e)}. The bumps are written: undo them (git restore .) before a retry`,
    );
  }
  console.log(
    `\nPrepared ${version} (changes since ${tag}). Next: read the [${version}] section as published text, ` +
      "commit, `npm run check:quick`, and open the PR from a `release/` branch.",
  );
}

if (isDirectRun(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`release-prepare: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}
