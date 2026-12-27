/**
 * CLI output writes that never follow a symbolic link at the output path.
 *
 * A plan directory can be untrusted: a link planted where `compile`, `batch` or `fix --backup`
 * writes (`plan.svg`, `plan.L1.svg`, `plan.arch.bak`) would otherwise send the bytes to whatever
 * file it names. The final path entry is opened with `O_NOFOLLOW`, so a link there is refused,
 * never written through, even one that appears between a check and the open. Anything else is
 * written in place, as before: a regular file is truncated and rewritten (its mode kept, a
 * read-only file still an error) and a device such as `/dev/null` takes the bytes. Windows has no
 * `O_NOFOLLOW`; there a link is refused from `lstat` just before the open.
 *
 * One exception, by owner decision: the stream paths `/dev/stdout`, `/dev/stderr` and
 * `/dev/fd/<n>` are links on Linux, and a user who names one with `-o` means the stream. A hostile
 * directory cannot plant those paths, so {@link isNamedStream} lets an explicit output argument
 * that is exactly one of them be opened through its link; nothing derived from a compiled
 * directory (a batch output, a storey page, a backup) ever qualifies.
 */
import { closeSync, constants, lstatSync, openSync, writeFileSync } from "node:fs";

const NOFOLLOW = constants.O_NOFOLLOW ?? 0;
const STREAM_FLAGS = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC;
const WRITE_FLAGS = STREAM_FLAGS | NOFOLLOW;
const NAMED_STREAM = /^\/dev\/(?:stdout|stderr|fd\/\d+)$/;

/** True when `named`, the output argument exactly as the user typed it, is a stream path. */
export function isNamedStream(named: string): boolean {
  return NAMED_STREAM.test(named);
}

/** Only these explicit names compete with a JSON envelope for standard output. */
export function isStdoutTarget(named: string | undefined): boolean {
  return named === "-" || named === "/dev/stdout" || named === "/dev/fd/1";
}

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function linkRefused(path: string): Error {
  return new Error(
    `${path} is a symbolic link; output is never written through a link. Remove it or choose another path.`,
  );
}

/**
 * Write `data` to `path` in place, refusing a symbolic link at `path` itself. `stream` (set only by
 * `writeOutput` in `io.ts`, for the `-o` argument itself) opens a named stream path through its link.
 */
export function writeArtifact(path: string, data: string | Uint8Array, stream = false): void {
  if (!stream && NOFOLLOW === 0 && isLink(path)) throw linkRefused(path);
  let fd: number;
  try {
    fd = openSync(path, stream ? STREAM_FLAGS : WRITE_FLAGS, 0o666);
  } catch (e) {
    if (stream) throw e;
    // `O_NOFOLLOW` on a link fails with ELOOP (Linux, macOS) or EMLINK (FreeBSD): name the cause.
    if (isLink(path)) throw linkRefused(path);
    throw e;
  }
  try {
    writeFileSync(fd, data);
  } finally {
    closeSync(fd);
  }
}
