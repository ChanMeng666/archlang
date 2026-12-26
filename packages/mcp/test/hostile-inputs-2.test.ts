/** hostile inputs — every MCP tool parameter over the core's hostile-input table, part 2 of 3. */
import { expect, it } from "vitest";
import { hostileSuite } from "../../../test/helpers/hostile-suite.js";
import { noMoveLaw } from "../../../test/tables/hostile-subjects.js";
import { BARREN, mcpFruitful, part } from "./hostile-readers.js";

it("counts a completed lock verdict and rejects errors, unchecked locks and missing reports", () => {
  const lock = { ok: false, checked: true };
  const report = { ok: false, changed: [], lock };
  expect(mcpFruitful({ content: [report] })).toBe(true);
  expect(mcpFruitful({ isError: true, content: [report] })).toBe(false);
  expect(mcpFruitful({ content: [{ ...report, error_kind: "source" }] })).toBe(false);
  expect(mcpFruitful({ content: [{ ...report, lock: { ...lock, checked: false } }] })).toBe(false);
  expect(mcpFruitful({ content: [{ ok: false, lock }] })).toBe(false);
  expect(mcpFruitful({ content: [{ ok: false, error: "refused" }] })).toBe(false);
});

hostileSuite("hostile inputs: MCP tool parameters, part 2 of 3", part(1, 3).readers, {
  noAcross: true,
  noMove: noMoveLaw,
  minIdFields: 10,
  withText: part(1, 3).withText,
  fruitful: mcpFruitful,
  barren: BARREN,
});
