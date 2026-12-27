/** findFlaky; main. */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
    const next = planIssues(summaries, existing);
    expect(next.writes).toHaveLength(1);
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

  it("paginates, skips empty, unrelated and stale artifacts, and uses GitHub metadata despite a corrupt ZIP", async () => {
    const artifact = (id: number) => ({
      id,
      name: "playwright-flaky-docs-1-1-1",
      created_at: "2026-12-26T01:00:00Z",
      workflow_run: { id: id + 100 },
    });
    const pages = [
      [
        artifact(1),
        { ...artifact(2), name: "playwright-flaky-chromium-1-1-0" },
        { ...artifact(3), name: "playwright-report-prod" },
        { ...artifact(4), expired: true },
        { ...artifact(5), created_at: "2026-12-01T01:00:00Z" },
      ],
      [artifact(6), artifact(7), artifact(8)],
    ];
    const downloadArtifact = vi.fn(({ artifact_id }: { artifact_id: number }) => ({ data: artifact_id }));
    const create = vi.fn().mockResolvedValue({ data: { number: 12 } });
    const issues = { create, update: vi.fn(), createLabel: vi.fn() };
    const github = {
      rest: { actions: { downloadArtifact }, issues },
      paginate: Object.assign(vi.fn().mockResolvedValue([]), { iterator: () => pages.map((data) => ({ data })) }),
    };
    const core = { info: vi.fn(), warning: vi.fn() };
    const context = { repo: { owner: "owner", repo: "repo" }, serverUrl: "https://github.com" };
    await reportFlaky(github, context, core, now, (id: number) => {
      if (id === 6) throw new Error("corrupt");
      return [{ ...sample, runId: 42, url: "https://bad.test" }];
    });
    expect(downloadArtifact.mock.calls.map(([a]) => a.artifact_id)).toEqual([1, 6, 7, 8]);
    expect(core.warning).toHaveBeenCalledOnce();
    expect(issues.createLabel).toHaveBeenCalledWith(expect.objectContaining({ name: "flaky" }));
    expect(create).toHaveBeenCalledOnce();
    const written = create.mock.calls[0]![0];
    expect(written.labels).toEqual(["flaky"]);
    expect(written.body).toContain("https://github.com/owner/repo/actions/runs/108");
    expect(written.body).not.toMatch(/bad\.test|runs\/42/);
    expect(issues.update).not.toHaveBeenCalled();

    // A denied create must not hide the next case, which already has a bot issue.
    const existing = { ...written, number: 12, state: "open", user: { login: "github-actions[bot]" } };
    github.paginate.mockResolvedValueOnce([{ name: "flaky" }]).mockResolvedValueOnce([existing]);
    create.mockRejectedValueOnce({ status: 403 });
    issues.update.mockResolvedValue({ data: { number: 12 } });
    await reportFlaky(github, context, core, now, () => [{ ...sample, project: "webkit" }, sample]);
    expect(issues.createLabel).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledTimes(2);
    expect(core.warning).toHaveBeenCalledWith(expect.stringContaining("403"));
    expect(issues.update).toHaveBeenCalledWith(
      expect.objectContaining({ issue_number: 12, body: expect.stringContaining("4 distinct runs") }),
    );
  });

  it("keeps the nightly gate independent of advisory issue writes, including on a red E2E run", () => {
    const workflow = readFileSync(join(__dirname, "../.github/workflows/nightly.yml"), "utf8").replaceAll("\r\n", "\n");
    const gate = workflow.slice(workflow.indexOf("  e2e-prod:"), workflow.indexOf("  flaky-issues:"));
    const reader = gate.slice(gate.indexOf("- name: Flaky tests"), gate.indexOf("- name: Upload flaky cases"));
    expect(reader).toContain("--fail-on-flaky --artifact");
    expect(reader).not.toContain("continue-on-error");
    expect(gate).toContain("retention-days: 14");
    const job = workflow.slice(workflow.indexOf("  flaky-issues:"), workflow.indexOf("  cross-engine:"));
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
