/**
 * RM9.285 split the caption's inputs from the rest of describe(). The embed compiler must still
 * say what the public summary says, including on every upper storey: the same rooms, figures,
 * counts and order. Since backlog A.3 the `<desc>` is read aloud, so where the summary's caption
 * prints an element id the `<desc>` says it in words (a way in by its kind and room, a room with
 * no name by its number). `spokenCaption` works that sentence out from the summary's own facts,
 * so a `<desc>` that drifts from describe() in any character still fails here.
 */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, type World } from "archlang";
import { expect, it } from "vitest";
import { extractArchBlocks } from "../../src/markdown.js";
import { corpusFiles, walkFiles } from "../../test/helpers/corpus.js";
import { settleWorkerRpc } from "../../test/helpers/event-loop.js";
import { descOf, spokenCaption } from "../../test/helpers/spoken-caption.js";
import { worldFor } from "../../test/helpers/world.js";
import { compile } from "../src/compiler.js";

it("every accessible corpus drawing carries the area-qualified caption, spoken, or its authored override", async () => {
  await settleWorkerRpc();
  let single = 0;
  let upper = 0;
  let authored = 0;
  let inWords = 0;
  function check(name: string, source: string, world?: World) {
    const options = world ? { world } : {};
    const drawing = compile(source, { ...options, accessible: true, noCache: true });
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
      const storey = summary.levels?.[i] ?? summary;
      expect(storey.caption, name).not.toBe("");
      if (i === 0) expect(storey.caption, name).toBe(summary.caption);
      // An authored `accDescr` is the author's sentence, whole; otherwise the storey's caption, spoken.
      const want = summary.accDescr ?? spokenCaption(storey, summary.plan);
      expect(descOf(page.svg), `${name}, page ${i + 1}`).toBe(want);
      if (summary.accDescr === undefined) {
        if (want !== storey.caption) inWords++;
      }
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
  // Positive control: the sweep met captions whose ids had to be said in words.
  expect(inWords).toBeGreaterThan(100);
}, 120_000);
