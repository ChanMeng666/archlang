/**
 * The docs site's Docs menu and sidebar are grouped by what a visitor wants to do (card RM9.231):
 * try it, have your AI draw a plan, change a plan, put a plan on a website, look something up, with
 * the contributors' "Design" group last in the sidebar. Held here, from `config.ts`'s source: the top
 * nav keeps its six slots (public-surfaces PS-D6, value-first.md § 3); both lists name their groups from the one
 * `TASK_GROUPS` table, in its order; every sidebar group starts folded, so only the current page's
 * group is open (VitePress opens the group holding the active link); a menu group links only pages
 * its sidebar group also holds; no page is listed twice in either; and every docs page, hand-written
 * or copied from `docs/`, is in the sidebar but the few `NOT_IN_SIDEBAR` names with a reason.
 *
 * Source-level on purpose, like test/docs-topics.test.ts: the e2e suite proves the built sidebar
 * opens the right group (docs-site/e2e/routes.spec.ts); this fails in `check:quick`.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const config = read("docs-site/.vitepress/config.ts");

/** The text between `start` and the next `end` after it (indexOf slicing, no lazy regex: CodeQL). */
function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = from < 0 ? -1 : text.indexOf(end, from + start.length);
  if (to < 0) throw new Error(`no ${JSON.stringify(start)} … ${JSON.stringify(end)}`);
  return text.slice(from + start.length, to);
}

/** `TASK_GROUPS`' keys and words, in their order. */
const taskGroups = [
  ...between(config, "const TASK_GROUPS = {\n", "\n} as const;").matchAll(/^\s+(\w+): "([^"]+)",$/gm),
].map((m) => ({ key: m[1]!, text: m[2]! }));

const nav = between(config, "\n    nav: [", "\n    ],\n    sidebar: [");
/** The Docs menu: from its `text: "Docs"` to the next top-level slot. */
const docsMenu = between(nav, 'text: "Docs",', '{ text: "Playground"');
const sidebar = between(config, "\n    sidebar: [", "\n    ],");

interface Group {
  /** A `TASK_GROUPS` key, or the literal heading for a group named in place ("Design"). */
  name: string;
  collapsed: boolean;
  links: string[];
}

/** The groups of a menu or sidebar block, each with its links, in source order. */
function groups(block: string): Group[] {
  const out: Group[] = [];
  for (const line of block.split("\n")) {
    const head = /^\s+text: (?:TASK_GROUPS\.(\w+)|"([^"]+)"),$/.exec(line);
    if (head) {
      out.push({ name: head[1] ?? head[2]!, collapsed: false, links: [] });
      continue;
    }
    const g = out[out.length - 1];
    if (!g) continue;
    if (/^\s+collapsed: true,$/.test(line)) g.collapsed = true;
    for (const m of line.matchAll(/link: "([^"]+)"/g)) g.links.push(m[1]!);
    if (line.includes("...ADRS")) g.links.push("...ADRS");
  }
  return out;
}

const menuGroups = groups(docsMenu);
const sideGroups = groups(sidebar);

