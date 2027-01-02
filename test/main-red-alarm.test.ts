/** .github/workflows/main-red.yml's script, run over a fake GitHub: which runs open and close the main-red issue (card TR26). */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { MAX_CHAIN } from "../scripts/ci-push-range.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { judgeMain } from "../scripts/main-red.mjs";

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
type Run = { status: string; conclusion: string | null; run_number?: number };
const red: Run = { status: "completed", conclusion: "failure" };
const green: Run = { status: "completed", conclusion: "success" };

interface Scene {
  /** Run 9, the one that just completed: its conclusion, and what its records step did. */
  conclusion?: string;
  step?: string;
  /** The run the open issue's body names; `null` when no issue is open. */
  lists?: number | null;
  comments?: Array<{ user: { login: string }; body: string }>;
  /** The runs that can be read one by one; any other read fails. */
  runs?: Record<number, Run>;
  /**
   * The green push runs, by run number, and what the records step of each did; `null`: the list fails. By default
   * one full run older than every run a test names: a records run's anchor, which answers for no listed run.
   */
  greens?: Record<number, string> | null;
  /** The red code push runs in the same list, by run number. */
  reds?: number[];
  /** Number of initial 502s from the issue list or the list of failed jobs. */
  issuesErrors?: number;
  extra?: Array<{ number: number; user: { login: string }; body: string; pull_request?: object }>;
  deleted?: number[];
  nullData?: number[];
  closed?: number[];
  failClose?: number;
  failures?: string[];
  read?: number[];
  jobsErrors?: number;
}

/** Run the alarm once; run numbers default to their ids. Returns what it did to the issue. */
async function alarm(o: Scene): Promise<"closed" | "opened" | "commented" | "nothing"> {
  const { conclusion = "success", step, lists = 1, comments = [], runs = {}, greens = { 0: CODE }, reds = [] } = o;
  const issue = { number: 5, user: BOT, body: `<!-- archlang-main-red -->\n- aaaaaaaa "x": ${url(lists ?? 0)}` };
  let did: Awaited<ReturnType<typeof alarm>> = "nothing";
  const stepOf = (id: number) => (id === 9 ? step : reds.includes(id) ? CODE : greens?.[id]);
  let issuesErrors = o.issuesErrors ?? 0;
  let jobsErrors = o.jobsErrors ?? 0;
  const badGateway = () => {
    throw Object.assign(new Error("HTTP 502"), { status: 502 });
  };
  const rest = {
    issues: {
      listForRepo: () => {
        if (issuesErrors-- > 0) badGateway();
        return [...(lists === null ? [] : [issue]), ...(o.extra ?? [])];
      },
      listComments: () => comments,
      createLabel: async () => {},
      addLabels: async () => {},
      createComment: async () => {
        if (did === "nothing") did = "commented";
      },
      create: async () => {
        did = "opened";
        return { data: { number: 6 } };
      },
      update: async ({ issue_number }: { issue_number: number }) => {
        if (o.failClose === issue_number) throw new Error("write failed");
        o.closed?.push(issue_number);
        did = "closed";
      },
    },
    actions: {
      listJobsForWorkflowRun: ({ run_id }: { run_id: number }) => {
        if (jobsErrors-- > 0) badGateway();
        const c = stepOf(run_id);
        return [
          { name: "Node 18" },
          { name: "Node 22", steps: c ? [{ name: "Is before's push run still green?", conclusion: c }] : [] },
        ];
      },
      getWorkflowRun: async ({ run_id }: { run_id: number }) => {
        o.read?.push(run_id);
        if (o.nullData?.includes(run_id)) return { data: null };
        if (o.deleted?.includes(run_id)) throw Object.assign(new Error("gone"), { status: 404 });
        const run = runs[run_id] ?? (run_id === 9 ? { status: "completed", conclusion } : undefined);
        if (!run) throw new Error("HTTP 502");
        return { data: { id: run_id, run_number: run_id, head_sha: "a".repeat(40), ...run } };
      },
      listWorkflowRuns: async () => {
        if (greens === null) throw new Error("HTTP 502");
        const row = (n: number, conclusion: string) => ({ id: n, run_number: n, conclusion });
        // Every run whatever `status` asks for: the script must read each conclusion itself.
        const all = [
          ...reds.map((n) => row(n, "failure")),
          ...Object.keys(greens).map((n) => row(Number(n), "success")),
        ];
        return { data: { workflow_runs: all } };
      },
    },
  };
  const github = { rest, paginate: async (list: (args: unknown) => unknown[], args: unknown) => list(args) };
  const wr = { id: 9, run_number: 9, head_sha: "b".repeat(40), conclusion, html_url: url(9) };
  const context = { repo: { owner: "owner", repo: "repo" }, payload: { workflow_run: wr } };
  const core = {
    info: () => {},
    warning: () => {},
    setFailed: (error: string) => {
      if (!o.failures) throw new Error(error);
      o.failures.push(error);
    },
  };
  const immediate = (resume: () => void) => resume();
  await new AsyncFunction("github", "context", "core", "setTimeout", SCRIPT)(github, context, core, immediate);
  return did;
}
const closes = async (o: Scene) => (await alarm(o)) === "closed";

