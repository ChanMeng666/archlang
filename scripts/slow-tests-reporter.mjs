/**
 * The vitest reporter `npm run check:quick` runs beside the default one: every test that took over {@link SLOW_MS}
 * under vitest's default limit (card RM9.591), and every test that took {@link OWN_LIMIT_SHARE} or more of a limit it
 * was given (RM9.629; such a row holds `limit`), as JSON at `$SLOW_TESTS_OUT`. A Windows runner is slower than the
 * machine a test is written on and PR CI runs few Windows tests, so such a test passes until it is on a train.
 *
 * The limit is the one vitest gave the test (`task.timeout`), so one inherited from a `describe` or set for the file
 * by `vi.setConfig` counts, and one written as the default does not. The gate and Windows use vitest's
 * duration, including `beforeEach` and `afterEach`. Coverage times the body and hooks separately.
 *
 * Windows shards write both lists to `NEAR_LIMIT_OUT` for one sorted report. With `NEAR_LIMIT_SUMMARY` set it also
 * appends tests near their limit. Coverage shards include individual hooks, starting at half the
 * actual timeout. Windows keeps its own thresholds. The summary never changes the run's verdict.
 */
import { appendFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A test over this many milliseconds here needs a limit of its own: a Windows runner is several times
 * slower, so 1.5 s here is close to vitest's default 5 s there.
 */
export const SLOW_MS = 1500;

/**
 * The share of the limit it was given from which a test fails the gate. Over the 801 tests of 2 s or more in the two
 * trains of 2026-12-26, Windows took 1.1 times Linux's time at the median, 1.8 at the 95th percentile and 2.4 at the
 * 99th: a test under half its limit passes there but for the rare run past twice Linux's time. No test on `main` was at the line in Linux CI (the nearest: 49 %).
 */
export const OWN_LIMIT_SHARE = 0.5;

/** The share of its own limit from which the nightly Windows run names a test. */
export const NEAR_LIMIT = 0.7;
export const COVERAGE_SHARE = 0.5;

/** On the default limit, the time from which the nightly's Windows leg names a test: half of vitest's 5 s. */
export const DEFAULT_LIMIT_MS = 2500;

/** The job summary's line on `rows` (`{ file, test, ms }`): tests on the default limit past {@link DEFAULT_LIMIT_MS}. */
export function defaultLimitReport(rows) {
  const list = [...rows].sort((a, b) => b.ms - a.ms);
  const names = list.map((r) => `\`${r.file} > ${r.test.replaceAll("`", "'")}\` (${(r.ms / 1000).toFixed(1)} s)`);
  return `On the default limit and over ${DEFAULT_LIMIT_MS / 1000} s: ${rows.length}${rows.length > 0 ? `. ${names.join("; ")}` : ""}\n\n`;
}

/** The job summary's list of `rows` (`{ file, test, ms, limit }`), nearest to its limit first. */
export function nearLimitReport(rows, coverage = false) {
  const share = (r) => Math.round((100 * r.ms) / r.limit);
  const list = rows.map((r) => ({ ...r, share: share(r) })).sort((a, b) => b.share - a.share);
  const title = coverage ? "Tests and hooks" : "Tests";
  const percent = (coverage ? COVERAGE_SHARE : NEAR_LIMIT) * 100;
  const heading = `### ${title} at ${percent} % or more of their own limit: ${rows.length}\n\n`;
  // Actions accepts 1 MiB per step. Reserve space for the heading and an explicit overflow count.
  const lines = [];
  let left = 1024 * 1024 - 256;
  for (const r of list) {
    const label = `${r.file} > ${r.test}`.replaceAll("`", "'").replaceAll(/[\r\n]/g, " ");
    const line = `- ${r.share} % of ${r.limit / 1000} s: \`${label}\`\n`;
    left -= Buffer.byteLength(line);
    if (coverage && left < 0) {
      lines.push(`… ${list.length - lines.length} more beyond the step summary limit.\n`);
      break;
    }
    lines.push(line);
  }
  return `${heading}${lines.join("")}\n`;
}

/** What the gate says about `rows` (`{ file, test, ms }`, and `limit` for one near its own), or undefined for none. */
export function slowTestsReport(rows) {
  const secs = (ms) => (ms / 1000).toFixed(1);
  const list = (some, more) => some.map((r) => `    - ${r.file} > ${r.test} (${secs(r.ms)} s${more(r)})`).join("\n");
  const byDefault = rows.filter((r) => r.limit === undefined);
  const own = rows.filter((r) => r.limit !== undefined);
  const said = [];
  if (byDefault.length > 0)
    said.push(
      `over ${SLOW_MS / 1000} s here under vitest's default limit, which a Windows runner, several times slower, goes past:\n` +
        list(byDefault, () => "") +
        '\n    Give each its own limit, `it("…", { timeout: 60_000 }, () => …)`, or make it do less. The global ' +
        "`testTimeout` is not raised (docs/testing.md).",
    );
  if (own.length > 0)
    said.push(
      `${OWN_LIMIT_SHARE * 100} % or more of the test's own limit used here, and a Windows runner can take twice as long:\n` +
        list(own, (r) => ` of its ${r.limit / 1000} s limit, ${Math.floor((100 * r.ms) / r.limit)} %`) +
        "\n    First make each do less: a smaller plan, fewer cases, or one test split into several. Raise a limit only when " +
        "the work cannot shrink, to 120 s at most (.claude/rules/tests.md).",
    );
  return said.length > 0 ? said.join("\n    Also ") : undefined;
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
  coverage = false;

  onInit(ctx) {
    // Without it `check:quick` cannot tell a run cmd.exe refused from one that stopped halfway (card TR62).
    if (process.env.SLOW_TESTS_OUT) leave("SLOW_TESTS_OUT", (path) => writeFileSync(`${path}.started`, ""));
    this.root = ctx.config.root;
    this.limit = ctx.config.testTimeout;
    this.coverage = Boolean(ctx.config.coverage?.enabled && process.env.NEAR_LIMIT_SUMMARY);
    if (this.coverage) {
      // Only summary-producing coverage workers need hook timings. Vitest batches the reporter's
      // hook events, so a synchronous hook's start and end may reach this process together.
      for (const project of ctx.projects ?? [])
        project.config.runner ??= fileURLToPath(new URL("./coverage-hooks.mjs", import.meta.url));
    }
  }

  onFinished(files = []) {
    const rows = [];
    const near = [];
    const byDefault = [];
    for (const f of files) {
      const file = relative(this.root, f.filepath).replaceAll("\\", "/");
      const visit = (task, names) => {
        if (this.coverage) {
          for (const { name, ms, limit } of task.meta?.nearHooks ?? [])
            near.push({ file, test: [...names, name].join(" > "), ms, limit });
        }
        if (task === f || task.type === "suite") for (const t of task.tasks) visit(t, [...names, t.name]);
        else {
          const row = { file, test: names.join(" > "), ms: task.result?.duration ?? 0 };
          // 0 and Infinity are "no limit at all", which is a written one.
          if (task.timeout > 0 && task.timeout !== this.limit && row.ms >= task.timeout * OWN_LIMIT_SHARE)
            rows.push({ ...row, limit: task.timeout });
          else if (task.timeout > 0 && task.timeout <= this.limit && row.ms > SLOW_MS) rows.push(row);
          if (task.timeout === this.limit && row.ms > DEFAULT_LIMIT_MS) byDefault.push(row);
          const ms = this.coverage ? (task.meta?.bodyMs ?? row.ms) : row.ms;
          if (ms >= task.timeout * (this.coverage ? COVERAGE_SHARE : NEAR_LIMIT) && task.timeout > 0)
            near.push({ ...row, ms, limit: task.timeout });
        }
      };
      visit(f, []);
    }
    leave("NEAR_LIMIT_OUT", (path) => writeFileSync(path, JSON.stringify({ near, byDefault })));
    leave("SLOW_TESTS_OUT", (path) => writeFileSync(path, JSON.stringify(rows)));
    leave("NEAR_LIMIT_SUMMARY", (path) => appendFileSync(path, nearLimitReport(near, this.coverage)));
    // Not for the coverage shards, whose `--testTimeout` is another limit.
    if (!this.coverage && this.limit <= 5000)
      leave("NEAR_LIMIT_SUMMARY", (path) => appendFileSync(path, defaultLimitReport(byDefault)));
  }
}
