/** Conservative source checks shared with the parser regression suites.
 * Keep the tests independent of the playground's dynamic import graph. */
// A # before the first quote comments out the rest of its line. Keep
// everything after a quote (including an inch mark or a colour), and on a
// line following an escaped newline, which can continue a string.
export const mentionsJamb = (source: string) =>
  /(?:^|[\r\n])[^"#\r\n]*(?:"[^\r\n]*)?\bjamb\b/.test(source) || /\\[\r\n][^\r\n]*\bjamb\b/.test(source);

// As for jamb. A number may touch the word (`500roof`), and `roof_window` is the other statement that needs the code.
// No statement has a full stop after either, where a note's sentence may.
export const mentionsRoof = (source: string) =>
  /(?:^|[\r\n])[^"#\r\n]*(?:"[^\r\n]*)?(?:\b|\d)roof(?:_window)?\b(?!\.)/.test(source) ||
  /\\[\r\n][^\r\n]*(?:\b|\d)roof(?:_window)?\b(?!\.)/.test(source);

// As for jamb. An island's `seating` clause, a shower's `drain` and a tall cabinet's `sections`; after `furniture` each is a kind of piece.
const mentionsHeld = (source: string) => {
  const rest = source.replace(/furniture[ \t]+(?:seating|drain|sections)\b/g, "");
  return (
    /(?:^|[\r\n])[^"#\r\n]*(?:"[^\r\n]*)?(?:\b|\d)(?:seating|drain|sections)\b/.test(rest) ||
    /\\[\r\n][^\r\n]*\b(?:seating|drain|sections)\b/.test(rest)
  );
};

// As for jamb. A piece drawn from its back line: the word and its first point, or a comment between the two.
const mentionsBack = (source: string) =>
  /(?:^|[\r\n])[^"#\r\n]*(?:"[^\r\n]*)?(?:\b|\d)back\s*[(#]/.test(source) ||
  /\\[\r\n][^\r\n]*(?:\b|\d)back\s*[(#]/.test(source);

/** What the parser itself needs the reader for, so Format and completion do too. */
export const mentionsDeferred = (source: string) =>
  mentionsRoof(source) || mentionsHeld(source) || mentionsBack(source);

// A length in feet and inches (`16in`, `8ft8in`), which the lexer takes only with its digits touching the unit.
export const mentionsInches = (source: string) =>
  /(?:^|[\r\n])[^"#\r\n]*(?:"[^\r\n]*)?\d(?:ft|in)/.test(source) || /\\[\r\n][^\r\n]*\d(?:ft|in)/.test(source);

// A window run to a corner (`at corner living.left`), which src/opening-refusals.ts places.
const mentionsCorner = (source: string) => /(?:\b|\d)at\s+corner\s+\w+\./.test(source);

// A wall that holds soil (src/elements/soil-band-cuts.ts).
const mentionsRetaining = (source: string) => /(?:\b|\d)retaining\s+(?:left|right)\b/.test(source);

const mentionsOpening = (source: string) =>
  mentionsJamb(source) ||
  mentionsDeferred(source) ||
  mentionsInches(source) ||
  mentionsCorner(source) ||
  mentionsRetaining(source);

export const needsOpenings = (source: string, files?: Readonly<Record<string, string>>) =>
  mentionsOpening(source) || (!!files && Object.values(files).some(mentionsOpening));

/**
 * Whether drawing `source` may need what keep-measures-core.ts holds: the words of a keep, a table, a ground
 * layer, a fence or a retaining band, a void, which may stand over a stair in a later layer, or an import, whose
 * components may draw any of them unseen. A number can touch the word
 * (`50schedule`). A word in a string or a comment only starts the load early.
 */
export const needsSheetRenderers = (source: string): boolean =>
  /(?:keep|schedule|legend|notes|outdoor|fence|retaining|import|void)\b/.test(source) || mentionsJamb(source);
