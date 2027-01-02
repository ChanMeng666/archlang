/**
 * `inkWidth` (`src/text-metrics.ts`) against the two faces it says it reads.
 *
 * The compiler loads no font, so the width of a text comes from tables typed into the source. This
 * file reads the faces themselves and holds every entry to them, so a table cannot drift: Roboto
 * from `assets/fonts/Roboto-Regular.ttf`, through a small OpenType reader written here (`head` for
 * the em, `cmap` for the glyph, `hmtx` for the advance), and Helvetica Bold from Adobe's metrics in
 * pdfkit, an optional dependency: it skips visibly when that is absent and fails under `CI`, where
 * absence means the install step is broken. The metrics are read here and never shipped.
 */

import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { compile } from "../src/index.js";
import { labelLines } from "../src/label-placement.js";
import { advance, glyphOf, unitsPerEm } from "./helpers/roboto.js";
import { EM_PER_CHAR, inkWidth, textWidth } from "../src/text-metrics.js";
import { inkExtent, textBox, textExtent } from "../src/text-layout.js";
import type { ScenePrim } from "../src/scene.js";

/** Adobe's glyph names for U+0020 to U+007E, then U+00A0 to U+00FF (a no-break space is a space). */
const ASCII_NAMES =
  "space exclam quotedbl numbersign dollar percent ampersand quotesingle parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft backslash bracketright asciicircum underscore grave a b c d e f g h i j k l m n o p q r s t u v w x y z braceleft bar braceright asciitilde".split(
    " ",
  );
const LATIN1_NAMES =
  "space exclamdown cent sterling currency yen brokenbar section dieresis copyright ordfeminine guillemotleft logicalnot hyphen registered macron degree plusminus twosuperior threesuperior acute mu paragraph periodcentered cedilla onesuperior ordmasculine guillemotright onequarter onehalf threequarters questiondown Agrave Aacute Acircumflex Atilde Adieresis Aring AE Ccedilla Egrave Eacute Ecircumflex Edieresis Igrave Iacute Icircumflex Idieresis Eth Ntilde Ograve Oacute Ocircumflex Otilde Odieresis multiply Oslash Ugrave Uacute Ucircumflex Udieresis Yacute Thorn germandbls agrave aacute acircumflex atilde adieresis aring ae ccedilla egrave eacute ecircumflex edieresis igrave iacute icircumflex idieresis eth ntilde ograve oacute ocircumflex otilde odieresis divide oslash ugrave uacute ucircumflex udieresis yacute thorn ydieresis".split(
    " ",
  );

/**
 * Helvetica Bold's advances by glyph name, from pdfkit's copy of Adobe's metrics; null when pdfkit is absent.
 * pdfkit 0.21 no longer ships the `.afm` files: the figures are the module its exports name, two lists in one order.
 */
function helveticaBold(): Map<string, number> | null {
  const load = createRequire(__filename);
  try {
    load.resolve("pdfkit");
  } catch {
    return null;
  }
  // Outside the `try`: a pdfkit that is installed and has moved its metrics again is a failure, not an absence.
  const { glyphNames, glyphWidths } = load("pdfkit/standard-fonts/HelveticaBold") as {
    glyphNames: string;
    glyphWidths: number[];
  };
  const names = glyphNames.split(" ");
  if (names.length !== glyphWidths.length) throw new Error("pdfkit's Helvetica-Bold: a glyph without its width");
  return new Map(names.map((name, i) => [name, glyphWidths[i]!]));
}

const bolds = helveticaBold();

/** Every code point of the two tables with its glyph name, in the tables' order. */
const TABLE = [
  ...ASCII_NAMES.map((name, i) => [0x20 + i, name] as const),
  ...LATIN1_NAMES.map((name, i) => [0xa0 + i, name] as const),
];

