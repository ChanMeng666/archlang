/**
 * The /words page (card RM9.235): about ten words a new reader meets, each with ONE picture the
 * compiler draws of the same small house and ONE plain sentence. `docs-site/words.mjs` derives the
 * cards and their pictures (sync-docs.mjs writes them, site-markdown.mjs copies them into
 * `/words.md`); this runs that derivation on the real compiler and holds what the card asks:
 *
 * - the card's ten words, in its order, each with one picture and one sentence of at most 18 words
 *   in plain words (no "AST", "DSL", "deterministic", "lint", file-format names and the like);
 * - a picture of a part is the house's own drawing with one `<style>` added and nothing else: the
 *   part is found by the labels the compiler puts on what it draws (`annotate`), never by a position
 *   typed here, and a drawing that no longer labels the part fails the build rather than fade it all;
 * - the check card quotes the real linter's finding on the house with one line taken out, and marks
 *   the element that finding points at by its span;
 * - the export card lists the core's own `EXPORT_FORMATS`, each in plain words;
 * - the component draws one picture and one sentence per card, and the docs home and /start each
 *   link to the page once.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, EXPORT_FORMATS, lint } from "../src/index.js";
// Imported statically (as test/docs-sync-list.test.ts does) so that the local gate's import graph
// runs this file when words.mjs changes; its exports are typed below.
// @ts-expect-error plain .mjs module without declarations
import * as wordsModule from "../docs-site/words.mjs";

interface Card {
  key: string;
  word: string;
  sentence: string;
  alt: string;
  show: string;
  picture: { src: string; width: number; height: number };
  source?: string;
  message?: string;
  formats?: Array<{ id: string; name: string }>;
}
type Core = {
  compile: typeof compile;
  describe: typeof describe;
  lint: typeof lint;
  EXPORT_FORMATS: typeof EXPORT_FORMATS;
};
const {
  EMPHASIS,
  FORMAT_WORDS,
  MAX_SENTENCE_WORDS,
  PICTURE_ROUTE,
  WORDS,
  WORDS_PLAN,
  wordCount,
  wordsPage,
  layerLeaves,
  layers,
} = wordsModule as unknown as {
  EMPHASIS: string;
  FORMAT_WORDS: Record<string, string>;
  MAX_SENTENCE_WORDS: number;
  PICTURE_ROUTE: string;
  WORDS: Array<{ key: string; show: unknown }>;
  WORDS_PLAN: string;
  wordCount: (s: string) => number;
  layers: (svg: string) => Array<{ id: string; name: string; leaves: string[] }>;
  layerLeaves: (groups: Array<{ name: string; leaves: string[] }>, name: string) => string[];
  wordsPage: (repo: string, core: Core) => { source: string; files: Record<string, string>; cards: Card[] };
};

const core: Core = { compile, describe, lint, EXPORT_FORMATS };
const page = wordsPage(process.cwd(), core);
const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const fileOf = (c: Card): string => c.picture.src.slice(`${PICTURE_ROUTE}/`.length);
/** The labelled drawing of the house, as wordsPage draws it. */
const drawing = (source: string): string => compile(source, { noCache: true, annotate: true, drawingOnly: true }).svg;
/** `svg` without the one `<style>` element a picture adds after the root tag. */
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
/** `svg` without its style and without the group drawn on top: the drawing it was made from. */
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
/** A brand colour, read from the site's own style sheet (as the build reads it). */
const brand = (name: string): string =>
  new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(read("docs-site/.vitepress/theme/style.css"))![1]!;

