/**
 * The vitest reporter `scripts/early-tests.mjs` reads: every failed test with its whole diff, as JSON at
 * `$EARLY_TESTS_OUT`. Vitest's own JSON report shortens a list to `[ …(6) ]` and drops the diff, so the lines a
 * guard found would be lost.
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

  onFinished(files = []) {
    const failures = [];
    const unloaded = [];
    for (const f of files) {
      const file = relative(this.root, f.filepath).replaceAll("\\", "/");
      const visit = (task, names) => {
        if (task.type === "suite") for (const t of task.tasks) visit(t, [...names, task.name]);
        else if (task.result?.state === "fail")
          for (const e of task.result.errors ?? [])
            failures.push({
              file,
              test: [...names, task.name].join(" > "),
              message: plain(e.message),
              diff: plain(e.diff),
            });
      };
      for (const t of f.tasks) visit(t, []);
      // The file's own error: it never collected.
      if (f.tasks.length === 0 && f.result?.state === "fail")
        unloaded.push({ file, message: plain(f.result.errors?.[0]?.message).split("\n")[0] });
    }
    writeFileSync(process.env.EARLY_TESTS_OUT, JSON.stringify({ failures, unloaded }));
  }
}
