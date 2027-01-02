/** scripts/ci-push-range.mjs and ci.yml's Verdict: when a push to `main` takes the records verdict, how its start fails open and its end-of-run re-read fails closed; the record globs; the docs leg's collection check. */

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as ciProven from "../scripts/ci-proven.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as ciPushRange from "../scripts/ci-push-range.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { collectedFiles, uncollected } from "../scripts/docs-leg.mjs";

const { main, MAX_CHAIN, pushRange, recheck, RECHECK_MS, recheckMain, RECORDS_JOB, RECORDS_STEP } = ciPushRange;
const { FULL_LEG_PREFIXES, FULL_RUN_JOBS, fullRun, isTrainRun, NOTHING_TO_RUN_STEPS } = ciProven;

type Verdict = { range: boolean; reason: string };
type Json = Record<string, any>;

const REPO = "owner/repo";
const h = (c: string) => c.repeat(40);
const SHA = h("1");
const BEFORE = h("2");
const comparePath = `/repos/${REPO}/compare/${BEFORE}...${SHA}?per_page=1`;
const runsOf = (sha: string) =>
  `/repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${sha}&event=push&branch=main&per_page=100`;
const runsPath = runsOf(BEFORE);
const jobsOf = (id: number) => `/repos/${REPO}/actions/runs/${id}/jobs?filter=latest&per_page=100`;
const commitOf = (sha: string) => `/repos/${REPO}/git/commits/${sha}`;
/** A run's jobs; `step` is what the step only a records push runs did: "success" (records) or "skipped" (full, proven). */
const jobs = (step: string | null): Json => ({
  total_count: 2,
  jobs: [{ name: "Node 18" }, { name: RECORDS_JOB, steps: [{ name: RECORDS_STEP, conclusion: step }] }],
});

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
  run_number: 7,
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
  const table: Record<string, unknown> = {
    [comparePath]: compare(),
    [runsPath]: runs(run()),
    [jobsOf(41)]: jobs("skipped"),
    ...over,
  };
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
      expect(readFileSync(out, "utf8")).toBe("range=true\nanchor=41:7\n");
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

const quiet = async (f: () => Promise<number>) => {
  const log = console.log;
  const lines: string[] = [];
  console.log = (s: string) => lines.push(s);
  try {
    return { code: await f(), text: lines.join("\n") };
  } finally {
    console.log = log;
  }
};

