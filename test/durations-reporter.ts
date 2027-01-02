/**
 * A vitest reporter that writes `{file: seconds}`, the table `test/sequencer.ts` balances by, with
 * each file's whole cost in its worker rather than only its tests' time.
 *
 * Why: vitest's JSON report spans a file from its first test's start to its last test's end
 * (`testResults[].startTime/endTime`), which leaves out importing the file and running its describe
 * callbacks. CI shards paid that collect time unseen: one shard collected for 300 s against 57-83 s
 * for the others while the table called them equal.
 *
 * A file's seconds are the sum of the per-file fields vitest records on its `RunnerTestFile`:
 * `prepareDuration` (the worker's test harness) and `environmentLoad`, set when the file is
 * collected; `setupDuration` (the setup files) and `collectDuration` (importing the file and its
 * dependencies, and running its suite callbacks), set by the runner's `collectTests`; and
 * `result.duration` (the file's suites, tests and hooks). A file that never finished collecting
 * (an import error) has no `collectDuration` and gets no row, so the sequencer counts it at the
 * table's median.
 *
 * Use: `TEST_DURATIONS_OUT=<out.json> npx vitest run --reporter=default --reporter=./test/durations-reporter.ts`
 * (default output `test-durations.json`). Under `--shard` it writes the shard's files only; merge
 * the shards' maps with `scripts/gen-test-durations.mjs` (`test/.durations.README.md`).
 *
 * On Node 18 and 20 it also says, for each test that timed out, what Node 22 is recorded to take for the whole file
 * (card TR59). A change once ran twenty times slower on those two alone, and the shard showed only a 30 s timeout,
 * which reads like a busy runner. The line goes to the job summary and to an annotation; it never changes the verdict.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import type { RunnerTestFile } from "vitest";
import type { Vitest } from "vitest/node";
import type { Reporter } from "vitest/reporters";
import type { Durations } from "./sequencer.js";

/** The fields of a file task this reporter reads (all milliseconds). */
export type FileTiming = Pick<
  RunnerTestFile,
  "filepath" | "prepareDuration" | "environmentLoad" | "setupDuration" | "collectDuration"
> & { local?: boolean; result?: { duration?: number } };

const ms = (v: number | undefined): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** A file's seconds in its worker, or undefined when it never finished collecting. */
export function fileSeconds(f: FileTiming): number | undefined {
  if (f.local || typeof f.collectDuration !== "number" || !Number.isFinite(f.collectDuration)) return undefined;
  const total =
    ms(f.prepareDuration) +
    ms(f.environmentLoad) +
    ms(f.setupDuration) +
    ms(f.collectDuration) +
    ms(f.result?.duration);
  return Math.round(total / 100) / 10;
}

/** `{file: seconds}` keyed by the path relative to `root` with `/` separators, sorted by path. */
export function durationsOf(files: readonly FileTiming[], root: string): Durations {
  const rows: [string, number][] = [];
  for (const f of files) {
    const s = fileSeconds(f);
    if (s !== undefined) rows.push([relative(root, f.filepath).replace(/\\/g, "/"), s]);
  }
  return Object.fromEntries(rows.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** The newest Node whose times `test/.ci.durations.json` holds. */
const RECORDED_NODE = 22;
/** From this many times Node 22's recorded time, a timeout is the old Node's and not a busy runner's. */
export const OLD_NODE_FACTOR = 3;

/** The fields of a task the timeout report reads. */
type TimedTask = {
  name: string;
  tasks?: TimedTask[];
  result?: { duration?: number; errors?: { message?: string }[] };
};

/**
 * One line per test or hook that timed out on a Node older than {@link RECORDED_NODE}, against `recorded`, the seconds
 * each whole file takes there. The file's time is the most its test can have taken, so the factor is a lower bound.
 */
export function oldNodeTimeouts(
  files: readonly (TimedTask & { filepath: string })[],
  root: string,
  recorded: Durations,
  version: string,
): string[] {
  const major = Number(version.replace(/^v/, "").split(".")[0]);
  if (!(major < RECORDED_NODE)) return [];
  const lines: string[] = [];
  for (const f of files) {
    const file = relative(root, f.filepath).replace(/\\/g, "/");
    const visit = (task: TimedTask, names: string[]): void => {
      for (const { message } of task.result?.errors ?? []) {
        const limit = /\btimed out in (\d+)ms/.exec(message ?? "")?.[1];
        if (limit === undefined) continue;
        // A synchronous test is stopped only when it returns, so it can be far past its limit.
        const secs = Math.max(Number(limit), task.result?.duration ?? 0) / 1000;
        const there = Object.hasOwn(recorded, file) ? recorded[file]! : undefined;
        const factor = there === undefined ? 0 : secs / Math.max(there, 0.1);
        const against =
          there === undefined
            ? `No Node ${RECORDED_NODE} time is recorded for this file; compare the Node ${RECORDED_NODE} shards of this run.`
            : `Node ${RECORDED_NODE} is recorded at ${there} s for the whole file. ` +
              (factor >= OLD_NODE_FACTOR
                ? `At least ${Math.floor(factor)} times slower: likely code that Node ${major} runs slowly, not a flaky runner.`
                : `That is not far off, so a busy runner can explain it.`);
        lines.push(`${[file, ...names].join(" > ")}: over ${secs.toFixed(1)} s on Node ${major}. ${against}`);
        break;
      }
      for (const t of task.tasks ?? []) visit(t, [...names, t.name]);
    };
    visit(f, []);
  }
  return lines;
}

/** Say `lines` in the job summary and as annotations. A failed write only says why: the shard's verdict stands. */
function sayTimeouts(lines: string[]): void {
  if (lines.length === 0) return;
  const plain = lines.map((l) => l.replace(/[\r\n]+/g, " "));
  for (const l of plain) console.log(`::warning title=Timed out on an old Node::${l.replaceAll("%", "%25")}`);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (!summary) return;
  try {
    appendFileSync(summary, `### Timed out on an old Node\n\n${plain.map((l) => `- ${l}\n`).join("")}\n`);
  } catch (e) {
    console.log(`durations-reporter: the job summary was not written: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const ciTable = (): Durations => {
  try {
    return JSON.parse(readFileSync(new URL("./.ci.durations.json", import.meta.url), "utf8")) as Durations;
  } catch {
    return {};
  }
};

export default class DurationsReporter implements Reporter {
  private root = process.cwd();

  onInit(ctx: Vitest): void {
    this.root = ctx.config.root;
  }

  onFinished(files: RunnerTestFile[] = []): void {
    const out = process.env.TEST_DURATIONS_OUT || "test-durations.json";
    const table = durationsOf(files, this.root);
    writeFileSync(out, `${JSON.stringify(table, null, 2)}\n`);
    console.log(`test durations: ${Object.keys(table).length} files -> ${out}`);
    sayTimeouts(oldNodeTimeouts(files, this.root, ciTable(), process.version));
  }
}
