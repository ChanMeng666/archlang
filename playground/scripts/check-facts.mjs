/**
 * The independent grammar used by post-deploy smoke and the browser boot checks.
 * No DOM or npm dependencies on the smoke host. The names of the other spaces are the plan author's
 * own words, so only their place is checked here; everything around them is fixed. A line with other
 * spaces ends in why they are not rooms, and a line without them never does.
 */
const prefix = /[1-9]\d* lines? of ArchLang → /.source;
const rooms = /[1-9]\d* rooms?/.source;
const area = /\d+(?:\.\d+)? m² (?:inside the walls|to wall centre lines)/.source;
const spaces = `(?:${rooms} · [1-9]\\d* other spaces?|[1-9]\\d* spaces?)`;
const detail = ` · total floor area (${area})(?: · (level -?\\d+))?`;
/** `name`: what a name may hold, one line of text on the page and escaped text in the served HTML. */
const names = (/** @type {string} */ name) => ` \\(${name}+\\)`;

const why = (/** @type {string} */ name) => ` · ${name}+ (?:is not counted as a room|are not counted as rooms)`;

export const FACTS_LINE = new RegExp(`^${prefix}(?:${rooms}${detail}|${spaces}${names(".")}${detail}${why(".")})$`);

const served = new RegExp(
  '<div id="facts"[^>]*><span class="facts-line" data-prerendered tabindex="0" role="note" ' +
    'aria-label="([^"]+)" data-area="([^"]+)">' +
    `<span>(${prefix})</span>(?:(${rooms})<span></span>|(${spaces})<span>(${names('[^<>"]')})</span>)` +
    `<span>(${detail})</span><span>((?:${why('[^<>"]')})?)</span></span></div>`,
);

/** The line as the page's HTML holds it (escaped). @param {string} html */
export function servedFacts(html) {
  const found = served.exec(html);
  if (found) {
    const [, label, short, prefixText, plain, count, nameText = "", detailText, figure, storey, whyText] = found;
    const text = prefixText + (plain ?? count) + nameText + detailText + whyText;
    if (text === label && !plain === !!whyText && short === (storey ? `${storey}: ${figure}` : figure)) return text;
  }
  throw new Error("Missing or malformed prerendered plan facts");
}
