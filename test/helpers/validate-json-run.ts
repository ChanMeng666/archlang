/**
 * The runner behind the `validate --json` additivity law (PS5.3, `./cli-validate-next.test.ts`):
 * `cmdValidate` in-process (the real CLI command, not a lookalike) with stdout captured, over every
 * shipped example and every defect-corpus file, read from disk so a new file is covered the day it
 * lands.
 */

import { exampleNames } from "./corpus.js";
import { readdirSync, statSync } from "node:fs";
import { cmdValidate } from "../../src/cli/commands-analyze.js";
import { nodeIo, parseArgs } from "../../src/cli/io.js";

/** Every `.arch` file the law covers, as forward-slash paths from the repository root, sorted. */
export function validateJsonFiles(): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir)
      .sort()
      .flatMap((f) => {
        const p = `${dir}/${f}`;
        return statSync(p).isDirectory() ? walk(p) : f.endsWith(".arch") ? [p] : [];
      });
  const examples = exampleNames()
    .sort()
    .map((f) => `examples/${f}`);
  return [...examples, ...walk("test/defect-corpus")];
}

/**
 * `stdout` without the `summary` key `lint`/`validate --json` open with (PS7.6), byte for byte.
 * The digest laws that hash `validate --json` (`keep-byte-identity`, `keep-digests`) were pinned
 * before the key existed: they measure everything BUT the key, so no pin is re-blessed and the
 * summary is covered where it belongs, by `./lint-summary.test.ts`.
 */
export const withoutSummary = (stdout: string): string => stdout.replace(/^\{\n {2}"summary": "[^"\n]*",\n/, "{\n");

/**
 * `stdout` without the `"stage": "<stage>"` key PS7.1 appends LAST to every `validate --json`
 * diagnostic and intent violation, byte for byte. Only a string-valued `stage` key is removed, and
 * only as the last key of its object, so `--stage`'s `at_stage` block (an object) is never touched.
 */
export const withoutStageKeys = (stdout: string): string =>
  stdout.replace(/,\n +"stage": "(?:brief|rooms|walls|openings|fixtures|drafting)"(?=\n +\})/g, "");

/**
 * `stdout` without the `"rule": { … }` object RM1.6b adds to a lint warning raised against a
 * ruleset number, byte for byte: the key, its value and the comma before it. Run AFTER
 * {@link withoutStageKeys}, so `rule` is the last key of its diagnostic. The closing brace is the
 * first line indented exactly as the key (a nested `also` entry closes deeper), found by
 * `indexOf`, never a lazy regex over compiler output.
 */
export const withoutRuleKeys = (stdout: string): string => withoutObjectKeys(stdout, "rule");

/**
 * `stdout` without the `"overprint": { … }` object AL6 adds to a `W_ANNOTATION_OVERLAP` warning
 * (after `rule`), byte for byte, the same way as {@link withoutRuleKeys}: its `over` entries close
 * deeper than the key, so the first line indented exactly as the key is its own closing brace.
 */
export const withoutOverprintKeys = (stdout: string): string => withoutObjectKeys(stdout, "overprint");

/** `stdout` without the `"values": { … }` object AF125 adds after `overprint`, in the same way. */
export const withoutValuesKeys = (stdout: string): string => withoutObjectKeys(stdout, "values");

/**
 * `stdout` without every `"see": [ … ]` member, byte for byte: the key, its multi-line list and
 * the comma before it, wherever it stands (a `"see": []` written on one line is not matched).
 * Sound for the digest view because AF43's `withSee` (`src/spec-reference.ts`) is the only writer
 * of a `see` key in `validate --json`: it appends a non-empty topic list LAST to `next`, so what
 * is removed is exactly what AF43 added. `../spec-reference.test.ts` ("validate --json: next.see
 * is the code's topics, last") holds that over the defect corpus.
 */
export const withoutSeeKeys = (stdout: string): string => withoutObjectKeys(stdout, "see", "[");

/** `stdout` without every `"<key>": { … }` (or `[ … ]`) member and the comma before it (see above). */
function withoutObjectKeys(stdout: string, key: string, open: "{" | "[" = "{"): string {
  const shut = open === "{" ? "}" : "]";
  let out = "";
  let from = 0;
  for (;;) {
    const at = stdout.indexOf(`"${key}": ${open}\n`, from);
    if (at < 0) return out + stdout.slice(from);
    const lineStart = stdout.lastIndexOf("\n", at) + 1;
    const indent = stdout.slice(lineStart, at);
    const close = stdout.indexOf(`\n${indent}${shut}`, at);
    // `,\n` + indent before the key: the comma ends the previous key's line.
    if (!/^ +$/.test(indent) || close < 0 || stdout.slice(lineStart - 2, lineStart) !== ",\n")
      throw new Error(`without "${key}": an unexpected "${key}" at byte ${at}`);
    out += stdout.slice(from, lineStart - 2);
    from = close + 1 + indent.length + 1;
  }
}

/**
 * What the digest laws that hash `validate --json` (`keep-byte-identity` K1, `keep-digests` K3)
 * measure: the output without the keys added after their pins (PS7.6's `summary`, PS7.1's
 * `stage`, RM1.6b's `rule`, AL6's `overprint`, AF125's `values`, AF43's `next.see`), so no pin is re-blessed.
 * `summary` is held by `../lint-summary.test.ts` (the corpus, cut at 200 bytes); `rule`, `overprint`, `values` and `stage` in
 * `validate --json` by its corpus test "the lint diagnostics equal lint()'s with their rule and
 * overprint, then a stage", which compares every lint diagnostic with
 * `diagnosticToJson(src, d, { rule: diagnosticRule, overprint: diagnosticOverprint })` and needs a
 * warning to carry each.
 */
export const validateDigestView = (stdout: string): string =>
  withoutSeeKeys(withoutRuleKeys(withoutOverprintKeys(withoutValuesKeys(withoutStageKeys(withoutSummary(stdout))))));

/** Run `validate <argv…>` in-process; return its exit code and everything it wrote to stdout. */
export function runValidate(argv: string[]): { exit: number; stdout: string } {
  let stdout = "";
  const write = process.stdout.write.bind(process.stdout);
  const writeErr = process.stderr.write.bind(process.stderr);
  process.stdout.write = ((chunk: string | Uint8Array): boolean => {
    stdout += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = (() => true) as typeof process.stderr.write;
  try {
    return { exit: cmdValidate(parseArgs(argv), nodeIo()), stdout };
  } finally {
    process.stdout.write = write;
    process.stderr.write = writeErr;
  }
}
