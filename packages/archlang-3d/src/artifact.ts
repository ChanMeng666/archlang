/**
 * Node-side 3D outputs that never follow a symbolic link at the output path.
 *
 * Direct writes (`build`, `view`) open the final path entry with `O_NOFOLLOW` and write in place,
 * so a link planted there is refused, never written through, while a regular file or a device such
 * as `/dev/null` behaves as before. An external producer that needs a path (ffmpeg) writes into a
 * private directory beside the destination, and `commit()` renames the result over the destination
 * entry: a rename replaces an entry, it never follows one. Windows has no `O_NOFOLLOW`; there a
 * link is refused from `lstat` just before the open.
 *
 * One exception, by owner decision: an output argument that is exactly `/dev/stdout`,
 * `/dev/stderr` or `/dev/fd/<n>` (links on Linux, never plantable by a hostile directory) is
 * opened through its link, so piping a build to a stream keeps working. Both direct callers pass
 * the user's own output argument.
 */
import {
  closeSync,
  constants,
  fchmodSync,
  fsyncSync,
  lstatSync,
  mkdtempSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const NOFOLLOW = constants.O_NOFOLLOW ?? 0;
const STREAM_FLAGS = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC;
const WRITE_FLAGS = STREAM_FLAGS | NOFOLLOW;
const NAMED_STREAM = /^\/dev\/(?:stdout|stderr|fd\/\d+)$/;

export interface StagedArtifact {
  /** Private path an external producer may create. */
  path: string;
  /** Flush the produced file and replace the requested destination entry. */
  commit(): void;
  /** Remove an uncommitted artifact, preserving any existing destination. */
  discard(): void;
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

function existingMode(path: string): number | undefined {
  try {
    const stat = lstatSync(path);
    return stat.isFile() ? stat.mode & 0o777 : undefined;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw e;
  }
}

function removeStage(directory: string): void {
  try {
    rmSync(directory, { recursive: true, force: true });
  } catch {
    // The artifact result or original error matters more than best-effort scratch cleanup.
  }
}

/** Reserve private same-directory staging for a producer, such as ffmpeg, that needs a path. */
export function stageArtifact(target: string): StagedArtifact {
  const resolved = resolve(target);
  if (isLink(resolved)) throw linkRefused(resolved);
  const mode = existingMode(resolved);
  const directory = mkdtempSync(join(dirname(resolved), `.${basename(resolved)}-`));
  // External producers such as ffmpeg infer their output format from this extension.
  const path = join(directory, basename(resolved));
  let active = true;
  return {
    path,
    commit(): void {
      if (!active) throw new Error(`artifact staging for ${resolved} is no longer active`);
      let fd: number | undefined;
      try {
        fd = openSync(path, "r+");
        if (mode !== undefined) fchmodSync(fd, mode);
        fsyncSync(fd);
        closeSync(fd);
        fd = undefined;
        renameSync(path, resolved);
      } catch (e) {
        if (fd !== undefined) {
          try {
            closeSync(fd);
          } catch {
            // Preserve the producer, flush, or rename error.
          }
        }
        active = false;
        removeStage(directory);
        throw e;
      }
      active = false;
      removeStage(directory);
    },
    discard(): void {
      if (!active) return;
      active = false;
      removeStage(directory);
    },
  };
}

/**
 * Write `data` to `target` in place, refusing a symbolic link at `target` itself, unless `target`
 * (the user's output argument, as typed) is exactly a stream path that resolves to itself.
 */
export function writeArtifact(target: string, data: string | Uint8Array): void {
  const path = resolve(target);
  const stream = NAMED_STREAM.test(target) && path === target;
  if (!stream && NOFOLLOW === 0 && isLink(path)) throw linkRefused(path);
  let fd: number;
  try {
    fd = openSync(path, stream ? STREAM_FLAGS : WRITE_FLAGS, 0o666);
  } catch (e) {
    // `O_NOFOLLOW` on a link fails with ELOOP (Linux, macOS) or EMLINK (FreeBSD): name the cause.
    if (!stream && isLink(path)) throw linkRefused(path);
    throw e;
  }
  try {
    writeFileSync(fd, data);
  } finally {
    closeSync(fd);
  }
}
