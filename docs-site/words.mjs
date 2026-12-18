// The /words page: ten words a new reader meets on this site, each with one picture the compiler
// draws at build time and one plain sentence. Every picture is the same small house
// (`WORDS_PLAN`), so a reader learns one plan: the whole drawing, or that drawing with one part
// emphasised and the rest dimmed, the plan with a real `lint()` finding marked, or the drawing beside
// its source text and the export formats the CLI lists.
//
// The words and sentences are the one hand-written part (`WORDS`). What each picture emphasises is
// found in the compiled drawing itself, never typed as a position: `compile(…, { annotate: true })`
// labels each drawn element with its kind and id (`data-arch-kind`, `data-arch-id`) and the source
// span it came from (`data-span`), and draws each layer as a group with the layer's name as its id
// (`A-WALL`, `A-ANNO-DIMS`). A style rule on those labels dims and tints; no shape is added or moved.
// `wordsPage()` fails when a label it needs is not in the drawing, so a compiler change cannot leave
// a card emphasising nothing.
//
// sync-docs.mjs writes the pictures and the theme's data module (`words-data.js`) from
// `wordsPage()`, and hands the same result to site-markdown.mjs for the raw `/words.md`, so the
// page, its Markdown copy and test/docs-words.test.ts read one derivation. Pure apart from reading
// the repo: the core is passed in (the built `dist/` at build time, `src/` in the tests).
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The one plan every picture shows. Not an example: it is this page's, like the lesson inputs beside it. */
export const WORDS_PLAN = "docs/lessons/words/house.arch";

/** Where the pictures are served (`docs-site/public/word-pictures/`), apart from the page's own route. */
export const PICTURE_ROUTE = "/word-pictures";

/** The site's brand tokens, whose colours the emphasis uses. */
const STYLE = "docs-site/.vitepress/theme/style.css";

/** At most this many words in a card's sentence (the card asks for 18 or fewer). */
export const MAX_SENTENCE_WORDS = 18;

/**
 * The ten words, in the page's order, each with its sentence, its picture's alt text and what the
 * picture shows:
 * - `plan`: the whole drawing;
 * - `{ room }`: the room with that id, the rest dimmed;
 * - `{ kind }`: every element of that kind (`data-arch-kind`), the rest dimmed;
 * - `{ layer }`: everything the layer group holds, the rest dimmed;
 * - `source`: the drawing beside the plan's source text;
 * - `compile`: the source text, then the drawing made from it;
 * - `{ check }`: the plan without the line `drop`, with the element `code`'s finding points at marked;
 * - `export`: the drawing, then a chip for each export format (`FORMAT_WORDS`).
 */
export const WORDS = [
  {
    key: "floor-plan",
    word: "Floor plan",
    sentence: "A home drawn from straight above, as if the roof were lifted off.",
    alt: "The floor plan of a small house with two rooms, a living room and a bedroom.",
    show: "plan",
  },
  {
    key: "room",
    word: "Room",
    sentence: "A space inside the walls, like this bedroom.",
    alt: "The same plan with the bedroom coloured in and everything else faded.",
    show: { room: "bedroom" },
  },
  {
    key: "wall",
    word: "Wall",
    sentence: "The thick lines around and between the rooms.",
    alt: "The same plan with the walls dark and everything else faded.",
    show: { layer: "A-WALL" },
  },
  {
    key: "door",
    word: "Door",
    sentence: "A gap you walk through; the curve shows how it swings open.",
    alt: "The same plan with its two doors dark, each with a curve for its swing, and everything else faded.",
    show: { kind: "door" },
  },
  {
    key: "window",
    word: "Window",
    sentence: "A gap in a wall filled with glass, drawn as thin lines.",
    alt: "The same plan with its two windows dark and everything else faded.",
    show: { kind: "window" },
  },
  {
    key: "dimension",
    word: "Dimension",
    sentence: "A line with a number: how long something is, in millimetres.",
    alt: "The same plan with its two measurements dark, the width along the top and the depth down the side.",
    show: { layer: "A-ANNO-DIMS" },
  },
  {
    key: "source-text",
    word: "Source text",
    sentence: "A few lines of text that describe the house, written by you or your AI.",
    alt: "The drawing of the small house that the text beside it describes.",
    show: "source",
  },
  {
    key: "compile",
    word: "Compile",
    sentence: "ArchLang reads the text and draws the plan, the same way every time.",
    alt: "The source text on the left, an arrow, and the floor plan drawn from it on the right.",
    show: "compile",
  },
  {
    key: "check",
    word: "Check",
    sentence: "ArchLang tells you what looks wrong, such as a bedroom with no window.",
    alt: "The same plan with the bedroom window taken out and the bedroom marked in red.",
    show: { check: { drop: "window on bedroom.right", code: "W_BEDROOM_NO_WINDOW" } },
  },
  {
    key: "export",
    word: "Export",
    sentence: "Save the plan as a file to share, print or open in another program.",
    alt: "The floor plan, then the kinds of file it can be saved as.",
    show: "export",
  },
];

