/** Recover the first differing output line only for rows that moved. The original run alone decides the verdict. */
import { isUtf8 } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

type Difference = { line: number; old: string | null; new: string | null } | { unavailable: string };

/** Keep the terminator (a missing final LF counts), distinguish EOF from a blank line and centre long
 * JSON lines on the changed byte. Binary data is shown as hex rather than lossy replacement characters. */
export function firstDifference(before: Buffer, after: Buffer): Difference {
  let line = 1;
  let start = 0;
  let at = 0;
  while (at < before.length && before[at] === after[at]) {
    if (before[at] === 10) {
      line++;
      start = at + 1;
    }
    at++;
  }
  if (at === before.length && at === after.length) return { unavailable: "identical outputs" };
  const lineEnd = (bytes: Buffer) => {
    const lf = bytes.indexOf(10, at);
    return lf < 0 ? bytes.length : lf + 1;
  };
  const oldEnd = lineEnd(before);
  const newEnd = lineEnd(after);
  // Align both windows. Separate tail crops can make one more copy of a repeated byte invisible.
  const window = 224;
  const long = Math.max(oldEnd, newEnd) - start > window;
  let lo = long ? Math.max(start, at - 96) : start;
  const high = lo + window;
  // A cut inside a UTF-8 character would make ordinary text look binary. Back up at most three bytes.
  const continuation = (byte: number) => (byte & 0xc0) === 0x80;
  const left = Math.max(start, lo - 3);
  while (lo > left && continuation(before[lo]!)) lo--;
  const excerpt = (bytes: Buffer, end: number) => {
    if (start === bytes.length) return null;
    let hi = Math.min(end, high);
    while (hi < end && hi < high + 3 && continuation(bytes[hi]!)) hi++;
    const part = bytes.subarray(lo, hi);
    const value = isUtf8(part) ? part.toString() : `hex ${part.toString("hex")}`;
    return (lo > start ? "…" : "") + value + (hi < end ? "…" : "");
  };
  return { line, old: excerpt(before, oldEnd), new: excerpt(after, newEnd) };
}

export function displayDifference(d: Difference): string {
  if ("unavailable" in d) return `first difference unavailable: ${d.unavailable}`;
  const show = (s: string | null) => (s === null ? "<EOF>" : JSON.stringify(s));
  return `first difference at line ${d.line}\n      old ${show(d.old)}\n      new ${show(d.new)}`;
}

interface Move {
  file: string;
  pinned: string;
  now: string;
}

interface ReplayOptions<T> {
  jobs: number;
  replay: (root: string, file: string, store: string, signal: AbortSignal) => Promise<string | undefined>;
  onDifference?: (row: T, difference: Difference) => void;
  timeoutMs?: number;
}

/** The same merge base as the text-only proof, even for --all and --only. No checkout or index changes. */
function archive(root: string, base: string, dir: string): string {
  const opts = { cwd: root, stdio: "pipe", encoding: "utf8", timeout: 60_000 } as const;
  const git = (...args: string[]) => execFileSync("git", args, opts).trim();
  let sha: string;
  try {
    if (git("rev-parse", "--show-prefix")) throw new Error();
    sha = git("merge-base", "--", "HEAD", base);
  } catch {
    throw new Error(`no merge base with ${base} in this checkout`);
  }
  const tar = join(dir, "base.tar");
  const tree = join(dir, "base");
  mkdirSync(tree);
  git("archive", "--format=tar", `--output=${tar}`, sha);
  // GNU tar treats the drive letter of an absolute Windows archive name as a remote host.
  execFileSync("tar", ["-xf", "base.tar", "-C", "base"], { ...opts, cwd: dir });
  return tree;
}

// The shim accepts any string opposite a pin. Never treat an assertion's arbitrary string as a path.
const isDigest = (s: string) => /^[0-9a-f]{64}$/.test(s);
interface Capture {
  store: string;
  failure: string | undefined;
}

function payload({ store, failure }: Capture, hex: string, side: string): Buffer {
  if (!isDigest(hex)) throw new Error(`${side} value is not a SHA-256 digest`);
  const path = join(store, `${hex}.gz`);
  if (!existsSync(path)) {
    const why = failure ?? `did not produce ${hex.slice(0, 12)}`;
    throw new Error(`${side} replay ${why}`);
  }
  const bytes = gunzipSync(readFileSync(path));
  if (createHash("sha256").update(bytes).digest().toString("hex") !== hex) {
    throw new Error(`${side} output did not match its digest`);
  }
  return bytes;
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 180);

