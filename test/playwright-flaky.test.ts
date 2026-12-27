/** findFlaky; main. */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { zipFiles } from "../packages/mcp/scripts/build-mcpb.js";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { findFlaky, main } from "../scripts/playwright-flaky.mjs";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { planIssues, reportFlaky, summarizeFlaky } from "../scripts/playwright-flaky-issues.mjs";

type Attempt = { status: string; error?: { message: string } };
const test = (status: string, results: Attempt[]) => ({ projectName: "chromium", status, results });
const spec = (title: string, line: number, tests: unknown[], file = "boot.spec.ts") => ({ title, file, line, tests });

// What Playwright's `json` reporter writes: suites nest, specs hold tests, tests hold attempts. A case
// that failed and then passed has test status "flaky" and results [failed, passed].
const flakyAttempts: Attempt[] = [
  { status: "failed", error: { message: "\u001b[31mTimeout 5000ms\u001b[0m\n  waiting for locator" } },
  { status: "passed" },
];
const report = (rootDir?: string, flakySpec = spec("copies the link", 10, [test("flaky", flakyAttempts)])) => ({
  ...(rootDir ? { config: { rootDir } } : {}),
  suites: [
    {
      title: "boot.spec.ts",
      file: "boot.spec.ts",
      specs: [spec("passes first time", 3, [test("expected", [{ status: "passed" }])])],
      suites: [
        {
          title: "share",
          file: "boot.spec.ts",
          specs: [
            flakySpec,
            spec("always red", 20, [
              test("unexpected", [
                { status: "failed", error: { message: "boom" } },
                { status: "failed", error: { message: "boom" } },
              ]),
            ]),
          ],
        },
      ],
    },
  ],
});

describe("findFlaky", () => {
  it("lists only the flaky case, with its first error line", () => {
    expect(findFlaky(report())).toEqual([
      {
        title: "share › copies the link",
        file: "boot.spec.ts",
        line: 10,
        project: "chromium",
        error: "Timeout 5000ms",
      },
    ]);
  });

  it("prefixes the file with config.rootDir made relative to the repo root", () => {
    const root = join(tmpdir(), "repo");
    const [c] = findFlaky(report(join(root, "playground", "e2e")), root);
    expect(c.file).toBe("playground/e2e/boot.spec.ts");
  });

  it("finds nothing in an empty report", () => {
    expect(findFlaky({})).toEqual([]);
    expect(findFlaky({ suites: [] })).toEqual([]);
  });
});

