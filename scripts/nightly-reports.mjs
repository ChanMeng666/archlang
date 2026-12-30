// Advisory reports only. Never label a partial map as a full run for gen-test-durations.mjs.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { platforms, ubuntu22, windows22 } from "./nightly-matrix.mjs";
import { defaultLimitReport, nearLimitReport } from "./slow-tests-reporter.mjs";

// Vitest's Test Files total in run mode includes skipped files and failed collections.
// Record it independently of the two timing reporters, which can omit rows.
export default class NightlyFilesReporter {
  onFinished(files = []) {
    try {
      writeFileSync(process.env.TEST_FILES_OUT, JSON.stringify(files.length));
    } catch (err) {
      console.warn(`Could not write the shard file count: ${err.message}`);
    }
  }
}

export function mergeReports(dir) {
  const summary = ["## Test files by platform\n\n"];
  function collect(prefix, { total }, accept) {
    const missing = [];
    for (let shard = 1; shard <= total; shard++) {
      try {
        const part = JSON.parse(readFileSync(join(dir, `${prefix}-${shard}.json`), "utf8"));
        accept(part);
      } catch (err) {
        missing.push(shard);
        console.warn(`${prefix} shard ${shard}: ${err.message}`);
      }
    }
    const gaps = missing.length ? ` (partial, missing shards: ${missing.join(", ")})` : "";
    return { complete: missing.length === 0, status: `${total - missing.length}/${total} shards${gaps}` };
  }

  for (const platform of platforms) {
    const { os, node } = platform;
    let files = 0;
    const counts = collect(`test-files-${os}-${node}`, platform, (count) => {
      if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(files + count))
        throw new Error("invalid file count");
      files += count;
    });
    summary.push(`- ${os} / Node ${node}: ${files} files, ${counts.status}\n`);
  }

  const durations = new Map();
  const { complete, status } = collect("test-durations", ubuntu22, (part) => {
    const rows = Object.entries(part);
    if (rows.length === 0 || Array.isArray(part)) throw new Error("empty or invalid map");
    for (const [file, seconds] of rows) {
      if (!Number.isFinite(seconds) || seconds < 0 || durations.has(file))
        throw new Error(`invalid or duplicate ${file}`);
    }
    for (const [file, seconds] of rows) durations.set(file, seconds);
  });
  summary.push(
    "\n## Shard reports\n\n",
    `- test-durations: ${status}\n`,
    `- Ubuntu Node 22: ${durations.size} timings. ${complete ? "See test-durations.json." : "Map withheld."}\n`,
  );

  const near = [];
  const byDefault = [];
  const valid = (row) => typeof row?.file === "string" && typeof row.test === "string" && Number.isFinite(row.ms);
  const windows = collect("near-limit", windows22, (part) => {
    if (
      !Array.isArray(part.near) ||
      !part.near.every((row) => valid(row) && Number.isFinite(row.limit) && row.limit > 0) ||
      !Array.isArray(part.byDefault) ||
      !part.byDefault.every(valid)
    )
      throw new Error("invalid Windows report");
    for (const row of part.near) near.push(row);
    for (const row of part.byDefault) byDefault.push(row);
  });
  summary.push(
    `- near-limit: ${windows.status}\n`,
    "\n## Windows Node 22\n\n",
    nearLimitReport(near),
    defaultLimitReport(byDefault),
  );
  const table = complete
    ? Object.fromEntries([...durations].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    : undefined;
  // GitHub discards a step summary over 1 MiB. Preserve shard gaps and whole lines on overflow.
  const bytes = Buffer.from(summary.join(""));
  const limit = 1024 * 1024;
  if (bytes.length <= limit) return { summary: bytes.toString(), table };
  const note = `\nDetails truncated (step summary limit). Windows totals: ${near.length} near limit, ${byDefault.length} over the default threshold.\n`;
  const end = bytes.lastIndexOf("\n", limit - Buffer.byteLength(note) - 1);
  return { summary: bytes.toString("utf8", 0, end + 1) + note, table };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { summary, table } = mergeReports("nightly-parts");
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  if (table) writeFileSync("test-durations.json", `${JSON.stringify(table, null, 2)}\n`);
}
