/**
 * The write-back revision guard, `--expected-hash <sha256>` (card CR5).
 *
 * `fix`, `finish`, `transform`, `repair -o`, `fmt --write`, `reroll --write` and `md --in-place`
 * can rewrite the input file. Two agents editing one file in parallel can then overwrite each other:
 * the second rewrite is computed from bytes the first has already replaced. The guard is the
 * optimistic-concurrency check an edit API makes with a revision id:
 *
 *  - every one of these commands reports `source_hash`, the SHA-256 (lowercase hex) of the exact
 *    bytes it read, and after a file write `written_hash`, the SHA-256 of the bytes it wrote, in
 *    its `--json` result, so a caller can chain calls without hashing anything itself. A result
 *    that carries the rewritten text (`source` of `finish`/`repair`, `formatted` of `fmt`, and the
 *    text `fix`'s `diff` produces) also reports `output_hash`, the SHA-256 of that text's UTF-8:
 *    the revision the file has once the caller writes it there (equal to `written_hash` when the
 *    command wrote it itself);
 *  - `--expected-hash` names a revision of a FILE, so it needs a path: with stdin (`-`) there is
 *    nothing to re-read before a write, and it is refused as bad usage (exit 3);
 *  - with `--expected-hash <hex>` the command refuses, with `E_STALE_SOURCE` and exit 4, when the
 *    bytes it read do not hash to that value, before it computes or writes anything (`--dry-run`
 *    and `-o <other file>` included: a stale read is stale wherever the result goes);
 *  - and just before it writes a file it reads the input again and refuses the same way if the
 *    bytes changed while it computed, so that edit is not clobbered.
 *
 * The re-read narrows the race window to the moment between that read and the write; it is not a
 * lock, and two writers can still interleave inside that moment.
 *
 * What is hashed is the file's bytes as they are on disk: a UTF-8 BOM and CRLF line ends are part
 * of them. For a file that is valid UTF-8, that equals the SHA-256 of the decoded text encoded
 * back to UTF-8, which is what the MCP tools report as `source_hash` for the `source` they receive.
 *
 * Node's `crypto` is used here, in `src/cli/`, and never in core `src/`.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { diagnosticToJson } from "../index.js";
import type { Diagnostic } from "../index.js";
import {
  type Args,
  type CliIo,
  EXIT,
  emitDiagnosticsHuman,
  emitJson,
  ioError,
  usageError,
  usageErrorFor,
} from "./io.js";

/** SHA-256 of `data` as lowercase hex. A string is hashed as its UTF-8 encoding. */
export function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * The one test seam: called with the input's absolute path after the command has computed its
 * result and immediately before the re-read. Nothing in the CLI sets it; a test sets it to change
 * the file at exactly that moment, which no timing in a second process can do reliably.
 */
export const writeGuardSeam: { beforeRecheck?: (path: string) => void } = {};

/** What a guarded read hands the command. */
export interface GuardedSource {
  /** The input decoded as UTF-8, exactly as `readInput` decodes it. */
  source: string;
  /** False only on read-only paths that keep their own handling of undecodable bytes. */
  lossless: boolean;
  /** SHA-256 of the bytes read: the `source_hash` field. */
  hash: string;
  /**
   * Call immediately before writing a file. With `--expected-hash` and a file input, re-reads the
   * input and returns the exit code to stop with when its bytes changed (or cannot be read);
   * otherwise `undefined`, and the write goes ahead.
   */
  recheck: () => number | undefined;
}

const HEX64 = /^[0-9a-f]{64}$/i;

/** Keep previews that only read the file. Transform has always required UTF-8 even for a preview. */
function needsUtf8(command: string, args: Args, input: string): boolean {
  switch (command) {
    case "edit":
      return false; // The library reports invalid-text with the requested locks.
    case "fmt":
    case "reroll":
      return !!args.write && input !== "-";
    case "repair":
      return !!args.o && args.o !== "-";
    case "fix":
    case "finish":
      return !args.dryRun && (args.o ?? input) !== "-";
    default:
      return true;
  }
}

/** A relative-room preview needs valid byte positions just as a write does. */
export function invalidText(
  io: CliIo,
  args: Args,
  input: string,
  hash: string,
  more?: Record<string, unknown>,
): number {
  const error = "the text is not valid UTF-8, so nothing was written";
  if (args.json)
    emitJson(io, {
      ok: false,
      wrote: false,
      reason: "invalid-text",
      error,
      ...(args.refactor ? { message: error, refactor: args.refactor, lossless: false } : {}),
      ...more,
      source_hash: hash,
    });
  else if (!args.quiet) io.stderr.write(`✗ ${input} (invalid-text): ${error}\n`);
  return EXIT.USER;
}

/** The first 12 hex digits, for a message; the JSON carries the whole hash. */
const short = (hash: string): string => `${hash.slice(0, 12)}…`;

