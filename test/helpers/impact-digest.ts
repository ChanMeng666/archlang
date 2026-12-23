/** Hash both forms of the impact report on a fixture pair. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { impact } from "../../src/impact.js";
import { makeVirtualWorld } from "../../src/world.js";
import { legacyPair, marker } from "../tables/id-deltas.js";
import { sha256 } from "./byte-identity-digest.js";
import { withoutCoverage } from "./impact-coverage.js";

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
  const r = withoutCoverage(impact(src, "# revision\n" + after, { world: makeVirtualWorld(files) }));
  return sha256(JSON.stringify(r) + "\n" + r.summary.join("\n") + "\n");
}

// Same reader for an archive of main and the current compiler. Keep every
// original report field, in order, and every line outside the new section.
export function legacyDigest(name: string, run = impact) {
  const { id_deltas, ...r } = withoutCoverage(
    run(...legacyPair(name), { lock: ["hall", "chair_1"], plugins: [marker] }),
  );
  if (!r.ok || !r.lock || !r.keeps || !r.unknown?.length) throw new Error(name + "\n" + r.summary.join("\n"));
  if (id_deltas) {
    const start = r.summary.findIndex((x) => x.startsWith("Automatic ids"));
    if (start < 0 || !Array.isArray(id_deltas)) throw new Error(name);
    r.summary.splice(start, 1 + id_deltas.length);
  }
  return sha256(JSON.stringify(r) + "\n" + r.summary.join("\n") + "\n");
}
