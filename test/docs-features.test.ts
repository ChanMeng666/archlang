/**
 * The /features page (card RM9.243): every feature one tile, with the drawing(s) the compiler makes
 * at build time from a plan in the repository (and, on the 3D tile, the 3D add-on's poster), ONE
 * plain sentence and ONE link to the page that explains it. `docs-site/features.mjs` derives the tiles and their pictures (sync-docs.mjs writes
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
 * - the component draws each tile once, its pictures with a size (lazy after the first row), and
 *   the docs home and /start each link to the page once.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { count } from "../docs-site/.vitepress/theme/facts-text.js";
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
import { ROUND } from "./helpers/net-area-stamp-fixtures.js";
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
  code?: { lang: string; text: string; label: string };
  message?: string;
  facts?: { rooms: Array<{ label: string; area: string }>; total: string; totalLabel: string; counts: string };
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
type Tile = { key: string; title: string; sentence: string; alt: string | string[]; show: Show };
const { EMBED_PAGE, FEATURES, FORBIDDEN_WORDS, MAX_SENTENCE_WORDS, PICTURE_ROUTE, featuresPage, reframe, wordCount } =
  featuresModule as unknown as {
    EMBED_PAGE: string;
    FEATURES: Tile[];
    FORBIDDEN_WORDS: string[];
    MAX_SENTENCE_WORDS: number;
    PICTURE_ROUTE: string;
    featuresPage: (repo: string, core: Core, table?: Tile[]) => { files: Record<string, string>; cards: Card[] };
    reframe: (svg: string, frame: string) => string;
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
/** The drawing alone, as features.mjs draws a plan: labelled only for a tile that reads the labels. */
const drawing = (source: string, annotate = false): string =>
  compile(source, { noCache: true, drawingOnly: true, ...(annotate ? { annotate: true } : {}) }).svg;
/** A root's `viewBox` value, verbatim. */
const frameOf = (svg: string): string => {
  const at = svg.indexOf('viewBox="') + 9;
  return svg.slice(at, svg.indexOf('"', at));
};
/** Every text a tile shows a reader. */
const shown = (c: Card): string[] => [
  c.title,
  c.sentence,
  c.link.text,
  ...c.pictures.flatMap((p) => [p.alt, p.caption ?? ""]),
  ...(c.formats ?? []).map((f) => f.name),
  c.message ?? "",
  ...(c.facts ? [...c.facts.rooms.map((r) => r.label), c.facts.totalLabel, c.facts.counts] : []),
  ...(c.lines ? [c.lines.lead, c.lines.rest, c.lines.limits] : []),
];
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
  "facts",
  "relations",
  "export",
  "themes",
  "checks",
  "repair",
  "sheets",
  "web-page",
  "markdown",
  "chat",
  "editor",
  "command-line",
  "from-a-picture",
  "3d-preview",
];

