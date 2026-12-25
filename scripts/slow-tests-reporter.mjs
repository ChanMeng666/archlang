/**
 * The vitest reporter `npm run check:quick` runs beside the default one: every test that took over {@link SLOW_MS}
 * under vitest's default limit, as JSON at `$SLOW_TESTS_OUT` (card RM9.591). A Windows runner is several times slower
 * than the machine a test is written on and PR CI runs few Windows tests, so such a test passes until it is on `main`.
 *
 * The limit is the one vitest gave the test (`task.timeout`), so one inherited from a `describe` or set for the file
 * by `vi.setConfig` counts, and one written as the default does not. The time is vitest's own for the test, its
 * `beforeEach` and `afterEach` hooks included.
 */
import { writeFileSync } from "node:fs";
import { relative } from "node:path";

/**
 * A test over this many milliseconds here needs a limit of its own: a Windows runner is several times
 * slower, so 1.5 s here is close to vitest's default 5 s there.
 */
export const SLOW_MS = 1500;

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

export default class SlowTestsReporter {
  root = process.cwd();
  limit = 5000;

  onInit(ctx) {
    this.root = ctx.config.root;
    this.limit = ctx.config.testTimeout;
  }

  onFinished(files = []) {
    const rows = [];
    for (const f of files) {
      const file = relative(this.root, f.filepath).replaceAll("\\", "/");
      const visit = (task, names) => {
        if (task.type === "suite") for (const t of task.tasks) visit(t, [...names, t.name]);
        // 0 and Infinity are "no limit at all", which is a written one.
        else if (task.timeout > 0 && task.timeout <= this.limit && task.result?.duration > SLOW_MS)
          rows.push({ file, test: names.join(" > "), ms: task.result.duration });
      };
      for (const t of f.tasks) visit(t, [t.name]);
    }
    writeFileSync(process.env.SLOW_TESTS_OUT, JSON.stringify(rows));
  }
}
