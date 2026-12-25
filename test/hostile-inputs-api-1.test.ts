/** hostile inputs — the public functions of src/index.ts over the table, part 1 of 3; every exported function is a reader or a named exception. */

import { describe, expect, it } from "vitest";
import * as core from "../src/index.js";
import { hostileSuite } from "./helpers/hostile-suite.js";
import { BACKENDS, BARREN, noMoveLaw, NOT_READERS, READERS, readerPart } from "./tables/hostile-subjects.js";

/**
 * The subjects come from the module, never from a list: every function `src/index.ts` exports is
 * either a key of `READERS` (it is run over the table in one of the three parts) or named under
 * `NOT_READERS` with the reason it reads no plan.
 */
describe("the public functions and the hostile-input table", () => {
  const exported = Object.entries(core)
    .filter(([, v]) => typeof v === "function")
    .map(([k]) => k)
    .sort();
  const excepted = NOT_READERS.flatMap((g) => g.names);

  it("every exported function is a reader or an exception, exactly once", () => {
    const listed = [...Object.keys(READERS), ...excepted].sort();
    expect(
      listed.filter((n, i) => listed[i - 1] === n),
      "listed twice",
    ).toEqual([]);
    expect(
      exported.filter((n) => !listed.includes(n)),
      "a new export: give it a row in test/tables/hostile-subjects.ts",
    ).toEqual([]);
    expect(
      listed.filter((n) => !exported.includes(n)),
      "no longer exported: delete its row",
    ).toEqual([]);
  });

  it("the exceptions stay the smaller part, and each group says why", () => {
    expect(exported.length).toBeGreaterThan(150);
    expect(Object.keys(READERS).length).toBeGreaterThan(excepted.length);
    for (const g of NOT_READERS) expect(g.why.length).toBeGreaterThan(40);
  });

  it("the optional PDF and PNG backends are run where they are installed, and on CI they are", () => {
    // Without them the three functions are named exceptions, and say so; a CI run has both.
    if (process.env.CI) expect(BACKENDS).toEqual({ pdf: true, png: true });
    for (const [backend, names] of [
      ["pdf", ["toPdf"]],
      ["png", ["renderPng", "renderPngFromSvg"]],
    ] as const)
      for (const name of names) expect(name in READERS, name).toBe(BACKENDS[backend]);
  });

  it("the three parts cover every reader once", () => {
    const parts = [0, 1, 2].flatMap((p) => Object.keys(readerPart(p, 3)));
    expect(parts.sort()).toEqual(Object.keys(READERS).sort());
  });
});
hostileSuite("hostile inputs: public functions, part 1 of 3", readerPart(0, 3), {
  noMove: noMoveLaw,
  minIdFields: 10,
  barren: BARREN,
});
