/**
 * Race-safe replacement for CLI artifacts.
 *
 * The temporary file lives in a newly-created private directory beside the destination. Writing it
 * exclusively and renaming it over the final directory entry means an existing or concurrently
 * swapped symlink is replaced, never followed with the CLI process's authority.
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

interface StagedArtifact {
  directory: string;
  path: string;
  target: string;
  mode: number | undefined;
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

function stageArtifact(target: string): StagedArtifact {
  const path = resolve(target);
  const mode = existingMode(path);
  const directory = mkdtempSync(join(dirname(path), `.${basename(path)}-`));
  return { directory, path: join(directory, "artifact"), target: path, mode };
}

function removeStage(directory: string): void {
  try {
    rmSync(directory, { recursive: true, force: true });
  } catch {
    // The artifact result or original error matters more than best-effort scratch cleanup.
  }
}

/** Write, flush, and atomically replace one artifact without following its final path entry. */
export function writeArtifact(target: string, data: string | Uint8Array): void {
  const staged = stageArtifact(target);
  let fd: number | undefined;
  try {
    writeFileSync(staged.path, data, { flag: "wx" });
    fd = openSync(staged.path, "r+");
    if (staged.mode !== undefined) fchmodSync(fd, staged.mode);
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSync(staged.path, staged.target);
  } catch (e) {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // Preserve the write or rename error.
      }
    }
    removeStage(staged.directory);
    throw e;
  }
  removeStage(staged.directory);
}
