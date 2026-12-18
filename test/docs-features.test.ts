/**
 * The /features page (card RM9.243): every feature one tile, with the picture(s) the compiler draws
 * at build time from a plan in the repository, ONE plain sentence and ONE link to the page that
 * explains it. `docs-site/features.mjs` derives the tiles and their pictures (sync-docs.mjs writes
 * them, site-markdown.mjs copies them into `/features.md`); this runs that derivation on the real
 * compiler and holds what the card asks:
 *
 * - the tiles' keys and the picture URLs (`/feature-pictures/<key>.svg` and the tile's other
 *   files), which other pages may link to, are pinned;
 * - every sentence is at most 18 words, plain (no command, code name, error code or file-format
 *   name, none of "design", "layout" or "arrange"), and no text on a tile claims to be first or only
 *   or counts stars or downloads;
 * - every picture is derived: each is recomputed here from `src/` and compared byte for byte, and
 *   what a tile states (the finding it quotes, the areas, the formats, the theme names, the 3D
 *   preview's lines) equals what the core or the package says;
 * - the build fails, rather than show nothing or a stale claim, when what a tile looks for is gone
 *   (a broken core planted in memory);
 * - the component draws each tile once, its pictures lazy with a size, and the docs home and
 *   /start each link to the page once.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { areaText, count } from "../docs-site/.vitepress/theme/facts-text.js";
import {
  compile,
  describe,
  EXPORT_FORMATS,
  extractArchBlocks,
  lint,
  parse,
  REL_DIRS,
  repair,
  THEMES,
} from "../src/index.js";
// Imported statically (as test/docs-words.test.ts does) so that the local gate's import graph runs
// this file when features.mjs changes; its exports are typed below.
// @ts-expect-error plain .mjs module without declarations
import * as featuresModule from "../docs-site/features.mjs";
// @ts-expect-error plain .mjs module without declarations
import * as threeDModule from "../docs-site/three-d.mjs";
// @ts-expect-error plain .mjs module without declarations
import * as wordsModule from "../docs-site/words.mjs";

interface Picture {
  src: string;
  width: number;
  height: number;
  alt: string;
  caption?: string;
  webp?: string;
}
interface Card {
  key: string;
  title: string;
  sentence: string;
  link: { href: string; text: string };
  show: string;
  pictures: Picture[];
  code?: { lang: string; text: string };
  message?: string;
  facts?: { rooms: Array<{ label: string; area: string }>; total: string; counts: string };
  formats?: Array<{ id: string; name: string }>;
  lines?: { lead: string; rest: string; limits: string };
  plan?: string;
}
type Core = {
  compile: typeof compile;
  describe: typeof describe;
  lint: typeof lint;
  parse: typeof parse;
  repair: typeof repair;
  extractArchBlocks: typeof extractArchBlocks;
  EXPORT_FORMATS: typeof EXPORT_FORMATS;
  THEMES: typeof THEMES;
  REL_DIRS: typeof REL_DIRS;
};
type Show = Record<string, string>;
const { EMBED_PAGE, FEATURES, FORBIDDEN_WORDS, MAX_SENTENCE_WORDS, PICTURE_ROUTE, featuresPage, wordCount } =
  featuresModule as unknown as {
    EMBED_PAGE: string;
    FEATURES: Array<{ key: string; show: Show }>;
    FORBIDDEN_WORDS: string[];
    MAX_SENTENCE_WORDS: number;
    PICTURE_ROUTE: string;
    featuresPage: (repo: string, core: Core) => { files: Record<string, string>; cards: Card[] };
    wordCount: (s: string) => number;
  };
const { previewLines, threeDAssets, PAYLOAD } = threeDModule as unknown as {
  previewLines: (repo: string) => { lead: string; rest: string; label: string; limits: string };
  threeDAssets: (repo: string) => Array<{ name: string; source: string; poster: { webp: string; png: string } }>;
  PAYLOAD: string;
};
const { EMPHASIS, FORMAT_WORDS } = wordsModule as unknown as {
  EMPHASIS: string;
  FORMAT_WORDS: Record<string, string>;
};

const core: Core = {
  compile,
  describe,
  lint,
  parse,
  repair,
  extractArchBlocks,
  EXPORT_FORMATS,
  THEMES,
  REL_DIRS,
};
const page = featuresPage(process.cwd(), core);
const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const card = (key: string): Card => page.cards.find((c) => c.key === key)!;
const show = (key: string): Show => FEATURES.find((f) => f.key === key)!.show;
const fileOf = (p: Picture): string => p.src.slice(`${PICTURE_ROUTE}/`.length);
const svgOf = (p: Picture): string => page.files[fileOf(p)]!;
/** The labelled drawing alone, as features.mjs draws a plan. */
const drawing = (source: string): string => compile(source, { noCache: true, annotate: true, drawingOnly: true }).svg;
/** `svg` without the one `<style>` a picture adds after the root tag. */
const unstyled = (svg: string): string => {
  const at = svg.indexOf("<style>");
  return at < 0 ? svg : svg.slice(0, at) + svg.slice(svg.indexOf("</style>", at) + "</style>".length);
};
const TOP = `<g id="${EMPHASIS}">`;
/** The markup of the group a picture draws last, on top of the plan (empty when it has none). */
const topOf = (svg: string): string => {
  const at = svg.indexOf(TOP);
  return at < 0 ? "" : svg.slice(at + TOP.length, svg.indexOf("</g>", at));
};
/** `svg` without its style and the group drawn on top: the drawing it was made from. */
const bare = (svg: string): string => {
  const plain = unstyled(svg);
  const at = plain.indexOf(TOP);
  return at < 0 ? plain : plain.slice(0, at) + plain.slice(plain.indexOf("</g>", at) + "</g>".length);
};
/** A layer group's body as drawn, the space between its elements taken out. */
const layerBody = (svg: string, id: string): string => {
  const at = svg.indexOf(`<g id="${id}"`);
  if (at < 0) return "";
  const open = svg.indexOf(">", at) + 1;
  return svg.slice(open, svg.indexOf("</g>", open)).replace(/>\s+</g, "><").trim();
};
/** Every element copied on top, as whole leaf elements. */
const copies = (svg: string): string[] =>
  topOf(svg).match(/<(?:polygon|path|line|polyline|rect|circle|ellipse)\b[^>]*\/>|<text\b[^>]*>[^<]*<\/text>/g) ?? [];

