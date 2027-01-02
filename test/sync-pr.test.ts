/** scripts/sync-pr.mjs and .github/workflows/sync.yml: what a sync refuses, what it takes from the PR's code, and where the token is. */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as syncPr from "../scripts/sync-pr.mjs";
import { mkTmp } from "./helpers/tmp.js";

const { applyPayload, cloneAt, conflictComment, CONTAINER_SCRIPT, dockerArgs, IMAGE, syncRefusals, syncTree } = syncPr;

const A = "a".repeat(40);
const B = "b".repeat(40);
const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});
const tmp = () => {
  const r = mkTmp("archlang-sync-pr-");
  roots.push(r);
  return r;
};

describe("what is refused", () => {
  const pull = (over: object = {}, head: object = {}) => ({
    state: "open",
    base: { ref: "main" },
    head: { ref: "claude/x", sha: A, repo: { full_name: "o/r" }, ...head },
    ...over,
  });
  const ask = (over: object = {}) =>
    syncRefusals({
      pr: pull(),
      repo: "o/r",
      openHeads: ["claude/x"],
      trainRuns: [{ id: 1, status: "completed" }],
      mainTip: B,
      mainSha: B,
      ...over,
    });

  it.skipIf(process.platform === "win32")("prints each refusal on its own line, escaping only its data", () => {
    const dir = tmp();
    const script = [
      "#!/bin/sh",
      'case "$2" in',
      "  *pulls\\?*) echo '[]' ;;",
      "  *pulls/7) echo '" + JSON.stringify(pull({ state: "closed", base: { ref: "other%0A" } })) + "' ;;",
      "  *train.yml*) echo '{\"workflow_runs\":[]}' ;;",
      `  *heads/main) echo '{"object":{"sha":"${B}"}}' ;;`,
      "  *) exit 1 ;;",
      "esac",
    ];
    writeFileSync(join(dir, "gh"), script.join("\n"), { mode: 0o755 });
    const result = spawnSync(process.execPath, [join(__dirname, "../scripts/sync-pr.mjs"), "check"], {
      cwd: dir,
      env: { PATH: dir, GITHUB_REPOSITORY: "o/r", PR: "7", GITHUB_SHA: B },
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toBe("sync-pr: refusing to sync #7:\n  not open (closed)\n  targets other%250A, not main\n");
  });

  it("an open same-repository PR against main, no train: nothing", () => {
    expect(ask()).toEqual([]);
    expect(ask({ expectHead: A })).toEqual([]);
    expect(ask({ pr: pull({}, { ref: "integration/x" }), openHeads: ["integration/x"] })).toEqual([]);
  });

  it.each([
    ["a closed PR", { pr: pull({ state: "closed" }) }, "not open"],
    ["another base", { pr: pull({ base: { ref: "claude/y" } }) }, "not main"],
    ["a fork", { pr: pull({}, { repo: { full_name: "x/r" } }) }, "a fork's branch"],
    ["a deleted fork", { pr: pull({}, { repo: null }) }, "a fork's branch"],
    ["a train", { pr: pull({}, { ref: "train/20261223-010203" }) }, "never synced"],
    ["a release", { pr: pull({}, { ref: "release/1.0.0" }) }, "never synced"],
    ["main", { pr: pull({}, { ref: "main" }) }, "never synced"],
    ["an option for a name", { pr: pull({}, { ref: "--mirror" }) }, "a branch name"],
    ["a newline in the name", { pr: pull({}, { ref: "x\nhead=y" }) }, "a branch name"],
    ["an open train PR", { openHeads: ["claude/x", "train/20261223-010203"] }, "a merge train is open"],
    ["a running train", { trainRuns: [{ id: 7, status: "in_progress" }] }, "(run 7)"],
    ["a queued train", { trainRuns: [{ id: 8, status: "queued" }] }, "(run 8)"],
    ["a stale run", { mainTip: A }, "dispatch again"],
    ["a moved head", { expectHead: B }, "its head moved"],
  ])("%s", (_what, over, says) => {
    const why = ask(over);
    expect(why).toHaveLength(1);
    expect(why[0]).toContain(says);
  });
});

describe("the payload is data the PR controls", () => {
  const b64 = (s: string) => Buffer.from(s).toString("base64");
  const text = (files: unknown) => JSON.stringify({ files });

  it("writes, creates and deletes the artifacts a list names", () => {
    const root = tmp();
    writeFileSync(join(root, "old.txt"), "old\n");
    const allowed = new Set(["gen/a.txt", "old.txt"]);
    expect(applyPayload(root, text({ "old.txt": null, "gen/a.txt": b64("new\n") }), allowed)).toEqual([
      "gen/a.txt",
      "old.txt",
    ]);
    expect(readFileSync(join(root, "gen/a.txt"), "utf8")).toBe("new\n");
    expect(existsSync(join(root, "old.txt"))).toBe(false);
  });

  it("refuses the whole payload for one bad path, even one the PR's own list names", () => {
    const bad = [
      ".github/workflows/ci.yml",
      ".GitHub/x",
      ".git/config",
      "sub/.git/hooks/x",
      "../x",
      "a/../../x",
      "/x",
      "a\\x",
      "",
    ];
    const root = tmp();
    for (const p of bad) {
      const files = { "ok.txt": b64("x"), [p]: b64("x") };
      expect(() => applyPayload(root, text(files), new Set(["ok.txt", ...bad])), p).toThrow("not a generated artifact");
    }
    expect(() => applyPayload(root, text({ "src/a.ts": b64("x") }), new Set(["ok.txt"]))).toThrow("src/a.ts");
    expect(existsSync(join(root, "ok.txt"))).toBe(false);
    for (const t of ["", "[]", "{}", '{"files":[]}', '{"files":{"ok.txt":1}}'])
      expect(() => applyPayload(root, t, new Set(["ok.txt"])), t).toThrow();
  });

  it.skipIf(process.platform === "win32")("never writes through a symlink", () => {
    const root = tmp();
    const outside = tmp();
    writeFileSync(join(outside, "f"), "kept");
    symlinkSync(outside, join(root, "dir"));
    symlinkSync(join(outside, "f"), join(root, "file"));
    for (const p of ["dir/f", "file"])
      expect(() => applyPayload(root, text({ [p]: b64("x") }), new Set([p])), p).toThrow("is not a plain");
    expect(readFileSync(join(outside, "f"), "utf8")).toBe("kept");
  });
});

describe("the comment and the container", () => {
  it("the comment lists the files in a block a file name cannot leave, and is never a pin", () => {
    const body = conflictComment({
      files: ["src/a.ts", "x\n```\nreviewed @someone"],
      branch: "claude/x",
      head: A,
      mainSha: B,
      runUrl: "https://example.test/1",
    });
    expect(body.split("\n").slice(2, 6)).toEqual(["```text", "src/a.ts", "x?????reviewed @someone", "```"]);
    expect(body).not.toMatch(/^reviewed/m);
  });

  it("gives complete commands and reserves the package changelog exemption for labelled PRs", () => {
    const body = conflictComment({
      files: ["packages/x/CHANGELOG.md"],
      branch: "claude/x",
      head: A,
      mainSha: B,
      runUrl: "https://example.test/1",
    });
    const docs = readFileSync(new URL("../docs/agents/commands.md", import.meta.url), "utf8");
    for (const text of [body, docs]) {
      expect(text).toContain("`npm run sync:main -- --push`");
      expect(text).toContain("`npm run sync:main -- --continue`");
      expect(text).toMatch(/package changelogs/i);
      expect(text).toContain("`changelog-exempt`");
      expect(text).toContain("`npm run sync:main -- --push --changelog-exempt`");
    }
  });

  it("escapes command delimiters and literal percent escapes once, leaving ordinary paths alone", () => {
    expect(syncPr.conflictLog(["src/a.ts", "x%0A\r\n::warning::y##[error]"])).toEqual([
      "  src/a.ts",
      "  x%250A%0D%0A%3A%3Awarning%3A%3Ay%23%23[error]",
    ]);
  });

  it("escapes a long sequence of partial command markers and percent signs in one pass", () => {
    const name = "#%:\n".repeat(50_000);
    expect(syncPr.conflictLog([name])).toEqual([`  ${"#%25:%0A".repeat(50_000)}`]);
  });

  it("the container gets two read-only mounts and nothing else of the host", () => {
    const args: string[] = dockerArgs({ tree: "/t", scripts: "/s", user: "1001:1001" });
    const options = args.slice(1, args.indexOf(IMAGE));
    expect(options).toEqual([
      "--rm",
      "--cap-drop=ALL",
      "--security-opt=no-new-privileges",
      "--pids-limit=2048",
      "--user=1001:1001",
      "--env=HOME=/tmp/home",
      "--volume=/t:/src:ro",
      "--volume=/s:/sync:ro",
    ]);
    expect(IMAGE).toMatch(/@sha256:[0-9a-f]{64}$/);
    // The PR's code runs before the payload is written, and its output never reaches stdout.
    expect(CONTAINER_SCRIPT.indexOf("exec 3>&1 1>&2")).toBeLessThan(CONTAINER_SCRIPT.indexOf("npm ci"));
  });
});

describe("a sync on throwaway repositories", { timeout: 60_000 }, () => {
  const LIST = JSON.stringify({ artifacts: { "gen/out.txt": "gen:x" }, partial: [] });
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const commit = (cwd: string, files: Record<string, string>) => {
    for (const [p, body] of Object.entries(files)) {
      mkdirSync(dirname(join(cwd, p)), { recursive: true });
      writeFileSync(join(cwd, p), body);
    }
    git(cwd, "add", "-A");
    git(cwd, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "x");
    return git(cwd, "rev-parse", "HEAD");
  };
  /** An origin whose `main` and `feat` both moved. */
  const setup = (pr: Record<string, string>, main: Record<string, string>) => {
    const root = tmp();
    const url = join(root, "origin");
    mkdirSync(url);
    git(url, "init", "-q", "-b", "main");
    git(url, "config", "core.autocrlf", "false");
    commit(url, { ".claude/hooks/generated-artifacts.json": LIST, "gen/out.txt": "0\n", "src/a.txt": "a\n" });
    git(url, "checkout", "-q", "-b", "feat");
    const head = commit(url, pr);
    git(url, "checkout", "-q", "main");
    const mainSha = commit(url, main);
    const payload = join(root, "payload.json");
    let n = 0;
    const sync = (over: object = {}) => {
      const dir = join(root, `t${n++}`);
      const lines: string[] = [];
      cloneAt({ url, dir, branch: "feat", head });
      const say = (l: string) => lines.push(l);
      const result = () => syncTree({ dir, payload, mainSha, head, exempt: false, out: say, err: say, ...over });
      return { dir, lines, result };
    };
    return { url, head, mainSha, payload, sync };
  };
  const files = (o: Record<string, string>) =>
    JSON.stringify({
      files: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Buffer.from(v).toString("base64")])),
    });

  it("carries the root link refusal into the sync report", () => {
    const r = setup({ "CHANGELOG.md": "## [Unreleased]\n\n- [guide](docs/testing.md)\n" }, { "src/c.txt": "c\n" });
    writeFileSync(r.payload, files({}));
    const trial = r.sync();
    const report = trial.result();
    expect(report.state).toBe("conflict");
    expect(report.conflicts.join("\n")).toContain("relative link");
    expect(report.conflicts.join("\n")).not.toContain("outside [Unreleased]");
  });

  it("the second merge repeats the trial's tree from the payload alone, and prints the law 3 line", () => {
    const r = setup({ "gen/out.txt": "1\n", "src/b.txt": "b\n" }, { "gen/out.txt": "2\n", "src/c.txt": "c\n" });
    const trial = r.sync({ regenerate: () => writeFileSync(r.payload, files({ "gen/out.txt": "3\n" })) });
    expect(trial.result(), trial.lines.join("\n")).toMatchObject({ state: "ready", conflicts: [] });
    const again = r.sync();
    const { state, head } = again.result();
    expect(state).toBe("ready");
    expect(git(again.dir, "rev-parse", "HEAD^{tree}")).toBe(git(trial.dir, "rev-parse", "HEAD^{tree}"));
    expect(git(again.dir, "log", "-1", "--format=%P")).toBe(`${r.head} ${r.mainSha}`);
    expect(readFileSync(join(again.dir, "gen/out.txt"), "utf8")).toBe("3\n");
    expect(again.lines.filter((l) => l.startsWith("law 3: "))).toHaveLength(1);
    expect(again.lines).toContain(`head: ${head}`);
  });

  it("pushes the checked merge to the exact PR branch and refuses a reset, deletion or other tip", () => {
    const r = setup({ "src/b.txt": "b\n" }, { "src/c.txt": "c\n" });
    writeFileSync(r.payload, files({}));
    const again = r.sync();
    const args = { dir: again.dir, branch: "feat", head: r.head, mainSha: r.mainSha };
    const push = () => syncPr.pushMerge(args);
    expect(push).toThrow(/parents/);
    const merged = again.result();
    expect(merged.state).toBe("ready");
    const remote = () => git(r.url, "rev-parse", "refs/heads/feat");
    const base = git(r.url, "rev-parse", "feat^");
    for (const moved of [base, r.mainSha]) {
      git(r.url, "update-ref", "refs/heads/feat", moved);
      expect(push).toThrow(/moved/);
      expect(remote()).toBe(moved);
    }
    git(r.url, "update-ref", "-d", "refs/heads/feat");
    expect(push).toThrow(/moved/);
    expect(git(r.url, "branch", "--list", "feat")).toBe("");
    git(r.url, "update-ref", "refs/heads/feat", r.head);
    expect(push()).toBe(merged.head);
    expect(remote()).toBe(merged.head);
    expect(git(r.url, "rev-parse", "main")).toBe(r.mainSha);
  });

  it.skipIf(process.platform === "win32")("keeps raw conflict paths as data and escapes the merge log", () => {
    const path = "x%0A\n::error::f";
    const r = setup({ [path]: "pr\n" }, { [path]: "main\n" });
    const trial = r.sync();
    expect(trial.result().conflicts).toEqual([path]);
    expect(trial.lines.join("\n")).toContain("x%250A%0A%3A%3Aerror%3A%3Af");
    expect(trial.lines.join("\n")).not.toContain(path);
  });

  it("a hand conflict names its files and never regenerates; a branch that has main is up to date", () => {
    const r = setup({ "src/a.txt": "pr\n" }, { "src/a.txt": "main\n" });
    const never = () => {
      throw new Error("regenerated");
    };
    expect(r.sync({ regenerate: never }).result()).toEqual({
      state: "conflict",
      conflicts: ["src/a.txt"],
      head: r.head,
    });
    const same = setup({ "src/b.txt": "b\n" }, { "src/c.txt": "c\n" });
    git(same.url, "checkout", "-q", "-B", "feat", "main");
    const t = same.sync({ regenerate: never, head: same.mainSha });
    git(t.dir, "reset", "-q", "--hard", same.mainSha);
    expect(t.result()).toMatchObject({ state: "up-to-date", head: same.mainSha });
  });

  it("main moved, or a payload outside the committed lists: it fails with nothing committed", () => {
    const r = setup({ "src/b.txt": "b\n", "src/x.txt": "x\n" }, { "src/c.txt": "c\n" });
    writeFileSync(r.payload, files({ "src/a.txt": "stolen\n" }));
    const bad = r.sync();
    expect(bad.result).toThrow("nothing was pushed");
    expect(bad.lines.join("\n")).toContain('not a generated artifact: "src/a.txt"');
    writeFileSync(r.payload, files({}));
    const moved = r.sync({ mainSha: A });
    expect(moved.result).toThrow("nothing was pushed");
    expect(moved.lines.join("\n")).toContain("main moved, dispatch again");
    for (const t of [bad, moved]) expect(git(t.dir, "rev-parse", "HEAD")).toBe(r.head);
  });
});

