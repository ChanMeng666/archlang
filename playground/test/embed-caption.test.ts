/**
 * The accessible playground loads its spoken caption from the describe chunk. Work it out
 * independently from the public summary on every page, including upper storeys. The embed
 * page has no accessibility switch and never loads that chunk (RM9.285, RM9.510).
 */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, type World } from "archlang";
import { expect, it } from "vitest";
import { extractArchBlocks } from "../../src/markdown.js";
import { xmlText } from "../../src/text-safe.js";
import { corpusFiles, walkFiles } from "../../test/helpers/corpus.js";
import { settleWorkerRpc } from "../../test/helpers/event-loop.js";
import { balconyWays, spokenCaption } from "../../test/helpers/spoken-caption.js";
import { worldFor } from "../../test/helpers/world.js";
import { compile } from "../src/compiler.js";
import { captions } from "../src/describe-core.js";
import { KEEP_MEASURES, SHEET_RENDERERS } from "../src/keep-measures-core.js";

it("every accessible corpus drawing carries the area-qualified caption or its authored override", async () => {
  await settleWorkerRpc();
  let single = 0;
  let upper = 0;
  let authored = 0;
  let skipped = 0;
  function check(name: string, source: string, world?: World) {
    const options = world ? { world } : {};
    const drawing = compile(
      source,
      { ...options, accessible: true, noCache: true },
      undefined,
      captions,
      KEEP_MEASURES,
      SHEET_RENDERERS,
    );
    // The corpus includes broken examples and fragments. Only a plan that draws has a description.
    if (drawing.errors.length) {
      skipped++;
      expect(drawing.svg, name).toBe("");
      return;
    }
    const summary = describe(source, { ...options, captionAreaBasis: true });
    const pages = drawing.pages ?? [drawing];
    const balconies = balconyWays(source, world);
    expect(balconies, name).toHaveLength(pages.length);
    expect(
      drawing.pages?.map((p) => p.level),
      name,
    ).toEqual(summary.levels?.map((l) => l.level));
    for (const [i, page] of pages.entries()) {
      const storey = summary.levels?.[i] ?? summary;
      if (i === 0) expect(storey.caption, name).toBe(summary.caption);
      const caption = summary.accDescr ?? spokenCaption(storey, summary.plan, balconies[i]);
      expect(caption, name).not.toBe("");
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
  expect(single, `drawn single-storey pages, ${skipped} broken inputs`).toBeGreaterThan(100);
  expect(upper).toBeGreaterThan(0);
  expect(authored).toBeGreaterThan(0);
}, 120_000);