describe("main-red.yml: a red run", () => {
  const failed = (o: Scene) => alarm({ conclusion: "failure", step: CODE, lists: null, ...o });

  it("serializes issue writes without replacing a waiting red alarm", () => {
    const yml = workflow("main-red.yml").replaceAll("\r", "");
    expect(yml).toContain("\nconcurrency:\n  group: main-red\n  queue: max\n");
    expect(yml).not.toContain("cancel-in-progress: true");
    expect(yml).not.toMatch(/^\s*cancel-in-progress:\s*true\b/m);
    expect(yml).toContain(
      "https://github.blog/changelog/2026-05-07-github-actions-concurrency-groups-now-allow-larger-queues",
    );
    expect(yml).toMatch(/^ {4}timeout-minutes: [1-9]\d?$/m);
  });

  it("retries a 502 listing issues before deciding whether to open or comment", async () => {
    expect(await failed({ issuesErrors: 1 })).toBe("opened");
    expect(await failed({ issuesErrors: 1, lists: 1 })).toBe("commented");
    expect(await failed({ issuesErrors: 3 })).toBe("opened");
    expect(await closes({ issuesErrors: 3, step: CODE, runs: { 1: red } })).toBe(false);
  });

  it("a missing job list cannot suppress a red alert", async () => {
    expect(await failed({ jobsErrors: 10 })).toBe("opened");
    expect(await failed({ jobsErrors: 10, lists: 1 })).toBe("commented");
  });

  it("ignores a stale failure after the same run was retried to green", async () => {
    expect(await failed({ runs: { 9: green } })).toBe("nothing");
  });

  it("opens the issue, or comments on the open one", async () => {
    expect(await failed({})).toBe("opened");
    expect(await failed({ lists: 1 })).toBe("commented");
  });

  it("does neither once a newer code run is green: it would stay open until the next code push", async () => {
    expect(await failed({ greens: { 10: CODE } })).toBe("nothing");
    expect(await failed({ greens: { 10: CODE }, lists: 1 })).toBe("nothing");
  });

  it("opens it still when the green run is older, or a records run, or the list cannot be read", async () => {
    expect(await failed({ greens: { 8: CODE } })).toBe("opened");
    expect(await failed({ greens: { 10: RECORDS } })).toBe("opened");
    expect(await failed({ greens: null })).toBe("opened");
  });

  it("opens it still when the newer code run is red too", async () => {
    expect(await failed({ reds: [10] })).toBe("opened");
  });

  it.each(["failure", "startup_failure", "timed_out"])("%s is red here and to the merge train", async (conclusion) => {
    expect(await failed({ conclusion })).toBe("opened");
    const run = { id: 9, run_number: 9, status: "completed", conclusion };
    expect(judgeMain({ workflow_runs: [run] }).red).toBe(true);
  });

  it.each(["cancelled", "skipped", "neutral"])("%s does nothing", async (conclusion) => {
    expect(await failed({ conclusion })).toBe("nothing");
  });
});

