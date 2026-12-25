/** scripts/release-ci-run.mjs: the release guard accepts a tag only on a commit whose own push run was full or proven, never records-only. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { FULL_RUN_JOBS, NOTHING_TO_RUN_STEPS } from "../scripts/ci-proven.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { fullPushRun, main, PR_ONLY_JOBS, tagRun } from "../scripts/release-ci-run.mjs";

type Json = Record<string, any>;
const REPO = "owner/repo";
const SHA = "1".repeat(40);
const P1 = "2".repeat(40);
const P2 = "3".repeat(40);
const runsPath = `/repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${SHA}&event=push&branch=main&per_page=100`;
const jobsPath = (id: number) => `/repos/${REPO}/actions/runs/${id}/jobs?filter=latest&per_page=100`;
const commitPath = `/repos/${REPO}/git/commits/${SHA}`;

const PLATFORM = /^(Node 18|Node 20|Windows) tests /;
const LEAF =
  /^(Workspace builds|Playground E2E (chromium|engines)|3D package (suite|frame-budget) pass|Docs site E2E \d)/;

/**
 * A push run's latest-attempt jobs. `full`: only the PR-only CHANGELOG job skipped. `records`: the
 * platform shards skipped too, the leaves on the record-only step. `proven`: the Node 22 jobs skipped
 * as well, the leaves on the proven step.
 */
const jobs = (kind: "full" | "records" | "proven") => {
  const list = (FULL_RUN_JOBS as string[]).map((name) => {
    const skipped =
      (PR_ONLY_JOBS as string[]).includes(name) ||
      (kind !== "full" && PLATFORM.test(name)) ||
      (kind === "proven" && /^Node 22 (checks|tests )/.test(name));
    const marker = kind !== "full" && LEAF.test(name) ? NOTHING_TO_RUN_STEPS[kind === "records" ? 0 : 1] : undefined;
    return {
      name,
      status: "completed",
      conclusion: skipped ? "skipped" : "success",
      steps: skipped ? [] : [{ name: marker ?? "Run", conclusion: "success" }],
    };
  });
  return { total_count: list.length, jobs: list };
};
const pushRun = (over: Json = {}): Json => ({
  id: 7,
  head_sha: SHA,
  event: "push",
  head_branch: "main",
  repository: { full_name: REPO },
  status: "completed",
  conclusion: "success",
  html_url: "https://x/runs/7",
  ...over,
});
const runs = (...workflow_runs: Json[]) => ({ total_count: workflow_runs.length, workflow_runs });
const merge = { sha: SHA, tree: { sha: "4".repeat(40) }, parents: [{ sha: P1 }, { sha: P2 }] };

const api = (over: Record<string, unknown> = {}) => {
  const table: Record<string, unknown> = {
    [runsPath]: runs(pushRun()),
    [jobsPath(7)]: jobs("full"),
    [commitPath]: merge,
    ...over,
  };
  return async (path: string) => {
    if (!(path in table)) throw new Error(`GET ${path}: HTTP 404`);
    return table[path];
  };
};
const notProven = async () => ({ proven: false, reason: "no successful train PR run" });

