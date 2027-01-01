/**
 * `a` or `an` before a word a message reads from the plan: a wall's or a piece's category, an
 * element's kind, a label, a size. The one place that chooses; `test/article.test.ts` refuses a
 * message that types the article itself before a word that can start with a vowel sound.
 *
 * It goes by the sound: `a urinal`, `a uniform`, `an uninsulated wall`, `an hour`, and a letter that
 * stands alone is read by its name (`an L-shaped sofa`, `a U-shaped sofa`). A number is read in full, so
 * 8…, 11, 18, 11000 and 18000 take `an`; 110, 1100 and 1800 (one thousand eight hundred) take `a`.
 */
const AN =
  /^[`"]?(?:(?!(?:one|u)(?:[-_ "`]|$)|eu|uni(?!n)|u[rst][ei])[aeiou]|8|1[18](?:\d{3})*(?!\d)|hour|[fhlmnrsx](?:[-_ "`]|$))/i;

/** `word` with its article, `a` as written (`A` opens a sentence). */
export const an = (word: string, a = "a"): string => `${a}${AN.test(word) ? "n" : ""} ${word}`;
