/**
 * RM9.285 split the caption's inputs from the rest of describe(). The playground's accessible drawing
 * must still say exactly what the public summary says, including on every upper storey.
 *
 * Card RM7.1 (backlog A.3) made the library's `<desc>` say each element id in words. Those words
 * are handed to `compile()` from outside the compile path (`src/describe/spoken.ts`), so that the
 * embed page, which never compiles with `accessible`, does not load them. The playground's compile
 * (`compileDrawing`) is handed captions without them (`describe-core.ts`): its `<desc>` is still `describe()`'s caption, ids
 * and all, which is what this test goes on holding. `test/spoken-caption.test.ts` holds the
 * library's.
 */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, type World } from "archlang";
import { expect, it } from "vitest";
import { extractArchBlocks } from "../../src/markdown.js";
import { xmlText } from "../../src/text-safe.js";
import { corpusFiles, walkFiles } from "../../test/helpers/corpus.js";
import { settleWorkerRpc } from "../../test/helpers/event-loop.js";
import { worldFor } from "../../test/helpers/world.js";
import { compile } from "../src/compiler.js";
import { captions } from "../src/describe-core.js";
import { KEEP_MEASURES } from "../src/keep-measures-core.js";

it("every accessible corpus drawing carries the area-qualified caption or its authored override", async () => {
  await settleWorkerRpc();
  let single = 0;
  let upper = 0;
  let authored = 0;
  function check(name: string, source: string, world?: World) {
    const options = world ? { world } : {};
    const drawing = compile(
      source,
      { ...options, accessible: true, noCache: true },
      undefined,
      captions,
      KEEP_MEASURES,
    );
    // The corpus includes broken examples and fragments. Only a plan that draws has a description.
    if (drawing.errors.length) {
      expect(drawing.svg, name).toBe("");
      return;
    }
    const summary = describe(source, { ...options, captionAreaBasis: true });
    const pages = drawing.pages ?? [drawing];
    expect(
      drawing.pages?.map((p) => p.level),
      name,
    ).toEqual(summary.levels?.map((l) => l.level));
    for (const [i, page] of pages.entries()) {
      const caption = summary.accDescr ?? (summary.levels?.[i] ?? summary).caption;
      expect(caption, name).not.toBe("");
      if (i === 0) expect(caption, name).toBe(summary.accDescr ?? summary.caption);
      const desc = /<desc id="arch-desc">([^<]*)<\/desc>/.exec(page.svg)?.[1];
      expect(desc, `${name}, page ${i + 1}`).toBe(xmlText(caption));
      if (summary.accDescr !== undefined) authored++;
      else if (pages.length === 1) single++;
      else if (i > 0) upper++;
    }
  }

  // docs/testing.md §5 includes Markdown fences as well as the .arch files.
  for (const path of corpusFiles()) check(path, readFileSync(path, "utf8"), worldFor(dirname(path)));
  for (const path of ["README.md", "spec.llm.md", ...walkFiles("docs", (f) => f.endsWith(".md"))]) {
    for (const block of extractArchBlocks(readFileSync(path, "utf8"))) check(`${path}#${block.index}`, block.source);
  }
  expect(single).toBeGreaterThan(0);
  expect(upper).toBeGreaterThan(0);
  expect(authored).toBeGreaterThan(0);
}, 120_000);
