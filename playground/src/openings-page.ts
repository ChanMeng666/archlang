/**
 * Test a drawing and its imports before the first compile. The gallery hands
 * this to the client alongside libFilesFor, so a static visit only carries the
 * dynamic imports in site-keeps-page.ts.
 */
import { openingReader, withoutLabels } from "./site-keeps-page.js";

// A # before the first quote comments out the rest of its line. Keep
// everything after a quote (including an inch mark or a colour), and on a
// line following an escaped newline, which can continue a string.
export const mentionsJamb = (source: string) =>
  /(?:^|[\r\n])[^"#\r\n]*(?:"[^\r\n]*)?\bjamb\b/.test(source) || /\\[\r\n][^\r\n]*\bjamb\b/.test(source);
// A dormer may touch a number. Mask labels and comments unless an escaped
// newline makes the next line's quote ambiguous.
function mentionsOpening(source: string) {
  if (mentionsJamb(source)) return true;
  if (!source.includes("dormer")) return false;
  const code = /\\[\r\n]/.test(source) ? source : withoutLabels(source);
  return /(?:\b|\d)roof\b/.test(code) && /(?:\b|\d)dormer\b(?![ \t]*[=(])/.test(code);
}

export const needsOpenings = (source: string, files?: Readonly<Record<string, string>>) =>
  mentionsOpening(source) || (!!files && Object.values(files).some(mentionsOpening));

/** The common page preflight. A synchronous answer needs no wait. */
export function openingsReady(source: string, files?: Readonly<Record<string, string>>) {
  if (needsOpenings(source, files)) return openingReader();
}
