/** hostile inputs — an exception inside the CLI is a finding of the "never throws" law, not a refusal with status 1 (a crash planted in `compile`). */

import { describe, expect, it, vi } from "vitest";
import { runArch } from "./helpers/cli.js";
import { findingKey, observe, runLaws } from "./helpers/hostile-laws.js";
import { cliReaders } from "./tables/hostile-cli.js";
import { at, HOSTILE, ORIGIN } from "./tables/hostile-inputs.js";

/**
 * `runArch` reports an exception the CLI did not catch as the process would show it: the stack on
 * stderr and status 1. Read as data, that is one more refusal, so over the CLI the "never throws"
 * law could not fail. The readers of `test/tables/hostile-cli.ts` ask `runArch` to throw instead.
 * Here `compile()` is made to crash on one row of the table, and the law has to say so.
 */
const CRASHES = HOSTILE.find((r) => r.name === "cjk-names")!.source(at(ORIGIN));

vi.mock("../src/index.js", async (importOriginal) => {
  const core = await importOriginal<typeof import("../src/index.js")>();
  return {
    ...core,
    compile: (source: string, options?: Parameters<typeof core.compile>[1]) => {
      if (source === CRASHES) throw new TypeError("planted: compile crashed on this plan");
      return core.compile(source, options);
    },
  };
});

describe("a crash inside the CLI", () => {
  const reader = cliReaders().readers.find((r) => r.name === "cli compile --format=svg")!;

  it("is what `runArch` alone reports as status 1, which reads as a refusal", async () => {
    const r = await runArch(["compile", "-", "--out", "-"], { input: CRASHES });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("planted: compile crashed on this plan");
  });

  it("is thrown by the hostile-input reader", async () => {
    await expect(reader.read(CRASHES)).rejects.toThrow("planted: compile crashed on this plan");
    expect((await observe(() => reader.read(CRASHES))).broken).toContain("threw TypeError: planted");
  });

  it("is the finding `throws` on the row it happens on, and on no other", { timeout: 120_000 }, async () => {
    const run = await runLaws({ [reader.name]: reader.read }, { noAcross: true });
    expect(run.findings.map(findingKey)).toEqual(["cli compile --format=svg | cjk-names | throws"]);
    // The other rows were drawn: the crash is not what every row answers.
    expect(run.answered.get(reader.name)!.length).toBeGreaterThan(10);
  });
});
