/**
 * Duration-balanced `vitest --shard=N/M`.
 *
 * Why: vitest's default sharding assigns files by a hash of their path, blind to how long they
 * take. With the three slowest files (`finish`, `net-area`, `finish-furnish`) hashed into one
 * shard, that shard held 19 % of the suite's time against 14-17 % for the others and set CI's
 * wall clock (9.3 min vs 5.5 min). Here the files are assigned longest-processing-time first to
 * the currently lightest shard, using the platform's CI table (seconds per file).
 *
 * `test/durations-reporter.ts` includes importing and collecting the file in its worker cost.
 * The Windows and Node 18 tables were rebuilt from CI job logs, imports included (test/.durations.README.md).
 * The default table used to come from vitest's JSON report, whose per-file
 * span is test time only: one shard then collected for 300 s against 57-83 s for the others while
 * the table called them equal. Every file also costs FILE_OVERHEAD_S on top, for what no per-file
 * field records (starting its worker process; on CI at most about 0.2 s a file, a shard's wall times
 * its three workers less its recorded seconds). It was added when ~126 files recorded 0 s, moved no
 * load and all landed in one shard (TP6: 284 files to the others' 160, about twice as long). On a
 * collect-inclusive table any value from 0 to 2 gives the same shard loads within 2 s, so it stays 2.
 *
 * Stability: the files the table holds go first, through the LPT pass over those files only; the
 * files it lacks follow in path order, each at the table's median cost onto the then-lightest shard.
 * So adding, removing or renaming a file the table lacks never moves a file the table holds; it may
 * move other files the table lacks (those after it in path order). A table refresh, or deleting a
 * recorded file, may reshuffle the recorded files, as any rebalance does.
 *
 * A stale or missing entry costs balance, never correctness: every file still lands in exactly
 * one shard, deterministically (files are sorted by path first, ties go to the lowest shard).
 *
 * Start order: under `--shard`, `sort()` starts a shard's files longest recorded first (a file the
 * table lacks at its median, ties by path). vitest's default, with no result cache as on CI, starts
 * the largest source file first, so a small file that takes long starts last and sets the shard's
 * wall: `no-duplicate-helpers` (113 lines, 163 s of collect) finished 86 s after every other file of
 * its shard. Without `--shard`, `sort()` stays vitest's default (failed and slow files first, from
 * its cache).
 */
