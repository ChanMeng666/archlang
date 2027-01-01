/**
 * RM9.930: a did-you-mean is machine-applicable (the editor's preferred fix, and the one `archlang fix`
 * applies) only when the source with that edit alone has lost the error and gained none, and never when
 * the word would set something for the whole plan. A word list chose the word; only the compiler knows
 * whether the statement takes it.
 */
import { describe, expect, it } from "vitest";
import { applyFixes, codeActions, compile } from "../src/index.js";
import type { Diagnostic } from "../src/index.js";
import { KEYWORDS, STATEMENT_STARTS } from "../src/grammar/tokens.js";
import { runArch } from "./helpers/cli.js";

const errors = (src: string): Diagnostic[] =>
  compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
const codes = (src: string) => errors(src).map((d) => d.code);

/** The eight turns and mirrors of a point, on a 20 m square. */
const TURNS: [name: string, map: (x: number, y: number) => [number, number]][] = [
  ["as drawn", (x, y) => [x, y]],
  ["turned 90°", (x, y) => [20000 - y, x]],
  ["turned 180°", (x, y) => [20000 - x, 20000 - y]],
  ["turned 270°", (x, y) => [y, 20000 - x]],
  ["mirrored left to right", (x, y) => [20000 - x, y]],
  ["mirrored top to bottom", (x, y) => [x, 20000 - y]],
  ["mirrored on one diagonal", (x, y) => [y, x]],
  ["mirrored on the other", (x, y) => [20000 - y, 20000 - x]],
];
const CORNERS: [number, number][] = [
  [0, 0],
  [6000, 0],
  [6000, 6000],
  [0, 6000],
];
/** A closed wall, its points turned by `map` and written in either direction, then `lines`. */
const plan = (lines: string[], map = TURNS[0]![1], backwards = false): string => {
  const at = CORNERS.map(([x, y]) => `(${map(x, y).join(",")})`);
  return [
    'plan "P" {',
    `wall id=w1 exterior thickness 200 { ${(backwards ? at.reverse() : at).join(" ")} close }`,
    ...lines,
    "}",
  ].join("\n");
};

/** The preferred action over the whole source, and the source with it applied. */
function preferred(src: string): { word: string; out: string } | undefined {
  const a = codeActions(src, { start: 0, end: src.length }).find((x) => x.isPreferred);
  if (!a) return undefined;
  const { span, newText } = a.edits[0]!;
  return { word: newText, out: src.slice(0, span.start) + newText + src.slice(span.end) };
}
const spelling = (src: string) =>
  errors(src)
    .flatMap((d) => d.fixes ?? [])
    .filter((f) => f.fixId === "spelling")
    .map((f) => [f.applicability, f.edits[0]!.newText]);

/** The plan's own settings: everything of its syntax tree but the body and the places. */
const settings = (src: string): string => {
  const { body: _body, ...rest } = compile(src, { noCache: true }).ast!;
  return JSON.stringify(Object.entries(rest).filter(([k]) => !/span|comments/i.test(k)));
};

const MI = "maybe-incorrect";
const MA = "machine-applicable";
const DOOR = "door on w1 at 2000 from start width 900";

describe("a fix that would set something for the whole plan is a suggestion", () => {
  for (const [name, map] of TURNS)
    for (const backwards of [false, true])
      it(`\`heights\` after a door, a window and an opening: ${name}${backwards ? ", wall written backwards" : ""}`, () => {
        for (const kind of ["door", "window", "opening"]) {
          const src = plan([`${kind} on w1 at 2000 from start width 900 heights 2100`], map, backwards);
          expect(codes(src)).toEqual(["E_PARSE"]);
          expect(spelling(src)).toEqual([[MI, "height"]]);
          expect(preferred(src)).toBeUndefined();
          expect(applyFixes(src, errors(src)[0]!.fixes!).output).toBe(src);
        }
      });

  it("neither on a line of its own, nor for any other setting", () => {
    for (const line of ["heigth 2100", "grids 50", "nroth up", "untis mm", "thme blueprint", "schedul rooms"]) {
      const src = plan([DOOR, line]);
      expect([line, spelling(src).map(([tier]) => tier)]).toEqual([line, [MI]]);
    }
  });

  it("but a word of a clause's own closed list keeps its fix", () => {
    const rooms = ["room id=a at (0,0) size 3000x6000", "room id=b at (3000,0) size 3000x6000"];
    expect(spelling(plan([...rooms, "keep equal widthh a b"]))).toEqual([[MA, "width"]]);
    // `site` begins a statement that sets something for the plan, and here it names a keep's form.
    const lot = "site { boundary (-9000,-9000) (29000,-9000) (29000,29000) (-9000,29000) street south }";
    expect(spelling(plan([lot, "keep siite setback front 3000"]))).toEqual([[MA, "site"]]);
  });

  it("`archlang fix` leaves the file alone, and `--unsafe` still applies the suggestion", async () => {
    const input = plan([`${DOOR} heights 2100`]);
    const safe = JSON.parse((await runArch(["fix", "-", "--dry-run", "--json"], { input })).stdout);
    expect(safe).toMatchObject({ applied: [], passes: 0 });
    const unsafe = JSON.parse((await runArch(["fix", "-", "--unsafe", "--dry-run", "--json"], { input })).stdout);
    expect(unsafe.diff).toContain("height 2100");
  }, 30_000);
});

