/** hostile inputs — an exception inside the CLI is a finding of the "never throws" law, not a refusal with status 1 (a crash planted in `compile`). */

import { describe, expect, it, vi } from "vitest";
import { runArch } from "./helpers/cli.js";
import { findingKey, observe, runLaws } from "./helpers/hostile-laws.js";
import { cliReaders } from "./tables/hostile-cli.js";
import { at, HOSTILE, ORIGIN } from "./tables/hostile-inputs.js";
import { FIXED_NUMBERS } from "./tables/hostile-move-rules.js";

/**
 * `runArch` reports an exception the CLI did not catch as the process would show it: the stack on
 * stderr and status 1. Read as data, that is one more refusal, so over the CLI the "never throws"
 * law could not fail. The readers of `test/tables/hostile-cli.ts` ask `runArch` to throw instead.
 * Here `compile()` is made to crash on one row of the table, and the law has to say so.
 */
const CRASHES = HOSTILE.find((r) => r.name === "cjk-names")!.source(at(ORIGIN));

/** Which renderer crashes, while a test says so. The CLI catches these itself (`renderArtifact`). */
const planted = vi.hoisted(() => ({ renderer: "" }));

vi.mock("../src/index.js", async (importOriginal) => {
  const core = await importOriginal<typeof import("../src/index.js")>();
  return {
    ...core,
    toDxf: (...args: Parameters<typeof core.toDxf>) => {
      if (planted.renderer === "dxf") throw new TypeError("planted: the DXF writer crashed");
      return core.toDxf(...args);
    },
    renderAscii: (...args: Parameters<typeof core.renderAscii>) => {
      if (planted.renderer === "txt") throw new TypeError("planted: the text renderer crashed");
      return core.renderAscii(...args);
    },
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
    const fixed = (n: number) => String(n) in FIXED_NUMBERS;
    const run = await runLaws({ [reader.name]: reader.read }, { noAcross: true, fixed });
    expect(run.findings.map(findingKey)).toEqual(["cli compile --format=svg | cjk-names | throws"]);
    // The other rows were drawn: the crash is not what every row answers.
    expect(run.answered.get(reader.name)!.length).toBeGreaterThan(10);
  });
});

describe("a crash inside a renderer, which the CLI catches itself", () => {
  const SOURCE = HOSTILE.find((r) => r.name === "same-label")!.source(at(ORIGIN));
  const named = (name: string) => cliReaders().readers.find((r) => r.name === name)!;

  it("`compile` reports it as exit 1 with the message, which the reader throws", async () => {
    const reader = named("cli compile --format=dxf");
    await expect(reader.read(SOURCE)).resolves.toMatchObject({ status: 0 });
    planted.renderer = "dxf";
    try {
      const raw = await runArch(["compile", "-", "--format", "dxf", "--out", "-"], { input: SOURCE });
      expect(raw.status).toBe(1);
      expect(raw.stderr).toContain("planted: the DXF writer crashed");
      await expect(reader.read(SOURCE)).rejects.toThrow("crashed: exit 1, the CLI's internal-error status");
      const run = await runLaws({ [reader.name]: reader.read }, { noAcross: true, phase: "same-label" });
      expect(run.findings.map(findingKey)).toEqual(["cli compile --format=dxf | same-label | throws"]);
    } finally {
      planted.renderer = "";
    }
  });

  it("`preview` reports it as exit 1 with the message, which the reader throws", async () => {
    const reader = named("cli preview --cols");
    await expect(reader.read(SOURCE)).resolves.toMatchObject({ status: 0 });
    planted.renderer = "txt";
    try {
      // Exit 2 with no reason until card RM9.590. What the reader says holds the planted message, so it is this crash.
      await expect(reader.read(SOURCE)).rejects.toThrow(
        /crashed: exit 1, the CLI's internal-error status: .*planted: the text renderer crashed/,
      );
    } finally {
      planted.renderer = "";
    }
  });
});
