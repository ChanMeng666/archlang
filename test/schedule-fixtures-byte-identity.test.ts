/**
 * RM4.2. No shipped example opts in. Reuse the measured pre-feature SHA-256 for every page,
 * compile diagnostics, describe and lint, with each example's own import root.
 */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { legendLawRows } from "./helpers/legend-all-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const examples = legendLawRows(ROOT);

it("covers the shipped examples and imported plans", () => {
  expect(examples.length).toBeGreaterThan(60);
});

for (const { name, src, dir } of examples) {
  it(`keeps every byte of ${name} without schedule fixtures`, () => {
    expect(src).not.toContain("schedule fixtures");
    const opts = { world: makeNodeWorld(dir) };
    expect(allStoreysDigestWithDiagnostics({ compile, describe, lint }, src, opts)).toBe(WHOLE.of(name));
  }, 30_000);
}