import { readFileSync } from "node:fs";
import { basename, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { BaseSequencer, type Vitest } from "vitest/node";

export type Durations = Record<string, number>;

/** Seconds every file costs beyond its recorded time (starting its worker process). */
export const FILE_OVERHEAD_S = 2;

const usable = (s: unknown): s is number => typeof s === "number" && Number.isFinite(s) && s >= 0;

/** The recorded seconds of `p`, or undefined when the table has no usable entry for it. */
function recorded(durations: Durations, p: string): number | undefined {
  const s = Object.hasOwn(durations, p) ? durations[p] : undefined;
  return usable(s) ? s : undefined;
}

/** The balancing cost of a file the table holds. */
export function fileCost(seconds: number): number {
  return seconds + FILE_OVERHEAD_S;
}

/** The median of the table's usable entries (0 for an empty table): what a file it lacks counts as. */
export function medianOf(durations: Durations): number {
  const v = Object.values(durations)
    .filter(usable)
    .sort((a, b) => a - b);
  if (v.length === 0) return 0;
  const m = v.length >> 1;
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

/** The balancing cost of `p`: its recorded seconds, or the table's median, plus FILE_OVERHEAD_S. */
function costOf(durations: Durations, p: string, median: number): number {
  return fileCost(recorded(durations, p) ?? median);
}

/** The shards (index 0..count-1) as lists of paths relative to the repo root. */
export function assignShards(paths: string[], durations: Durations, count: number): string[][] {
  const shards: string[][] = Array.from({ length: count }, () => []);
  const load: number[] = new Array(count).fill(0);
  const median = medianOf(durations);
  const put = (p: string) => {
    let k = 0;
    for (let i = 1; i < count; i++) if (load[i]! < load[k]!) k = i;
    shards[k]!.push(p);
    load[k]! += costOf(durations, p, median);
  };
  const byPath = [...new Set(paths)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const known = byPath.filter((p) => recorded(durations, p) !== undefined);
  // Stable sort: equal costs keep their path order.
  for (const p of known.sort((a, b) => recorded(durations, b)! - recorded(durations, a)!)) put(p);
  // Second pass: the files the table lacks, in path order, at its median.
  for (const p of byPath) if (recorded(durations, p) === undefined) put(p);
  return shards;
}

/** The estimated cost of each shard, every file counted as `assignShards` counts it. */
export function shardCosts(shards: string[][], durations: Durations): number[] {
  const median = medianOf(durations);
  return shards.map((s) => s.reduce((sum, p) => sum + costOf(durations, p, median), 0));
}

/** The order a shard starts `paths` in: longest recorded first (a file the table lacks at its median), ties by path. */
export function startOrder(paths: string[], durations: Durations): string[] {
  const median = medianOf(durations);
  const secs = (p: string) => recorded(durations, p) ?? median;
  return [...new Set(paths)].sort((a, b) => secs(b) - secs(a) || (a < b ? -1 : a > b ? 1 : 0));
}

function readTable(file: string | URL): Durations | undefined {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    const table = JSON.parse(text);
    if (table && typeof table === "object" && !Array.isArray(table) && Object.values(table).some(usable)) return table;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  return undefined;
}

export function readDurations(
  file: string | URL,
  fallback?: string | URL,
  shard?: { index: number; count: number },
): Durations {
  const table = readTable(file);
  if (!table && fallback !== undefined) return readDurations(fallback, undefined, shard);
  if (shard) {
    const name = table ? basename(typeof file === "string" ? file : fileURLToPath(file)) : "no timing table";
    console.log(`Shard ${shard.index}/${shard.count} uses ${name} (${Object.keys(table ?? {}).length} rows)`);
  }
  return table ?? {};
}

const CI_TIMINGS = new URL("./.ci.durations.json", import.meta.url);

type Specs = Awaited<ReturnType<BaseSequencer["shard"]>>;

/** A spec's path relative to the repo root, with `/`: the table's key. */
const relOf = (root: string) => (f: Specs[number]) => relative(root, f.moduleId).replace(/\\/g, "/");

export default class DurationSequencer extends BaseSequencer {
  private readonly durations: Durations = {};

  // Shards read independently. A local I/O failure must stop this shard or its partition may
  // disagree with the others. Reuse the selected table for both assignment and start order.
  constructor(ctx: Vitest, platform = process.platform, node = process.versions.node) {
    super(ctx);
    const { shard } = ctx.config;
    if (!shard) return;
    const suffix = platform === "win32" ? "windows" : node.startsWith("18.") ? "node18" : undefined;
    this.durations = suffix
      ? readDurations(new URL(`./.ci.durations.${suffix}.json`, import.meta.url), CI_TIMINGS, shard)
      : readDurations(CI_TIMINGS, undefined, shard);
  }

  override async shard(files: Specs) {
    const { root, shard } = this.ctx.config;
    if (!shard) return files;
    const rel = relOf(root);
    const mine = new Set(assignShards(files.map(rel), this.durations, shard.count)[shard.index - 1]);
    return files.filter((f) => mine.has(rel(f)));
  }

  override async sort(files: Specs) {
    const { root, shard } = this.ctx.config;
    if (!shard) return super.sort(files);
    const rel = relOf(root);
    const rank = new Map(startOrder(files.map(rel), this.durations).map((p, i) => [p, i] as const));
    return [...files].sort((a, b) => rank.get(rel(a))! - rank.get(rel(b))!);
  }
}
