/**
 * The site copies of the canonical docs (PAGES + docs/adr/*.md) must not carry repo-relative
 * links: `../CHANGELOG.md` or `README.md` resolve on GitHub and 404 on archlang.uk (GSC "Not
 * found", 2026-11-09). `docs-site/link-rewrite.mjs` maps them from the sync-docs tables; this runs
 * it over every source and asserts each link left is a known route, a public file or absolute, and
 * that a `#fragment` on a site route is the id VitePress gives one of the target page's headings
 * (it turns `_` into `-`: GitHub's `#w_scale_overflow` is `/errors#w-scale-overflow` here).
 * Same-page links count too (`/errors` links each of its 284 entries from its index): in the
 * canonical file a same-page `#fragment` must be one of the page's GitHub anchors (github.com renders
 * it), in the site copy one of its VitePress ids, and both must name the same heading.
 * The hand-written site-only pages (SITE_PAGES) are checked as written, same-page fragments
 * included, and every absolute `https://archlang.uk/<route>#fragment` in a README must name a
 * heading id on that page. The hrefs hard-coded in the site's `.vue` and `.html` sources, its
 * `.vitepress` `.ts` modules (`config.ts`'s head, nav and sidebar) and inline HTML on a published
 * page, and the playground's `PRIVACY_URL`, must name a route or a public
 * file, and a `#fragment` an id on the page it lands on.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module without declarations
import { adrFiles } from "../docs-site/adr-pages.mjs";
// @ts-expect-error plain .mjs module without declarations
import { codeMask, fenceStep, headingIds, rewriteLinks, routeOfDest, slugify } from "../docs-site/link-rewrite.mjs";
import { PLAYGROUND_ORIGIN } from "../src/cli/share-codec.mjs";

const syncSrc = readFileSync("docs-site/sync-docs.mjs", "utf8");
function table(name: string): Array<[string, string]> {
  const block = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\];`).exec(syncSrc);
  expect(block, `sync-docs.mjs no longer declares \`const ${name}\``).toBeTruthy();
  return [...block![1]!.matchAll(/\["([^"]+)",\s*"([^"]*)"\]/g)].map((m) => [m[1]!, m[2]!] as [string, string]);
}
const PAGES = table("PAGES");
const SITE_PAGES = table("SITE_PAGES");
const ROOT_COPIES = table("ROOT_COPIES");
// sync-docs.mjs takes its playground origin from the codec (`const PLAYGROUND = PLAYGROUND_ORIGIN`).
expect(syncSrc).toMatch(/\nconst PLAYGROUND = PLAYGROUND_ORIGIN;/);
const PLAYGROUND = PLAYGROUND_ORIGIN;
const adrs: string[] = adrFiles("docs/adr");

const ctx = {
  pages: [...PAGES, ...SITE_PAGES],
  rootCopies: ROOT_COPIES,
  playground: PLAYGROUND,
  sourceOf: (p: string) => {
    try {
      return readFileSync(p, "utf8");
    } catch {
      return null;
    }
  },
  kindOf: (p: string) => {
    try {
      return statSync(p).isDirectory() ? ("dir" as const) : ("file" as const);
    } catch {
      return null;
    }
  },
};

const ROUTES = new Set<string>([
  ...ctx.pages.map(([, d]) => routeOfDest(d) as string),
  ...ROOT_COPIES.map(([, d]) => `/${d}`),
  ...adrs.map((f) => `/adr/${f.replace(/\.md$/, "")}`),
  "/adr",
]);
const publicFile = (route: string) => {
  try {
    return statSync(join("docs-site/public", route)).isFile();
  } catch {
    return false;
  }
};
/** `public/x.html` is served at `/x` too (clean URLs), as a hand-written page links it. */
const publicPage = (route: string) => publicFile(`${route}.html`);
/** The raw markdown copy every PAGES/SITE_PAGES page also serves at `/<route>.md` (`sync-docs.mjs`). */
const RAW_MD = new Set<string>(ctx.pages.map(([, d]) => `/${d}`));

/**
 * Every inline/reference link target outside fenced code and inline code spans. Fenced code is
 * found by the one fence rule the rewriter uses (`fenceStep`), so a page's links are read the way
 * the rewriter reads them; the rule's own cases are pinned below.
 */
