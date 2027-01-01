/**
 * RM9.925 — a refusal, a note or a comparison that quotes a long text quotes whole letters: the topic list, the
 * refactoring report, the CLI's echoes and a roof's wall name. A name in a source is ASCII (`src/lexer.ts`), so
 * the compiler's own quotes of an id could never end inside a letter; the last tests pin that, and their text.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { displayName, showImportPath } from "../src/cli/io.js";
import { compile, formatDiagnostic } from "../src/index.js";
import { lex } from "../src/lexer.js";
import { openPlan3dToArch } from "../src/import/openplan3d.js";
import { firstDifference, svgDifference } from "../src/refactor.js";
import { shortWallId } from "../src/roof-ring.js";
import { lookupReference } from "../src/spec-reference.js";
import { dropLast } from "../src/text-cuts.js";
import { clusterCut, cutBack } from "../src/text-metrics.js";
import { runArch } from "./helpers/cli.js";
import { CUT_GLYPHS, cutRows } from "./tables/cut-glyphs.js";

const units = (s: string) => s.split("");
const GLYPHS = [...CUT_GLYPHS, ["a plain emoji", "😀"], ["a rare Chinese character", "𠮷"]] as const;

describe.each(GLYPHS)("%s stays whole", (_, glyph) => {
  it("in an unknown topic", () => {
    const at = (text: string) => {
      const r = lookupReference("", [text], "archlang spec");
      return r.ok || r.reason !== "unknown" ? undefined : r.unknown![0]!.topic;
    };
    const max = at("x".repeat(500))!.length - 1;
    expect(max).toBeGreaterThan(20);
    for (const { text, kept } of cutRows(glyph, max, units)) expect(at(text)).toBe(`${kept}…`);
    const fits = "x".repeat(max - glyph.length) + glyph;
    expect(at(fits)).toBe(fits);
  });

  it("in a refactoring's two values", () => {
    // The opening quote is one of the 117 characters kept.
    for (const { text, kept } of cutRows(glyph, 116, units))
      expect(firstDifference({ label: text }, { label: "B" })).toMatchObject({ before: `"${kept}...`, after: '"B"' });
  });

  it("at both ends of the drawn text about a difference", () => {
    for (let gap = 25; gap < 60; gap++) {
      const x = "x".repeat(gap);
      const text = (at: string) => `<text>${"y".repeat(90)}${glyph}${x}${at}${x}${glyph}${"y".repeat(90)}</text>`;
      const d = svgDifference(text("A"), text("B"), 0);
      for (const [shown, at] of [
        [d.before, "A"],
        [d.after, "B"],
      ] as const) {
        expect(shown).toContain(`xx${at}xx`);
        expect(shown.split(glyph).join("")).toMatch(/^y*x+[AB]x+y*$/);
      }
    }
    const shown = svgDifference(`a${glyph}`, `b${glyph}`, 0);
    expect([shown.before, shown.after]).toEqual([`a${glyph}`, `b${glyph}`]);
  });

  it("at both ends of a long line under a diagnostic", () => {
    for (let gap = 170; gap < 215; gap++) {
      const pad = "x".repeat(gap);
      const line = `"${"y".repeat(300)}${glyph}${pad}@${pad}${glyph}${"y".repeat(300)}" expect W_A reason "r"`;
      const at = line.indexOf("@");
      const out = formatDiagnostic(line, { severity: "error", message: "m", span: { start: at, end: at + 1 } });
      const [, text, carets] = /\n1 \| (.*)\n {2}\| (.*)/.exec(out)!;
      expect(text!.split(glyph).join("")).toMatch(/^…y*x+@x+y*…$/);
      expect(text![carets!.indexOf("^")]).toBe("@");
    }
  });

  it("when the last one typed is deleted", () => {
    for (const before of ["", "ab ", glyph]) expect(dropLast(before + glyph)).toBe(before);
    expect(dropLast("")).toBe("");
  });

  it("at a cut deep in a text, where a cut read from the start falls", () => {
    // One kind of letter on its own, so no run of flags is longer than the text read back.
    const text = `${"x".repeat(900)}${glyph.repeat(12)}é ${glyph}厅${"z".repeat(50)}`;
    for (let at = 850; at <= text.length + 2; at++) expect(cutBack(text, at), `${at}`).toBe(clusterCut(text, at));
  });

  it("in the CLI's echo of a word and in a wall's short name", async () => {
    for (const { text, kept } of cutRows(glyph, 80, units)) expect(displayName(text)).toBe(`${kept}…`);
    for (const { text, kept } of cutRows(glyph, 69, units)) expect(shortWallId(text)).toBe(`${kept}…`);
    const { stderr } = await runArch([`${"x".repeat(79)}${glyph}${"y".repeat(40)}`]);
    expect(stderr).toContain(`"${"x".repeat(79)}…"`);
  });

  it("at both cuts of a long import path", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rm9925-"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(join(dir, "out"));
    const part = `${glyph.repeat(Math.ceil(60 / glyph.length))}`;
    for (const shift of ["", "x", "xx", "xxx"]) {
      const folders = `${shift}${part}/${shift}${part}/${shift}${part}`;
      const path = `${folders}/lib.arch`;
      expect(path.length).toBeGreaterThan(160);
      mkdirSync(join(dir, folders), { recursive: true });
      writeFileSync(join(dir, path), 'plan "L" { component c() { column at (0,0) size 300x300 } }\n');
      writeFileSync(join(dir, "a.arch"), `plan "P" {\n  import "${path}": c\n  c()\n}\n`);
      const { stdout, stderr } = await runArch(["repair", join(dir, "a.arch"), "-o", join(dir, "out", "b.arch")]);
      const quoted = /For import "([^"]*)"/.exec(stdout + stderr)?.[1];
      expect(quoted, stdout + stderr).toBeDefined();
      const [head, tail] = quoted!.split("…");
      expect([head, tail]).toEqual([path.slice(0, head!.length), path.slice(-tail!.length)]);
      expect(tail!.length).toBeGreaterThanOrEqual(80);
      // Whole copies of the glyph on each side of the cut.
      const end = head!.slice(head!.lastIndexOf("/") + 1).replace(/^x*/, "");
      expect(end.split(glyph).join("")).toBe("");
      expect(tail!.slice(0, tail!.indexOf("/")).replace(/^x*/, "").split(glyph).join("")).toBe("");
    }
  });
});