describe("main", () => {
  let dir: string;
  let out: string[];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "pwflaky-"));
    out = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => {
      out.push(a.join(" "));
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });
  const write = (name: string, body: unknown) => {
    const p = join(dir, name);
    writeFileSync(p, typeof body === "string" ? body : JSON.stringify(body));
    return p;
  };
  const clean = report(undefined, spec("copies the link", 10, [test("expected", [{ status: "passed" }])]));

  it("annotates a flaky case and exits 0 by default, 1 under --fail-on-flaky", () => {
    const p = write("flaky.json", report());
    expect(main([p], {})).toBe(0);
    expect(out).toContain("::warning file=boot.spec.ts,line=10::flaky: share › copies the link (Timeout 5000ms)");
    expect(main(["--fail-on-flaky", p], {})).toBe(1);
  });

  it("exits 0 under --fail-on-flaky when no case is flaky", () => {
    const p = write("clean.json", clean);
    expect(main(["--fail-on-flaky", p], {})).toBe(0);
    expect(out.join("\n")).toContain("no case passed only on a retry");
  });

  it("warns on a missing report and, under --fail-on-flaky, fails when none was readable", () => {
    const missing = join(dir, "none.json");
    expect(main([missing], {})).toBe(0);
    expect(out[0]).toMatch(/^::warning::playwright-flaky: no report at /);
    expect(main(["--fail-on-flaky", missing], {})).toBe(1);
    expect(out.join("\n")).toContain("::error::");
    // One readable clean report alongside a missing one still passes, with the warning.
    out.length = 0;
    expect(main(["--fail-on-flaky", missing, write("clean.json", clean)], {})).toBe(0);
    expect(out[0]).toMatch(/^::warning::/);
  });

  it("treats corrupt JSON as unreadable", () => {
    const p = write("bad.json", "{ not json");
    expect(main([p], {})).toBe(0);
    expect(out[0]).toMatch(/^::warning::playwright-flaky: cannot read /);
    expect(main(["--fail-on-flaky", p], {})).toBe(1);
  });

  it("escapes , : % and a backslash in the file property, and % and a backslash in the message", () => {
    const odd = spec(
      "100% sure",
      7,
      [test("flaky", [{ status: "failed", error: { message: "bad 50%: a,b\\c" } }, { status: "passed" }])],
      "we,ird:100%\\x.spec.ts",
    );
    const p = write("odd.json", report(undefined, odd));
    main([p], {});
    expect(out).toContain(
      "::warning file=we%2Cird%3A100%25%5Cx.spec.ts,line=7::flaky: share › 100%25 sure (bad 50%25: a,b%5Cc)",
    );
  });

  it("feeds only the retry pass from the JSON fixture to nightly, even when that pass fails the gate", () => {
    const path = join(dir, "flaky.json");
    const output = join(dir, "output");
    expect(main(["--artifact", path, "--fail-on-flaky", fixture], { GITHUB_OUTPUT: output })).toBe(1);
    const cases = JSON.parse(readFileSync(path, "utf8"));
    expect(cases).toEqual([sample]);
    expect(readFileSync(output, "utf8")).toBe("count=1\n");
    const history = [run(11, cases), run(12, cases), run(13, cases)];
    const summaries = summarizeFlaky(history, now, repoUrl);
    expect(summaries).toHaveLength(1);
    expect(summaries[0].body).toContain("3 distinct runs");
    expect(summaries[0].body).toContain("links.spec.ts (chromium)");
    expect(summaries[0].body).not.toContain("Locator did not match");
    expect(main(["--artifact", path, write("clean.json", clean)], { GITHUB_OUTPUT: output })).toBe(0);
    expect(readFileSync(path, "utf8")).toBe("[]");
    expect(readFileSync(output, "utf8")).toBe("count=1\ncount=0\n");
  });

  it("rejects unknown flags and a missing artifact path", () => {
    expect(main(["--artifact"], {})).toBe(2);
    expect(main(["--artifact", join(dir, "missing-input.json")], {})).toBe(2);
    expect(main(["--fail-on-flak", fixture], {})).toBe(2);
  });

  it("writes the summary table with the repo-relative file", () => {
    const summary = join(dir, "summary.md");
    main([write("flaky.json", report())], { GITHUB_STEP_SUMMARY: summary });
    const md = readFileSync(summary, "utf8");
    expect(md).toContain("| share › copies the link | chromium | `boot.spec.ts:10` | Timeout 5000ms |");
  });
});

const fixture = join(__dirname, "fixtures", "playwright-flaky.json");
const sample = { file: "links.spec.ts", project: "chromium", title: "Share › 复制链接" };
const now = Date.parse("2026-12-27T03:00:00Z");
const repoUrl = "https://github.com/owner/repo";
const run = (runId: number, cases = [sample], createdAt = "2026-12-27T03:00:00Z") => ({ runId, cases, createdAt });

const context = { repo: { owner: "owner", repo: "repo" }, serverUrl: "https://github.com" };
const artifact = (id: number, created_at = "2026-12-26T01:00:00Z") => ({
  id,
  name: "playwright-flaky-docs-1-1-1",
  created_at,
  workflow_run: { id: id + 100, repository_id: 55, head_repository_id: 55 },
});

// Lazy, so a read of even one page past a cutoff is observable.
function fakeGitHub(artifacts: object[][], existing: object[][] = [[]]) {
  const core = { info: vi.fn(), warning: vi.fn() };
  const actions = {
    listArtifactsForRepo: vi.fn(),
    downloadArtifact: vi.fn(({ artifact_id }: { artifact_id: number }): { data: unknown } => ({ data: artifact_id })),
  };
  const issues = {
    listForRepo: vi.fn(),
    getLabel: vi.fn().mockResolvedValue({ data: { name: "flaky" } }),
    createLabel: vi.fn().mockResolvedValue({ data: { name: "flaky" } }),
    create: vi.fn().mockResolvedValue({ data: { number: 12 } }),
    update: vi.fn().mockResolvedValue({ data: { number: 12 } }),
  };
  const requested = vi.fn();
  function* iterator(method: unknown) {
    const isArtifact = method === actions.listArtifactsForRepo;
    if (!isArtifact && method !== issues.listForRepo) throw new Error("Unexpected list method");
    const pages = isArtifact ? artifacts : existing;
    for (const [i, data] of pages.entries()) {
      requested(isArtifact ? "artifact" : "issue", i + 1);
      yield { data, headers: { link: i + 1 < pages.length ? '<page>; rel="next"' : undefined } };
    }
  }
  return {
    github: { rest: { actions, issues }, paginate: { iterator } },
    issues,
    core,
    requested,
    download: actions.downloadArtifact,
  };
}