function linksOf(md: string): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  for (const line of md.split("\n")) {
    const step = fenceStep(fence, line) as { open: string | null; marker: boolean };
    const inside = fence !== null || step.marker;
    fence = step.open;
    if (inside) continue;
    const plain = line
      .split(/(`+[^`]*`+)/)
      .filter((_, i) => i % 2 === 0)
      .join(" ");
    for (const m of plain.matchAll(/\]\(<?([^()\s>][^()\s>]*(?:\([^()]*\)[^()\s>]*)*)/g)) out.push(m[1]!);
    const ref = /^\s{0,3}\[[^\]]+\]:\s*(\S+)/.exec(plain);
    if (ref) out.push(ref[1]!);
  }
  return out;
}

/** Site route -> the canonical source file it is generated from (PAGES, SITE_PAGES, ADRs). */
const SOURCE_OF = new Map<string, string>([
  ...ctx.pages.map(([src, dest]) => [routeOfDest(dest) as string, src] as [string, string]),
  ...adrs.map((f) => [`/adr/${f.replace(/\.md$/, "")}`, `docs/adr/${f}`] as [string, string]),
]);

/** Every heading id VitePress gives the page built from `src` (duplicates get -1, -2, ...). */
const headingIdsOf = (src: string): Set<string> =>
  new Set((headingIds(readFileSync(src, "utf8")) as Array<{ vp: string }>).map((h) => h.vp));
const IDS = new Map<string, Set<string>>();
const idsOf = (route: string): Set<string> | null => {
  const src = SOURCE_OF.get(route);
  if (!src) return null;
  if (!IDS.has(route)) IDS.set(route, headingIdsOf(src));
  return IDS.get(route) ?? null;
};

/**
 * Problems with a site copy's links; empty when every one resolves. `self` holds the ids of the
 * page itself, against which a same-page `#fragment` is checked (`/errors` links each of its own
 * entries); without it a same-page link is not checked.
 */
function problems(md: string, siteOnly = false, self?: ReadonlySet<string>): string[] {
  const bad: string[] = [];
  for (const link of linksOf(md)) {
    if (link.startsWith("#")) {
      if (self && !self.has(decodeURIComponent(link.slice(1))))
        bad.push(`${link} (no heading on this page with that VitePress id)`);
      continue;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(link)) continue;
    const [pathAndQuery = "", frag] = link.split("#");
    const path = pathAndQuery.split("?")[0]!;
    // A hand-written page may point at a page's raw markdown copy on purpose (`/cli.md`); a
    // rewritten canonical copy never should.
    if (siteOnly && RAW_MD.has(path) && !frag) continue;
    if (path.endsWith(".md")) bad.push(`${link} (still .md)`);
    else if (!path.startsWith("/")) bad.push(`${link} (still repo-relative)`);
    else if (!ROUTES.has(path) && !publicFile(path) && !(siteOnly && publicPage(path)))
      bad.push(`${link} (no such route or public file)`);
    else if (frag) {
      const ids = idsOf(path);
      if (ids && !ids.has(decodeURIComponent(frag))) bad.push(`${link} (no heading with that VitePress id)`);
    }
  }
  return bad;
}

/**
 * Same-page `#fragment`s of a canonical markdown file that are no GitHub anchor of its headings
 * (`headingIds`' `gh`: what github.com links when it renders the file).
 */
function githubSelfProblems(md: string): string[] {
  const gh = new Set((headingIds(md) as Array<{ gh: string }>).map((h) => h.gh));
  return linksOf(md)
    .filter((l) => l.startsWith("#") && !gh.has(decodeURIComponent(l.slice(1))))
    .map((l) => `${l} (no heading on this page with that GitHub anchor)`);
}

/**
 * Same-page links whose site copy lands on another heading than GitHub does: each same-page
 * `#fragment` of the canonical `md` is paired, in order, with the site copy's (`site`; the rewrite
 * is one link for one), and the heading GitHub's anchor names must be the one the VitePress id names.
 */
function sameHeadingProblems(md: string, site: string): string[] {
  const heads = headingIds(md) as Array<{ vp: string; gh: string }>;
  const self = (s: string) => linksOf(s).filter((l) => l.startsWith("#"));
  const gh = self(md);
  const vp = self(site);
  if (gh.length !== vp.length) return [`${gh.length} same-page links in the file, ${vp.length} in the site copy`];
  const bad: string[] = [];
  gh.forEach((g, i) => {
    const want = heads.findIndex((h) => h.gh === decodeURIComponent(g.slice(1)));
    const got = heads.findIndex((h) => h.vp === decodeURIComponent(vp[i]!.slice(1)));
    if (want !== got) bad.push(`${g} -> ${vp[i]} (GitHub lands on heading ${want}, the site on ${got})`);
  });
  return bad;
}

const sources = [...PAGES.map(([s]) => s), ...adrs.map((f) => `docs/adr/${f}`)];

describe("site copies of the canonical docs", () => {
  it("the check is not vacuous: today's verbatim copies have broken links", () => {
    const raw = sources.flatMap((s) => problems(readFileSync(s, "utf8")));
    expect(raw.length).toBeGreaterThan(10);
  });

  // Same-page `#fragment`s included: the site copy's must be this page's own VitePress ids.
  for (const src of sources) {
    it(`${src}: every link resolves on the site and none ends in .md`, () => {
      expect(problems(rewriteLinks(readFileSync(src, "utf8"), src, ctx), false, headingIdsOf(src))).toEqual([]);
    });
  }

  // The canonical file is read on GitHub too, whose anchors keep `_` and drop an em dash: there
  // each same-page `#fragment` must be the page's GitHub anchor (`#e_acc_placement` on
  // error-codes.md), and the rewriter re-spells it for the site copy (the test above), which must
  // then name the same heading.
  for (const src of sources) {
    it(`${src}: every same-page #fragment is a GitHub anchor of the page, and the site lands on its heading`, () => {
      const md = readFileSync(src, "utf8");
      expect(githubSelfProblems(md)).toEqual([]);
      expect(sameHeadingProblems(md, rewriteLinks(md, src, ctx))).toEqual([]);
    });
  }

  it("a same-page link lands where GitHub does when one heading's id is another's GitHub anchor", () => {
    // `## v1.2` is `v1-2` on the site and `v12` on GitHub; `## V12` is `v12` on the site and
    // `v12-1` on GitHub (the second `v12`). GitHub's `#v12` names `v1.2`, so must the site copy.
    const md = "## v1.2\n## V12\n[a](#v12)";
    expect((headingIds(md) as Array<{ vp: string; gh: string }>).map((h) => [h.vp, h.gh])).toEqual([
      ["v1-2", "v12"],
      ["v12", "v12-1"],
    ]);
    const own = { ...ctx, sourceOf: (p: string) => (p === "docs/x.md" ? md : ctx.sourceOf(p)) };
    const site = rewriteLinks(md, "docs/x.md", own);
    expect(site).toBe("## v1.2\n## V12\n[a](#v1-2)");
    expect(sameHeadingProblems(md, site)).toEqual([]);
    // The copy that reading the VitePress id first made (`#v12` kept) is caught: it lands on `V12`.
    expect(sameHeadingProblems(md, md)).toEqual(["#v12 -> #v12 (GitHub lands on heading 0, the site on 1)"]);
  });

  it("a link to another page lands where GitHub does too, by the same order", () => {
    // The canonical docs are written for GitHub, so `error-codes.md#v12` there opens `## v1.2`
    // (GitHub's `v12`), not `## V12` (whose VitePress id is `v12`): the site copy must agree.
    const target = "# Errors\n## v1.2\n## V12";
    const own = { ...ctx, sourceOf: (p: string) => (p === "docs/error-codes.md" ? target : ctx.sourceOf(p)) };
    expect(rewriteLinks("[a](error-codes.md#v12)", "docs/a.md", own)).toBe("[a](/errors#v1-2)");
    expect(rewriteLinks("[a](error-codes.md#v12-1)", "docs/a.md", own)).toBe("[a](/errors#v12)");
    // A VitePress id that is no GitHub anchor is still taken as written.
    expect(rewriteLinks("[a](error-codes.md#v1-2)", "docs/a.md", own)).toBe("[a](/errors#v1-2)");
  });

  it("GitHub's anchor drops the `_` of emphasis and keeps an intraword `_`, as CommonMark parses it", () => {
    const ids = (md: string) => (headingIds(md) as Array<{ vp: string; gh: string }>).map((h) => [h.vp, h.gh]);
    // docs/cli-reference.md's heading; github.com renders it with the anchor
    // `archlang-md-alias-markdown` (the `_` pair is emphasis, so not in the text).
    expect(ids("### `archlang md` _(alias: `markdown`)_")).toEqual([
      ["archlang-md-alias-markdown", "archlang-md-alias-markdown"],
    ]);
    expect(ids("## The _x_ word\n## _lead_ and __strong__\n## x _(y)_ z")).toEqual([
      ["the-x-word", "the-x-word"],
      ["lead-and-strong", "lead-and-strong"],
      ["x-y-z", "x-y-z"],
    ]);
    // Intraword, unmatched or escaped, an `_` is text: GitHub keeps it, VitePress turns it into `-`.
    expect(ids("## E_ACC_PLACEMENT\n## snake_case\n## _private\n## a _b_c_ d\n## w__x__y\n## \\_x\\_")).toEqual([
      ["e-acc-placement", "e_acc_placement"],
      ["snake-case", "snake_case"],
      ["private", "_private"],
      ["a-b-c-d", "a-b_c-d"],
      ["w-x-y", "w__x__y"],
      ["x", "_x_"],
    ]);
    // A same-page link in GitHub's spelling is live on GitHub, and the old spelling is not.
    const cli = readFileSync("docs/cli-reference.md", "utf8");
    expect(githubSelfProblems(`${cli}\n[a](#archlang-md-alias-markdown)`)).toEqual([]);
    expect(githubSelfProblems(`${cli}\n[a](#archlang-md-_alias-markdown_)`)).toEqual([
      "#archlang-md-_alias-markdown_ (no heading on this page with that GitHub anchor)",
    ]);
  });

  it("the anchor follows GitHub's emphasis rule: a symbol is no punctuation there, an escaped backslash escapes nothing", () => {
    const ids = (md: string) => (headingIds(md) as Array<{ vp: string; gh: string }>).map((h) => [h.vp, h.gh]);
    // `gh api markdown` (2026-12-06) renders `## a ×_b_ c` as `a ×_b_ c`, and likewise `€_x_`, `©_b_`
    // and `_b_×`: cmark-gfm's punctuation is ASCII or Unicode P, so beside `×` (Sm), `€` (Sc) or `©`
    // (So) the `_` is intraword. markdown-it 14 counts Unicode S as punctuation and renders `×<em>b</em>`,
    // so the VitePress id drops the pair and GitHub's anchor keeps it.
    expect(ids("## a ×_b_ c\n## price €_x_ y\n## a ©_b_ c\n## _b_× c")).toEqual([
      ["a-×b-c", "a-_b_-c"],
      ["price-€x-y", "price-_x_-y"],
      // `©` drops out of GitHub's anchor too, which then repeats the first heading's: suffixed `-1`.
      ["a-©b-c", "a-_b_-c-1"],
      ["b×-c", "_b_-c"],
    ]);
    // ASCII symbols and Unicode P are punctuation on both: `$_b_` and `¡_b_` are emphasis on GitHub
    // too (both anchors are then `a-b-c`, so the second is suffixed `-1`).
    expect(ids("## a $_b_ c\n## a ¡_b_ c")).toEqual([
      ["a-b-c", "a-b-c"],
      ["a-¡b-c", "a-b-c-1"],
    ]);
    // `\\_x_` is an escaped backslash, then emphasis (GitHub renders `\<em>x</em> y`); `\_x_` and
    // `\\\_x_` end in an escaped `_`, which is text (`_x_ y`, `\_x_ y`).
    expect(ids("## \\\\_x_ y\n## \\_x_ y\n## \\\\\\_x_ y")).toEqual([
      ["x-y", "x-y"],
      ["x-y-1", "_x_-y"],
      ["x-y-2", "_x_-y-1"],
    ]);
    // Removed markup flanks as the source does: the `)` of a link and the `>` of a tag are ASCII
    // punctuation, so `_b_` after one is emphasis on GitHub (`gh api markdown`, 2026-12-06:
    // `<a href="u">×</a><em>b</em> c`, `<span>×</span><em>b</em> c`, `<a href="u">a</a><em>b</em> c`)
    // and in markdown-it alike. A `>` outside a tag is text, and punctuation too.
    expect(ids("## [×](u)_b_ c\n## <span>×</span>_b_ x\n## [a](u)_b_ y\n## _b_[×](u) z\n## a>_b_ w")).toEqual([
      ["×b-c", "b-c"],
      ["×b-x", "b-x"],
      ["ab-y", "ab-y"],
      ["b×-z", "b-z"],
      ["a-b-w", "ab-w"],
    ]);
  });

  it("a same-page fragment stops the build unless an ATX heading has it, whatever GitHub links", () => {
    // What the error message says, case by case: each of these targets is live on GitHub, or the link
    // is not rendered at all, and each throws, because only ATX headings are read and the link scan
    // skips only inline code and fences that open at a line's start.
    const noSource = { ...ctx, sourceOf: () => null };
    const throws = {
      "an <a id>": '<a id="spot"></a>\n[a](#spot)',
      "a setext heading": "Roof\n====\n[a](#roof)",
      "#top": "## Roof\n[a](#top)",
      "a link inside an HTML comment": "## Roof\n<!--\n[a](#eaves)\n-->",
      "a link inside indented code": "## Roof\n\n    [a](#eaves)",
      "a link inside a fence opened after a `>`": "## Roof\n> ```\n> [a](#eaves)\n> ```",
      // Dead on GitHub too: under `<details>` with no blank line, `## Roof` is raw text (card SR6.1i).
      "a ## line inside an HTML block": "<details>\n## Roof\n</details>\n\n[a](#roof)",
      "a ## line in a fence opened after a `>`": "> ```\n> ## Roof\n> ```\n\n[a](#roof)",
    };
    for (const [what, md] of Object.entries(throws))
      expect(() => rewriteLinks(md, "docs/x.md", noSource), what).toThrow(/no ATX heading there/);
    // An ATX heading indented up to three spaces, one in a list item (nested too) or blockquote
    // (GitHub and VitePress both give it an id), one after a blank line in `<details>`, and a link in
    // fenced code, do not.
    const kept = [
      "   ## Roof\n[a](#roof)",
      "- item\n  ## Roof\n\n[a](#roof)",
      "- ## Roof\n\n[a](#roof)",
      "1. ## Roof\n\n[a](#roof)",
      "> ## Roof\n\n[a](#roof)",
      "- item\n\n    - nested\n      ## Roof\n\n[a](#roof)",
      "<details>\n<summary>x</summary>\n\n## Roof\n</details>\n\n[a](#roof)",
      "## Roof\n```\n[a](#eaves)\n```",
    ];
    for (const md of kept) expect(rewriteLinks(md, "docs/x.md", noSource), md).toBe(md);
  });

  // Card SR6.1i: read headings where GitHub renders them, each case checked with `gh api markdown`
  // (mode `markdown`, which prints each heading's `user-content-` anchor): a heading in a list item or
  // blockquote is one; a `##` line in an HTML block (CommonMark § 4.6), a fence or indented code of
  // its container is text. The ids VitePress gives the same cases agree (its renderer: the
  // published-pages case below).
  it("reads headings in list items and blockquotes, and none inside an HTML block, as GitHub renders them", () => {
    const gh = (md: string) => (headingIds(md) as Array<{ gh: string }>).map((h) => h.gh);
    const cases: Array<[string, string[]]> = [
      ["- item\n  ## Roof", ["roof"]],
      ["- ## Roof", ["roof"]],
      ["1. ## Roof", ["roof"]],
      ["> ## Roof", ["roof"]],
      ["> - ## Roof", ["roof"]],
      ["- > ## Roof", ["roof"]],
      ["- a\n    - ## Roof", ["roof"]],
      ["- item\n\n    - nested\n      ## Roof", ["roof"]],
      // A tab after the marker: up to four columns of gap, a tab running to the next stop of four.
      ["- \t## Roof", ["roof"]],
      ["-\t## Roof", ["roof"]],
      [">\t## Roof", ["roof"]],
      ["-\t\t## Roof", []],
      // Five spaces after the marker: indented code in the item.
      ["-     ## Roof", []],
      [">     ## Roof", []],
      // A fence or HTML block opened in a container is held by it, and ends where it ends.
      ["> ```\n> ## Roof\n> ```", []],
      ["- ```\n  ## Roof\n  ```", []],
      ["> ```\n> x\n## Roof", ["roof"]],
      ["- ~~~\n  ## Roof\n  ~~~\n  ## After", ["after"]],
      ["> <details>\n> ## Roof", []],
      ["> <!-- x\n> ## Roof\n> -->\n> ## After", ["after"]],
      ["- <details>\n  ## Roof", []],
      // An ordered item interrupts a paragraph only from 1; one after a blockquote's text starts a list.
      ["text\n2. ## Roof", []],
      ["text\n1. ## Roof", ["roof"]],
      ["> text\n2. ## Roof", ["roof"]],
      ["- a\n  2. ## Roof", []],
      // HTML blocks of types 6 (a block tag) and 7 (one whole tag alone on its line) end at a blank line.
      ["<details>\n## Roof\n</details>", []],
      ["<details><summary>x</summary>\n## Roof\n</details>", []],
      ["<details>\n\n## Roof\n\n</details>", ["roof"]],
      ["<details>\n<summary>x</summary>\n\n## Roof\n</details>", ["roof"]],
      ["<div>\n## Roof\n</div>", []],
      ['<img src="x.png">\n## Roof', []],
      ["<span>\n## Roof", []],
      // Type 7 cannot interrupt a paragraph, and a line holding more than one tag is not type 7.
      ["text\n<span>\n## Roof", ["roof"]],
      ["text\n<custom-el>\n## Roof", ["roof"]],
      ["<span>x</span>\n## Roof", ["roof"]],
      // Types 1 and 4 run to their end marker, blank lines and all.
      ["<pre>\n\n## Roof\n</pre>\n## After", ["after"]],
      ["<textarea>\n\n## Roof\n</textarea>\n## After", ["after"]],
      ["<!DOCTYPE x\n## Roof\n>\n## After", ["after"]],
    ];
    for (const [md, ids] of cases) expect(gh(md), md).toEqual(ids);
    // Where GitHub reads a block otherwise, the ids follow markdown-it (VitePress), as the error says:
    // GitHub opens an HTML block at `<span>` here and gives `## Roof` no anchor.
    expect(gh("> text\n<span>\n## Roof")).toEqual(["roof"]);
  });

  // Card SR7.1g (m3/m4 of its review): code is masked in place, so a reader of embeds and permalinks
  // skips what the page only shows as code.
  it("codeMask blanks fenced, indented and inline code in place, in containers too", () => {
    const cases: Array<[string, string]> = [
      ["a\n```\nx\n```\nb", "a\n   \n \n   \nb"],
      ["> ```\n> x\n> ```\n> y", "     \n   \n     \n> y"],
      ["- ```\n  x\n  ```", "     \n   \n     "],
      ["a `x` b", "a     b"],
      ["a ``x ` y`` b\nc", "a           b\nc"],
      ["a `x\ny` b", "a   \n   b"],
      ["a \\`x` b", "a \\`x` b"],
      ["## A `x`", "## A    "],
      ["text\n\n    code", "text\n\n        "],
      ["<div>\n`x`\n</div>", "<div>\n`x`\n</div>"],
      ["a\r\n```\r\nx\r\n```", "a\r\n   \r\n \r\n   "],
    ];
    for (const [md, masked] of cases) {
      expect(codeMask(md), md).toBe(masked);
      expect(codeMask(md).length, md).toBe(md.length);
    }
  });

  // The hand-written site pages (SITE_PAGES) are served as written, never rewritten, so their
  // links are checked raw: a `#fragment` must be the id VitePress gives the target heading (it
  // keeps an em dash: `/reference#levels-—-a-multi-storey-building-v1-21`, not GitHub's `--`).
  for (const [src, dest] of SITE_PAGES) {
    it(`${src} (site-only): every link resolves on the site, fragments included`, () => {
      const self = new Set([...headingIdsOf(src), ...componentIdsOf(routeOfDest(dest))]);
      expect(problems(readFileSync(src, "utf8"), true, self)).toEqual([]);
    });
  }

  it("a dead same-page fragment is caught, on the site and on GitHub", () => {
    const errors = readFileSync("docs/error-codes.md", "utf8");
    const self = headingIdsOf("docs/error-codes.md");
    // The site copy of /errors once kept GitHub's `#e_acc_placement` for all 284 index chips; the
    // page's heading id is `e-acc-placement`, so every chip went nowhere.
    expect(problems("[a](#e_acc_placement)", false, self)).toEqual([
      "#e_acc_placement (no heading on this page with that VitePress id)",
    ]);
    expect(rewriteLinks("[a](#e_acc_placement)", "docs/error-codes.md", ctx)).toBe("[a](#e-acc-placement)");
    expect(problems("[a](#e-acc-placement)", false, self)).toEqual([]);
    expect(linksOf(errors).filter((l) => l.startsWith("#")).length).toBeGreaterThan(200);
    // A fragment that is no heading in either spelling stops the rewrite (and so `docs:build`),
    // naming the page and the fragment; it once passed through as a dead link.
    expect(() => rewriteLinks("[a](#roof)", "docs/language-reference.md", ctx)).toThrow(
      "link-rewrite: docs/language-reference.md links #roof on the same page, but no ATX heading there has that GitHub anchor or VitePress id. " +
        "Headings are read as markdown-it reads the page's blocks: an ATX heading (`#` to `######`) counts, " +
        "also in a blockquote or list item (`- ## Roof`), but not in fenced code, indented code or an HTML " +
        "block (a `## Roof` line under `<details>` with no blank line between is text). Not read: an <a id>, " +
        "a setext heading and #top. GitHub reads a few blocks otherwise (a tag line that follows a blockquote's " +
        "or list item's text unindented, an HTML comment a list item opens and unindented lines continue), " +
        "and there its anchors may differ. The link is checked wherever it sits, except inline code and " +
        "fenced code that opens at a line's start, so also inside an HTML comment, indented code or a fence " +
        "opened after a `>` or list marker.",
    );
    // With no source to read, the page's headings are those of the text being rewritten.
    const noSource = { ...ctx, sourceOf: () => null };
    expect(rewriteLinks("## Roof\n[a](#roof)", "docs/x.md", noSource)).toBe("## Roof\n[a](#roof)");
    expect(() => rewriteLinks("## Eaves\n[a](#roof)", "docs/x.md", noSource)).toThrow(/docs\/x\.md links #roof/);
    // A bare `#` (the top of the page) is no fragment.
    expect(rewriteLinks("[top](#)", "docs/x.md", noSource)).toBe("[top](#)");
    expect(problems("[a](#roof)", false, headingIdsOf("docs/language-reference.md"))).toEqual([
      "#roof (no heading on this page with that VitePress id)",
    ]);
    // GitHub: the VitePress spelling is dead there, GitHub's own is live.
    expect(githubSelfProblems(`${errors}\n[a](#e-acc-placement)`)).toEqual([
      "#e-acc-placement (no heading on this page with that GitHub anchor)",
    ]);
    expect(githubSelfProblems(`${errors}\n[a](#e_acc_placement)`)).toEqual([]);
    expect(githubSelfProblems("## Roof — the eaves (v1.29)\n[a](#roof--the-eaves-v129) [b](#roof)")).toEqual([
      "#roof (no heading on this page with that GitHub anchor)",
    ]);
  });

  it("a dead fragment in a site-only page is caught", () => {
    const fromExamples = linksOf(readFileSync("docs-site/examples.md", "utf8")).filter((l) => l.includes("#"));
    expect(fromExamples.length).toBeGreaterThan(10);
    // The em dash dropped (examples.md once carried 13 such) is dead on the site: VitePress keeps it.
    expect(problems("[a](/reference#levels-a-multi-storey-building-v1-21)", true)).toEqual([
      "/reference#levels-a-multi-storey-building-v1-21 (no heading with that VitePress id)",
    ]);
    expect(problems("[a](/reference#levels-—-a-multi-storey-building-v1-21)", true)).toEqual([]);
    expect(problems("[a](/cli.md) [b](/arch-plan-demo)", true)).toEqual([]);
    expect(problems("[a](/nope.md) [b](/nope)", true)).toEqual([
      "/nope.md (still .md)",
      "/nope (no such route or public file)",
    ]);
  });

  it("maps each kind of target from the tables", () => {
    const r = (t: string, from = "docs/adr/0010-x.md") => rewriteLinks(`[a](${t})`, from, ctx);
    expect(r("../language-reference.md#x")).toBe("[a](/reference#x)");
    expect(r("../error-codes.md")).toBe("[a](/errors)");
    expect(r("../error-codes.md#W_SCALE_OVERFLOW")).toBe("[a](/errors#w-scale-overflow)");
    expect(r("../error-codes.md#w_scale_overflow")).toBe("[a](/errors#w-scale-overflow)");
    // GitHub drops an em dash and leaves `--`; VitePress keeps the dash: the anchor is looked up in the target.
    expect(r("../language-reference.md#vertical-circulation--stair-elevator-escalator-v121")).toBe(
      "[a](/reference#vertical-circulation-—-stair-elevator-escalator-v1-21)",
    );
    expect(slugify("Door `kind` (v1.24)")).toBe("door-kind-v1-24");
    expect(r("0001-handwritten-parser-vs-lezer.md")).toBe("[a](/adr/0001-handwritten-parser-vs-lezer)");
    expect(r("../../schemas/plan.schema.json")).toBe("[a](/plan.schema.json)");
    expect(r("../../playground/index.html")).toBe(`[a](${PLAYGROUND})`);
    expect(r("../../CHANGELOG.md")).toBe("[a](https://github.com/ChanMeng666/archlang/blob/main/CHANGELOG.md)");
    expect(r("../../brand")).toBe("[a](https://github.com/ChanMeng666/archlang/tree/main/brand)");
    expect(r("https://example.com/a.md")).toBe("[a](https://example.com/a.md)");
    expect(rewriteLinks("## Here\n[a](#here)", "docs/adr/0010-x.md", ctx)).toBe("## Here\n[a](#here)");
    expect(r("/reference")).toBe("[a](/reference)");
    // A picture the doc shows by its repo path is served from `public/` at the site root.
    expect(r("../../docs-site/public/catalogue/wc.png")).toBe("[a](/catalogue/wc.png)");
    expect(rewriteLinks('<img src="../docs-site/public/catalogue/wc.png" width="240">', "docs/furniture.md", ctx)).toBe(
      '<img src="/catalogue/wc.png" width="240">',
    );
    // Any other picture keeps its path.
    expect(rewriteLinks('<img src="../examples/studio.svg">', "docs/furniture.md", ctx)).toBe(
      '<img src="../examples/studio.svg">',
    );
    expect(rewriteLinks("`[a](../x.md)`\n```\n[a](../CHANGELOG.md)\n```", "docs/a.md", ctx)).toBe(
      "`[a](../x.md)`\n```\n[a](../CHANGELOG.md)\n```",
    );
  });

  it("a fence closes only on a bare run of its own character at least as long", () => {
    // A four-backtick block quoting a three-backtick fence is ONE block: the inner ``` lines are
    // its content, so the link-like line between them stays literal, and the link after the
    // closing ```` is rewritten.
    const md = "````md\n```\n[a](error-codes.md)\n```\n````\n[b](error-codes.md)";
    expect(rewriteLinks(md, "docs/a.md", ctx)).toBe("````md\n```\n[a](error-codes.md)\n```\n````\n[b](/errors)");
    expect(linksOf(md)).toEqual(["error-codes.md"]);
    // A tilde run does not close a backtick fence; a marker with an info string closes nothing.
    const mixed = "```\n~~~\n[a](error-codes.md)\n``` x\n```\n[b](error-codes.md)";
    expect(rewriteLinks(mixed, "docs/a.md", ctx)).toBe("```\n~~~\n[a](error-codes.md)\n``` x\n```\n[b](/errors)");
    expect(linksOf(mixed)).toEqual(["error-codes.md"]);
    // A fenced `## heading` is not a heading.
    expect(headingIds("````\n```\n## Not a heading\n```\n````\n## Real").map((h: { vp: string }) => h.vp)).toEqual([
      "real",
    ]);
  });

  it("a fence marker is indented <= 3 spaces, and a backtick opener's info string holds no backtick", () => {
    // Indented 4 spaces: indented code, which opens no fence, so the link after it is rewritten.
    const indented = "    ```\n[a](error-codes.md)\n```\n[b](error-codes.md)\n```";
    expect(rewriteLinks(indented, "docs/a.md", ctx)).toBe("    ```\n[a](/errors)\n```\n[b](error-codes.md)\n```");
    expect(linksOf(indented)).toEqual(["error-codes.md"]);
    // Up to 3 spaces still opens a fence.
    expect(linksOf("   ```\n[a](error-codes.md)\n   ```\n[b](x.md)")).toEqual(["x.md"]);
    // ```` ``` a`b ```` is a code span in a paragraph, not a fence: the next line is prose.
    const span = "``` a`b\n[a](error-codes.md)";
    expect(rewriteLinks(span, "docs/a.md", ctx)).toBe("``` a`b\n[a](/errors)");
    expect(linksOf(span)).toEqual(["error-codes.md"]);
    // A tilde opener may carry a backtick.
    expect(linksOf("~~~ a`b\n[a](error-codes.md)\n~~~")).toEqual([]);
    expect(fenceStep(null, "``` a`b")).toEqual({ open: null, marker: false });
    expect(fenceStep(null, "   ~~~ a`b")).toEqual({ open: "~~~", marker: true, info: "a`b" });
  });

  it("heading ids skip HTML comments and honour an explicit {#id}, as VitePress does", () => {
    const ids = (md: string) => (headingIds(md) as Array<{ vp: string; gh: string }>).map((h) => [h.vp, h.gh]);
    // A `#` line in an HTML comment block (one line or many) is no heading; <= 3 spaces of indent is.
    expect(ids("<!-- ## a -->\n<!--\n## In a comment\n-->\n   ## Kept")).toEqual([["kept", "kept"]]);
    // `{#id}` is the VitePress id; GitHub has no attribute blocks and slugs the whole text.
    expect(ids("## Title {#custom-id}")).toEqual([["custom-id", "title-custom-id"]]);
    // A block holding more than an id: the id is still the one, the class is stripped from the text.
    expect(ids("## Title {#a .b}\n## Other {.b}")).toEqual([
      ["a", "title-a-b"],
      ["other", "other-b"],
    ]);
    // An explicit id takes its place in the registry: a later heading slugged to it is suffixed,
    // and an explicit id that repeats an earlier slug is kept as written (VitePress refuses that build).
    expect(ids("## My id\n## Named {#my-id}\n## My id")).toEqual([
      ["my-id", "my-id"],
      ["my-id", "named-my-id"],
      ["my-id-1", "my-id-1"],
    ]);
    // A link to the explicit id is kept; a GitHub-spelled one is re-spelled to it, not to a phantom.
    const src = "# Errors\n## Title {#custom-id}";
    const withSrc = { ...ctx, sourceOf: (p: string) => (p === "docs/error-codes.md" ? src : ctx.sourceOf(p)) };
    expect(rewriteLinks("[a](error-codes.md#custom-id)", "docs/a.md", withSrc)).toBe("[a](/errors#custom-id)");
    expect(rewriteLinks("[a](error-codes.md#title-custom-id)", "docs/a.md", withSrc)).toBe("[a](/errors#custom-id)");
    // The site check reads the same ids, so a correct `#custom-id` link is no false red.
    expect((headingIds(src) as Array<{ vp: string }>).map((h) => h.vp)).toEqual(["errors", "custom-id"]);
  });

  it("heading text keeps a code span verbatim and drops tags only outside one, as VitePress does", () => {
    const vp = (md: string) => (headingIds(md) as Array<{ vp: string }>).map((h) => h.vp);
    expect(vp("## The `<arch-plan>` element")).toEqual(["the-arch-plan-element"]);
    expect(vp("## The <b>bold</b> one")).toEqual(["the-bold-one"]);
    expect(vp("## `[a](b)` and [c](d)")).toEqual(["a-b-and-c"]);
    expect(vp("## `` a`b `` x")).toEqual(["a-b-x"]);
    expect(vp("## Unclosed ` <i>tick</i>")).toEqual(["unclosed-tick"]);
  });

  // VitePress's own markdown parser (the one `docs:build` uses) gives every heading of every
  // published page its id; the shared rule must give the same ids, in order.
  const vitepress = existsSync("node_modules/vitepress/package.json");
  it.skipIf(!vitepress && !process.env.CI)(
    `every published page's heading ids match VitePress's renderer${vitepress ? "" : " (SKIPPED: vitepress not installed)"}`,
    async () => {
      const { createMarkdownRenderer } = await import("vitepress");
      const md = await createMarkdownRenderer("docs-site", {}, "/");
      const pages = [...new Set([...ctx.pages.map(([s]) => s), ...adrs.map((f) => `docs/adr/${f}`)])];
      expect(pages.length).toBeGreaterThan(40);
      const diffs: string[] = [];
      // The headings where GitHub and markdown-it read emphasis differently, or a backslash escapes
      // a backslash: no published page has one, so they are checked here as a page of their own.
      const edge =
        "## a ×_b_ c\n## price €_x_ y\n## a ©_b_ c\n## _b_× c\n## a $_b_ c\n## \\\\_x_ y\n## \\_x_ y\n## \\\\\\_x_ y\n" +
        "## [×](u)_b_ c\n## <span>×</span>_b_ x\n## [a](u)_b_ y\n## _b_[×](u) z\n## a>_b_ w";
      for (const p of [...pages, edge]) {
        const src = p === edge ? edge : readFileSync(p, "utf8");
        const want = md
          .parse(src, {})
          .filter((t) => t.type === "heading_open")
          .map((t) => t.attrGet("id"));
        const got = (headingIds(src) as Array<{ vp: string }>).map((h) => h.vp);
        if (JSON.stringify(want) !== JSON.stringify(got)) diffs.push(`${p}: ${JSON.stringify({ want, got })}`);
      }
      expect(diffs).toEqual([]);
    },
    60_000,
  );

  it("keeps a ?query, between the new path and the #fragment", () => {
    const r = (t: string, from = "docs/adr/0010-x.md") => rewriteLinks(`[a](${t})`, from, ctx);
    expect(r("../error-codes.md?x=1#W_SCALE_OVERFLOW")).toBe("[a](/errors?x=1#w-scale-overflow)");
    expect(r("../error-codes.md?x=1")).toBe("[a](/errors?x=1)");
    expect(r("0001-handwritten-parser-vs-lezer.md?x=1#frag")).toBe(
      "[a](/adr/0001-handwritten-parser-vs-lezer?x=1#frag)",
    );
    expect(r("../../CHANGELOG.md?plain=1#frag")).toBe(
      "[a](https://github.com/ChanMeng666/archlang/blob/main/CHANGELOG.md?plain=1#frag)",
    );
    expect(r("../../schemas/plan.schema.json?x=1")).toBe("[a](/plan.schema.json?x=1)");
  });
});

/** Every README*.md in the repo, outside dependencies, build output and dot directories. */
function readmes(dir = "."): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "dist") continue;
    const p = dir === "." ? e.name : `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...readmes(p));
    else if (/^readme[^/]*\.md$/i.test(e.name)) out.push(p);
  }
  return out;
}

const THEME = "docs-site/.vitepress/theme";
function vueFiles(dir = THEME): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? vueFiles(`${dir}/${e.name}`) : e.name.endsWith(".vue") ? [`${dir}/${e.name}`] : [],
  );
}
const START_DOORS: string[] = JSON.parse(readFileSync("site-shared/doors.json", "utf8")).order.start;

const VUE = vueFiles();
const vueName = (f: string) => f.slice(f.lastIndexOf("/") + 1, -4);
const tagsIn = (s: string) => [...s.matchAll(/<([A-Z][A-Za-z0-9]*)/g)].map((m) => m[1]!);
/** The theme components a component imports (`import X from "./components/X.vue"`), by file name. */
const importsOf = (f: string) =>
  [...readFileSync(f, "utf8").matchAll(/\bfrom\s+"(?:[^"]*\/)?([A-Za-z0-9]+)\.vue"/g)].map((m) => m[1]!);
/**
 * Layout.vue's slot components: a `layout-*` slot renders on every page, a `home-*` slot only on a
 * `layout: home` page (`<CompileSeam />` in `#home-hero-before`, `<TitleBlockFooter />` in `#layout-bottom`).
 */
const LAYOUT_SLOTS = (() => {
  const vue = readFileSync(`${THEME}/Layout.vue`, "utf8");
  const out: Array<{ slot: string; tags: string[] }> = [];
  for (let at = vue.indexOf("<template #"); at >= 0; at = vue.indexOf("<template #", at + 1)) {
    const open = vue.indexOf(">", at);
    const end = vue.indexOf("</template>", open);
    out.push({ slot: vue.slice(at + "<template #".length, open), tags: tagsIn(vue.slice(open, end)) });
  }
  return out;
})();

/**
 * The theme components rendered on a route: those its markdown names, those Layout.vue's slots put
 * there, and every component they import, transitively (`<HowSteps />` on `/` renders `DoorsCard`).
 */
function componentsOn(route: string): Set<string> {
  const src = SOURCE_OF.get(route);
  if (!src) return new Set();
  const md = readFileSync(src, "utf8");
  const front = md.startsWith("---") ? md.slice(0, md.indexOf("\n---", 3)) : "";
  const home = /^layout:\s*home\s*$/m.test(front);
  const todo = [
    ...tagsIn(md),
    ...LAYOUT_SLOTS.filter((s) => s.slot.startsWith("layout-") || (home && s.slot.startsWith("home-"))).flatMap(
      (s) => s.tags,
    ),
  ];
  const out = new Set<string>();
  for (let name = todo.pop(); name !== undefined; name = todo.pop()) {
    const f = VUE.find((v) => vueName(v) === name);
    if (!f || out.has(name)) continue;
    out.add(name);
    todo.push(...importsOf(f));
  }
  return out;
}

/**
 * The ids the Vue components a page renders (`<WhyCards />` on `/`, `<StartDoors />` on
 * `/start`; `componentsOn`), which the page's markdown does not hold: each static `id="..."`,
 * StartDoors' `door-${id}` for every door in doors.json's `order.start` (its `v-for` over START_ORDER),
 * and JobCards' `job-${job.id}` for every job of jobs.json (its `v-for` over them).
 */
function componentIdsOf(route: string): Set<string> {
  const out = new Set<string>();
  const used = componentsOn(route);
  for (const f of VUE) {
    if (!used.has(vueName(f))) continue;
    const vue = readFileSync(f, "utf8");
    for (const m of vue.matchAll(/\sid="([^"]+)"/g)) out.add(m[1]!);
    const tmpl = /:id="`([a-z-]*)\$\{id\}`"/.exec(vue);
    if (tmpl && /v-for="\(id, i\) in START_ORDER"/.test(vue)) for (const d of START_DOORS) out.add(`${tmpl[1]}${d}`);
    const job = /:id="`([a-z-]*)\$\{job\.id\}`"/.exec(vue);
    if (job && /v-for="\(job, n\) in jobs"/.test(vue))
      for (const { id } of JSON.parse(readFileSync("site-shared/jobs.json", "utf8")).jobs) out.add(`${job[1]}${id}`);
  }
  return out;
}

/** Problems with the absolute `archlang.uk` links in a README that carry a `#fragment`. */
function siteFragmentProblems(md: string): string[] {
  const bad: string[] = [];
  for (const m of md.matchAll(
    /https?:\/\/(?:www\.)?archlang\.uk(\/[^\s)"'<>#?]*)?(?:\?[^\s)"'<>#]*)?#([^\s)"'<>]+)/gi,
  )) {
    const route = (m[1] ?? "/").replace(/\/$/, "") || "/";
    const link = m[0];
    if (!ROUTES.has(route) && !publicFile(route) && !publicPage(route))
      bad.push(`${link} (no such route or public file)`);
    else {
      const ids = idsOf(route);
      if (!ids) bad.push(`${link} (no markdown source to check the fragment against)`);
      else {
        const frag = decodeURIComponent(m[2]!);
        if (!ids.has(frag) && !componentIdsOf(route).has(frag)) bad.push(`${link} (no heading with that VitePress id)`);
      }
    }
  }
  return bad;
}