describe("ci-push-range: a chain of records runs is read back to its anchor, at the start and the end (TR26)", () => {
  const MID = h("3");
  const INNER = h("4");
  const FULL = h("5");
  /** `before` and MID are records pushes, INNER a commit inside MID's push, FULL the anchor. */
  const chain = (over: Json = {}): Json => ({
    [jobsOf(41)]: jobs("success"),
    [commitOf(BEFORE)]: { sha: BEFORE, parents: [{ sha: MID }, { sha: h("9") }] },
    [runsOf(MID)]: runs(run({ id: 40, head_sha: MID })),
    [jobsOf(40)]: jobs("success"),
    [commitOf(MID)]: { sha: MID, parents: [{ sha: INNER }] },
    [runsOf(INNER)]: runs(),
    [commitOf(INNER)]: { sha: INNER, parents: [{ sha: FULL }] },
    [runsOf(FULL)]: runs(run({ id: 39, run_number: 5, head_sha: FULL })),
    [jobsOf(39)]: jobs("skipped"),
    ...over,
  });
  const env = { GITHUB_REPOSITORY: REPO, GITHUB_TOKEN: "t", PUSH_BEFORE: BEFORE };
  const end = (table: Json, anchor: string | undefined = "39:5") =>
    quiet(() => recheckMain({ ...env, PUSH_ANCHOR: anchor }, () => api(table)));

  it("is usable, and stays so at the end, while every run back to the anchor is green; nothing past it is read", async () => {
    expect((await decide(chain())).range).toBe(true);
    expect((await end(chain())).code).toBe(0);
  });

  const again = { run_attempt: 2, html_url: "https://x/runs/r" };
  it.each([
    ["the anchor re-run to red", runsOf(FULL), run({ id: 39, head_sha: FULL, conclusion: "failure", ...again })],
    [
      "the anchor being re-run",
      runsOf(FULL),
      run({ id: 39, head_sha: FULL, status: "in_progress", conclusion: null, ...again }),
    ],
    [
      "a records run between re-run to red",
      runsOf(MID),
      run({ id: 40, head_sha: MID, conclusion: "failure", ...again }),
    ],
  ])("%s: the start runs in full, the end fails and names the run", async (_, path, r) => {
    const table = chain({ [path]: runs(r) });
    expect((await decide(table)).range).toBe(false);
    const { code, text } = await end(table);
    expect(code).toBe(1);
    expect(text).toMatch(/^::error::An earlier push run that before leans on, https:\/\/x\/runs\/r is no longer green/);
  });

  it.each([
    ["jobs that cannot be read", { [jobsOf(40)]: undefined }],
    ["a run with no such step", { [jobsOf(40)]: { total_count: 1, jobs: [{ name: RECORDS_JOB, steps: [] }] } }],
    ["a step with another conclusion", { [jobsOf(40)]: jobs(null) }],
    ["a jobs list on more than one page", { [jobsOf(40)]: { ...jobs("success"), total_count: 101 } }],
    ["a commit with no parent", { [commitOf(MID)]: { sha: MID, parents: [] } }],
    ["an unexpected commit response", { [commitOf(MID)]: null }],
    ["an unexpected runs response further back", { [runsOf(FULL)]: {} }],
    ["only a run that is not main's further back", { [runsOf(FULL)]: runs(run({ head_sha: FULL, head_branch: "x" })) }],
  ])("%s: the start runs in full, the end fails", async (_, over) => {
    expect((await decide(chain(over))).range).toBe(false);
    expect((await end(chain(over))).code).toBe(1);
  });

  it("the start names the anchor; the end wants it or a newer full run", async () => {
    expect(await decide(chain())).toMatchObject({ anchor: "39:5" });
    // The newest full run of the anchor's commit, when it has two.
    const two = runs(run({ id: 39, run_number: 5, head_sha: FULL }), run({ id: 38, run_number: 6, head_sha: FULL }));
    expect(await decide(chain({ [runsOf(FULL)]: two, [jobsOf(38)]: jobs("skipped") }))).toMatchObject({
      anchor: "38:6",
    });
    // MID re-run as a whole while this run went on, and its start ran every leg: a newer anchor, whatever its id.
    const newer = runs(run({ id: 40, run_number: 6, head_sha: MID }));
    for (const was of ["39:5", "50:5"])
      expect((await end(chain({ [runsOf(MID)]: newer, [jobsOf(40)]: jobs("skipped") }), was)).code).toBe(0);
  });

  it("the anchor gone at the end is not walked past to an older full run", async () => {
    const OLD = h("6");
    const table = chain({
      [runsOf(FULL)]: runs(),
      [commitOf(FULL)]: { sha: FULL, parents: [{ sha: OLD }] },
      [runsOf(OLD)]: runs(run({ id: 90, run_number: 4, head_sha: OLD })),
      [jobsOf(90)]: jobs("skipped"),
    });
    const { code, text } = await end(table);
    expect(code).toBe(1);
    expect(text).toContain("the last full run is now 90, not 39 as at the start");
    expect(text).toContain("Re-run the whole run (all jobs)");
  });

  it("asks for the whole run where re-running one job cannot help", async () => {
    const cases: [Json, string?][] = [
      [{ [runsPath]: runs() }],
      [{ [runsPath]: runs(run({ head_branch: "next" })) }],
      [{ [jobsOf(40)]: jobs(null) }],
      [{ [jobsOf(41)]: { total_count: 0, jobs: [] } }],
      [{}, ""],
      [{}, "39"],
    ];
    for (const [over, anchor] of cases) {
      const { code, text } = await end(chain(over), anchor);
      expect(code, text).toBe(1);
      expect(text).toMatch(
        /^::error::Cannot tell which full run .*Re-run the whole run \(all jobs\), not only this job/,
      );
    }
  });

  it("stops after MAX_CHAIN commits: the anchor at the last one counts, one further does not", async () => {
    const sha = (n: number) => (n === 0 ? BEFORE : (n + 16).toString(16).padStart(40, "a"));
    const long = (anchor: number) => {
      const table: Json = {};
      for (let n = 0; n <= anchor; n++) {
        table[runsOf(sha(n))] = runs(run({ id: 100 + n, head_sha: sha(n) }));
        table[jobsOf(100 + n)] = jobs(n === anchor ? "skipped" : "success");
        table[commitOf(sha(n))] = { sha: sha(n), parents: [{ sha: sha(n + 1) }] };
      }
      return table;
    };
    expect((await decide(long(MAX_CHAIN - 1))).range).toBe(true);
    const over = await decide(long(MAX_CHAIN));
    expect(over).toEqual({ range: false, reason: `no full run among the ${MAX_CHAIN} commits up to ${BEFORE}` });
  });

  it("the job and step it reads are ci.yml's", () => {
    const yml = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    const job = yml.slice(yml.indexOf("\n  node-22:\n"), yml.indexOf("\n  builds:\n"));
    expect(job).toContain(`\n    name: ${RECORDS_JOB}\n`);
    expect(job).toContain(
      `\n      - name: ${RECORDS_STEP}\n        if: needs.changes.outputs.records_push == 'true'\n`,
    );
  });
});

