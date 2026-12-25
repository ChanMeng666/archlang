/**
 * The vitest reporter `npm run check:quick` runs beside the default one: every test that took over {@link SLOW_MS}
 * under vitest's default limit, as JSON at `$SLOW_TESTS_OUT` (card RM9.591). A Windows runner is several times slower
 * than the machine a test is written on and PR CI runs few Windows tests, so such a test passes until it is on `main`.
 *
 * The limit is the one vitest gave the test (`task.timeout`), so one inherited from a `describe` or set for the file
 * by `vi.setConfig` counts, and one written as the default does not. The time is vitest's own for the test, its
 * `beforeEach` and `afterEach` hooks included.
 *
 * With `NEAR_LIMIT_SUMMARY` set to a file (the nightly's Windows and coverage jobs give the job summary) it also
 * appends the tests that took {@link NEAR_LIMIT} or more of the limit they have, whatever it is. A report: it fails nothing.
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";

/**
 * A test over this many milliseconds here needs a limit of its own: a Windows runner is several times
 * slower, so 1.5 s here is close to vitest's default 5 s there.
 */
export const SLOW_MS = 1500;

/** The share of its own limit from which the nightly names a test: a runner a third slower takes it past. */
export const NEAR_LIMIT = 0.7;

/** On the default limit, the time from which the nightly's Windows leg names a test: half of vitest's 5 s. */
export const DEFAULT_LIMIT_MS = 2500;

/** The job summary's line on `rows` (`{ file, test, ms }`): tests on the default limit past {@link DEFAULT_LIMIT_MS}. */
export function defaultLimitReport(rows) {
  const list = [...rows].sort((a, b) => b.ms - a.ms);
  const names = list.map((r) => `\`${r.file} > ${r.test.replaceAll("`", "'")}\` (${(r.ms / 1000).toFixed(1)} s)`);
  return `On the default limit and over ${DEFAULT_LIMIT_MS / 1000} s: ${rows.length}${rows.length > 0 ? `. ${names.join("; ")}` : ""}\n\n`;
}

/** The job summary's list of `rows` (`{ file, test, ms, limit }`), nearest to its limit first. */
export function nearLimitReport(rows) {
  const share = (r) => Math.round((100 * r.ms) / r.limit);
  const list = rows.map((r) => ({ ...r, share: share(r) })).sort((a, b) => b.share - a.share);
  const line = (r) => `- ${r.share} % of ${r.limit / 1000} s: \`${r.file} > ${r.test.replaceAll("`", "'")}\`\n`;
  return `### Tests at ${NEAR_LIMIT * 100} % or more of their own limit: ${rows.length}\n\n${list.map(line).join("")}\n`;
}

/** What the gate says about `rows` (`{ file, test, ms }`), or undefined for none. */
export function slowTestsReport(rows) {
  if (rows.length === 0) return undefined;
  return (
    `over ${SLOW_MS / 1000} s here under vitest's default limit, which a Windows runner, several times slower, goes past:\n` +
    rows.map((r) => `    - ${r.file} > ${r.test} (${(r.ms / 1000).toFixed(1)} s)`).join("\n") +
    '\n    Give each its own limit, `it("…", { timeout: 60_000 }, () => …)`, or make it do less. The global ' +
    "`testTimeout` is not raised (docs/testing.md)."
  );
}

/**
 * Run `write` for the file `name` holds, if it is set. Vitest waits for every reporter and a throw here would turn
 * a green run red, so a failed write only says why; `check:quick` itself fails when its report is not there.
 */
function leave(name, write) {
  const path = process.env[name];
  if (!path) return;
  try {
    write(path);
  } catch (err) {
    console.error(`slow-tests-reporter: ${name} was not written: ${err?.message ?? err}`);
  }
}

export default class SlowTestsReporter {
  root = process.cwd();
  limit = 5000;

  onInit(ctx) {
    this.root = ctx.config.root;
    this.limit = ctx.config.testTimeout;
  }

  onFinished(files = []) {
    const rows = [];
    const near = [];
    const byDefault = [];
    for (const f of files) {
      const file = relative(this.root, f.filepath).replaceAll("\\", "/");
      const visit = (task, names) => {
        if (task.type === "suite") for (const t of task.tasks) visit(t, [...names, t.name]);
        else {
          const row = { file, test: names.join(" > "), ms: task.result?.duration ?? 0 };
          // 0 and Infinity are "no limit at all", which is a written one.
          if (task.timeout > 0 && task.timeout <= this.limit && row.ms > SLOW_MS) rows.push(row);
          if (task.timeout === this.limit && row.ms > DEFAULT_LIMIT_MS) byDefault.push(row);
          if (row.ms >= task.timeout * NEAR_LIMIT && task.timeout > 0) near.push({ ...row, limit: task.timeout });
        }
      };
      for (const t of f.tasks) visit(t, [t.name]);
    }
    leave("SLOW_TESTS_OUT", (path) => writeFileSync(path, JSON.stringify(rows)));
    leave("NEAR_LIMIT_SUMMARY", (path) => appendFileSync(path, nearLimitReport(near)));
    // Not for the coverage shards, whose `--testTimeout` is another limit.
    if (this.limit <= 5000) leave("NEAR_LIMIT_SUMMARY", (path) => appendFileSync(path, defaultLimitReport(byDefault)));
  }
}