suite("the /features page", () => {
  it("pins the tiles' keys, in order, and every picture's file name: other pages link to them", () => {
    expect(page.cards.map((c) => c.key)).toEqual(KEYS);
    expect(FEATURES.map((f) => f.key)).toEqual(KEYS);
    expect(PICTURE_ROUTE).toBe("/feature-pictures");
    // The picture URLs are a contract: `<key>.svg` is each tile's first picture.
    for (const c of page.cards) expect(c.pictures[0]!.src, c.key).toBe(`${PICTURE_ROUTE}/${c.key}.svg`);
    // Every file name written out, the themes' too: a renamed or reordered theme fails here.
    const FILES = [
      ...["dimensions.svg", "furniture.svg", "floors.svg", "floors.L2.svg", "facts.svg", "relations.svg"],
      ...["export.svg", "themes.svg", "themes.mono.svg", "themes.dark.svg", "themes.presentation.svg"],
      ...["themes.rendered.svg", "checks.svg", "checks.fixed.svg", "repair.svg", "repair.repaired.svg"],
      ...["sheets.svg", "web-page.svg", "markdown.svg", "chat.svg", "editor.svg", "command-line.svg"],
      ...["from-a-picture.svg", "3d-preview.svg"],
    ];
    const ours = page.cards
      .flatMap((c) => c.pictures.map((p) => p.src))
      .filter((src) => src.startsWith(`${PICTURE_ROUTE}/`));
    expect(ours).toEqual(FILES.map((f) => `${PICTURE_ROUTE}/${f}`));
    expect(Object.keys(page.files).sort()).toEqual([...FILES].sort());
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
    // The component draws one tile per card: its figure, each picture with its size (lazy after the
    // first row), the block of text that scrolls (the Markdown tile's) focusable and named, the
    // sentence once and the link once.
    const vue = read("docs-site/.vitepress/theme/components/FeatureCards.vue");
    const template = vue.slice(vue.indexOf("<template>"), vue.indexOf("</template>\n\n<style"));
    expect(template.match(/<li\s+v-for="\(c, ci\) in CARDS"/g)).toHaveLength(1);
    expect(vue).toContain('const EAGER = FULL.has(CARDS[0]?.show ?? "") ? 1 : 2;');
    const pres = template.match(/<pre\b[^>]*>/g) ?? [];
    expect(pres.length).toBeGreaterThan(0);
    const focusable = pres.filter((pre) => pre.includes('tabindex="0"'));
    expect(focusable).toHaveLength(1);
    expect(focusable[0]).toContain(`c.code.lang === 'markdown'`);
    expect(focusable[0]).toContain('role="region"');
    expect(focusable[0]).toContain(':aria-label="c.code.label"');
    expect(card("markdown").code!.label.length).toBeGreaterThan(10);
    expect(template.match(/<figure\b/g)).toHaveLength(1);
    // A demo tile (card RM9.244) plays its demo in place of its pictures (test/docs-demos.test.ts).
    expect(template.match(/<SimDemo v-if="c\.demo" :which="c\.demo" \/>/g)).toHaveLength(1);
    expect(template).toContain('<div v-else class="feature__pics"');
    expect(template.match(/v-for="p in c\.pictures"/g)).toHaveLength(1);
    const imgs = template.match(/<img\b[^>]*>/g) ?? [];
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) {
      expect(img).toContain(`:loading="ci < EAGER ? 'eager' : 'lazy'"`);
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
    }
    expect(new Set(page.cards.map((c) => c.sentence)).size).toBe(page.cards.length);
  });

  it("uses none of the words RM-D314 rules out, in any text a tile shows", () => {
    for (const c of page.cards)
      for (const text of shown(c))
        expect(/\b(design|layout|lay out|arrang)\w*/i.exec(text)?.[0], `${c.key}: "${text}"`).toBeUndefined();
  });

  it("claims nothing first or only, and shows no count of stars, downloads or a score", () => {
    for (const c of page.cards) {
      const text = shown(c).join("\n");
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
    const { pages } = compile(read(s.levels!), { noCache: true, drawingOnly: true });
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
    expect(bare(svg)).toBe(drawing(source, true));
    const label = ` data-arch-id="${s.room}" data-arch-kind="room"`;
    expect(copies(svg).length).toBeGreaterThan(0);
    expect(copies(svg).every((el) => el.includes(label))).toBe(true);
  });

  it("lists the drawing's room areas alongside the total and counts from describe()", () => {
    const source = read(show("facts").facts!);
    const d = describe(source);
    const c = card("facts");
    const svg = svgOf(c.pictures[0]!);
    expect(svg).toBe(drawing(source, true));
    expect(d.rooms.map((r) => r.net_area_m2)).toEqual([22.33, 8.12, 3.71, 4.13]);
    const stamps = ["22.3", "8.1", "3.7", "4.1"];
    expect(c.facts!.rooms).toEqual(d.rooms.map((r, i) => ({ label: r.label, area: `${stamps[i]} m² (net)` })));
    for (const [i, r] of d.rooms.entries()) {
      expect(svg, r.label).toContain(` data-arch-id="${r.id}" `);
      expect(svg, r.label).toContain(`>${stamps[i]} m²</text>`);
      expect(svg, r.label).toContain(`>${r.label}</text>`);
    }
    expect(d.totals.net_floor_area_m2).toBe(38.29);
    expect(c.facts!.total).toBe("38.29 m² (net)");
    // Counts in the site's words (theme/facts-text.ts), and the alt's room count from describe().
    expect(c.facts!.counts).toBe(
      [count(d.totals.rooms, "room"), count(d.totals.doors, "door"), count(d.totals.windows, "window")].join(" · "),
    );
    expect(c.pictures[0]!.alt).toContain(` ${count(d.totals.rooms, "room")}, `);
  });

  it("reads 9.4473 and 9.45 m² from the drawing even when both report 9.45", () => {
    const tie = ROUND.replace("schedule rooms net", "schedule rooms");
    for (const [source, stamp] of [
      [tie.replaceAll("3800", "3799"), "9.4"], // 2.7 × 3.499
      [tie, "9.5"], // 2.7 × 3.5
    ] as const) {
      expect(describe(source).rooms[0]!.net_area_m2).toBe(9.45);
      const result = featuresPage(
        process.cwd(),
        { ...core, compile: (_, opts) => compile(source, opts), describe: () => describe(source) },
        FEATURES.filter((f) => f.key === "facts"),
      );
      const facts = result.cards[0]!;
      expect(result.files[fileOf(facts.pictures[0]!)]).toContain(`>${stamp} m²</text>`);
      expect(facts.facts!.rooms).toEqual([{ label: "Nine", area: `${stamp} m² (net)` }]);
      expect(facts.facts!.total).toBe("9.45 m² (net)");
    }
  });

  it("draws the plan in every theme the core names, in its order", () => {
    const source = read(show("themes").themes!);
    const c = card("themes");
    expect(c.pictures.map((p) => p.caption)).toEqual(["blueprint", "mono", "dark", "presentation", "rendered"]);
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
    expect(bare(before!)).toBe(drawing(variant, true));
    expect(frameOf(after!), "one frame, one scale").toBe(frameOf(before!));
    const span = found[0]!.span!;
    expect(copies(before!).length).toBeGreaterThan(0);
    expect(copies(before!).every((el) => el.includes(` data-span="${span.start}:${span.end}"`))).toBe(true);
    expect(bare(after!)).toBe(drawing(source, true));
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
    const [own, ownAfter] = [drawing(source, true), drawing(fixed.source, true)];
    // One frame for both, so they are drawn at one scale: the frame of the one that holds the other.
    const frame = frameOf(before!);
    expect(frameOf(after!)).toBe(frame);
    expect([frameOf(own), frameOf(ownAfter)]).toContain(frame);
    const box = (f: string) => f.split(" ").map(Number) as [number, number, number, number];
    const [fx, fy, fw, fh] = box(frame);
    for (const [x, y, w, h] of [box(frameOf(own)), box(frameOf(ownAfter))])
      expect(fx <= x && fy <= y && fx + fw >= x + w && fy + fh >= y + h, frame).toBe(true);
    // Only the frame moved: each drawing as compiled, reframed, is the picture under its marks.
    expect(bare(before!)).toBe(reframe(own, frame));
    expect(bare(after!)).toBe(reframe(ownAfter, frame));
    expect(reframe(own, frameOf(own))).toBe(own);
    expect(copies(before!).length).toBeGreaterThan(0);
    expect(copies(after!).length).toBeGreaterThan(0);
  });

  it("shows a whole sheet with its title block: its name and its date", () => {
    const source = read(show("sheets").sheet!);
    const svg = svgOf(card("sheets").pictures[0]!);
    expect(svg).toBe(compile(source, { noCache: true }).svg);
    const title = parse(source).plan!.title!;
    expect(svg).toContain(`>${title.project}</text>`);
    expect(title.date).toBeTruthy();
    expect(svg).toContain(`>${title.date}</text>`);
  });

  it("lists the core's export formats, each in plain words", () => {
    const c = card("export");
    expect(c.formats!.map((f) => f.id)).toEqual(EXPORT_FORMATS.map((f) => f.id));
    for (const f of c.formats!) expect(f.name).toBe(FORMAT_WORDS[f.id]);
    // The formats the sentence speaks of (a picture, a page to print, a file for drawing programs).
    const said = (show("export") as unknown as { said: string[] }).said;
    expect(said).toEqual(["svg", "png", "pdf", "dxf"]);
    for (const id of said) expect(c.formats!.map((f) => f.id)).toContain(id);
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
    // The sheet's title block, its name and its date each gone from what is drawn.
    expect(run(withSvg((svg) => svg.replace(">Sheet Notes Flat</text>", "></text>")))).toThrow(
      /does not draw its title block's project name/,
    );
    expect(run(withSvg((svg) => svg.replace(">2026-10-13</text>", "></text>")))).toThrow(
      /does not draw its title block's date/,
    );
    // A repair that leaves the bed outside every room: its outline, from the shape, is checked.
    expect(
      run({
        ...core,
        repair: ((s: string) => {
          const source = s.replace("(5300, -800)", "(5300, -500)");
          if (source === s) throw new Error("the lesson's bed is no longer at (5300, -800): move this case with it");
          return { ...repair(s), source };
        }) as unknown as typeof repair,
      }),
    ).toThrow(/repair: after repair\(\), bed_1's outline is not inside a room/);
    // A drawing's room area no longer matches its scene.
    expect(run(withSvg((svg) => svg.replace(">22.3 m²</text>", ">22.4 m²</text>")))).toThrow(
      /labels Living \/ Kitchen 22\.4 m², not 22\.3 m²/,
    );
  });

  it("fails the build when the table asks for what is not there, or breaks its word rules", {
    timeout: 120_000,
  }, () => {
    /** The table with tile `key` changed by `patch` (its `show` merged). */
    const tableWith = (key: string, patch: Partial<Tile>): Tile[] =>
      FEATURES.map((f) => (f.key === key ? { ...f, ...patch, show: { ...f.show, ...(patch.show ?? {}) } } : f));
    const run = (table: Tile[]) => () => featuresPage(process.cwd(), core, table);
    // A page with no `<arch-plan src=…>` fence for the web-page tile.
    expect(run(tableWith("web-page", { show: { embed: "docs-site/features.md" } }))).toThrow(
      /docs-site\/features\.md has no html fence with an <arch-plan src=…> element/,
    );
    // A 3D asset the manifest does not list.
    expect(run(tableWith("3d-preview", { show: { preview3d: "no-such-plan" } }))).toThrow(
      /public\/3d\/manifest\.json lists no plan no-such-plan/,
    );
    // A room no line places by relation.
    expect(run(tableWith("relations", { show: { room: "living" } }))).toThrow(/has 0 lines placing living by relation/);
    // A format the sentence speaks of that the core does not write.
    expect(run(tableWith("export", { show: { said: ["svg", "obj"] } as unknown as Show }))).toThrow(
      /the sentence speaks of obj, which EXPORT_FORMATS lacks/,
    );
    // The word rules, on the sentence and on every other text a tile shows.
    expect(
      run(tableWith("furniture", { sentence: "Beds and sofas, each drawn to its real size in the layout." })),
    ).toThrow(/says "layout…" \(RM-D314\)/);
    expect(run(tableWith("furniture", { title: "Furniture to arrange" }))).toThrow(
      /"Furniture to arrange" says "arrang…"/,
    );
    expect(
      run(tableWith("dimensions", { alt: ["A designed bungalow with every measurement line coloured purple."] })),
    ).toThrow(/says "design…" \(RM-D314\)/);
    expect(
      run(
        tableWith("dimensions", {
          sentence: "The lengths of all the walls and all of the rooms are written all around the whole plan for you.",
        }),
      ),
    ).toThrow(/dimensions: the sentence has 20 words/);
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
