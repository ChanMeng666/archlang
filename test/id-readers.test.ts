/**
 * RM9.53: a room with no `label` is read by its id, and a rename of that id is refused when any
 * reader would read the new id differently (`ID_TEXT_READERS`, `src/lsp-ids.ts`). This guard holds
 * every `nameOrId` of `src/` against that list: a new one, or a new function applied to one,
 * fails here until the rename compares it too (or the site is recorded as one that only prints).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ID_TEXT_READERS } from "../src/lsp-ids.js";
import { walkFiles } from "./helpers/corpus.js";

/** A room's (or an opening's) name with its id as the fallback: `nameOrId` (`src/element-name.ts`), which reads `label ""` as no label. */
const READ = /\bnameOrId\(/;
/** The same, as the whole argument of a call: the function that reads the name. `echoName` only shortens it for a message. */
const CALL = /(?<![.\w])(?!echoName\b)(\w+)\(\s*nameOrId\(\w+\)\s*[,)]/;
/** The fallback written out, `??` or `||`: each site that did so chose for itself how to read `label ""` (card RM9.590). */
const RAW = /\blabel (?:\?\?|\|\|) (?:[\w.]+\.)?(?:id|path|category)\b/;

/** A test of whether an element HAS a label, which `label ""` passes. Copying the field (`label: r.label`, `evalStr`) decides nothing. */
const HAS = /\.label [!=]== undefined/;
// Catch the same test after taking a bare label from an element or a table row.
const TAKES_LABEL = /(?:\b(?:const|let)\s+|\()\{[^{}]*\blabel\s*(?=[,}])[^{}]*\}(?:\s*:|\s*=|\s*\)\s*=>)/;
const BARE_HAS = /(?<![.\w])label [!=]== (?:undefined|"")/;
const COPIES = /label: [\w.]+\.label\b|evalStr\(/;

/** The sites that ask it, each for something other than the name: an outdoor draws its area figure, a source keeps its clause. */
const HAS_LABEL: Record<string, string[]> = {
  "src/elements/furniture.ts": ["notes an unknown category only on a piece with no label clause"],
  "src/elements/outdoor.ts": ["draws the area figure"],
  "src/elements/route.ts": ["counts the text drawn"],
  "src/format.ts": ["prints the source"],
  "src/ir/sheet.ts": ["finds the routes that draw a text"],
  "src/lint/rules/annotations.ts": ["finds the surfaces that draw a figure"],
  "src/lsp-ids.ts": ["finds a room read by its id, with the empty labels beside it", "says which of the two it is"],
  "src/parser.ts": ["copies the field"],
  "src/plan-json/check-graph.ts": ["indexes the rooms of a graph"],
  "src/plan-json/emit.ts": ["prints the source", "prints the source", "prints the source"],
  "src/plan-json/from-json.ts": ["checks the type", "checks the type", "checks the type"],
  "src/scene-build.ts": ["groups what a surface draws"],
  "src/sheet-tables.ts": ["lists a surface whose figure is drawn"],
};

/**
 * The sites that take the name without calling a reader on that line, and what each does with it.
 * `prints`: the name goes into a message, a table or a list, where a renamed id is the same text
 * under its new name. A site that classifies the name names the reader it hands it to.
 */
const INDIRECT: Record<string, string[]> = {
  "src/describe/caption.ts": ["prints"],
  "src/diff.ts": ["prints", "prints"],
  "src/fixture-schedule.ts": ["prints"],
  "src/furnish.ts": ["prints", "prints"],
  "src/lint.ts": ["prints"],
  "src/lint/context.ts": ["prints"],
  "src/lint/coverage.ts": ["prints"],
  "src/opening-schedule.ts": ["prints"],
  "src/overlays/woflv-table.ts": ["prints"],
  "src/repair.ts": ["prints"],
  "src/sheet-tables.ts": ["prints", "prints", "prints"],
  "src/suggest.ts": ["prints", "prints", "prints"],
};

describe("RM9.53: every place the compiler reads a room's name with its id as the fallback", () => {
  const direct = new Map<string, string[]>();
  const indirect: Record<string, number> = {};
  const raw: string[] = [];
  const has: Record<string, number> = {};
  for (const file of walkFiles("src", (n) => n.endsWith(".ts")).map((p) => p.replace(/\\/g, "/"))) {
    const source = readFileSync(file, "utf8");
    const destructured = TAKES_LABEL.test(source);
    source.split("\n")
      .forEach((line, i) => {
        if (/^\s*(\*|\/\/)/.test(line)) return;
        if (RAW.test(line)) raw.push(`${file}:${i + 1}`);
        if ((HAS.test(line) || (destructured && BARE_HAS.test(line))) && !COPIES.test(line)) has[file] = (has[file] ?? 0) + 1;
        if (!READ.test(line)) return;
        const callee = CALL.exec(line)?.[1];
        if (callee) direct.set(callee, [...(direct.get(callee) ?? []), `${file}:${i + 1}`]);
        else indirect[file] = (indirect[file] ?? 0) + 1;
      });
  }

  it('no other place writes the fallback out: `label ""` has one reading', () => {
    expect(raw).toEqual([]);
    expect(RAW.test("const name = r.label ?? r.id;")).toBe(true);
    expect(RAW.test("f.label || f.category")).toBe(true);
  });

  it('no other place asks whether there is a label, which `label ""` answers yes', () => {
    expect(has).toEqual(Object.fromEntries(Object.entries(HAS_LABEL).map(([f, v]) => [f, v.length])));
    const asks = (line: string): boolean => HAS.test(line) && !COPIES.test(line);
    expect(asks("const name = r.label !== undefined ? quote(r.label) : phrase(r);")).toBe(true);
    expect(asks("e._idAuthored === true || (e as ROutdoor).label !== undefined")).toBe(true);
    expect(asks("...(r.label !== undefined ? { label: r.label } : {}),")).toBe(false);
    expect(TAKES_LABEL.test("const { category, room, label }: RFurniture = piece;")).toBe(true);
    expect(TAKES_LABEL.test("rows.map(({ room, family, label, count }) => {")).toBe(true);
    expect(BARE_HAS.test("const key = label === undefined ? family : label;")).toBe(true);
    expect(BARE_HAS.test('label === ""')).toBe(true);
  });

  it("each function called on one is a reader a rename compares", () => {
    expect([...direct.keys()].sort()).toEqual(Object.keys(ID_TEXT_READERS).sort());
  });

  it("each other site is recorded, with what it does with the name", () => {
    expect(indirect).toEqual(Object.fromEntries(Object.entries(INDIRECT).map(([f, v]) => [f, v.length])));
    const named = Object.values(INDIRECT)
      .flat()
      .filter((w) => w !== "prints");
    for (const reader of named) expect(Object.keys(ID_TEXT_READERS)).toContain(reader);
  });
});
