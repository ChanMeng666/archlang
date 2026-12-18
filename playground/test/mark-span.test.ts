import { describe, expect, it } from "vitest";
import { compile } from "archlang";
import { marksIndex } from "../src/mark-live.js";
import { type CaretLine, commentStart, spanAtCaret, spanRange } from "../src/mark-span.js";

/**
 * Card RM9.64: the statement a caret names, out of the drawing's `data-span`s. The plans compile
 * for real (annotated, as the playground's render is), so the spans are the compiler's own.
 */

/** The line holding `pos` in `text`, as CodeMirror's `doc.lineAt` gives it. */
function lineAt(text: string, pos: number): CaretLine {
  const from = text.lastIndexOf("\n", pos - 1) + 1;
  const to = text.indexOf("\n", pos);
  return { from, text: text.slice(from, to < 0 ? text.length : to) };
}
/** The distinct spans of every page the plan draws. */
function spansOf(src: string): string[] {
  const r = compile(src, { noCache: true, annotate: true });
  expect(r.errors).toEqual([]);
  const svgs = r.pages ? r.pages.map((p) => p.svg) : [r.svg];
  return [...new Set(svgs.flatMap((svg) => [...svg.matchAll(/data-span="(\d+:\d+)"/g)].map((m) => m[1]!)))];
}
const markAt = (src: string, spans: readonly string[], caret: number, stale = false) =>
  spanAtCaret(caret, lineAt(src, caret), spans, stale);
/** The text a span indexes. */
const textOf = (src: string, span: string | null) => (span === null ? null : src.slice(...spanRange(span)));
/** The position `delta` code units after the first `needle` in `src`. */
const after = (src: string, needle: string, delta = 0) => {
  const i = src.indexOf(needle);
  expect(i, needle).toBeGreaterThanOrEqual(0);
  return i + delta;
};

const SOFA = "furniture sofa at (1000,1000) size 2000x900 in main";
const BED = "furniture bed at (3000,1500) size 1600x2000 in main";
const ROOM = 'room id=main at (0,0) size 6000x4000 label "Main # 客厅"';
/** Chinese text and an emoji (two UTF-16 units, four UTF-8 bytes) before every statement. */
const PLAN = `plan "Mark" {
  units mm
  grid 100
  # 中文注释 😀 before the statements
  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  ${ROOM}

  ${SOFA}   # trailing note
  ${BED}
}`;

describe("spanAtCaret: the statement under the caret", () => {
  const spans = spansOf(PLAN);

  it("names the furniture statement the caret is on, and only it", () => {
    expect(textOf(PLAN, markAt(PLAN, spans, after(PLAN, SOFA, 12)))).toBe(SOFA);
    expect(textOf(PLAN, markAt(PLAN, spans, after(PLAN, BED, 3)))).toBe(BED);
    expect(textOf(PLAN, markAt(PLAN, spans, after(PLAN, ROOM, 5)))).toBe(ROOM);
  });

  it("counts a caret in the indentation or just after the statement as on it", () => {
    const lineStart = after(PLAN, SOFA) - 2;
    expect(PLAN.slice(lineStart, lineStart + 2)).toBe("  ");
    expect(textOf(PLAN, markAt(PLAN, spans, lineStart))).toBe(SOFA);
    expect(textOf(PLAN, markAt(PLAN, spans, after(PLAN, SOFA, SOFA.length)))).toBe(SOFA);
    expect(textOf(PLAN, markAt(PLAN, spans, after(PLAN, SOFA, SOFA.length + 2)))).toBe(SOFA);
  });

  it("names nothing on a comment, in a trailing comment or on a blank line", () => {
    expect(markAt(PLAN, spans, after(PLAN, "# 中文", 3))).toBeNull();
    expect(markAt(PLAN, spans, after(PLAN, "# 中文"))).toBeNull();
    expect(markAt(PLAN, spans, after(PLAN, "# trailing", 4))).toBeNull();
    const blank = after(PLAN, `${ROOM}\n`, ROOM.length + 1);
    expect(lineAt(PLAN, blank).text).toBe("");
    expect(markAt(PLAN, spans, blank)).toBeNull();
  });

  it("names nothing for a statement that draws no annotated shape (a wall)", () => {
    expect(markAt(PLAN, spans, after(PLAN, "wall exterior", 3))).toBeNull();
    expect(markAt(PLAN, spans, after(PLAN, "units mm", 2))).toBeNull();
  });

  it("names nothing while the drawing is stale", () => {
    expect(markAt(PLAN, spans, after(PLAN, SOFA, 12), true)).toBeNull();
  });

  it("indexes UTF-16 units, the editor's positions, not UTF-8 bytes (RM9.186)", () => {
    const span = markAt(PLAN, spans, after(PLAN, SOFA, 1))!;
    const [start, end] = spanRange(span);
    expect(start).toBe(PLAN.indexOf(SOFA));
    expect(end).toBe(PLAN.indexOf(SOFA) + SOFA.length);
    // The emoji is one character and two units: a byte offset would be further on.
    expect(new TextEncoder().encode(PLAN.slice(0, start)).length).toBeGreaterThan(start);
    expect([...PLAN.slice(0, start)].length).toBeLessThan(start);
  });

  it("picks the innermost of nested spans, and the later of two equally short", () => {
    const src = "abcdefghijklmnopqrstuvwxyz";
    const line = { from: 0, text: src };
    expect(spanAtCaret(12, line, ["0:26", "10:20", "11:14"], false)).toBe("11:14");
    expect(spanAtCaret(16, line, ["0:26", "10:20", "11:14"], false)).toBe("10:20");
    expect(spanAtCaret(14, line, ["11:14", "14:17"], false)).toBe("14:17");
    expect(spanAtCaret(25, line, ["10:20"], false)).toBeNull();
  });
});