/**
 * What each export format is, in plain words, by its id in the core's `EXPORT_FORMATS` (the list
 * `archlang compile -f` takes). `wordsPage()` fails when the two lists differ, so a new format cannot
 * go unnamed here and a dropped one cannot stay.
 */
export const FORMAT_WORDS = {
  svg: "a picture for web pages",
  dxf: "a file for the drawing programs architects use",
  txt: "a drawing made of letters",
  json: "data for other programs",
  pdf: "a page to print",
  png: "an image",
};

/** The leaf shapes the compiler draws inside a layer group: what the dimming applies to. */
const SHAPES = "polygon,path,line,polyline,text,rect,circle,ellipse";

/** A `--name: #rrggbb` token of the site's style sheet, or a build error naming it. */
function token(css, name) {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(css);
  if (!m) throw new Error(`words: ${STYLE} declares no --${name} colour`);
  return m[1];
}

/** `svg` with `css` as a `<style>` element right after its root tag. */
const styled = (svg, css) => svg.replace(/(<svg\b[^>]*>)/, `$1<style>${css}</style>`);

/** The `viewBox` of the root, as numbers, or null. */
function viewBoxOf(svg) {
  const m = /^<svg\b[^>]*?\sviewBox="([^"]+)"/.exec(svg);
  return m
    ? m[1]
        .trim()
        .split(/[\s,]+/)
        .map(Number)
    : null;
}

/** The words of a sentence, as a reader counts them (a number such as 7.2 is one word). */
export const wordCount = (sentence) => sentence.trim().split(/\s+/).length;

/**
 * The page's cards and the files their pictures are served from.
 *
 * @param {string} repo the repository root
 * @param {{
 *   compile: (source: string, opts: object) => { svg: string, diagnostics: Array<{ severity: string, code?: string, message: string }> },
 *   describe: (source: string) => { rooms: Array<{ id: string, label: string }> },
 *   lint: (source: string) => Array<{ code: string, message: string, span: { start: number, end: number } }>,
 *   EXPORT_FORMATS: ReadonlyArray<{ id: string }>,
 * }} core the compiler, as the caller has it built
 * @returns {{
 *   plan: string,
 *   source: string,
 *   files: Record<string, string>,
 *   cards: Array<{ key: string, word: string, sentence: string, alt: string, picture: { src: string, width: number, height: number }, show: string, source?: string, message?: string, formats?: Array<{ id: string, name: string }> }>,
 * }}
 */
