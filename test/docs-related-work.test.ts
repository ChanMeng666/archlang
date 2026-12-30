/** Related work links each design idea to its reading and each open question to a public backlog entry. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parseEntries } from "../scripts/gen-backlog-index.js";

const page = readFileSync("docs/related-work.md", "utf8").replaceAll("\r\n", "\n");

it("gives a source, a reading method and a limit for every row", () => {
  const rows = page.split("\n").filter((line) => line.startsWith("|"));
  expect(rows[0]).toBe("| Part and source | Idea in ArchLang | Read | Not read here |");
  expect(rows.length).toBeGreaterThan(2);
  for (const row of rows.slice(2)) {
    const cells = row
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    expect(cells, row).toHaveLength(4);
    expect(cells, row).not.toContain("");
    expect(cells[0], row).toMatch(/\[[^[\]]+\]\(https:\/\/[^)\s]+\)/);
    for (const [, href] of row.matchAll(/\]\(([^()]*)\)/g)) {
      const url = new URL(href!);
      if (url.hostname === "github.com") {
        expect(url.pathname, row).toMatch(/^\/[^/]+\/[^/]+\/blob\/[a-f0-9]{40}\/.+/);
        expect(url.hash, row).toMatch(/^#L\d+-L\d+$/);
      }
    }
    expect(["source", "paper", "documentation", "retelling"], row).toContain(cells[2]);
  }
});

it("points each question at a distinct open entry and exposes the page from the README", () => {
  const entries = parseEntries(readFileSync("docs/backlog.md", "utf8"));
  const open = new Set(entries.filter((e) => e.status === "todo" || e.status === "parked").map((e) => e.anchor));
  const section = page.split("## Open questions\n")[1];
  expect(section).toBeDefined();
  const questions = section!.trim().split("\n");
  expect(questions.length).toBeGreaterThanOrEqual(5);
  expect(questions.length).toBeLessThanOrEqual(8);
  for (const line of questions) {
    expect(line).toMatch(/^- .+\?$/);
    const target = /\]\(backlog\.md#([^)\s]+)\)/.exec(line);
    expect(target, line).toBeTruthy();
    const anchor = target![1]!;
    expect(open.has(anchor), line).toBe(true);
    open.delete(anchor);
  }
  expect(readFileSync("README.md", "utf8")).toContain("](https://archlang.uk/related-work)");
});
