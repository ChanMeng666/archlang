/** Recover the first differing output line only for rows that moved. The original run alone decides the verdict. */
import { isUtf8 } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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

type Replay = (root: string, files: string[], store: string, failures: Map<string, string>) => Promise<void>;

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
  execFileSync("tar", ["-xf", tar, "-C", tree], opts);
  const modules = join(root, "node_modules");
  if (existsSync(modules)) symlinkSync(modules, join(tree, "node_modules"), "junction");
  return tree;
}

// The shim accepts any string opposite a pin. Never treat an assertion's arbitrary string as a path.
const isDigest = (s: string) => /^[0-9a-f]{64}$/.test(s);
interface Capture {
  store: string;
  failures: Map<string, string>;
}

function payload({ store, failures }: Capture, file: string, hex: string, side: string): Buffer {
  if (!isDigest(hex)) throw new Error(`${side} value is not a SHA-256 digest`);
  const path = join(store, `${hex}.gz`);
  if (!existsSync(path)) {
    const why = failures.get(file) ?? `did not produce ${hex.slice(0, 12)}`;
    throw new Error(`${side} replay ${why}`);
  }
  const bytes = gunzipSync(readFileSync(path));
  if (createHash("sha256").update(bytes).digest().toString("hex") !== hex) {
    throw new Error(`${side} output did not match its digest`);
  }
  return bytes;
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 180);

/** Re-run each affected file once per side, in fresh workers. Pair by the two actual hashes, never by
 * test order or name. A stale pin, a renamed file or a failed replay cannot hide the original movement. */
export async function explainMoves<T extends Move>(
  rows: T[],
  root: string,
  base: string,
  replay: Replay,
): Promise<(T & { difference: Difference })[]> {
  if (rows.length === 0) return [];
  let dir: string | undefined;
  let step = "old output";
  try {
    const scratch = mkdtempSync(join(tmpdir(), "digest-preview-"));
    dir = scratch;
    const old = archive(root, base, scratch);
    const files = [...new Set(rows.map((m) => m.file))];
    const capture = async (tree: string, side: string, wanted: string[]) => {
      const store = join(scratch, side);
      mkdirSync(store);
      writeFileSync(join(store, "wanted.json"), JSON.stringify([...new Set(wanted.filter(isDigest))]));
      const failures = new Map<string, string>();
      const present: string[] = [];
      for (const file of files) {
        if (existsSync(join(tree, file))) present.push(file);
        else failures.set(file, "has no such test file");
      }
      if (present.length) await replay(tree, present, store, failures);
      return { store, failures };
    };
    step = "old output replay failed";
    const before = await capture(
      old,
      "old",
      rows.map((m) => m.pinned),
    );
    step = "new output replay failed";
    const after = await capture(
      root,
      "new",
      rows.map((m) => m.now),
    );
    const pairs = new Map<string, Difference>();
    return rows.map((m) => {
      const key = `${m.pinned} ${m.now}`;
      let difference = pairs.get(key);
      if (!difference) {
        try {
          difference = firstDifference(payload(before, m.file, m.pinned, "old"), payload(after, m.file, m.now, "new"));
          pairs.set(key, difference);
        } catch (e) {
          difference = { unavailable: reason(e) };
        }
      }
      return { ...m, difference };
    });
  } catch (e) {
    return rows.map((m) => ({ ...m, difference: { unavailable: `${step}: ${reason(e)}` } }));
  } finally {
    if (dir) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        console.error(`digest:preview: could not remove the temporary replay directory ${dir}`);
      }
    }
  }
}
