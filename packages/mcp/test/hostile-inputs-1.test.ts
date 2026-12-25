/** hostile inputs — every MCP tool parameter over the core's hostile-input table, part 1 of 2; every parameter has a value or a reason. */
import { describe, expect, it } from "vitest";
import { hostileSuite } from "../../../test/helpers/hostile-suite.js";
import { staleKnown } from "../../../test/tables/hostile-known.js";
import { noMoveLaw } from "../../../test/tables/hostile-subjects.js";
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

  it("the two parts cover every reader once", () => {
    expect([...Object.keys(part(0, 2).readers), ...Object.keys(part(1, 2).readers)].sort()).toEqual(
      Object.keys(readers).sort(),
    );
  });
});

hostileSuite("hostile inputs: MCP tool parameters, part 1 of 2", part(0, 2).readers, {
  noAcross: true,
  noMove: noMoveLaw,
  minIdFields: 10,
  withText: part(0, 2).withText,
  fruitful: mcpFruitful,
  barren: BARREN,
});