describe("absolute archlang.uk fragments in READMEs", () => {
  const files = readmes();
  it("the scan finds the READMEs that link the site", () => {
    expect(files).toEqual(expect.arrayContaining(["README.md", "packages/mcp/README.md", "editors/vscode/README.md"]));
    const linked = files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/https:\/\/archlang\.uk\/[^\s)"#]*#/g)]);
    expect(linked.length).toBeGreaterThan(3);
  });

  for (const f of files) {
    it(`${f}: every https://archlang.uk/...#fragment names a heading on that page`, () => {
      expect(siteFragmentProblems(readFileSync(f, "utf8"))).toEqual([]);
    });
  }

  it("site-shared/jobs.json: every archlang.uk link names a page of the site, and a heading on it", () => {
    const text = readFileSync("site-shared/jobs.json", "utf8");
    const links = [...text.matchAll(/"url": "https:\/\/archlang\.uk([^"#]*)(?:#[^"]*)?"/g)].map((m) => m[1]!);
    expect(links.length).toBeGreaterThan(10);
    // A step may link an example's own text, which the site serves from examples/, all but a few.
    const left = readFileSync("docs-site/sync-docs.mjs", "utf8")
      .split("const EXCLUDED_EXAMPLES = [")[1]!
      .split("\n];")[0]!;
    expect(left).toContain('["imports.arch"');
    const example = (route: string) =>
      /^\/examples\/[a-z0-9-]+\.arch$/.test(route) &&
      !left.includes(`["${route.slice(10)}"`) &&
      existsSync(route.slice(1));
    for (const route of links) expect(ROUTES.has(route) || example(route), route).toBe(true);
    expect(siteFragmentProblems(text)).toEqual([]);
  });

  it("a dead fragment, a dead route and the playground are told apart", () => {
    // GitHub's `--` for ` + ` is dead on the site: VitePress collapses it to one dash.
    const dead = "https://archlang.uk/reference#keyboard-and-screen-reader-operability-annotate--accessible";
    expect(siteFragmentProblems(`[a](${dead})`)).toEqual([`${dead} (no heading with that VitePress id)`]);
    const live = "https://archlang.uk/reference#keyboard-and-screen-reader-operability-annotate-accessible";
    expect(siteFragmentProblems(`[a](${live})`)).toEqual([]);
    expect(siteFragmentProblems("[a](https://archlang.uk/nope#x)")).toEqual([
      "https://archlang.uk/nope#x (no such route or public file)",
    ]);
    expect(siteFragmentProblems("[a](https://archlang.uk/#nope)")).toEqual([
      "https://archlang.uk/#nope (no heading with that VitePress id)",
    ]);
    // Ids a page's components render count only on that page.
    expect(componentIdsOf("/start").has("door-claudeai")).toBe(true);
    expect(componentIdsOf("/").has("what-a-language-gives")).toBe(true);
    expect(siteFragmentProblems("[a](https://archlang.uk/start#door-claudeai)")).toEqual([]);
    expect(siteFragmentProblems("[a](https://archlang.uk/start#door-nope)")).toEqual([
      "https://archlang.uk/start#door-nope (no heading with that VitePress id)",
    ]);
    expect(siteFragmentProblems("[a](https://archlang.uk/reference#door-claudeai)")).toEqual([
      "https://archlang.uk/reference#door-claudeai (no heading with that VitePress id)",
    ]);
    expect(siteFragmentProblems("[a](https://archlang.uk/use-cases#job-renovation)")).toEqual([]);
    expect(siteFragmentProblems("[a](https://archlang.uk/use-cases#job-nope)")).toEqual([
      "https://archlang.uk/use-cases#job-nope (no heading with that VitePress id)",
    ]);
    // The playground's `#z=` share fragment is another host, not a heading.
    expect(siteFragmentProblems("[a](https://playground.archlang.uk/#z=abc&3d)")).toEqual([]);
  });
});

/**
 * Every `.vue` and `.html` source of the site under `docs-site/`, outside `node_modules` and
 * VitePress's build output and cache (the theme's components, `public/arch-plan-demo.html`), and
 * every `.ts` module under `docs-site/.vitepress/` (`config.ts`'s head links, nav and sidebar; the
 * theme's data modules such as `topics.ts`).
 */
function siteSources(dir = "docs-site"): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory())
      return e.name === "node_modules" || p === "docs-site/.vitepress/dist" || p === "docs-site/.vitepress/cache"
        ? []
        : siteSources(p);
    if (/\.(vue|html)$/.test(e.name)) return [p];
    return p.startsWith("docs-site/.vitepress/") && /\.ts$/.test(e.name) && !e.name.endsWith(".d.ts") ? [p] : [];
  });
}

