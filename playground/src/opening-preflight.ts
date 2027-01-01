/** Conservative source checks shared with the parser regression suites.
 * Keep the tests independent of the playground's dynamic import graph. */
// A # before the first quote comments out the rest of its line. Keep
// everything after a quote (including an inch mark or a colour), and on a
// line following an escaped newline, which can continue a string.
export const mentionsJamb = (source: string) =>
  /(?:^|[\r\n])[^"#\r\n]*(?:"[^\r\n]*)?\bjamb\b/.test(source) || /\\[\r\n][^\r\n]*\bjamb\b/.test(source);

// As for jamb, an inch mark can look like the start of a label. After pitch
// even a number touching the keyword can end the preceding expression. Do
// not guess where a name ends (h1eaves dormer). Calls and assignments are
// never clauses, just as in isClause.
export function mentionsDormer(source: string) {
  const pitch = source.indexOf("pitch");
  if (pitch < 0) return false;
  return (
    /(?:^|[\r\n])[^"#\r\n]*(?:"[^\r\n]*)?(?:\b|\d)dormer\b(?![ \t]*[=(])/.test(source.slice(pitch)) ||
    /\\[\r\n][^\r\n]*(?:\b|\d)dormer\b/.test(source)
  );
}

const mentionsOpening = (source: string) => mentionsJamb(source) || mentionsDormer(source);

export const needsOpenings = (source: string, files?: Readonly<Record<string, string>>) =>
  mentionsOpening(source) || (!!files && Object.values(files).some(mentionsOpening));

/**
 * Whether drawing `source` may need what keep-measures-core.ts holds: the words of a keep, a table, a ground
 * layer, a fence or a retaining band, or an import, whose components may draw any of them unseen. A number can touch the word
 * (`50schedule`). A word in a string or a comment only starts the load early.
 */
export const needsSheetRenderers = (source: string): boolean =>
  /(?:keep|schedule|legend|notes|outdoor|fence|retaining|import)\b/.test(source) || mentionsJamb(source);
