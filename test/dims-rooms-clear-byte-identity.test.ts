/** U.9. Check every storey against the pre-clause measurements, including diagnostics. */
import { expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, describe, lint } from "../src/index.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { legendLawRows } from "./helpers/legend-all-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const examples = legendLawRows(ROOT);

it("covers the shipped plans, including imports and multiple storeys", () => {
  expect(examples.length).toBeGreaterThan(60);
});

for (const { name, src, dir } of examples) {
  it(`preserves every page and report of ${name} without rooms clear`, () => {
    expect(src).not.toMatch(/\bdims\s+auto\s+rooms[ \t]+clear\b/);
    const options = { world: makeNodeWorld(dir) };
    expect(allStoreysDigestWithDiagnostics({ compile, describe, lint }, src, options)).toBe(WHOLE.of(name));
  }, 30_000);
}
