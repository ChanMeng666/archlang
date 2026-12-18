/**
 * `site-shared/community.json` is the single source of the package list (card RM9.205, RM-D288): every
 * official package and every community project built on ArchLang. This pins that the README, the
 * docs site's /extend page, `llms.txt` and the served `docs-site/public/community.json` are exactly
 * what `gen:doors` writes from it, that every community entry carries its author, tier and the
 * independence marking, and that the official list names every published workspace package.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyBlock,
  END,
  generatedNote,
  loadCommunity,
  PAGE_SURFACES,
  renderBlock,
  SERVED,
  SOURCE,
  START,
  servedJson,
  SURFACES,
  templatedPage,
  templateText,
} from "../scripts/community-list.js";
import { doorsTemplateText, loadDoors, README_SURFACE, readmeFill } from "../scripts/gen-doors.js";
import { linkableExamples } from "../scripts/readme-permalinks.js";
// @ts-expect-error a plain .mjs module, outside the TypeScript program
import { headingIds } from "../docs-site/link-rewrite.mjs";

const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const c = loadCommunity();
const doors = loadDoors();

describe("community.json", () => {
  /** Every public workspace package, from the root `workspaces` globs (`dir/*` one level deep). */
  const workspaces = (JSON.parse(read("package.json")) as { workspaces: string[] }).workspaces.flatMap((w) =>
    w.endsWith("/*")
      ? readdirSync(w.slice(0, -2), { withFileTypes: true })
          .filter((d) => d.isDirectory() && existsSync(`${w.slice(0, -2)}/${d.name}/package.json`))
          .map((d) => `${w.slice(0, -2)}/${d.name}`)
      : [w],
  );
  const pkg = (dir: string) =>
    JSON.parse(read(`${dir}/package.json`)) as {
      name: string;
      private?: boolean;
      license?: string;
      publisher?: string;
    };

  it("lists the core and every published workspace package as official, with its licence", () => {
    const byName = new Map(c.official.map((e) => [e.name, e]));
    for (const dir of [".", ...workspaces]) {
      const p = pkg(dir);
      if (p.private === true) continue;
      expect(byName.get(p.name)?.licence, `${dir} (${p.name})`).toBe(p.license);
    }
    expect(workspaces).toContain("packages/mcp");
  });

  it("takes the VS Code and MCP doors from doors.json, not retyped", () => {
    const vscode = c.official.find((e) => e.page === doors.doors.vscode.marketplace);
    expect(vscode?.licence).toBe(pkg("editors/vscode").license);
    expect(vscode?.use).toContain(doors.doors.vscode.marketplace);
    expect(vscode?.use).toContain(doors.doors.vscode.openVsx);
    expect(c.official.find((e) => e.name === "@chanmeng666/archlang-mcp")?.use).toBe(doors.doors.agent.claudeCodeLocal);
  });

  it("gives every community entry an author, a tier, a licence and a source link", () => {
    expect(c.community.length).toBeGreaterThan(0);
    for (const e of c.community) {
      expect(e.author, e.name).toMatch(/\S/);
      expect(["package", "tool"], e.name).toContain(e.tier);
      // A `package` meets the npm conditions of the criteria; a tool is on a public repository.
      if (e.tier === "package") expect(e.on, e.name).toBe("npm");
      expect(e.licence, e.name).toMatch(/\S/);
      expect(e.source, e.name).toMatch(/^https:\/\/github\.com\//);
    }
    // Both listing tiers require an OSI-approved licence (docs/language-reference.md § Community
    // packages), and the /extend cards say "Free to use" on that ground: hold every entry to a short
    // explicit list of OSI-approved SPDX identifiers.
    const OSI = [
      "MIT",
      "Apache-2.0",
      "BSD-2-Clause",
      "BSD-3-Clause",
      "ISC",
      "MPL-2.0",
      "GPL-3.0-only",
      "GPL-3.0-or-later",
      "LGPL-3.0-only",
      "LGPL-3.0-or-later",
      "AGPL-3.0-only",
      "AGPL-3.0-or-later",
    ];
    for (const e of c.community)
      expect(
        OSI,
        `${e.name}: licence ${e.licence} is not in this list of OSI-approved licences; the listing criteria (docs/language-reference.md § Community packages) require one, and the /extend card calls it "Free to use"`,
      ).toContain(e.licence);
    expect(c.communityNote).toMatch(/have not reviewed/);
    expect(c.communityNote).toMatch(/not an endorsement/);
    expect(c.communityNote).toMatch(/compliance check/);
  });

  it("keeps versions out (npm and tags carry them)", () => {
    expect(read(SOURCE)).not.toMatch(/"version"|\b\d+\.\d+\.\d+\b/);
  });
});

