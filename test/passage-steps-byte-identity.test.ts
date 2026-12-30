/**
 * `steps risers going` (#2693): a plan that writes no passage `steps` and no
 * `floor_offset` renders, describes and lints exactly as before the clause existed.
 * Digests are the branch-1 table, which was measured on `main`.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };
const EXAMPLES = WHOLE.names.filter((n) => n.startsWith("examples/") && n.endsWith(".arch"));

suite("`steps` on a passage: the byte-identity law", () => {
  it.each(EXAMPLES)(
    "%s",
    (row) => {
      const file = join(ROOT, row);
      const src = readFileSync(file, "utf8");
      if (src.includes("floor_offset") || /\bsteps\s+risers\b/.test(src)) return;
      const world = { world: makeNodeWorld(dirname(file)) };
      expect(allStoreysDigestWithDiagnostics(API, src, world)).toBe(WHOLE.of(row));
    },
    30_000,
  );
});
