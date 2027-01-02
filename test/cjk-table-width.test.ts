/**
 * Card RM9.556: Chinese and Japanese text in the sheet tables and the title block is measured at the
 * em it draws, so it stays inside its column or is reported, and a sheet in Latin letters is measured
 * as it always was.
 */
import { describe, expect, it } from "vitest";
import { titleBlockMetrics, titleRowLines } from "../src/chrome-layout.js";
import { titleValueFits, titleValueWidth } from "../src/title-fit.js";
import { compile, lint } from "../src/index.js";
import type { TableColumn } from "../src/sheet-tables.js";
import {
  charsIn,
  clip,
  MAX_NOTE_LINES,
  NOTE_LINE_CHARS,
  noteLineCount,
  notesRefused,
  notesRowCount,
  wrapNote,
} from "../src/sheet-tables.js";
import { cellCount, EM_PER_CHAR, fitEnd, hasWide, inkWidth, isCjkCodePoint, textWidth } from "../src/text-metrics.js";

/** The four kinds of text the card names, each long enough to pass every column. */
const LONG = {
  Chinese: "南向客厅兼餐厅与开放式厨房以及可以晒太阳的大阳台和储藏间",
  Japanese: "リビングダイニングキッチンおよび南向きのひろいバルコニーと納戸",
  mixed: "Master suite 主卧室带独立卫生间 with 步入式衣帽间 and balcony 阳台",
  punctuation: "主寝室（南）、書斎「北」・納戸。【予備】〜第２期：Ａ棟、Ｂ棟",
};

interface Sheet {
  room: string;
  title?: string;
  text?: string;
  zone?: string;
  notes?: string;
}
const plan = ({ room, title = "P", text = "", zone, notes }: Sheet): string => {
  const first = `room id=k1 at (0,0) size 5400x3700 uses living label "${room}"`;
  return `plan "p" {
  units mm
  paper A2
  scale 1:50
  ${zone === undefined ? first : `zone z "${zone}" { ${first} }`}
  room id=k2 at (5400,0) size 3400x3700 uses bedroom label "${room}"
  walls from rooms exterior 200 partition 100
  door between k1 and k2 at center width 900
  door on k1.bottom at center width 1000
  outdoor paving at (0,4200) size 3000x2000 label "${room}"
  schedule rooms
  schedule openings
  schedule outdoor
  ${notes === undefined ? "" : `notes "${notes}"`}
  ${text}
  title { project "${title}" }
}
`;
};
const drawn = (src: string) => {
  const out = compile(src, { noCache: true });
  expect(out.errors).toEqual([]);
  return out.scene!.chrome!.tables!;
};
const titleWarnings = (src: string) => lint(src).filter((d) => d.code === "W_TITLE_OVERFLOW");

/** The room a column leaves a start-aligned cell between its left pad and its right rule. */
const holds = (t: { pad: number; fs: number }, c: TableColumn, s: string): void =>
  expect(t.pad + inkWidth(s, t.fs), s).toBeLessThanOrEqual(c.w);

describe("a CJK name stays inside its column", () => {
  for (const [kind, room] of Object.entries(LONG))
    it(kind, () => {
      const t = drawn(plan({ room, zone: room + room, notes: room.repeat(4) }));
      const s = t.schedule!;
      for (const r of s.rows) holds(s, s.cols[1]!, r.name);
      expect(s.rows[0]!.name).toMatch(/\.\.\.$/);
      const heading = s.groups[0]!.name;
      expect(heading).toMatch(/\.\.\.$/);
      expect(s.pad + inkWidth(heading, s.fs)).toBeLessThanOrEqual(s.w);
      const o = t.openings!;
      for (const r of o.rows) holds(o, o.cols[1]!, r.rooms);
      expect(o.rows.some((r) => r.rooms.endsWith("..."))).toBe(true);
      const g = t.outdoor!;
      for (const b of g.blocks) for (const c of b.cells) holds(g, g.cols[0]!, c[0]!);
      const n = t.notes!;
      expect(n.lines.length).toBeGreaterThan(1);
      for (const l of n.lines) expect(n.noW + inkWidth(l.text, n.fs)).toBeLessThanOrEqual(n.w);
      // Wrapped, not cut: every character of the note is drawn (spaces at a break aside).
      expect(
        n.lines
          .map((l) => l.text)
          .join("")
          .replaceAll(" ", ""),
      ).toBe(room.repeat(4).replaceAll(" ", ""));
    });

  it("a name that fits is drawn whole: nine characters in ROOM SCHEDULE's NAME, and the tenth is cut", () => {
    const at = (n: number) => drawn(plan({ room: "室".repeat(n) })).schedule!.rows[0]!.name;
    expect(at(9)).toBe("室".repeat(9));
    expect(at(10)).toBe(`${"室".repeat(7)}...`);
  });

  it("a Latin name the ROOM SCHEDULE has never cut is still drawn whole", () => {
    const room = "Living room with dining area";
    expect(drawn(plan({ room })).schedule!.rows[0]!.name).toBe(room);
  });

  it("the plan's own CJK word for the outside is never cut, and its column holds the cell", () => {
    const outside = "建物の外部にひろがる共用の庭園および駐車場と前面の道路をふくむ敷地全体";
    const o = drawn(plan({ room: LONG.Japanese, text: `sheet text { exterior "${outside}" }` })).openings!;
    const cell = o.rows.find((r) => r.rooms.includes("建物"))!.rooms;
    expect(cell).toContain(`${outside} / `);
    for (const r of o.rows) expect(inkWidth(r.rooms, o.fs)).toBeLessThanOrEqual(o.cols[1]!.w);
  });
});