/** Text that reads as code: an identifier with an underscore, a symbol, or markup. */
const CODE_LIKE = /\b[A-Za-z]+_[A-Za-z_]+\b|[`{}<>=]|\(\)/;

/** Words a reader with no technical background would have to look up. */
const JARGON =
  /\b(AST|DSL|deterministic\w*|lint\w*|SVG|DXF|PDF|PNG|JSON|TXT|CLI|API|syntax|pars(e|er|ing)|compiler|render\w*|annotat\w*|diagnostic\w*)\b/i;

suite("the /words page", () => {
  it("has the card's ten words, in its order", () => {
    expect(page.cards.map((c) => c.word)).toEqual([
      "Floor plan",
      "Room",
      "Wall",
      "Door",
      "Window",
      "Dimension",
      "Source text",
      "Compile",
      "Check",
      "Export",
    ]);
    expect(page.cards.map((c) => c.key)).toEqual(WORDS.map((w) => w.key));
  });

  it("gives every card one picture, a file the build writes, with alt text of its own", () => {
    for (const c of page.cards) {
      expect(c.picture.src.startsWith(`${PICTURE_ROUTE}/`), c.key).toBe(true);
      expect(page.files[fileOf(c)], `${c.key}: no file for ${c.picture.src}`).toMatch(/^<svg\b/);
      expect(c.picture.width).toBeGreaterThan(0);
      expect(c.picture.height).toBeGreaterThan(0);
      expect(c.alt.length, c.key).toBeGreaterThan(c.word.length + 20);
    }
    const alts = page.cards.map((c) => c.alt);
    expect(new Set(alts).size).toBe(alts.length);
    // No alt names a side or a direction: where a part sits is the drawing's (and the compile card's
    // layout changes with the screen), so a side typed here could be wrong, as one once was.
    for (const c of page.cards)
      expect(/\b(top|bottom|left|right|above|below|under|beside|side)\b/i.exec(c.alt)?.[0], c.key).toBeUndefined();
    // The component draws one figure per card holding one picture, and one sentence under it.
    const vue = read("docs-site/.vitepress/theme/components/WordCards.vue");
    const template = vue.slice(vue.indexOf("<template>"), vue.indexOf("</template>\n\n<style"));
    expect(template.match(/<li v-for="\(c, i\) in CARDS"/g)).toHaveLength(1);
    expect(template.match(/<figure\b/g)).toHaveLength(1);
    expect(template.match(/<img\b/g)).toHaveLength(1);
    expect(template.match(/\{\{ c\.sentence \}\}/g)).toHaveLength(1);
  });

  it(`gives every card one plain sentence of at most ${MAX_SENTENCE_WORDS} words`, () => {
    expect(MAX_SENTENCE_WORDS).toBe(18);
    for (const c of page.cards) {
      expect(wordCount(c.sentence), `${c.key}: "${c.sentence}"`).toBeLessThanOrEqual(MAX_SENTENCE_WORDS);
      // One sentence: it ends with a full stop and no other sentence ends inside it.
      expect(c.sentence.endsWith("."), c.key).toBe(true);
      expect(c.sentence.slice(0, -1), `${c.key}: one sentence`).not.toMatch(/[.!?](\s|$)/);
      expect(JARGON.exec(c.sentence)?.[0], `${c.key}: a word to look up`).toBeUndefined();
    }
    expect(new Set(page.cards.map((c) => c.sentence)).size).toBe(page.cards.length);
  });

  it("draws every picture from one small house, which has no findings of its own", () => {
    expect(lint(page.source)).toEqual([]);
    const plain = drawing(page.source);
    for (const c of page.cards.filter((x) => x.show !== "check")) {
      // The house as drawn, or that drawing with one style rule and one group of copies on top added:
      // nothing in the drawing changed, moved or taken out.
      expect(bare(page.files[fileOf(c)]!), c.key).toBe(plain);
    }
    expect(page.source).toBe(read(WORDS_PLAN));
  });

  it("draws the part the compiled drawing labels on top of the faded plan, in the brand colour", () => {
    const parts = page.cards.filter((c) => c.show === "part");
    expect(parts.map((c) => c.key)).toEqual(["room", "wall", "door", "window", "dimension"]);
    const plain = drawing(page.source);
    for (const c of parts) {
      const svg = page.files[fileOf(c)]!;
      const style = svg.slice(svg.indexOf("<style>"), svg.indexOf("</style>"));
      expect(style, `${c.key}: fades the plan`).toContain(`svg>g:not(#${EMPHASIS}) :is(`);
      expect(style, `${c.key}: in the brand's plum, with a heavier stroke`).toContain(
        `{stroke:${brand("plum")};stroke-width:70}`,
      );
      // The copies are the group drawn last, right before the root closes.
      const top = topOf(svg);
      expect(svg.endsWith(`${TOP}${top}</g></svg>`) || svg.endsWith(`${TOP}${top}</g></svg>\n`), c.key).toBe(true);
      // Every copy is an element of the drawing, byte for byte, and together they are exactly what
      // the card's rule finds: every element with the label, or the whole layer group.
      const copies = top.match(
        /<(?:polygon|path|line|polyline|rect|circle|ellipse)\b[^>]*\/>|<text\b[^>]*>[^<]*<\/text>/g,
      )!;
      expect(copies.join(""), `${c.key}: only whole elements`).toBe(top);
      for (const el of copies) expect(plain, `${c.key}: ${el.slice(0, 60)}`).toContain(el);
      const show = WORDS.find((w) => w.key === c.key)!.show as { room?: string; kind?: string; layer?: string };
      if (show.layer) expect(top, c.key).toBe(layerBody(plain, show.layer));
      else {
        const label = show.room
          ? ` data-arch-id="${show.room}" data-arch-kind="room"`
          : ` data-arch-kind="${show.kind}"`;
        expect(
          copies.every((el) => el.includes(label)),
          c.key,
        ).toBe(true);
        expect(copies.length, c.key).toBe(plain.split(label).length - 1);
      }
    }
  });

  it("refuses to fade a whole picture when the drawing no longer labels the part", () => {
    // The same compiler with every element label taken out of its drawing.
    const unlabelled: Core = {
      ...core,
      compile: ((src: string, opts: object) => {
        const out = compile(src, opts);
        return { ...out, svg: out.svg.replace(/ data-arch-kind="[^"]*"/g, "") };
      }) as unknown as typeof compile,
    };
    expect(() => wordsPage(process.cwd(), unlabelled)).toThrow(/labels no room bedroom/);
    expect(() => wordsPage(process.cwd(), unlabelled)).toThrow(/labels no door/);
  });

  it("refuses when a layer group the wall or dimension card reads is renamed or empty", () => {
    const changed = (edit: (svg: string) => string): Core => ({
      ...core,
      compile: ((src: string, opts: object) => {
        const out = compile(src, opts);
        return { ...out, svg: edit(out.svg) };
      }) as unknown as typeof compile,
    });
    const renamed = changed((svg) => svg.replace('<g id="A-WALL"', '<g id="A-WALLS"'));
    expect(() => wordsPage(process.cwd(), renamed)).toThrow(/no shape in a layer A-WALL\b/);
    const emptied = changed((svg) => {
      const at = svg.indexOf('<g id="A-ANNO-DIMS"');
      const open = svg.indexOf(">", at) + 1;
      return svg.slice(0, open) + svg.slice(svg.indexOf("</g>", open));
    });
    expect(() => wordsPage(process.cwd(), emptied)).toThrow(/no shape in a layer A-ANNO-DIMS\b/);
  });

  it("quotes the real linter's finding on the house without one line, and marks where it points", () => {
    const card = page.cards.find((c) => c.key === "check")!;
    const rule = WORDS.find((w) => w.key === "check")!.show as { check: { drop: string; code: string } };
    const lines = page.source.split("\n");
    const variant = lines.filter((l) => !l.trimStart().startsWith(rule.check.drop)).join("\n");
    expect(lines.length - variant.split("\n").length).toBe(1);
    const found = lint(variant);
    expect(found.map((d) => d.code)).toEqual([rule.check.code]);
    expect(card.message).toBe(found[0]!.message);
    // The quoted message reads as plain words for this page's reader, whatever the linter says later.
    expect(JARGON.exec(card.message!)?.[0], card.message).toBeUndefined();
    expect(CODE_LIKE.exec(card.message!)?.[0], card.message).toBeUndefined();
    const svg = page.files[fileOf(card)]!;
    expect(bare(svg)).toBe(drawing(variant));
    const span = found[0]!.span;
    expect(span, "the finding points at an element").toBeDefined();
    const at = `${span!.start}:${span!.end}`;
    // Drawn on top in the redline: every element at the finding's span, and only those.
    const top = topOf(svg);
    expect(top).toContain(`data-span="${at}" data-arch-id="bedroom" data-arch-kind="room" `);
    expect(top.split(" data-span=").length - 1).toBe(top.split(` data-span="${at}"`).length - 1);
    expect(top.split(` data-span="${at}"`).length).toBe(drawing(variant).split(` data-span="${at}"`).length);
    expect(svg).toContain(`{stroke:${brand("redline")};stroke-width:70}`);
  });

  it("lists the core's export formats, each in plain words", () => {
    const card = page.cards.find((c) => c.key === "export")!;
    expect(card.formats!.map((f) => f.id)).toEqual(EXPORT_FORMATS.map((f) => f.id));
    expect(Object.keys(FORMAT_WORDS).sort()).toEqual(EXPORT_FORMATS.map((f) => f.id).sort());
    for (const f of card.formats!) {
      expect(f.name).toBe(FORMAT_WORDS[f.id]);
      expect(JARGON.exec(f.name)?.[0], `${f.id}: "${f.name}"`).toBeUndefined();
    }
  });

  it("shows the source text on the source card and the compile card", () => {
    for (const key of ["source-text", "compile"]) {
      expect(page.cards.find((c) => c.key === key)!.source).toBe(page.source.trimEnd());
    }
  });

  it("takes every group of a layer for that layer, by its label", () => {
    const g = (id: string, label: string, n: number) =>
      `<g id="${id}" inkscape:groupmode="layer" inkscape:label="${label}"><line x1="${n}"/></g>`;
    const groups = layers(
      `<svg>${g("A-WALL", "A-WALL", 1)}${g("A-DOOR", "A-DOOR", 2)}${g("A-WALL-2", "A-WALL", 3)}</svg>`,
    );
    expect(groups.map((x) => x.id)).toEqual(["A-WALL", "A-DOOR", "A-WALL-2"]);
    expect(layerLeaves(groups, "A-WALL")).toEqual(['<line x1="1"/>', '<line x1="3"/>']);
    expect(layerLeaves(groups, "A-WALL-2")).toEqual([]);
  });

  it("is linked once from the docs home's steps and once from /start", () => {
    const how = read("docs-site/.vitepress/theme/HowSteps.vue");
    expect(how.match(/href="\/words"/g)).toHaveLength(1);
    expect(read("docs-site/start.md").match(/\]\(\/words\)/g)).toHaveLength(1);
    expect(read("docs-site/words.md")).toMatch(/^<WordCards \/>$/m);
  });
});
