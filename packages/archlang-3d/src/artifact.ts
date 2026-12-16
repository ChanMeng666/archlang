/**
 * Race-safe replacement for Node-side 3D artifacts.
 *
 * Direct writers and external encoders both stage beside the destination, then flush and rename
 * over its directory entry. The rename replaces a hostile symlink instead of following it.
 */
import {
  closeSync,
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

export interface StagedArtifact {
  /** Private path an external producer may create. */
  path: string;
  /** Flush the produced file and replace the requested destination entry. */
  commit(): void;
  /** Remove an uncommitted artifact, preserving any existing destination. */
  discard(): void;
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

/** Write, flush, and atomically replace one artifact without following its final path entry. */
export function writeArtifact(target: string, data: string | Uint8Array): void {
  const staged = stageArtifact(target);
  try {
    writeFileSync(staged.path, data, { flag: "wx" });
    staged.commit();
  } catch (e) {
    staged.discard();
    throw e;
  }
}