/**
 * The `E_STALE_SOURCE` refusal: one diagnostic, on stderr or in the `--json` envelope, and exit 4.
 * It names both hashes and never prints the file's contents.
 */
function staleSource(
  io: CliIo,
  args: Args,
  input: string,
  expected: string,
  actual: string,
  read: string,
  when: "read" | "write",
  more: Record<string, unknown> = {},
): number {
  const name = input === "-" ? "stdin" : input;
  const message =
    when === "read"
      ? `${name} is not the revision --expected-hash names: expected sha256 ${short(expected)}, the bytes read hash to ${short(actual)}; nothing was computed or written`
      : `${name} changed while the command ran: expected sha256 ${short(expected)}, the file now hashes to ${short(actual)}; nothing was written`;
  const d: Diagnostic = { severity: "error", code: "E_STALE_SOURCE", message };
  if (args.json)
    emitJson(
      io,
      {
        ok: false,
        code: "E_STALE_SOURCE",
        error: message,
        ...more,
        expected_hash: expected,
        actual_hash: actual,
        source_hash: read,
        diagnostics: [diagnosticToJson("", d)],
      },
      when === "read" ? "arguments" : "environment",
    );
  else emitDiagnosticsHuman(io, "", [d], args.quiet);
  return EXIT.STALE;
}

/**
 * Read `input` (a path, or `-` for stdin) for an in-place writer, hash its bytes, and apply
 * `--expected-hash` when it was given. Returns the source, or `{ code }` to exit with: a malformed
 * hash, or one given with stdin input, is bad usage (exit 3, before anything is read), an
 * unreadable input is an IO error (exit 1, the message `withSource` gives), and a mismatch is
 * `E_STALE_SOURCE` (exit 4). `more` is added to that refusal's `--json` envelope when the mismatch is
 * found on this read (`edit` says there what its other refusals say).
 */
export function readGuarded(
  io: CliIo,
  args: Args,
  command: string,
  input: string,
  more?: Record<string, unknown>,
): GuardedSource | { code: number } {
  let expected: string | undefined;
  // `--expected-hash` with no value after it parses to an own `undefined`; refusing it keeps a
  // guard the caller asked for from silently not running.
  if (args.expectedHash !== undefined || Object.hasOwn(args, "expectedHash")) {
    // A hash of stdin's bytes says nothing about the file `-o` then overwrites, and stdin cannot be
    // read again before the write: the guard would look like it ran and guard nothing.
    if (input === "-")
      return {
        code: usageErrorFor(
          io,
          command,
          "--expected-hash guards a file read and rewritten by path, and stdin (`-`) is not one — pass the file's path instead",
        ),
      };
    const raw = args.expectedHash ?? "";
    if (!HEX64.test(raw))
      return {
        code: usageErrorFor(
          io,
          command,
          `--expected-hash takes the SHA-256 of the input file's bytes as 64 hex digits (the \`source_hash\` a --json run reports), got "${raw}"`,
        ),
      };
    expected = raw.toLowerCase();
  }
  let bytes: Buffer;
  try {
    bytes = input === "-" ? io.readStdin() : readFileSync(resolvePath(input));
  } catch {
    return { code: ioError(io, `cannot read ${input}`, args.json) };
  }
  const hash = sha256Hex(bytes);
  if (expected !== undefined && expected !== hash)
    return { code: staleSource(io, args, input, expected, hash, hash, "read", more) };
  const source = bytes.toString("utf8");
  // A decoder substitution always produces U+FFFD, but an author can also write U+FFFD.
  // Only that case needs a round trip. Buffer keeps a leading BOM in the text.
  const lossless = !source.includes("\uFFFD") || bytes.equals(Buffer.from(source));
  if (!lossless && needsUtf8(command, args, input)) {
    const details = command === "transform" ? { scale: args.factor } : undefined;
    return { code: invalidText(io, args, input, hash, details) };
  }
  const recheck = (): number | undefined => {
    if (expected === undefined || input === "-") return undefined;
    const path = resolvePath(input);
    writeGuardSeam.beforeRecheck?.(path);
    let now: string;
    try {
      now = sha256Hex(readFileSync(path));
    } catch {
      return ioError(io, `cannot re-read ${input} before writing; nothing was written`, args.json);
    }
    return now === expected ? undefined : staleSource(io, args, input, expected, now, hash, "write");
  };
  return { source, lossless, hash, recheck };
}

/** `withSource` (`src/cli/io.ts`) for an in-place writer: the same entry ladder, through {@link readGuarded}. */
export function withGuardedSource(
  io: CliIo,
  args: Args,
  command: string,
  run: (read: GuardedSource, input: string) => number,
): number {
  const input = args._[0];
  if (!input) return usageError(io, "missing input file (use a path or `-` for stdin)");
  const read = readGuarded(io, args, command, input);
  return "code" in read ? read.code : run(read, input);
}
