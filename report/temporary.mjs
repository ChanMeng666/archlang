import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
export async function isolated(fn) {
  const root = process.cwd();
  const d = mkdtempSync(join(root, "node_modules", ".doc-audit-"));
  try {
    process.chdir(d);
    return await fn(d);
  } finally {
    process.chdir(root);
    rmSync(d, { recursive: true, force: true });
  }
}
