/** Every workflow a `pull_request` starts cancels the PR's superseded run, and no push, schedule or by-hand run is ever cancelled. */

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DIR = new URL("../.github/workflows/", import.meta.url);
const WORKFLOWS = readdirSync(DIR)
  .filter((f) => /\.ya?ml$/.test(f))
  .map((f) => ({ file: f, text: readFileSync(new URL(f, DIR), "utf8").replace(/\r\n/g, "\n") }));

/** A top-level block of a workflow (`on:`, `concurrency:`), without comments, or "" when it has none. */
function block(text: string, key: string): string {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => new RegExp(`^["']?${key}["']?:`).test(l));
  if (at < 0) return "";
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((l) => /^[^\s#]/.test(l));
  return [lines[at], ...(end < 0 ? rest : rest.slice(0, end))].filter((l) => !/^\s*(?:#|$)/.test(l ?? "")).join("\n");
}

const startedByPr = (text: string) => /\bpull_request(?:_target)?\b/.test(block(text, "on"));

const CANCEL = "${{ github.event_name == 'pull_request' }}";
/** What tells two runs apart when no PR started them: `run_id` never repeats, `ci.yml`'s `sha` is one per push to `main`. */
const GROUP =
  /^(?:ci-)?\$\{\{ github\.workflow \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.(run_id|sha) \}\}$/;

/** What is wrong with a workflow's `concurrency`, or undefined. */
function fault(file: string, text: string): string | undefined {
  const c = block(text, "concurrency");
  const group = /^ {2}group: (.*)$/m.exec(c)?.[1] ?? "";
  const key = GROUP.exec(group)?.[1];
  if (key === undefined) return `${file}: no group of its own per PR and per other run`;
  if (key === "sha" && file !== "ci.yml") return `${file}: a schedule and a push can share a commit; use github.run_id`;
  if (!c.includes(`\n  cancel-in-progress: ${CANCEL}`)) return `${file}: must cancel on pull_request events only`;
  return undefined;
}

describe("workflow concurrency", () => {
  const subject = WORKFLOWS.filter((w) => startedByPr(w.text));

  it("finds the workflows a PR starts", () => {
    expect(subject.map((w) => w.file)).toEqual(
      expect.arrayContaining(["ci.yml", "codeql.yml", "plugin-validate.yml", "action-compile-selftest.yml"]),
    );
  });

  it("each cancels a PR's superseded run and nothing else", () => {
    expect(subject.map((w) => fault(w.file, w.text)).filter((f) => f !== undefined)).toEqual([]);
  });

  it("refuses a missing block, a cancel on every event, and a group two pushes share", () => {
    const wf = (group: string, cancel: string) =>
      `on:\n  pull_request:\n\nconcurrency:\n  group: ${group}\n  cancel-in-progress: ${cancel}\n\njobs:\n`;
    const ok = "${{ github.workflow }}-${{ github.event.pull_request.number || github.run_id }}";
    expect(fault("x.yml", wf(ok, CANCEL))).toBeUndefined();
    expect(fault("x.yml", "on: [pull_request]\n\njobs:\n")).toMatch(/no group/);
    expect(fault("x.yml", wf(ok, "true"))).toMatch(/pull_request events only/);
    expect(fault("x.yml", wf("${{ github.workflow }}-${{ github.ref }}", CANCEL))).toMatch(/no group/);
    expect(fault("x.yml", wf(ok.replace("run_id", "sha"), CANCEL))).toMatch(/run_id/);
    expect(startedByPr("on: [push, pull_request]\njobs:\n")).toBe(true);
    expect(
      startedByPr("on:\n  push:\n  # pull_request later\njobs:\n  a:\n    if: github.event_name == 'pull_request'\n"),
    ).toBe(false);
  });
});
