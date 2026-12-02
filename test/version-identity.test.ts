/** Version identity (BW8): the lock mirrors every workspace manifest; one off-by-one version turns it red. */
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
    packages: {
      "": { version: "1.2.3", optionalDependencies: { "@chanmeng666/font": "1.0.0" } },
      "packages/mcp": { version: "0.1.0", dependencies: { "@chanmeng666/core": "^1.2.3", zod: "^4" } },
    },
  },
});

describe("version identity", () => {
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

  it("a workspace missing from the lock is red", () => {
    const f = fixture();
    delete (f.lock.packages as Entries)["packages/mcp"];
    expect(checkVersionIdentity(f)).toHaveLength(1);
  });
});
