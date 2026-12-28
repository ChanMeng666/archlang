/** Cloudflare deploys accept only an exact green main commit selected by trusted event metadata. */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const deploy = readFileSync(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
const release = readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8");

describe("Cloudflare deployment trust boundary", () => {
  const jobs = deploy
    .slice(deploy.indexOf("\njobs:\n") + "\njobs:\n".length)
    .split(/\n(?= {2}[a-z0-9-]+:\n)/)
    .filter((block) => /^ {2}[a-z0-9-]+:\n/.test(block));

  it("bounds every job and keeps the existing read-only permissions", () => {
    expect(jobs.map((job) => /^ {4}timeout-minutes: (.+)$/m.exec(job)?.[1])).toEqual([
      "15",
      "${{ matrix.minutes }}",
      "15",
    ]);
    expect(jobs[1]).toContain("- name: docs\n            minutes: 15\n");
    expect(jobs[1]).toContain("- name: playground\n            minutes: 57\n");
    expect(deploy.match(/^ +[a-z-]+: (?:read|write)\b/gm)).toEqual([
      "  contents: read",
      "      actions: read",
      "      contents: read",
      "      contents: read",
      "      actions: read",
    ]);
  });

  it("has no ref-selecting manual trigger", () => {
    expect(deploy).toMatch(/\n {2}repository_dispatch:\n {4}types: \[deploy-main\]/);
    expect(deploy).not.toMatch(/\n {2}workflow_dispatch:/);
    expect(deploy).not.toContain("inputs.sha");
  });

  it("authorizes a canonical current-main commit with exact-commit CI before checkout", () => {
    const authorize = deploy.slice(deploy.indexOf("  authorize:"), deploy.indexOf("\n  deploy:"));
    expect(authorize).toContain('[[ "$sha" =~ ^[0-9a-f]{40}$ ]]');
    expect(authorize).toContain("compare/$sha...$DEFAULT_BRANCH");
    expect(authorize).toContain('--event push --commit "$sha"');
    expect(authorize).toContain(".[0].headSha == $sha");
    expect(authorize).toContain('.[0].conclusion == "success"');
    expect(authorize).toContain('echo "sha=$sha" >> "$GITHUB_OUTPUT"');
  });

  it("makes every deploy job consume only the authorized SHA", () => {
    expect(deploy.match(/^ {4}needs: authorize$/gm)).toHaveLength(2);
    expect([...deploy.matchAll(/^\s+ref: (.+)$/gm)].map((match) => match[1])).toEqual([
      "${{ needs.authorize.outputs.sha }}",
      "${{ needs.authorize.outputs.sha }}",
    ]);
  });

  it("runs every job that reads the Cloudflare secrets in the main-only `production` environment", () => {
    const cloudflare = jobs.filter((job) => /secrets\.CLOUDFLARE_(?:API_TOKEN|ACCOUNT_ID)/.test(job));
    expect(cloudflare.map((job) => job.slice(0, job.indexOf(":")).trim())).toEqual(["deploy", "deploy-mcp"]);
    for (const job of cloudflare) expect(job).toMatch(/^ {4}environment: production$/m);
    // Both triggers run in the default branch's context, which the environment's branch policy admits.
    expect(deploy).not.toMatch(/\n {2}(?:pull_request|pull_request_target|push|workflow_dispatch):/);
  });

  it("preserves release redeploys without forwarding a ref or SHA", () => {
    expect(release).toContain('gh api --method POST "repos/$REPO/dispatches" -f event_type=deploy-main');
    expect(release).not.toContain("gh workflow run deploy.yml");
    expect(release).toContain("actions: read # confirm main's current tip has successful push CI");
    expect(release).toContain("contents: write # send deploy-main repository_dispatch");
    // The job holds `contents: write`; its checkout must not leave that token in .git/config.
    expect(release.slice(release.indexOf("\n  redeploy:\n"))).toMatch(
      /uses: actions\/checkout@[^\n]+\n {8}with:\n {10}persist-credentials: false\b/,
    );
  });
});

// Exercise the workflow's own script with recorded API shapes and real Git comparisons.
// No credentials, checkout action, network or Worker are involved.
const hasTools = ["bash", "jq"].every((tool) => spawnSync(tool, ["--version"]).status === 0);
describe.skipIf(!hasTools && !process.env.CI)("hosted MCP deployment history", { timeout: 30_000 }, () => {
  const mcp = deploy.slice(deploy.indexOf("\n  deploy-mcp:"));
  const step = mcp.split(/\n(?= {6}- )/).find((s) => s.includes("id: changed"))!;
  const script = step.slice(step.indexOf("run: |") + "run: |".length).replace(/^ {10}/gm, "");
  let dir: string;
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], {
      cwd: dir,
      encoding: "utf8",
    }).trim();
  const commit = (file: string) => {
    writeFileSync(join(dir, file), file);
    git("add", "-A");
    git("commit", "-qm", file);
    return git("rev-parse", "HEAD");
  };
  let base: string;
  let bundled: string;
  let docs: string;
  let later: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "deploy-mcp-"));
    git("init", "-q");
    base = commit("README.md");
    mkdirSync(join(dir, "schemas"));
    bundled = commit("schemas/plan.json");
    docs = commit("guide.md");
    later = commit("later.md");
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  // The Deploy run's head_sha points at the newer docs commit even when it deployed the older base.
  const at = (seconds: number) => new Date(Date.UTC(2026, 11, 28, 0, 0, seconds)).toISOString().replace(".000Z", "Z");
  const run = (id: number, conclusion = "success") => ({
    id,
    conclusion,
    run_attempt: 1,
    head_sha: docs,
    updated_at: at(id),
  });
  const jobs = (sha: string, conclusion = "success") => ({
    total_count: 1,
    jobs: [
      {
        name: "Deploy mcp (scripted Worker)",
        conclusion: "success",
        steps: [{ name: `Deploy MCP at ${sha}`, conclusion, completed_at: at(0) }],
      },
    ],
  });
  const check = (
    recent: object,
    history = [run(2)],
    event = "workflow_run",
    earlier = base,
    total = history.length,
  ) => {
    const pages = [{ total_count: total, workflow_runs: history.slice(0, 100) }];
    if (history.length > 100) pages.push({ total_count: total, workflow_runs: history.slice(100) });
    writeFileSync(join(dir, "out"), "");
    const result = spawnSync("bash", ["-s"], {
      cwd: dir,
      encoding: "utf8",
      env: {
        ...process.env,
        EVENT: event,
        AFTER: docs,
        REPO: "owner/project",
        GITHUB_RUN_ID: "3",
        GITHUB_RUN_ATTEMPT: "1",
        GITHUB_OUTPUT: "out",
        RUNS: JSON.stringify(pages),
        RECENT: JSON.stringify(recent),
        EARLIER: JSON.stringify(jobs(earlier)),
      },
      // Native jq on Windows would leave a carriage return on each id or SHA read by Bash.
      input: `${process.platform === "win32" ? 'jq() { command jq -b "$@"; }' : ""}
      gh() {
        case "$2" in
          "repos/owner/project/actions/workflows/deploy.yml/runs?branch=main&created=%3E%3D"*"&per_page=100")
            [ "$3 $4" = "--paginate --slurp" ] || return 1
            echo "$RUNS" ;;
          repos/owner/project/actions/runs/2/jobs) echo "$RECENT" ;;
          repos/owner/project/actions/runs/1/jobs) echo "$EARLIER" ;;
          *) return 1 ;;
        esac
      }
      ${script}`,
    });
    expect(result.status, result.stderr).toBe(0);
    return readFileSync(join(dir, "out"), "utf8").trim();
  };

  it("uses the authorized upload SHA, even across a skipped job step and a newer workflow head", () => {
    expect(mcp).toContain("name: Deploy MCP at ${{ needs.authorize.outputs.sha }}\n        id: deploy");
    expect(step).toContain("AFTER: ${{ needs.authorize.outputs.sha }}");
    expect(check(jobs(base))).toBe("run=true");
    expect(check(jobs(docs, "skipped"), [run(1), run(2)])).toBe("run=true");
    expect(check(jobs(docs, "skipped"), [run(1), run(2)], "workflow_run", bundled)).toBe("run=false");
    expect(check(jobs(bundled), [run(3), run(2), run(1)])).toBe("run=false");
    expect(check(jobs(bundled), [run(2)], "repository_dispatch")).toBe("run=true");
  });

  it.each(["cancelled", "failure"])("a %s run or upload cannot authorize a skip", (conclusion) => {
    expect(check(jobs(bundled), [run(2, conclusion)])).toBe("run=true");
    expect(check(jobs(bundled, conclusion))).toBe("run=true");
  });

  it("checks old runs on later pages against the upload time, even before the Deploy run finished", () => {
    expect(script).toContain("31 days ago");
    const first = [run(2), ...Array.from({ length: 99 }, (_, i) => ({ ...run(i + 4), updated_at: at(-i - 4) }))];
    const retry = (seconds: number) => ({ ...run(1), run_attempt: 2, updated_at: at(seconds) });
    expect(check(jobs(bundled), [...first, retry(-1)])).toBe("run=false");
    expect(check(jobs(bundled), [...first, retry(0)])).toBe("run=true");
    expect(check(jobs(bundled), [...first, retry(1)])).toBe("run=true");
    expect(check(jobs(bundled), [...first, retry(4)])).toBe("run=true");
    expect(check(jobs(bundled), first, "workflow_run", base, 101)).toBe("run=true");
  });

  it("deploys on incomplete jobs or an overlapping history even when an upload looks usable", () => {
    expect(check({ ...jobs(bundled), total_count: 2 })).toBe("run=true");
    expect(check(jobs(bundled), [run(2), { ...run(2), updated_at: at(-1) }])).toBe("run=true");
  });

  it("deploys on empty history, missing jobs, API errors and unusable revisions", () => {
    expect(check(jobs(bundled), [])).toBe("run=true");
    expect(check(jobs(bundled), [{ ...run(2), run_attempt: 2 }])).toBe("run=true");
    expect(check(jobs(bundled), [run(2), { ...run(1), updated_at: run(2).updated_at }])).toBe("run=true");
    expect(check({ jobs: [] })).toBe("run=true");
    expect(check(jobs(bundled), [run(4)])).toBe("run=true");
    expect(check(jobs(later))).toBe("run=true");
    expect(check(jobs("HEAD"))).toBe("run=true");
    expect(check(jobs("a".repeat(40)))).toBe("run=true");
  });
});
