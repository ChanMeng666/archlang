/** .github/workflows/main-red.yml's script, run over a fake GitHub: which green runs close the main-red issue (card TR26). */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const workflow = (name: string) => readFileSync(join(__dirname, "../.github/workflows", name), "utf8");

/** The `script: |` block, without its indentation, as actions/github-script receives it. */
const SCRIPT = (() => {
  const lines = workflow("main-red.yml").split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim() === "script: |");
  const body = lines.slice(at + 1).filter((l) => l.startsWith(" ".repeat(12)) || l.trim() === "");
  return body.map((l) => l.slice(12)).join("\n");
})();
const AsyncFunction = (async () => {}).constructor as new (...args: string[]) => (...args: unknown[]) => Promise<void>;

const BOT = { login: "github-actions[bot]" };
const url = (id: number) => `https://github.com/owner/repo/actions/runs/${id}`;
/** Whether the step that only a records push runs ran, in the green run under test. */
const RECORDS = "success";
const CODE = "skipped";
type Run = { status: string; conclusion: string | null };
const red: Run = { status: "completed", conclusion: "failure" };
const green: Run = { status: "completed", conclusion: "success" };

/** The alarm for green run 9 while an issue lists run 1; returns whether it closed the issue. */
async function closes(o: {
  step?: string;
  lists?: number;
  comments?: Array<{ user: { login: string }; body: string }>;
  runs?: Record<number, Run>;
}): Promise<boolean> {
  const { step, lists = 1, comments = [], runs = {} } = o;
  const issue = { number: 5, user: BOT, body: `<!-- archlang-main-red -->\n- aaaaaaaa "x": ${url(lists)}` };
  let closed = false;
  const jobs = [
    { name: "Node 18" },
    { name: "Node 22", steps: step ? [{ name: "Is before's push run still green?", conclusion: step }] : [] },
  ];
  const rest = {
    issues: {
      listForRepo: () => [issue],
      listComments: () => comments,
      createComment: async () => {},
      update: async (u: { state: string }) => {
        closed = u.state === "closed";
      },
    },
    actions: {
      listJobsForWorkflowRun: () => jobs,
      getWorkflowRun: async ({ run_id }: { run_id: number }) => {
        const run = runs[run_id];
        if (!run) throw new Error(`run ${run_id} was not expected to be read`);
        return { data: { head_sha: "a".repeat(40), ...run } };
      },
    },
  };
  const github = { rest, paginate: async (list: () => unknown[]) => list() };
  const wr = { id: 9, head_sha: "b".repeat(40), conclusion: "success", html_url: url(9) };
  const context = { repo: { owner: "owner", repo: "repo" }, payload: { workflow_run: wr } };
  await new AsyncFunction("github", "context", "core", SCRIPT)(github, context, { info: () => {} });
  return closed;
}

describe("main-red.yml: a green run closes the issue", () => {
  it("a code push's run does, whatever the issue lists", async () => {
    expect(await closes({ step: CODE })).toBe(true);
  });

  it("a records run does not while another commit's run is red or being re-run", async () => {
    expect(await closes({ step: RECORDS, runs: { 1: red } })).toBe(false);
    expect(await closes({ step: RECORDS, runs: { 1: { status: "in_progress", conclusion: null } } })).toBe(false);
  });

  it("a records run does once every other listed run is green", async () => {
    expect(await closes({ step: RECORDS, runs: { 1: green } })).toBe(true);
  });

  it("a records run closes the red it left itself, re-run to green", async () => {
    expect(await closes({ step: RECORDS, lists: 9 })).toBe(true);
  });

  it("the runs of the workflow's own comments count, anyone else's do not", async () => {
    const comment = (login: string) => [{ user: { login }, body: `Still red:\n- cccccccc "y": ${url(2)}` }];
    const runs = { 1: green, 2: red };
    expect(await closes({ step: RECORDS, comments: comment(BOT.login), runs })).toBe(false);
    expect(await closes({ step: RECORDS, comments: comment("someone"), runs })).toBe(true);
  });

  it("a run whose records step cannot be found is read as a records run", async () => {
    expect(await closes({ runs: { 1: red } })).toBe(false);
  });

  it("the step it looks for is ci.yml's, in the job `Node 22`, on a records push only", () => {
    const yml = workflow("ci.yml");
    const job = yml.slice(yml.indexOf("\n  node-22:\n"));
    expect(job.slice(0, job.indexOf("- name: Set up Node.js 22"))).toMatch(
      /^\n {2}node-22:\n {4}name: Node 22\n[\s\S]*- name: Is before's push run still green\?\n {8}if: needs\.changes\.outputs\.records_push == 'true'\n/,
    );
    expect(SCRIPT).toContain(`=== "Is before's push run still green?"`);
  });
});
