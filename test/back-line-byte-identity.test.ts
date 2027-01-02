/**
 * `furniture <kind> back …`: the byte-identity law. A plan that writes no back line draws, describes, lints, diagnoses,
 * exports to Plan JSON and formats exactly as before the form existed. The digests here are from the source before the form
 * (`test/corpus-digests/back-line.ts`); one that moves is a finding to explain before it is a value to measure again.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile } from "../src/index.js";
import { BEFORE_BACK_LINE } from "./corpus-digests/back-line.js";
import { corpusFiles, REPO_ROOT } from "./helpers/corpus.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { everyOutputDigest, writtenBackDigest } from "./helpers/plain-plan-digest.js";
import { BACK_LINE_NAMES } from "./tables/back-line-names.js";

const BACK_LINE = /\bback\s*\([^)]*\)\s*\([^)]*\).*\bdepth\b/s;

suite("a plan with no back line: the byte-identity law", () => {
  it("has a row for every program of the table, and each compiles", () => {
    const rows = new Set(BEFORE_BACK_LINE.map(([, row]) => row));
    expect(rows.size).toBe(BEFORE_BACK_LINE.length);
    for (const [name, src] of Object.entries(BACK_LINE_NAMES)) {
      expect(rows, name).toContain(name);
      expect(compile(src).errors, name).toEqual([]);
    }
    // A plan added to the corpus later has no value from before the form, so it needs no row.
    const files = new Set(corpusFiles());
    const drawn = new Set(WHOLE.names);
    for (const row of rows) expect(row in BACK_LINE_NAMES || (files.has(row) && drawn.has(row)), row).toBe(true);
  });

  it.each(BEFORE_BACK_LINE)(
    "%s %s",
    (digest, row) => {
      const inline = BACK_LINE_NAMES[row];
      const file = join(REPO_ROOT, row);
      const src = inline ?? readFileSync(file, "utf8");
      expect(src).not.toMatch(BACK_LINE);
      const now =
        inline === undefined ? writtenBackDigest(src, { world: makeNodeWorld(dirname(file)) }) : everyOutputDigest(src);
      expect(now).toBe(digest);
    },
    30_000,
  );
});
