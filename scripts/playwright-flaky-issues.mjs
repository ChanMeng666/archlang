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
// Leave headroom in the shared 1,000 requests/hour for the pinned nightly report.
// At most 150 + 200 + 50 reads, three label calls and 20 issue writes.
const MAX_ARTIFACT_PAGES = 150;
const MAX_DOWNLOADS = 200;
const MAX_ISSUE_PAGES = 50;
const CASE_MARKER = /^<!-- archlang-playwright-flaky:[a-f0-9]{16} -->$/m;
const markerOf = (issue) => issue.body?.match(CASE_MARKER)?.[0];

// An unchanged snapshot keeps its original cutoff. Otherwise a date change alone
// would consume all 20 writes again before deferred cases could be recorded.
const evidence = (body) => body.replaceAll(/^Window ending \d{4}-\d{2}-\d{2} UTC\.$/gm, "");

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
  const cutoff = new Date(now).toISOString().slice(0, 10);
  for (const [key, { file, project, title, runs }] of cases) {
    if (runs.size < 3) continue;
    const newest = [...runs].sort(([a, t], [b, u]) => u - t || b - a);
    const links = newest.slice(0, MAX_LINKS).map(([id]) => `- [Run ${id}](${repoUrl}/actions/runs/${id})`);
    const id = createHash("sha256").update(key).digest("hex").slice(0, 16);
    const marker = `<!-- archlang-playwright-flaky:${id} -->`;
    summaries.push({
      marker,
      title: `[flaky] ${display(title).slice(0, 150)} [${id}]`,
      // To reopen, even the third most recent distinct run must be newer than the closure.
      thirdLatest: newest[2][1],
      body: [
        marker,
        `Playwright passed only on retry in **${runs.size} distinct runs** in the last 14 days.`,
        "",
        `Window ending ${cutoff} UTC.`,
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

/** Match the hidden case ID, even after a maintainer edits the title or removes the label. */
export function planIssues(summaries, issues, labelName = "flaky") {
  const byMarker = new Map();
  for (const issue of issues) {
    const marker = markerOf(issue);
    if (issue.pull_request || !marker) continue;
    // Prefer an open issue, otherwise the most recent closure.
    const prior = byMarker.get(marker);
    if (!prior || (prior.state === "closed" && (issue.state === "open" || issue.closed_at > prior.closed_at)))
      byMarker.set(marker, issue);
  }
  const writes = [];
  let deferred = 0;
  for (const { marker, title, body, thirdLatest } of summaries) {
    const issue = byMarker.get(marker);
    if (issue && issue.user?.login !== "github-actions[bot]") continue;
    if (issue?.state === "closed" && !(thirdLatest > Date.parse(issue.closed_at))) continue;
    const labels = (issue?.labels ?? []).map((label) => label.name ?? label);
    const labelled = labels.some((name) => name.toLowerCase() === "flaky");
    if (issue?.state === "open" && labelled && evidence(issue.body) === evidence(body)) continue;
    if (writes.length === MAX_WRITES) {
      deferred++;
      continue;
    }
    const write = { title: issue?.title ?? title, body };
    if (issue) write.issue_number = issue.number;
    if (issue?.state === "closed") write.state = "open";
    if (!labelled) write.labels = [...labels, labelName];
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

// Artifacts are newest first. Check the date before the name so even an unrelated
// old artifact can end the scan. The API supplies repository IDs and run IDs.
async function readHistory(github, repo, core, now, decode) {
  const { actions } = github.rest;
  const pages = github.paginate.iterator(actions.listArtifactsForRepo, { ...repo, per_page: 100 });
  const history = [];
  const seen = new Set();
  let pageCount = 0;
  scan: for await (const { data } of pages) {
    for (const a of data) {
      if (Date.parse(a.created_at) < now - WINDOW) break scan;
      if (!a.name.startsWith("playwright-flaky-") || a.name.endsWith("-0") || a.expired || !recent(a.created_at, now))
        continue;
      const run = a.workflow_run;
      if (
        !Number.isSafeInteger(run?.repository_id) ||
        run.repository_id <= 0 ||
        run.head_repository_id !== run.repository_id ||
        !Number.isSafeInteger(run.id) ||
        run.id <= 0 ||
        seen.has(a.id)
      )
        continue;
      seen.add(a.id);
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
        history.push({ runId: run.id, createdAt: a.created_at, cases });
      } catch {
        core.warning(`Cannot read flaky artifact ${a.id}. Counts may be incomplete.`);
      }
      if (seen.size === MAX_DOWNLOADS) {
        core.warning(`Reached the limit of ${MAX_DOWNLOADS} flaky artifact downloads. Counts may be incomplete.`);
        break scan;
      }
    }
    if (++pageCount === MAX_ARTIFACT_PAGES) {
      core.warning(`Reached the limit of ${MAX_ARTIFACT_PAGES} artifact pages. Counts may be incomplete.`);
      break;
    }
  }
  if (seen.size && !history.length) throw new Error(`All ${seen.size} flaky artifacts failed to download or decode.`);
  return history;
}

// GitHub looks labels up case-insensitively. Re-read on a 422 to confirm a
// concurrent creation and use the repository's spelling on writes.
async function flakyLabel(issues, repo) {
  const params = { ...repo, name: "flaky" };
  try {
    return (await issues.getLabel(params)).data.name;
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  try {
    return (await issues.createLabel({ ...params, color: "fbca04" })).data.name;
  } catch (error) {
    if (error.status !== 422) throw error;
    return (await issues.getLabel(params)).data.name;
  }
}

async function matchingIssues(github, repo, summaries) {
  const markers = new Set(summaries.map((s) => s.marker));
  const pages = github.paginate.iterator(github.rest.issues.listForRepo, {
    ...repo,
    state: "all",
    creator: "github-actions[bot]",
    per_page: 100,
  });
  const matches = [];
  let count = 0;
  for await (const { data, headers } of pages) {
    for (const issue of data) if (markers.has(markerOf(issue))) matches.push(issue);
    if (++count === MAX_ISSUE_PAGES) {
      if (!headers || headers.link?.includes('rel="next"'))
        throw new Error("Flaky issue page limit reached. Skipping writes to avoid duplicates.");
      break;
    }
  }
  return matches;
}

export async function reportFlaky(github, context, core, now = Date.now(), decode = unpack) {
  const { issues } = github.rest;
  const repo = context.repo;
  const history = await readHistory(github, repo, core, now, decode);
  const summaries = summarizeFlaky(history, now, `${context.serverUrl}/${repo.owner}/${repo.repo}`);
  if (!summaries.length)
    return core.info("No case reached three runs in the readable artifacts from the last 14 days.");
  const existing = await matchingIssues(github, repo, summaries);
  const { writes, deferred } = planIssues(summaries, existing, await flakyLabel(issues, repo));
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
