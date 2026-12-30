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
 * U+007E, then U+00A0 to U+00FF. {@link inkWidth} uses the wider of the two for each character.
 *
 * Roboto Regular, in 2048ths of the em: the `hmtx` table of `assets/fonts/Roboto-Regular.ttf`
 * (Version 2.001047), the face the PNG and the PDF draw. Helvetica-Bold, in 1000ths: Adobe's Core 14
 * metrics (`Helvetica-Bold.afm`, 1997, as pdfkit ships them); Arial Bold shares the figures. That
 * is what an SVG draws in a browser: `Helvetica, Arial` at a name's weight 600 reaches the bold, and
 * the SVG is what most people read a plan in. `test/text-metrics.test.ts` reads the font file and
 * the AFM and holds every entry of this table to them. Neither file is read at compile time.
 *
 * Per character, because that is what the faces show: in Roboto `i` and `l` advance 0.24 em, `m`
 * 0.88, `W` 0.89, and a name's mean runs from 0.36 ("Utility") to 0.77 ("WC").
 *
 * An estimate that covers those two faces, not a promise for every font: a host with neither
 * Helvetica nor Arial substitutes its own, and a theme can name any family.
 */
// Precompute max(Roboto * 125, Helvetica-Bold * 256) in whole units of 1/256000 em.
// Keep only the winning advance in the browser. The font test checks both faces at every index.
const UNITS_PER_EM = 256_000;
const ADVANCES: readonly number[] = [
  // U+0020–007E
  71168, 85248, 121344, 157625, 143750, 227584, 184832, 60928, 87500, 89000, 110250, 149504, 71168, 85248, 71168,
  105500, 143750, 143750, 143750, 143750, 143750, 143750, 143750, 143750, 143750, 143750, 85248, 85248, 149504, 149504,
  149504, 156416, 249600, 184832, 184832, 184832, 184832, 170752, 156416, 199168, 184832, 71168, 142336, 184832, 156416,
  223500, 184832, 199168, 170752, 199168, 184832, 170752, 156416, 184832, 170752, 241664, 170752, 170752, 156416, 85248,
  105000, 85248, 149504, 142336, 85248, 142336, 156416, 142336, 156416, 142336, 88875, 156416, 156416, 71168, 71168,
  142336, 71168, 227584, 156416, 156416, 156416, 156416, 99584, 142336, 85248, 156416, 142336, 199168, 142336, 142336,
  128000, 99584, 71680, 99584, 174125,
  // U+00A0–00FF
  71168, 85248, 142336, 148750, 182500, 142336, 71680, 157000, 107000, 201125, 114375, 142336, 149504, 85248, 201250,
  117250, 102400, 149504, 93875, 93875, 85248, 156416, 142336, 71168, 85248, 93875, 116375, 142336, 213504, 213504,
  213504, 156416, 184832, 184832, 184832, 184832, 184832, 184832, 256000, 184832, 170752, 170752, 170752, 170752, 71168,
  71168, 71168, 71168, 184832, 184832, 199168, 199168, 199168, 199168, 199168, 149504, 199168, 184832, 184832, 184832,
  184832, 170752, 170752, 156416, 142336, 142336, 142336, 142336, 142336, 142336, 227584, 142336, 142336, 142336,
  142336, 142336, 71168, 71168, 71168, 71168, 156416, 156416, 156416, 156416, 156416, 156416, 156416, 149504, 156416,
  156416, 156416, 156416, 156416, 142336, 156416, 142336,
];

/**
 * The width a text can draw, in the units of `fontSize`: the sum, character by character, of the
 * wider of the two faces' advances ({@link ADVANCES}), kerning left out, which only narrows a line.
 * One figure for the name and the area figure alike: a digit is 0.56 em in both faces. A CJK character is one em: the CJK face is square
 * (`packages/font-cjk`: Han and kana 1000 of 1000 units, Hangul 920) and the table omits it. Any
 * composite emoji takes two average advances. A spacing mark adds an advance. Any other
 * character takes `otherEm` ems, by default {@link EM_PER_CHAR}, about what Roboto gives Greek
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
  for (let i = 0; i < text.length; ) {
    const end = clusterEnd(text, i);
    const cluster = text.slice(i, end);
    i = end;
    if (emojiCluster(cluster)) {
      units += 2 * EM_PER_CHAR * UNITS_PER_EM;
      continue;
    }
    const c = cluster.normalize("NFC").codePointAt(0)!;
    if (spacingMark(cluster)) units += UNITS_PER_EM * otherEm;
    // The gap between the two ranges is the 33 control characters U+007F–009F.
    const advance = c < 0x7f ? ADVANCES[c - 0x20] : c >= 0xa0 ? ADVANCES[95 + c - 0xa0] : undefined;
    units += advance ?? UNITS_PER_EM * (isCjkCodePoint(c) ? 1 : otherEm);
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
 * kana voicing marks, ZWNJ and variation selectors. A word break consumes only its space.
 * No dictionary breaks, Indic conjunct shaping, tag
 * sequences or general Unicode property lookup. Four marks and seven joins cover the common forms
 * while keeping the work and the size of a single grid cell bounded.
 */
const CLUSTER =
  / |(?:[\u{1f1e6}-\u{1f1ff}]{2}|[\u2194\u2195\u2600-\u27bf\u2b1b\u{1f000}-\u{1faff}](?:[\ufe0f\u{1f3fb}-\u{1f3ff}]?\u200d[\u2194\u2195\u2600-\u27bf\u2b1b\u{1f000}-\u{1faff}]){0,7}|.)[\ufe00-\ufe0f\u{1f3fb}-\u{1f3ff}\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f\u3099\u309a\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u064b-\u065f\u0670\u0900-\u0903\u093a-\u093c\u093e-\u094f\u0e31\u0e33-\u0e3a\u0e47-\u0e4e\u1160-\u11ff\ud7b0-\ud7ff\u200c\u200d]{0,4}/gsuy;
export function clusterEnd(text: string, start: number): number {
  CLUSTER.lastIndex = start;
  CLUSTER.test(text);
  return CLUSTER.lastIndex;
}

/** These Devanagari vowels and Thai SARA AM stay attached but have their own advance. */
export const spacingMark = (s: string): boolean =>
  /[\u0903\u093b\u093e-\u0940\u0949-\u094c\u094e\u094f\u0e33]/.test(s.slice(1));

/** Flags, keycaps and emoji presentation sequences. A variation selector cannot turn a letter into an emoji. */
export const emojiCluster = (s: string): boolean =>
  /^(?:[\u{1f1e6}-\u{1f1ff}]{2}|[#*0-9©®\u203c-\u{10ffff}][\u200d\u20e3\ufe0f\u{1f3fb}-\u{1f3ff}])/u.test(s);

/** For line breaking, keep the word boundaries and one UTF-16 unit per estimated advance.
 *  A spacing vowel or a composite emoji needs two. Only the breaker sees this spelling. */
export function textBases(text: string): string {
  if (!/[\u0300-\uffff]/.test(text)) return text;
  return text.replaceAll(CLUSTER, (s) =>
    spacingMark(s) || emojiCluster(s) ? s.slice(0, 2) : [...s.normalize("NFC")][0]!,
  );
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
  return textBases(text).length * fontSize * EM_PER_CHAR;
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
