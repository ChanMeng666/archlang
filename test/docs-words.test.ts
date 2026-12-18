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
const { FORMAT_WORDS, MAX_SENTENCE_WORDS, PICTURE_ROUTE, WORDS, WORDS_PLAN, wordCount, wordsPage } =
  wordsModule as unknown as {
    FORMAT_WORDS: Record<string, string>;
    MAX_SENTENCE_WORDS: number;
    PICTURE_ROUTE: string;
    WORDS: Array<{ key: string; show: unknown }>;
    WORDS_PLAN: string;
    wordCount: (s: string) => number;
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
      // The house as drawn, or that drawing with one style rule added: no shape added or moved.
      expect(unstyled(page.files[fileOf(c)]!), c.key).toBe(plain);
    }
    expect(page.source).toBe(read(WORDS_PLAN));
  });

  it("emphasises a part the compiled drawing labels, and fades the rest", () => {
    const parts = page.cards.filter((c) => c.show === "part");
    expect(parts.map((c) => c.key)).toEqual(["room", "wall", "door", "window", "dimension"]);
    for (const c of parts) {
      const svg = page.files[fileOf(c)]!;
      const style = svg.slice(svg.indexOf("<style>"), svg.indexOf("</style>"));
      expect(style, `${c.key}: fades the rest`).toContain("{opacity:.16}");
      // The rule that brings the part back names a label the drawing carries.
      const brought = /\}([^{}]+)\{opacity:1\}/.exec(style)?.[1] ?? "";
      const label =
        /\[data-arch-kind="(\w+)"\](?:\[data-arch-id="(\w+)"\])?/.exec(brought) ?? /#([A-Z-]+) /.exec(brought);
      expect(label, `${c.key}: ${brought}`).toBeTruthy();
      if (brought.startsWith("#")) expect(svg).toContain(`<g id="${label![1]}"`);
      else {
        expect(svg).toContain(`data-arch-kind="${label![1]}"`);
        if (label![2]) expect(svg).toContain(`data-arch-id="${label![2]}" data-arch-kind="${label![1]}"`);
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

  it("quotes the real linter's finding on the house without one line, and marks where it points", () => {
    const card = page.cards.find((c) => c.key === "check")!;
    const rule = WORDS.find((w) => w.key === "check")!.show as { check: { drop: string; code: string } };
    const lines = page.source.split("\n");
    const variant = lines.filter((l) => !l.trimStart().startsWith(rule.check.drop)).join("\n");
    expect(lines.length - variant.split("\n").length).toBe(1);
    const found = lint(variant);
    expect(found.map((d) => d.code)).toEqual([rule.check.code]);
    expect(card.message).toBe(found[0]!.message);
    const svg = page.files[fileOf(card)]!;
    expect(unstyled(svg)).toBe(drawing(variant));
    const span = found[0]!.span;
    expect(span, "the finding points at an element").toBeDefined();
    const at = `${span!.start}:${span!.end}`;
    expect(svg).toContain(`polygon[data-span="${at}"][data-arch-primary]{`);
    expect(svg).toContain(`data-span="${at}" data-arch-id="bedroom" data-arch-kind="room" `);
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

  it("is linked once from the docs home's steps and once from /start", () => {
    const how = read("docs-site/.vitepress/theme/HowSteps.vue");
    expect(how.match(/href="\/words"/g)).toHaveLength(1);
    expect(read("docs-site/start.md").match(/\]\(\/words\)/g)).toHaveLength(1);
    expect(read("docs-site/words.md")).toMatch(/^<WordCards \/>$/m);
  });
});
