/**
 * The landing hero shows a plan WITHOUT its leading comment header, and nothing else about the
 * file changes: `stripHeaderComments` narrows what the page shows, not the file, whose `#z=`
 * permalink still carries it byte for byte. Two things are pinned here that a browser would never
 * notice going wrong:
 *   1. the function's edge cases: a header that is only blank lines away from the code, an inline
 *      `#` on a statement line, a file with no header, a file that is NOTHING but header;
 *   2. that stripping the header is a no-op for the COMPILER: the hero draws the same plan, byte
 *      for byte, and describes it the same way.
 *
 * What the hero's two controls do to the plan is test/docs-home-plan.test.ts's.
 */

import { readFileSync } from "node:fs";
import { describe as vitestDescribe, expect, it } from "vitest";
import { stripHeaderComments } from "../docs-site/.vitepress/theme/strip-header-comments.js";
import { compile, describe } from "../src/index.js";

vitestDescribe("stripHeaderComments", () => {
  it("drops the leading comment block and the blank lines inside it", () => {
    const src = ["# title", "#", "", "# still the header", "", 'plan "P" {', "  units mm", "}"].join("\n");
    expect(stripHeaderComments(src)).toBe(['plan "P" {', "  units mm", "}"].join("\n"));
  });

  it("keeps an inline `#` comment on a code line", () => {
    const src = ["# header", 'plan "P" {', "  grid 50  # partitions are 100 thick", "}"].join("\n");
    expect(stripHeaderComments(src)).toBe(['plan "P" {', "  grid 50  # partitions are 100 thick", "}"].join("\n"));
  });

  it("keeps a comment that sits INSIDE the body, after code has started", () => {
    const src = ["# header", 'plan "P" {', "  # a decision, explained where it is made", "  units mm", "}"].join("\n");
    expect(stripHeaderComments(src)).toBe(
      ['plan "P" {', "  # a decision, explained where it is made", "  units mm", "}"].join("\n"),
    );
  });

  it("returns a file with no header unchanged, byte for byte", () => {
    const src = ['plan "P" {', "  units mm", "}"].join("\n");
    expect(stripHeaderComments(src)).toBe(src);
  });

  it("returns a file that is ONLY comments unchanged — never empty", () => {
    const src = ["# all", "#", "# comment", ""].join("\n");
    expect(stripHeaderComments(src)).toBe(src);
    expect(stripHeaderComments("")).toBe("");
    expect(stripHeaderComments("\n\n")).toBe("\n\n");
  });

  it("tolerates an indented header line", () => {
    expect(stripHeaderComments(["  # indented", 'plan "P" {}'].join("\n"))).toBe('plan "P" {}');
  });
});

/** The hero's plan, read from sync-docs.mjs's HOME_PROOFS.hero. */
const FILE = /hero: \{ file: "([^"]+)", code: "[^"]+" \}/.exec(readFileSync("docs-site/sync-docs.mjs", "utf8"))?.[1];
const SOURCE = readFileSync(FILE ?? "", "utf8").replace(/\r\n/g, "\n");

vitestDescribe("stripping the header is a no-op for the compiler", () => {
  it("the hero's plan opens with a header, so this proves something", () => {
    expect(SOURCE.startsWith("#")).toBe(true);
  });

  it("removes only the leading comment lines, and the plan starts at once", () => {
    const shown = stripHeaderComments(SOURCE);
    const removed = SOURCE.slice(0, SOURCE.length - shown.length);
    expect(removed.split("\n").every((l) => l.trim() === "" || l.trimStart().startsWith("#"))).toBe(true);
    expect(shown.startsWith('plan "')).toBe(true);
  });

  it("draws and describes the same plan: comments never reach the compiler", () => {
    const full = compile(SOURCE, { noCache: true });
    const shown = compile(stripHeaderComments(SOURCE), { noCache: true });
    expect(full.errors).toHaveLength(0);
    expect(shown.errors).toHaveLength(0);
    expect(shown.svg).toBe(full.svg);
    expect(describe(stripHeaderComments(SOURCE))).toEqual(describe(SOURCE));
  });
});
