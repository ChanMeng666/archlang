/**
 * The docs site's Docs menu and sidebar are grouped by what a visitor wants to do (card RM9.231):
 * try it, have your AI draw a plan, change a plan, put a plan on a website, look something up, with
 * the contributors' "Design" group last in the sidebar. Held here, from `config.ts`'s source: the top
 * nav keeps its five slots (public-surfaces PS-D6); both lists name their groups from the one
 * `TASK_GROUPS` table, in its order; every sidebar group starts folded, so only the current page's
 * group is open (VitePress opens the group holding the active link); a menu group links only pages
 * its sidebar group also holds; no page is listed twice in either; and every hand-written docs page
 * but the home, privacy and terms pages is in the sidebar.
 *
 * Source-level on purpose, like test/docs-topics.test.ts: the e2e suite proves the built sidebar
 * opens the right group (docs-site/e2e/routes.spec.ts); this fails in `check:quick`.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const config = read("docs-site/.vitepress/config.ts");

/** `TASK_GROUPS`' keys and words, in their order. */
const taskGroups = [
  ...(/const TASK_GROUPS = \{\n([\s\S]*?)\n\} as const;/.exec(config)?.[1] ?? "").matchAll(/^\s+(\w+): "([^"]+)",$/gm),
].map((m) => ({ key: m[1]!, text: m[2]! }));

const nav = /nav: \[([\s\S]*?)\n {4}\],\n {4}sidebar:/.exec(config)?.[1] ?? "";
/** The Docs menu: from its `text: "Docs"` to the next top-level slot. */
const docsMenu = (/text: "Docs",([\s\S]*)/.exec(nav)?.[1] ?? "").split(/\{ text: "Playground"/)[0] ?? "";
const sidebar = /sidebar: \[([\s\S]*?)\n {4}\],/.exec(config)?.[1] ?? "";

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
    expect(taskGroups.map((g) => g.key)).toEqual(["tryIt", "ai", "change", "web", "lookUp"]);
    expect(menuGroups.length).toBeGreaterThan(0);
    expect(sideGroups.length).toBeGreaterThan(0);
  });

  it("keeps the five top-level slots (PS-D6)", () => {
    const top = [...nav.matchAll(/^ {6}\{ text: "([^"]+)"/gm)].map((m) => m[1]);
    // "Docs" opens a block of its own, so its `text:` sits on the next line.
    expect(nav).toMatch(/^ {6}\{\n {8}text: "Docs",$/m);
    expect(top).toEqual(["Try it", "Gallery", "Playground", "GitHub"]);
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

  it("has every hand-written docs page but home, privacy and terms in the sidebar", () => {
    const sync = read("docs-site/sync-docs.mjs");
    const pages = [
      ...(/const SITE_PAGES = \[([\s\S]*?)\n\];/.exec(sync)?.[1] ?? "").matchAll(/\["[^"]+",\s*"([^"]+)\.md"\]/g),
    ]
      .map((m) => `/${m[1]}`)
      .filter((r) => !["/index", "/privacy", "/terms"].includes(r));
    expect(pages.length).toBeGreaterThan(10);
    const linked = new Set(sideGroups.flatMap((g) => g.links));
    expect(pages.filter((p) => !linked.has(p))).toEqual([]);
  });
});
