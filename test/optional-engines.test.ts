/**
 * Every package the core's `optionalDependencies` bring runs on the oldest Node the core supports (card TR58).
 *
 * npm skips an optional dependency when the `engines.node` of anything in its tree leaves the running Node out.
 * It says nothing and exits 0, so a PDF or a PNG export goes missing on that Node. CI's own Node 18 legs cannot
 * see it: the playground has pdfkit as an ordinary dependency, which npm installs whatever `engines` says.
 * (pdfkit 0.21 was that case: fontkit 3, linebreak 2 and `@noble` 2 ask for Node 20.)
 *
 * Read from `package-lock.json` alone: nothing is installed and nothing is fetched. So it speaks for the versions
 * the lockfile holds; a newer one that a range also allows is seen when the lockfile takes it.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface LockEntry {
  version?: string;
  link?: boolean;
  resolved?: string;
  engines?: { node?: string };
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

/** Whether an `engines.node` range takes `node`: any `||` part whose every comparator does. */
function takes(range: string, node: Version): boolean {
  return range.split("||").some((part) => {
    const comparators = part
      .trim()
      .replace(/(>=|<=|>|<|=|\^|~)\s+/g, "$1")
      .split(/\s+/)
      .filter((c) => c !== "");
    // Read them all before judging, so an unread one is never hidden behind a refusal.
    return comparators.map(span).every(([from, to]) => compare(from, node) <= 0 && compare(node, to) < 0);
  });
}

/** The oldest Node of the core's own `engines`, which is written as one `>=`. */
function floorOf(range: string | undefined): Version {
  const m = /^>=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(range ?? "");
  if (!m) throw new Error(`the core's engines.node "${range}" is not one ">="`);
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

/** Where `name` resolves from the package at `at`, as Node looks it up: its own folder, then each one above. */
function resolveFrom(packages: Packages, at: string, name: string): string | undefined {
  for (let dir = at; ; dir = dir.slice(0, Math.max(0, dir.lastIndexOf("/node_modules/")))) {
    const key = `${dir === "" ? "" : `${dir}/`}node_modules/${name}`;
    const entry = packages[key];
    if (entry) return entry.link ? entry.resolved : key;
    if (dir === "") return undefined;
  }
}

/** Every package under the core's optional dependencies, and a line for each that leaves the core's floor out. */
function checkOptional(packages: Packages): { seen: string[]; problems: string[] } {
  const core = packages[""]!;
  const node = floorOf(core.engines?.node);
  const seen = new Set<string>();
  const problems: string[] = [];
  const visit = (at: string, name: string, via: string[], mayMiss: boolean): void => {
    const key = resolveFrom(packages, at, name);
    if (key === undefined) {
      if (!mayMiss) problems.push(`${[...via, name].join(" > ")}: not in package-lock.json`);
      return;
    }
    if (seen.has(key)) return;
    seen.add(key);
    const entry = packages[key]!;
    const path = [...via, name];
    const range = entry.engines?.node;
    if (range !== undefined && !takes(range, node))
      problems.push(
        `${name}@${entry.version} (${path.join(" > ")}) needs Node ${range}, and the core supports ${core.engines!.node}: on Node ${node.join(".")} npm leaves ${path[0]} out without an error`,
      );
    for (const dep of Object.keys({ ...entry.dependencies, ...entry.optionalDependencies }))
      visit(key, dep, path, false);
    for (const dep of Object.keys(entry.peerDependencies ?? {}))
      visit(key, dep, path, entry.peerDependenciesMeta?.[dep]?.optional === true);
  };
  for (const name of Object.keys(core.optionalDependencies ?? {})) visit("", name, [], false);
  return { seen: [...seen], problems };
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
    for (const name of Object.keys(manifest.optionalDependencies!))
      expect(
        seen.some((key) => key === `node_modules/${name}` || packages[`node_modules/${name}`]?.resolved === key),
        name,
      ).toBe(true);
    // pdfkit's own dependencies are among them, so the walk went past the first level.
    expect(seen).toContain("node_modules/fontkit");
    expect(seen).toContain("node_modules/unicode-trie");
    expect(problems).toEqual([]);
  });

  it("names the package that leaves it out, wherever it sits in the tree", () => {
    const packages: Packages = {
      "": { engines: { node: ">=18" }, optionalDependencies: { pdf: "1", font: "1" } },
      "node_modules/pdf": { version: "1.0.0", dependencies: { deep: "2", fine: "1" } },
      "node_modules/fine": { version: "1.1.0", engines: { node: ">=18" }, dependencies: { pdf: "1" } },
      "node_modules/deep": { version: "1.0.0", engines: { node: "*" } },
      "node_modules/pdf/node_modules/deep": {
        version: "2.0.0",
        engines: { node: ">= 20.19.0" },
        optionalDependencies: { binary: "1" },
        peerDependencies: { host: "1", extra: "1" },
        peerDependenciesMeta: { extra: { optional: true } },
      },
      "node_modules/binary": { version: "1.0.0", engines: { node: "^16 || >=18.1" } },
      "node_modules/font": { link: true, resolved: "packages/font" },
      "packages/font": { version: "1.0.1", engines: { node: ">=22" } },
      "node_modules/unrelated": { version: "1.0.0", engines: { node: ">=24" } },
    };
    const { problems } = checkOptional(packages);
    const tail = (name: string) => `and the core supports >=18: on Node 18.0.0 npm leaves ${name} out without an error`;
    expect(problems).toEqual([
      `deep@2.0.0 (pdf > deep) needs Node >= 20.19.0, ${tail("pdf")}`,
      `binary@1.0.0 (pdf > deep > binary) needs Node ^16 || >=18.1, ${tail("pdf")}`,
      "pdf > deep > host: not in package-lock.json",
      `font@1.0.1 (font) needs Node >=22, ${tail("font")}`,
    ]);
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
