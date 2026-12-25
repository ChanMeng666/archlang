/**
 * RM9.53: the rename law over the shipped examples (design
 * `docs/plans/product-roadmap/design/rm9.53-id-navigation.md` §4). The body, and how the two
 * sides are compared, is `test/helpers/id-rename-law.ts`. A reference the index misses breaks it:
 * the renamed plan no longer resolves, or resolves to another drawing.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint, renameOutcome } from "../src/index.js";
import { idSymbols } from "../src/lsp-ids.js";
import { walkFiles } from "./helpers/corpus.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { renameLaw } from "./helpers/id-rename-law.js";

const api = { compile, describe: describePlan, lint, idSymbols, renameOutcome };
const FILES = walkFiles("examples").map((p) => p.replace(/\\/g, "/"));

describe("RM9.53: renaming every room and wall id of an example changes nothing but the names", () => {
  let renamed = 0;
  let refused = 0;
  for (const file of FILES) {
    it(file, async () => {
      await yieldToEventLoop();
      const src = readFileSync(file, "utf8");
      const ids = idSymbols(src);
      if (/^\s*import\s+"/m.test(src) && ids.length > 0) {
        // The editor reads no `import`, so nothing is renamed: said, never guessed.
        const out = renameOutcome(src, ids[0]!.decl.start, "zq_fresh");
        expect(out).toEqual({
          refused: "the plan has an `import`, which the editor does not read, so a reference may be out of sight",
        });
        refused++;
        return;
      }
      const r = renameLaw(api, src);
      expect(r.failures).toEqual([]);
      expect(r.renamed).toBe(ids.length);
      renamed += r.renamed;
    }, 60_000);
  }

  it("the sweep is not empty: it renamed the examples' ids, and refused only the plans that import", () => {
    expect(renamed).toBeGreaterThan(700);
    expect(refused).toBe(3);
  });
});