describe("the generated surfaces", () => {
  for (const s of SURFACES) {
    it(`${s.file} holds exactly the rendered block`, () => {
      const text = read(s.file);
      expect(applyBlock(text, renderBlock(c, s.style), s.anchor)).toBe(text);
      const block = text.slice(text.indexOf(START), text.indexOf(END));
      for (const e of [...c.official, ...c.community]) expect(block, e.name).toContain(e.name);
      expect(block).toContain("have not reviewed");
      // Every community entry is marked on its own line or row, not only by the section's note.
      for (const e of c.community) {
        const line = block.split("\n").find((l) => l.includes(`[${e.name}](`));
        expect(line, e.name).toContain(e.author);
        expect(line, e.name).toMatch(/independent/);
      }
    });
  }

  it("serves the source as data, without its comment", () => {
    expect(read(SERVED)).toBe(servedJson(read(SOURCE)));
    const served = JSON.parse(read(SERVED)) as { community: { marking?: string }[]; $comment?: string };
    expect(served.$comment).toBeUndefined();
    for (const e of served.community) expect(e.marking).toBe(c.entryNote);
    expect(c.entryNote).toMatch(/have not reviewed it/);
    expect(c.entryNote).toMatch(/not a compliance check/);
  });

  it("refuses a second block and unpaired markers", () => {
    const block = renderBlock(c, "llms");
    expect(() => applyBlock(`${block}\n${block}`, block, "## X")).toThrow(/more than one/);
    expect(() => applyBlock(`${START}\n`, block, "## X")).toThrow(/unpaired/);
    expect(applyBlock("a\n## X\n", block, "## X")).toBe(`a\n${block}\n\n## X\n`);
  });
});

/**
 * The root README (card RM9.241): written whole by `gen:doors` from `scripts/templates/README.md`, which
 * holds the doors block and the package list empty, so the README's own words have a source an agent
 * may edit (the local hook refuses a hand edit of any gen:doors artifact). The README is never read back.
 */
describe("the root README", () => {
  const surface = PAGE_SURFACES.find((s) => s.file === "README.md")!;
  const readme = read("README.md");

  it("is its template with the doors, the permalinks and the list filled in, and says so on its first line", () => {
    expect(surface).toBeDefined();
    expect(README_SURFACE.file).toBe(surface.file);
    const template = read(surface.template);
    expect(templatedPage(surface, template, c, (t) => readmeFill(doors, linkableExamples())(surface.file, t))).toBe(
      readme,
    );
    const first = readme.slice(0, readme.indexOf("\n"));
    expect(first).toBe(generatedNote(surface.template));
    // An HTML comment, so GitHub and npm render the README as before; the logo block follows it.
    expect(first.startsWith("<!-- ") && first.endsWith(" -->")).toBe(true);
    expect(readme.slice(first.length + 1).startsWith('<div align="center">')).toBe(true);
    expect(template).not.toContain(first);
    // Both blocks stay empty in the template: words there would never be published.
    const doorsFilled = template.replace(
      "<!-- doors:start -->\n<!-- doors:end -->",
      "<!-- doors:start -->\nx\n<!-- doors:end -->",
    );
    expect(doorsFilled).not.toBe(template);
    expect(() => doorsTemplateText(doorsFilled, surface.template)).toThrow(/keep the doors block empty/);
    const listFilled = template.replace(`${START}\n${END}`, `${START}\nx\n${END}`);
    expect(listFilled).not.toBe(template);
    expect(() => templateText(listFilled, surface.template)).toThrow(/keep the community block empty/);
  });
});

