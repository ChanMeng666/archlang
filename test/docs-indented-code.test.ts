/**
 * An indented code block on a published page renders as the site's fenced block (card SR6.2).
 *
 * markdown-it emits a four-space-indented block as a bare `<pre><code>`, and VitePress contains
 * only FENCED blocks (its `div.language-*` wrapper scrolls a long line inside the text column).
 * ADRs 0027–0029 held six bare blocks: on a 390 px phone each page scrolled sideways (page widths
 * 497, 1042, 754 px) and on a desktop a line ran under the "On this page" aside.
 * `docs-site/indented-code.mjs` retypes the token as a fence; this pins that it does so with
 * VitePress's own renderer, that the result is byte-for-byte an untagged fence, that no published
 * page keeps an indented block, and that the site config installs the rule. The layout itself is
 * measured in a browser by `docs-site/e2e/page-chrome.spec.ts` ("no published page scrolls
 * sideways").
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module without declarations
import { adrFiles } from "../docs-site/adr-pages.mjs";
// @ts-expect-error plain .mjs module without declarations
import { indentedCodeAsFence } from "../docs-site/indented-code.mjs";

const syncSrc = readFileSync("docs-site/sync-docs.mjs", "utf8");
function table(name: string): Array<[string, string]> {
  const block = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\];`).exec(syncSrc);
  expect(block, `sync-docs.mjs no longer declares \`const ${name}\``).toBeTruthy();
  return [...block![1]!.matchAll(/\["([^"]+)",\s*"([^"]*)"\]/g)].map((m) => [m[1]!, m[2]!] as [string, string]);
}
/** Every markdown source sync-docs.mjs publishes as a page: PAGES, SITE_PAGES and the ADRs. */
const SOURCES = [
  ...table("PAGES").map(([src]) => src),
  ...table("SITE_PAGES").map(([src]) => src),
  ...(adrFiles("docs/adr") as string[]).map((f) => `docs/adr/${f}`),
];

type Token = { type: string; info: string; markup: string; content: string };
type Md = {
  parse: (src: string, env: object) => Token[];
  render: (src: string, env?: object) => string;
  use: (plugin: (md: unknown) => void) => Md;
  core: { ruler: { enable: (name: string) => void; disable: (name: string) => void } };
};
/** The name the rule registers under (`docs-site/indented-code.mjs`); a rename fails `disable` loudly. */
const RULE = "indented_code_as_fence";

const archGrammar = JSON.parse(readFileSync("editors/archlang.tmLanguage.json", "utf8"));
let shared: Promise<Md> | undefined;
/**
 * VitePress's own markdown renderer (the `arch` grammar as the site loads it) with the rule
 * installed. `createMarkdownRenderer` memoises ONE instance per process and ignores the options
 * of every later call, so the file builds it once, installs the rule on it with `md.use` (as the
 * site config does) and switches the rule off by name where a case needs the bare rendering.
 */
function renderer(): Promise<Md> {
  shared ??= (async () => {
    const { createMarkdownRenderer } = await import("vitepress");
    const md = (await createMarkdownRenderer(
      "docs-site",
      { languages: [{ ...archGrammar, name: "arch", aliases: ["archlang"] }] },
      "/",
    )) as unknown as Md;
    return md.use(indentedCodeAsFence);
  })();
  return shared;
}

/** A converted block: a fence whose markup is empty (a written fence always has ``` or ~~~). */
const isConverted = (t: Token) => t.type === "fence" && t.markup === "";
/** markdown-it's rendering of an indented block, which nothing on the site styles. */
const BARE_PRE = /<pre><code[\s>]/;
const barePres = (html: string) => html.split(/<pre><code[\s>]/).length - 1;

const vitepress = existsSync("node_modules/vitepress/package.json");
const skip = !vitepress && !process.env.CI;
const why = vitepress ? "" : " (SKIPPED: vitepress not installed)";

describe("an indented code block renders as the site's fenced block", () => {
  it("the site config installs the rule in its markdown hook", () => {
    const config = readFileSync("docs-site/.vitepress/config.ts", "utf8");
    expect(config).toMatch(/import \{ indentedCodeAsFence \} from "\.\.\/indented-code\.mjs";/);
    const hook = config.slice(config.indexOf("config(md) {"));
    expect(hook.indexOf("config(md) {"), "markdown.config(md) is gone from config.ts").toBe(0);
    expect(
      hook.slice(0, hook.indexOf("\n    },\n")),
      "markdown.config(md) no longer calls md.use(indentedCodeAsFence)",
    ).toContain("md.use(indentedCodeAsFence);");
  });

  it.skipIf(skip)(`an indented block is byte-for-byte an untagged fence${why}`, async () => {
    const ruled = await renderer();
    const lines = ["plan <wide> {", `  room a { rect (0,0) (${"9".repeat(120)}, 1) }`, "}"];
    const indented = `Text.\n\n${lines.map((l) => `    ${l}`).join("\n")}\n\nMore text.\n`;
    const fenced = `Text.\n\n\`\`\`\n${lines.join("\n")}\n\`\`\`\n\nMore text.\n`;

    // Without the rule: the bare <pre> the defect was made of (so the comparison below is not vacuous).
    ruled.core.ruler.disable(RULE);
    try {
      expect(barePres(ruled.render(indented))).toBe(1);
    } finally {
      ruled.core.ruler.enable(RULE);
    }
    // With it: exactly the fenced rendering — the wrapper, the scroll container, the copy button.
    const out = ruled.render(indented);
    expect(out).not.toMatch(BARE_PRE);
    expect(out).toContain('<div class="language-');
    expect(out).toBe(ruled.render(fenced));
    // Inside a list item and a blockquote too (block tokens are flat; the one pass reaches them).
    for (const nested of [`- item\n\n      x = 1\n`, `> quote\n>\n>     x = 1\n`]) {
      expect(ruled.render(nested), nested).not.toMatch(BARE_PRE);
      expect(ruled.render(nested), nested).toContain('<div class="language-');
    }
    // A real fence is never mistaken for a converted block.
    expect(ruled.parse(fenced, {}).filter(isConverted)).toEqual([]);
    expect(
      ruled
        .parse(indented, {})
        .filter(isConverted)
        .map((t) => t.content),
    ).toEqual([`${lines.join("\n")}\n`]);
  });

  it.skipIf(skip)(
    `no published page renders a bare <pre>${why}`,
    async () => {
      const md = await renderer();
      expect(SOURCES.length).toBeGreaterThan(60);
      const left: string[] = [];
      let converted = 0;
      for (const src of SOURCES) {
        const text = readFileSync(src, "utf8");
        const tokens = md.parse(text, {});
        for (const t of tokens) if (t.type === "code_block") left.push(src);
        const mine = tokens.filter(isConverted).length;
        converted += mine;
        if (mine > 0) {
          const bare = barePres(md.render(text, {}));
          if (bare > 0) left.push(`${src} (${bare} bare <pre> rendered)`);
        }
      }
      expect(left, "an indented code block survived the rule").toEqual([]);
      // Non-vacuous: the corpus held six indented blocks when the rule landed (ADRs 0027–0029). If
      // every one is ever rewritten as a fence this drops to 0; then lower it, never delete the check.
      expect(converted, "the sweep converted nothing: is the rule still reaching the pages?").toBeGreaterThan(0);
    },
    60_000,
  );
});