describe("commentStart", () => {
  it("finds a `#` outside a string, never one inside it", () => {
    expect(commentStart('  room label "A # B" # c')).toBe(21);
    expect(commentStart('  label "say \\"#\\"" # c')).toBe(20);
    expect(commentStart("  # whole line")).toBe(2);
    expect(commentStart('  label "#unterminated')).toBe(-1);
  });
});

describe("storeys: one statement, one storey", () => {
  const LEVELS = `plan "L" {
  units mm
  level 1 "Ground" {
    wall exterior thickness 150 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    room id=a at (0,0) size 4000x3000 label "A"
    furniture sofa at (500,500) size 2000x900 in a
  }
  level 2 "First" {
    wall exterior thickness 150 { (0,0) (4000,0) (4000,3000) (0,3000) close }
    room id=a at (0,0) size 4000x3000 label "A"
    furniture bed at (500,500) size 1600x2000 in a
  }
}`;
  const r = compile(LEVELS, { noCache: true, annotate: true });
  const pageSpans = (level: number) => [
    ...new Set([...r.pages!.find((p) => p.level === level)!.svg.matchAll(/data-span="(\d+:\d+)"/g)].map((m) => m[1]!)),
  ];

  it("a room with the same id on two storeys is two statements: the caret names only its own", () => {
    const first = LEVELS.indexOf('room id=a at (0,0) size 4000x3000 label "A"');
    const second = LEVELS.indexOf('room id=a at (0,0) size 4000x3000 label "A"', first + 1);
    const ground = pageSpans(1);
    const upper = pageSpans(2);
    // On the ground storey's drawing, the upper room's statement names nothing.
    expect(markAt(LEVELS, ground, second + 3)).toBeNull();
    expect(markAt(LEVELS, upper, first + 3)).toBeNull();
    const own = markAt(LEVELS, ground, first + 3)!;
    expect(own).not.toBeNull();
    expect(upper).not.toContain(own);
  });
});

describe("marksIndex: when the drawing's spans index the editor's text", () => {
  it("only for the very text the drawing was drawn from", () => {
    expect(marksIndex(PLAN, PLAN)).toBe(true);
    expect(marksIndex(PLAN, `${PLAN} `)).toBe(false); // an edit not drawn yet, or one that did not compile
    expect(marksIndex(undefined, PLAN)).toBe(false); // nothing drawn yet
  });

  it("never for a plan that imports: its components' spans index their library file", () => {
    const imports = PLAN.replace("grid 100", 'grid 100\n  import "lib/furniture.arch": bed');
    expect(marksIndex(imports, imports)).toBe(false);
  });
});

describe("the mark never reaches the compiler's output", () => {
  it("compile() draws no mark class, annotated or not", () => {
    for (const annotate of [false, true]) {
      const { svg } = compile(PLAN, { noCache: true, annotate });
      expect(svg).not.toContain("pg-mark");
    }
  });
});
