/**
 * Card RM9.556: Chinese and Japanese text in the sheet tables and the title block is measured at the
 * em it draws, so it stays inside its column or is reported, and a sheet in Latin letters is measured
 * as it always was.
 */
import { describe, expect, it } from "vitest";
import { titleBlockMetrics, titleValueFits, titleValueWidth } from "../src/chrome-layout.js";
import { compile, lint } from "../src/index.js";
import type { TableColumn } from "../src/sheet-tables.js";
import { charsIn, clip, NOTE_LINE_CHARS, noteLineCount, wrapNote } from "../src/sheet-tables.js";
import { cellCount, EM_PER_CHAR, fitEnd, inkWidth, textWidth } from "../src/text-metrics.js";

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

it("text with no wide character is cut and wrapped where a count of characters put it", () => {
  let seed = 556;
  const next = (n: number): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  const pieces = [" ", " ", "\n", "a", "Word", "é́", "́".repeat(7), "😀", "—", "Ш", "x".repeat(70), "ﾊﾝｶｸ"];
  for (let k = 0; k < 1500; k++) {
    let s = "";
    for (let j = next(30); j > 0; j--) s += pieces[next(pieces.length)];
    const width = 2 + next(60);
    expect(wrapNote(s, width)).toEqual(before.wrap(s, width));
    expect(clip(s, width)).toBe(before.clip(s, width));
  }
});

it("the NOTES count the sheet fit reserves is the count of lines drawn, wide characters included", () => {
  const note = `${LONG.mixed} ${LONG.punctuation}\n\n${LONG.Japanese.repeat(5)}`;
  expect(noteLineCount([note])).toBe(wrapNote(note).length);
  for (const l of wrapNote(note)) expect(cellCount(l)).toBeLessThanOrEqual(NOTE_LINE_CHARS);
  expect(charsIn(0.7)).toBe(NOTE_LINE_CHARS);
});
