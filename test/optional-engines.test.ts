/**
 * Every package the core's `optionalDependencies` bring runs on the oldest Node the core supports (card TR58).
 *
 * npm skips an optional dependency when the `engines` of anything it needs leave out the running Node or npm.
 * It says nothing and exits 0, so a PDF or a PNG export goes missing on that Node. CI's own Node 18 legs cannot
 * see it: the playground has pdfkit as an ordinary dependency, which npm installs whatever `engines` says.
 * (pdfkit 0.21 was that case: fontkit 3, linebreak 2 and `@noble` 2 ask for Node 20.)
 *
 * Read from `package-lock.json` alone: nothing is installed and nothing is fetched. What it cannot see:
 * - a newer release a range also allows. A user's npm takes the newest one; this sees it when the lockfile does.
 * - a Node between the core's oldest and today's: `18 || 22` passes here and leaves Node 20 out.
 * - an npm other than the one that oldest Node came with (`BUNDLED_NPM`).
 * - `os`, `cpu` and `libc`, which npm skips by as well, and a package that installs and then fails to run.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface LockEntry {
  version?: string;
  link?: boolean;
  resolved?: string;
  engines?: { node?: string; npm?: string };
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
}
type Packages = Record<string, LockEntry>;
type Version = [number, number, number];

const compare = (a: Version, b: Version): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The half-open span `[from, to)` one comparator allows. A form this cannot read throws: no guess passes. */
function span(comparator: string): [from: Version, to: Version] {
  const m = /^(>=|<=|>|<|=|\^|~)?v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?$/.exec(comparator);
  if (!m) throw new Error(`unread engines comparator "${comparator}"`);
  const given = [m[2], m[3], m[4]].map((n) => (n === undefined || /[xX*]/.test(n) ? undefined : Number(n)));
  const ZERO: Version = [0, 0, 0];
  const END: Version = [Infinity, 0, 0];
  const [major, minor, patch] = given;
  if (major === undefined) return [ZERO, END];
  const low: Version = [major, minor ?? 0, patch ?? 0];
  /** The first version after every one the written digits cover: `18` covers 18.x.x. */
  const past: Version =
    minor === undefined ? [major + 1, 0, 0] : patch === undefined ? [major, minor + 1, 0] : [major, minor, patch + 1];
  switch (m[1]) {
    case ">=":
      return [low, END];
    case ">":
      return [past, END];
    case "<":
      return [ZERO, low];
    case "<=":
      return [ZERO, past];
    case "~":
      return [low, minor === undefined ? past : [major, minor + 1, 0]];
    case "^":
      if (major > 0 || minor === undefined) return [low, [major + 1, 0, 0]];
      return [low, minor > 0 || patch === undefined ? [0, minor + 1, 0] : past];
    default:
      return [low, past];
  }
}

/** Whether an `engines` range takes `version`: any `||` part whose every comparator does. */
function takes(range: string, version: Version): boolean {
  return range.split("||").some((part) => {
    const comparators = part
      .trim()
      .replace(/(>=|<=|>|<|=|\^|~)\s+/g, "$1")
      .split(/\s+/)
      .filter((c) => c !== "");
    // Read them all before judging, so an unread one is never hidden behind a refusal.
    return comparators.map(span).every(([from, to]) => compare(from, version) <= 0 && compare(version, to) < 0);
  });
}

