/** hostile inputs — every MCP tool parameter over the core's hostile-input table, part 1 of 3; every parameter has a value or a reason. */
import { describe, expect, it } from "vitest";
import { hostileSuite } from "../../../test/helpers/hostile-suite.js";
import { staleKnown } from "../../../test/tables/hostile-known.js";
import { ANSWERS_AT_LEAST } from "../../../test/tables/hostile-answers.js";
import { BACKENDS, NO_LONG_TEXT, NO_MOVE, noMoveLaw, staleNames } from "../../../test/tables/hostile-subjects.js";
import { BARREN, mcpFruitful, notRun, noValue, part, readers, tools, withText } from "./hostile-readers.js";

describe("the MCP tools and the hostile-input table", () => {
  it("every parameter of every tool that takes a source has a value to run with", () => {
    expect(noValue, "add a value in VALUES, or a reason in NOT_RUN (hostile-readers.ts)").toEqual([]);
    expect(tools).toBeGreaterThanOrEqual(18);
    expect(Object.keys(readers).length).toBeGreaterThan(45);
    expect(Object.keys(withText).length).toBeGreaterThanOrEqual(8);
  });

  it("the tools left out are the ones that take no plan", () => {
    expect(notRun.filter((n) => n.endsWith("takes no source")).map((n) => n.split(":")[0])).toEqual([
      "explain",
      "reference",
    ]);
  });

  it("no known finding names an MCP reader that is gone", () => {
    expect(staleKnown(Object.keys(readers), (p) => p.startsWith("mcp "))).toEqual([]);
  });

  // A table names the PNG readers, which exist where the optional backend is installed (CI has it).
  it.skipIf(!BACKENDS.png)("the exceptions of every table name MCP readers that exist", () => {
    const mine = (p: string): boolean => p.startsWith("mcp ");
    for (const [table, rows] of Object.entries({ NO_MOVE, NO_LONG_TEXT, BARREN, ANSWERS_AT_LEAST }))
      expect(staleNames(rows as Record<string, string>, Object.keys(readers), mine), table).toEqual([]);
  });

  it("the three parts cover every reader once", () => {
    expect([0, 1, 2].flatMap((p) => Object.keys(part(p, 3).readers)).sort()).toEqual(Object.keys(readers).sort());
  });
});

hostileSuite("hostile inputs: MCP tool parameters, part 1 of 3", part(0, 3).readers, {
  noAcross: true,
  noMove: noMoveLaw,
  minIdFields: 10,
  withText: part(0, 3).withText,
  fruitful: mcpFruitful,
  barren: BARREN,
});
