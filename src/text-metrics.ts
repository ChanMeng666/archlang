/**
 * The closed-form text widths in the tree: {@link textWidth}, the one shared estimate, and
 * {@link inkWidth}, from the advances of the two faces a label is drawn in, for a test a label stands
 * right up against.
 *
 * ArchLang's renderers are zero-dependency and isomorphic: there is **no font loader and
 * no text-measurement API** anywhere in `src/`, and there never will be — measuring a font
 * would mean shipping one, and would make `compile()` depend on which fonts the host has.
 * So every place that must reason about how wide a string will draw — the error card's
 * chip layout, the `W_DIM_OVERLAP` lint band, and the `dims auto` number-stagger decision —
 * estimates it as `characters × font size × {@link EM_PER_CHAR}`.
 *
 * It lives in one module on purpose. The lint rule's estimate and the renderer's stagger
 * decision must agree about what collides, or `W_DIM_OVERLAP` would warn about text the
 * renderer has already separated (or stay silent about text it has not). A second copy of
 * the constant is a silent divergence waiting to happen — it was already copied once, into
 * `backends/error-svg.ts` and `lint/rules/dims.ts`, before this module existed.
 */

/**
 * Mean advance width per character, as a fraction of the font size.
 *
 * Calibrated for the digits-and-short-words strings these call sites actually measure
 * (dimension values like `4200`, error codes like `E_ARC_RADIUS`, severity words) in the
 * DIN-ish sans the SVG backend asks for. Deliberately a little generous: over-estimating a
 * width costs a millimetre of clearance, under-estimating costs overprinted ink.
 */
export const EM_PER_CHAR = 0.62;

/**
 * Advance widths of the two faces a room's name is drawn in, code point by code point: U+0020 to
 * U+007E, then U+00A0 to U+00FF. {@link inkWidth} takes the wider of the two for each character.
 *
 * Roboto Regular, in 2048ths of the em: the `hmtx` table of `assets/fonts/Roboto-Regular.ttf`
 * (Version 2.001047), the face the PNG and the PDF draw. Helvetica-Bold, in 1000ths: Adobe's Core 14
 * metrics (`Helvetica-Bold.afm`, 1997, as pdfkit ships them); Arial Bold shares the figures. That
 * is what an SVG draws in a browser: `Helvetica, Arial` at a name's weight 600 reaches the bold, and
 * the SVG is what most people read a plan in. `test/text-metrics.test.ts` reads the font file and
 * the AFM and holds every entry of these tables to them. Neither file is read at compile time.
 *
 * Per character, because that is what the faces show: in Roboto `i` and `l` advance 0.24 em, `m`
 * 0.88, `W` 0.89, and a name's mean runs from 0.36 ("Utility") to 0.77 ("WC").
 *
 * An estimate that covers those two faces, not a promise for every font: a host with neither
 * Helvetica nor Arial substitutes its own, and a theme can name any family.
 */
const ROBOTO_ASCII: readonly number[] = [
  507, 527, 655, 1261, 1150, 1500, 1273, 357, 700, 712, 882, 1161, 402, 565, 539, 844, 1150, 1150, 1150, 1150, 1150,
  1150, 1150, 1150, 1150, 1150, 496, 433, 1041, 1124, 1070, 967, 1839, 1336, 1275, 1333, 1343, 1164, 1132, 1395, 1460,
  557, 1130, 1284, 1102, 1788, 1460, 1408, 1292, 1408, 1261, 1215, 1222, 1328, 1303, 1817, 1284, 1230, 1226, 543, 840,
  543, 856, 924, 633, 1114, 1149, 1072, 1155, 1085, 711, 1149, 1128, 497, 489, 1038, 497, 1795, 1130, 1168, 1149, 1164,
  693, 1056, 669, 1129, 992, 1539, 1015, 969, 1015, 693, 499, 693, 1393,
];
const ROBOTO_LATIN1: readonly number[] = [
  507, 499, 1120, 1190, 1460, 1075, 491, 1256, 856, 1609, 915, 961, 1134, 565, 1610, 938, 765, 1094, 751, 751, 642,
  1160, 1001, 534, 507, 751, 931, 960, 1500, 1589, 1593, 969, 1336, 1336, 1336, 1336, 1336, 1336, 1914, 1333, 1164,
  1164, 1164, 1164, 557, 557, 557, 557, 1373, 1460, 1408, 1408, 1408, 1408, 1408, 1092, 1408, 1328, 1328, 1328, 1328,
  1230, 1210, 1218, 1114, 1114, 1114, 1114, 1114, 1114, 1729, 1072, 1085, 1085, 1085, 1085, 506, 506, 506, 506, 1200,
  1130, 1168, 1168, 1168, 1168, 1168, 1169, 1160, 1129, 1129, 1129, 1129, 969, 1180, 969,
];