/** The oldest Node of the core's own `engines`, which is written as one `>=`. */
function floorOf(range: string | undefined): Version {
  const m = /^>=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(range ?? "");
  if (!m) throw new Error(`the core's engines.node "${range}" is not one ">="`);
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

/** The npm each oldest Node came with (nodejs.org/dist/index.json). Raising the core's floor adds its own line. */
const BUNDLED_NPM: Record<string, Version> = { "18.0.0": [8, 6, 0] };

/** Where `name` resolves from the package at `at`, as Node looks it up: its own folder, then each one above. */
function resolveFrom(packages: Packages, at: string, name: string): string | undefined {
  for (let dir = at; ; dir = dir.slice(0, Math.max(0, dir.lastIndexOf("/node_modules/")))) {
    const key = `${dir === "" ? "" : `${dir}/`}node_modules/${name}`;
    const entry = packages[key];
    if (entry) return entry.link ? entry.resolved : key;
    if (dir === "") return undefined;
  }
}

/** One package needing another. npm gives up on an `optional` one alone; any other takes its dependent with it. */
interface Edge {
  from: string;
  to: string;
  optional: boolean;
}

/**
 * What npm leaves out when it cannot install the package at `key`: it climbs from there through every dependent
 * that needs it, and stops where a dependent has it as optional. Each is named with the dependents that stay.
 */
function leftOut(packages: Packages, edges: readonly Edge[], key: string): string {
  const gone = new Set([key]);
  // A Set grows while it is walked, and takes each package once, so a cycle ends.
  for (const at of gone) for (const e of edges) if (e.to === at && !e.optional) gone.add(e.from);
  const named: string[] = [];
  for (const at of gone) {
    const from = edges.filter((e) => e.to === at && e.optional && !gone.has(e.from)).map((e) => e.from);
    if (from.length === 0) continue;
    const stay = [...new Set(from)].filter((f) => f !== "").map((f) => nameOf(packages, f));
    named.push(
      `${nameOf(packages, at)}${stay.length > 0 ? ` (${stay.join(" and ")} ${stay.length > 1 ? "stay" : "stays"})` : ""}`,
    );
  }
  return named.join(" and ");
}

/** A package's own name from its key; a linked workspace's is the name it is linked under. */
function nameOf(packages: Packages, key: string): string {
  const at = key.lastIndexOf("node_modules/");
  if (at >= 0) return key.slice(at + "node_modules/".length);
  const link = Object.keys(packages).find((k) => packages[k]!.link && packages[k]!.resolved === key);
  return link ? nameOf(packages, link) : key;
}

/** Every package under the core's optional dependencies, and a line for each that leaves the core's floor out. */
function checkOptional(packages: Packages): { seen: string[]; problems: string[] } {
  const core = packages[""]!;
  const node = floorOf(core.engines?.node);
  const npm = BUNDLED_NPM[node.join(".")];
  if (!npm) throw new Error(`BUNDLED_NPM has no npm for Node ${node.join(".")}`);
  const seen = new Map<string, string[]>();
  const edges: Edge[] = [];
  const problems: string[] = [];
  const visit = (at: string, name: string, via: string[], optional: boolean, mayMiss = false): void => {
    const key = resolveFrom(packages, at, name);
    if (key === undefined) {
      if (!mayMiss) problems.push(`${[...via, name].join(" > ")}: not in package-lock.json`);
      return;
    }
    edges.push({ from: at, to: key, optional });
    if (seen.has(key)) return;
    const path = [...via, name];
    seen.set(key, path);
    const entry = packages[key]!;
    const loose = entry.optionalDependencies ?? {};
    for (const dep of Object.keys({ ...entry.dependencies, ...loose }))
      visit(key, dep, path, Object.hasOwn(loose, dep));
    for (const dep of Object.keys(entry.peerDependencies ?? {})) {
      const spare = entry.peerDependenciesMeta?.[dep]?.optional === true;
      visit(key, dep, path, spare, spare);
    }
  };
  for (const name of Object.keys(core.optionalDependencies ?? {})) visit("", name, [], true);
  // Judged once every edge is known: a package two others bring is left out with both.
  for (const [key, path] of seen) {
    const { version, engines } = packages[key]!;
    const needs: string[] = [];
    if (engines?.node !== undefined && !takes(engines.node, node)) needs.push(`Node ${engines.node}`);
    if (engines?.npm !== undefined && !takes(engines.npm, npm)) needs.push(`npm ${engines.npm}`);
    if (needs.length > 0)
      problems.push(
        `${path.at(-1)}@${version} (${path.join(" > ")}) needs ${needs.join(" and ")}, and the core supports Node ${core.engines!.node}: Node ${node.join(".")} with its npm ${npm.join(".")} leaves out ${leftOut(packages, edges, key)} without an error`,
      );
  }
  return { seen: [...seen.keys()], problems };
}

const read = (file: string): unknown => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));

