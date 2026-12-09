/** scripts/main-red.mjs and .claude/hooks/red-main-gate.mjs: no agent merge on a red `main` unless declared the fix. */

import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs hook with no type declarations.
import { gate, prMerges } from "../.claude/hooks/red-main-gate.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { judgeMain, mainRunsPath, readMainState, redMessage } from "../scripts/main-red.mjs";
import { mkTmp } from "./helpers/tmp.js";

type Run = { id: number; run_number: number; status: string; conclusion: string | null };
const run = (n: number, status: string, conclusion: string | null = null): Run => ({
  id: 100 + n,
  run_number: n,
  status,
  conclusion,
});
const judge = (...runs: Run[]) => judgeMain({ workflow_runs: runs });

describe("judgeMain: the newest completed push run decides", () => {
  it("green, red, and a red run under a newer completed one", () => {
    expect(judge(run(5, "completed", "success"))).toMatchObject({ red: false, run: { id: 105 } });
    expect(judge(run(5, "completed", "failure"))).toMatchObject({ red: true, run: { id: 105 }, running: 0 });
    // Out of order on purpose: the run number decides, not the list position.
    expect(judge(run(4, "completed", "failure"), run(5, "completed", "success")).red).toBe(false);
  });

  it("passes over a run still in progress, either way", () => {
    expect(judge(run(6, "in_progress"), run(5, "completed", "failure"))).toMatchObject({ red: true, running: 1 });
    expect(judge(run(6, "queued"), run(5, "completed", "success")).red).toBe(false);
  });

  it("reads cancelled and skipped as not red", () => {
    expect(judge(run(6, "completed", "cancelled"), run(5, "completed", "failure")).red).toBe(false);
    expect(judge(run(5, "completed", "skipped")).red).toBe(false);
  });

  it("cannot tell from an odd or empty response", () => {
    for (const r of [null, {}, { workflow_runs: "x" }, { workflow_runs: [] }, { workflow_runs: [run(1, "queued")] }])
      expect(judgeMain(r).red).toBeNull();
    expect(judgeMain({ workflow_runs: [{ id: 1, status: "completed", conclusion: "failure" }] }).red).toBeNull();
  });

  it("the refusal names the run, its URL and the override", () => {
    const v = { red: true, run: { id: 9, url: "https://x/runs/9", sha: "a".repeat(40) }, running: 1 };
    expect(redMessage(v, "`--fixes-red-main`")).toMatch(
      /run 9 on a{12} concluded failure, https:\/\/x\/runs\/9 \(1 newer run\(s\) still running.*`--fixes-red-main`$/,
    );
  });
});

describe("readMainState: fails open", () => {
  const spawnOf = (r: object) => (cmd: string, args: string[], o: { timeout: number }) => {
    expect([cmd, args, o.timeout]).toEqual(["gh", ["api", mainRunsPath("o/r")], 3000]);
    return r;
  };
  it("judges what gh prints", () => {
    const stdout = JSON.stringify({ workflow_runs: [run(2, "completed", "failure")] });
    expect(readMainState("o/r", { spawn: spawnOf({ status: 0, stdout }) }).red).toBe(true);
  });
  it("no gh, a timeout, an error exit, no JSON, a throw: red is null", () => {
    const cases: [object, RegExp][] = [
      [{ error: Object.assign(new Error("spawn gh ENOENT"), { code: "ENOENT" }) }, /ENOENT/],
      [{ error: Object.assign(new Error("t"), { code: "ETIMEDOUT" }), status: null }, /within 3000 ms/],
      [
        { status: 1, stderr: "HTTP 403: API rate limit exceeded\nmore" },
        /exited 1: HTTP 403: API rate limit exceeded$/,
      ],
      [{ status: 4, stderr: "gh auth login" }, /exited 4/],
      [{ status: 0, stdout: "<html>" }, /no JSON/],
    ];
    for (const [r, why] of cases) {
      const v = readMainState("o/r", { spawn: spawnOf(r) });
      expect(v.red).toBeNull();
      expect(v.why).toMatch(why);
    }
    const thrown = readMainState("o/r", {
      spawn: () => {
        throw new Error("boom");
      },
    });
    expect(thrown).toEqual({ red: null, why: "gh: boom" });
  });
});

describe("red-main-gate: which commands it reads", () => {
  it("finds gh pr merge in Bash and PowerShell command lines", () => {
    const sha = "b".repeat(40);
    for (const c of [
      `gh pr merge 12 --merge --match-head-commit ${sha}`,
      "cd D:/x && gh pr merge 12 --merge",
      "GH_PROMPT_DISABLED=1 gh pr merge 12",
      "timeout 30 gh pr merge 12",
      "gh.exe pr merge 12 --merge",
      '& "C:\\Program Files\\GitHub CLI\\gh.exe" pr merge 12',
      "$env:GH_PROMPT_DISABLED = 1; gh pr merge 12 --merge 2>&1",
      'bash -c "gh pr merge 12 --merge"',
      "pwsh -Command 'gh pr merge 12'",
    ])
      expect(prMerges(c), c).toEqual([{ repo: null }]);
  });

  it("reads the target repository from -R, --repo and a PR URL", () => {
    expect(prMerges("gh pr merge 3 -R Other/Repo")).toEqual([{ repo: "other/repo" }]);
    expect(prMerges("gh pr merge 3 --repo=github.com/o/r")).toEqual([{ repo: "o/r" }]);
    expect(prMerges("gh pr merge https://github.com/O/R/pull/3 --merge")).toEqual([{ repo: "o/r" }]);
  });

  it("ignores mentions and other gh commands", () => {
    for (const c of [
      'git commit -m "gh pr merge 12 is blocked"',
      "echo gh pr merge 12",
      "gh pr view 12 --json state",
      "gh pr list --search merge",
      "rg 'gh pr merge' docs",
    ])
      expect(prMerges(c), c).toEqual([]);
  });
});

describe("red-main-gate: the decision", () => {
  let repo = "";
  let other = "";
  beforeAll(() => {
    const root = mkTmp("red-main-gate-");
    repo = join(root, "repo");
    other = join(root, "other");
    for (const [dir, url] of [
      [repo, "https://github.com/O/R.git"],
      [other, "git@github.com:o/elsewhere.git"],
    ] as const) {
      mkdirSync(dir);
      execFileSync("git", ["init", "-q", dir]);
      execFileSync("git", ["-C", dir, "remote", "add", "origin", url]);
    }
  });
  afterAll(() => {
    if (repo) rmSync(join(repo, ".."), { recursive: true, force: true });
  });

  const redState = { red: true, run: { id: 9, url: "https://x/runs/9", sha: "c".repeat(40) }, running: 0 };
  const decide = (command: string, state: object, cwd = repo) => {
    const seen: string[] = [];
    const warnings: string[] = [];
    const reason = gate(
      { tool_name: "Bash", tool_input: { command }, cwd },
      {
        hookRepo: repo,
        readState: (r: string) => {
          seen.push(r);
          return state;
        },
        warn: (l: string) => warnings.push(l),
      },
    );
    return { reason, seen, warnings };
  };

  it("blocks a merge into this repository while main is red, naming the run and the token", () => {
    const d = decide("gh pr merge 12 --merge", redState);
    expect(d.seen).toEqual(["o/r"]);
    expect(d.reason).toMatch(/run 9 .*https:\/\/x\/runs\/9.*`#fixes-red-main`/);
    expect(decide("gh pr merge 12 -R o/r", redState, other).reason).not.toBeNull();
    expect(decide(`cd ${repo} && gh pr merge 12`, redState, other).reason).not.toBeNull();
  });

  it("lets through: the declared fix, a green main, another repository, a mention; no read for those", () => {
    expect(decide("gh pr merge 12 --merge #fixes-red-main", redState)).toEqual({
      reason: null,
      seen: [],
      warnings: [],
    });
    expect(decide("gh pr merge 12", { red: false, run: redState.run, running: 0 }).reason).toBeNull();
    const passes: [string, string][] = [
      ["gh pr merge 12 -R o/elsewhere", repo],
      ["gh pr merge 12", other],
      [`cd ${other} && gh pr merge 12`, repo],
      ["git log --grep 'gh pr merge'", repo],
    ];
    for (const [c, cwd] of passes) expect(decide(c, redState, cwd).seen, c).toEqual([]);
  });

  it("fails open with one warning when main's state cannot be read", () => {
    const d = decide("gh pr merge 12", { red: null, why: "gh gave no answer within 3000 ms" });
    expect(d.reason).toBeNull();
    expect(d.warnings).toEqual(["could not tell whether main is red (gh gave no answer within 3000 ms); not blocking"]);
  });
});
