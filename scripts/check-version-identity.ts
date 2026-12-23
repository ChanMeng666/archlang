/**
 * Version identity: every committed file that declares a version of a shipped surface agrees with
 * its source of truth, or with the rule declared for it. One table, the pairs below; every other
 * pair is already a red test, listed here so nobody adds a second check for it:
 *
 *   - `packages/mcp` version == both `server.json` versions == the `.mcpb` manifest      packages/mcp/test/lockstep.test.ts, mcpb-manifest.test.ts
 *   - core range in `packages/mcp` and `editors/vscode` == "^" + root version            both lockstep tests; `npm run release:pin` moves it
 *   - `packages/archlang-3d` peer range == "^" + `MIN_CORE`                              packages/archlang-3d/test/package-meta.test.ts
 *   - `packages/web-component` peer range reaches what it uses                           packages/web-component/test/peer-range.test.ts
 *   - `packages/markdown` peer range admits the root version                             packages/markdown/test/plugins.test.ts
 *   - font-cjk exact pin in the root == the font package's version                       test/font-cjk-pins.test.ts
 *   - Claude plugin manifest and `gemini-extension.json` version == root version         test/claude-plugin.test.ts, test/agent-manifests.test.ts (gen drift)
 *   - marketplaces, `llms*.txt`, skills carry no version                                 test/agent-manifests.test.ts
 *   - `docs-site/public/arch-plan.js` names the core version                              `gen:arch-plan` drift
 *   - `docs-site/public/3d/manifest.json` records the versions that built the 3D assets   a build record, not a pin
 *   - by design unpinned: `docs-site`, `playground` (private, 0.0.0), `packages/mcp-worker`,
 *     `editors/vscode`'s own version (a decision per release, see its lockstep test)
 *
 * NEWLY checked here: `package-lock.json` mirrors every workspace manifest (version, and each
 * `@chanmeng666/*` range in every dependency map). `npm ci` tolerates a stale lock, so before this
 * check only `release:pin`'s own edit kept the two in step, and only for two workspaces.
 *
 *   tsx scripts/check-version-identity.ts [--root <dir>]
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

type Json = Record<string, unknown>;
const DEP_MAPS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const;
const SCOPE = "@chanmeng666/";

export interface VersionMismatch {
  readonly file: string;
  readonly field: string;
  readonly found: unknown;
  readonly expected: unknown;
}

export interface VersionInputs {
  /** workspace dir ("" for the root) -> its parsed `package.json` */
  readonly manifests: Readonly<Record<string, Json>>;
  /** the parsed `package-lock.json` */
  readonly lock: Json;
}

/** Pure: compare the lock's workspace entries against the manifests. */
export function checkVersionIdentity(input: VersionInputs): VersionMismatch[] {
  const out: VersionMismatch[] = [];
  const entries = (input.lock.packages ?? {}) as Record<string, Json>;
  const rootVersion = input.manifests[""]?.version;
  if (input.lock.version !== rootVersion) {
    out.push({ file: "package-lock.json", field: "version", found: input.lock.version, expected: rootVersion });
  }
  for (const key of Object.keys(entries).sort()) {
    if (
      key !== "" &&
      !key.startsWith("node_modules/") &&
      !key.includes("/node_modules/") &&
      !(key in input.manifests)
    ) {
      out.push({
        file: "package-lock.json",
        field: `packages["${key}"]`,
        found: "an entry",
        expected: "no entry: no such workspace",
      });
    }
  }
  for (const [dir, manifest] of Object.entries(input.manifests)) {
    const file = `package-lock.json packages["${dir}"]`;
    const entry = entries[dir];
    if (!entry) {
      out.push({
        file: "package-lock.json",
        field: `packages["${dir}"]`,
        found: undefined,
        expected: "an entry for the workspace",
      });
      continue;
    }
    if (entry.version !== manifest.version) {
      out.push({ file, field: "version", found: entry.version, expected: manifest.version });
    }
    for (const map of DEP_MAPS) {
      const want = (manifest[map] ?? {}) as Record<string, string>;
      const have = (entry[map] ?? {}) as Record<string, string>;
      const names = new Set([...Object.keys(want), ...Object.keys(have)].filter((n) => n.startsWith(SCOPE)));
      for (const n of [...names].sort()) {
        if (have[n] !== want[n]) out.push({ file, field: `${map}["${n}"]`, found: have[n], expected: want[n] });
      }
    }
  }
  return out;
}

export function describeMismatch(m: VersionMismatch): string {
  return `${m.file}: ${m.field} is ${JSON.stringify(m.found)}, expected ${JSON.stringify(m.expected)}`;
}

/** Read the real tree under `root`; workspaces come from the root manifest, never retyped. */
export function loadVersionInputs(root: string): VersionInputs {
  const readJson = (rel: string): Json => JSON.parse(readFileSync(resolve(root, rel), "utf8")) as Json;
  const rootPkg = readJson("package.json");
  const dirs = [""];
  for (const w of (rootPkg.workspaces ?? []) as string[]) {
    if (w.endsWith("/*")) {
      const base = w.slice(0, -2);
      for (const d of readdirSync(resolve(root, base), { withFileTypes: true })) {
        if (d.isDirectory() && existsSync(resolve(root, base, d.name, "package.json"))) dirs.push(`${base}/${d.name}`);
      }
    } else dirs.push(w);
  }
  const manifests: Record<string, Json> = {};
  for (const d of dirs) manifests[d] = d === "" ? rootPkg : readJson(`${d}/package.json`);
  return { manifests, lock: readJson("package-lock.json") };
}

function main(argv: string[]): number {
  let root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const i = argv.indexOf("--root");
  if (i >= 0 && argv[i + 1]) root = resolve(argv[i + 1]!);
  const bad = checkVersionIdentity(loadVersionInputs(root));
  for (const m of bad) process.stderr.write(`${describeMismatch(m)}\n`);
  if (bad.length === 0) process.stdout.write("version identity: package-lock.json mirrors every workspace manifest\n");
  return bad.length === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
