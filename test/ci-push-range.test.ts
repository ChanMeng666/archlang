/** scripts/ci-push-range.mjs and ci.yml's Verdict: when a push to `main` takes the records verdict, and every way it fails open. */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as ciProven from "../scripts/ci-proven.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as ciPushRange from "../scripts/ci-push-range.mjs";

const { main, pushRange } = ciPushRange;
const { FULL_RUN_JOBS, fullRun, isTrainRun, NOTHING_TO_RUN_STEPS } = ciProven;

type Verdict = { range: boolean; reason: string };
type Json = Record<string, any>;

const REPO = "owner/repo";
const h = (c: string) => c.repeat(40);
const SHA = h("1");
const BEFORE = h("2");
const comparePath = `/repos/${REPO}/compare/${BEFORE}...${SHA}?per_page=1`;
const runsPath = `/repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${BEFORE}&event=push&branch=main&per_page=100`;

const compare = (over: Json = {}): Json => ({
  status: "ahead",
  ahead_by: 1,
  behind_by: 0,
  merge_base_commit: { sha: BEFORE },
  files: [{ filename: "docs/backlog.md" }],
  ...over,
});
const run = (over: Json = {}): Json => ({
  id: 41,
  head_sha: BEFORE,
  event: "push",
  head_branch: "main",
  repository: { full_name: REPO },
  status: "completed",
  conclusion: "success",
  ...over,
});
const runs = (...workflow_runs: Json[]) => ({ total_count: workflow_runs.length, workflow_runs });

/** A `get` over a path → response table; a path the table lacks throws, as an HTTP 404 does. */
const api = (over: Record<string, unknown> = {}) => {
  const table: Record<string, unknown> = { [comparePath]: compare(), [runsPath]: runs(run()), ...over };
  return async (path: string) => {
    if (!(path in table)) throw new Error(`GET ${path}: HTTP 404`);
    return table[path];
  };
};
const decide = (table?: Record<string, unknown>, args: Json = {}): Promise<Verdict> =>
  pushRange(api(table), { repo: REPO, sha: SHA, before: BEFORE, forced: "false", ...args });

describe("ci-push-range: a usable range", () => {
  it("is a non-forced fast-forward from a green before that changed a file", async () => {
    expect((await decide()).range).toBe(true);
  });
});