/** Re-run each affected file once per side. Report completed files immediately but keep JSON in
 * declaration order. Neither a failed replay nor a timeout changes the original verdict. */
export async function explainMoves<T extends Move>(
  rows: T[],
  root: string,
  base: string,
  { jobs, replay, onDifference, timeoutMs = 120_000 }: ReplayOptions<T>,
): Promise<(T & { difference: Difference })[]> {
  if (rows.length === 0) return [];
  const byFile = new Map<string, T[]>();
  for (const row of rows) {
    const group = byFile.get(row.file) ?? [];
    group.push(row);
    byFile.set(row.file, group);
  }
  const differences = new Map<T, Difference>();
  const report = (row: T, difference: Difference) => {
    differences.set(row, difference);
    onDifference?.(row, difference);
  };

  // Wait for workers to close before unlinking the junction, including on Ctrl+C.
  const active = new Set<AbortController>();
  let interrupted = 0;
  const stop = (signal: NodeJS.Signals) => {
    interrupted = signal === "SIGINT" ? 130 : 143;
    for (const worker of active) worker.abort();
  };
  let dir: string | undefined;
  let junction: string | undefined;
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    const scratch = mkdtempSync(join(tmpdir(), "digest-preview-"));
    dir = scratch;
    const old = archive(root, base, scratch);
    const modules = join(root, "node_modules");
    if (existsSync(modules)) {
      const link = join(old, "node_modules");
      symlinkSync(modules, link, "junction");
      junction = link;
    }

    const capture = async (tree: string, file: string, side: string, wanted: string[]): Promise<Capture> => {
      if (!existsSync(join(tree, file))) throw new Error(`${side} replay has no such test file`);
      const store = mkdtempSync(join(scratch, side));
      writeFileSync(join(store, "wanted.json"), JSON.stringify([...new Set(wanted.filter(isDigest))]));
      const worker = new AbortController();
      active.add(worker);
      const timer = setTimeout(() => worker.abort(), timeoutMs);
      let failure: string | undefined;
      try {
        failure = await replay(tree, file, store, worker.signal);
      } catch (e) {
        if (!worker.signal.aborted) throw new Error(`${side} replay failed: ${reason(e)}`);
      } finally {
        clearTimeout(timer);
        active.delete(worker);
      }
      if (worker.signal.aborted) throw new Error(`${side} replay timed out after ${timeoutMs} ms`);
      return { store, failure };
    };

    // Each job takes the next file as soon as it finishes a pair. A stuck file costs one timeout
    // on that side and cannot discard the other files' results.
    const pending = byFile.entries();
    const run = async () => {
      for (const [file, group] of pending) {
        if (interrupted) return;
        let before: Capture;
        let after: Capture;
        try {
          before = await capture(
            old,
            file,
            "old",
            group.map((m) => m.pinned),
          );
          after = await capture(
            root,
            file,
            "new",
            group.map((m) => m.now),
          );
        } catch (e) {
          if (interrupted) return;
          for (const row of group) report(row, { unavailable: reason(e) });
          continue;
        }
        const pairs = new Map<string, Difference>();
        for (const row of group) {
          const key = `${row.pinned} ${row.now}`;
          let difference = pairs.get(key);
          if (!difference) {
            try {
              difference = firstDifference(payload(before, row.pinned, "old"), payload(after, row.now, "new"));
            } catch (e) {
              difference = { unavailable: reason(e) };
            }
            pairs.set(key, difference);
          }
          report(row, difference);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(jobs, byFile.size) }, run));
  } catch (e) {
    for (const row of rows) report(row, { unavailable: `old output: ${reason(e)}` });
  } finally {
    try {
      if (junction) unlinkSync(junction);
      if (dir) rmSync(dir, { recursive: true, force: true });
    } catch {
      console.error(`digest:preview: could not remove the temporary replay directory ${dir}`);
    }
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
  if (interrupted) process.exit(interrupted);
  return rows.map((row) => ({ ...row, difference: differences.get(row)! }));
}