describe("W_TITLE_OVERFLOW measures a CJK value at the width it draws", () => {
  for (const [kind, value] of Object.entries(LONG))
    it(`${kind}: reported, and the length it quotes clears it`, () => {
      const [d, ...rest] = titleWarnings(plan({ room: "R", title: value }));
      expect(rest).toEqual([]);
      const most = Number(/holds about (\d+) /.exec(d!.message)![1]);
      expect(most).toBeLessThan(value.length);
      expect(titleWarnings(plan({ room: "R", title: value.slice(0, most) }))).toEqual([]);
      expect(titleWarnings(plan({ room: "R", title: value.slice(0, most + 1) }))).toHaveLength(1);
    });

  it("sixteen Chinese characters fit a row and seventeen do not; the frame is named once it is passed", () => {
    expect(titleWarnings(plan({ room: "R", title: "图".repeat(16) }))).toEqual([]);
    expect(titleWarnings(plan({ room: "R", title: "图".repeat(17) }))).toHaveLength(1);
    // The card's own title: eighteen characters, past the left edge of the block.
    const [d] = titleWarnings(plan({ room: "R", title: "城市更新项目三号楼住宅改造工程施工图" }));
    expect(d!.message).toContain("18 characters");
    expect(d!.message).toContain("holds about 16");
    expect(d!.message).toContain("runs out of the block's frame");
    const { w, fs, pad } = titleBlockMetrics(1);
    expect(inkWidth("城市更新项目三号楼住宅改造工程施工图", fs)).toBeGreaterThan(w - pad);
  });

  it("seventeen and eighteen characters keep the caption readable above them, and the warning says so", () => {
    for (const [value, chars, where] of [
      ["城市更新项目三号楼住宅改造施工详图", 17, "runs past the margin inside the block's frame"],
      ["城市更新项目三号楼住宅改造工程施工图", 18, "runs out of the block's frame"],
    ] as const) {
      expect(value).toHaveLength(chars);
      const src = plan({ room: "R", title: value });
      const tb = compile(src, { noCache: true }).scene!.chrome!.titleBlock!;
      expect(tb.rows[0]!.stacked).toBe(true);
      const { caption, value: line } = titleRowLines(tb, 0);
      expect(line - caption).toBeGreaterThan((0.8 * tb.fs + tb.fs) / 2);
      const [d, ...rest] = titleWarnings(src);
      expect(rest).toEqual([]);
      expect(d!.message).toContain(where);
      expect(d!.message).not.toContain("prints over");
    }
  });

  it("a longer one, or one beside a caption `sheet text` writes, is side by side and said to print over it", () => {
    for (const [n, text] of [
      [26, ""],
      [18, 'sheet text { project "工程" }'],
    ] as const) {
      const src = plan({ room: "R", title: "图".repeat(n), text });
      expect(compile(src, { noCache: true }).scene!.chrome!.titleBlock!.rows[0]!.stacked).toBeUndefined();
      const [d] = titleWarnings(src);
      expect(d!.message).toContain("prints over the PROJECT caption and runs out of the block's frame");
    }
  });

  it("a Latin value is judged by the same product as before", () => {
    const { fs } = titleBlockMetrics(1);
    for (let n = 0; n < 60; n++) expect(titleValueWidth("a".repeat(n), fs)).toBe(textWidth("a".repeat(n), fs));
    expect(titleValueFits("a".repeat(25))).toBe(true);
    expect(titleValueFits("a".repeat(26))).toBe(false);
  });
});