const HELVETICA_BOLD_ASCII: readonly number[] = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611,
  556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389,
  280, 389, 584,
];
const HELVETICA_BOLD_LATIN1: readonly number[] = [
  278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556,
  278, 333, 333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278,
  278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556,
  556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611,
  611, 556, 611, 556,
];

/**
 * The units {@link inkWidth} sums, to the em: the least common multiple of Roboto's 2048 and Adobe's
 * 1000, so the two faces compare and add up in whole numbers.
 */
const UNITS_PER_EM = 256_000;

/** The wider of a character's two advances, in {@link UNITS_PER_EM}ths. */
const wider = (roboto: number, helveticaBold: number): number => Math.max(roboto * 125, helveticaBold * 256);

/**
 * The width a text can draw, in the units of `fontSize`: the sum, character by character, of the
 * wider of the two faces' advances ({@link ROBOTO_ASCII}, {@link HELVETICA_BOLD_ASCII} and their
 * Latin-1 rows), kerning left out, which only narrows a line. One figure for the name and the area
 * figure alike: a digit is 0.56 em in both faces. A CJK character is one em: the CJK face is square
 * (`packages/font-cjk`: Han and kana 1000 of 1000 units, Hangul 920) and neither table has it. Any
 * other character takes `otherEm` ems, by default {@link EM_PER_CHAR}, about what Roboto gives Greek
 * (0.57 on average) and Cyrillic (0.63). That is an average, not a bound (Roboto draws "—" 0.78 em
 * and "Ш" 0.94): a test that must not under-measure passes a bound instead (the title block's
 * stacking test, `src/chrome-layout.ts`, passes 1).
 *
 * For a test that reports a name over a wall or off its floor, refuses it a place or shrinks it:
 * there {@link textWidth}'s slack reads a name with clear floor on both sides as buried in both
 * walls, while its one constant reads "WC" narrower than it draws.
 */
export function inkWidth(text: string, fontSize: number, otherEm: number = EM_PER_CHAR): number {
  let units = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x20 && c <= 0x7e) units += wider(ROBOTO_ASCII[c - 0x20]!, HELVETICA_BOLD_ASCII[c - 0x20]!);
    else if (c >= 0xa0 && c <= 0xff) units += wider(ROBOTO_LATIN1[c - 0xa0]!, HELVETICA_BOLD_LATIN1[c - 0xa0]!);
    else if (isCjkCodePoint(c)) units += UNITS_PER_EM;
    else units += UNITS_PER_EM * otherEm;
  }
  return (units * fontSize) / UNITS_PER_EM;
}

/** Is `cp` a character the CJK package is the answer for (Han, kana, Hangul, CJK
 *  punctuation, fullwidth forms)? Words the warning for a MISSING package, and tells
 *  `inkWidth` (`src/text-metrics.ts`) a square character from a Latin one. */
export function isCjkCodePoint(cp: number): boolean {
  return hasWide(String.fromCodePoint(cp)) || (cp > 0xff60 && cp < 0xfff0) || (cp > 0x1ffff && cp < 0x40000);
}

/** {@link EM_PER_CHAR} in whole hundredths of the em, so a count of mixed characters adds up exactly. */
const LATIN_UNITS = 62;

/**
 * The UTF-16 units drawn a whole em wide, block by block: Hangul Jamo; the CJK and Kangxi radicals; CJK
 * punctuation, kana, bopomofo, the enclosed and compatibility forms and Extension A; the unified
 * ideographs; Hangul Jamo Extended-A; the Hangul syllables and Jamo Extended-B; the compatibility
 * ideographs; the CJK compatibility forms; the full-width forms and signs. The half-width forms are not
 * here. Global, for `replace`: ask {@link hasWide}, never `.test()`, which keeps its place between calls.
 */
export const WIDE =
  /[\u1100-\u11ff\u2e80-\u2fdf\u3000-\u4dbf\u4e00-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe7]/g;

/** Does `text` hold a character drawn a whole em wide? */
export const hasWide = (text: string): boolean => text.search(WIDE) >= 0;

/**
 * End of the cluster starting at a code-point boundary in the string. A fixed subset of UAX #29,
 * independent of the host's Unicode version. The sticky match always starts at the supplied index.
 * Pair regional indicators, keep common emoji (including skin tones) joined through ZWJ, and attach
 * Latin and symbol marks, Hebrew points, Arabic, Devanagari and Thai vowel marks, Hangul finals,
 * kana voicing marks and variation selectors. No dictionary breaks, Indic conjunct shaping, tag
 * sequences or general Unicode property lookup. Four marks and seven joins cover the common forms
 * while keeping the work and the size of a single grid cell bounded.
 */
