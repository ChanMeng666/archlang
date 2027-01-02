/** A source that opens with a byte-order mark compiles as the same source without it, each span one more (card RM9.168). */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applyFixes,
  compile,
  describe as describePlan,
  diagnosticToJson,
  format,
  formatDiagnostic,
  lint,
  offsetToLineCol,
} from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { runArch } from "./helpers/cli.js";
import { sha256 } from "./helpers/digest.js";

/**
 * Owner ruling 2026-12-16: `compile()` accepts a leading U+FEFF and reads past it, as the CLI's
 * `source_hash` already hashes the file's bytes with it. The lexer starts after the mark
 * (`BOM`, `src/lexer.ts`), so every public entry that parses agrees, and nothing shifts the offsets
 * back: a span after the mark is one UTF-16 unit more than in the plain source, so it still indexes
 * the string the caller holds (a fix spliced by span keeps the mark at offset 0). `offsetToLineCol`
 * and the framed excerpt leave the mark out of line 1, so `line`/`col` are the plain source's.
 * A U+FEFF anywhere else is still an unexpected character.
 */

const BOM = "\uFEFF";
const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string): string => readFileSync(join(REPO, p), "utf8");

/** `v` with every span measured in the compiled source (no `file`) moved back by the mark's one unit. */
function unshift(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(unshift);
  if (v === null || typeof v !== "object") return v;
  const o = v as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o)) {
    const s = x as { start?: unknown; end?: unknown } | null | undefined;
    if (k === "span" && s && typeof s.start === "number" && typeof s.end === "number" && o.file === undefined)
      out[k] = { ...s, start: s.start - 1, end: s.end - 1 };
    else if (k === "expectedAt" && typeof x === "number") out[k] = x - 1;
    else out[k] = unshift(x);
  }
  return out;
}

/** {@link unshift} for the JSON projection, which writes a span as `[start, end]`. */
function backJson(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(backJson);
  if (v === null || typeof v !== "object") return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (k === "span" && Array.isArray(x)) out[k] = (x as number[]).map((n) => n - 1);
    else if (k === "expectedAt" && typeof x === "number") out[k] = x - 1;
    else out[k] = backJson(x);
  }
  return out;
}

// A door off its wall and a sofa through it: `fix`, `finish`, `fmt` and `repair` each rewrite it.
const OFF_WALL = `plan "P" {
  units mm
  grid 50
  wall id=w1 exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r at (0,0)   size 5000x4000 label "Room"
  door id=d at (2500,9000) width 900 wall exterior
  furniture sofa at (-100,1000) size 1800x800
}
`;

// Three runs `reroll --write` folds into loops.
const FLAT_ROW = format(`plan "Row" {
  units mm
  grid 50
  north up
  wall exterior thickness 200 { (0,0) (4000,0) (4000,5000) (0,5000) close }
  wall exterior thickness 200 { (4000,0) (8000,0) (8000,5000) (4000,5000) close }
  wall exterior thickness 200 { (8000,0) (12000,0) (12000,5000) (8000,5000) close }
  room at (0,0) size 4000x5000 label "Studio"
  room at (4000,0) size 4000x5000 label "Studio"
  room at (8000,0) size 4000x5000 label "Studio"
  door at (2000,5000) width 900 wall exterior hinge left
  door at (6000,5000) width 900 wall exterior hinge left
  door at (10000,5000) width 900 wall exterior hinge left
}`);

// Storeys (pages), imports (a world; diagnostics that carry `file`), warnings with fixes and related spans.
const CORPUS = [
  "examples/studio.arch",
  "examples/two-storey.arch",
  "examples/imports.arch",
  "test/fixtures/zones-wings.arch",
];