export function wordsPage(repo, core) {
  const { compile, describe, lint, EXPORT_FORMATS } = core;
  const failures = [];
  const fail = (why) => failures.push(why);
  const source = readFileSync(join(repo, WORDS_PLAN), "utf8").replace(/\r\n/g, "\n");
  const css = readFileSync(join(repo, STYLE), "utf8");
  const plum = token(css, "plum");
  const redline = token(css, "redline");
  const redlineInk = token(css, "redline-ink");

  /** The drawing alone, its elements labelled (`annotate`), or a failure. */
  const draw = (text, what) => {
    const { svg, diagnostics } = compile(text, { noCache: true, annotate: true, drawingOnly: true });
    const err = diagnostics.find((d) => d.severity === "error");
    if (err || !svg) fail(`${what} does not compile: ${err ? `${err.code ?? ""} ${err.message}` : "no SVG"}`);
    return svg ?? "";
  };
  const plain = draw(source, WORDS_PLAN);
  // The house is a clean plan: the check card's finding is the one its edit makes.
  const clean = lint(source);
  if (clean.length > 0) fail(`${WORDS_PLAN} has lint findings of its own: ${clean.map((d) => d.code).join(", ")}`);
  const rooms = describe(source).rooms;

  /** Every shape outside the selection faded; the selection as drawn. */
  const dimmed = (selector, extra = "") =>
    styled(plain, `svg>g :is(${SHAPES}){opacity:.16}${selector}{opacity:1}${extra}`);

  const files = { "house.svg": plain };
  const box = viewBoxOf(plain);
  if (!box) fail(`${WORDS_PLAN}: the drawing has no viewBox on its root`);
  /** An <img>'s intrinsic size, from the drawing's own proportions, so the page reserves its box. */
  const size = box ? { width: 800, height: Math.round((800 * box[3]) / box[2]) } : { width: 800, height: 600 };
  const picture = (file) => ({ src: `${PICTURE_ROUTE}/${file}`, ...size });

  const cards = [];
  for (const w of WORDS) {
    const { key, word, sentence, alt, show } = w;
    const card = { key, word, sentence, alt };
    if (show === "plan" || show === "source" || show === "compile" || show === "export") {
      card.show = show;
      card.picture = picture("house.svg");
      if (show === "source" || show === "compile") card.source = source.trimEnd();
      if (show === "export") {
        const ids = EXPORT_FORMATS.map((f) => f.id);
        const named = Object.keys(FORMAT_WORDS);
        for (const id of ids)
          if (!named.includes(id)) fail(`export: the format ${id} has no plain words in FORMAT_WORDS`);
        for (const id of named)
          if (!ids.includes(id)) fail(`export: FORMAT_WORDS names ${id}, which EXPORT_FORMATS lacks`);
        card.formats = ids.map((id) => ({ id, name: FORMAT_WORDS[id] ?? id }));
      }
    } else if (show.room) {
      card.show = "part";
      const id = show.room;
      if (!rooms.some((r) => r.id === id)) fail(`${key}: ${WORDS_PLAN} has no room ${id}`);
      const sel = `[data-arch-kind="room"][data-arch-id="${id}"]`;
      if (!plain.includes(`data-arch-id="${id}" data-arch-kind="room"`))
        fail(`${key}: the drawing labels no room ${id}`);
      files[`house.${key}.svg`] = dimmed(
        `svg>g ${sel}`,
        `polygon${sel}{fill:${plum};fill-opacity:.18;stroke:${plum};stroke-width:40}`,
      );
      card.picture = picture(`house.${key}.svg`);
    } else if (show.kind) {
      card.show = "part";
      if (!plain.includes(`data-arch-kind="${show.kind}"`)) fail(`${key}: the drawing labels no ${show.kind}`);
      files[`house.${key}.svg`] = dimmed(`svg>g [data-arch-kind="${show.kind}"]`);
      card.picture = picture(`house.${key}.svg`);
    } else if (show.layer) {
      card.show = "part";
      // The group must hold a shape, or the card would fade everything and emphasise nothing.
      const at = plain.indexOf(`<g id="${show.layer}"`);
      const body = at < 0 ? "" : plain.slice(at, plain.indexOf("</g>", at));
      if (!new RegExp(`<(${SHAPES.replace(/,/g, "|")})\\b`).test(body))
        fail(`${key}: the drawing has no shape in a layer ${show.layer}`);
      files[`house.${key}.svg`] = dimmed(`#${show.layer} :is(${SHAPES})`);
      card.picture = picture(`house.${key}.svg`);
    } else if (show.check) {
      card.show = "check";
      const { drop, code } = show.check;
      const lines = source.split("\n");
      const variant = lines.filter((l) => !l.trimStart().startsWith(drop)).join("\n");
      const found = lint(variant);
      const raised = found.find((d) => d.code === code);
      if (lines.length - variant.split("\n").length !== 1) fail(`${key}: \`${drop}\` is not one line of ${WORDS_PLAN}`);
      if (!raised || found.length !== 1)
        fail(
          `${key}: without \`${drop}\`, lint reports ${found.map((d) => d.code).join(", ") || "nothing"}, not ${code} alone`,
        );
      else if (!raised.span) fail(`${key}: ${code} points at no element (no span)`);
      else {
        // The finding points at its element by span; the compiler labels that element with the span.
        const at = `${raised.span.start}:${raised.span.end}`;
        const svg = draw(variant, `${WORDS_PLAN} without \`${drop}\``);
        if (!svg.includes(`data-span="${at}"`)) fail(`${key}: the drawing has no element at ${code}'s span`);
        files[`house.${key}.svg`] = styled(
          svg,
          `polygon[data-span="${at}"][data-arch-primary]{fill:${redline};fill-opacity:.2;stroke:${redline};stroke-width:60}` +
            `text[data-span="${at}"]{fill:${redlineInk}}`,
        );
        card.picture = picture(`house.${key}.svg`);
        card.message = raised.message;
      }
    } else fail(`${key}: unknown picture ${JSON.stringify(show)}`);
    if (wordCount(sentence) > MAX_SENTENCE_WORDS) fail(`${key}: the sentence has ${wordCount(sentence)} words`);
    cards.push(card);
  }
  if (failures.length > 0) throw new Error(`words: ${failures.join("; ")}`);
  return { plan: WORDS_PLAN, source, files, cards };
}