const CLUSTER =
  /(?:[\u{1f1e6}-\u{1f1ff}]{2}|[\u2600-\u27bf\u{1f000}-\u{1faff}](?:[\ufe0f\u{1f3fb}-\u{1f3ff}]?\u200d[\u2600-\u27bf\u{1f000}-\u{1faff}]){0,7}|.)[\u0300-\u036f\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u064b-\u065f\u0670\u0900-\u0903\u093a-\u093c\u093e-\u094f\u0e31\u0e34-\u0e3a\u0e47-\u0e4e\u1160-\u11ff\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\u3099\u309a\ud7b0-\ud7ff\ufe00-\ufe0f\ufe20-\ufe2f\u{1f3fb}-\u{1f3ff}]{0,4}/suy;
export function clusterEnd(text: string, start: number): number {
  CLUSTER.lastIndex = start;
  CLUSTER.test(text);
  return CLUSTER.lastIndex;
}

/** A character drawn on the one before it: a Hangul vowel or final consonant (a syllable written
 *  decomposed, as macOS names files), or a kana voicing mark. */
export const JOINS = /[\u1160-\u11ff\ud7b0-\ud7ff\u3099\u309a]/;

/**
 * What the UTF-16 unit at `i` counts, in hundredths of the em. In a text with no wide character
 * (`wide` false) every unit counts {@link LATIN_UNITS}. In a text with one, a wide character counts the
 * em, and so does the punctuation a CJK face draws on the full square: `·` and U+2014 to U+2027, the
 * curly quotes, `—` and `…` among them (`packages/font-cjk`: all 1 em but `—`, 0.894, and `‚` `„`,
 * under 0.5). A character that {@link JOINS} counts nothing, two in a row at most: a
 * syllable has no more, and an endless run of them is still cut. The rest, a surrogate pair's two
 * units and a half-width form too, count as Latin.
 */
const unitsAt = (text: string, i: number, wide: boolean): number => {
  if (!wide) return LATIN_UNITS;
  const ch = text[i]!;
  if (JOINS.test(ch) && !(JOINS.test(text[i - 1] ?? "") && JOINS.test(text[i - 2] ?? ""))) return 0;
  const c = ch.charCodeAt(0);
  return hasWide(ch) || c === 0xb7 || (c > 0x2013 && c < 0x2028) ? 100 : LATIN_UNITS;
};

/**
 * How many of `text`'s characters from `from` on fit in the width of `cells` Latin ones (each
 * {@link EM_PER_CHAR}), as the index the fit ends at, each counted as {@link unitsAt} says: a text with
 * no wide character ends at `from + cells`, as a character count does. `wide` is {@link hasWide} of the
 * whole text, for a caller that asks more than once.
 */
export function fitEnd(text: string, from: number, cells: number, wide = hasWide(text)): number {
  let left = cells * LATIN_UNITS;
  let i = from;
  for (; i < text.length; i++) {
    left -= unitsAt(text, i, wide);
    if (left < 0) break;
  }
  return i;
}

/**
 * The width of `text` counted in Latin characters, each character counted as {@link fitEnd} counts
 * it: exactly `text.length` when it holds no wide character. The sheet tables and the title block
 * measure authored text by it, since {@link textWidth} reads a CJK line at 0.62 of what it draws.
 */
export function cellCount(text: string, wide = hasWide(text)): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) units += unitsAt(text, i, wide);
  return units / LATIN_UNITS;
}

/** Estimated drawn width of `text` at `fontSize`, in the same units as `fontSize`. */
export function textWidth(text: string, fontSize: number): number {
  return text.length * fontSize * EM_PER_CHAR;
}

/**
 * Clear gap a dimension NUMBER must keep from whatever it sits beside, in dimension-font
 * multiples. Two decisions read it, and both must read the same value:
 *
 * - **Crowding within a chain** (`staggerChain`, `scene-build.ts`): below this gap the
 *   numbers overprint their neighbours and the whole chain staggers.
 * - **A number too big for its own measurement** (`outsideStations`, `elements/dim.ts`):
 *   below this gap the value cannot sit between its stations and is written past one.
 *
 * It lives HERE, with the width estimate it is always compared against, rather than in
 * `sheet.ts` (which re-exports it, so every existing importer is unchanged): `sheet.ts`
 * reaches the element registry through `chrome-layout.ts`, so an element module importing
 * it closes a load-time cycle. The sheet's own chain-slot geometry deliberately does NOT
 * move for either remedy — a staggered number flips to the INNER side of its line and a
 * pushed-out one runs ALONG it, so `DIM_BAND_FONTS` reserves exactly the same depth.
 */
export const DIM_TEXT_GAP = 0.5;