describe("compile(), describe() and lint() read past a leading byte-order mark", () => {
  for (const path of CORPUS) {
    it(`${path}: the same SVG pages, describe(), lint() and diagnostics, each span one more`, () => {
      const world = makeNodeWorld(join(REPO, dirname(path)), REPO);
      const plain = read(path);
      const marked = BOM + plain;
      const a = compile(plain, { noCache: true, world });
      const b = compile(marked, { noCache: true, world });
      expect(a.svg).not.toBe("");
      expect(b.svg).toBe(a.svg);
      expect(b.pages?.map((p) => p.svg)).toEqual(a.pages?.map((p) => p.svg));
      expect(unshift(b.diagnostics)).toEqual(a.diagnostics);
      expect(unshift(describePlan(marked, { world }))).toEqual(describePlan(plain, { world }));
      expect(unshift(lint(marked, { world }))).toEqual(lint(plain, { world }));
    });
  }

  it("an imported module that opens with the mark: the same drawing, a span into the module one more", () => {
    const LIB = `plan "lib" {\n  component offwall(x, y) {\n    door at (x, y) width 900\n  }\n}\n`;
    const MAIN = `plan "M" {\n  import "lib.arch": offwall\n  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }\n  room at (0,0) size 5000x4000 label "Room"\n  offwall(2500, 2000)\n}\n`;
    const dir = mkdtempSync(join(tmpdir(), "arch-bom-lib-"));
    try {
      const run = (mark: string) => {
        writeFileSync(join(dir, "lib.arch"), mark + LIB);
        const world = makeNodeWorld(dir, dir);
        return { c: compile(MAIN, { noCache: true, world }), l: lint(MAIN, { world }) };
      };
      const a = run("");
      const b = run(BOM);
      expect(a.c.svg).not.toBe("");
      expect(b.c.svg).toBe(a.c.svg);
      expect(b.l).toEqual(a.l);
      // The one diagnostic (the door off its wall) is measured in the module, so every span in it is.
      expect(a.c.diagnostics.map((d) => [d.code, d.file])).toEqual([["W_DOOR_OFF_WALL", "lib.arch"]]);
      const [p, m] = [a.c.diagnostics[0]!, b.c.diagnostics[0]!];
      expect(LIB.slice(p.span!.start, p.span!.end)).toBe("door at (x, y) width 900");
      expect((BOM + LIB).slice(m.span!.start, m.span!.end)).toBe("door at (x, y) width 900");
      const all = (v: unknown): unknown =>
        JSON.parse(JSON.stringify(v), (k, x) => (k === "span" ? { start: x.start - 1, end: x.end - 1 } : x));
      expect(all(b.c.diagnostics)).toEqual(JSON.parse(JSON.stringify(a.c.diagnostics)));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a diagnostic's span indexes the caller's string; line, col and the excerpt are the plain source's", () => {
    const plain = 'plan "x" { roomz }\n';
    const marked = BOM + plain;
    const [p] = compile(plain, { noCache: true }).diagnostics.filter((d) => d.code === "E_PARSE");
    const [m] = compile(marked, { noCache: true }).diagnostics.filter((d) => d.code === "E_PARSE");
    expect(p!.span).toEqual({ start: 11, end: 16 });
    expect(m!.span).toEqual({ start: 12, end: 17 });
    expect(marked.slice(m!.span!.start, m!.span!.end)).toBe("roomz");
    expect(m!.message).toBe(p!.message);
    expect(offsetToLineCol(marked, m!.span!.start)).toEqual({ line: 1, col: 12 });
    expect(offsetToLineCol(plain, p!.span!.start)).toEqual({ line: 1, col: 12 });
    // Offset 0 is the mark itself; line 2 counts no mark.
    expect(offsetToLineCol(marked, 0)).toEqual({ line: 1, col: 1 });
    expect(offsetToLineCol(`${BOM}a\nbc`, 4)).toEqual({ line: 2, col: 2 });
    expect(formatDiagnostic(marked, m!)).toBe(formatDiagnostic(plain, p!));
    const mj = diagnosticToJson(marked, m!);
    const pj = diagnosticToJson(plain, p!);
    expect([mj.line, mj.col, mj.span, pj.span]).toEqual([1, 12, [12, 17], [11, 16]]);
    expect(backJson(mj)).toEqual(pj);
  });

  it("a fix spliced by span keeps the mark at offset 0 and writes the plain source's fix after it", () => {
    const plain = read("test/fixtures/zones-wings.arch");
    const fixes = (src: string) => compile(src, { noCache: true }).diagnostics.flatMap((d) => d.fixes ?? []);
    // Its doors name no wall, so their edits wait for review (RM9.915).
    const unsafe = { maxApplicability: "maybe-incorrect" } as const;
    const fromPlain = applyFixes(plain, fixes(plain), unsafe);
    const fromMarked = applyFixes(BOM + plain, fixes(BOM + plain), unsafe);
    expect(fromPlain.applied.length).toBeGreaterThan(0);
    expect(fromMarked.applied.length).toBe(fromPlain.applied.length);
    expect(fromMarked.output).toBe(BOM + fromPlain.output);
  });

  it("format() keeps the mark where it was and adds none", () => {
    const plain = read("test/fixtures/zones-wings.arch");
    expect(format(BOM + plain)).toBe(BOM + format(plain));
    expect(format(format(BOM + plain))).toBe(format(BOM + plain));
    expect(format(plain).startsWith(BOM)).toBe(false);
  });

  it("a U+FEFF anywhere else is still an unexpected character", () => {
    for (const src of [`${BOM}${BOM}plan "x" {}\n`, `plan "x" {\n${BOM}}\n`, ` ${BOM}plan "x" {}\n`]) {
      const parse = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "E_PARSE");
      expect(parse.length, JSON.stringify(src)).toBeGreaterThan(0);
      expect(parse[0]!.message).toMatch(/Unexpected character/);
    }
    // A mark opening a `{…}` interpolation is inside the source, not in front of it.
    const room = (a: string) => `plan "x" {\n  let a = 1\n  room at (0,0) size 3000x3000 label "R{${a}}"\n}\n`;
    expect(compile(room("a"), { noCache: true }).errors).toEqual([]);
    const interp = compile(room(`${BOM}a`), { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    expect(interp.map((d) => d.code)).toEqual(["E_PARSE"]);
    expect(interp[0]!.message).toMatch(/Unexpected character/);
  });
});

describe("the CLI: the same answer for a file with and without the mark; the hash is the file's own bytes", () => {
  let dir: string;
  const plainBytes = Buffer.from(read("test/fixtures/zones-wings.arch"), "utf8");
  const markedBytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), plainBytes]);
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "arch-bom-"));
    writeFileSync(join(dir, "plain.arch"), plainBytes);
    writeFileSync(join(dir, "marked.arch"), markedBytes);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const run = (args: string[]) => runArch(args, { cwd: dir });

  it("compile --json: the same exit, line and col; the same SVG written with -o", async () => {
    const [p, m] = [await run(["compile", "plain.arch", "--json"]), await run(["compile", "marked.arch", "--json"])];
    expect(m.status).toBe(p.status);
    const pd = (JSON.parse(p.stdout) as { diagnostics: unknown[] }).diagnostics;
    const md = (JSON.parse(m.stdout) as { diagnostics: unknown[] }).diagnostics;
    expect(pd.length).toBeGreaterThan(0);
    expect(backJson(md)).toEqual(pd);
    expect(md).not.toEqual(pd);
    await run(["compile", "plain.arch", "-o", "plain.svg"]);
    await run(["compile", "marked.arch", "-o", "marked.svg"]);
    expect(readFileSync(join(dir, "marked.svg"), "utf8")).toBe(readFileSync(join(dir, "plain.svg"), "utf8"));
  });

  it("every writer: source_hash is the bytes read, and the file keeps its mark with the plain file's rewrite after it", async () => {
    // Each input is one the writer really rewrites (as in test/cli-expected-hash.test.ts).
    const cases: Array<[string, string, (f: string) => string[]]> = [
      ["fix", OFF_WALL, (f) => ["fix", f, "--json"]],
      ["finish", OFF_WALL, (f) => ["finish", f, "--json"]],
      ["fmt --write", OFF_WALL, (f) => ["fmt", f, "--write", "--json"]],
      ["repair -o", OFF_WALL, (f) => ["repair", f, "-o", f]],
      ["reroll --write", FLAT_ROW, (f) => ["reroll", f, "--write", "--json"]],
    ];
    const MARK = Buffer.from([0xef, 0xbb, 0xbf]);
    for (const [name, text, argv] of cases) {
      const bytes = Buffer.from(text, "utf8");
      writeFileSync(join(dir, "plain.arch"), bytes);
      writeFileSync(join(dir, "marked.arch"), Buffer.concat([MARK, bytes]));
      const p = await run(argv("plain.arch"));
      const m = await run(argv("marked.arch"));
      expect([p.status, m.status], `${name}: ${m.stderr}`).toEqual([0, 0]);
      if (name !== "repair -o") {
        expect(JSON.parse(p.stdout).source_hash, name).toBe(sha256(bytes));
        expect(JSON.parse(m.stdout).source_hash, name).toBe(sha256(Buffer.concat([MARK, bytes])));
      }
      const wroteP = readFileSync(join(dir, "plain.arch"));
      const wroteM = readFileSync(join(dir, "marked.arch"));
      expect(wroteP.equals(bytes), `${name} rewrote the plain file`).toBe(false);
      expect(wroteP.subarray(0, 3).equals(MARK), name).toBe(false);
      expect(wroteM.equals(Buffer.concat([MARK, wroteP])), name).toBe(true);
    }
  });

  it("--expected-hash takes the marked file's own hash and refuses the plain one", async () => {
    const ok = await run(["fmt", "marked.arch", "--write", "--expected-hash", sha256(markedBytes), "--json"]);
    expect(ok.status).toBe(0);
    const stale = await run(["fmt", "marked.arch", "--write", "--expected-hash", sha256(plainBytes), "--json"]);
    expect(stale.status).toBe(4);
    expect(JSON.parse(stale.stdout).code).toBe("E_STALE_SOURCE");
  });
});
