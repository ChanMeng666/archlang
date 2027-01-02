/**
 * Lockstep gates for `packages/mcp` — the manifests, the dep range, and the
 * resource list that a build/publish silently gets wrong.
 *
 * Every assertion here encodes a failure that has actually happened or that the
 * iron laws in AGENTS.md exist to prevent:
 *
 * - a version bumped in `package.json` but not in BOTH of `server.json`'s version
 *   fields → the release workflow `npm view`-skips the publish and the change never
 *   ships (the law: "a prose-only change publishes ONLY with a version bump");
 * - `mcpName` drifting from `server.json`'s `name` → registry.modelcontextprotocol.io
 *   identity-checks them and rejects the publish (the 0.1.0 → 0.1.1 fix);
 * - the core dep range resolving NEWER than the resources baked in at pack time —
 *   the 0.2.2 staleness class;
 * - a resource added to the copy script but not registered in the server (or the
 *   reverse), so `dist/` and the served set disagree.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  CORE,
  coreSubpaths,
  missingExports,
  rangeMinimum,
  serverCoreSubpaths,
  waitForCoreExports,
} from "../scripts/check-core-exports.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const MCP = resolve(HERE, "..");
const REPO = resolve(MCP, "..", "..");

const readJson = (p: string): Record<string, any> => JSON.parse(readFileSync(p, "utf8"));
const readText = (p: string): string => readFileSync(p, "utf8");

const pkg = readJson(resolve(MCP, "package.json"));
const serverJson = readJson(resolve(MCP, "server.json"));
const rootPkg = readJson(resolve(REPO, "package.json"));

describe("server.json ↔ package.json", () => {
  it("BOTH of server.json's version fields equal the package version", () => {
    // There are two, and missing the second is the whole failure mode: the registry
    // manifest's own `version` and the npm package coordinate's `version`.
    expect(serverJson.version).toBe(pkg.version);
    expect(Array.isArray(serverJson.packages)).toBe(true);
    expect(serverJson.packages.length).toBeGreaterThan(0);
    for (const p of serverJson.packages) expect(p.version).toBe(pkg.version);
    // Guard the guard: if a future schema adds a third `version`, this catches it.
    const versionFields = JSON.stringify(serverJson).match(/"version":/g) ?? [];
    expect(versionFields.length).toBe(1 + serverJson.packages.length);
  });

  it("server.json `name` equals package.json `mcpName` (the registry identity check)", () => {
    expect(typeof pkg.mcpName).toBe("string");
    expect(typeof serverJson.name).toBe("string");
    expect(serverJson.name).toBe(pkg.mcpName);
    // The namespace is case-sensitive and matched against the GitHub login.
    expect(serverJson.name).toMatch(/^io\.github\.ChanMeng666\//);
  });

  it("server.json names the published npm package and stays inside the registry's limits", () => {
    for (const p of serverJson.packages) expect(p.identifier).toBe(pkg.name);
    // The registry caps a server `description` at 100 characters.
    expect(serverJson.description.length).toBeLessThanOrEqual(100);
  });

  it("server.json description does not claim DXF or PDF for the MCP tools", () => {
    const desc = serverJson.description.toLowerCase();
    expect(desc).not.toMatch(/\bdxf\b/);
    expect(desc).not.toMatch(/\bpdf\b/);
  });

  it("distinguishes the MCP compile formats from the CLI, library and playground exports", () => {
    const capabilities = readText(resolve(MCP, "capabilities.md"));
    const guide = readText(resolve(REPO, "docs-site/mcp.md")).replaceAll(/\s+/g, " ");
    expect(capabilities).toContain("The MCP `compile` tool does not return `dxf` or `pdf`.");
    expect(capabilities).toContain(
      "- `dxf`: CLI, library (`toDxf()`), playground download, or a hosted download URL (the hosted server's `link` returns it as `dxf.url`; the npm server's does not), no dependency",
    );
    expect(capabilities).toContain(
      "- `pdf`: vector PDF from the CLI or Node.js library (`toPdf()`) needs the optional `pdfkit`. The playground download is the same vector PDF, made in the browser; a plan with text its one font lacks (CJK) is saved there as a picture.",
    );
    expect(guide).toContain("The MCP `compile` tool does not return DXF or PDF.");
    expect(guide).toContain("DXF or PDF from the [playground](https://playground.archlang.uk) download menu");
    expect(guide).toContain("The PDF is vector, made in your browser.");
    expect(guide).toContain("A plan with Chinese, Japanese or Korean text is saved as a picture");
    expect(guide).toContain(
      "[CLI](/cli) and [JavaScript library](/javascript) export DXF (`toDxf()`) and, with the optional `pdfkit` package in Node.js, vector PDF (`toPdf()`)",
    );
    expect(capabilities + guide).not.toMatch(/CLI only|only from the CLI/i);
  });
});

describe("core dep range ↔ the core's version", () => {
  it('dependencies["@chanmeng666/archlang"] is exactly "^" + the root package version', () => {
    // INTENTIONAL FRICTION. This is a STRING equality, not a semver-satisfies check,
    // and that is the point: `^1.14.0` happily *resolves* to a 1.24 core, which is
    // exactly how 0.2.2 came to serve a v1.19 spec and a v1.19 grammar next to a
    // current compiler. The resources in dist/ are baked at PACK time, so the only
    // safe posture is that every core release turns this package RED until someone
    // consciously re-pins the range, rebuilds the resources, and bumps the shim's
    // version. Do NOT relax this to a range check to make a core release green — the
    // red IS the reminder that the baked context needs refreshing.
    expect(pkg.dependencies["@chanmeng666/archlang"]).toBe(`^${rootPkg.version}`);
  });

  it("every core subpath the server loads is one the pinned core range guarantees", () => {
    // `link` imports `@chanmeng666/archlang/link`, which no published core up to 1.42.1 exports.
    // The root package.json is the core that ships it, so the range's minimum must be at least the
    // root version (the equality above implies it; this names the reason). THE ROOT VERSION MUST
    // BE BUMPED to the release that first exports `./link`, and that core published, BEFORE this
    // shim publishes. `release.yml` publishes core first, and `check-core-exports.ts` refuses the
    // shim when npm's copy of the range's minimum lacks a subpath (a dispatch run skips the core).
    const server = readText(resolve(MCP, "src", "server.ts"));
    const tools = readText(resolve(MCP, "src", "tools.ts"));
    const subpaths = serverCoreSubpaths(MCP);
    expect(subpaths).toEqual([...new Set([...coreSubpaths(server), ...coreSubpaths(tools)])].sort());
    // Both imports belong to the guarded loader. The handler must not load share again.
    expect(coreSubpaths(server)).toContain("./link");
    expect(coreSubpaths(server)).toContain("./share");
    expect(coreSubpaths(tools)).not.toContain("./share");
    expect(subpaths).toContain("./share");
    expect(missingExports(subpaths, { "./link": {} })).toContain("./share");
    // The runtime `import("…/link")` call, not the type-only `typeof import("…/link")` beside it.
    expect(subpaths).toContain("./link");
    for (const s of subpaths) expect(rootPkg.exports?.[s], `the root package does not export ${s}`).toBeTruthy();
    const min = rangeMinimum(String(pkg.dependencies["@chanmeng666/archlang"]));
    const parts = (v: string) => v.split(".").map((n) => Number.parseInt(n, 10));
    const [a, b] = [parts(min), parts(rootPkg.version)];
    const cmp = a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!;
    expect(cmp, `core range minimum ${min} is below the root version ${rootPkg.version}`).toBeGreaterThanOrEqual(0);
    // Loaded lazily, never at module load: a host that resolved an older core keeps every other
    // tool, and `link` answers with the version it needs as data. Any top-level
    // `import … "…/link"` (named or bare) loads it at startup; `import type` is erased.
    for (const source of [server, tools])
      expect(source).not.toMatch(/^import(?!\s+type\b)[^;]*["']@chanmeng666\/archlang\/(?:link|share)["']/m);
  });

  it("the release gate reads runtime subpaths only and refuses a core that lacks one", () => {
    const typeOnly = 'let x: typeof import("@chanmeng666/archlang/link");';
    expect(coreSubpaths(typeOnly)).toEqual([]);
    expect(coreSubpaths(`${typeOnly}\nconst m = await import("@chanmeng666/archlang/link");`)).toEqual(["./link"]);
    expect(
      coreSubpaths('import { a } from "@chanmeng666/archlang/x";\nimport type { B } from "@chanmeng666/archlang/y";'),
    ).toEqual(["./x"]);
    expect(coreSubpaths('import { compile } from "@chanmeng666/archlang";')).toEqual([]);
    // What `npm view @chanmeng666/archlang@1.42.1 exports --json` prints.
    const v1421 = { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } };
    expect(missingExports(["./link"], v1421)).toEqual(["./link"]);
    expect(missingExports(["./link"], { ...v1421, "./link": {} })).toEqual([]);
    expect(missingExports(["./link"], "./dist/index.js")).toEqual(["./link"]);
    expect(missingExports(["./link"], [v1421])).toEqual(["./link"]);
    // npm's own output for 1.77.0: npm 10 prints the field alone, npm 12 inside an array of one.
    for (const npm of ["npm-10", "npm-12"]) {
      const printed = readJson(resolve(REPO, `test/fixtures/npm-json/view-exports.${npm}.txt`));
      expect(missingExports(["./link", "./none"], printed), npm).toEqual(["./none"]);
    }
    expect(rangeMinimum("^1.43.0")).toBe("1.43.0");
    expect(() => rangeMinimum(">=1 <2")).toThrow();
  });

  it("the gate waits for a core npm shows 13 minutes late, and names one it never shows", async () => {
    // At 1.92.0 npm took 12.5 minutes and this wait, 8 minutes then, failed the job (TR66).
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      let clock = 0;
      const pause = (ms: number) => {
        clock += ms;
      };
      const late = () => (clock < 13 * 60_000 ? undefined : { "./link": {} });
      await expect(waitForCoreExports("1.2.3", late, pause)).resolves.toEqual({ "./link": {} });
      expect(clock).toBe(13 * 60_000);
      clock = 0;
      const never = waitForCoreExports("1.2.3", () => undefined, pause);
      await expect(never).rejects.toThrow(`${CORE}@1.2.3 (the minimum of the shim's core range) is not on npm`);
      await expect(never).rejects.toThrow("waited 20 minutes");
      expect(clock).toBeGreaterThan(19 * 60_000);
      expect(clock).toBeLessThanOrEqual(20 * 60_000);
    } finally {
      log.mockRestore();
    }
  });

  it("release.yml runs the gate before the shim publish, under the same condition", () => {
    const yml = readText(resolve(REPO, ".github", "workflows", "release.yml"));
    const gate = yml.indexOf("npx tsx packages/mcp/scripts/check-core-exports.ts");
    const core = yml.indexOf("run: npm publish --ignore-scripts --provenance --access public");
    const shim = yml.indexOf("run: npm publish -w packages/mcp");
    expect(gate, "release.yml no longer runs check-core-exports.ts").toBeGreaterThan(-1);
    expect(core).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(core);
    expect(gate).toBeLessThan(shim);
    const step = yml.slice(yml.lastIndexOf("- name:", gate), gate);
    expect(step).toContain("steps.check.outputs.mcp_exists != 'true'");
  });

  it("the MCP SDK stays quarantined here and never leaks into the core", () => {
    expect(pkg.dependencies["@modelcontextprotocol/sdk"]).toBeTruthy();
    const coreDeps = { ...(rootPkg.dependencies ?? {}) };
    expect(Object.keys(coreDeps)).toEqual([]); // the core's zero-runtime-dep law
  });
});

describe("copy-resources.mjs ↔ src/server.ts", () => {
  const copyScript = readText(resolve(MCP, "scripts", "copy-resources.mjs"));
  const serverSrc = readText(resolve(MCP, "src", "server.ts"));

  /** The `["<repo-rel source>", "<flat dest>"]` pairs in the copy script's RESOURCES list. */
  const copyPairs: Array<[string, string]> = [...copyScript.matchAll(/\[\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\]/g)].map(
    (m) => [m[1]!, m[2]!],
  );

  /** The `readResource("<flat>", "<repo-rel>")` calls the server registers. */
  const serverPairs: Array<[string, string]> = [
    ...serverSrc.matchAll(/readResource\(\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\)/g),
  ].map((m) => [m[1]!, m[2]!]);

  it("extracts a non-empty list from each side (the regexes still match)", () => {
    expect(copyPairs.length).toBeGreaterThan(0);
    expect(serverPairs.length).toBe(copyPairs.length);
  });

  it("every source the copy script lists exists in the repo", () => {
    for (const [src] of copyPairs) expect(() => readText(resolve(REPO, src)), src).not.toThrow();
  });

  it("the copied set and the server's fallback read paths are the SAME set", () => {
    // copy pairs are [repoRel, flat]; server pairs are readResource(flat, repoRel).
    const copied = copyPairs.map(([src, dest]) => `${dest}<-${src}`).sort();
    const served = serverPairs.map(([flat, repoRel]) => `${flat}<-${repoRel}`).sort();
    expect(served).toEqual(copied);
  });

  it("the copy script's own comment does not misstate how many resources it copies", () => {
    // The header said "four MCP resource files" for two releases after the fifth
    // (intent.schema.json) landed. A comment that lies is how the next agent
    // convinces themselves the list is complete without counting it.
    const stated = copyScript.match(/\b(one|two|three|four|five|six|seven|eight)\b\s+(?:MCP\s+)?resource/i);
    const words = ["one", "two", "three", "four", "five", "six", "seven", "eight"];
    if (stated) expect(words.indexOf(stated[1]!.toLowerCase()) + 1).toBe(copyPairs.length);
  });
});

describe("package files", () => {
  it("`files` ships dist/ and server.json — the two a host and the registry read", () => {
    expect(pkg.files).toEqual(expect.arrayContaining(["dist", "server.json"]));
  });

  it("the build wires the resource copy after tsup, so dist/ is never bundle-only", () => {
    expect(pkg.scripts.build).toContain("copy-resources.mjs");
    expect(pkg.scripts.prepack).toContain("build"); // pack always rebuilds the resources
  });
});
