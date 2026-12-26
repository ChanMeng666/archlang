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

/**
 * The sites that take the name without calling a reader on that line, and what each does with it.
 * `prints`: the name goes into a message, a table or a list, where a renamed id is the same text
 * under its new name. A site that classifies the name names the reader it hands it to.
 */
const INDIRECT: Record<string, string[]> = {
  "src/describe/caption.ts": ["prints"],
  "src/diff.ts": ["prints", "prints"],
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
  for (const file of walkFiles("src", (n) => n.endsWith(".ts")).map((p) => p.replace(/\\/g, "/"))) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (/^\s*(\*|\/\/)/.test(line)) return;
        if (RAW.test(line)) raw.push(`${file}:${i + 1}`);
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
