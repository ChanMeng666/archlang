/**
 * `scripts/check-drift.ts` runs `tsx scripts/gen-*.ts` generators in one process and every later one as a child
 * once an artifact's bytes change; `scripts/direct-run.ts` runs a generator started directly, through a junction too.
 * The generators here are fakes in a temporary repository, injected through `regenerate`'s loader and child runner.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inProcessModule, regenerate } from "../scripts/check-drift.js";
import { isDirectRun } from "../scripts/direct-run.js";
import { PLAYGROUND_LIBRARY_REFRESH, playgroundLibraryJson } from "../scripts/gen-mcp-playground-libs.js";
import * as link from "../src/cli/link.js";
import { playgroundLibs } from "../src/cli/link.js";

let root = "";
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "check-drift-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("regenerate (scripts/check-drift.ts)", () => {
  // gen:a and gen:c run in process; gen:b's script is not exactly `tsx scripts/gen-<name>.ts`, so it is a child.
  const scripts = {
    "gen:a": "tsx scripts/gen-a.ts",
    "gen:b": "tsx --tsconfig other.json scripts/gen-b.ts",
    "gen:c": "tsx scripts/gen-c.ts",
  };
  const generators = ["a", "b", "c"].map((x) => ({ script: `gen:${x}`, artifacts: [`out/${x}.txt`] }));
  /** Each fake generator copies `src/<x>.txt` to its artifact `out/<x>.txt`. */
  const generate = (x: string) =>
    writeFileSync(join(root, "out", `${x}.txt`), readFileSync(join(root, "src", `${x}.txt`)));

  /** A committed repository whose artifacts match their sources. */
  function repo(): void {
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        [
          "-c",
          "user.name=t",
          "-c",
          "user.email=t@t",
          "-c",
          "core.autocrlf=false",
          "-c",
          "commit.gpgsign=false",
          ...args,
        ],
        {
          cwd: root,
          stdio: "pipe",
        },
      );
    mkdirSync(join(root, "src"));
    mkdirSync(join(root, "out"));
    for (const x of ["a", "b", "c"]) {
      writeFileSync(join(root, "src", `${x}.txt`), `${x}\n`);
      writeFileSync(join(root, "out", `${x}.txt`), `${x}\n`);
    }
    git("init", "-q");
    git("add", ".");
    git("commit", "-q", "-m", "x");
  }

  async function run() {
    const ran: string[] = [];
    const result = await regenerate({
      root,
      generators,
      scripts,
      load: async (file) => ({
        main: () => {
          ran.push(file);
          generate(/gen-(\w)\.ts$/.exec(file)?.[1] ?? "");
        },
      }),
      runChild: (script) => {
        ran.push(script);
        generate(script.slice("gen:".length));
      },
      write: () => {},
    });
    return { ran, ...result };
  }

  it("runs every in-process generator in table order, and the others as children", async () => {
    repo();
    expect(await run()).toEqual({
      ran: ["scripts/gen-a.ts", "gen:b", "scripts/gen-c.ts"],
      drifted: [],
      inProcess: ["gen:a", "gen:c"],
      child: ["gen:b"],
    });
  }, 30_000);

  it("once an in-process generator changes an artifact, every later one runs as a child", async () => {
    repo();
    writeFileSync(join(root, "src", "a.txt"), "a changed\n");
    expect(await run()).toMatchObject({ drifted: ["out/a.txt"], inProcess: ["gen:a"], child: ["gen:b", "gen:c"] });
  }, 30_000);

  it("a child generator that changes an artifact switches the rest too", async () => {
    repo();
    writeFileSync(join(root, "src", "b.txt"), "b changed\n");
    expect(await run()).toMatchObject({ drifted: ["out/b.txt"], inProcess: ["gen:a"], child: ["gen:b", "gen:c"] });
  }, 30_000);

  it("an artifact deleted from the tree and re-created is drift (untracked)", async () => {
    repo();
    execFileSync("git", ["rm", "-q", "--cached", "out/c.txt"], { cwd: root, stdio: "pipe" });
    expect(await run()).toMatchObject({ drifted: ["out/c.txt"] });
  }, 30_000);

  it.each(["out", "out/missing.txt", "out/A.txt", "OUT/b.txt"])(
    "reports %s unless it names a regular file with the exact tracked spelling",
    async (path) => {
      repo();
      const result = await regenerate({
        root,
        generators: [{ script: "gen:noop", artifacts: [path, "out/c.txt"] }],
        scripts: {},
        runChild: () => {},
      });
      expect(result.drifted).toEqual([path]);
    },
    30_000,
  );

  it("allows a missing file to be restored and a staged file to stay in sync", async () => {
    repo();
    rmSync(join(root, "out", "a.txt"));
    writeFileSync(join(root, "src", "b.txt"), "staged");
    generate("b");
    execFileSync("git", ["add", "out/b.txt"], { cwd: root });
    expect(await run()).toMatchObject({ drifted: [], inProcess: ["gen:a"], child: ["gen:b", "gen:c"] });
  }, 30_000);

  it("refuses an in-process generator with no main()", async () => {
    repo();
    await expect(regenerate({ root, generators, scripts, load: async () => ({}), write: () => {} })).rejects.toThrow(
      /scripts\/gen-a\.ts must export main\(\)/,
    );
  }, 30_000);

  it("reads the in-process module from the exact script form only", () => {
    expect(inProcessModule("tsx scripts/gen-test-index.ts")).toBe("scripts/gen-test-index.ts");
    expect(inProcessModule("tsx --tsconfig p.json packages/mcp/scripts/gen-capabilities.ts")).toBeNull();
    expect(inProcessModule("tsx scripts/gen-a.ts && echo")).toBeNull();
    expect(inProcessModule(undefined)).toBeNull();
  });
});