const decoded = () => [sample];
const threeArtifacts = [artifact(1), artifact(2), artifact(3)];

describe("recurring Playwright flakes", () => {
  it("counts distinct runs in the last 14 days, including the boundary and excluding the future", () => {
    const history = [
      run(1, [sample, sample]),
      run(1),
      run(2),
      run(3, [sample], "2026-12-13T02:59:59.999Z"),
      run(4, [sample], "2026-12-27T03:00:00.001Z"),
      run(5, [sample], "invalid"),
      run(6, []),
      run(7, [
        { ...sample, file: "other.spec.ts" },
        { ...sample, project: "webkit" },
        { ...sample, title: "other" },
      ]),
    ];
    expect(summarizeFlaky(history, now, repoUrl)).toEqual([]);
    history.push(run(8, [sample], "2026-12-13T03:00:00Z"));
    const summaries = summarizeFlaky(history, now, repoUrl);
    expect(summaries).toHaveLength(1);
    expect(summaries[0].body.split("\n").filter((line: string) => line.startsWith("- "))).toEqual([
      "- [Run 2](https://github.com/owner/repo/actions/runs/2)",
      "- [Run 1](https://github.com/owner/repo/actions/runs/1)",
      "- [Run 8](https://github.com/owner/repo/actions/runs/8)",
    ]);
  });

  it("creates once, updates in place with new evidence and leaves human reports alone", () => {
    const summaries = summarizeFlaky([run(1), run(2), run(3)], now, repoUrl);
    const { writes } = planIssues(summaries, []);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ labels: ["flaky"], title: expect.stringContaining("Share › 复制链接") });
    const issue = { ...writes[0], number: 9, state: "open", user: { login: "github-actions[bot]" } };
    expect(planIssues(summaries, [issue]).writes).toEqual([]);
    const next = summarizeFlaky([run(4), run(1), run(2), run(3)], now, repoUrl);
    expect(planIssues(next, [issue, { ...issue, number: 10, pull_request: {} }]).writes).toEqual([
      { issue_number: 9, title: issue.title, body: expect.stringContaining("4 distinct runs") },
    ]);
    expect(planIssues(next, [{ ...issue, user: { login: "person" } }]).writes).toEqual([]);
    expect(planIssues(next, [{ ...issue, labels: [{ name: "triage" }] }]).writes[0]).toMatchObject({
      issue_number: 9,
      labels: ["triage", "flaky"],
    });
    const closed = { ...issue, state: "closed", closed_at: "2026-12-27T03:00:00Z" };
    expect(planIssues(next, [closed]).writes).toEqual([]);
    expect(planIssues(next, [{ ...closed, closed_at: "2026-12-26T00:00:00Z" }]).writes[0]).toMatchObject({
      issue_number: 9,
      state: "open",
    });
  });

  it("uses the hidden marker across title edits and keeps unrelated issues distinct", () => {
    const summaries = summarizeFlaky([run(1), run(2), run(3)], now, repoUrl);
    const original = planIssues(summaries, []).writes[0];
    expect(original.body).toMatch(/^<!-- archlang-playwright-flaky:[a-f0-9]{16} -->/);
    expect(original.body).toContain("Window ending 2026-12-27 UTC.");
    const renamed = {
      ...original,
      number: 9,
      title: "Investigate the link",
      state: "open",
      user: { login: "github-actions[bot]" },
    };
    const other = {
      ...renamed,
      number: 10,
      title: original.title,
      body: "<!-- archlang-playwright-flaky:0000000000000000 -->",
    };
    const next = summarizeFlaky([run(1), run(2), run(3), run(4)], now, repoUrl);
    expect(planIssues(next, [renamed, other]).writes).toEqual([
      expect.objectContaining({ issue_number: 9, title: renamed.title }),
    ]);
    expect(planIssues(next, [other]).writes).toEqual([expect.objectContaining({ labels: ["flaky"] })]);
    expect(planIssues(next, [{ ...renamed, body: "No marker" }]).writes[0].issue_number).toBeUndefined();
    expect(planIssues(summaries, [{ ...renamed, labels: [{ name: "FlAkY" }] }]).writes).toEqual([]);
  });

  it("requires three distinct runs strictly after closure, even when older evidence is still in the window", () => {
    const before = run(1, [sample], "2026-12-24T00:00:00Z");
    const closed_at = "2026-12-25T00:00:00Z";
    const at = run(2, [sample], closed_at);
    const after = run(3, [sample], "2026-12-25T00:00:00.001Z");
    const twoNew = [before, at, after, run(4), run(4)];
    const summaries = summarizeFlaky(twoNew, now, repoUrl);
    const closed = {
      ...planIssues(summaries, []).writes[0],
      number: 8,
      state: "closed",
      closed_at,
      user: { login: "github-actions[bot]" },
    };
    expect(summaries[0].body).toContain("4 distinct runs");
    expect(planIssues(summaries, [closed]).writes).toEqual([]);
    const threeNew = summarizeFlaky([...twoNew, run(5)], now, repoUrl);
    expect(planIssues(threeNew, [closed]).writes).toEqual([
      expect.objectContaining({ issue_number: 8, state: "open" }),
    ]);
    expect(planIssues(threeNew, [{ ...closed, closed_at: "invalid" }]).writes).toEqual([]);
    const later = { ...closed, number: 9, closed_at: "2026-12-26T00:00:00Z" };
    expect(planIssues(threeNew, [closed, later]).writes).toEqual([]);
    expect(planIssues(threeNew, [later, closed]).writes).toEqual([]);
  });

  it("limits a burst of issue writes and advances past unchanged issues the next night", () => {
    const cases = Array.from({ length: 21 }, (_, i) => ({ ...sample, title: "Case " + i }));
    const summaries = summarizeFlaky([run(1, cases), run(2, cases), run(3, cases)], now, repoUrl);
    const first = planIssues(summaries, []);
    expect(first.writes).toHaveLength(20);
    expect(first.deferred).toBe(1);
    const existing = first.writes.map((write: object, i: number) => ({
      ...write,
      number: i + 1,
      user: { login: "github-actions[bot]" },
      state: "open",
    }));
    const tomorrow = summarizeFlaky([run(1, cases), run(2, cases), run(3, cases)], now + 86_400_000, repoUrl);
    const next = planIssues(tomorrow, existing);
    expect(next.writes).toHaveLength(1);
    expect(next.writes[0].body).toContain("Window ending 2026-12-28 UTC.");
    expect(next.writes[0].title).toContain("Case 20");
    expect(next.deferred).toBe(0);
  });

  it("bounds issue text, keeps clipped names distinct and never trusts Markdown or run URLs from a PR", () => {
    const prefix = "@user\n<!-- archlang-nightly --> [link](https://bad.test) " + "x".repeat(200_000);
    const cases = [
      { ...sample, title: prefix + "a" },
      { ...sample, title: prefix + "b" },
    ];
    const summaries = summarizeFlaky([run(1, cases), run(2, cases), run(3, cases)], now, repoUrl);
    expect(summaries).toHaveLength(2);
    expect(summaries[0].title).not.toBe(summaries[1].title);
    expect(summaries[0].title.length).toBeLessThan(256);
    expect(JSON.stringify(summaries)).not.toMatch(/@user|<!-- archlang-nightly|https:\/\/bad/);
    const [many] = summarizeFlaky(
      Array.from({ length: 5000 }, (_, i) => run(i + 1)),
      now,
      repoUrl,
    );
    expect(many.body).toContain("5000 distinct runs");
    expect(many.body.match(/\/actions\/runs\//g)).toHaveLength(50);
    expect(many.body).toContain("/actions/runs/5000)");
    expect(many.body).not.toContain("/actions/runs/1)");
  });

  it("stops at the first older artifact and only downloads recent same-repository results", async () => {
    const pages = [
      [
        artifact(1),
        { ...artifact(2), name: "playwright-flaky-chromium-1-1-0" },
        { ...artifact(3), name: "playwright-report-prod" },
        { ...artifact(4), expired: true },
        { ...artifact(5), workflow_run: { ...artifact(5).workflow_run, head_repository_id: 99 } },
        { ...artifact(9), workflow_run: { id: 109 } },
        { ...artifact(10), workflow_run: null },
        { ...artifact(11), workflow_run: { id: 111, repository_id: 0, head_repository_id: 0 } },
      ],
      [
        artifact(1),
        artifact(6),
        artifact(7),
        artifact(8, "2026-12-13T03:00:00Z"),
        { ...artifact(12, "2026-12-13T02:59:59.999Z"), name: "other" },
      ],
      [artifact(13, "2026-12-01T00:00:00Z")],
    ];
    const { github, issues, core, requested, download } = fakeGitHub(pages);
    issues.getLabel.mockRejectedValueOnce({ status: 404 });
    await reportFlaky(github, context, core, now, (id: number) => {
      if (id === 6) throw new Error("corrupt");
      return [{ ...sample, runId: 42, url: "https://bad.test" }];
    });
    expect(requested.mock.calls).toEqual([
      ["artifact", 1],
      ["artifact", 2],
      ["issue", 1],
    ]);
    expect(download.mock.calls.map(([a]) => a.artifact_id)).toEqual([1, 6, 7, 8]);
    expect(core.warning).toHaveBeenCalledOnce();
    expect(issues.createLabel).toHaveBeenCalledWith(expect.objectContaining({ name: "flaky" }));
    expect(issues.create).toHaveBeenCalledOnce();
    const written = issues.create.mock.calls[0]![0];
    expect(written.labels).toEqual(["flaky"]);
    expect(written.body).toContain("https://github.com/owner/repo/actions/runs/108");
    expect(written.body).not.toMatch(/bad\.test|runs\/42/);
    expect(issues.update).not.toHaveBeenCalled();

    // A denied create must not hide the next case, even if its issue was renamed.
    const existing = {
      ...written,
      number: 12,
      title: "Renamed",
      state: "open",
      user: { login: "github-actions[bot]" },
    };
    const second = fakeGitHub(pages, [[{ title: written.title, body: "no marker" }], [existing]]);
    second.issues.create.mockRejectedValueOnce({ status: 403 });
    await reportFlaky(second.github, context, second.core, now, () => [{ ...sample, project: "webkit" }, sample]);
    expect(second.issues.createLabel).not.toHaveBeenCalled();
    expect(second.issues.create).toHaveBeenCalledOnce();
    expect(second.core.warning).toHaveBeenCalledWith(expect.stringContaining("403"));
    expect(second.issues.update).toHaveBeenCalledWith(
      expect.objectContaining({ issue_number: 12, title: "Renamed", body: expect.stringContaining("4 distinct runs") }),
    );
  });

  it("ends on an entirely stale page without requesting the following page", async () => {
    const { github, core, requested, download } = fakeGitHub([
      [artifact(1)],
      [artifact(2, "2026-12-13T02:00:00Z")],
      [artifact(3, "2026-12-01T00:00:00Z")],
    ]);
    await reportFlaky(github, context, core, now, decoded);
    expect(requested.mock.calls).toEqual([
      ["artifact", 1],
      ["artifact", 2],
    ]);
    expect(download).toHaveBeenCalledOnce();
    expect(core.warning).not.toHaveBeenCalled();
  });

  it("caps page reads even if no record is eligible, and counts failed downloads against the budget", async () => {
    const empty = fakeGitHub(Array.from({ length: 151 }, () => [{ ...artifact(1), expired: true }]));
    await reportFlaky(empty.github, context, empty.core, now, decoded);
    expect(empty.requested).toHaveBeenCalledTimes(150);
    expect(empty.download).not.toHaveBeenCalled();
    expect(empty.core.warning).toHaveBeenCalledWith(expect.stringContaining("150 artifact pages"));

    const full = fakeGitHub(
      Array.from({ length: 3 }, (_, p) => Array.from({ length: 100 }, (_, i) => artifact(p * 100 + i + 1))),
    );
    full.download.mockImplementationOnce(() => {
      throw new Error("gone");
    });
    await reportFlaky(full.github, context, full.core, now, decoded);
    expect(full.requested).not.toHaveBeenCalledWith("artifact", 3);
    expect(full.download).toHaveBeenCalledTimes(200);
    expect(full.core.warning).toHaveBeenCalledWith(expect.stringContaining("200 flaky artifact downloads"));
    expect(full.issues.create.mock.calls[0]![0].body).toContain("199 distinct runs");
  });

  it("does not create a duplicate when the existing issue scan is incomplete", async () => {
    const { github, core, requested, issues } = fakeGitHub(
      [threeArtifacts],
      Array.from({ length: 51 }, () => []),
    );
    await expect(reportFlaky(github, context, core, now, decoded)).rejects.toThrow(/issue page limit/);
    expect(requested).not.toHaveBeenCalledWith("issue", 51);
    expect(issues.create).not.toHaveBeenCalled();
    expect(issues.update).not.toHaveBeenCalled();
  });

  it("distinguishes a total download or decode failure from a clean window", async () => {
    const { github, core, download, issues } = fakeGitHub([threeArtifacts]);
    download.mockImplementationOnce(() => {
      throw new Error("download failed");
    });
    await expect(reportFlaky(github, context, core, now, () => [{ file: 42 }])).rejects.toThrow(
      /All 3 flaky artifacts failed/,
    );
    expect(core.info).not.toHaveBeenCalled();
    expect(issues.getLabel).not.toHaveBeenCalled();
    const clean = fakeGitHub([[{ ...artifact(1), name: "playwright-flaky-prod-1-0" }]]);
    await reportFlaky(clean.github, context, clean.core, now, decoded);
    expect(clean.download).not.toHaveBeenCalled();
    expect(clean.core.info).toHaveBeenCalledWith(expect.stringContaining("No case"));
  });

  it.runIf(process.platform === "linux")(
    "reads a real deflated ZIP through funzip and rejects a damaged archive",
    async () => {
      const { github, core, download, issues } = fakeGitHub([[...threeArtifacts, artifact(4)]]);
      const zip = zipFiles([{ name: "flaky.json", data: Buffer.from(JSON.stringify([sample])) }]);
      download.mockReturnValueOnce({ data: Buffer.from("broken") }).mockReturnValue({ data: zip });
      await reportFlaky(github, context, core, now);
      expect(core.warning).toHaveBeenCalledOnce();
      expect(issues.create.mock.calls[0]![0].body).toContain("3 distinct runs");
    },
    5_000,
  );

  it("reuses the repository label spelling, including after a concurrent creation", async () => {
    for (const race of [false, true]) {
      const { github, core, issues } = fakeGitHub([threeArtifacts]);
      if (race) {
        issues.getLabel.mockRejectedValueOnce({ status: 404 });
        issues.createLabel.mockRejectedValueOnce({ status: 422 });
      }
      issues.getLabel.mockResolvedValueOnce({ data: { name: "FlAkY" } });
      await reportFlaky(github, context, core, now, decoded);
      expect(issues.createLabel).toHaveBeenCalledTimes(race ? 1 : 0);
      expect(issues.create).toHaveBeenCalledWith(expect.objectContaining({ labels: ["FlAkY"] }));
    }
    const denied = fakeGitHub([threeArtifacts]);
    denied.issues.getLabel.mockRejectedValueOnce({ status: 404 });
    denied.issues.createLabel.mockRejectedValueOnce({ status: 403 });
    await expect(reportFlaky(denied.github, context, denied.core, now, decoded)).rejects.toMatchObject({ status: 403 });
    expect(denied.issues.create).not.toHaveBeenCalled();
  });

  it("keeps the nightly gate independent of advisory issue writes, including on a red E2E run", () => {
    const workflow = readFileSync(join(__dirname, "../.github/workflows/nightly.yml"), "utf8").replaceAll("\r\n", "\n");
    const gate = workflow.slice(workflow.indexOf("  e2e-prod:"), workflow.indexOf("  flaky-issues:"));
    const reader = gate.slice(gate.indexOf("- name: Flaky tests"), gate.indexOf("- name: Upload flaky cases"));
    expect(reader).toContain("--fail-on-flaky --artifact");
    expect(reader).not.toContain("continue-on-error");
    expect(gate).toContain("retention-days: 14");
    const job = workflow.slice(workflow.indexOf("  flaky-issues:"), workflow.indexOf("  cross-engine:"));
    const settings = job.split("\n    steps:")[0];
    expect(settings).toContain("\n    continue-on-error: true\n");
    expect(settings).toMatch(/\n {4}timeout-minutes: [1-9]\d*\n/);
    expect(job).toContain("needs: e2e-prod");
    expect(job).toContain("!cancelled()");
    expect(job).toContain("actions: read");
    expect(job).toContain("issues: write");
    expect(job).toContain("- name: Open or update recurring flaky issues\n        continue-on-error: true");
    const report = workflow
      .split("\n  report:\n")[1]
      ?.split("\n")
      .find((line) => line.startsWith("    needs:"));
    expect(report).toContain("e2e-prod");
    expect(report).not.toContain("flaky-issues");
  });
});