describe("the count of Latin characters a text is as wide as", () => {
  it("is its length with no wide character, and an em for each wide one", () => {
    for (const s of ["", "Kitchen", "Ш—é", "😀", "\udc00", "ﾘﾋﾞﾝｸﾞ", "￨"]) expect(cellCount(s)).toBe(s.length);
    for (const s of ["厨", "リ", "한", "（", "。", "Ａ", "￥"]) expect(cellCount(s)).toBeCloseTo(1 / EM_PER_CHAR, 9);
  });

  it("the wide characters are the CJK ones below the surrogates, less the half-width forms", () => {
    /** The blocks as `isCjkCodePoint` listed them one by one before the card. */
    const blocks = [
      [0x1100, 0x11ff],
      [0x2e80, 0x2fdf],
      [0x3000, 0x33ff],
      [0x3400, 0x4dbf],
      [0x4e00, 0x9fff],
      [0xa960, 0xa97f],
      [0xac00, 0xd7ff],
      [0xf900, 0xfaff],
      [0xfe30, 0xfe4f],
      [0xff00, 0xffef],
      [0x20000, 0x3ffff],
    ] as const;
    const wrong: number[] = [];
    for (let cp = 0; cp <= 0x40100; cp++) {
      const cjk = blocks.some(([a, b]) => cp >= a && cp <= b);
      const half = (cp >= 0xff61 && cp <= 0xffdf) || cp >= 0xffe8;
      if (isCjkCodePoint(cp) !== cjk) wrong.push(cp);
      if (cp < 0x10000 && hasWide(String.fromCharCode(cp)) !== (cjk && !half)) wrong.push(cp);
    }
    expect(wrong).toEqual([]);
  });

  it("curly quotes, dashes and the ellipsis count an em in a text with a wide character, and only there", () => {
    const marks = "“”‘’—…·";
    expect(cellCount(marks)).toBe(marks.length);
    expect(cellCount(`${marks}厨`)).toBeCloseTo((marks.length + 1) / EM_PER_CHAR, 9);
    const quoted = "“厨房”——“餐厅”……客厅";
    const t = drawn(plan({ room: quoted }));
    expect(t.schedule!.rows[0]!.name).toBe("“厨房”——“...");
  });

  it("a decomposed Hangul or kana name is as wide as its composed form, and no syllable is split", () => {
    for (const s of ["침실 하나", "ガレージ・バルコニー", "주방 겸 식당"]) {
      const nfd = s.normalize("NFD");
      expect(nfd.length).toBeGreaterThan(s.length);
      expect(cellCount(nfd)).toBe(cellCount(s));
    }
    expect(drawn(plan({ room: "침실 하나".normalize("NFD") })).schedule!.rows[0]!.name).toBe(
      "침실 하나".normalize("NFD"),
    );
    for (const s of ["남향거실겸식당과주방그리고발코니", "ダイニングガーデンガレージバルコニー"])
      for (let max = 5; max < 30; max++) {
        expect(clip(s.normalize("NFD"), max)).toBe(clip(s, max).normalize("NFD"));
        expect(wrapNote(s.normalize("NFD"), max)).toEqual(wrapNote(s, max).map((l) => l.normalize("NFD")));
      }
  });

  it("an endless run of vowels joined to nothing is still cut", () => {
    for (const l of wrapNote("ᅡ".repeat(5000))) expect(l.length).toBeLessThanOrEqual(3 * NOTE_LINE_CHARS);
  });

  it("a wide character that would pass the edge is left out, never half drawn", () => {
    expect(fitEnd("厨房", 0, 1)).toBe(0);
    expect(fitEnd("厨房", 0, 2)).toBe(1);
    expect(fitEnd("a厨房", 1, 3.3)).toBe(3);
    // A line narrower than one character still advances.
    expect(wrapNote("厨房", 1)).toEqual(["厨", "房"]);
  });
});

