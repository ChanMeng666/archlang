// Advisory reports only. Never label a partial map as a full run for gen-test-durations.mjs.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ubuntu22, windows22 } from "./nightly-matrix.mjs";
import { defaultLimitReport, nearLimitReport } from "./slow-tests-reporter.mjs";

export function mergeReports(dir) {
  const summary = [];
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
    summary.push(`- ${prefix}: ${total - missing.length}/${total} shards${gaps}\n`);
    return missing.length === 0;
  }

  const durations = new Map();
  const complete = collect("test-durations", ubuntu22, (part) => {
    const rows = Object.entries(part);
    if (rows.length === 0 || Array.isArray(part)) throw new Error("empty or invalid map");
    for (const [file, seconds] of rows) {
      if (!Number.isFinite(seconds) || seconds < 0 || durations.has(file))
        throw new Error(`invalid or duplicate ${file}`);
    }
    for (const [file, seconds] of rows) durations.set(file, seconds);
  });
  summary.push(
    `- Ubuntu Node 22: ${durations.size} files. ${complete ? "See test-durations.json." : "Map withheld."}\n`,
  );

  const near = [];
  const byDefault = [];
  const valid = (row) => typeof row?.file === "string" && typeof row.test === "string" && Number.isFinite(row.ms);
  collect("near-limit", windows22, (part) => {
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
  summary.push("\n## Windows Node 22\n\n", nearLimitReport(near), defaultLimitReport(byDefault));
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