describe("a fix that leaves an error, or adds one, is a suggestion", () => {
  it.each([
    ["a word the statement does not take", "window casement on w1 at 2000 from start width 900 panels 2"],
    ["a use where no `uses` list is open", "room id=b at (9000,0) size 3000x3000 bedrooms"],
    ["a word whose value is wrong", "column at (3000,3000) size 200x200 widths 9"],
  ])("%s", (_name, line) => {
    for (const [, map] of TURNS)
      for (const backwards of [false, true]) {
        const src = plan([line], map, backwards);
        expect(codes(src)).toEqual(["E_PARSE"]);
        expect(spelling(src).map(([tier]) => tier)).toEqual([MI]);
        expect(preferred(src)).toBeUndefined();
      }
  });

  it("a statement that overlaps another once it is read", () => {
    const rooms = (second: string) =>
      plan(["room id=a at (0,0) size 6000x6000", second, "walls from rooms exterior 200 partition 100"]);
    const src = rooms("room id=b at (3000,0) size 6000x6000 uses bedrom");
    expect(codes(src)).toEqual(["E_PARSE"]);
    expect(codes(src.replace("bedrom", "bedroom"))).toEqual(["E_ROOMS_OVERLAP"]);
    expect(spelling(src)).toEqual([[MI, "bedroom"]]);
    expect(spelling(rooms("room id=b at (6000,0) size 6000x6000 uses bedrom"))).toEqual([[MA, "bedroom"]]);
  });
});

describe("a fix that holds stays preferred", () => {
  it("with unrelated errors before and after it, whose places and generated ids move", () => {
    const bad = "door on nowhere at 2000 from start width 900";
    const src = plan([bad, "room id=a at (0,0) size 6000x6000 uses bedrom", bad]);
    const fix = preferred(src)!;
    expect(fix.word).toBe("bedroom");
    expect(codes(src)).toEqual(["E_PARSE", ...codes(fix.out)]);
  });

  it("two slips, the second placed from the first, are fixed one pass after the other", async () => {
    const input = [
      'plan "P" {',
      "room id=a at (0,0) size 3000x3000 uses bedrom",
      "room id=b right-of a size 3000x3000 uses kitchn",
      "}",
    ].join("\n");
    const done = JSON.parse((await runArch(["fix", "-", "--dry-run", "--json"], { input })).stdout);
    expect(done).toMatchObject({ ok: true, unresolved: [] });
  }, 30_000);
});

/** Every word of the grammar with one letter added or dropped, after ten complete statements. */
const STATEMENTS = [
  "wall id=q partition thickness 100 { (3000,0) (3000,2000) }",
  "room id=b at (9000,0) size 3000x3000",
  DOOR,
  "window on w1 at 2000 from start width 900",
  "opening on w1 at 2000 from start width 900",
  "furniture bed at (500,500) size 1400x2000",
  "column at (3000,3000) size 200x200",
  "dim (0,0)->(6000,0) offset 400",
  "stair at (4000,1000) size 900x2500 dir up",
  "roof overhang 300",
];
const WORDS = [...new Set([...Object.values(KEYWORDS).flat(), ...STATEMENT_STARTS])].filter((w) => w.length > 3);

describe("no preferred fix over the grammar's own words leaves an error or moves a setting", () => {
  it.each(STATEMENTS)(
    "%s",
    (statement) => {
      const base = plan([statement]);
      expect(errors(base)).toEqual([]);
      const was = settings(base);
      const wrong: string[] = [];
      for (const word of WORDS)
        for (const typo of [`${word}s`, word[0]! + word.slice(2)]) {
          const src = plan([`${statement} ${typo} 9`]);
          const fix = preferred(src);
          if (fix && (errors(fix.out).length > 0 || settings(fix.out) !== was)) wrong.push(`${typo} → ${fix.word}`);
        }
      expect(wrong).toEqual([]);
    },
    60_000,
  );
});