describe("main-red.yml: a green run closes the issue", () => {
  it("closes all eligible bot issues and considers each issue independently", async () => {
    const issue = (number: number, run: number) => ({
      number,
      user: BOT,
      body: "<!-- archlang-main-red -->\n" + url(run),
    });
    const extra = [
      issue(6, 2),
      issue(7, 10),
      issue(8, 3),
      { ...issue(9, 1), user: { login: "someone" } },
      { ...issue(10, 1), pull_request: {} },
    ];
    const closed: number[] = [];
    await alarm({ step: CODE, extra, runs: { 1: red, 2: green, 10: red, 3: red }, closed });
    expect(closed).toEqual([5, 6, 8]);
    closed.length = 0;
    await alarm({ step: CODE, extra, runs: { 2: green, 10: green, 3: green }, closed });
    expect(closed).toEqual([6, 7, 8]);
    closed.length = 0;
    const failures: string[] = [];
    await alarm({
      step: CODE,
      extra,
      runs: { 1: green, 2: green, 10: green, 3: green },
      closed,
      failClose: 6,
      failures,
    });
    expect(failures).toEqual(["could not resolve #6: write failed"]);
    expect(closed).toEqual([5, 7, 8]);
  });

  it("ignores deleted historical runs but requires a current green and checks surviving reds", async () => {
    expect(await closes({ step: CODE, deleted: [1] })).toBe(true);
    expect(await closes({ step: RECORDS, deleted: [1] })).toBe(false);
    expect(await closes({ deleted: [1] })).toBe(false);
    expect(await closes({ step: CODE, deleted: [9], runs: { 1: green } })).toBe(false);
    expect(await closes({ step: CODE, nullData: [1] })).toBe(false);
    expect(
      await closes({ step: CODE, deleted: [1], comments: [{ user: BOT, body: url(10) }], runs: { 10: red } }),
    ).toBe(false);
  });

  it("reads only run links on this repository and host, including attempts", async () => {
    const read: number[] = [];
    const comments = [
      {
        user: BOT,
        body: [
          url(2).replace("owner", "other"),
          url(3).replace("repo", "repo-fork"),
          url(4).replace("github.com", "elsewhere.test"),
          url(5).replace("owner/repo", "Owner/Repo") + "/attempts/2",
        ].join(" "),
      },
    ];
    expect(await closes({ step: RECORDS, runs: { 1: green, 5: green }, comments, read })).toBe(true);
    expect(read.sort()).toEqual([1, 5, 9]);
  });

  it("compares push run numbers even when ids and completion order disagree", async () => {
    const newer = { 1: { ...red, run_number: 10 } };
    expect(await closes({ step: CODE, runs: newer })).toBe(false);
    expect(await closes({ step: CODE, runs: newer, greens: { 11: CODE } })).toBe(true);
    expect(await closes({ step: CODE, lists: 10, runs: { 10: { ...red, run_number: 8 } } })).toBe(true);
    expect(await closes({ step: CODE, lists: 1 })).toBe(false);
  });

  it("a delayed green event cannot close a newer attempt's red for the same run", async () => {
    expect(await closes({ step: CODE, lists: 9, runs: { 9: red } })).toBe(false);
    expect(await closes({ step: CODE, runs: { 1: red, 9: { status: "in_progress", conclusion: null } } })).toBe(false);
  });

  it("a code push's run does, over every older red the issue lists", async () => {
    expect(await closes({ step: CODE, runs: { 1: red } })).toBe(true);
  });

  it("a code push's run, re-run to green, does not while a newer red is listed", async () => {
    expect(await closes({ step: CODE, lists: 10, runs: { 10: red } })).toBe(false);
    expect(await closes({ step: CODE, lists: 10, runs: { 10: green } })).toBe(true);
    expect(await closes({ step: CODE, lists: 10, runs: { 10: red }, greens: { 11: CODE } })).toBe(true);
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

  it("a records run does once a newer code run than the listed red one is green", async () => {
    expect(await closes({ step: RECORDS, runs: { 1: red }, greens: { 2: CODE } })).toBe(true);
    expect(await closes({ step: RECORDS, runs: { 1: red }, greens: { 2: RECORDS } })).toBe(false);
  });

  it("a records run does not while a run it leans on, back to the last full one, is not green, listed or not (TR26)", async () => {
    const o = { step: RECORDS, runs: { 1: green } };
    expect(await closes({ ...o, greens: { 8: RECORDS, 7: CODE } })).toBe(true);
    expect(await closes({ ...o, greens: { 8: RECORDS }, reds: [7] })).toBe(false);
    expect(await closes({ ...o, greens: { 7: CODE }, reds: [8] })).toBe(false);
    // Behind the anchor, or newer than the records run: not what it leans on.
    expect(await closes({ ...o, greens: { 8: CODE }, reds: [7] })).toBe(true);
    expect(await closes({ ...o, greens: { 8: CODE }, reds: [10] })).toBe(true);
    // No anchor to be found, an empty list, or no list.
    expect(await closes({ ...o, greens: {} })).toBe(false);
    expect(await closes({ ...o, greens: { 8: RECORDS, 7: RECORDS } })).toBe(false);
    expect(await closes({ ...o, greens: null })).toBe(false);
    // A code run leans on nothing.
    expect(await closes({ step: CODE, runs: { 1: red }, reds: [8] })).toBe(true);
  });

  it("looks for the anchor as far back as ci-push-range.mjs's MAX_CHAIN, and no further", async () => {
    // Run 9 is the records run; numbers below zero only make the line long enough.
    const line = (length: number) =>
      Object.fromEntries(Array.from({ length }, (_, i) => [8 - i, i === length - 1 ? CODE : RECORDS]));
    const o = { step: RECORDS, runs: { 1: green } };
    expect(await closes({ ...o, greens: line(MAX_CHAIN) })).toBe(true);
    expect(await closes({ ...o, greens: line(MAX_CHAIN + 1) })).toBe(false);
  });

  it("a listed run that cannot be read leaves the issue open, without failing the alarm", async () => {
    expect(await closes({ step: RECORDS })).toBe(false);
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
