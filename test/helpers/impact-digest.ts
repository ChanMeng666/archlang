/** Hash both forms of the impact report on a fixture pair. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { impact } from "../../src/impact.js";
import { makeVirtualWorld } from "../../src/world.js";
import { sha256 } from "./byte-identity-digest.js";

// Both callers measure the complete JSON and the human report. Shift every statement span,
// and exercise a real edit through the parametric row's repeated declarations.
export function impactDigest(path: string): string {
  const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const src = read(path);
  const after = path === "examples/parametric.arch" ? src.replace("W     = 4000", "W     = 4500") : src;
  const files: Record<string, string> = {};
  for (const [, file] of src.matchAll(/^[ \t]*import "([^"]+)"/gm)) {
    files[file!] = read(join(dirname(path), file!));
  }
  const r = impact(src, "# revision\n" + after, { world: makeVirtualWorld(files) });
  return sha256(JSON.stringify(r) + "\n" + r.summary.join("\n") + "\n");
}
