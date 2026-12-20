/**
 * `describeWithoutClearHeights` (`src/describe.ts`), the `describe` the playground's compiler chunk
 * serves: `describe()` without the readers of its opt-in `headroom` and `woflv` facts, of the `stairs` fact
 * (whose stair under the roof of a storey below reads the same roofs) and of net floor rings.
 *
 * Held here: over every example, single and multi storey, and over broken plans, its summary is the
 * public `describe()`'s byte for byte, with no `facts` and with every fact it can read; and asked for
 * one of the three facts it cannot read, or for the rings, it is refused by type and throws a `RangeError` that
 * names it, whatever the source, where the public `describe()` answers. That its import graph holds neither
 * reader is `test/compile-path-intent.test.ts`.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { describeWithoutClearHeights } from "../src/describe.js";
import { DESCRIBE_FACTS, type DescribeFact, describe } from "../src/index.js";
import { defectCorpus, examples } from "./helpers/corpus.js";
import { worldFor } from "./helpers/world.js";

type ClearHeight = "headroom" | "woflv" | "stairs";
const CLEAR_HEIGHTS: readonly ClearHeight[] = ["headroom", "woflv", "stairs"];
const REST = DESCRIBE_FACTS.filter(
  (f): f is Exclude<DescribeFact, ClearHeight> => f !== "headroom" && f !== "woflv" && f !== "stairs",
);
const BROKEN = ["", "plan", 'plan "X" { room at (0,0) size', 'plan "X" { door at (0,0) width 900 wall nowhere }'];
const GABLE = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8");

suite("describeWithoutClearHeights", () => {
  it("is describe(), byte for byte, over every example with no facts asked", () => {
    const storeys = { one: 0, many: 0 };
    for (const file of examples()) {
      const src = readFileSync(file, "utf8");
      const world = worldFor("examples");
      const full = describe(src, { world });
      expect(JSON.stringify(describeWithoutClearHeights(src, { world })), file).toBe(JSON.stringify(full));
      storeys[(full.levels?.length ?? 0) > 1 ? "many" : "one"]++;
    }
    expect(storeys.one, "single-storey examples compared").toBeGreaterThan(0);
    expect(storeys.many, "multi-storey examples compared").toBeGreaterThan(0);
  }, 120_000);

  it("is describe() with every fact it can read, and on a plan with a lining or with errors", () => {
    expect(REST.length).toBe(DESCRIBE_FACTS.length - CLEAR_HEIGHTS.length);
    const sources = [GABLE, ...BROKEN, ...defectCorpus().map((f) => readFileSync(f, "utf8"))];
    for (const file of examples()) sources.push(readFileSync(file, "utf8"));
    for (const src of sources)
      for (const opts of [{}, { facts: [] }, { facts: REST, wastePct: 10 }]) {
        const world = worldFor("examples");
        expect(JSON.stringify(describeWithoutClearHeights(src, { ...opts, world }))).toBe(
          JSON.stringify(describe(src, { ...opts, world })),
        );
      }
  }, 120_000);

  it("refuses a fact it cannot read, by name, whatever the source, where describe() answers", () => {
    for (const fact of CLEAR_HEIGHTS) {
      for (const src of [GABLE, ...BROKEN]) {
        // @ts-expect-error the option type does not admit the fact
        expect(() => describeWithoutClearHeights(src, { facts: ["quantities", fact] })).toThrow(
          new RangeError(`describe: this build has no reader of the "${fact}" fact`),
        );
        expect(() => describe(src, { facts: [fact] })).not.toThrow();
      }
      expect(describe(GABLE, { facts: [fact] })[fact]).toBeDefined();
    }
  });

  it("refuses the net floor rings, which describe() answers", () => {
    const opts = { facts: ["quantities"], netFloorRings: true } as const;
    for (const src of [GABLE, ...BROKEN]) {
      // @ts-expect-error the option type does not admit the rings
      expect(() => describeWithoutClearHeights(src, opts)).toThrow(
        new RangeError("describe: this build has no reader of netFloorRings"),
      );
      expect(() => describe(src, opts)).not.toThrow();
    }
    expect(JSON.stringify(describe(GABLE, opts))).toContain("net_floor_rings");
  });

  it("refuses a bad wastePct as describe() does", () => {
    for (const read of [describe, describeWithoutClearHeights])
      expect(() => read(GABLE, { wastePct: 101 })).toThrow(
        /^describe: wastePct must be a number from 0 to 100, got 101$/,
      );
  });
});
