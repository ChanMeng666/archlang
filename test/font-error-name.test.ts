/** Font coverage errors identify the file without exposing its directory. */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { fontCoverage } from "../src/backends/font.js";

it("reports a font file by name in coverage errors", async () => {
  const dir = mkdtempSync(join(tmpdir(), "font-coverage-"));
  for (const [n, reason] of [
    [0, "is truncated"],
    [12, "has no cmap table"],
  ] as const) {
    const path = join(dir, "font" + n + ".ttf");
    writeFileSync(path, new Uint8Array(n));
    await expect(fontCoverage(path)).rejects.toEqual(new Error("font 'font" + n + ".ttf' " + reason));
  }
});
