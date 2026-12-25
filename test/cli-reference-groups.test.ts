/** the CLI reference's stage table — every command once, each link at its own heading; a forgotten command stops the generator. */

import { expect, it } from "vitest";
// @ts-expect-error plain .mjs module without declarations
import { headingIds } from "../docs-site/link-rewrite.mjs";
import { commandGroups, renderCliReference } from "../scripts/gen-cli-reference.js";
import { buildManifest } from "../src/manifest.js";

const COMMANDS = buildManifest("0.0.0").commands;

it("names every command once, before the first command's own section", () => {
  const top = renderCliReference().split("\n## Commands\n")[0]!;
  const linked = [...top.matchAll(/\[`([a-z]+)`\]\(#archlang-/g)].map((m) => m[1]!);
  expect(linked.sort()).toEqual(COMMANDS.map((c) => c.name).sort());
});

it("every link lands on a heading of the page, a command with an alias too", () => {
  const page = renderCliReference();
  expect(page).toContain("(#archlang-new-alias-init)");
  // The site's id and GitHub's anchor: the page is read in both places.
  const ids = headingIds(page) as { vp: string; gh: string }[];
  const links = [...page.matchAll(/\]\(#([^)]+)\)/g)].map((m) => m[1]!);
  expect(links.length).toBeGreaterThanOrEqual(COMMANDS.length);
  for (const kind of ["vp", "gh"] as const) expect(links.filter((l) => !ids.some((h) => h[kind] === l))).toEqual([]);
});

it("refuses a command that is missing, listed twice or gone", () => {
  const stages = (...commands: string[]) => [{ stage: "S", commands }];
  const two = [{ name: "a" }, { name: "b", aliases: ["c"] }];
  expect(commandGroups(two, stages("a", "b"))).toEqual(["| S | [`a`](#archlang-a), [`b`](#archlang-b-alias-c) |"]);
  expect(() => commandGroups(two, stages("a"))).toThrow("b is in no stage");
  expect(() => commandGroups(two, stages("a", "b", "a"))).toThrow("a is listed twice");
  expect(() => commandGroups(two, stages("a", "b", "x"))).toThrow("x is no command");
});