/** Text that reads as code: an identifier with an underscore, a symbol, or markup. */
const CODE_LIKE = /\b[A-Za-z]+_[A-Za-z_]+\b|[`{}<>=]|\(\)/;
/** Words a reader with no technical background would have to look up (test/docs-words.test.ts's list). */
const JARGON =
  /\b(AST|DSL|deterministic\w*|lint\w*|SVG|DXF|PDF|PNG|JSON|TXT|CLI|API|syntax|pars(e|er|ing)|compiler|render\w*|annotat\w*|diagnostic\w*|Markdown|HTML|MCP)\b/i;
/** No surface claims to be first or only, nor counts stars, downloads or scores (RM-D315). */
const CLAIMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/(?<![-\w])first\b/i, "a novelty claim"],
  [/(?<![-\w])only\b/i, "a novelty claim"],
  [/\b\d[\d,.]*\s*(stars?|downloads?|installs?|points?)\b|\bscore/i, "a traction count or a score"],
];

const KEYS = [
  "dimensions",
  "furniture",
  "floors",
  "relations",
  "facts",
  "themes",
  "checks",
  "repair",
  "sheets",
  "export",
  "web-page",
  "markdown",
  "3d-preview",
];

suite("the /features page", () => {
  it("has the card's thirteen tiles, keys pinned: other pages link to their pictures", () => {
    expect(page.cards.map((c) => c.key)).toEqual(KEYS);
    expect(FEATURES.map((f) => f.key)).toEqual(KEYS);
    expect(PICTURE_ROUTE).toBe("/feature-pictures");
    // The picture URLs are a contract: `<key>.svg` is each tile's first picture.
    for (const c of page.cards) expect(c.pictures[0]!.src, c.key).toBe(`${PICTURE_ROUTE}/${c.key}.svg`);
    expect(Object.keys(page.files).sort()).toEqual(
      [
        ...KEYS.map((k) => `${k}.svg`),
        "floors.L2.svg",
        ...Object.keys(THEMES)
          .slice(1)
          .map((t) => `themes.${t}.svg`),
        "checks.fixed.svg",
        "repair.repaired.svg",
      ].sort(),
    );
  });

  it("gives every tile its pictures with alt text and a size, one sentence and one link", () => {
    for (const c of page.cards) {
      expect(c.pictures.length, c.key).toBeGreaterThan(0);
      for (const p of c.pictures) {
        expect(p.alt.length, `${c.key}: ${p.src}`).toBeGreaterThan(20);
        expect(p.width, p.src).toBeGreaterThan(0);
        expect(p.height, p.src).toBeGreaterThan(0);
        if (p.src.startsWith(`${PICTURE_ROUTE}/`)) expect(svgOf(p), p.src).toMatch(/^<svg\b/);
      }
      expect(c.link.href.startsWith("/"), `${c.key}: a page of this site`).toBe(true);
      expect(c.link.text.length, c.key).toBeGreaterThan(0);
    }
    const alts = page.cards.flatMap((c) => c.pictures.map((p) => p.alt));
    expect(new Set(alts).size).toBe(alts.length);
    // The component draws one tile per card: its figure, each picture lazy with its size, the
    // sentence once and the link once.
    const vue = read("docs-site/.vitepress/theme/components/FeatureCards.vue");
    const template = vue.slice(vue.indexOf("<template>"), vue.indexOf("</template>\n\n<style"));
    expect(template.match(/<li\s+v-for="c in CARDS"/g)).toHaveLength(1);
    expect(template.match(/<figure\b/g)).toHaveLength(1);
    expect(template.match(/v-for="p in c\.pictures"/g)).toHaveLength(1);
    const imgs = template.match(/<img\b[^>]*>/g) ?? [];
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) {
      expect(img).toContain('loading="lazy"');
      expect(img).toContain(':width="p.width"');
      expect(img).toContain(':height="p.height"');
      expect(img).toContain(':alt="p.alt"');
    }
    expect(template.match(/\{\{ c\.sentence \}\}/g)).toHaveLength(1);
    expect(template.match(/:href="c\.link\.href"/g)).toHaveLength(1);
  });

  it(`gives every tile one plain sentence of at most ${MAX_SENTENCE_WORDS} words`, () => {
    expect(MAX_SENTENCE_WORDS).toBe(18);
    expect(FORBIDDEN_WORDS).toEqual(["design", "layout", "arrang"]);
    for (const c of page.cards) {
      const s = c.sentence;
      expect(wordCount(s), `${c.key}: "${s}"`).toBeLessThanOrEqual(MAX_SENTENCE_WORDS);
      expect(s.endsWith("."), c.key).toBe(true);
      expect(s.slice(0, -1), `${c.key}: one sentence`).not.toMatch(/[.!?](\s|$)/);
      expect(JARGON.exec(s)?.[0], `${c.key}: a word to look up`).toBeUndefined();
      expect(CODE_LIKE.exec(s)?.[0], `${c.key}: code in the sentence`).toBeUndefined();
      expect(/\b[EW]_[A-Z_]+\b/.exec(s)?.[0], `${c.key}: an error code`).toBeUndefined();
      expect(/\b(design|layout|arrang)\w*/i.exec(s)?.[0], `${c.key}: RM-D314`).toBeUndefined();
    }
    expect(new Set(page.cards.map((c) => c.sentence)).size).toBe(page.cards.length);
  });

  it("claims nothing first or only, and shows no count of stars, downloads or a score", () => {
    for (const c of page.cards) {
      const text = [
        c.title,
        c.sentence,
        c.link.text,
        c.message ?? "",
        ...c.pictures.flatMap((p) => [p.alt, p.caption ?? ""]),
        ...(c.formats ?? []).map((f) => f.name),
      ].join("\n");
      for (const [re, why] of CLAIMS) expect(re.exec(text)?.[0], `${c.key}: ${why}`).toBeUndefined();
    }
    const md = read("docs-site/features.md");
    for (const [re, why] of CLAIMS) expect(re.exec(md)?.[0], `features.md: ${why}`).toBeUndefined();
  });

  it("emphasises the layer the dimension and furniture tiles name, on top of the faded plan", () => {
    for (const key of ["dimensions", "furniture"]) {
      const s = show(key);
      const plain = drawing(read(s.plan!));
      const svg = svgOf(card(key).pictures[0]!);
      expect(bare(svg), key).toBe(plain);
      expect(topOf(svg), key).toBe(layerBody(plain, s.layer!));
      expect(topOf(svg).length, key).toBeGreaterThan(0);
      expect(svg, `${key}: fades the plan`).toContain(`svg>g:not(#${EMPHASIS}) :is(`);
    }
  });

  it("draws each storey of the floors tile as its own drawing, its stairs on top", () => {
    const s = show("floors");
    const { pages } = compile(read(s.levels!), { noCache: true, annotate: true, drawingOnly: true });
    const c = card("floors");
    expect(pages!.length).toBeGreaterThan(1);
    expect(c.pictures.map((p) => p.caption)).toEqual(pages!.map((p) => `Floor ${p.level}`));
    for (const [i, p] of pages!.entries()) {
      const svg = svgOf(c.pictures[i]!);
      expect(bare(svg)).toBe(p.svg);
      expect(topOf(svg)).toBe(layerBody(p.svg, s.stairs!));
      expect(topOf(svg).length).toBeGreaterThan(0);
    }
  });

  it("shows the line that places a room against another, and that room on top", () => {
    const s = show("relations");
    const source = read(s.relation!);
    const c = card("relations");
    expect(source.split("\n").map((l) => l.trim())).toContain(c.code!.text);
    expect(c.code!.text.startsWith(`room id=${s.room} `)).toBe(true);
    expect(REL_DIRS.some((d) => c.code!.text.includes(` ${d} `))).toBe(true);
    const svg = svgOf(c.pictures[0]!);
    expect(bare(svg)).toBe(drawing(source));
    const label = ` data-arch-id="${s.room}" data-arch-kind="room"`;
    expect(copies(svg).length).toBeGreaterThan(0);
    expect(copies(svg).every((el) => el.includes(label))).toBe(true);
  });

  it("lists the areas and counts describe() reports for the facts tile", () => {
    const source = read(show("facts").facts!);
    const d = describe(source);
    const c = card("facts");
    // In the docs site's words for an area and a count (theme/facts-text.ts, the playground's rule).
    expect(c.facts!.rooms).toEqual(d.rooms.map((r) => ({ label: r.label, area: areaText(r.net_area_m2, r.area_m2) })));
    expect(c.facts!.total).toBe(areaText(d.totals.net_floor_area_m2, d.totals.floor_area_m2));
    expect(c.facts!.counts).toBe(
      [count(d.totals.rooms, "room"), count(d.totals.doors, "door"), count(d.totals.windows, "window")].join(" · "),
    );
    // Net areas, as the drawing labels its rooms.
    for (const r of d.rooms) expect(r.net_area_m2, r.label).toBeDefined();
    expect(svgOf(c.pictures[0]!)).toBe(drawing(source));
  });

  it("draws the plan in every theme the core names, in its order", () => {
    const source = read(show("themes").themes!);
    const c = card("themes");
    expect(c.pictures.map((p) => p.caption)).toEqual(Object.keys(THEMES));
    for (const [i, name] of Object.keys(THEMES).entries()) {
      expect(svgOf(c.pictures[i]!), name).toBe(
        compile(source, { noCache: true, drawingOnly: true, theme: THEMES[name] }).svg,
      );
      expect(c.pictures[i]!.alt).toContain(name);
    }
  });

  it("quotes the real linter's finding on a plan without one line, then shows the plan as written", () => {
    const s = show("checks");
    const source = read(s.check!);
    const c = card("checks");
    expect(lint(source)).toEqual([]);
    const lines = source.split("\n");
    const variant = lines.filter((l) => !l.trimStart().startsWith(s.drop!)).join("\n");
    expect(lines.length - variant.split("\n").length).toBe(1);
    const found = lint(variant);
    expect(found.map((d) => d.code)).toEqual([s.code]);
    expect(c.message).toBe(found[0]!.message);
    expect(JARGON.exec(c.message!)?.[0], c.message).toBeUndefined();
    const [before, after] = c.pictures.map(svgOf);
    expect(bare(before!)).toBe(drawing(variant));
    const span = found[0]!.span!;
    expect(copies(before!).length).toBeGreaterThan(0);
    expect(copies(before!).every((el) => el.includes(` data-span="${span.start}:${span.end}"`))).toBe(true);
    expect(bare(after!)).toBe(drawing(source));
    expect(copies(after!).length, "the element put back, on top").toBeGreaterThan(0);
  });

  it("shows a repair the core's repair() makes, and lint() quiet after it", () => {
    const s = show("repair");
    const source = read(s.repair!);
    expect(lint(source).map((d) => d.code)).toEqual([s.code]);
    const fixed = repair(source);
    expect(fixed.changed).toBe(true);
    expect(fixed.unresolved).toEqual([]);
    expect(lint(fixed.source)).toEqual([]);
    const [before, after] = card("repair").pictures.map(svgOf);
    expect(bare(before!)).toBe(drawing(source));
    expect(bare(after!)).toBe(drawing(fixed.source));
    expect(copies(before!).length).toBeGreaterThan(0);
    expect(copies(after!).length).toBeGreaterThan(0);
  });

  it("shows a whole sheet with its title block", () => {
    const source = read(show("sheets").sheet!);
    const svg = svgOf(card("sheets").pictures[0]!);
    expect(svg).toBe(compile(source, { noCache: true }).svg);
    expect(svg).toContain(`>${parse(source).plan!.title!.project}</text>`);
  });

  it("lists the core's export formats, each in plain words", () => {
    const c = card("export");
    expect(c.formats!.map((f) => f.id)).toEqual(EXPORT_FORMATS.map((f) => f.id));
    for (const f of c.formats!) expect(f.name).toBe(FORMAT_WORDS[f.id]);
    expect(svgOf(c.pictures[0]!)).toBe(drawing(read(show("export").export!)));
  });

  it("shows the <arch-plan> lines of the embed page and the drawing the element draws", () => {
    const c = card("web-page");
    expect(read(EMBED_PAGE)).toContain(`\`\`\`html\n${c.code!.text}\n\`\`\``);
    expect(c.code!.text).toContain("<arch-plan src=");
    expect(existsSync(c.plan!)).toBe(true);
    expect(c.code!.text).toContain(`/examples/${c.plan!.split("/").pop()}`);
    expect(svgOf(c.pictures[0]!)).toBe(compile(read(c.plan!), { accessible: true }).svg);
  });

  it("shows a fenced plan and the drawing put in its place", () => {
    const source = read(show("markdown").markdown!);
    const c = card("markdown");
    const fences = extractArchBlocks(c.code!.text);
    expect(fences).toHaveLength(1);
    expect(fences[0]!.source.trimEnd()).toBe(source.trimEnd());
    expect(svgOf(c.pictures[0]!)).toBe(compile(source, { noCache: true }).svg);
  });

  it("shows the 3D preview beside its plan, with the package's two lines", () => {
    const c = card("3d-preview");
    const asset = threeDAssets(process.cwd()).find((a) => a.name === show("3d-preview").preview3d)!;
    expect(svgOf(c.pictures[0]!)).toBe(drawing(read(asset.source)));
    expect(c.pictures[1]!.src).toBe(asset.poster.png);
    expect(c.pictures[1]!.webp).toBe(asset.poster.webp);
    const lines = previewLines(process.cwd());
    expect(c.lines).toEqual({ lead: lines.lead, rest: lines.rest, limits: lines.limits });
    // The package's own text, as payload.ts declares it (packages/archlang-3d/test/docs-site.test.ts
    // holds three-d.mjs's reading equal to the exports).
    const payload = read(PAYLOAD);
    expect(payload).toContain(JSON.stringify(lines.label));
    expect(payload).toContain(JSON.stringify(lines.limits));
    expect(`${c.lines!.lead} ${c.lines!.rest}`).toBe(lines.label);
  });

  it("fails the build when what a tile looks for is gone", { timeout: 120_000 }, () => {
    const withSvg = (edit: (svg: string) => string): Core => ({
      ...core,
      compile: ((src: string, opts: object) => {
        const out = compile(src, opts);
        return {
          ...out,
          svg: edit(out.svg),
          ...(out.pages ? { pages: out.pages.map((p) => ({ ...p, svg: edit(p.svg) })) } : {}),
        };
      }) as unknown as typeof compile,
    });
    const run = (c: Core) => () => featuresPage(process.cwd(), c);
    expect(run(withSvg((svg) => svg.replace('<g id="A-FURN"', '<g id="A-FURNS"')))).toThrow(
      /no shape in a layer A-FURN\b/,
    );
    expect(run(withSvg((svg) => svg.replace('<g id="A-FLOR-STRS"', '<g id="A-STAIRS"')))).toThrow(
      /no shape in a layer A-FLOR-STRS\b/,
    );
    expect(run(withSvg((svg) => svg.replace(/ data-arch-kind="[^"]*"/g, "")))).toThrow(/labels no room bath/);
    expect(run({ ...core, THEMES: {} as typeof THEMES })).toThrow(/the core names no theme/);
    expect(
      run({ ...core, describe: ((s: string) => ({ ...describe(s), rooms: [] })) as unknown as typeof describe }),
    ).toThrow(/describe\(\) reports no rooms/);
    expect(run({ ...core, lint: (() => []) as unknown as typeof lint })).toThrow(/lint reports nothing/);
    expect(
      run({
        ...core,
        repair: ((s: string) => ({ ...repair(s), source: s, changed: false, changes: [] })) as unknown as typeof repair,
      }),
    ).toThrow(/repair\(\) changes nothing/);
    expect(
      run({ ...core, EXPORT_FORMATS: [...EXPORT_FORMATS, { id: "obj" }] as unknown as typeof EXPORT_FORMATS }),
    ).toThrow(/the format obj has no plain words/);
    expect(run({ ...core, extractArchBlocks: (() => []) as unknown as typeof extractArchBlocks })).toThrow(
      /does not read back as its plan/,
    );
  });

  it("is linked once from the docs home's steps and once from /start, and ends with two links on", () => {
    const how = read("docs-site/.vitepress/theme/HowSteps.vue");
    expect(how.match(/href="\/features"/g)).toHaveLength(1);
    expect(read("docs-site/start.md").match(/\]\(\/features\)/g)).toHaveLength(1);
    const md = read("docs-site/features.md");
    expect(md).toMatch(/^<FeatureCards \/>$/m);
    expect(md).toMatch(/^# What it can do, in pictures$/m);
    const last = md.trimEnd().split("\n").pop()!;
    expect(last).toContain("](/extend)");
    expect(last).toContain("Ready to try?");
    expect(last).toContain("](/start)");
  });
});
