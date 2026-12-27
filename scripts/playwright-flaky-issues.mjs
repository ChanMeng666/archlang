#!/usr/bin/env node
// Nightly calls reportFlaky from actions/github-script. The CLI is offline only:
//   node scripts/playwright-flaky-issues.mjs --dry-run history.json
// { now: ISO date, repoUrl, history: [{ createdAt: ISO date, runId, cases: <flaky.json> }], issues?: [...] }
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const WINDOW = 14 * 86_400_000;
const MAX_BYTES = 1024 * 1024;
const MAX_LINKS = 50;
// A broken shared fixture (or a forged PR artifact) must not flood the issue tracker.
// Recompute from the rolling window next night. Unchanged issues consume no writes.
const MAX_WRITES = 20;
const MARKER = "<!-- archlang-playwright-flaky -->";

function recent(createdAt, now) {
  const time = Date.parse(createdAt);
  return time >= now - WINDOW && time <= now;
}

// PR artifacts are data, never issue Markdown, @mentions, commands, dates or run URLs.
// Key the full strings before clipping for display. Line numbers and error text can drift.
function display(value) {
  return value.slice(0, 200).replaceAll(/[^\p{L}\p{M}\p{N} ._/›-]/gu, " ");
}

/** Count a case once per workflow run, even across shards, duplicate pages and re-runs. */
export function summarizeFlaky(history, now, repoUrl) {
  const cases = new Map();
  for (const { createdAt, runId, cases: rows } of history) {
    if (!recent(createdAt, now) || !Number.isSafeInteger(runId) || runId <= 0) continue;
    const time = Date.parse(createdAt);
    for (const { file, project, title } of rows) {
      const key = JSON.stringify([file, project, title]);
      if (!cases.has(key)) cases.set(key, { file, project, title, runs: new Map() });
      const runs = cases.get(key).runs;
      runs.set(runId, Math.max(time, runs.get(runId) ?? 0));
    }
  }

  const summaries = [];
  for (const [key, { file, project, title, runs }] of cases) {
    if (runs.size < 3) continue;
    const newest = [...runs].sort(([a, t], [b, u]) => u - t || b - a);
    const links = newest.slice(0, MAX_LINKS).map(([id]) => `- [Run ${id}](${repoUrl}/actions/runs/${id})`);
    const id = createHash("sha256").update(key).digest("hex").slice(0, 16);
    summaries.push({
      title: `[flaky] ${display(title).slice(0, 150)} [${id}]`,
      latest: newest[0][1],
      body: [
        MARKER,
        `Playwright passed only on retry in **${runs.size} distinct runs** in the last 14 days.`,
        "",
        `    ${display(file)} (${display(project)})`,
        `    ${display(title)}`,
        "",
        ...links,
        ...(runs.size > MAX_LINKS ? [`Showing the latest ${MAX_LINKS} runs.`] : []),
      ].join("\n"),
    });
  }
  return summaries;
}

/** One write per matching title. Leave human reports and already triaged runs alone. */
export function planIssues(summaries, issues) {
  const byTitle = new Map();
  for (const issue of issues) {
    if (issue.pull_request) continue;
    if (!byTitle.has(issue.title) || issue.state === "open") byTitle.set(issue.title, issue);
  }
  const writes = [];
  let deferred = 0;
  for (const { title, body, latest } of summaries) {
    const issue = byTitle.get(title);
    if (issue && (issue.user?.login !== "github-actions[bot]" || !issue.body?.startsWith(MARKER))) continue;
    if (issue?.state === "closed" && latest <= Date.parse(issue.closed_at)) continue;
    const labels = (issue?.labels ?? []).map((label) => label.name ?? label);
    if (issue?.state === "open" && issue.body === body && labels.includes("flaky")) continue;
    if (writes.length === MAX_WRITES) {
      deferred++;
      continue;
    }
    const write = { title, body };
    if (issue) write.issue_number = issue.number;
    if (issue?.state === "closed") write.state = "open";
    if (!labels.includes("flaky")) write.labels = [...labels, "flaky"];
    writes.push(write);
  }
  return { writes, deferred };
}

// upload-artifact zips one JSON file. Ubuntu's funzip reads the first member on stdin,
// writes only to stdout and never extracts a path from an untrusted archive.
function unpack(data) {
  const json = execFileSync("funzip", [], {
    input: Buffer.from(data),
    encoding: "utf8",
    env: {},
    stdio: "pipe",
    maxBuffer: MAX_BYTES,
    timeout: 5000,
  });
  return JSON.parse(json);
}

export async function reportFlaky(github, context, core, now = Date.now(), decode = unpack) {
  const { actions, issues } = github.rest;
  const repo = context.repo;
  const pages = github.paginate.iterator(actions.listArtifactsForRepo, { ...repo, per_page: 100 });
  const history = [];
  for await (const { data } of pages) {
    for (const a of data) {
      if (!a.name.startsWith("playwright-flaky-") || a.name.endsWith("-0") || a.expired || !recent(a.created_at, now))
        continue;
      try {
        if (a.size_in_bytes > MAX_BYTES) throw new Error("oversized archive");
        const zip = await actions.downloadArtifact({ ...repo, artifact_id: a.id, archive_format: "zip" });
        const cases = decode(zip.data);
        if (
          !Array.isArray(cases) ||
          !cases.every(
            (c) => typeof c?.file === "string" && typeof c.project === "string" && typeof c.title === "string",
          )
        )
          throw new Error("invalid case list");
        history.push({ runId: a.workflow_run.id, createdAt: a.created_at, cases });
      } catch {
        core.warning(`Cannot read flaky artifact ${a.id}. Counts may be incomplete.`);
      }
    }
  }
  const summaries = summarizeFlaky(history, now, `${context.serverUrl}/${repo.owner}/${repo.repo}`);
  if (!summaries.length) return core.info("No case reached three runs in 14 days.");
  const labels = await github.paginate(issues.listLabelsForRepo, { ...repo, per_page: 100 });
  if (!labels.some((l) => l.name === "flaky")) await issues.createLabel({ ...repo, name: "flaky", color: "fbca04" });
  // A removed label must not produce another issue. Keep only matching titles across pages.
  const titles = new Set(summaries.map((s) => s.title));
  const existing = await github.paginate(issues.listForRepo, { ...repo, state: "all", per_page: 100 }, ({ data }) =>
    data.filter((issue) => titles.has(issue.title)),
  );
  const { writes, deferred } = planIssues(summaries, existing);
  if (deferred) core.warning(`Flaky issue write limit reached. Reconsidering ${deferred} cases next night.`);
  for (const write of writes) {
    const method = write.issue_number ? issues.update : issues.create;
    try {
      const { data } = await method({ ...repo, ...write });
      core.info(`Recorded recurring E2E flake in #${data.number}`);
    } catch (error) {
      core.warning(`Cannot record flaky case (${error.status ?? "request failed"}). See the run artifacts.`);
    }
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [, , flag, file] = process.argv;
  if (flag !== "--dry-run" || !file || process.argv.length !== 4)
    throw new Error("Usage: node scripts/playwright-flaky-issues.mjs --dry-run history.json");
  const { history, now, repoUrl, issues = [] } = JSON.parse(readFileSync(file, "utf8"));
  if (!Number.isFinite(Date.parse(now)) || !repoUrl) throw new Error("Supply now and repoUrl in the history file");
  console.log(JSON.stringify(planIssues(summarizeFlaky(history, Date.parse(now), repoUrl), issues), null, 2));
}