describe("sync.yml", () => {
  const yml = readFileSync(new URL("../.github/workflows/sync.yml", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const jobs: Record<string, string> = Object.fromEntries(
    yml
      .slice(yml.indexOf("\njobs:\n") + 7)
      .split(/\n(?= {2}[a-z]+:\n)/)
      .map((block) => [block.trim().split(":")[0], block]),
  );

  it("starts only by hand, and every job only for the owner on main's copy", () => {
    expect(yml).toMatch(/\non:\n {2}workflow_dispatch:\n/);
    const triggers = yml.slice(yml.indexOf("\non:\n"), yml.indexOf("\npermissions:"));
    expect(triggers.match(/^ {2}\w+:/gm)).toEqual(["  workflow_dispatch:"]);
    expect(yml).toContain("\npermissions: {}\n");
    expect(Object.keys(jobs)).toEqual(["prepare", "push", "report"]);
    for (const [name, job] of Object.entries(jobs))
      for (const c of [
        "github.ref == 'refs/heads/main'",
        "github.actor == github.repository_owner",
        "github.triggering_actor == github.repository_owner",
      ])
        expect(/^ {4}if: (.+)$/m.exec(job)?.[1], name).toContain(c);
  });

  it("the token is in the push job's last step only; the PR's code runs in the prepare job only", () => {
    const { prepare, push, report } = jobs;
    expect(yml.match(/secrets\./g)).toHaveLength(1);
    const last = push!.slice(push!.lastIndexOf("\n      - "));
    expect(last).toMatch(/GH_TOKEN: \$\{\{ secrets\.TRAIN_TOKEN \}\}/);
    expect(last).toContain("sync-pr.mjs push ");
    expect(push).toMatch(/^ {4}environment: train$/m);
    for (const job of [prepare!, report!]) expect(job).not.toMatch(/environment:|secrets\.|contents: write/);
    // `prepare` is the mode that starts the container; nothing else runs npm, and no step uses a cache.
    expect(yml.match(/sync-pr\.mjs prepare /g)).toHaveLength(1);
    expect(prepare).toContain("sync-pr.mjs prepare ");
    const steps = yml.slice(yml.indexOf("\njobs:\n")).replace(/^\s*#.*$/gm, "");
    expect(steps).not.toMatch(/\bnpm (?:ci|install|run)\b|actions\/cache|^\s*cache:/m);
    expect(steps.match(/actions\/checkout@/g)).toHaveLength(3);
    expect(steps.match(/persist-credentials: false/g)).toHaveLength(3);
    expect(steps).not.toMatch(/^\s*ref:/m);
  });
});
