/**
 * `a` or `an` before a word a message reads from the plan: a wall's or a piece's category, an
 * element's kind, a label, a size. The one place that chooses; `test/article.test.ts` refuses a
 * message that types the article itself before a word that can start with a vowel sound.
 *
 * It goes by the sound: `a urinal`, `a utility sink`, `an 800 mm window`. A number is
 * read in full, so 8…, 11 and 18 take `an`; 110, 1100 and 1800 (one thousand eight hundred) take `a`.
 */
const AN = /^[`"]?(?:[aio](?!ne\b)|e(?!u)|u(?![nrt]i|s[ei])|8|1[18](?!\d))/i;

/** `word` with its article, `a` as written (`A` opens a sentence). */
export const an = (word: string, a = "a"): string => `${a}${AN.test(word) ? "n" : ""} ${word}`;
