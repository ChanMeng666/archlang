/**
 * The independent grammar used by post-deploy smoke and the browser boot checks.
 * No DOM or npm dependencies on the smoke host. Only the two served shapes count.
 */
const prefix = /[1-9]\d* lines? of ArchLang → /.source;
const rooms = /[1-9]\d* rooms?/.source;
const area = /\d+(?:\.\d+)? m²/.source;
const level = /(?: · level -?\d+)?/.source;
const plain = `${rooms} · ${area} \\((?:net|centreline)\\)${level}`;
const counts = `(?:${rooms} · [1-9]\\d* other spaces?|[1-9]\\d* spaces?)`;
const kind = /(?:halls?|entry|entries|storage|utility|garages?)/.source;
const kinds = ` \\(${kind}(?:, ${kind}){0,4}\\)`;
const detail =
  ` · (?:floor area ${area} \\(net, all spaces\\) · )?` +
  `floor area ${area} \\(to wall centre lines, all spaces\\)${level}`;
const short = `all spaces · (?:${area} net, )?${area} centreline`;

export const FACTS_LINE = new RegExp(`^${prefix}(?:${plain}|${counts}${kinds}${detail})$`);

const start = '<div id="facts"[^>]*><span class="facts-line" data-prerendered';
const ordinary = new RegExp(`${start}>(${prefix}${plain})</span></div>`);
const split = new RegExp(
  `${start} tabindex="0" role="note" aria-label="([^"]+)" data-areas="${short}">` +
    `<span>(${prefix})</span>(${counts})<span>(${kinds})</span><span>(${detail})</span></span></div>`,
);

/** @param {string} html */
export function servedFacts(html) {
  const line = ordinary.exec(html);
  if (line) return line[1];
  const parts = split.exec(html);
  if (parts) {
    const [, label, prefixText, count, kindsText, detailText] = parts;
    const text = prefixText + count + kindsText + detailText;
    if (text === label) return text;
  }
  throw new Error("Missing or malformed prerendered plan facts");
}
