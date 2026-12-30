import { JSDOM } from "jsdom";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { compile, describe as facts } from "archlang";
import { loadLint, runCompileJob } from "../src/compile-worker.js";
import { wallAt, wallOverlay } from "../src/wall-overlay.js";
import {
  resolveLines,
  resolvePage,
  wallPaths,
  WALL_WORKER_URL,
  type WallReply,
  type WallRequest,
} from "../src/wall-paths.js";
import { createMarks, marksIndex } from "../src/mark-live.js";
import { type CaretLine, commentStart, editorSelection, spanAtCaret, spanInText, spanRange } from "../src/mark-span.js";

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

  it("names the wall from its centreline even though the merged SVG has no such span", () => {
    const wall = wallPaths(PLAN, {}).get(null)!;
    const statement = "wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
    // grid 100 rounds a thickness of 150 up. Just below halfway it rounds down.
    const start = after(PLAN, statement);
    const span = `${start}:${start + statement.length}`;
    const line = { span, d: "M0 0L6000 0L6000 4000L0 4000Z", dots: "M0 0h0M6000 0h0M6000 4000h0M0 4000h0" };
    expect(wall).toEqual([
      {
        ...line,
        thickness: 200,
        body: "M-100 -100L6100 -100L6100 4100L-100 4100L-100 -100ZM100 100L100 3900L5900 3900L5900 100L100 100Z",
      },
    ]);
    expect(wallPaths(PLAN.replace("thickness 150", "thickness 149"), {}).get(null)).toEqual([
      {
        ...line,
        thickness: 100,
        body: "M-50 -50L6050 -50L6050 4050L-50 4050L-50 -50ZM50 3950L5950 3950L5950 50L50 50L50 3950Z",
      },
    ]);
    expect(spans).not.toContain(wall[0].span);
    const all = [...spans, wall[0].span];
    expect(textOf(PLAN, markAt(PLAN, all, after(PLAN, "wall exterior", 3)))).toBe(statement);
    expect(markAt(PLAN, all, after(PLAN, "units mm", 2))).toBeNull();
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

  it("keeps identical walls on different storeys separate", () => {
    expect(r.errors).toEqual([]);
    const pages = wallPaths(LEVELS, {});
    expect([...pages.keys()]).toEqual([1, 2]);
    const first = LEVELS.indexOf("wall exterior");
    const second = LEVELS.lastIndexOf("wall exterior");
    for (const [level, here, away] of [
      [1, first, second],
      [2, second, first],
    ]) {
      const spans = pages.get(level)!.map((w) => w.span);
      expect(spans).toHaveLength(1);
      expect(markAt(LEVELS, spans, here)).toBe(spans[0]);
      expect(markAt(LEVELS, spans, away)).toBeNull();
    }
  });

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
  function drawing(source: string) {
    const files = { "lib/a.arch": 'plan "Kit" { component sofa() { column id=p at (0,0) size 100x100 } }' };
    const result = runCompileJob({
      source,
      files,
      seq: 1,
      theme: "",
      accessible: false,
      paths: false,
      lintProfile: null,
    });
    expect(result.errors).toEqual([]);
    return structuredClone(result);
  }

  it("only for the very text the drawing was drawn from", () => {
    const { hasImports } = drawing(PLAN);
    expect(marksIndex(PLAN, PLAN, hasImports)).toBe(true);
    expect(marksIndex(PLAN, `${PLAN} `, hasImports)).toBe(false); // an edit not drawn yet
    expect(marksIndex(undefined, PLAN, hasImports)).toBe(false); // nothing drawn yet
  });

  it.each([
    'plan "P" {\n  import "lib/a.arch": sofa\n}',
    'plan "P" {\r\n  import "lib/a.arch": *\r\n}',
    'plan "I" { room id=import at (0,0) size 3000x2000 import # kit\r\n "lib/a.arch" as house }',
  ])("requires a storey's own span map for an import in %s", (source) => {
    const { hasImports, localSpans } = drawing(source);
    expect(hasImports).toBe(true);
    expect(marksIndex(source, source, hasImports)).toBe(false);
    expect(marksIndex(source, source, hasImports, localSpans?.get(null))).toBe(true);
  });

  it.each([
    "room id=import at (0,0) size 3000x2000",
    "let import = 3000\n  room id=a at (0,0) size import x 2000",
    'zone import "西" { room id=a at (0,0) size 3000x2000 }',
    'room id=my_import at (0,0) size 3000x2000 label "import \\"x\\" # import" # import "lib/a.arch": sofa',
  ])("keeps local shapes navigable when import is a name or text in %s", (body) => {
    const source = `plan "I" {\n  ${body}\n}`;
    const { hasImports, localSpans } = drawing(source);
    expect(hasImports).toBe(false);
    expect(localSpans).toBeUndefined();
    expect(marksIndex(source, source, hasImports)).toBe(true);
  });
});

