/**
 * What only a plan in feet and inches runs (`src/written-reading.ts`, `src/analyze/written-contacts.ts`) is not in the
 * compiler chunk but in the opening reader's. Here the page's forwarders stand in its place, as in the build: a plan
 * in millimetres never asks for the reader, one in inches ends with `OPENING_FAILED` where it needs it and has words
 * that asked first, and with the reader in, each gives what `compile()`, `describe()` and `lint()` give.
 */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

vi.mock("../../src/written-reading.js", async () => {
  const { onWrittenFaces, resolvedOn, writtenRoomsOf } = await import("../src/opening-reader.js");
  return { onWrittenFaces, resolvedOn, writtenRoomsOf };
});

import * as core from "../../src/index.js";
import { lex } from "../../src/lexer.js";
import { extractArchBlocks } from "../../src/markdown.js";
import { corpusFiles, walkFiles } from "../../test/helpers/corpus.js";
import { mentionsInches, needsOpenings } from "../src/opening-preflight.js";
import { installOpenings, OPENING_FAILED } from "../src/opening-reader.js";

const plan = (thick: string, at: string, face: string) => `plan "p" {
  schedule openings
  wall id=w exterior thickness ${thick} { (0,${at}) (8000,${at}) }
  room id=r at (0,${face}) size 8000x3000
  door id=d on w at 30% width 900 swing inward
}`;
const INCHES = plan("16in", "8ft", "8ft8in");
const METRIC = plan("406.4", "2438.4", "2641.6");
const readAll = (source: string, from: typeof core = core) =>
  JSON.stringify([from.compile(source).svg, from.describe(source), from.lint(source)]);

it("asks for the reader by every length in feet and inches the lexer reads, and by none in millimetres", () => {
  const sizes = ["16in", "8ft", "8ft8in", "8.5ft", "1ft0.5in", "12ftx10ft", "3inx2ft"];
  for (const size of sizes)
    for (const source of [
      `room size ${size}`,
      `label "a" size ${size} # note`,
      `label "a\\\n" size ${size}`,
      `# why\r${size}`,
    ]) {
      expect(lex(source).imperial, source).toBeGreaterThan(0);
      expect(needsOpenings(source), source).toBe(true);
      expect(needsOpenings("import", { lib: source }), source).toBe(true);
    }
  for (const source of ["# a 16in wall", "in r at left", "let in2 = 5", "size 900x600 in r", METRIC])
    expect(mentionsInches(source), source).toBe(false);
  let imperial = 0;
  const pages = ["README.md", "spec.llm.md", ...walkFiles("docs", (f) => f.endsWith(".md"))];
  const plans = pages.flatMap((page) => extractArchBlocks(readFileSync(page, "utf8")).map((b) => b.source));
  for (const source of [...plans, ...corpusFiles().map((name) => readFileSync(name, "utf8"))]) {
    if (!lex(source).imperial) continue;
    imperial++;
    expect(mentionsInches(source), source).toBe(true);
  }
  expect(imperial).toBeGreaterThan(0);
});

it("draws a plan in millimetres without the reader, and one in inches not without it", () => {
  expect(readAll(METRIC)).toContain(">exterior / r<");
  for (const read of [core.compile, core.describe, core.lint]) {
    core.clearCache();
    let thrown: unknown;
    try {
      read(INCHES);
    } catch (error) {
      thrown = error;
    }
    expect(thrown, read.name).toBe(OPENING_FAILED);
  }
});

it("gives what the whole library gives once the reader is in", async () => {
  const body = await vi.importActual<typeof import("../../src/written-reading.js")>("../../src/written-reading.js");
  vi.doUnmock("../../src/written-reading.js");
  installOpenings("test", body as never);
  core.clearCache();
  const got = readAll(INCHES);
  expect(got).toContain(">exterior / r<");
  vi.resetModules();
  const whole = await import("../../src/index.js");
  expect(got).toBe(readAll(INCHES, whole));
});