/**
 * The /extend page (card RM9.231): community packages first, as cards read from community.json, then
 * ArchLang's own, then the full list folded, then the programming interface under its own heading.
 * The page is written whole by `gen:doors` from `scripts/templates/extend.md` (the local hook refuses a
 * hand edit of any gen:doors artifact), so its words are checked in the output and its source is the
 * template. Every heading anchor other pages link to keeps working.
 */
describe("the /extend page", () => {
  const FILE = "docs-site/extend.md";
  const surface = PAGE_SURFACES.find((s) => s.file === FILE)!;
  const page = read(FILE);
  const cardsVue = read("docs-site/.vitepress/theme/components/PackageCards.vue");
  const cardVue = read("docs-site/.vitepress/theme/components/PackageCard.vue");

  it("is its template with the list filled in, written whole, and says so on its first line", () => {
    expect(surface).toBeDefined();
    const template = read(surface.template);
    expect(templatedPage(surface, template, c)).toBe(page);
    // The first line tells an editor where the words live and what writes the page.
    const first = page.slice(0, page.indexOf("\n"));
    expect(first).toBe(generatedNote(surface.template));
    expect(first.startsWith("<!-- ") && first.endsWith(" -->")).toBe(true);
    expect(first).toContain("npm run gen:doors");
    expect(first).toContain(surface.template);
    expect(template).not.toContain(first);
    // The template holds the block empty; words there would never be published.
    const filled = template.replace(`${START}\n${END}`, `${START}\nhand-written\n${END}`);
    expect(() => templateText(filled, surface.template)).toThrow(/keep the community block empty/);
  });

  it("shows the community cards first, then ArchLang's own, the full list, and the code last", () => {
    const at = [
      '<PackageCards list="community">',
      "## ArchLang packages",
      '<PackageCards list="official" />',
      START,
      "## For developers",
      "### Without a fork",
      "```js",
    ].map((m) => page.indexOf(m));
    for (const [i, pos] of at.entries()) expect(pos, `marker ${i}`).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // Nothing before the first card is code or a command.
    const first = page.slice(page.indexOf("# "), at[0]);
    expect(first).not.toMatch(/`|npx |npm /);
    // …and it says, in plain words, what a package is here (RM-D314).
    expect(first).toContain("A package is an add-on someone made that does more with your plan");
  });

  it("keeps every heading anchor other pages link to", () => {
    const ids = (headingIds(page) as { vp: string }[]).map((h) => h.vp);
    for (const id of [
      "community-packages",
      "archlang-packages",
      "the-archlang-mep-sheets",
      "without-a-fork",
      "contribute-to-archlang-itself",
    ]) {
      expect(ids, id).toContain(id);
    }
    expect(
      ids.filter((id) => /-\d+$/.test(id)),
      "a heading repeated",
    ).toEqual([]);
  });

  it("puts the one picture on the first community card, whose name and author it credits", () => {
    const slot = page.slice(page.indexOf('<PackageCards list="community">'), page.indexOf("</PackageCards>"));
    const alt = /!\[([^\]]+)\]\(\/community\/furnished-flat-mep\.svg\)/.exec(slot)?.[1];
    expect(alt).toContain(c.community[0]!.name);
    expect(alt).toContain(c.community[0]!.author);
    expect(cardsVue).toMatch(/v-if="i === 0 && \$slots\.default"[^>]*><slot \/>/);
  });

  it("reads community.json on every card, with each entry's own marking, and retypes none of it", () => {
    expect(cardsVue).toMatch(
      /import \{ community, entryNote, official \} from "\.\.\/\.\.\/\.\.\/\.\.\/site-shared\/community\.json";/,
    );
    expect(cardsVue).toContain('v-for="(e, i) in community"');
    expect(cardsVue).toContain('v-for="e in official"');
    for (const field of [
      "{{ entryNote }}",
      "{{ e.on }}",
      ':href="e.page"',
      ':href="e.source"',
      "Free to use ({{ e.licence }} licence)",
      "textParts(e.use)",
    ])
      expect(cardsVue, field).toContain(field);
    const values = [
      ...c.community.flatMap((e) => [e.name, e.author, e.page, e.source, e.use]),
      ...c.official.flatMap((e) => [e.name, e.page, e.source]),
      c.entryNote,
      c.communityNote,
    ];
    for (const vue of [cardsVue, cardVue]) expect(values.filter((v) => vue.includes(v))).toEqual([]);
    // The home band shares the tile rather than copying it.
    expect(read("docs-site/.vitepress/theme/components/BuiltWith.vue")).toMatch(/<PackageCard\b/);
  });
});

/**
 * The docs home's "Built with ArchLang" band (card RM9.229, RM-D315) shows community.json's entries
 * and note, and the listings a reader can open, without retyping any of them: a name, an author or a
 * URL typed into the component would drift from the list every other surface reads. The one
 * exception is the composed picture's alt, the credit sentence every surface carries word for word
 * (test/site-markdown.test.ts).
 */
describe("the docs home's Built with band", () => {
  const FILE = "docs-site/.vitepress/theme/components/BuiltWith.vue";
  const vue = read(FILE);
  const identity = JSON.parse(read("site-shared/identity.json")) as { softwareSameAs: string[] };
  /** The component without its one credited picture. */
  const withoutPicture = (src: string) => src.replace(/<img src="\/community\/furnished-flat-mep\.svg"[^>]*>/, "");
  /** Every name, author and URL the component would be retyping, found in `src` outside the picture. */
  const retyped = (src: string): string[] => {
    const rest = withoutPicture(src);
    const values = [
      ...c.community.flatMap((e) => [e.name, e.author, e.page, e.source]),
      ...c.official.flatMap((e) => [e.name, e.page, e.source]),
      c.criteria,
      c.json,
      c.communityNote,
      ...identity.softwareSameAs,
      doors.doors.chatgpt.url,
    ];
    return [...new Set(values)].filter((v) => rest.includes(v));
  };

  it("reads community.json, identity.json and the doors, and shows the note", () => {
    expect(vue).toMatch(
      /import \{ community, communityNote, criteria \} from "\.\.\/\.\.\/\.\.\/\.\.\/site-shared\/community\.json";/,
    );
    expect(vue).toMatch(/import \{ softwareSameAs \} from "\.\.\/\.\.\/\.\.\/\.\.\/site-shared\/identity\.json";/);
    expect(vue).toMatch(/import \{ doors \} from "\.\.\/doors";/);
    expect(vue).toContain('v-for="e in community"');
    expect(vue).toContain("{{ communityNote }}");
    expect(vue).toContain(':href="criteria"');
  });

  it("retypes no package name, author or URL outside its one credited picture", () => {
    expect(withoutPicture(vue)).not.toBe(vue);
    expect(retyped(vue)).toEqual([]);
    // Canaries: a retyped entry, author or listing URL is caught.
    const tail = vue.indexOf("</template>");
    for (const v of [c.community[0]!.name, c.community[0]!.author, identity.softwareSameAs[0]!, c.criteria]) {
      expect(retyped(`${vue.slice(0, tail)}${v}${vue.slice(tail)}`), v).toEqual([v]);
    }
  });

  it("links only listings identity.json holds, and prints no counts", () => {
    const hosts = [...vue.matchAll(/\{ host: "([^"]+)", label: "([^"]+)" \}/g)].map((m) => m[1]!);
    expect(hosts.length).toBeGreaterThan(0);
    for (const h of hosts) {
      expect(
        identity.softwareSameAs.some((u) => new URL(u).host === h),
        `${h} is not a softwareSameAs host`,
      ).toBe(true);
    }
    expect(withoutPicture(vue)).not.toMatch(/\b\d[\d,.]*\s*(stars?|downloads?|installs?|points?)\b/i);
  });
});