describe("inkWidth reads the two faces", () => {
  it("names the whole table", () => {
    expect(TABLE.length).toBe(95 + 96);
  });

  it("holds both faces: every character at the wider of its Roboto and its Helvetica Bold advance", () => {
    if (!bolds) {
      if (process.env.CI) throw new Error("optional dep pdfkit missing in CI: Helvetica Bold was not read");
      console.warn("pdfkit absent: Helvetica Bold not read, the table is held to Roboto alone");
    }
    expect(unitsPerEm).toBe(2048);
    let boldWins = 0;
    for (const [cp, name] of TABLE) {
      const glyph = glyphOf(cp);
      const roboto = advance(glyph) / unitsPerEm;
      expect(glyph, `U+${cp.toString(16)}`).toBeGreaterThan(0);
      const drawn = inkWidth(String.fromCodePoint(cp), 1);
      if (bolds) {
        const bold = bolds.get(name);
        expect(bold, name).toBeDefined();
        expect(drawn, `U+${cp.toString(16)} ${name}`).toBeCloseTo(Math.max(roboto, bold! / 1000), 12);
        if (bold! / 1000 > roboto) boldWins++;
      } else expect(drawn, `U+${cp.toString(16)}`).toBeGreaterThanOrEqual(roboto - 1e-12);
    }
    // Each face decides some of the table, or the other is no part of the envelope.
    if (bolds) expect(boldWins).toBeGreaterThan(40);
    if (bolds) expect(boldWins).toBeLessThan(TABLE.length - 10);
  });

  it("reads the names G11 measured no narrower than Roboto draws them, and wider where the bold is", () => {
    const em = (s: string): string => (inkWidth(s, 1000) / s.length / 1000).toFixed(3);
    // Roboto alone: 0.769, 0.739, 0.613, 0.358.
    expect(em("WC")).toBe("0.833");
    expect(em("HWR")).toBe("0.796");
    expect(em("BEDROOM 1")).toBe("0.678");
    expect(em("Utility")).toBe("0.397");
  });

  it("sums the characters, so a text scales with its size and adds up", () => {
    expect(inkWidth("Küche", 100) * 2).toBeCloseTo(inkWidth("Küche", 200), 9);
    expect(inkWidth("Flur", 175) + inkWidth("WC", 175)).toBeCloseTo(inkWidth("FlurWC", 175), 9);
    expect(inkWidth("", 175)).toBe(0);
  });

  it("gets a CJK name right: one em a character, where the flat estimate read half that", () => {
    expect(inkWidth("主卧室", 100)).toBe(300);
    expect(inkWidth("キッチン", 100)).toBe(400);
    expect(inkWidth("거실", 100)).toBe(200);
    // Fullwidth forms and the ideographic plane past the BMP, one code point each.
    expect(inkWidth("Ａ", 100)).toBe(100);
    expect(inkWidth("𠀋", 100)).toBe(100);
    expect(inkWidth("主卧室", 100)).toBeGreaterThan(textWidth("主卧室", 100));
  });

  it("takes the shared estimate for any other script", () => {
    for (const ch of ["Я", "Ω", "ß́".slice(1), "ก", "א"]) expect(inkWidth(ch, 100)).toBeCloseTo(100 * EM_PER_CHAR, 9);
  });

  it("measures a wrapped text by its widest line at the width it draws", () => {
    const text = (extra: object): Extract<ScenePrim, { t: "text" }> => ({
      t: "text",
      at: { x: 0, y: 0 },
      value: "Abstell- raum",
      size: 100,
      anchor: "middle",
      baseline: "central",
      ...extra,
    });
    const block = { lines: ["Abstell-", "raum"], pitch: 120 };
    expect(inkExtent(text({ block }))).toEqual({ w: inkWidth("Abstell-", 100), h: 220 });
    expect(inkExtent(text({})).h).toBe(textExtent(text({})).h);
  });

  it("uses a moved label's known width and stacked height without reading the text again", () => {
    let reads = 0;
    const prim: Extract<ScenePrim, { t: "text" }> = {
      t: "text",
      at: { x: 400, y: 300 },
      get value() {
        reads++;
        return "花园";
      },
      size: 100,
      anchor: "middle",
      baseline: "central",
    };
    expect(textBox(prim, 200).box).toEqual({ minX: 300, maxX: 500, minY: 250, maxY: 350 });
    expect(reads).toBe(0);
    const block = { lines: ["花园", "WC"], pitch: 120 };
    expect(textBox({ ...prim, block }, 200).box).toEqual({ minX: 300, maxX: 500, minY: 190, maxY: 410 });
  });
});