it("a path whose two cuts fall in one letter is shown whole", () => {
  const path = `${"x".repeat(75)}👩‍👩‍👧‍👦${"y".repeat(75)}`;
  expect(path.length).toBe(161);
  expect(showImportPath(path)).toBe(path);
  const plain = `${"x".repeat(80)}-${"y".repeat(80)}`;
  expect(showImportPath(plain)).toBe(`${"x".repeat(80)}…${"y".repeat(80)}`);
  expect(showImportPath("a\n".repeat(20))).toBe("a?".repeat(20));
});

it("plain text about a difference is cut where it was", () => {
  const was = `${"a".repeat(100)}A${"b".repeat(100)}`;
  const now = was.replace("A", "B");
  expect(svgDifference(was, now, 1)).toEqual({
    surface: "svg",
    path: "page 2, character 100",
    before: was.slice(70, 130),
    after: now.slice(70, 130),
  });
});

it("an id cannot hold any of them, so the compiler's quotes of an id are as they were", () => {
  for (const [, glyph] of GLYPHS)
    for (const t of lex(`x${glyph}x`).tokens) if (t.type === "ident") expect(t.value).toMatch(/^[A-Za-z_]\w*$/);
  const message = (body: string) => compile(`plan "P" {\n${body}\n}`).diagnostics.map((d) => d.message);
  const p = (n: number) => "p".repeat(n);
  expect(message(`component c(${p(48)}, ${p(48)}) { }`)).toContain(
    `Parameter "${p(48)}" is already defined in the same list`,
  );
  expect(message(`component c(${p(49)}, ${p(49)}) { }`)).toContain(
    `Parameter "${p(48)}…" is already defined in the same list`,
  );
  expect([72, 73].map((n) => shortWallId(p(n)))).toEqual([p(72), `${p(69)}…`]);
  const area = (n: number) =>
    compile(`plan "P" { let ${p(n)} = 50\nroom at (0,0) size ${p(n)}*${p(n)} x 3000 }`).diagnostics.map(
      (d) => d.message,
    );
  expect(area(40).join("\n")).toContain(`\`${p(40)}*${p(40)}\``);
  expect(area(41).join("\n")).toContain(`\`${p(40)}…*${p(40)}…\``);
});

it("an imported OpenPlan3D id is ASCII before it is cut", () => {
  const wall = (id: string, x1: number, y1: number, x2: number, y2: number) => ({
    id,
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    thickness: 15,
    height: 280,
    color: "#fff",
  });
  const walls = [
    wall("😀".repeat(40), 0, 0, 400, 0),
    wall("é𠮷".repeat(30), 400, 0, 400, 300),
    wall("c", 400, 300, 0, 300),
    wall("d", 0, 300, 0, 0),
  ];
  const floor = { id: "f", name: "F", level: 0, walls, doors: [], windows: [], furniture: [], rooms: [] };
  const r = openPlan3dToArch({ id: "p", name: "P", floors: [floor], activeFloorId: "f" });
  const ids = [...(r.source ?? "").matchAll(/\bid=(\w+)/g)].map((m) => m[1]!);
  expect(ids.length, JSON.stringify(r).slice(0, 400)).toBeGreaterThan(3);
  for (const id of ids) expect(id.length).toBeLessThan(70);
});