describe("the Docs menu and the sidebar, grouped by task", () => {
  it("parses the table and both lists (the guards below are not vacuous)", () => {
    expect(taskGroups.map((g) => g.key)).toEqual(["start", "ai", "change", "web", "lookUp"]);
    expect(menuGroups.length).toBeGreaterThan(0);
    expect(sideGroups.length).toBeGreaterThan(0);
  });

  it("keeps the six top-level slots (PS-D6, value-first.md § 3)", () => {
    const top = [...nav.matchAll(/^ {6}\{ text: "([^"]+)"/gm)].map((m) => m[1]);
    // "Docs" opens a block of its own, so its `text:` sits on the next line.
    expect(nav).toMatch(/^ {6}\{\n {8}text: "Docs",$/m);
    expect(top).toEqual(["Try it", "What it's for", "Gallery", "Playground", "GitHub"]);
  });

  it("names the menu's groups from TASK_GROUPS, in its order", () => {
    expect(menuGroups.map((g) => g.name)).toEqual(taskGroups.map((g) => g.key));
  });

  it("names the sidebar's groups from TASK_GROUPS, in its order, with Design last", () => {
    expect(sideGroups.map((g) => g.name)).toEqual([...taskGroups.map((g) => g.key), "Design"]);
  });

  it("folds every sidebar group, so only the current page's group opens", () => {
    for (const g of sideGroups) expect(g.collapsed, `${g.name} is not \`collapsed: true\``).toBe(true);
  });

  it("links from each menu group only pages its sidebar group holds", () => {
    for (const m of menuGroups) {
      const side = sideGroups.find((s) => s.name === m.name);
      expect(side, m.name).toBeDefined();
      expect(
        m.links.filter((l) => !side!.links.includes(l)),
        `${m.name}: in the menu group but not in the sidebar group`,
      ).toEqual([]);
    }
  });

  it("lists no page twice in either", () => {
    for (const [label, gs] of [
      ["menu", menuGroups],
      ["sidebar", sideGroups],
    ] as const) {
      const all = gs.flatMap((g) => g.links);
      expect(
        all.filter((l, i) => all.indexOf(l) !== i),
        `${label} lists these twice`,
      ).toEqual([]);
    }
  });

  it("opens what it's for from the sidebar's first group, and from its own slot, not the menu (card RM9.874)", () => {
    expect(sideGroups[0]!.links.slice(0, 2)).toEqual(["/start", "/use-cases"]);
    expect(menuGroups.flatMap((g) => g.links)).not.toContain("/use-cases");
  });

  it("opens the words in pictures from the first group, in the menu and the sidebar (card RM9.235)", () => {
    // A reader with no background meets the words first, so the page sits with the first steps.
    for (const [label, gs] of [
      ["menu", menuGroups],
      ["sidebar", sideGroups],
    ] as const) {
      expect(gs[0]!.name, label).toBe("start");
      expect(gs[0]!.links, label).toContain("/words");
    }
  });

  it("opens what it can do, in pictures, right after the words in pictures (card RM9.243)", () => {
    for (const [label, gs] of [
      ["menu", menuGroups],
      ["sidebar", sideGroups],
    ] as const) {
      const links = gs[0]!.links;
      expect(links.indexOf("/features"), label).toBe(links.indexOf("/words") + 1);
    }
  });

  /** Pages left out of the sidebar on purpose, each with the reason; held to still exist below. */
  const NOT_IN_SIDEBAR: Record<string, string> = {
    "/index": "the home page: the site title opens it",
    "/privacy": "linked from the footer",
    "/terms": "linked from the footer",
    "/axonometric": "the deprecated axonometric view, removed at 2.0 (ADR 0021): not offered as a way in",
  };

  it("has every docs page in the sidebar: the hand-written ones and those copied from docs/", () => {
    const sync = read("docs-site/sync-docs.mjs");
    const routes = (table: string): string[] =>
      [...between(sync, `const ${table} = [\n`, "\n];").matchAll(/\["[^"]+",\s*"([^"]+)\.md"\],/g)].map(
        (m) => `/${m[1]}`,
      );
    const hand = routes("SITE_PAGES");
    const copied = routes("PAGES");
    expect(hand).toContain("/extend");
    expect(copied).toContain("/reference");
    const pages = [...hand, ...copied];
    // Every row of both tables was read (a row the pattern missed would drop out of this guard unseen).
    expect(pages.length).toBe(
      (between(sync, "const SITE_PAGES = [\n", "\n];").match(/^ {2}\[/gm) ?? []).length +
        (between(sync, "const PAGES = [\n", "\n];").match(/^ {2}\[/gm) ?? []).length,
    );
    expect(
      Object.keys(NOT_IN_SIDEBAR).filter((p) => !pages.includes(p)),
      "stale NOT_IN_SIDEBAR rows",
    ).toEqual([]);
    const linked = new Set(sideGroups.flatMap((g) => g.links));
    expect(pages.filter((p) => !linked.has(p) && NOT_IN_SIDEBAR[p] === undefined)).toEqual([]);
    expect(
      Object.keys(NOT_IN_SIDEBAR).filter((p) => linked.has(p)),
      "in the sidebar after all: drop it from NOT_IN_SIDEBAR",
    ).toEqual([]);
  });
});
