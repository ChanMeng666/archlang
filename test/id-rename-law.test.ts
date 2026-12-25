/**
 * RM9.53: the rename law over the shipped examples (design
 * `docs/plans/product-roadmap/design/rm9.53-id-navigation.md` §4). The body, and how the two
 * sides are compared, is `test/helpers/id-rename-law.ts`.
 *
 * What is renamed is counted from the text, not from the index under test: every `id=<name>` the
 * lexer finds. One that follows `room` or `wall` must be renamed, unless its file is named in
 * {@link IMPORTING}; every other one must be refused as another kind's id. A reference the index
 * misses breaks the comparison: the renamed plan no longer resolves, or resolves to another drawing.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint, renameOutcome } from "../src/index.js";
import { lex } from "../src/lexer.js";
import { walkFiles } from "./helpers/corpus.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { idSites, renameLaw } from "./helpers/id-rename-law.js";

const api = { compile, describe: describePlan, lint, renameOutcome, lex };
const FILES = walkFiles("examples").map((p) => p.replace(/\\/g, "/"));

/** The examples that `import`: the editor reads no other file, so every room and wall id of
 *  theirs is refused with that reason. Any other refusal of a room's or a wall's id fails. */
const IMPORTING = ["examples/imports.arch", "examples/museum-wings.arch", "examples/showcase/kit-of-parts.arch"];
const IMPORT_REASON = "the plan has an `import`, which the editor does not read, so a reference may be out of sight";
const OTHER_KIND = /^only a room's or a wall's id can be renamed, and this is the id of a `(\w+)`$/;

describe("RM9.53: renaming every room and wall id of an example changes nothing but the names", () => {
  let written = 0;
  let renamed = 0;
  let imported = 0;
  let otherKind = 0;
  for (const file of FILES) {
    it(file, async () => {
      await yieldToEventLoop();
      const src = readFileSync(file, "utf8");
      const sites = idSites(api, src);
      const mine = sites.filter((s) => s.keyword === "room" || s.keyword === "wall");
      const r = renameLaw(api, src);
      expect(r.failures).toEqual([]);
      expect(r.written).toBe(sites.length);
      // Every refusal: another kind's id, said so by its kind; or a room or wall of an importing plan.
      const ofMine = r.refusals.filter((x) => x.keyword === "room" || x.keyword === "wall");
      const ofOthers = r.refusals.filter((x) => x.keyword !== "room" && x.keyword !== "wall");
      for (const x of ofOthers) expect(x.refused, `${x.keyword} id=${x.name}`).toMatch(OTHER_KIND);
      expect(ofOthers.map((x) => OTHER_KIND.exec(x.refused ?? "")?.[1])).toEqual(ofOthers.map((x) => x.keyword));
      expect(ofOthers).toHaveLength(sites.length - mine.length);
      if (IMPORTING.includes(file)) {
        expect(ofMine.map((x) => x.refused)).toEqual(mine.map(() => IMPORT_REASON));
        imported += ofMine.length;
      } else {
        expect(ofMine).toEqual([]);
        expect(r.renamed).toBe(mine.length);
      }
      written += r.written;
      renamed += r.renamed;
      otherKind += ofOthers.length;
    }, 60_000);
  }

  it("every `id=` of the examples is accounted for: renamed, another kind's, or in a plan that imports", () => {
    expect(IMPORTING.filter((f) => !FILES.includes(f))).toEqual([]);
    expect(renamed).toBeGreaterThan(700);
    expect(imported).toBeGreaterThan(0);
    expect(renamed + imported + otherKind).toBe(written);
  });
});