/**
 * The hrefs a source hard-codes: each static `href="..."` attribute (not a bound `:href`), and each
 * `href: "..."` or `link: "..."` literal in a script, leaving out any that holds an interpolation.
 * A bound `:href` itself is not read, but a constant it binds is, where the script writes it
 * (`:href="LIMITS.link"` with `link: "/from-an-image"`); `link:` is also the key of a VitePress nav
 * or sidebar item in `config.ts`. A constant built at run time (`EXAMPLE_LINKS[...]`) is not read.
 */
function hardHrefs(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/(?<![\w:.-])href="([^"]*)"/g)) out.push(m[1]!);
  for (const m of src.matchAll(/\b(?:href|link):\s*"([^"]*)"/g)) out.push(m[1]!);
  return out.filter((h) => !h.includes("{{") && !h.includes("${"));
}

/** The `href="..."` attributes of inline HTML in a markdown page, outside fenced code and code spans. */
function htmlHrefsOf(md: string): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  for (const line of md.split("\n")) {
    const step = fenceStep(fence, line) as { open: string | null; marker: boolean };
    const inside = fence !== null || step.marker;
    fence = step.open;
    if (inside) continue;
    const plain = line
      .split(/(`+[^`]*`+)/)
      .filter((_, i) => i % 2 === 0)
      .join(" ");
    for (const m of plain.matchAll(/(?<![\w:.-])href="([^"]*)"/g)) out.push(m[1]!);
  }
  return out;
}

const SITE_ORIGIN = /^https?:\/\/(?:www\.)?archlang\.uk(?=[/?#]|$)/i;

/** A page a source renders on, with every id a same-page `#fragment` there may name. */
type Here = { page: string; ids: ReadonlySet<string> };
const hereOf = (route: string): Here => ({
  page: route,
  ids: new Set([...(idsOf(route) ?? []), ...componentIdsOf(route)]),
});

/**
 * Problems with one hard-coded href. A same-page `#fragment` must be an id on every page in
 * `here` (the pages the source renders on); a root-relative or `https://archlang.uk` link must name
 * a route or a public file, and its `#fragment` a heading or component id on that page; a relative
 * link is refused, as one component renders under many routes. Other hosts are not checked here.
 */
function hrefProblems(href: string, here: readonly Here[]): string[] {
  if (href.startsWith("#")) {
    const frag = decodeURIComponent(href.slice(1));
    if (here.length === 0) return [`${href} (a same-page link in a source that renders on no page)`];
    return here.filter((h) => !h.ids.has(frag)).map((h) => `${href} (no id on ${h.page})`);
  }
  const site = SITE_ORIGIN.exec(href);
  const link = site ? href.slice(site[0].length) || "/" : href;
  if (!site && (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//"))) return [];
  if (!link.startsWith("/")) return [`${href} (relative: write a site route)`];
  const [pathAndQuery = "", frag] = link.split("#");
  const path = pathAndQuery.split("?")[0]!.replace(/(.)\/$/, "$1");
  if (!ROUTES.has(path) && !publicFile(path) && !publicPage(path) && !RAW_MD.has(path))
    return [`${href} (no such route or public file)`];
  if (!frag) return [];
  if (!idsOf(path)) return [`${href} (no markdown source to check the fragment against)`];
  return hereOf(path).ids.has(decodeURIComponent(frag)) ? [] : [`${href} (no heading with that VitePress id)`];
}

/**
 * The pages a site source renders on: a component's (`componentsOn`), a public `.html` file's own
 * route, every page for `config.ts` (its head links and nav). Any other `.ts` module is placed on no
 * page, so a same-page `#fragment` in one is reported rather than guessed at (none has one today).
 */
function pagesOf(file: string): Here[] {
  if (file === "docs-site/.vitepress/config.ts") return [...SOURCE_OF.keys()].map(hereOf);
  if (file.endsWith(".ts")) return [];
  if (file.endsWith(".html")) {
    const ids = new Set([...readFileSync(file, "utf8").matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!));
    return [{ page: `/${file.slice("docs-site/public/".length, -".html".length)}`, ids }];
  }
  return [...SOURCE_OF.keys()].filter((r) => componentsOn(r).has(vueName(file))).map(hereOf);
}

describe("hrefs hard-coded in the site's HTML and Vue sources", () => {
  const files = siteSources();

  it("the scan finds the components and the public HTML, and their hrefs", () => {
    expect(files).toEqual(
      expect.arrayContaining([
        `${THEME}/Layout.vue`,
        `${THEME}/TitleBlockFooter.vue`,
        `${THEME}/components/DoorsCard.vue`,
        "docs-site/public/arch-plan-demo.html",
        `${THEME}/IsIsntTable.vue`,
        "docs-site/.vitepress/config.ts",
        `${THEME}/topics.ts`,
      ]),
    );
    expect(files.some((f) => f.includes("node_modules") || f.includes(".vitepress/dist"))).toBe(false);
    expect(files.some((f) => f.endsWith(".d.ts") || f.startsWith("docs-site/e2e/"))).toBe(false);
    expect(files.flatMap((f) => hardHrefs(readFileSync(f, "utf8"))).length).toBeGreaterThan(20);
    // A bound `:href="..."` is not read; a `href: "/x"` or `link: "/x"` literal in a script is.
    expect(hardHrefs('<a :href="x" href="/a">{{ y }}</a> { href: "/b" } <a href="/c/{{ z }}"> { link: "/d" }')).toEqual(
      ["/a", "/b", "/d"],
    );
    // The constants SR6.1c's scan missed: the limits line's link, bound as `:href="LIMITS.link"`,
    // and the favicon links in config.ts's `head`; config.ts's nav and sidebar `link:`s come too.
    expect(hardHrefs(readFileSync(`${THEME}/IsIsntTable.vue`, "utf8"))).toContain("/from-an-image");
    const config = hardHrefs(readFileSync("docs-site/.vitepress/config.ts", "utf8"));
    expect(config).toEqual(expect.arrayContaining(["/brand/archlang-icon-plum.svg", "/start", "/reference"]));
  });

  it("a broken constant-bound href is caught: the limits link and the favicon", () => {
    // Break each target in the source text and run the same check the per-file tests run.
    const broken = (file: string, from: string, to: string) => {
      const src = readFileSync(file, "utf8");
      expect(src, `${file} no longer holds ${from}`).toContain(from);
      return hardHrefs(src.replace(from, to)).flatMap((h) => hrefProblems(h, pagesOf(file)));
    };
    expect(broken(`${THEME}/IsIsntTable.vue`, 'link: "/from-an-image"', 'link: "/from-an-imag"')).toEqual([
      "/from-an-imag (no such route or public file)",
    ]);
    expect(
      broken(
        "docs-site/.vitepress/config.ts",
        'href: "/brand/archlang-icon-plum.svg"',
        'href: "/brand/archlang-icon-plum.svgz"',
      ),
    ).toEqual(["/brand/archlang-icon-plum.svgz (no such route or public file)"]);
    expect(broken("docs-site/.vitepress/config.ts", 'link: "/says-no"', 'link: "/says-yes"')).toEqual([
      "/says-yes (no such route or public file)",
    ]);
  }, 30_000);

  for (const f of files) {
    it(`${f}: every hard-coded href resolves on the site`, () => {
      const here = pagesOf(f);
      expect(hardHrefs(readFileSync(f, "utf8")).flatMap((h) => hrefProblems(h, here))).toEqual([]);
    });
  }

  it("inline HTML hrefs in every published markdown page resolve on the site", () => {
    const bad: string[] = [];
    let seen = 0;
    for (const [route, src] of SOURCE_OF) {
      const md = readFileSync(src, "utf8");
      const site = SITE_PAGES.some(([s]) => s === src) ? md : rewriteLinks(md, src, ctx);
      const hrefs = htmlHrefsOf(site);
      seen += hrefs.length;
      for (const h of hrefs) bad.push(...hrefProblems(h, [hereOf(route)]).map((p) => `${src}: ${p}`));
    }
    expect(seen).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });

  it("the pages a component renders on come from the pages, Layout.vue's slots and imports", () => {
    // `/` names <StartHere />, which imports DoorsCard (`id="ways-in"`); CompileSeam sits in
    // Layout's `#home-hero-before` slot, so only the `layout: home` page renders it.
    expect([...componentsOn("/")]).toEqual(expect.arrayContaining(["StartHere", "DoorsCard", "CompileSeam"]));
    expect(componentsOn("/reference").has("CompileSeam")).toBe(false);
    expect(componentsOn("/reference").has("TitleBlockFooter")).toBe(true);
    expect(pagesOf(`${THEME}/CompileSeam.vue`).map((h) => h.page)).toEqual(["/"]);
    expect(hrefProblems("#ways-in", pagesOf(`${THEME}/CompileSeam.vue`))).toEqual([]);
  });

  it("a dead hard-coded href is caught", () => {
    const home = [hereOf("/")];
    expect(hrefProblems("/nope", home)).toEqual(["/nope (no such route or public file)"]);
    expect(hrefProblems("nope", home)).toEqual(["nope (relative: write a site route)"]);
    expect(hrefProblems("#nope", home)).toEqual(["#nope (no id on /)"]);
    expect(hrefProblems("#ways-in", [hereOf("/reference")])).toEqual(["#ways-in (no id on /reference)"]);
    expect(hrefProblems("#x", [])).toEqual(["#x (a same-page link in a source that renders on no page)"]);
    expect(hrefProblems("/reference#nope", home)).toEqual(["/reference#nope (no heading with that VitePress id)"]);
    expect(hrefProblems("https://archlang.uk/nope", home)).toEqual([
      "https://archlang.uk/nope (no such route or public file)",
    ]);
    // Live: a route, a public file, the site root, a trailing slash, another host.
    for (const ok of [
      "/start",
      "/brand/archlang-icon-plum.svg",
      "https://archlang.uk",
      "/examples/",
      "https://x.dev/a",
    ])
      expect(hrefProblems(ok, home)).toEqual([]);
  });

  // The playground's contribute dialog links the privacy page's section on contributions
  // (`PRIVACY_URL`, playground/src/contribute.ts), read as text: importing it would pull the
  // playground's modules into this program.
  it("the playground's PRIVACY_URL names a section of the privacy page", () => {
    const m = /\nexport const PRIVACY_URL = "([^"]+)";/.exec(readFileSync("playground/src/contribute.ts", "utf8"));
    expect(m, "playground/src/contribute.ts no longer declares PRIVACY_URL as a string literal").toBeTruthy();
    const url = m![1]!;
    expect(url).toMatch(/^https:\/\/archlang\.uk\/privacy#./);
    expect(hrefProblems(url, [])).toEqual([]);
    expect(hrefProblems(url.replace(/#.*/, "#nope"), [])).toEqual([
      "https://archlang.uk/privacy#nope (no heading with that VitePress id)",
    ]);
  });
});
