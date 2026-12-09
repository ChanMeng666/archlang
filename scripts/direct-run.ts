/**
 * Whether a script module is the one node was started with: `if (isDirectRun(import.meta.url)) main();`.
 * Both sides are compared as real paths, so a start through a junction or symlink (node resolves the
 * module's own URL, `argv[1]` keeps the link), another drive-letter case or `..` segments still runs it,
 * and an import (`check:drift` imports every generator) never does.
 */
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function isDirectRun(moduleUrl: string, argv1: string | undefined = process.argv[1]): boolean {
  if (!argv1) return false;
  try {
    return realpathSync.native(fileURLToPath(moduleUrl)) === realpathSync.native(argv1);
  } catch {
    return false;
  }
}
