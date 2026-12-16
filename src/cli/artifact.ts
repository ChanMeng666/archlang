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
 */
import { closeSync, constants, lstatSync, openSync, writeFileSync } from "node:fs";

const NOFOLLOW = constants.O_NOFOLLOW ?? 0;
const WRITE_FLAGS = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | NOFOLLOW;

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

/** Write `data` to `path` in place, refusing a symbolic link at `path` itself. */
export function writeArtifact(path: string, data: string | Uint8Array): void {
  if (NOFOLLOW === 0 && isLink(path)) throw linkRefused(path);
  let fd: number;
  try {
    fd = openSync(path, WRITE_FLAGS, 0o666);
  } catch (e) {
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
