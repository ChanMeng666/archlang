/**
 * The small plan on the home page's first screen, and the two changes a visitor can make to it: the
 * width of one room, and one door taken out or put back. Pure string work on the plan's own text and
 * on the drawing `compile()` returns, so the component, the site's build and the tests
 * (test/docs-home-plan.test.ts) run the same code. Nothing here states a size, an area or a message:
 * the numbers are read from the source, and what the plan says comes from the compiler.
 */

/** The widths the size control steps through, in the plan's millimetres. The plan's own is one of them. */
export const WIDTHS = [3000, 3300, 3600, 3900, 4200, 4500, 4800];

/**
 * The plan's text without the comment that opens its file: what the page shows and compiles
 * (`stripHeaderComments()`, which a plain `.mjs` cannot import; the tests hold the two equal).
 * @param {string} source
 */
export const shownPlan = (source) => source.slice(source.indexOf("\nplan ") + 1);

/** The line the size control edits, and the line the door control comments out. */
const ROOM = /^( {2}room id=living [^\n]*?\bsize )(\d+)(x\d+ label "([^"]+)")/m;
const DOOR = /^ {2}door between living and bedroom\b[^\n]*$/m;

/**
 * The window every state of the plan is drawn in, so that the drawing keeps one scale and the page
 * keeps its place while a size changes: the walls and the dimension lines of the widest state. The
 * north arrow and the scale bar lie wholly outside it.
 */
export const FRAME = { x: -1700, y: -350, width: 9600, height: 5300 };

/**
 * What the source says as written: the room's width and name.
 * @param {string} source
 */
export function writtenPlan(source) {
  const room = ROOM.exec(source);
  if (!room || !DOOR.test(source)) throw new Error("home-plan: the plan lost its living room or its bedroom door");
  return { width: Number(room[2]), room: /** @type {string} */ (room[4]) };
}

/**
 * The plan's text with the room `width` wide, and with its bedroom door or without it. A door taken
 * out is commented out, so the text shown is the text compiled and no line moves.
 * @param {string} source
 * @param {{ width: number, door: boolean }} state
 */
export function planAt(source, { width, door }) {
  const sized = source.replace(ROOM, (_, before, _width, after) => before + width + after);
  return door ? sized : sized.replace(DOOR, (line) => `  # ${line.slice(2)}`);
}

/**
 * The drawing seen through `FRAME`: a frame, never an edit.
 * @param {string} svg
 */
export function frameDrawing(svg) {
  const { x, y, width, height } = FRAME;
  return svg.replace(/(<svg\b[^>]*?\sviewBox=")[^"]*"/, `$1${x} ${y} ${width} ${height}"`);
}

const TEXT = /<text ([^>]*)>([^<]*)<\/text>/g;

/**
 * The words a drawing prints, in its order.
 * @param {string} svg
 * @returns {string[]}
 */
export const drawnWords = (svg) => [...svg.matchAll(TEXT)].map((m) => /** @type {string} */ (m[2]));

/**
 * `svg` with every word that differs from the plan as written marked with the class `is-changed`. The
 * two drawings print the same words in the same order, so a word is compared with the one in its place.
 * @param {string} svg
 * @param {string[]} written the drawing's words with the plan as written
 */
export function markChanged(svg, written) {
  if (drawnWords(svg).length !== written.length) return svg;
  let i = 0;
  return svg.replace(TEXT, (whole, attrs, word) =>
    word === written[i++] ? whole : `<text class="is-changed" ${attrs}>${word}</text>`,
  );
}

/**
 * `svg` with the room a message is about marked with the class `is-flagged`: the shape the compiler
 * labels with the message's own span (`annotate: true`).
 * @param {string} svg
 * @param {{ start: number, end: number } | undefined} span
 */
export const markRoom = (svg, span) =>
  span ? svg.replace(`<polygon data-span="${span.start}:${span.end}"`, (open) => `${open} class="is-flagged"`) : svg;

/**
 * The highlighted source with the number the size control edits marked: `knob`, and `is-changed` once
 * it is not the plan's own.
 * @param {string} html `highlightArch(source)`
 * @param {string} source
 * @param {number} width the plan's width as written
 */
export function markSize(html, source, width) {
  const now = writtenSize(source);
  const cls = now === width ? "knob" : "knob is-changed";
  return html.replace(`>${now}x`, `><span class="${cls}">${now}</span>x`);
}

/** @param {string} source */
function writtenSize(source) {
  const room = ROOM.exec(source);
  if (!room) throw new Error("home-plan: the plan lost its living room");
  return Number(room[2]);
}