describe("spanInText: a span of the drawn text, in the editor's positions", () => {
  it("opens 3D selections in the LF document, counting CRLF before and inside a span", () => {
    const room = "room id=a at (0,0) size 3000x2000";
    const lf = `plan "J" {\n  wall exterior thickness 150 { (0,0) (3000,0) }\n  ${room}\n}`;
    const crlf = lf.replaceAll("\n", "\r\n");
    expect(editorSelection(crlf, [64, 97])).toEqual({ text: lf, span: [62, 95] });
    expect(editorSelection(lf, [62, 95])).toEqual({ text: lf, span: [62, 95] });
    const mixed = "家🏠\r\nwall\r\n{}\r";
    expect(editorSelection(mixed, [5, 13])).toEqual({ text: "家🏠\nwall\n{}\n", span: [4, 11] });
  });

  // A `#z=` link keeps `\r\n`; CodeMirror holds every line break as `\n`.
  const CRLF = PLAN.replace(/\n/g, "\r\n");
  const LF = CRLF.replace(/\r\n?/g, "\n");
  const crlfSpans = spansOf(CRLF);

  it("maps each statement of a CRLF drawing onto the same statement of the editor's LF text", () => {
    for (const stmt of [SOFA, BED, ROOM]) {
      const span = crlfSpans.find((s) => CRLF.slice(...spanRange(s)) === stmt)!;
      expect(span, stmt).toBeDefined();
      const mapped = spanInText(span, CRLF, LF);
      expect(textOf(LF, mapped)).toBe(stmt);
    }
    // The bed is lines down: each `\r\n` before it moves it one unit back.
    const bed = crlfSpans.find((s) => CRLF.slice(...spanRange(s)) === BED)!;
    const crlfsBefore = CRLF.slice(0, spanRange(bed)[0]).split("\r\n").length - 1;
    expect(crlfsBefore).toBeGreaterThan(5);
    expect(spanRange(spanInText(bed, CRLF, LF)!)[0]).toBe(spanRange(bed)[0] - crlfsBefore);
  });

  it("keeps a span of the very text, and a lone `\\r` (one unit either way)", () => {
    expect(spanInText("10:20", PLAN, PLAN)).toBe("10:20");
    expect(spanInText("4:6", "ab\rcd\ref", "ab\ncd\nef")).toBe("4:6");
  });

  it("refuses a text that differs by more than its line endings: never another statement", () => {
    expect(spanInText("10:20", CRLF, `${LF} `)).toBeNull();
    expect(spanInText("10:20", PLAN, PLAN.replace("sofa", "sofas"))).toBeNull();
  });
});

