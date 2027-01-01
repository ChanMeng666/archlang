/**
 * The characters every cut outside the compiler is tested with (card RM9.900): each is one drawn letter or emoji of
 * several UTF-16 units. The compiler's own cuts are in `test/text-cuts.test.ts`.
 */
export const CUT_GLYPHS: readonly (readonly [name: string, glyph: string])[] = [
  ["an emoji with a skin tone", "👍🏽"],
  ["a joined emoji", "👩🏽‍💻"],
  ["a flag", "🇯🇵"],
  // Spelled out: the tags are invisible in an editor.
  ["the flag of England", "\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}"],
  ["a Thai letter with its marks", "น้ำ"],
  ["an accented letter", "e\u0301"],
];

/**
 * `glyph` after a run of one plain letter, at every place where a cut that keeps `keep` units could fall: the cut
 * through each of its units and the one just after it. `kept` is what a whole-letter cut leaves. `units` splits a
 * text into what the cut counts (code points or UTF-16 units).
 */
export function cutRows(glyph: string, keep: number, units: (s: string) => readonly string[], letter = "x") {
  const size = units(glyph).length;
  return Array.from({ length: size + 1 }, (_, inside) => {
    const prefix = letter.repeat(keep - inside);
    return { text: prefix + glyph + letter.repeat(keep), kept: inside === size ? prefix + glyph : prefix };
  });
}