describe("the core's optional dependencies run on the oldest Node it supports", () => {
  it("every package they bring takes that Node", () => {
    const { packages } = read("package-lock.json") as { packages: Packages };
    const manifest = read("package.json") as LockEntry;
    // The lockfile speaks for this manifest.
    expect(packages[""]!.optionalDependencies).toEqual(manifest.optionalDependencies);
    expect(packages[""]!.engines).toEqual(manifest.engines);
    const { seen, problems } = checkOptional(packages);
    expect(problems).toEqual([]);
    const direct = Object.keys(manifest.optionalDependencies!).map((name) => resolveFrom(packages, "", name)!);
    expect(seen).toEqual(expect.arrayContaining(direct));
    // The walk went past the first level.
    expect(seen.length).toBeGreaterThan(direct.length);
  });

  const lock = (entries: Packages): Packages => ({
    "": { engines: { node: ">=18" }, optionalDependencies: { pdf: "1", font: "1" } },
    "node_modules/pdf": { version: "1.0.0", dependencies: { deep: "2", fine: "1" } },
    "node_modules/fine": { version: "1.1.0", engines: { node: ">=18", npm: ">=8" }, dependencies: { pdf: "1" } },
    "node_modules/deep": { version: "1.0.0", engines: { node: "*" } },
    "node_modules/pdf/node_modules/deep": { version: "2.0.0", engines: { node: ">=18" } },
    "node_modules/font": { link: true, resolved: "packages/font" },
    "packages/font": { version: "1.0.1", engines: { node: ">=18" } },
    "node_modules/unrelated": { version: "1.0.0", engines: { node: ">=24" } },
    ...entries,
  });
  const problemsOf = (entries: Packages) => checkOptional(lock(entries)).problems;
  const WITH = "and the core supports Node >=18: Node 18.0.0 with its npm 8.6.0 leaves out";
  const DEEP = "node_modules/pdf/node_modules/deep";

  it("names the package that leaves it out, wherever it sits in the tree", () => {
    expect(problemsOf({})).toEqual([]);
    expect(problemsOf({ [DEEP]: { version: "2.0.0", engines: { node: ">= 20.19.0" } } })).toEqual([
      `deep@2.0.0 (pdf > deep) needs Node >= 20.19.0, ${WITH} pdf without an error`,
    ]);
    expect(problemsOf({ "packages/font": { version: "1.0.1", engines: { node: ">=22" } } })).toEqual([
      `font@1.0.1 (font) needs Node >=22, ${WITH} font without an error`,
    ]);
    const peers = { peerDependencies: { host: "1", extra: "1" }, peerDependenciesMeta: { extra: { optional: true } } };
    expect(problemsOf({ [DEEP]: { version: "2.0.0", ...peers } })).toEqual([
      "pdf > deep > host: not in package-lock.json",
    ]);
  });

  // Each as npm 10.8.2 on Node 18.20.8 was seen to install it.
  it("says what npm leaves out: an optional package alone, or all that needs the one that fails", () => {
    const old = { version: "3.0.0", engines: { node: ">=20" } };
    // `deep` can do without it, so it goes alone.
    expect(
      problemsOf({ [DEEP]: { version: "2.0.0", optionalDependencies: { binary: "3" } }, "node_modules/binary": old }),
    ).toEqual([`binary@3.0.0 (pdf > deep > binary) needs Node >=20, ${WITH} binary (deep stays) without an error`]);
    // `mid` needs it, and `deep` can do without `mid`: both go, and `mid` is what `deep` is left without.
    const mid = { version: "1.0.0", dependencies: { binary: "3" } };
    const under = { [DEEP]: { version: "2.0.0", optionalDependencies: { mid: "1" } }, "node_modules/mid": mid };
    expect(problemsOf({ ...under, "node_modules/binary": old })).toEqual([
      `binary@3.0.0 (pdf > deep > mid > binary) needs Node >=20, ${WITH} mid (deep stays) without an error`,
    ]);
    // `font` needs `mid` too, and goes with it, though the path shown is the first one.
    const font = { version: "1.0.1", dependencies: { mid: "1" } };
    expect(problemsOf({ ...under, "node_modules/binary": old, "packages/font": font })).toEqual([
      `binary@3.0.0 (pdf > deep > mid > binary) needs Node >=20, ${WITH} mid (deep stays) and font without an error`,
    ]);
  });

  it("reads `engines.npm` against the npm that Node came with", () => {
    const deep = (engines: LockEntry["engines"]) => problemsOf({ [DEEP]: { version: "2.0.0", engines } });
    for (const npm of ["*", ">=6", "^8", ">= 8.6.0"]) expect(deep({ node: ">=18", npm }), npm).toEqual([]);
    expect(deep({ npm: ">=8.6.1" })).toEqual([
      `deep@2.0.0 (pdf > deep) needs npm >=8.6.1, ${WITH} pdf without an error`,
    ]);
    expect(deep({ node: ">=20", npm: ">=10" })).toEqual([
      `deep@2.0.0 (pdf > deep) needs Node >=20 and npm >=10, ${WITH} pdf without an error`,
    ]);
    expect(() => checkOptional(lock({ "": { engines: { node: ">=22" } } }))).toThrow(
      /BUNDLED_NPM has no npm for Node 22/,
    );
  });

  it("reads the forms `engines` is written in, and refuses one it cannot", () => {
    const at = (range: string) => takes(range, [18, 0, 0]);
    for (const yes of ["*", "", ">=18", ">= 10", "18", "18.x", "18 || 20 || >=22", "^18.0.0 || >=20.0.0", ">=v12.22.7"])
      expect(at(yes), yes).toBe(true);
    for (const yes of ["~18.0", "<=18", ">=16 <19", ">17", "=18.0.0"]) expect(at(yes), yes).toBe(true);
    for (const no of [
      ">=18.0.1",
      ">18",
      "<18",
      "^18.1",
      "20 || >=22",
      ">=20.17.0",
      "^17",
      "~18.1.0",
      ">=16 <18",
      "18.0.1",
    ])
      expect(at(no), no).toBe(false);
    for (const bad of ["lts", ">=16 - 20", "16 || >=next", ">=18.0.0-rc.1"])
      expect(() => at(bad), bad).toThrow(/unread/);
    for (const odd of ["18", ">=18 <20", undefined]) expect(() => floorOf(odd)).toThrow(/not one/);
  });
});