describe("the Playground library drift row", () => {
  // Add a non-final empty stored block. It changes the bytes by exactly
  // five on every zlib, and leaves the decoded source untouched.
  function equivalentArchive() {
    const rows = Object.entries(playgroundLibs()!).map(([path, text]) => {
      const bytes = deflateRawSync(text, { level: 9 });
      return [path, Buffer.concat([Buffer.of(0, 0, 0, 255, 255), bytes]).toString("base64url")];
    });
    return JSON.stringify(Object.fromEntries(rows), null, 2) + "\n";
  }

  it("forces a fresh encoding when the pinned CI archive differs", () => {
    const alternate = equivalentArchive();
    expect(alternate).not.toBe(playgroundLibraryJson());
    expect(playgroundLibraryJson(alternate)).toBe(alternate);
    expect(playgroundLibraryJson(alternate, ["--force"])).toBe(playgroundLibraryJson());
    expect(() => playgroundLibraryJson(alternate, ["--force", "--unknown"])).toThrow(/--unknown/);
  });

  it("names the CI Node distribution and the command that bypasses reuse", () => {
    expect(PLAYGROUND_LIBRARY_REFRESH).toContain("Node.js 22");
    expect(PLAYGROUND_LIBRARY_REFRESH).toContain("nodejs.org");
    expect(PLAYGROUND_LIBRARY_REFRESH).toContain("npm run gen:mcp-playground-libs -- --force");
  });

  it("regenerates old streams the current share decoder no longer accepts", () => {
    const alternate = equivalentArchive();
    const fresh = playgroundLibraryJson();
    const decoder = vi.spyOn(link, "decodePlanHash").mockImplementation(() => {
      throw new Error("obsolete share payload");
    });
    try {
      expect(playgroundLibraryJson(alternate)).toBe(fresh);
      expect(decoder).toHaveBeenCalled();
    } finally {
      decoder.mockRestore();
    }
  });

  it("replaces an oversized archive even when every module inflates correctly", () => {
    const packed = Object.entries(playgroundLibs()!).map(([key, text]) => [
      key,
      deflateRawSync(text, { level: 0 }).toString("base64url"),
    ]);
    const large = JSON.stringify(Object.fromEntries(packed), null, 2) + "\n";
    expect(playgroundLibraryJson(large)).toBe(playgroundLibraryJson());
  });

  it("keeps equivalent raw deflate streams and replaces stale, invalid or incomplete archives", () => {
    const originals = playgroundLibs()!;
    const encode = (text: string) => deflateRawSync(text, { level: 9 }).toString("base64url");
    const packed = Object.fromEntries(Object.entries(originals).map(([key, text]) => [key, encode(text)]));
    const key = Object.keys(packed)[0]!;
    const alternate = equivalentArchive();
    const fresh = playgroundLibraryJson();
    const entries = Object.entries(JSON.parse(fresh) as Record<string, string>);
    expect(
      Object.fromEntries(entries.map(([k, z]) => [k, inflateRawSync(Buffer.from(z, "base64url")).toString()])),
    ).toEqual(originals);
    expect(alternate).not.toBe(fresh);
    expect(playgroundLibraryJson(alternate)).toBe(alternate);
    const trailing = Buffer.concat([Buffer.from(packed[key]!, "base64url"), Buffer.of(0)]).toString("base64url");
    for (const bad of [encode(originals[key] + "// edit"), "invalid", packed[key] + "!", trailing, 0]) {
      expect(playgroundLibraryJson(JSON.stringify({ ...packed, [key]: bad }, null, 2) + "\n")).toBe(fresh);
    }
    expect(playgroundLibraryJson("{}")).toBe(fresh);
    expect(playgroundLibraryJson("{")).toBe(fresh);
    expect(playgroundLibraryJson(JSON.stringify({ ...packed, extra: packed[key] }, null, 2) + "\n")).toBe(fresh);
  });
});

describe("isDirectRun (scripts/direct-run.ts)", () => {
  it("is true through a junction, where comparing the paths as written is not", () => {
    const real = join(root, "real");
    mkdirSync(real);
    writeFileSync(join(real, "gen-x.ts"), "");
    const link = join(root, "link");
    symlinkSync(real, link, "junction"); // a junction on Windows (no admin rights), a symlink elsewhere
    const url = pathToFileURL(join(real, "gen-x.ts")).href;
    const started = join(link, "gen-x.ts");
    expect(fileURLToPath(url) === resolve(started), "the old guard's comparison").toBe(false);
    expect(isDirectRun(url, started)).toBe(true);
  });

  it("is true for `..` segments, false for another file, a missing path or no argv[1]", () => {
    const real = join(root, "real");
    mkdirSync(real);
    writeFileSync(join(real, "gen-x.ts"), "");
    writeFileSync(join(real, "gen-y.ts"), "");
    const url = pathToFileURL(join(real, "gen-x.ts")).href;
    expect(isDirectRun(url, join(real, "..", "real", "gen-x.ts"))).toBe(true);
    expect(isDirectRun(url, join(real, "gen-y.ts"))).toBe(false);
    expect(isDirectRun(url, join(real, "gone.ts"))).toBe(false);
    expect(isDirectRun(url, undefined)).toBe(false);
  });
});