describe("release-ci-run: the tag's own push run", () => {
  it("accepts a full push run: every leg ran, the PR-only CHANGELOG job skipped", async () => {
    expect(fullPushRun(jobs("full"))).toEqual({ ok: true, reason: "every leg ran" });
    expect(await tagRun(api(), { repo: REPO, sha: SHA }, notProven)).toMatchObject({ ok: true });
  });

  it("refuses a records-only push run: its platform shards were skipped and its leaves ran the record-only step", async () => {
    expect(fullPushRun(jobs("records")).reason).toMatch(/^job "Node 18 tests 1\/7" concluded skipped/);
    const v = await tagRun(api({ [jobsPath(7)]: jobs("records") }), { repo: REPO, sha: SHA }, notProven);
    expect(v.ok).toBe(false);
    expect(v.reason).toMatch(
      /did not run every leg \(job "Node 18 tests 1\/7" concluded skipped.*not proven \(no successful train PR run\)/,
    );
    // Even with every platform shard run, a leaf's record-only step is refused.
    const shardsRan = jobs("full");
    const leaf = shardsRan.jobs.find((j) => j.name === "Workspace builds") as Json;
    leaf.steps = [{ name: NOTHING_TO_RUN_STEPS[0], conclusion: "success" }];
    expect(fullPushRun(shardsRan).reason).toMatch(/Workspace builds" ran "Record-only change/);
  });

  it("accepts a proven push run only on ci-proven's own answer, asked with the commit's first parent as before", async () => {
    const asked: Json[] = [];
    const proven = async (_get: unknown, args: Json) => {
      asked.push(args);
      return { proven: true, reason: "r", proof: "https://x/runs/3" };
    };
    const v = await tagRun(api({ [jobsPath(7)]: jobs("proven") }), { repo: REPO, sha: SHA }, proven);
    expect(v).toEqual({ ok: true, reason: "push run https://x/runs/7 is proven by https://x/runs/3" });
    expect(asked).toEqual([{ repo: REPO, sha: SHA, runId: 7, before: P1 }]);
    expect((await tagRun(api({ [jobsPath(7)]: jobs("proven") }), { repo: REPO, sha: SHA }, notProven)).ok).toBe(false);
  });

  it("refuses a red, running or missing push run, and reads only the newest push run on main", async () => {
    for (const r of [
      runs(pushRun({ conclusion: "failure" })),
      runs(pushRun({ status: "in_progress", conclusion: null })),
      runs(),
      runs(pushRun({ event: "pull_request" })),
      runs(pushRun({ head_branch: "next" })),
      runs(pushRun({ repository: { full_name: "fork/repo" } })),
      runs(pushRun(), pushRun({ id: 8, conclusion: "failure" })),
      { workflow_runs: "x" },
    ])
      expect((await tagRun(api({ [runsPath]: r }), { repo: REPO, sha: SHA }, notProven)).ok, JSON.stringify(r)).toBe(
        false,
      );
  });

  it("refuses a workflow-runs list that is not on one page, or that does not say its total", async () => {
    for (const total_count of [2, 0, undefined])
      expect(
        await tagRun(api({ [runsPath]: { ...runs(pushRun()), total_count } }), { repo: REPO, sha: SHA }, notProven),
        String(total_count),
      ).toEqual({ ok: false, reason: "workflow-runs list not on one page" });
  });

  it("refuses an odd jobs list", async () => {
    expect(fullPushRun({ total_count: 2, jobs: [] }).ok).toBe(false);
    expect(fullPushRun(null).ok).toBe(false);
    const short = jobs("full");
    short.jobs = short.jobs.filter((j) => j.name !== "Windows (tests + drift)");
    short.total_count = short.jobs.length;
    expect(fullPushRun(short).reason).toBe('job "Windows (tests + drift)" is missing');
  });

  it("main exits 1 on an API error or no token, 0 on a full run", async () => {
    const env = { GITHUB_REPOSITORY: REPO, GITHUB_SHA: SHA, GH_TOKEN: "t" };
    const log = console.log;
    console.log = () => {};
    try {
      expect(await main(env, () => api())).toBe(0);
      expect(await main({ ...env, GH_TOKEN: "" }, () => api())).toBe(1);
      const failing = () => async () => {
        throw new Error("HTTP 502");
      };
      expect(await main(env, failing)).toBe(1);
    } finally {
      console.log = log;
    }
  });

  it("PR_ONLY_JOBS are exactly the jobs ci.yml runs on pull_request and merge_group alone", () => {
    const yml = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    const blocks = yml.split(/\n(?= {2}[a-z0-9-]+:\n)/).slice(1);
    const prOnly = blocks
      .filter((b) => /^ {4}if: github\.event_name == 'pull_request' \|\| github\.event_name == 'merge_group'$/m.test(b))
      .map((b) => /^ {4}name: (.+)$/m.exec(b)?.[1]);
    expect(prOnly).toEqual(PR_ONLY_JOBS);
  });

  it("release-guard.sh runs it after the required checks, and release.yml grants what it reads", () => {
    const guard = readFileSync(new URL("../scripts/release-guard.sh", import.meta.url), "utf8");
    expect(guard.indexOf("node scripts/release-ci-run.mjs || fail")).toBeGreaterThan(guard.indexOf("required=("));
    const release = readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8");
    for (const p of ["checks: read", "actions: read", "pull-requests: read"]) expect(release).toContain(`      ${p} #`);
  });
});