/** `clip` and `wrapNote` as they were before the card, by `length` alone: the oracle for Latin text. */
const before = (() => {
  const isMark = (c: number) => c >= 0x0300 && c <= 0x036f;
  const pair = (s: string, c: number) => /^[\ud800-\udbff][\udc00-\udfff]$/.test(s.slice(c - 1, c + 1));
  const cutAt = (s: string, i: number, from = 0): number => {
    if (i <= from || i >= s.length) return i;
    for (let c = i; c > from && c >= i - 4; c--) if (!isMark(s.charCodeAt(c)) && !pair(s, c)) return c;
    if (!pair(s, i)) return i;
    return i - 1 > from ? i - 1 : i + 1;
  };
  const wrap = (note: string, width: number): string[] =>
    note.split("\n").flatMap((para) => {
      const lines: string[] = [];
      let line = "";
      for (let word of para.split(" ").filter((w) => w !== "")) {
        while (word.length > width) {
          if (line !== "") lines.push(line);
          line = "";
          const cut = cutAt(word, width);
          lines.push(word.slice(0, cut));
          word = word.slice(cut);
        }
        if (word === "") continue;
        if (line === "") line = word;
        else if (line.length + 1 + word.length <= width) line += ` ${word}`;
        else {
          lines.push(line);
          line = word;
        }
      }
      if (line !== "" || lines.length === 0) lines.push(line);
      return lines;
    });
  return {
    clip: (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, cutAt(s, Math.max(0, max - 3)))}...`),
    wrap,
  };
})();

it("clips excess marks by whole groups and keeps a space separate from the marks after it", () => {
  const mark = "\u0301";
  const base = "ab" + mark.repeat(4);
  expect(clip(base + mark.repeat(2) + "tail", 10)).toBe(base + "...");
  expect(clip("é" + mark.repeat(5) + "tail", 7)).toBe("...");
  expect(clip("ab " + mark.repeat(7) + "tail", 6)).toBe("ab ...");
});

it("checks non-wide text against the former cuts and whole groups of accents", () => {
  let seed = 556;
  const next = (n: number): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed % n;
  };
  const pieces = [" ", " ", "\n", "a", "Word", "é́", "́".repeat(7), "😀", "—", "Ш", "x".repeat(70), "ﾊﾝｶｸ"];
  const hits = pieces.map(() => 0);
  const differences = { space: 0, first: 0, marks: 0 };
  for (let k = 0; k < 1500; k++) {
    let s = "";
    for (let j = next(30); j > 0; j--) {
      const index = next(pieces.length);
      hits[index]!++;
      s += pieces[index];
    }
    // A surrogate pair plus four marks takes six UTF-16 units. Below that a whole cluster
    // may exceed the line, unlike the old cut. Actual notes use 57. Keep testing narrow clips.
    const width = 6 + next(60);
    expect(wrapNote(s, width)).toEqual(before.wrap(s, width));
    for (const max of [width, width - 4]) {
      const old = before.clip(s, max);
      let expected = old;
      if (s.length > max && s[max - 3] === "\u0301") {
        // Count backwards in code points from a cut before the only mark in this alphabet.
        // A space stands alone. Otherwise the preceding base starts the first group.
        const prefix = Array.from(s.slice(0, max - 3));
        let start = prefix.length;
        while (start > 0 && prefix[start - 1] === "\u0301") start--;
        if (start > 0 && prefix[start - 1] !== " ") start--;
        prefix.length -= (prefix.length - start) % 5;
        expected = prefix.join("") + "...";
        if (expected !== old) {
          if (expected.length > old.length) {
            expect(expected).toBe(old.slice(0, -3) + " ...");
            differences.space++;
          } else if (start === 0 && expected === "..." && s[0] !== "\u0301") {
            differences.first++;
          } else {
            expect(old.slice(expected.length - 3, -3)).toMatch(/^\u0301+$/u);
            differences.marks++;
          }
        }
      }
      expect(clip(s, max), `sample ${k}, width ${max}`).toBe(expected);
    }
  }
  expect(Math.min(...hits)).toBeGreaterThan(1500);
  expect(differences).toEqual({ space: 39, first: 11, marks: 66 });
});

it("keeps the last syllable or joined emoji whole at every interior NOTES cut", () => {
  for (const cluster of [
    "น้ำ",
    "🐈‍⬛",
    "🙂‍↔️",
    "🙂‍↕️",
    "กิ",
    "بَ",
    "בּ",
    "نَّ",
    "किं",
    "👩‍💻",
    "👍🏽",
    "🏳️‍🌈",
    "👨‍👩‍👧‍👦",
    "🇯🇵",
    "1️⃣",
  ]) {
    for (let inside = 1; inside < cluster.length; inside++) {
      const before = "i".repeat(57 - inside);
      expect(wrapNote(before + cluster), cluster).toEqual([before, cluster]);
    }
    const fit = "i".repeat(57 - cluster.length) + cluster;
    expect(wrapNote(fit + "x")).toEqual([fit, "x"]);
    expect(wrapNote(cluster, 1)).toEqual([cluster]);
  }
  const thai = "i".repeat(51) + "ห้อง";
  expect(wrapNote(thai + "น้ำ")).toEqual([thai, "น้ำ"]);
  for (let width = 2; width < 6; width++) {
    const cluster = "😀" + "\u0301".repeat(4);
    expect(wrapNote(cluster + "x", width)).toEqual([cluster, "x"]);
  }
  const prefix = "i".repeat(56);
  const out = compile('plan "Line" { notes "' + prefix + 'กิ" room at (0,0) size 4000x2000 }');
  expect(out.errors).toEqual([]);
  expect(out.svg).toContain(">" + prefix + "</text>");
  expect(out.svg).toContain(">กิ</text>");
});

it("counts the printed lines of clusters separately from the 200 admission lines", () => {
  const emoji = "👩" + "🏾‍👩".repeat(5) + "🏾";
  expect([...emoji]).toHaveLength(17);
  expect(emoji.length).toBe(29);
  for (const [note, rows] of [
    ["界".repeat(11400), 326],
    [emoji.repeat(670), 670],
  ] as const) {
    expect(notesRefused([note])).toBe(false);
    expect(notesRowCount([note])).toBe(rows + 1);
    expect(wrapNote(note)).toHaveLength(rows);
  }
});

it("the NOTES count the sheet fit reserves is the count of lines drawn, wide characters included", () => {
  const note = `${LONG.mixed} ${LONG.punctuation}\n\n${LONG.Japanese.repeat(5)}`;
  expect(noteLineCount([note])).toBe(wrapNote(note).length);
  for (const l of wrapNote(note)) expect(cellCount(l)).toBeLessThanOrEqual(NOTE_LINE_CHARS);
  expect(charsIn(0.7)).toBe(NOTE_LINE_CHARS);
});

describe("the NOTES cap counts characters, so no plan that drew is refused for its wide lines", () => {
  const noted = (note: string) => compile(plan({ room: "R", notes: note }), { noCache: true });

  it("8,000 Chinese characters draw, with every line they take in the table", () => {
    const note = "图".repeat(8000);
    const out = noted(note);
    expect(out.errors).toEqual([]);
    const lines = out.scene!.chrome!.tables!.notes!.lines.length;
    expect(lines).toBe(Math.ceil(8000 / 35));
    expect(lines).toBeGreaterThan(MAX_NOTE_LINES);
    expect(notesRowCount([note])).toBe(1 + lines);
  });

  it("the cap falls where it did: at 200 lines of 57 characters of any script", () => {
    const most = MAX_NOTE_LINES * NOTE_LINE_CHARS;
    for (const ch of ["x", "图", "ᄒ", "ᅡ", "゙", "é"]) {
      expect(notesRefused([ch.repeat(most)]), ch).toBe(false);
      expect(notesRefused([ch.repeat(most + 1)]), ch).toBe(true);
    }
    const d = noted("图".repeat(most + 1)).diagnostics.find((x) => x.code === "E_DRAWING_LIMIT");
    expect(d!.message).toContain("57 characters (Latin; about 35 Chinese)");
  });
});

it("a floor's CJK word in the LEGEND is held by its column, as a material's is", () => {
  const src = (sheet: string) => `plan "p" {
  units mm
  legend
  ${sheet}
  room id=a at (0,0) size 4000x3000 floor tile
}
`;
  const l = drawn(src('sheet text { floor "無垢材のフローリング仕上げの床" }')).legend!;
  const name = l.entries.find((e) => e.name.includes("無垢材"))!.name;
  expect(l.pad + inkWidth(name, l.fs)).toBeLessThanOrEqual(l.w - l.swatchW);
  // A Latin word is held too since card RM9.714 (the table was 1080 wide, and the word left its frame).
  const latin = drawn(src('sheet text { floor "Dielenboden aus geoelter Eiche" }')).legend!;
  expect(drawn(src("")).legend!.w).toBe(1080);
  expect(latin.w).toBeCloseTo(1555.764, 6);
  for (const e of latin.entries) expect(latin.pad + inkWidth(e.name, latin.fs)).toBeLessThan(latin.w - latin.swatchW);
});