describe("wall statements on the drawing (RM9.692)", () => {
  function paths(body: string) {
    const source = `plan "壁 🏠" { units mm\n  ${body}\n}`;
    expect(compile(source, { annotate: true }).errors).toEqual([]);
    return wallPaths(source, {})
      .get(null)!
      .map(({ span, body, dots, ...wall }) => {
        expect(body).toMatch(/^M.+Z$/);
        expect(dots).toMatch(/^M.+h0$/);
        return { ...wall, statement: textOf(source, span) };
      });
  }

  it("includes every line inside the braces, even a comment or blank line, but no trailing comment", () => {
    const stmt = `wall exterior thickness 120 {
    (0,0) (2000,1000)  # diagonal
    # top

    arc (4000,1000) radius 1000 cw
    (4000,4000) close
  }`;
    const src = `plan "壁 🏠" { units mm\n  ${stmt} # outside\n}`;
    expect(paths(stmt)).toEqual([
      { statement: stmt, d: "M0 0L2000 1000A1000 1000 0 0 1 4000 1000L4000 4000Z", thickness: 120 },
    ]);
    const walls = new Set(
      wallPaths(src, {})
        .get(null)!
        .map((w) => w.span),
    );
    const all = [...spansOf(src), ...walls];
    const pick = (p: number, stale = false) => spanAtCaret(p, lineAt(src, p), all, stale, walls);
    const start = after(src, stmt);
    for (let pos = start - 2; pos <= start + stmt.length; pos++) {
      expect(textOf(src, pick(pos)), `at ${pos}`).toBe(stmt);
      expect(pick(pos, true)).toBeNull();
    }
    expect(pick(after(src, "outside"))).toBeNull();
  });

  it("joins a ring written as two semicircles without an explicit close", () => {
    const statement = "wall exterior thickness 100 { (0,0) arc (2000,0) radius 1000 cw arc (0,0) radius 1000 cw }";
    expect(paths(statement)).toEqual([
      { statement, thickness: 100, d: "M0 0A1000 1000 0 0 1 2000 0A1000 1000 0 0 1 0 0Z" },
    ]);
  });

  it("carries both placed copies and reverses a major arc's sweep only for the mirror", () => {
    const statement = "wall exterior thickness 200 { (0,0) arc (2000,0) radius 2000 cw major }";
    expect(
      paths(`component zig() { ${statement} }
  place zig() as a at (0,0) rotate 90
  place zig() as b at (9000,0) mirror x`),
    ).toEqual([
      { statement, thickness: 200, d: "M0 0A2000 2000 0 1 1 0 2000" },
      { statement, thickness: 200, d: "M9000 0A2000 2000 0 1 0 7000 0" },
    ]);
  });

  it("keeps every loop iteration and the dashed wall in drawing order, without closing open runs", () => {
    const statement = "wall partition thickness 100 { (i*1000, 0) (i*1000, 2000) }";
    const gone = "wall partition thickness 150 status demolish { (0,3000) (3000,3000) }";
    expect(paths(`for i in 0..3 { ${statement} }\n  ${gone}`)).toEqual([
      { statement, thickness: 100, d: "M0 0L0 2000" },
      { statement, thickness: 100, d: "M1000 0L1000 2000" },
      { statement, thickness: 100, d: "M2000 0L2000 2000" },
      { statement: gone, thickness: 150, d: "M0 3000L3000 3000", demolish: true },
    ]);
  });

  it("maps the outer ring, courtyard ring and each partition back to the generator", () => {
    const statement = "walls from rooms exterior 200 partition 100";
    expect(
      paths(`room id=a at (0,0) size 6000x2000 label ""
  room id=b at (0,2000) size 2000x2000 label "同"
  room id=c at (4000,2000) size 2000x2000 label "同"
  room id=d at (0,4000) size 6000x2000
  outdoor id=court patio at (2000,2000) size 2000x2000
  ${statement}`),
    ).toEqual([
      { statement, thickness: 200, d: "M0 0L6000 0L6000 6000L0 6000Z" },
      { statement, thickness: 200, d: "M2000 2000L2000 4000L4000 4000L4000 2000Z" },
      { statement, thickness: 100, d: "M0 2000L2000 2000" },
      { statement, thickness: 100, d: "M4000 2000L6000 2000" },
      { statement, thickness: 100, d: "M0 4000L2000 4000" },
      { statement, thickness: 100, d: "M4000 4000L6000 4000" },
    ]);
  });

  it("does not invent a wall where open between leaves no solid", () => {
    const statement = "walls from rooms exterior 200 partition 100 { open between a and b }";
    expect(
      paths(`room id=a at (0,0) size 4000x3000
  room id=b at (4000,0) size 3000x3000
  ${statement}`),
    ).toEqual([{ statement, thickness: 200, d: "M0 0L7000 0L7000 3000L0 3000Z" }]);
  });

  it("sends only local ranges to the editor and resolves only local paths at a library span collision", async () => {
    await loadLint(new URL("../src/lint-core.ts", import.meta.url).href);
    const statement = "wall exterior thickness 200 { (0,0) (4000,0) }";
    const head = 'plan "Local" { units mm import "kit.arch": box ';
    const kit = 'plan "Kit" { units mm component box() { ';
    const source = `${head}${statement}
      place box() as a at (0,2000)
      place box() as b at (8000,2000) mirror x }`;
    const files = { "kit.arch": `${kit.padEnd(head.length)}${statement} } }` };
    expect(files["kit.arch"].indexOf(statement)).toBe(source.indexOf(statement));
    const req = { seq: 1, theme: "", accessible: false, paths: false, source, files };
    const viewed = runCompileJob({ ...req, lintProfile: null });
    const edited = runCompileJob({ ...req, lintProfile: "" });
    expect(edited.errors).toEqual([]);
    expect(viewed.wallRanges).toBeUndefined();
    expect(edited).not.toHaveProperty("walls");
    expect(structuredClone(edited.wallRanges)).toEqual(new Uint32Array([head.length, head.length + statement.length]));
    expect(edited.svg).toBe(viewed.svg);
    expect(edited.svg).toContain('id="A-WALL"');
    expect(structuredClone(resolvePage({ source, level: null, files }))).toEqual([
      {
        span: `${head.length}:${head.length + statement.length}`,
        thickness: 200,
        d: "M0 0L4000 0",
        body: "M0 -100L4000 -100L4000 100L0 100L0 -100Z",
        dots: "M0 0h0M4000 0h0",
      },
    ]);
  });

  it("sends one range per written wall and returns only the requested storey on demand", async () => {
    await loadLint(new URL("../src/lint-core.ts", import.meta.url).href);
    const loop = "wall partition thickness 100 { (400*i,0) (400*i,500) }";
    const ring = "walls from rooms exterior 200 partition 100";
    const source = `plan "Loop" { units mm
      level 1 { for i in 0..50 { ${loop} } }
      level 2 { room id=main at (0,0) size 3000x2000 ${ring} }
    }`;
    const job = runCompileJob({ seq: 1, theme: "", accessible: false, paths: false, source, lintProfile: "" });
    expect(job.errors).toEqual([]);
    expect(job).not.toHaveProperty("walls");
    const i = source.indexOf(loop);
    const j = source.indexOf(ring);
    expect(job.wallRanges).toEqual(new Uint32Array([i, i + loop.length, j, j + ring.length]));
    const copies = resolvePage({ source, level: 1 });
    expect(copies).toHaveLength(50);
    expect(copies.filter((w) => w.body)).toHaveLength(50);
    expect(copies[10].dots).toBe("M4000 0h0M4000 500h0");
    expect(resolvePage({ source, level: 2 })).toEqual([
      {
        span: `${j}:${j + ring.length}`,
        thickness: 200,
        d: "M0 0L3000 0L3000 2000L0 2000Z",
        body: "M-100 -100L3100 -100L3100 2100L-100 2100L-100 -100ZM100 100L100 1900L2900 1900L2900 100L100 100Z",
        dots: "M0 0h0M3000 0h0M3000 2000h0M0 2000h0",
      },
    ]);
  });

  it("paints one compound body, line and set of dots for all copies outside the sheet", () => {
    const src = `plan "Copies" { units mm
      for i in 0..3 { wall partition thickness 100 { (i*1000,0) (i*1000,2000) } }
      wall exterior thickness 150 { (0,3000) (3000,3000) }
    }`;
    const result = compile(src, { annotate: true, accessible: true });
    expect(result.errors).toEqual([]);
    const { window } = new JSDOM(`<div id="stage">${result.svg}</div><div class="pz-overlay"></div>`);
    vi.stubGlobal("document", window.document);
    vi.stubGlobal("MutationObserver", window.MutationObserver);
    try {
      const stage = document.getElementById("stage")!;
      const before = stage.innerHTML;
      const paint = wallOverlay(stage);
      const walls = wallPaths(src, {}).get(null)!;
      paint(walls, walls[0].span);
      const layer = document.querySelector(".pz-overlay > .pg-wall-mark")!;
      expect(layer.getAttribute("aria-hidden")).toBe("true");
      expect(layer.getAttribute("stroke-linecap")).toBe("butt");
      expect(layer.querySelectorAll("path")).toHaveLength(5);
      expect(layer.querySelector(".pg-wall-body")!.getAttribute("d")).toBe(
        "M-50 0L50 0L50 2000L-50 2000L-50 0ZM1050 0L1050 2000L950 2000L950 0L1050 0ZM1950 0L2050 0L2050 2000L1950 2000L1950 0Z",
      );
      expect(layer.querySelector(".pg-wall-line")!.getAttribute("d")).toBe(
        "M0 0L0 2000M1000 0L1000 2000M2000 0L2000 2000",
      );
      const dots = layer.querySelector(".pg-wall-dots")!;
      expect(dots.getAttribute("stroke-linecap")).toBe("round");
      expect(dots.getAttribute("d")).toBe("M0 0h0M0 2000h0M1000 0h0M1000 2000h0M2000 0h0M2000 2000h0");
      expect(stage.innerHTML).toBe(before);
      paint(walls, null);
      expect(document.querySelector(".pg-wall-mark")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      window.close();
    }
  });

  // Control the lazy import and the worker independently, on the same fake clock.
  function wallSession(upper = false) {
    const stmt = `wall partition thickness 200 status demolish { (0,0) (${upper ? "W" : "4000"},0) }`;
    const source = upper
      ? `plan "Undo" {
  units mm
  let W = 4000
  level 1 { wall partition thickness 200 status demolish { (0,0) (3000,0) } }
  level 2 { ${stmt} }
}`
      : `plan "Change" { units mm\n${stmt}\nroom id=r at (0,0) size 5000x3000 label "客厅"\n}`;
    const result = compile(source, { annotate: true });
    expect(result.errors).toEqual([]);
    const svg = upper ? result.pages!.find((p) => p.level === 2)!.svg : result.svg;
    const { window } = new JSDOM(
      `<div class="pz-viewport"><div class="pz-stage">${svg}</div><div class="pz-overlay"></div></div>`,
    );
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      window.close();
    });
    const requests: WallRequest[] = [];
    let preview: () => void;
    let reply: () => void;
    const workers: HeldWorker[] = [];
    class HeldWorker {
      constructor() {
        workers.push(this);
      }
      onmessage!: (e: { data: WallReply }) => void;
      onerror!: () => void;
      onmessageerror!: () => void;
      postMessage(job: WallRequest) {
        requests.push(job);
        const answer = this.onmessage;
        let sent = false;
        preview = () => {
          sent = true;
          answer({ data: { lines: resolveLines(job) } });
        };
        reply = () => {
          const paths = resolvePage(job, (lines) => {
            if (!sent) answer({ data: { lines: structuredClone(lines) } });
          });
          answer({ data: { bodies: paths.map((w) => w.body!) } });
        };
      }
      terminate = vi.fn();
    }
    vi.stubGlobal("document", window.document);
    vi.stubGlobal("Element", window.Element);
    vi.stubGlobal("Worker", HeldWorker);
    vi.stubGlobal("MutationObserver", window.MutationObserver);
    class QuietObserver {
      observe() {}
    }
    vi.stubGlobal("ResizeObserver", QuietObserver);
    vi.stubGlobal(
      "Path2D",
      class {
        constructor(readonly d: string) {}
      },
    );
    // The fixtures use a horizontal run and one vertical crossing. Test the exact edge independently
    // of the browser's Path2D hit testing, covered in source-mark.spec.ts.
    const g = {
      lineWidth: 0,
      isPointInPath(_path: unknown, x: number, y: number) {
        return x >= 0 && x <= 4000 && Math.abs(y) <= 100;
      },
      isPointInStroke(path: { d: string }, x: number, y: number) {
        if (path.d === "M2000 -2000L2000 2000") return Math.abs(x - 2000) <= this.lineWidth / 2 && Math.abs(y) <= 2000;
        const offset = path.d.endsWith("Z") ? 100 : 0;
        return x >= 0 && x <= 4000 && Math.abs(Math.abs(y) - offset) <= this.lineWidth / 2;
      },
    };
    Object.assign(window.HTMLCanvasElement.prototype, { getContext: () => g });
    Object.assign(document.querySelector("svg")!, { getScreenCTM: () => ({ a: 1 }) });
    const start = source.indexOf(stmt);
    const span = `${start}:${start + stmt.length}`;
    const reveal = vi.fn();
    const onPage = vi.fn(resolveLines);
    const module = { WALL_WORKER_URL, wallPaths, resolvePage: vi.fn(resolvePage), resolveLines: onPage };
    onTestFinished(() => expect(module.resolvePage).not.toHaveBeenCalled());
    const load = vi.fn(async () => module);
    let doc = source;
    let level: number | null = upper ? 2 : null;
    const mark = createMarks(
      {
        drawnSrc: () => doc,
        currentSource: () => doc,
        hasImports: () => false,
        localSpans: () => undefined,
        wallPage: () => ({ level, wallRanges: new Uint32Array([start, start + stmt.length]) }),
      },
      load,
    );
    mark.revealWith(reveal);
    const change = (end: string) => {
      doc = source.replace("4000", end);
      mark.paint(); // edit-mode.ts drops the previous outline on every change.
    };
    const storey = (n: number | null) => {
      level = n;
      mark.paint();
    };
    const point = (y: number) => ({ x: 2000, y }) as DOMPoint;
    const hit = { point: point(0), demolitionPen: 12 };
    return {
      mark,
      reveal,
      source,
      start,
      span,
      point,
      hit,
      change,
      storey,
      requests,
      workers,
      preview: () => preview(),
      reply: () => reply(),
      load,
      module,
      onPage,
    };
  }

  it("retries a missing wall reader on the next explicit pick", async () => {
    const { mark, hit, workers, requests, reveal, span, reply } = wallSession();
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    workers[0].onmessage({ data: "failed" });
    await vi.advanceTimersByTimeAsync(0);
    expect(reveal).not.toHaveBeenCalled();
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(2);
    expect(workers).toHaveLength(1);
    expect(workers[0].terminate).not.toHaveBeenCalled();
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(reveal).toHaveBeenCalledWith(span);
  });

  it("shares one wall worker across edits, cancels stale picks and skips intermediate edits", async () => {
    const { mark, reveal, source, start, span, point, hit, change, requests, workers, preview, reply, onPage } =
      wallSession();
    mark.loadWalls(0, vi.fn());
    mark.loadWalls(start - 1, vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(0);
    mark.pick(hit);
    const refresh = vi.fn();
    mark.loadWalls(start, refresh);
    mark.set(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(1);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(reveal).toHaveBeenCalledWith(span);
    expect(refresh).toHaveBeenCalledOnce();
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
    mark.pick({ ...hit, point: point(106) });
    expect(reveal).toHaveBeenCalledTimes(2);
    expect(requests).toHaveLength(1);
    const paths = resolvePage(requests[0]);
    expect(wallAt(paths, { ...hit, point: point(107) })).toBeNull();
    expect(wallAt(paths, { point: point(0) })).toBeNull();
    change("4050");
    expect(document.querySelector(".pg-wall-mark")).toBeNull();
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(2);
    mark.cancelPick();
    mark.set(null);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(mark.wallSpans()).toEqual(new Set([span]));
    expect(reveal).toHaveBeenCalledTimes(2);
    expect(mark.held()).toBeUndefined();

    // Same source range, moving endpoint. Skip the intermediate edit
    // while the worker is busy and never paint the superseded reply.
    const edit = (end: string) => {
      change(end);
      mark.pick(hit);
    };
    edit("4100");
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(3);
    edit("4200");
    edit("4300");
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(4);
    expect(requests[3].source).toBe(source.replace("4000", "4300"));
    expect(workers).toHaveLength(1);
    expect(workers[0].terminate).not.toHaveBeenCalled();
    expect(reveal).toHaveBeenCalledTimes(2);
    expect(document.querySelector(".pg-wall-mark")).toBeNull();

    preview();
    workers[0].onmessageerror();
    await vi.advanceTimersByTimeAsync(0);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(onPage).not.toHaveBeenCalled();
    expect(document.querySelector(".pg-wall-body")).toBeNull();
    expect(reveal).toHaveBeenCalledTimes(3);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4300 0");
    reply();
    await vi.advanceTimersByTimeAsync(8_000);
    expect(reveal).toHaveBeenCalledTimes(3);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });

  it("keeps the worker's lines and dots at the join deadline, including after undo, without retrying", async () => {
    const { mark, hit, start, span, change, reveal, load, requests, workers, onPage, preview, reply } = wallSession();
    const refresh = vi.fn(() => mark.set(span));
    mark.loadWalls(start, refresh);
    await vi.advanceTimersByTimeAsync(1);
    workers[0].onmessage({ data: "ready" });
    expect(refresh).not.toHaveBeenCalled();
    preview();
    await vi.advanceTimersByTimeAsync(7_998);
    expect(refresh).toHaveBeenCalledOnce();
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
    expect(document.querySelector(".pg-wall-dots")?.getAttribute("d")).toBe("M0 0h0M4000 0h0");
    expect(document.querySelector(".pg-wall-body")).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(refresh).toHaveBeenCalledOnce();
    expect(mark.wallSpans()).toEqual(new Set([span]));
    mark.set(span);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
    expect(document.querySelector(".pg-wall-dots")?.getAttribute("d")).toBe("M0 0h0M4000 0h0");
    expect(document.querySelector(".pg-wall-body")).toBeNull();
    reply(); // A completed join delivered after termination cannot replace the fallback.
    await vi.advanceTimersByTimeAsync(0);
    mark.loadWalls(start, refresh);
    mark.pick(hit);
    expect(reveal).toHaveBeenCalledExactlyOnceWith(span);
    expect(document.querySelector(".pg-wall-body")).toBeNull();
    expect(requests).toHaveLength(1);

    change("4100");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(".pg-wall-body")?.getAttribute("d")).toContain("4100");
    change("4000");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
    expect(document.querySelector(".pg-wall-body")).toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
    expect(requests).toHaveLength(2);
    expect(onPage).not.toHaveBeenCalled();
  });

  it("upgrades the caret preview on the same sheet without a second refresh", async () => {
    const { mark, start, span, preview, reply, reveal } = wallSession();
    const refresh = vi.fn(() => mark.set(span));
    mark.loadWalls(start, refresh);
    await vi.advanceTimersByTimeAsync(0);
    preview();
    expect(refresh).toHaveBeenCalledOnce();
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
    expect(document.querySelector(".pg-wall-body")).toBeNull();
    const spans = mark.wallSpans();
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(mark.wallSpans()).toBe(spans);
    expect(document.querySelector(".pg-wall-body")?.getAttribute("d")).toBe("M0 -100L4000 -100L4000 100L0 100L0 -100Z");
    expect(document.querySelectorAll(".pg-wall-mark")).toHaveLength(1);
    expect(refresh).toHaveBeenCalledOnce();
    expect(reveal).not.toHaveBeenCalled();
  });

  it("previews clicks immediately, cancels stale previews and jumps only once after the join", async () => {
    const { mark, hit, span, preview, reply, reveal } = wallSession();
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    preview();
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
    expect(document.querySelector(".pg-wall-body")).toBeNull();
    expect(reveal).not.toHaveBeenCalled();
    mark.cancelPick();
    expect(document.querySelector(".pg-wall-mark")).toBeNull();
    mark.pick(hit);
    expect(document.querySelector(".pg-wall-line")).not.toBeNull();
    expect(reveal).not.toHaveBeenCalled();
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(".pg-wall-body")).not.toBeNull();
    expect(reveal).toHaveBeenCalledExactlyOnceWith(span);
  });

  it("prefers the thickest hit when only lines exist, preserving order on ties", () => {
    wallSession();
    const source = `plan "Cross" { units mm
      wall partition thickness 100 { (0,0) (4000,0) }
      wall exterior thickness 200 { (2000,-2000) (2000,2000) }
    }`;
    const [thin, thick] = resolveLines({ source, level: null });
    expect(thin.d).toBe("M0 0L4000 0");
    expect(thick.d).toBe("M2000 -2000L2000 2000");
    const at = (x: number) => ({ point: { x, y: 0 } as DOMPoint });
    expect(wallAt([thin, thick], at(2000))).toBe(thick.span);
    expect(wallAt([thick, thin], at(2000))).toBe(thick.span);
    expect(wallAt([thin, thick], at(2100))).toBe(thick.span);
    expect(wallAt([thin, thick], at(2101))).toBe(thin.span);
    expect(wallAt([thin, { ...thick, thickness: 100 }], at(2000))).toBe(thin.span);
    expect(wallAt([{ ...thick, thickness: 100 }, thin], at(2000))).toBe(thick.span);
  });

  it("does not resolve on the page if a worker errored after loading", async () => {
    const { mark, hit, workers, requests, onPage } = wallSession();
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    workers[0].onmessage({ data: "ready" });
    workers[0].onerror();
    await vi.advanceTimersByTimeAsync(0);
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(onPage).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    expect(mark.wallSpans()).toEqual(new Set());
  });

  it("stops wall work at the deadline and keeps room selection on that page", async () => {
    const { mark, reveal, start, span, hit, change, requests, workers, reply, load, onPage } = wallSession();
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(7_999);
    expect(requests).toHaveLength(1);
    expect(workers[0].terminate).not.toHaveBeenCalled();
    mark.loadWalls(start, vi.fn());
    await vi.advanceTimersByTimeAsync(1);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(onPage).not.toHaveBeenCalled();
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(mark.wallSpans()).toEqual(new Set());
    expect(reveal).not.toHaveBeenCalled();
    expect(document.querySelector(".pg-wall-mark")).toBeNull();

    mark.loadWalls(start, vi.fn());
    mark.pick(hit);
    mark.loadWalls(start + 1, vi.fn());
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(load).toHaveBeenCalledOnce();
    expect(requests).toHaveLength(1);
    const room = document.querySelector('[data-arch-id="r"]')!;
    mark.pick(room);
    expect(reveal).toHaveBeenCalledWith(room.getAttribute("data-span"));
    expect(room.classList.contains("pg-mark")).toBe(true);
    mark.set(null);
    mark.pick({ ...hit, room });
    expect(reveal).toHaveBeenCalledTimes(2);
    expect(reveal).toHaveBeenLastCalledWith(room.getAttribute("data-span"));
    expect(load).toHaveBeenCalledOnce();

    change("4400");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(workers).toHaveLength(2);
    expect(requests).toHaveLength(2);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(reveal).toHaveBeenLastCalledWith(span);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4400 0");
  });

  it("remembers the last timed-out job after a one-digit parameter edit and undo upstairs", async () => {
    const { mark, hit, start, change, storey, requests, reply, load, reveal, onPage } = wallSession(true);
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(requests[0].level).toBe(2);
    expect(mark.wallSpans()).toEqual(new Set());

    change("4100");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4100 0");

    change("4000");
    mark.loadWalls(start, vi.fn());
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(mark.wallSpans()).toEqual(new Set());
    expect(load).toHaveBeenCalledTimes(2);
    expect(requests).toHaveLength(2);
    expect(onPage).not.toHaveBeenCalled();
    expect(reveal).toHaveBeenCalledOnce();
    expect(document.querySelector(".pg-wall-mark")).toBeNull();

    // The same text restored on a different storey is a different job.
    change("4100");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    change("4000");
    storey(1);
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests[3].level).toBe(1);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L3000 0");
  });

  it("remembers a timeout with another edit queued even after a second timeout", async () => {
    const { mark, hit, change, load, reply, requests } = wallSession();
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(1);
    change("4100");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(7_999);
    expect(requests).toHaveLength(2);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    change("4000");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);

    change("4200");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(8_000);
    change("4000");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(3);
    expect(load).toHaveBeenCalledTimes(3);
    expect(mark.wallSpans()).toEqual(new Set());
    expect(document.querySelector(".pg-wall-mark")).toBeNull();
  });

  it("keeps the right lines across two timed-out edits and undo, even while another join runs", async () => {
    const { mark, hit, change, load, preview, requests, onPage, workers } = wallSession();
    for (const end of ["4000", "4100"]) {
      change(end);
      mark.pick(hit);
      await vi.advanceTimersByTimeAsync(0);
      preview();
      await vi.advanceTimersByTimeAsync(8_000);
      expect(workers.at(-1)?.terminate).toHaveBeenCalledOnce();
    }
    change("4200");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    for (const end of ["4000", "4100", "4000"]) {
      change(end);
      mark.pick(hit);
      await vi.advanceTimersByTimeAsync(0);
      expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe(`M0 0L${end} 0`);
    }
    expect(workers[2].terminate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(8_000);
    expect(requests).toHaveLength(3);
    expect(load).toHaveBeenCalledTimes(3);
    expect(onPage).not.toHaveBeenCalled();
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
  });

  it("evicts only the oldest of four remembered timeouts", async () => {
    const { mark, hit, change, load, requests, reply } = wallSession();
    for (const end of ["4000", "4100", "4200", "4300", "4400", "4100", "4200", "4300", "4400"]) {
      change(end);
      mark.pick(hit);
      await vi.advanceTimersByTimeAsync(8_000);
      expect(mark.wallSpans()).toEqual(new Set());
    }
    expect(load).toHaveBeenCalledTimes(5);
    change("4000");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(6);
    expect(requests[5].source).toBe(requests[0].source);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
  });

  it("releases a stalled import at eight seconds and ignores it after a newer request starts", async () => {
    const { mark, start, span, hit, change, requests, workers, reply, load, module, onPage } = wallSession();
    let release!: () => void;
    load.mockImplementationOnce(
      () =>
        new Promise((done) => {
          release = () => done(module);
        }),
    );
    mark.loadWalls(start, vi.fn());
    await vi.advanceTimersByTimeAsync(8_000);
    expect(mark.wallSpans()).toEqual(new Set());
    mark.pick(hit);
    mark.loadWalls(start, vi.fn());
    expect(load).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(0);

    change("4500");
    const refresh = vi.fn();
    mark.loadWalls(start, refresh);
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    expect(requests).toHaveLength(1);
    expect(requests[0].source).toContain("(4500,0)");
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(1);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    expect(mark.wallSpans()).toEqual(new Set([span]));
    expect(refresh).toHaveBeenCalledOnce();
    expect(onPage).not.toHaveBeenCalled();
  });

  it("charges a slow import against the worker's deadline and drains only the latest edit", async () => {
    const { mark, hit, load, module, change, workers, requests, onPage, span } = wallSession();
    load.mockImplementationOnce(() => new Promise((done) => setTimeout(() => done(module), 6_000)));
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(7_999);
    expect(workers[0].terminate).not.toHaveBeenCalled();
    change("4600");
    mark.pick(hit);
    change("4700");
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(1);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(requests).toHaveLength(2);
    expect(requests[1].source).toContain("(4700,0)");
    expect(onPage).not.toHaveBeenCalled();
    workers[1].onerror();
    await vi.advanceTimersByTimeAsync(0);
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    expect(onPage).toHaveBeenCalledExactlyOnceWith(requests[1]);
    expect(mark.wallSpans()).toEqual(new Set([span]));
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4700 0");
  });

  it("runs a queued storey after a deadline, then restores each storey's own timeout", async () => {
    const { mark, hit, storey, requests, load, preview, workers, onPage } = wallSession(true);
    storey(1);
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(1);
    storey(2);
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(7_999);
    expect(requests.map((job) => job.level)).toEqual([1, 2]);
    expect(mark.wallSpans()).toBeUndefined();
    preview();
    await vi.advanceTimersByTimeAsync(8_000);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
    for (const level of [1, 2, 1]) {
      storey(level);
      mark.pick(hit);
      await vi.advanceTimersByTimeAsync(0);
      expect(mark.wallSpans()?.size).toBe(level === 1 ? 0 : 1);
      expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe(level === 1 ? undefined : "M0 0L4000 0");
    }
    expect(load).toHaveBeenCalledTimes(2);
    expect(requests).toHaveLength(2);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(workers[1].terminate).toHaveBeenCalledOnce();
    expect(onPage).not.toHaveBeenCalled();
  });

  it("restores different timed-out lines when switching from storey one to two and back", async () => {
    const { mark, hit, storey, requests, preview } = wallSession(true);
    for (const level of [1, 2]) {
      storey(level);
      mark.pick(hit);
      await vi.advanceTimersByTimeAsync(0);
      preview();
      await vi.advanceTimersByTimeAsync(8_000);
    }
    for (const level of [1, 2, 1]) {
      storey(level);
      mark.pick(hit);
      await vi.advanceTimersByTimeAsync(0);
      const end = level === 1 ? 3000 : 4000;
      expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe(`M0 0L${end} 0`);
      expect(document.querySelector(".pg-wall-dots")?.getAttribute("d")).toBe(`M0 0h0M${end} 0h0`);
    }
    expect(requests.map((job) => job.level)).toEqual([1, 2]);
  });

  it("distinguishes library maps for the same timed-out source and storey", async () => {
    const { mark, hit, requests, preview } = wallSession();
    const files = vi.spyOn(await import("../src/libs.js"), "libFilesNow");
    onTestFinished(() => {
      files.mockRestore();
    });
    const first = { "lib/a.arch": "// first" };
    const second = { "lib/a.arch": "// second" };
    files.mockReturnValue(first);
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    preview();
    await vi.advanceTimersByTimeAsync(8_000);
    files.mockReturnValue(second);
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(mark.wallSpans()).toEqual(new Set());
    files.mockReturnValue(first);
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests.map((job) => job.files)).toEqual([first, second]);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
  });

  it("uses the page resolver when the worker cannot start", async () => {
    const { mark, hit, span, reveal, onPage } = wallSession();
    vi.stubGlobal("Worker", undefined);
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(onPage).toHaveBeenCalledOnce();
    expect(onPage.mock.results[0].value[0]).not.toHaveProperty("body");
    expect(document.querySelector(".pg-wall-body")).toBeNull();
    expect(reveal).toHaveBeenCalledExactlyOnceWith(span);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
  });

  it("retries a rejected module load on the next click, never on caret movement", async () => {
    const { mark, hit, start, load, workers, span, reply, reveal, onPage } = wallSession();
    load.mockRejectedValueOnce(new Error("offline"));
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    mark.loadWalls(start, vi.fn());
    mark.loadWalls(start + 1, vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(0);
    expect(mark.wallSpans()).toEqual(new Set());
    expect(reveal).not.toHaveBeenCalled();
    mark.pick(hit);
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    expect(workers).toHaveLength(1);
    reply();
    await vi.advanceTimersByTimeAsync(0);
    workers[0].onmessageerror(); // An error after a successful reply cannot change the result.
    await vi.advanceTimersByTimeAsync(8_000);
    expect(workers[0].terminate).not.toHaveBeenCalled();
    expect(onPage).not.toHaveBeenCalled();
    expect(reveal).toHaveBeenCalledExactlyOnceWith(span);
    expect(document.querySelector(".pg-wall-line")?.getAttribute("d")).toBe("M0 0L4000 0");
  });

  it("leaves both compiler SVGs and default facts byte-identical", () => {
    const read = () => [
      compile(PLAN, { noCache: true }).svg,
      compile(PLAN, { noCache: true, annotate: true, accessible: true }).svg,
      JSON.stringify(facts(PLAN)),
    ];
    const before = read();
    expect(before[0]).toContain('id="A-WALL"');
    expect(before[1]).toContain('role="button"');
    expect(wallPaths(PLAN, {}).get(null)).toHaveLength(1);
    expect(read()).toEqual(before);
  });
});
