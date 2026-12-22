/** release:ship refuses a PR the owner's yes and the review do not cover, and reads only the newest run of the workflow it waits for. */

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error — zero-dependency .mjs with JSDoc types, no declaration file
import { later, PACKAGES, parseArgs, prRefusals, runState } from "../scripts/release-ship.mjs";

const SHA = "a".repeat(40);
const WORDS = "发布新版本";
const pull = (over: object = {}) => ({
  state: "open",
  merged: false,
  draft: false,
  body: `Owner: ${WORDS}`,
  base: { ref: "main" },
  head: { ref: "release/1.76.0", sha: SHA, repo: { full_name: "ChanMeng666/archlang" } },
  ...over,
});
const review = (over: object = {}) => ({ author_association: "OWNER", body: `reviewed ${SHA}\n\nmerge`, ...over });
const refusals = (pr: object, comments: object[] = [review()]) => prRefusals(pr, comments, { sha: SHA, yes: WORDS });

describe("release:ship", () => {
  it("ships a reviewed release PR that quotes the owner, and one already merged", () => {
    expect(refusals(pull())).toEqual([]);
    expect(refusals(pull({ state: "closed", merged: true }))).toEqual([]);
  });

  it.each([
    ["no quote of the owner", pull({ body: "Release" }), [review()], /owner's words/],
    ["an empty body", pull({ body: null }), [review()], /owner's words/],
    ["closed unmerged", pull({ state: "closed" }), [review()], /closed/],
    ["draft", pull({ draft: true }), [review()], /draft/],
    ["another base", pull({ base: { ref: "next" } }), [review()], /base/],
    ["a fork", pull({ head: { ...pull().head, repo: { full_name: "x/archlang" } } }), [review()], /repository/],
    ["an ordinary branch", pull({ head: { ...pull().head, ref: "fix/x" } }), [review()], /release\/<version>/],
    ["a moved head", pull({ head: { ...pull().head, sha: "b".repeat(40) } }), [review()], /not the reviewed/],
    ["no review", pull(), [], /reviewed/],
    ["a review of another head", pull(), [review({ body: `reviewed ${"b".repeat(40)}` })], /reviewed/],
    ["a stranger's review", pull(), [review({ author_association: "NONE" })], /reviewed/],
    ["a review line that is not first", pull(), [review({ body: `ok\nreviewed ${SHA}` })], /reviewed/],
  ] as [string, object, object[], RegExp][])("refuses %s", (_, pr, comments, why) => {
    const got = refusals(pr, comments);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatch(why);
  });

  it("asks for the number, the full head and the owner's words", () => {
    expect(parseArgs(["7", "--sha", SHA, "--yes", WORDS])).toEqual({ pr: 7, sha: SHA, yes: WORDS, out: undefined });
    expect(() => parseArgs(["--sha", SHA, "--yes", WORDS])).toThrow(/number/);
    expect(() => parseArgs(["7", "--sha", "abc123", "--yes", WORDS])).toThrow(/40/);
    expect(() => parseArgs(["7", "--sha", SHA])).toThrow(/owner's words/);
  });

  it("judges the newest run of the named workflow", () => {
    const run = (id: number, conclusion: string | null, path = "release.yml") => ({
      id,
      path: `.github/workflows/${path}`,
      status: conclusion === null ? "in_progress" : "completed",
      conclusion,
    });
    expect(runState([], "release.yml").state).toBe("waiting");
    expect(runState([run(1, "success"), run(2, null)], "release.yml").state).toBe("waiting");
    expect(runState([run(2, "success"), run(1, "failure")], "release.yml").state).toBe("green");
    expect(runState([run(1, "cancelled")], "release.yml").state).toBe("red");
    expect(runState([run(1, "success", "ci.yml")], "release.yml").state).toBe("waiting");
  });

  it("reads back the packages release.yml verifies, and names files that exist", () => {
    const root = new URL("../", import.meta.url);
    const text = (p: string) => readFileSync(new URL(p, root), "utf8");
    const listed = /for dir in (.+); do/.exec(text(".github/workflows/release.yml"))?.[1]?.split(" ");
    expect([...PACKAGES].sort()).toEqual([...(listed ?? [])].sort());
    for (const f of ["release.yml", "publish-openvsx.yml", "ci.yml"])
      expect(existsSync(new URL(`.github/workflows/${f}`, root)), f).toBe(true);
    expect(text(".github/workflows/release.yml")).toContain("name: openai-plugin");
    expect([later("1.10.0", "1.9.9"), later("1.9.9", "1.9.9")]).toEqual([true, false]);
  });
});
