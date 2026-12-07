/** Version identity (BW8): the lock mirrors every workspace manifest; one off-by-one version turns it red. */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  checkVersionIdentity,
  describeMismatch,
  loadVersionInputs,
  type VersionInputs,
} from "../scripts/check-version-identity.js";

const ROOT = resolve(fileURLToPath(import.meta.url), "../..");

type Entries = Record<string, Record<string, unknown>>;

const fixture = (): VersionInputs => ({
  manifests: {
    "": { name: "core", version: "1.2.3", optionalDependencies: { "@chanmeng666/font": "1.0.0" } },
    "packages/mcp": { name: "mcp", version: "0.1.0", dependencies: { "@chanmeng666/core": "^1.2.3", zod: "^3" } },
  },
  lock: {
    version: "1.2.3",
    packages: {
      "": { version: "1.2.3", optionalDependencies: { "@chanmeng666/font": "1.0.0" } },
      "packages/mcp": { version: "0.1.0", dependencies: { "@chanmeng666/core": "^1.2.3", zod: "^4" } },
    },
  },
});

describe("version identity", () => {
  it("reads the root lock and manifest (named so a lock-only change picks this test locally)", () => {
    for (const f of ["package-lock.json", "package.json"]) expect(existsSync(resolve(ROOT, f))).toBe(true);
  });

  it("the committed lock mirrors every workspace manifest", () => {
    expect(checkVersionIdentity(loadVersionInputs(ROOT)).map(describeMismatch)).toEqual([]);
  });

  it("the in-memory fixture is clean (other deps are not this check's business)", () => {
    expect(checkVersionIdentity(fixture())).toEqual([]);
  });

  it("a stale workspace version in the lock is named: file, field, found, expected", () => {
    const f = fixture();
    (f.lock.packages as Entries)["packages/mcp"]!.version = "0.0.9";
    expect(checkVersionIdentity(f).map(describeMismatch)).toEqual([
      'package-lock.json packages["packages/mcp"]: version is "0.0.9", expected "0.1.0"',
    ]);
  });

  it("a stale core range in the lock is red", () => {
    const f = fixture();
    ((f.lock.packages as Entries)["packages/mcp"]!.dependencies as Record<string, string>)["@chanmeng666/core"] =
      "^1.2.2";
    expect(checkVersionIdentity(f)).toEqual([
      {
        file: 'package-lock.json packages["packages/mcp"]',
        field: 'dependencies["@chanmeng666/core"]',
        found: "^1.2.2",
        expected: "^1.2.3",
      },
    ]);
  });

  it("the real tree's workspace list comes from the root manifest's globs", () => {
    const dirs = Object.keys(loadVersionInputs(ROOT).manifests);
    expect(dirs).toEqual(
      expect.arrayContaining(["", "packages/mcp", "packages/archlang-3d", "editors/vscode", "docs-site", "playground"]),
    );
  });

  it.each(["devDependencies", "peerDependencies", "optionalDependencies"] as const)(
    "a stale %s range in the lock is red",
    (map) => {
      const f = fixture();
      (f.manifests["packages/mcp"] as Record<string, unknown>)[map] = { "@chanmeng666/x": "^2.0.0" };
      (f.lock.packages as Entries)["packages/mcp"]![map] = { "@chanmeng666/x": "^1.0.0" };
      expect(checkVersionIdentity(f).map((m) => m.field)).toEqual([`${map}["@chanmeng666/x"]`]);
    },
  );

  it("the lock's own top-level version follows the root manifest", () => {
    const f = fixture();
    f.lock.version = "1.2.2";
    expect(checkVersionIdentity(f).map(describeMismatch)).toEqual([
      'package-lock.json: version is "1.2.2", expected "1.2.3"',
    ]);
  });

  it("a lock entry for a workspace that no longer exists is red", () => {
    const f = fixture();
    (f.lock.packages as Entries)["packages/gone"] = { version: "0.0.1" };
    (f.lock.packages as Entries)["node_modules/zod"] = { version: "3.0.0" };
    expect(checkVersionIdentity(f).map((m) => m.field)).toEqual(['packages["packages/gone"]']);
  });

  it("a workspace missing from the lock is red", () => {
    const f = fixture();
    delete (f.lock.packages as Entries)["packages/mcp"];
    expect(checkVersionIdentity(f)).toHaveLength(1);
  });
});
