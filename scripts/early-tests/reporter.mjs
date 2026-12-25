/**
 * The vitest reporter `scripts/early-tests.mjs` reads: every failed test with its whole diff, as JSON at
 * `$EARLY_TESTS_OUT`. Vitest's own JSON report shortens a list to `[ …(6) ]` and drops the diff, so the lines a
 * guard found would be lost.
 *
 * `{ failures, unloaded, errors, seen }`: a failed hook is a failure too (vitest keeps it on the suite or the file and
 * marks the tests skipped), `unloaded` the files that never collected, `errors` those outside every test (a worker that
 * died), `seen` the files that reported, so one that never started is missed.
 */
import { writeFileSync } from "node:fs";
import { relative } from "node:path";
import { stripVTControlCharacters } from "node:util";

const plain = (s) => stripVTControlCharacters(String(s ?? ""));

export default class EarlyTestsReporter {
  root = process.cwd();

  onInit(ctx) {
    this.root = ctx.config.root;
  }

  onFinished(files = [], unhandled = []) {
    const failures = [];
    const unloaded = [];
    const seen = [];
    for (const f of files) {
      const file = relative(this.root, f.filepath).replaceAll("\\", "/");
      const own = (task, names) => {
        const errors = task.result?.state === "fail" ? (task.result.errors ?? []) : [];
        for (const e of errors)
          failures.push({ file, test: names.join(" > "), message: plain(e.message), diff: plain(e.diff) });
      };
      const visit = (task, names) => {
        if (task.type === "suite") for (const t of task.tasks) visit(t, [...names, t.name]);
        own(task, task.type === "suite" ? [...names, "(a hook)"] : names);
      };
      for (const t of f.tasks) visit(t, [t.name]);
      if (f.tasks.length > 0) own(f, ["(a hook of the file)"]);
      // The file's own error, and no test: it never collected.
      else if (f.result?.state === "fail")
        unloaded.push({ file, message: plain(f.result.errors?.[0]?.message).split("\n")[0] });
      // A worker that died leaves its file queued or running.
      if (!["run", "queued", undefined].includes(f.result?.state) || f.mode === "skip") seen.push(file);
    }
    const errors = unhandled.map((e) => plain(e?.message ?? e).split("\n")[0]);
    writeFileSync(process.env.EARLY_TESTS_OUT, JSON.stringify({ failures, unloaded, errors, seen }));
  }
}
