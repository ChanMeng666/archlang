/** The release does not repeat CI's suite, so every test CI's shards skip without `dist/` must be in `test:dist`; and release:prepare's changelog and version edits. */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bump, cutSection, isLater, setLockVersion } from "../scripts/release-prepare.js";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const root = new URL("..", import.meta.url);
const testDist = JSON.parse(read("package.json")).scripts["test:dist"] as string;
const release = read(".github/workflows/release.yml");

describe("tests that need the build", () => {
  it("every test file that skips without dist/ is in `test:dist`", () => {
    const gated = [
      "test",
      "playground/test",
      "packages/archlang-3d/test",
      "packages/mcp/test",
      "packages/web-component/test",
    ]
      .flatMap((dir) => readdirSync(new URL(`${dir}/`, root)).map((f) => join(dir, f).replaceAll("\\", "/")))
      .filter((f) => f.endsWith(".test.ts") && f !== "test/release-workflow.test.ts")
      .filter((f) => {
        const text = read(f);
        return /\b(skipIf|runIf)\((!existsSync\("dist\/|!?HAS_DIST\b)/.test(text);
      });
    // The scan finds the known ones, so an empty list cannot pass.
    expect(gated).toContain("test/tools-extend-without-fork.test.ts");
    for (const f of gated) expect(testDist, `${f} is not in test:dist`).toContain(f);
    expect(testDist).toContain("editors/vscode");
  });

  it("ci.yml and release.yml both run it, the release before it publishes the core", () => {
    expect(read(".github/workflows/ci.yml")).toContain("npm run test:dist");
    const publish = release.indexOf("run: npm publish --ignore-scripts --provenance --access public");
    expect(publish).toBeGreaterThan(-1);
    expect(release.indexOf("run: npm run test:dist")).toBeGreaterThan(-1);
    expect(release.indexOf("run: npm run test:dist")).toBeLessThan(publish);
  });

  it("only a guarded job may skip the suite: the guard is the first step after checkout", () => {
    for (const file of ["release.yml", "publish-openvsx.yml"]) {
      const steps = read(`.github/workflows/${file}`).split("\n    steps:\n")[1]!;
      const names = [...steps.matchAll(/^ {6}- (?:name: (.+)|uses: (\S+))/gm)].map((m) => m[1] ?? m[2]!);
      expect(names[0], file).toMatch(/^actions\/checkout@/);
      expect(names[1], file).toBe("Guard the release");
      expect(steps.slice(0, steps.indexOf("Set up Node.js"))).toContain("run: bash scripts/release-guard.sh");
    }
    // A publish by hand has no guard, so it keeps the whole suite.
    expect(JSON.parse(read("package.json")).scripts.prepublishOnly).toBe("npm run build && npm run test");
  });
});

describe("release:prepare", () => {
  const log =
    "# Changelog\n\n## [Unreleased]\n\n### Changed\n\n- a\n\n### Added\n\n- b\n\n### Changed\n\n- c\n\n## [1.0.0] - 2026-01-01\n\n- old\n";

  it("cuts a dated section with one heading of each kind and keeps every line", () => {
    expect(cutSection(log, "1.1.0", "2026-02-01")).toBe(
      "# Changelog\n\n## [Unreleased]\n\n## [1.1.0] - 2026-02-01\n\n### Added\n\n- b\n\n### Changed\n\n- a\n- c\n\n## [1.0.0] - 2026-01-01\n\n- old\n",
    );
    expect(
      cutSection(log.replace("### Changed\n\n- a", "Intro.\n\n### Changed\n\n- a"), "1.1.0", "2026-02-01"),
    ).toContain("2026-02-01\n\nIntro.\n\n### Added");
  });

  it("refuses an empty section without a fallback, a repeated version and an unknown heading", () => {
    const empty = "## [Unreleased]\n\n## [1.0.0] - 2026-01-01\n\n- old\n";
    expect(() => cutSection(empty, "1.1.0", "2026-02-01")).toThrow(/empty/);
    expect(cutSection(empty, "1.1.0", "2026-02-01", "- rebundled")).toContain(
      "- 2026-02-01\n\n- rebundled\n\n## [1.0.0]",
    );
    expect(() => cutSection(log, "1.0.0", "2026-02-01")).toThrow(/already/);
    expect(() => cutSection(log.replace("### Added", "### Misc"), "1.1.0", "2026-02-01")).toThrow(/Misc/);
  });

  it("bumps and orders versions, and sets one lock entry", () => {
    expect([bump("0.12.3", "minor"), bump("0.12.3", "patch")]).toEqual(["0.13.0", "0.12.4"]);
    expect([isLater("1.10.0", "1.9.9"), isLater("1.9.9", "1.9.9")]).toEqual([true, false]);
    const lock = '{\n    "a": {\n      "version": "1.0.0"\n    },\n    "b": {\n      "version": "1.0.0"\n    }\n}\n';
    expect(setLockVersion(lock, "b", "2.0.0")).toBe(lock.replace(/("b": \{\n {6}"version": ")1\.0\.0/, "$12.0.0"));
    expect(() => setLockVersion(lock, "c", "2.0.0")).toThrow(/no entry/);
  });
});