describe("ci-push-range: every doubt fails open (the push runs in full)", () => {
  it.each([
    ["an all-zero before (a new branch)", { before: h("0") }],
    ["a missing before", { before: undefined }],
    ["an empty before", { before: "" }],
    ["a short before", { before: "2222222" }],
    ["before equal to the pushed commit", { before: SHA }],
    ["a forced push", { forced: "true" }],
    ["a missing forced field", { forced: undefined }],
    ["a malformed pushed SHA", { sha: "HEAD" }],
  ])("%s", async (_, args) => {
    expect((await decide(undefined, args)).range).toBe(false);
  });

  it.each([
    ["before not an ancestor (diverged)", { [comparePath]: compare({ status: "diverged", behind_by: 2 }) }],
    [
      "before is ahead of the pushed commit",
      { [comparePath]: compare({ status: "behind", ahead_by: 0, behind_by: 1 }) },
    ],
    ["a merge base other than before", { [comparePath]: compare({ merge_base_commit: { sha: h("3") } }) }],
    ["an empty diff", { [comparePath]: compare({ files: [] }) }],
    ["a diff with no files list", { [comparePath]: compare({ files: undefined }) }],
    ["no push run for before", { [runsPath]: runs() }],
    ["before's push run still running", { [runsPath]: runs(run({ status: "in_progress", conclusion: null })) }],
    ["before's push run red", { [runsPath]: runs(run({ conclusion: "failure" })) }],
    ["before's push run cancelled", { [runsPath]: runs(run({ conclusion: "cancelled" })) }],
    ["one of before's push runs red", { [runsPath]: runs(run(), run({ id: 42, conclusion: "failure" })) }],
    ["only a pull_request run for before", { [runsPath]: runs(run({ event: "pull_request" })) }],
    ["only another branch's run for before", { [runsPath]: runs(run({ head_branch: "next" })) }],
    ["only a fork's run for before", { [runsPath]: runs(run({ repository: { full_name: "fork/repo" } })) }],
    ["a runs list on more than one page", { [runsPath]: { total_count: 2, workflow_runs: [run()] } }],
    ["an unexpected runs response", { [runsPath]: { workflow_runs: "nope" } }],
    ["an unexpected compare response", { [comparePath]: null }],
  ])("%s", async (_, table) => {
    expect((await decide(table)).range).toBe(false);
  });

  it("an API error, a timeout, a non-push event or no token", async () => {
    const env = {
      GITHUB_EVENT_NAME: "push",
      GITHUB_REF: "refs/heads/main",
      GITHUB_REPOSITORY: REPO,
      GITHUB_SHA: SHA,
      GITHUB_TOKEN: "t",
      PUSH_BEFORE: BEFORE,
      PUSH_FORCED: "false",
    };
    expect(((await main(env, () => api())) as Verdict).range).toBe(true);
    const failing = () => async () => {
      throw new Error("HTTP 502");
    };
    expect(await main(env, failing)).toEqual({ range: false, reason: "error: HTTP 502" });
    const hanging = () => () => new Promise(() => {});
    expect(await main(env, hanging, 20)).toEqual({ range: false, reason: "timed out" });
    for (const over of [{ GITHUB_EVENT_NAME: "pull_request" }, { GITHUB_REF: "refs/heads/next" }, { GITHUB_TOKEN: "" }])
      expect(((await main({ ...env, ...over }, () => api())) as Verdict).range).toBe(false);
  });

  it("writes the one output the classification and the Verdict read, and ci.yml reads it only after a success", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ci-push-range-"));
    try {
      const env = {
        GITHUB_EVENT_NAME: "push",
        GITHUB_REF: "refs/heads/main",
        GITHUB_REPOSITORY: REPO,
        GITHUB_SHA: SHA,
        GITHUB_TOKEN: "t",
        PUSH_BEFORE: BEFORE,
        PUSH_FORCED: "false",
      };
      const out = join(dir, "output");
      await main({ ...env, GITHUB_OUTPUT: out }, () => api());
      expect(readFileSync(out, "utf8")).toBe("range=true\n");
      const out2 = join(dir, "output2");
      await main({ ...env, PUSH_FORCED: "true", GITHUB_OUTPUT: out2 }, () => api());
      expect(readFileSync(out2, "utf8")).toBe("range=false\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    const gh = (body: string) => ["$", "{{ ", body, " }}"].join("");
    const yml = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    expect(yml).toContain(`PUSH_FORCED: ${gh("github.event.forced")}`);
    expect(yml).toContain(
      `if: github.event_name == 'pull_request' || (steps.range.outcome == 'success' && steps.range.outputs.range == 'true')`,
    );
    expect(yml).toContain(
      `PUSH_RECORDS: ${gh("steps.range.outcome == 'success' && steps.range.outputs.range == 'true' && steps.filter.outcome == 'success' && steps.filter.outputs.code == 'false'")}`,
    );
  });
});

// ---------------------------------------------------------------------------------------------------
// ci.yml's Verdict step, executed: its `run:` block is cut from the workflow and run in bash over the
// event combinations, so reordering its branches or dropping a condition (a proven push is never a
// records push; a push reads PUSH_RECORDS, never CODE) fails here rather than on `main`.

/** The Verdict step's `run: |` body, as the runner gets it. */
function verdictScript(): string {
  const lines = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8").split(/\r?\n/);
  const at = lines.indexOf("      - name: Verdict");
  const run = lines.indexOf("        run: |", at);
  if (at < 0 || run < 0 || run - at > 20) throw new Error("ci.yml: no `run: |` block in the Verdict step");
  const body: string[] = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== "" && !line.startsWith(" ".repeat(10))) break;
    body.push(line.slice(10));
  }
  while (body.at(-1) === "") body.pop();
  return `${body.join("\n")}\n`;
}

const HAS_BASH = spawnSync("bash", ["--version"], { encoding: "utf8" }).status === 0;

