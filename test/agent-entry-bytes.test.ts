/**
 * The agent entry files (every `SKILL.md`, the Cursor rule, the Copilot and Gemini instructions) only shrink.
 *
 * A host loads these files into an agent's context, some on every turn, so their size is a cost
 * that nothing else measures. Card AF45 set the baseline below from the tree it merged; the test
 * fails when a file grows past its number, and when a file shrinks by more than the slack without the
 * number following it down, so the baseline stays a ratchet rather than a loose ceiling. Raising a
 * number is the owner's, like any budget or baseline (`docs/agents/iron-laws.md`: "A raise of any
 * budget ... stays the owner's"; `docs/agents/cloud.md` § Owner-only). Splitting the skills by task stays with card AF34.
 *
 * The second block pins that each host installs one copy of each skill: the repository's `skills/`
 * (what `npx skills add` reads), the Claude plugin folder and the Cursor plugin folder each hold every
 * skill name once. The `skills` CLI also finds the plugin folders' copies through
 * `.claude-plugin/marketplace.json`, and keeps the first skill of a name it meets, so it still installs
 * one copy (the `skills` package 1.11.0, its own `docs/creating-skills.md` § Custom Discovery Paths;
 * `npx skills add <repo> --list` lists five).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { walkFiles } from "./helpers/corpus.js";

/** UTF-8 bytes with LF line ends, so a Windows checkout measures the same. */
const bytesOf = (path: string): number => Buffer.byteLength(readFileSync(path, "utf8").replace(/\r\n/g, "\n"), "utf8");

/** Measured on the AF45 tree. Lower a number when a PR shrinks its file; raising one is the owner's. */
const BASELINE: Readonly<Record<string, number>> = {
  "skills/archlang/SKILL.md": 37268,
  "skills/archlang-brief-to-plan/SKILL.md": 8193,
  "skills/archlang-edit-plan/SKILL.md": 10919,
  "skills/archlang-export/SKILL.md": 5503,
  "skills/archlang-review-plan/SKILL.md": 4400,
  "plugins/archlang-cursor/rules/archlang.mdc": 4160,
  "integrations/copilot/copilot-instructions.md": 4029,
  "integrations/copilot/archlang.instructions.md": 4058,
};

/** How far a file may sit under its number before the number must follow it down. */
const SLACK = 256;

/** Every skill source and every Cursor rule and Copilot file the generator writes. */
const ENTRY_FILES = [
  ...walkFiles("skills", (n) => n === "SKILL.md"),
  ...walkFiles("plugins/archlang-cursor/rules", (n) => n.endsWith(".mdc")),
  ...walkFiles("integrations/copilot", (n) => n.endsWith(".md")),
]
  .map((p) => p.replace(/\\/g, "/"))
  .sort();

describe("agent entry files: the byte ratchet", () => {
  it("has a baseline for every entry file and no stale one", () => {
    expect(Object.keys(BASELINE).sort()).toEqual(ENTRY_FILES);
  });

  it.each(ENTRY_FILES)("%s does not grow past its baseline", (file) => {
    const bytes = bytesOf(file);
    expect(
      bytes,
      `${file}: ${bytes} bytes > baseline ${BASELINE[file]}; trim it, or ask the owner`,
    ).toBeLessThanOrEqual(BASELINE[file]!);
    expect(BASELINE[file]! - bytes, `${file} shrank to ${bytes} bytes: lower its baseline`).toBeLessThanOrEqual(SLACK);
  });
});

/** The skill names a folder holds, from each `SKILL.md`'s frontmatter, at any depth. */
function skillNamesUnder(root: string): string[] {
  return walkFiles(root, (n) => n === "SKILL.md").map((p) => {
    const name = /^name:\s*(\S+)\s*$/m.exec(readFileSync(p, "utf8"))?.[1];
    if (!name) throw new Error(`${p}: no name in its frontmatter`);
    return name;
  });
}

describe("each host installs one copy of each skill", () => {
  const sources = skillNamesUnder("skills").sort();

  it("the sources name each skill once", () => {
    expect(sources.length).toBeGreaterThan(1);
    expect(new Set(sources).size).toBe(sources.length);
  });

  it.each(["plugins/archlang", "plugins/archlang-cursor"])("%s holds every skill exactly once", (root) => {
    expect(skillNamesUnder(root).sort()).toEqual(sources);
  });
});
