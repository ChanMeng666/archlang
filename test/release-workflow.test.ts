/** The release does not repeat CI's suite, so every test CI's shards skip without `dist/` must be in `test:dist`; and release:prepare's changelog and version edits. */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bump, cutSection, isLater, setLockVersion } from "../scripts/release-prepare.js";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const root = new URL("..", import.meta.url);
const testDist = JSON.parse(read("package.json")).scripts["test:dist"] as string;
const release = read(".github/workflows/release.yml");

const hasBash = spawnSync("bash", ["--version"]).status === 0;

/** A test that looks for a built `dist/`, or packs a package, checks less or nothing without a build. */
const READS_BUILD = /existsSync\([^\n]*\bdist\b|\bHAS_DIST\b|"pack"/i;
/** Files that match and need no build of this repository. */
const NO_BUILD_NEEDED: Record<string, string> = {
  "test/receiver-install.test.ts": "packs a fixture it writes itself",
  "test/release-workflow.test.ts": "this file",
};

describe("tests that need the build", () => {
  it("every test file that reads the build is in `test:dist`", () => {
    const listed = spawnSync("git", ["ls-files", "*.test.ts"], { cwd: root, encoding: "utf8" });
    expect(listed.status, listed.stderr).toBe(0);
    const hits = listed.stdout
      .split("\n")
      .filter(Boolean)
      .filter((f) => READS_BUILD.test(read(f)));
    // The scan finds a skipping form and a silently empty one, so a broken scan cannot pass.
    expect(hits).toContain("test/tools-extend-without-fork.test.ts");
    expect(hits).toContain("test/npm-tarball.test.ts");
    for (const f of Object.keys(NO_BUILD_NEEDED)) expect(hits, `${f}: stale exemption`).toContain(f);
    for (const f of hits.filter((h) => !(h in NO_BUILD_NEEDED)))
      expect(
        testDist.split(" ").some((arg) => f === arg || f.startsWith(`${arg}/`)),
        `${f} is not in test:dist`,
      ).toBe(true);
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

describe("the npm release probes", () => {
  // @ts-expect-error — a zero-dep .mjs script with no type declarations.
  const load = () => import("../scripts/check-npm-version.mjs");
  const pkg = { name: "@example/pkg", version: "1.2.3" };
  const reply =
    (status: number, body: unknown = pkg) =>
    async () =>
      new Response(JSON.stringify(body), { status });

  it("uses the exact public version, a bounded request and no redirects", async () => {
    const { published } = await load();
    const request = async (url: string, options: RequestInit) => {
      expect(url).toBe("https://registry.npmjs.org/@example/pkg/1.2.3");
      expect(options.signal).toBeInstanceOf(AbortSignal);
      expect(options.redirect).toBe("error");
      return reply(200)();
    };
    await expect(published(pkg, request)).resolves.toBe(true);
    await expect(published(pkg, reply(404))).resolves.toBe(false);
  });

  it("only 404 means absent, even when the registry times out or returns invalid metadata", async () => {
    const { published } = await load();
    for (const status of [201, 301, 401, 403, 408, 429, 500, 503]) {
      await expect(published(pkg, reply(status))).rejects.toThrow(String(status));
    }
    for (const body of [null, {}, { ...pkg, name: "another" }, { ...pkg, version: "1.2.4" }])
      await expect(published(pkg, reply(200, body))).rejects.toThrow();
    await expect(published(pkg, async () => new Response("bad json"))).rejects.toThrow();
    for (const message of ["TimeoutError", "connection reset"]) {
      await expect(published(pkg, () => Promise.reject(new Error(message)))).rejects.toThrow(message);
    }
  });

  it.each([429, 503, "TimeoutError", "connection reset"])("recovers from one %s during a wait", async (error) => {
    const { waitForVersions } = await load();
    let calls = 0;
    const request = async () => {
      if (++calls > 1) return reply(200)();
      if (typeof error === "number") return reply(error)();
      throw new Error(error);
    };
    await expect(waitForVersions([pkg], request, () => {})).resolves.toBeUndefined();
    expect(calls).toBe(2);
  });

  it("retains the last lookup error across later misses and reports it at exhaustion", async () => {
    const { waitForVersions } = await load();
    let calls = 0;
    const request = () => reply([429, 503][calls++] ?? 404)();
    await expect(waitForVersions([pkg], request, () => {})).rejects.toThrow(/60 checks.*503/);
    expect(calls).toBe(60);
  });

  it("starts all lookups together, retries errors and 404s and reports every failed package", async () => {
    const { waitForVersions } = await load();
    const packages = ["ready", "late", "missing", "broken"].map((name) => ({ ...pkg, name }));
    const seen: string[] = [];
    const request = async (url: string) => {
      const name = url.split("/").at(-2)!;
      seen.push(name);
      if (name === "broken") return reply(503)();
      if (name === "missing" || (name === "late" && seen.filter((n) => n === name).length === 1)) return reply(404)();
      return reply(200, { ...pkg, name })();
    };
    const delays: number[] = [];
    const waiting = waitForVersions(packages, request, (ms: number) => delays.push(ms));
    expect(seen).toEqual(packages.map((p) => p.name));
    await expect(waiting).rejects.toThrow(/missing@1\.2\.3.*broken@1\.2\.3.*503/s);
    expect(packages.map((p) => seen.filter((n) => n === p.name).length)).toEqual([1, 2, 60, 60]);
    expect(delays).toHaveLength(119);
    expect(delays.every((ms) => ms > 0 && ms <= 20_000)).toBe(true);
    await expect(waitForVersions([pkg], reply(200))).resolves.toBeUndefined();
  });

  const exact = "https://registry.npmjs.org/@example/pkg/1.2.3";
  const document = "https://registry.npmjs.org/@example%2fpkg";
  const visible = { name: pkg.name, versions: { [pkg.version]: pkg } };

  it("waits until the core appears in the install metadata as well as at the exact URL", async () => {
    const { waitForVersions } = await load();
    const urls: string[] = [];
    const signals: AbortSignal[] = [];
    const request = async (url: string, options: RequestInit) => {
      urls.push(url);
      signals.push(options.signal!);
      if (url === exact) return reply(200)();
      if (urls.length === 2) return reply(503)();
      if (urls.length === 4) return reply(200, { name: pkg.name, versions: {} })();
      return reply(200, visible)();
    };
    await expect(waitForVersions([pkg], request, () => {}, true)).resolves.toBeUndefined();
    expect(urls).toEqual([exact, document, exact, document, exact, document]);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(signals[0]).toBe(signals[1]);
    expect(signals[0]).not.toBe(signals[2]);
  });

  it("fails if only the exact version ever becomes visible", async () => {
    const { waitForVersions } = await load();
    const request = (url: string) => (url === exact ? reply(200)() : reply(200, { name: pkg.name, versions: {} })());
    await expect(waitForVersions([pkg], request, () => {}, true)).rejects.toThrow("120 checks");
  });

  it("allows the last core poll and never waits after the last miss", async () => {
    const { waitForVersions } = await load();
    let calls = 0;
    const delays: number[] = [];
    const last = (url: string) => (url === document ? reply(200, visible)() : reply(++calls === 120 ? 200 : 404)());
    const pause = (ms: number) => delays.push(ms);
    await expect(waitForVersions([pkg], last, pause, true)).resolves.toBeUndefined();
    expect(calls).toBe(120);
    expect(delays).toHaveLength(119);
    expect(delays.every((ms) => ms > 0 && ms <= 10_000)).toBe(true);
    await expect(waitForVersions([pkg], reply(404), pause, true)).rejects.toThrow("120 checks");
    expect(delays).toHaveLength(238);
  });

  // At 1.92.0 npm took 12.5 minutes to show the core (TR66). The clock here moves only when the wait pauses.
  it.each([false, true])("a version npm shows 13 minutes late still passes (core: %s)", async (core) => {
    const { waitForVersions } = await load();
    let clock = 0;
    const request = (url: string) =>
      clock < 13 * 60_000 ? reply(404)() : reply(200, url === document ? visible : pkg)();
    const pause = (ms: number) => {
      clock += ms;
    };
    await expect(waitForVersions([pkg], request, pause, core)).resolves.toBeUndefined();
  });

  it.each([false, true])("a version npm never shows is named with the wait (core: %s)", async (core) => {
    const { waitForVersions, NPM_WAIT_MS } = await load();
    let clock = 0;
    const pause = (ms: number) => {
      clock += ms;
    };
    await expect(waitForVersions([pkg], reply(404), pause, core)).rejects.toThrow(
      /^@example\/pkg@1\.2\.3: not visible after \d+ checks in 20 minutes$/,
    );
    expect(clock).toBeGreaterThan(19 * 60_000);
    expect(clock).toBeLessThanOrEqual(NPM_WAIT_MS);
  });

  it("every job that waits for npm has a clock longer than its waits", () => {
    const jobs = release.split(/\n(?= {2}[a-z0-9-]+:\n)/).slice(1);
    const waits = (job: string) => job.match(/^[^#\n]*(?:--wait|check-core-exports\.ts)/gm)?.length ?? 0;
    const waiting = jobs.filter((job) => waits(job) > 0);
    expect(waiting.map((job) => [/^ {2}([a-z0-9-]+):/.exec(job)?.[1], waits(job)])).toEqual([
      ["publish-mcp", 2],
      ["publish-archlang-3d", 1],
      ["verify", 1],
      ["redeploy", 1],
    ]);
    // A job that sets none has GitHub's 360 minutes.
    for (const job of waiting)
      expect(Number(/^ {4}timeout-minutes: (\d+)/m.exec(job)?.[1] ?? 360)).toBeGreaterThanOrEqual(waits(job) * 20 + 5);
  });

  describe.skipIf(!hasBash && !process.env.CI)("the redeploy step", () => {
    const step = release.slice(release.indexOf("- name: Wait for the core on npm, then dispatch"));
    const script = step.slice(step.indexOf("run: |") + "run: |".length).replace(/^ {10}/gm, "");
    /** The step's own script, with `node` and `gh` answered by the test: `wait` is the npm wait's exit code. */
    const run = (wait: number, ci = "success") => {
      const stubs = `
node() { if [ "$1" = "-p" ]; then echo 9.9.9; else echo "WAIT $*"; return ${wait}; fi; }
gh() { case "$*" in *commits/main*) echo abc ;; "run list"*) echo "${ci}" ;; *) echo "GH $*" ;; esac; }
REPO=o/r; GITHUB_STEP_SUMMARY=$(mktemp); trap 'cat "$GITHUB_STEP_SUMMARY"; rm -f "$GITHUB_STEP_SUMMARY"' EXIT
`;
      const r = spawnSync("bash", ["-e", "-c", stubs + script], { encoding: "utf8", timeout: 20_000 });
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toContain("WAIT scripts/check-npm-version.mjs --wait .\n");
      return r.stdout;
    };
    const dispatch = "gh api --method POST repos/o/r/dispatches -f event_type=deploy-main";

    it("stays green when npm never shows the core, and the warning says what to run", () => {
      const out = run(1);
      expect(out).not.toContain("GH ");
      const todo = out.split("\n").filter((line) => line.endsWith(dispatch));
      expect(todo).toHaveLength(2); // the annotation and the run's summary
      expect(todo[0]).toMatch(/^::warning title=Sites not redeployed::The sites were NOT redeployed/);
      for (const line of todo) expect(line).toContain("npm view @chanmeng666/archlang@9.9.9 version");
    }, 30_000);

    it("requests the deploy once npm shows the core, and only when main's CI is green", () => {
      expect(run(0)).toContain(dispatch.replace("gh ", "GH "));
      expect(run(0, "failure")).not.toContain("GH ");
    }, 60_000);
  });

  it("keeps the release checklist in sync with the verify job timeout", () => {
    const minutes = /\n {2}verify:\n[^\n]+\n {4}timeout-minutes: (\d+)/.exec(release)?.[1];
    expect(minutes).toBeDefined();
    const checklist = read(".claude/commands/release-check.md");
    expect(checklist).toContain(`\`verify\` has a ${minutes}-minute timeout`);
    expect(checklist).not.toContain("well past its ~10");
  });

  it("uses the probe before each publish decision and bounds the shared verify window", () => {
    const probe = "node scripts/check-npm-version.mjs";
    for (const dir of [".", "packages/font-cjk", "packages/mcp", "packages/web-component", "packages/markdown"]) {
      expect(release).toContain(`_registry=$(${probe} ${dir})`);
    }
    expect(release.match(/elif \[ "\$\w*on_registry" = "absent" \]; then/g)).toHaveLength(5);
    expect(release).toContain(`run: ${probe} --wait packages/mcp`);
    expect(release).toContain(`run: ${probe} --wait-core .`);
    expect(release).not.toMatch(/^[^#\n]*npm view .*\|\| true/m);
    const verify = release.split("\n  verify:\n")[1]!.split("\n  redeploy:\n")[0]!;
    expect(verify).toMatch(/if: \$\{\{ always\(\) \}\}/);
    // The job's clock holds the whole wait, and five minutes for setup.
    expect(verify).toContain("timeout-minutes: 25");
    expect(verify).toContain(`run: ${probe} --wait . packages/`);
    expect(read("scripts/release-ship.mjs")).toContain('waitRun(commit, "release.yml", 60)');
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

  it("refuses an empty section without a fallback, a repeated version, and keeps other headings", () => {
    const empty = "## [Unreleased]\n\n## [1.0.0] - 2026-01-01\n\n- old\n";
    expect(() => cutSection(empty, "1.1.0", "2026-02-01")).toThrow(/empty/);
    expect(cutSection(empty, "1.1.0", "2026-02-01", "- rebundled")).toContain(
      "- 2026-02-01\n\n- rebundled\n\n## [1.0.0]",
    );
    expect(() => cutSection(log, "1.0.0", "2026-02-01")).toThrow(/already/);
    // Headings outside the usual list are kept, after it; a breaking change leads.
    const odd = cutSection(
      log.replace("### Added", "### Shipped alongside").replace("### Changed\n\n- c", "### Breaking\n\n- c"),
      "1.1.0",
      "2026-02-01",
    );
    expect([...odd.matchAll(/^### (.+)/gm)].map((m) => m[1])).toEqual(["Breaking", "Changed", "Shipped alongside"]);
  });

  it("bumps and orders versions, and sets one lock entry", () => {
    expect([bump("0.12.3", "minor"), bump("0.12.3", "patch")]).toEqual(["0.13.0", "0.12.4"]);
    expect([isLater("1.10.0", "1.9.9"), isLater("1.9.9", "1.9.9")]).toEqual([true, false]);
    const lock = '{\n    "a": {\n      "version": "1.0.0"\n    },\n    "b": {\n      "version": "1.0.0"\n    }\n}\n';
    expect(setLockVersion(lock, "b", "2.0.0")).toBe(lock.replace(/("b": \{\n {6}"version": ")1\.0\.0/, "$12.0.0"));
    expect(() => setLockVersion(lock, "c", "2.0.0")).toThrow(/no entry/);
  });
});