describe.skipIf(!HAS_BASH && !process.env.CI)("ci.yml's Verdict, run in bash", () => {
  const script = verdictScript();
  /** The step's outputs and summary for one event; every unset input is empty, as on the runner. */
  const verdict = (env: Record<string, string>) => {
    const dir = mkdtempSync(join(tmpdir(), "ci-verdict-"));
    try {
      writeFileSync(join(dir, "out"), "");
      writeFileSync(join(dir, "summary"), "");
      const inputs = { EVENT: "", CODE: "", HEAD_REF: "", HEAD_REPO: "", PROVEN: "", PROOF: "", PUSH_RECORDS: "" };
      const r = spawnSync("bash", ["-eo", "pipefail", "-s"], {
        input: script,
        cwd: dir,
        encoding: "utf8",
        env: { ...process.env, REPO, ...inputs, ...env, GITHUB_OUTPUT: "out", GITHUB_STEP_SUMMARY: "summary" },
      });
      expect(r.status, r.stderr).toBe(0);
      const out: Record<string, string> = Object.fromEntries(
        readFileSync(join(dir, "out"), "utf8")
          .split("\n")
          .filter(Boolean)
          .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
      );
      return { ...out, summary: readFileSync(join(dir, "summary"), "utf8") };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  /** `code full_leg proven records_push proof`; on a push the three outcomes are full, records-push and proven. */
  const pick = (v: Record<string, string>) => [v.code, v.full_leg, v.proven, v.records_push, v.proof ?? "-"].join(" ");
  const FULL_PUSH = "true true false false -";
  const RECORDS_PUSH = "true false false true -";
  const PROVEN_PUSH = "true false true false u";

  it.each([
    ["records-only push", { EVENT: "push", PUSH_RECORDS: "true", PROVEN: "false" }, RECORDS_PUSH],
    ["code push", { EVENT: "push", PUSH_RECORDS: "false", PROVEN: "false" }, FULL_PUSH],
    ["push whose classification did not run", { EVENT: "push" }, FULL_PUSH],
    ["push: CODE alone is never read", { EVENT: "push", CODE: "false", PUSH_RECORDS: "false" }, FULL_PUSH],
    ["proven push", { EVENT: "push", PROVEN: "true", PROOF: "u" }, PROVEN_PUSH],
    ["proven records-only push", { EVENT: "push", PUSH_RECORDS: "true", PROVEN: "true", PROOF: "u" }, PROVEN_PUSH],
    ["proven without a proof URL", { EVENT: "push", PUSH_RECORDS: "true", PROVEN: "true" }, RECORDS_PUSH],
    ["records-only PR", { EVENT: "pull_request", CODE: "false" }, "false false false false -"],
    ["code PR", { EVENT: "pull_request", CODE: "true" }, "true false false false -"],
    ["PR whose classification failed", { EVENT: "pull_request" }, "true false false false -"],
    [
      "PR: PUSH_RECORDS is never read",
      { EVENT: "pull_request", CODE: "true", PUSH_RECORDS: "true" },
      "true false false false -",
    ],
    [
      "train PR, code",
      { EVENT: "pull_request", CODE: "true", HEAD_REPO: REPO, HEAD_REF: "train/x" },
      "true true false false -",
    ],
    [
      "train PR, records",
      { EVENT: "pull_request", CODE: "false", HEAD_REPO: REPO, HEAD_REF: "train/x" },
      "false false false false -",
    ],
    [
      "a fork's train/ branch",
      { EVENT: "pull_request", CODE: "true", HEAD_REPO: "fork/repo", HEAD_REF: "train/x" },
      "true false false false -",
    ],
    ["merge_group", { EVENT: "merge_group", PUSH_RECORDS: "true", CODE: "false" }, "true true false false -"],
  ] as [string, Record<string, string>, string][])("%s", (_, env, want) => {
    expect(pick(verdict(env))).toBe(want);
  });

  it("says which kind of run it is", () => {
    expect(verdict({ EVENT: "push", PUSH_RECORDS: "true", PROVEN: "false" }).summary).toMatch(
      /^Record-only push: Node 22 runs in full/,
    );
    expect(verdict({ EVENT: "push", PUSH_RECORDS: "false" }).summary).toMatch(/^Push: every leg runs in full\./);
    expect(verdict({ EVENT: "pull_request", CODE: "false" }).summary).toMatch(/^Record-only change: /);
  });
});

// ---------------------------------------------------------------------------------------------------
// A records-push run runs Node 22 in full, so it can look busy; it must still never prove a merge.

describe("a records-push run is never proof (scripts/ci-proven.mjs)", () => {
  const PLATFORM = /^(Node 18|Node 20|Windows) tests /;
  const LEAF =
    /^(Workspace builds|Playground E2E (chromium|engines)|3D package (suite|frame-budget) pass|Docs site E2E \d)/;
  /** A `runs/{id}/jobs` response shaped like a records push: platform shards and CHANGELOG skipped, leaves on their marker. */
  const jobs = (leafMarker: boolean, pushSkips: boolean) => {
    const list = (FULL_RUN_JOBS as string[]).map((name) => {
      const skipped = pushSkips && (PLATFORM.test(name) || name === "CHANGELOG under [Unreleased]");
      const marker = leafMarker && LEAF.test(name);
      return {
        name,
        run_attempt: 1,
        status: "completed",
        conclusion: skipped ? "skipped" : "success",
        steps: skipped ? [] : [{ name: marker ? NOTHING_TO_RUN_STEPS[0] : "Run", conclusion: "success" }],
      };
    });
    return { total_count: list.length, jobs: list };
  };
  const run = { run_attempt: 1 };

  it("the same job list with every job run is a full run (the shape is valid)", () => {
    expect(fullRun(jobs(false, false), run).ok).toBe(true);
  });

  it("refuses it: its leaves ran the record-only marker, and its platform shards were skipped", () => {
    expect(fullRun(jobs(true, true), run).ok).toBe(false);
    expect(fullRun(jobs(true, false), run).reason).toMatch(/Record-only change, nothing to run on this leg/);
    expect(fullRun(jobs(false, true), run).reason).toMatch(/concluded skipped/);
  });

  it("refuses its event: only a train PR's pull_request run can prove", () => {
    const base = {
      id: 1,
      workflow_id: 7,
      head_sha: SHA,
      head_branch: "train/x",
      repository: { full_name: REPO },
      head_repository: { full_name: REPO },
      status: "completed",
      conclusion: "success",
      run_attempt: 1,
      html_url: "https://example.com/r/1",
    };
    const args = { repo: REPO, headSha: SHA, workflowId: 7 };
    expect(isTrainRun({ ...base, event: "pull_request" }, args)).toBe(true);
    expect(isTrainRun({ ...base, event: "push", head_branch: "main" }, args)).toBe(false);
  });
});
