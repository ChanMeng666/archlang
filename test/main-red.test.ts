/** scripts/main-red.mjs and .claude/hooks/red-main-gate.mjs: no agent merge on a red `main` unless declared the fix. */

import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs hook with no type declarations.
import { redMainExit } from "../.claude/hooks/local-gate.mjs";
// @ts-expect-error — a zero-dep .mjs hook with no type declarations.
import { gate, prMerges } from "../.claude/hooks/red-main-gate.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { judgeMain, mainRunsPath, readMainState, redMessage } from "../scripts/main-red.mjs";
import { mkTmp } from "./helpers/tmp.js";

const ROOT = resolve(__dirname, "..");

type Run = { id: number; run_number: number; status: string; conclusion: string | null; run_attempt?: number };
const run = (n: number, status: string, conclusion: string | null = null, run_attempt = 1): Run => ({
  id: 100 + n,
  run_number: n,
  status,
  conclusion,
  run_attempt,
});
const judge = (...runs: Run[]) => judgeMain({ workflow_runs: runs });

describe("judgeMain: the newest decisive push run decides", () => {
  it("green, red, and a red run under a newer decisive green", () => {
    expect(judge(run(5, "completed", "success"))).toMatchObject({ red: false, run: { id: 105 } });
    expect(judge(run(5, "completed", "failure"))).toMatchObject({
      red: true,
      run: { id: 105, state: "concluded failure" },
      running: 0,
    });
    // Out of order on purpose: the run number decides, not the list position.
    expect(judge(run(4, "completed", "failure"), run(5, "completed", "success")).red).toBe(false);
  });

  it("passes over a first attempt still in progress, either way", () => {
    expect(judge(run(6, "in_progress"), run(5, "completed", "failure"))).toMatchObject({ red: true, running: 1 });
    expect(judge(run(6, "queued"), run(5, "completed", "success")).red).toBe(false);
  });

  it("reads a run being re-run as red, even over an older green", () => {
    const v = judge(run(6, "in_progress", null, 2), run(5, "completed", "success"));
    expect(v).toMatchObject({ red: true, run: { id: 106, state: "is in_progress on attempt 2, a re-run" } });
  });

  it("reads startup_failure and timed_out as red; neutral, action_required, stale and skipped as green", () => {
    for (const c of ["failure", "startup_failure", "timed_out"])
      expect(judge(run(5, "completed", c)).red, c).toBe(true);
    for (const c of ["success", "skipped", "neutral", "action_required", "stale"])
      expect(judge(run(5, "completed", c)).red, c).toBe(false);
  });

  it("looks through a cancelled run to the one before it", () => {
    expect(judge(run(6, "completed", "cancelled"), run(5, "completed", "failure"))).toMatchObject({
      red: true,
      run: { id: 105 },
    });
    expect(judge(run(6, "completed", "cancelled"), run(5, "completed", "success")).red).toBe(false);
  });

  it("a green run does not cover an older run re-run after it was created, red or still running", () => {
    // A records-only push run (6) went green over a green full run (5); then 5 was re-run and failed.
    const at = (r: Run, created_at: string, run_started_at: string) => ({ ...r, created_at, run_started_at });
    const green6 = at(run(6, "completed", "success"), "2026-12-10T10:00:00Z", "2026-12-10T10:00:00Z");
    const later = "2026-12-10T11:00:00Z";
    expect(judge(green6, at(run(5, "completed", "failure", 2), "2026-12-10T09:00:00Z", later))).toMatchObject({
      red: true,
      run: { id: 105, state: "concluded failure on attempt 2, a re-run started after run 106", rerun: false },
    });
    expect(judge(green6, at(run(5, "in_progress", null, 2), "2026-12-10T09:00:00Z", later))).toMatchObject({
      red: true,
      run: { id: 105, rerun: true },
    });
    // Re-run BEFORE the green run was created: the green run read it at its start, so it still decides.
    const earlier = "2026-12-10T09:30:00Z";
    expect(judge(green6, at(run(5, "completed", "failure", 2), "2026-12-10T09:00:00Z", earlier)).red).toBe(false);
    // A later re-run that went green, or a first attempt, changes nothing; an unreadable time counts as later.
    expect(judge(green6, at(run(5, "completed", "success", 2), "2026-12-10T09:00:00Z", later)).red).toBe(false);
    expect(judge(green6, at(run(5, "completed", "failure"), "2026-12-10T09:00:00Z", later)).red).toBe(false);
    expect(judge(green6, run(5, "completed", "failure", 2)).red).toBe(true);
  });

  it("cannot tell from an odd or empty response", () => {
    for (const r of [
      null,
      {},
      { workflow_runs: "x" },
      { workflow_runs: [] },
      { workflow_runs: [run(1, "queued")] },
      { workflow_runs: [run(1, "completed", "cancelled")] },
    ])
      expect(judgeMain(r).red).toBeNull();
    expect(judgeMain({ workflow_runs: [{ id: 1, status: "completed", conclusion: "failure" }] }).red).toBeNull();
  });

  it("the refusal names the run, its URL and the override", () => {
    const v = { red: true, run: { id: 9, url: "https://x/runs/9", sha: "a".repeat(40), state: "concluded failure" } };
    expect(redMessage({ ...v, running: 1 }, "`--fixes-red-main`")).toMatch(
      /run 9 on a{12} concluded failure, https:\/\/x\/runs\/9 \(1 newer run\(s\) still running.*`--fixes-red-main`$/,
    );
    // A re-run's earlier attempt is unknown: the message says to wait, not that main is broken.
    const rerun = judge(run(6, "in_progress", null, 2));
    const text = redMessage(rerun, "`--fixes-red-main`");
    expect(text).toMatch(/^main's CI is being re-run: ci\.yml push run 106 .*Wait for it to finish; if this merge IS/);
    expect(text).not.toContain("main is red");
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
      expect(prMerges(c), c).toMatchObject([{ repo: null }]);
  });

  it("reads the target repository from -R, --repo and a PR URL, before or after merge", () => {
    expect(prMerges("gh pr merge 3 -R Other/Repo")).toMatchObject([{ repo: "other/repo" }]);
    expect(prMerges("gh pr merge 3 --repo=github.com/o/r")).toMatchObject([{ repo: "o/r" }]);
    expect(prMerges("gh pr merge 3 -R=o/r")).toMatchObject([{ repo: "o/r" }]);
    expect(prMerges("gh pr merge 3 -Ro/r")).toMatchObject([{ repo: "o/r" }]);
    expect(prMerges("gh pr -R o/r merge 3")).toMatchObject([{ repo: "o/r" }]);
    expect(prMerges("gh pr --repo o/r merge 3 --merge")).toMatchObject([{ repo: "o/r" }]);
    expect(prMerges("gh pr merge https://github.com/O/R/pull/3 --merge")).toMatchObject([{ repo: "o/r" }]);
    expect(prMerges("gh pr merge https://github.com/a/b/pull/3 -R o/r")).toMatchObject([{ repo: "o/r" }]);
  });

  it("ignores mentions, heredoc bodies and other gh commands", () => {
    for (const c of [
      'git commit -m "gh pr merge 12 is blocked"',
      "echo gh pr merge 12",
      "gh pr view 12 --json state",
      "gh pr list --search merge",
      "rg 'gh pr merge' docs",
      "git commit -F - <<'EOF'\nci: refuse\n\ngh pr merge 12 is blocked\nEOF",
      "cat > notes.md <<EOF\ngh pr merge 12\nEOF",
      "@'\nci: refuse\n\ngh pr merge 12 is blocked\n'@ | git commit -F -",
      "git commit -m @'\ngh pr merge 12\n'@",
    ])
      expect(prMerges(c), c).toEqual([]);
  });

  it("a token declares only the merge whose own segment it ends, as a comment", () => {
    const declared = (c: string) => prMerges(c).map((m: { declared: boolean }) => m.declared);
    expect(declared("gh pr merge 1 --merge #fixes-red-main")).toEqual([true]);
    expect(declared("gh pr merge 1 --merge #fixes-red-main ")).toEqual([true]);
    expect(declared("gh pr merge 1; gh pr merge 2 #fixes-red-main")).toEqual([false, true]);
    expect(declared("gh pr merge 1 #fixes-red-main\ngh pr merge 2")).toEqual([true, false]);
    expect(declared("gh pr merge 1\n#fixes-red-main")).toEqual([false]);
    expect(declared("gh pr merge 1 --body x\\ #fixes-red-main")).toEqual([false]);
    expect(declared("gh pr merge 1 --body 'see #fixes-red-main'")).toEqual([false]);
    expect(declared("gh pr merge 1 #fixes-red-main-ish")).toEqual([false]);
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

  const redState = {
    red: true,
    run: { id: 9, url: "https://x/runs/9", sha: "c".repeat(40), state: "concluded failure" },
    running: 0,
  };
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
    // The token counts only as the command's trailing comment.
    expect(decide("gh pr merge 12 --body 'see #fixes-red-main policy'", redState).reason).not.toBeNull();
    expect(decide("gh pr merge 12 #fixes-red-main-ish", redState).reason).not.toBeNull();
    expect(decide("gh pr merge 1 #fixes-red-main\ngh pr merge 2", redState).reason).not.toBeNull();
  });

  it("reads a leading cd's directory: a Git Bash drive path, and an unreadable one counts as this repository", () => {
    // `/d/x` is Git Bash's `D:/x`; elsewhere the plain path stands in for it.
    const bash = (p: string) =>
      process.platform === "win32" ? `/${p[0]?.toLowerCase()}${p.slice(2).replace(/\\/g, "/")}` : p;
    expect(decide(`cd ${bash(repo)} && gh pr merge 12`, redState, other).reason).not.toBeNull();
    expect(decide(`cd ${bash(other)} && gh pr merge 12`, redState, repo).seen).toEqual([]);
    for (const lead of ["~/somewhere", join(repo, "..", "missing"), "$HOME/x"])
      expect(decide(`cd ${lead} && gh pr merge 12`, redState, other).reason, lead).not.toBeNull();
  });

  it("lets through: the declared fix, a green main, another repository, a mention; no read for those", () => {
    expect(decide("gh pr merge 12 --merge #fixes-red-main\n", redState)).toEqual({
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

describe("local-gate.mjs loads the red-main gate only for a merge, and survives it not loading", () => {
  it("loads it only for a shell call that may merge", async () => {
    let loaded = 0;
    const load = async () => {
      loaded++;
      return { redMainHook: () => 2 };
    };
    const call = (tool_name: string, command: string) =>
      redMainExit({ tool_name, tool_input: { command } }, ROOT, load);
    expect(await call("Bash", "git status")).toBe(0);
    expect(await call("Edit", "gh pr merge 5")).toBe(0);
    expect(loaded).toBe(0);
    expect(await call("PowerShell", "gh pr merge 5")).toBe(2);
    expect(loaded).toBe(1);
  });

  it("with a broken red-main-gate.mjs, local-gate's own blocks hold and the merge runs with a warning", () => {
    const dir = mkTmp("local-gate-broken-");
    try {
      const hooks = join(dir, ".claude", "hooks");
      mkdirSync(hooks, { recursive: true });
      copyFileSync(join(ROOT, ".claude", "hooks", "local-gate.mjs"), join(hooks, "local-gate.mjs"));
      writeFileSync(join(hooks, "red-main-gate.mjs"), "<<<<<<< HEAD\nexport const x = 1;\n");
      const hook = (command: string) =>
        spawnSync(process.execPath, [join(hooks, "local-gate.mjs")], {
          input: JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: dir }),
          encoding: "utf8",
        });
      const heavy = hook("npx vitest run");
      expect(heavy.status, heavy.stderr).toBe(2);
      expect(heavy.stderr).toContain("vitest is CI's job");
      const merge = hook("gh pr merge 5 --merge");
      expect(merge.status, merge.stderr).toBe(0);
      expect(merge.stderr).toContain("the red-main gate did not load");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