it("draws composed and decomposed names at the same size and breaks without respelling them", () => {
  for (const e of ["é", "e\u0301"]) {
    const word = e.repeat(20);
    for (const lines of [[e.repeat(12) + " " + e.repeat(12)], [e.repeat(32)], [word + " " + word, word + " " + word]]) {
      const name = lines.join(" ");
      const out = compile(
        'plan "Fit" { room id=r at (0,0) size 4000x2000 label "' +
          name +
          '" walls from rooms exterior 200 partition 100 }',
      );
      expect(out.errors).toEqual([]);
      const label = out.scene!.nodes.find((node) => node.prim.t === "text" && node.prim.value === name)!.prim;
      if (label.t !== "text") throw new Error("missing room name");
      expect(label.block?.lines ?? [label.value]).toEqual(lines);
      expect(label.size).toBe(126);
    }
  }
  for (const syllable of ["é", "î", "ガ", "한", "กิ", "بَ", "בּ"]) {
    const parts = syllable.normalize("NFD");
    expect(textWidth(parts, 100)).toBe(62);
    expect(inkWidth(parts, 100)).toBe(inkWidth(syllable, 100));
  }
});

it("keeps spacing vowels in the advance of a syllable and drops only the nonspacing marks", () => {
  for (const mark of "\u0903\u093b\u093e\u093f\u0940\u0949\u094a\u094b\u094c\u094e\u094f") {
    expect(textWidth("क" + mark, 100)).toBe(124);
    expect(inkWidth("क" + mark, 100)).toBe(124);
  }
  for (const [name, cells] of [
    ["कार्यालय", 7],
    ["महिलाः", 6],
    ["लाः", 3],
    ["किं", 2],
    ["น้ำ", 2],
    ["اتاق\u200cخواب", 8],
  ] as const) {
    expect(textWidth(name, 100)).toBe(62 * cells);
    expect(inkWidth(name, 100)).toBe(62 * cells);
  }
  expect(textWidth("का".repeat(40), 100)).toBe(80 * 62);
  const word = "का".repeat(20);
  const name = word + " " + word;
  const out = compile(
    'plan "Fit" { room at (0,0) size 4000x2000 label "' + name + '" walls from rooms exterior 200 partition 100 }',
  );
  expect(out.errors).toEqual([]);
  expect(out.scene!.nodes.find((node) => node.prim.t === "text" && node.prim.value === name)?.prim).toMatchObject({
    size: 126,
    block: { lines: [word, word] },
  });
});

it("counts a flag, keycap or joined emoji as two advances, including a narrow base", () => {
  for (const s of ["🇯🇵", "1️⃣", "1\u20e3", "🛏️", "👍🏽", "👩‍💻", "🐈‍⬛", "🙂‍↔️", "🙂‍↕️"]) {
    expect(inkWidth(s, 100), s).toBe(124);
    expect(inkWidth(s, 100, 1), s).toBe(124);
    expect(textWidth(s, 100), s).toBe(124);
  }
  expect(inkWidth("A\ufe0f", 100)).toBe(72.2);
});

it("recovers each original cluster at a space break including a mark after the space", () => {
  expect(labelLines("ABC  \u0301DEF", 2)).toEqual(["ABC", "\u0301DEF"]);
  expect(labelLines("का का का", 2)).toEqual(["का का", "का"]);
  expect(labelLines("लाः a bb", 2)).toEqual(["लाः", "a bb"]);
  expect(labelLines("A🇯🇵🇯🇵  B👩‍💻 C", 2)).toEqual(["A🇯🇵🇯🇵", "B👩‍💻 C"]);
});

it("balances the authored spelling when only a smaller two-line form fits", () => {
  const first = "e\u0301".repeat(57) + " eeeee";
  const second = "e".repeat(63);
  const name = first + " " + second;
  const out = compile(
    'plan "Fit" { room at (0,0) size 4000x2000 label "' + name + '" walls from rooms exterior 200 partition 100 }',
  );
  expect(out.errors).toEqual([]);
  expect(out.scene!.nodes.find((node) => node.prim.t === "text" && node.prim.value === name)?.prim).toMatchObject({
    size: 107.8,
    block: { lines: [first, second] },
  });
});
