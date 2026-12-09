/** scripts/ci-push-range.mjs: when a push to `main` may take the records verdict, and every way it fails open. */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as ciPushRange from "../scripts/ci-push-range.mjs";

const { main, pushRange } = ciPushRange;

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