describe("ci-push-range --recheck: the end-of-run read fails closed", () => {
  const env = { GITHUB_REPOSITORY: REPO, GITHUB_TOKEN: "t", PUSH_BEFORE: BEFORE, PUSH_ANCHOR: "41:7" };

  it("tries a 5xx, a timeout, a reset connection or a busy resolver twice more, and nothing else", async () => {
    const http = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });
    const slow = Object.assign(new Error("slow"), { name: "TimeoutError" });
    const connect = Object.assign(new TypeError("fetch failed"), { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } });
    const network = (code: string) => Object.assign(new TypeError(`fetch failed (${code})`), { cause: { code } });
    /** The end over an API whose every path fails `times` times first: its code, its calls per path, its waits. */
    const flaky = async (error: Error, times: number) => {
      const calls: Record<string, number> = {};
      const waits: number[] = [];
      const get = async (path: string) => {
        calls[path] = (calls[path] ?? 0) + 1;
        if (calls[path] <= times) throw error;
        return api()(path);
      };
      const wait = async (ms: number) => void waits.push(ms);
      const { code, text } = await quiet(() => recheckMain(env, () => get, RECHECK_MS, wait));
      return { code, text, calls: calls[runsPath], waits };
    };
    for (const e of [http(502), http(599), slow, connect, network("ECONNRESET"), network("EAI_AGAIN")]) {
      expect(await flaky(e, 2), e.message).toMatchObject({ code: 0, calls: 3, waits: [2000, 4000, 2000, 4000] });
      const failed = await flaky(e, 3);
      expect(failed, e.message).toMatchObject({ code: 1, calls: 3 });
      expect(failed.text).toContain("Re-run this job when GitHub answers.");
    }
    for (const e of [http(404), http(403), http(600), network("ENOTFOUND"), network("ECONNREFUSED"), new Error("x")])
      expect(await flaky(e, 1), e.message).toMatchObject({ code: 1, calls: 1, waits: [] });
  });

  it("sees the status of a real answer: ci-proven.mjs's `restGet` puts it on its error", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls++;
      return new Response("", { status: 503 });
    });
    try {
      const { code } = await quiet(() => recheckMain(env, undefined, RECHECK_MS, async () => {}));
      expect({ code, calls }).toEqual({ code: 1, calls: 3 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("makes no request once its time is over, and that time fits the step's", async () => {
    let calls = 0;
    let resume = () => {};
    const get = async () => {
      calls++;
      throw Object.assign(new Error("HTTP 502"), { status: 502 });
    };
    const wait = () => new Promise<void>((resolve) => (resume = resolve));
    expect((await quiet(() => recheckMain(env, () => get, 20, wait))).code).toBe(1);
    resume();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toBe(1);
    const yml = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    const step = yml.slice(yml.indexOf(`- name: ${RECORDS_STEP}`));
    const minutes = Number(/timeout-minutes: (\d+)/.exec(step)?.[1]);
    expect(RECHECK_MS + 15_000).toBeLessThan(minutes * 60_000);
    const gh = (body: string) => ["$", "{{ ", body, " }}"].join("");
    expect(step.slice(0, step.indexOf("run:"))).toContain(`PUSH_ANCHOR: ${gh("needs.changes.outputs.anchor")}`);
    expect(yml).toContain(`\n      anchor: ${gh("steps.range.outputs.anchor")}\n`);
  });

  it("passes only while before's run, newest attempt, is still green", async () => {
    expect((await recheck(api(), { repo: REPO, before: BEFORE, anchor: "41:7" })).ok).toBe(true);
    expect((await quiet(() => recheckMain(env, () => api()))).code).toBe(0);
  });

  it("fails, naming the run, when a re-run of before's run is running or red", async () => {
    for (const r of [
      run({ status: "in_progress", conclusion: null, run_attempt: 2, html_url: "https://x/runs/41" }),
      run({ conclusion: "failure", run_attempt: 2, html_url: "https://x/runs/41" }),
    ]) {
      const { code, text } = await quiet(() => recheckMain(env, () => api({ [runsPath]: runs(r) })));
      expect(code).toBe(1);
      expect(text).toMatch(/^::error::before's push run https:\/\/x\/runs\/41 is no longer green \(.*attempt 2\)/);
    }
  });

  it("fails on anything unreadable, where the start fails open", async () => {
    const failing = () => async () => {
      throw new Error("HTTP 502");
    };
    const hanging = () => () => new Promise(() => {});
    for (const [e, get, ms] of [
      [env, failing, 60_000],
      [env, hanging, 20],
      [env, () => api({ [runsPath]: { workflow_runs: "nope" } }), 60_000],
      [{ ...env, GITHUB_TOKEN: "" }, () => api(), 60_000],
      [{ ...env, PUSH_BEFORE: h("0") }, () => api(), 60_000],
    ] as [Json, () => unknown, number][]) {
      const { code, text } = await quiet(() => recheckMain(e, get, ms));
      expect(code, text).toBe(1);
      expect(text).toMatch(/^::error::Cannot read the push run of before .*Re-run this job when GitHub answers\.$/);
    }
    // The same unreadable answers leave the start's verdict "not usable", i.e. a full run.
    expect(
      (
        (await main(
          { ...env, GITHUB_EVENT_NAME: "push", GITHUB_REF: "refs/heads/main", GITHUB_SHA: SHA, PUSH_FORCED: "false" },
          failing,
        )) as Verdict
      ).range,
    ).toBe(false);
  });

  it("ci.yml runs it at the end of a records-only push, in the required Node 22 aggregator", () => {
    const yml = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    const job = yml.slice(yml.indexOf("\n  node-22:\n"), yml.indexOf("\n  builds:\n"));
    expect(job).toContain("needs: [changes, node-22-checks, node-22-tests, changelog]");
    expect(job).toContain("actions: read");
    const step = job.slice(job.indexOf("- name: Is before's push run still green?"));
    expect(step).toMatch(/^- name: .*\n {8}if: needs\.changes\.outputs\.records_push == 'true'\n/);
    expect(step).toContain("run: node scripts/ci-push-range.mjs --recheck");
    expect(step.slice(0, step.indexOf("run:"))).not.toContain("continue-on-error");
  });
});

// ---------------------------------------------------------------------------------------------------
// The records filter: no code can ever be a record.

describe("ci.yml's record globs", () => {
  /** The `code` filter's negated globs, cut from the Classify step. */
  const recordGlobs = () => {
    const lines = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8").split(/\r?\n/);
    const at = lines.indexOf("      - name: Classify the changed paths");
    const end = lines.indexOf("      - name: Verdict", at);
    return lines
      .slice(at, end)
      .map((l) => /^ {14}- '!(.+)'$/.exec(l)?.[1])
      .filter((g): g is string => g !== undefined);
  };
  /**
   * Globs that could match a path not ending in `.md`. A glob whose last three characters are the
   * literal `.md` matches only such paths (a glob matches the whole path), whatever comes before.
   */
  const unsafe = (globs: string[]) => globs.filter((g) => !g.endsWith(".md"));

  it("reads the list", () => {
    expect(recordGlobs()).toContain("docs/backlog.md");
    expect(recordGlobs().length).toBeGreaterThan(10);
  });

  it("every record glob ends in a literal .md, so no .ts .mts .cts .js .mjs .cjs .json or .arch file is a record", () => {
    expect(unsafe(recordGlobs())).toEqual([]);
  });

  it("positive control: a glob that can match another extension is refused", () => {
    expect(
      unsafe([".github/ISSUE_TEMPLATE/**", "docs/*", "docs/*.m*", "docs/x.md*", "docs/*.{md,json}", "docs/[a].md"]),
    ).toEqual([".github/ISSUE_TEMPLATE/**", "docs/*", "docs/*.m*", "docs/x.md*", "docs/*.{md,json}"]);
    expect(unsafe(["docs/plans/**/*.md", "AGENTS.md", ".claude/**/*.md"])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------
// The docs leg's collection check (scripts/docs-leg.mjs).

describe("docs-leg: vitest collects every listed suite", () => {
  const tracked = [
    "test/docs-a.test.ts",
    "test/docs-b.test.ts",
    "test/helpers/x.ts",
    "test/x.test.ts",
    "eval/y.test.ts",
  ];

  it("passes when vitest's list holds every tracked test file the suites name", () => {
    const listed = ["test/docs-a.test.ts", "test/docs-b.test.ts", "test/x.test.ts", "packages/p/test/docs-c.test.ts"];
    expect(uncollected(["test/docs-", "test/x.test.ts"], tracked, listed)).toEqual({
      problems: [],
      matched: ["test/docs-a.test.ts", "test/docs-b.test.ts", "test/x.test.ts"],
    });
  });

  it("fails on a suite outside test.include (tracked, not collected) and on a suite that names nothing", () => {
    const { problems } = uncollected(["test/docs-", "eval/y.test.ts", "test/gone.test.ts"], tracked, [
      "test/docs-a.test.ts",
    ]);
    expect(problems).toEqual([
      "'test/docs-b.test.ts' (listed as 'test/docs-') is tracked but vitest does not collect it.",
      "'eval/y.test.ts' (listed as 'eval/y.test.ts') is tracked but vitest does not collect it.",
      "'test/gone.test.ts' names no tracked test file; update the list in ci.yml.",
    ]);
  });

  it("reads vitest's JSON file list as repo-relative paths", () => {
    const root = join(tmpdir(), "repo");
    expect(collectedFiles([{ file: join(root, "test", "a.test.ts") }], root)).toEqual(["test/a.test.ts"]);
  });

  it("ci.yml lists the files with vitest, checks them, then runs them", () => {
    const yml = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    const step = yml.slice(yml.indexOf('- name: "Docs leg: the suites that read a record"'));
    const list = step.indexOf('npx vitest list --filesOnly --json="$RUNNER_TEMP/docs-leg.json" $suites');
    const check = step.indexOf('node scripts/docs-leg.mjs "$RUNNER_TEMP/docs-leg.json" $suites');
    const runAt = step.indexOf("npx vitest run $suites");
    expect(list).toBeGreaterThan(0);
    expect(check).toBeGreaterThan(list);
    expect(runAt).toBeGreaterThan(check);
    expect(step.slice(0, runAt)).toContain("test/no-control-bytes.test.ts");
  });
});

// ---------------------------------------------------------------------------------------------------
// ci.yml's Verdict step, executed: its `run:` block is cut from the workflow and run in bash over the
// event combinations, so reordering its branches or dropping a condition (a proven push is never a
// records push; a push reads PUSH_RECORDS, never CODE) fails here rather than on `main`.

/** The `run: |` body of one ci.yml step, as the runner gets it. */
function stepScript(step: string): string {
  const lines = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8").split(/\r?\n/);
  const at = lines.indexOf(`      - name: ${step}`);
  const run = lines.indexOf("        run: |", at);
  if (at < 0 || run < 0 || run - at > 20) throw new Error(`ci.yml: no \`run: |\` block in ${step}`);
  const body: string[] = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== "" && !line.startsWith(" ".repeat(10))) break;
    body.push(line.slice(10));
  }
  while (body.at(-1) === "") body.pop();
  return `${body.join("\n")}\n`;
}

it("Verdict matches exactly the branch prefixes that ci-proven accepts", () => {
  const patterns = /^ *case "\$HEAD_REF" in ([^)]+)\) full_leg_branch=true ;; esac$/m.exec(stepScript("Verdict"))?.[1];
  const actual = patterns?.split("|").map((p) => p.trim());
  expect(actual?.sort()).toEqual((FULL_LEG_PREFIXES as string[]).map((p) => `${p}*`).sort());
});

const HAS_BASH = spawnSync("bash", ["--version"], { encoding: "utf8" }).status === 0;

describe.skipIf(!HAS_BASH && !process.env.CI)("ci.yml's Verdict, run in bash", () => {
  const script = stepScript("Verdict");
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
      "release PR, code",
      { EVENT: "pull_request", CODE: "true", HEAD_REPO: REPO, HEAD_REF: "release/1.0.0" },
      "true true false false -",
    ],
    [
      "integration PR, code",
      { EVENT: "pull_request", CODE: "true", HEAD_REPO: REPO, HEAD_REF: "integration/x" },
      "true true false false -",
    ],
    [
      "integration PR, records",
      { EVENT: "pull_request", CODE: "false", HEAD_REPO: REPO, HEAD_REF: "integration/x" },
      "false false false false -",
    ],
    [
      "a fork's integration/ branch",
      { EVENT: "pull_request", CODE: "true", HEAD_REPO: "fork/repo", HEAD_REF: "integration/x" },
      "true false false false -",
    ],
    [
      "integration/ inside an ordinary branch name",
      { EVENT: "pull_request", CODE: "true", HEAD_REPO: REPO, HEAD_REF: "xintegration/1" },
      "true false false false -",
    ],
    [
      "integration prefix with different case",
      { EVENT: "pull_request", CODE: "true", HEAD_REPO: REPO, HEAD_REF: "Integration/x" },
      "true false false false -",
    ],
    [
      "integration without the slash",
      { EVENT: "pull_request", CODE: "true", HEAD_REPO: REPO, HEAD_REF: "integration" },
      "true false false false -",
    ],
    [
      "a fork's release/ branch",
      { EVENT: "pull_request", CODE: "true", HEAD_REPO: "fork/repo", HEAD_REF: "release/1.0.0" },
      "true false false false -",
    ],
    [
      "a fork's train/ branch",
      { EVENT: "pull_request", CODE: "true", HEAD_REPO: "fork/repo", HEAD_REF: "train/x" },
      "true false false false -",
    ],
    ["merge_group", { EVENT: "merge_group", PUSH_RECORDS: "true", CODE: "false" }, "true true false false -"],
  ] as [string, Record<string, string>, string][])("%s", { timeout: 60_000 }, (_, env, want) => {
    expect(pick(verdict(env))).toBe(want);
  });

  it("says which kind of run it is", { timeout: 60_000 }, ({ task }) => {
    // This case starts three shells. It needs the same Windows margin as the single-shell rows.
    expect(task.timeout).toBe(60_000);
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

  it("refuses its event: only an eligible pull_request run can prove", () => {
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
    expect(isTrainRun({ ...base, event: "pull_request", head_branch: "release/1.0.0" }, args)).toBe(true);
    expect(isTrainRun({ ...base, event: "pull_request", head_branch: "chore/release-1.0.0" }, args)).toBe(false);
    expect(isTrainRun({ ...base, event: "push", head_branch: "main" }, args)).toBe(false);
  });
});

describe.skipIf(!HAS_BASH && !process.env.CI)("the required Windows check, run in bash", { timeout: 30_000 }, () => {
  const script = stepScript("Every Windows shard gave the expected result");
  const exit = (full: boolean, early: string, shards: string, proven = false) => {
    const dir = mkdtempSync(join(tmpdir(), "ci-windows-"));
    try {
      const env = { FULL_LEG: String(full), PROVEN: String(proven), PROOF: "run 1", EARLY: early, SHARDS: shards };
      return spawnSync("bash", ["-eo", "pipefail", "-s"], {
        input: script,
        cwd: dir,
        encoding: "utf8",
        env: { ...process.env, ...env, GITHUB_STEP_SUMMARY: "summary" },
      }).status;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("on an ordinary PR, the early Windows tests decide: only success or skipped is green", () => {
    for (const early of ["success", "skipped"]) expect(exit(false, early, "skipped"), early).toBe(0);
    for (const early of ["failure", "cancelled", ""]) expect(exit(false, early, "skipped"), early).toBe(1);
  });

  it("on a full or proven run, only the shards decide", () => {
    expect(exit(true, "failure", "success")).toBe(0);
    for (const shards of ["failure", "cancelled", "skipped"]) expect(exit(true, "success", shards), shards).toBe(1);
    expect(exit(false, "skipped", "skipped", true)).toBe(0);
    expect(exit(false, "skipped", "failure", true)).toBe(1);
  });
});
