/**
 * RM9.925 — a refusal, a note or a comparison that quotes a long text quotes whole letters: the topic list, the
 * refactoring report, the CLI's echoes and a roof's wall name. A name in a source is ASCII (`src/lexer.ts`), so
 * the compiler's own quotes of an id could never end inside a letter; the last tests pin that, and their text.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { displayName } from "../src/cli/io.js";
import { compile } from "../src/index.js";
import { lex } from "../src/lexer.js";
import { openPlan3dToArch } from "../src/import/openplan3d.js";
import { firstDifference } from "../src/refactor.js";
import { shortWallId } from "../src/roof-ring.js";
import { lookupReference } from "../src/spec-reference.js";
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
