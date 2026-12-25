/**
 * A `profile` that is no built-in lint profile is refused with `E_UNKNOWN_PROFILE` before any rule
 * runs (card CR10b), by `lint()`, `lintWithCoverage()`, `lintCoverage()` and `lintReport()`.
 *
 * It used to fall back to the default ruleset in silence, so a caller who misspelt a profile read
 * the plan as clean under it. The CLI and the hosted servers check the name first and never reach
 * this (`test/cli-narrow.test.ts`, `packages/mcp-worker/test/check.test.ts`).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_CATALOG, LINT_PROFILE_NAMES, lint, lintCoverage, lintReport, lintWithCoverage } from "../src/index.js";

const SRC = readFileSync("examples/studio.arch", "utf8");
const TYPO = "uk-residental-advisory";
/** A profile only a JavaScript caller can pass (the types refuse it). */
const loose = (v: unknown): string => v as string;

describe("E_UNKNOWN_PROFILE: a lint profile that does not exist", () => {
  it("is catalogued, as an error", () => {
    expect(ERROR_CATALOG.E_UNKNOWN_PROFILE?.severity).toBe("error");
  });

  it("is the one diagnostic, at byte 0, naming the profiles and the near one", () => {
    const { diagnostics, coverage } = lintWithCoverage(SRC, { profile: TYPO });
    expect(diagnostics).toEqual([
      {
        code: "E_UNKNOWN_PROFILE",
        severity: "error",
        message: `Unknown lint profile "${TYPO}", so no rule ran (available: ${LINT_PROFILE_NAMES.join(", ")})`,
        span: { start: 0, end: 0 },
        hints: ['Did you mean "uk-residential-advisory"?'],
      },
    ]);
    expect(coverage).toBeNull();
    expect(lint(SRC, { profile: TYPO })).toEqual(diagnostics);
  });

  it("the name its hint gives is accepted", () => {
    const hint = lint(SRC, { profile: TYPO })[0]!.hints![0]!;
    const name = /"([^"]+)"/.exec(hint)![1]!;
    expect(lint(SRC, { profile: name }).some((d) => d.severity === "error")).toBe(false);
  });

  it("every built-in profile, no profile and the empty string are no error", () => {
    for (const profile of LINT_PROFILE_NAMES)
      expect(
        lint(SRC, { profile }).filter((d) => d.severity === "error"),
        profile,
      ).toEqual([]);
    const plain = lint(SRC);
    for (const none of [undefined, "", loose(null)]) expect(lint(SRC, { profile: none })).toEqual(plain);
  });

  it("a name every object has, another case and a stray space are unknown too", () => {
    for (const profile of ["constructor", "toString", "__proto__", "UK-Residential-Advisory", "residential-basic "])
      expect(
        lint(SRC, { profile }).map((d) => d.code),
        profile,
      ).toEqual(["E_UNKNOWN_PROFILE"]);
  });

  it("a value that is not a string is refused by its type", () => {
    const said = (v: unknown) => lint(SRC, { profile: loose(v) }).map((d) => d.message.split(",")[0]);
    expect(said(3)).toEqual(["Unknown lint profile (a number"]);
    expect(said(["residential-basic"])).toEqual(["Unknown lint profile (an object"]);
    // Falsy, and once the default ruleset for that: only `undefined`, `null` and `""` are no profile.
    for (const v of [0, Number.NaN]) expect(said(v), String(v)).toEqual(["Unknown lint profile (a number"]);
    expect(said(false)).toEqual(["Unknown lint profile (a boolean"]);
  });

  it("an object is told where numbers go; an array or a number gets no hint", () => {
    const hints = (v: unknown) => lint(SRC, { profile: loose(v) })[0]!.hints;
    expect(hints({ minDoorWidthMm: 800 })).toEqual([
      "Pass numbers of your own as `ruleset`; `profile` takes a built-in name.",
    ]);
    expect(hints(["residential-basic"])).toBeUndefined();
    expect(hints(3)).toBeUndefined();
  });

  it("a name of the caller's own stops the run even with a ruleset; the ruleset alone runs", () => {
    const ruleset = { minRoomAreaM2: 1000 };
    for (const profile of ["house-rules", "default"])
      expect(
        lint(SRC, { profile, ruleset }).map((d) => d.code),
        profile,
      ).toEqual(["E_UNKNOWN_PROFILE"]);
    expect(lint(SRC, { ruleset }).some((d) => d.severity === "error")).toBe(false);
  });

  it("lintCoverage() is null, as for a plan that does not resolve", () => {
    expect(lintCoverage(SRC, { profile: TYPO })).toBeNull();
    expect(lintCoverage(SRC)).not.toBeNull();
  });

  it("a long name is cut to 64 characters and gets no did-you-mean", () => {
    const [d] = lint(SRC, { profile: "x".repeat(1_000_000) });
    expect(d!.message).toContain(`"${"x".repeat(64)}"…`);
    expect(d!.message.length).toBeLessThan(400);
    expect(d!.hints).toBeUndefined();
  });

  it("a bad ruleset number beside it is reported too, after it", () => {
    expect(lint(SRC, { profile: TYPO, ruleset: { tolMm: Number.NaN } }).map((d) => d.code)).toEqual([
      "E_UNKNOWN_PROFILE",
      "E_RULESET_VALUE",
    ]);
  });

  it("lintReport() is not ok, and lays the fault on the arguments, on a sound plan and on a broken one", () => {
    for (const src of [SRC, 'plan "E" { room }']) {
      const r = lintReport(src, { profile: TYPO });
      expect([r.ok, r.error_kind, r.coverage]).toEqual([false, "arguments", undefined]);
      expect(r.diagnostics.map((d) => d.code)).toEqual(["E_UNKNOWN_PROFILE"]);
    }
    expect(lintReport('plan "E" { room }').error_kind).toBe("source");
  });
});
