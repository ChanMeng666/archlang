/** Every span and offset the library returns counts UTF-16 code units, not UTF-8 bytes (card RM9.186). */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applyFixes,
  compile,
  completion,
  type Diagnostic,
  diagnosticToJson,
  lint,
  offsetToLineCol,
  reroll,
  type Span,
} from "../src/index.js";

// Chinese (one unit, three bytes each) and an emoji (two units, four bytes) stand before every statement.
const plan = (body: string): string =>
  `# 玄关 🏠\nplan "住宅🏠" {\n  units mm\n  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }\n${body}}\n`;
const ROOM = 'room id=r at (0,0) size 5000x4000 label "客厅🏠"';
const DOOR = "door id=d at (2500,4000) width 900 wall exterior";

const text = (src: string, s: Span): string => src.slice(s.start, s.end);
/** What the same numbers cover when they are read as UTF-8 bytes. */
const byBytes = (src: string, s: Span): string => Buffer.from(src, "utf8").subarray(s.start, s.end).toString("utf8");
const only = (ds: Diagnostic[], code: string): Diagnostic => {
  const hits = ds.filter((d) => d.code === code);
  expect(hits, code).toHaveLength(1);
  return hits[0]!;
};

describe("spans count UTF-16 code units", () => {
  it("a diagnostic: its span, expectedAt, JSON span and fix, on one line after an emoji", () => {
    const src = 'plan "🏠" { room at (0,0) label "客🏠" sizee 3000x3000 }\n';
    const d = only(compile(src, { noCache: true }).diagnostics, "E_PARSE");
    expect(text(src, d.span!)).toBe('room at (0,0) label "客🏠"');
    expect(byBytes(src, d.span!)).not.toBe(text(src, d.span!));
    expect(src.slice(d.expectedAt!, d.expectedAt! + 5)).toBe("sizee");
    const edit = d.fixes![0]!.edits[0]!;
    expect(text(src, edit.span)).toBe("sizee");
    expect(applyFixes(src, d.fixes!, { maxApplicability: "maybe-incorrect" }).output).toBe(
      src.replace("sizee", "size"),
    );
    const json = diagnosticToJson(src, d);
    expect(json.span).toEqual([d.span!.start, d.span!.end]);
    // The emoji is two columns.
    expect([json.line, json.col]).toEqual([1, src.indexOf("room") + 1]);
    expect(offsetToLineCol(src, d.span!.start)).toEqual({ line: 1, col: 13 });
  });

  it("a lint finding", () => {
    const src = plan(`  ${ROOM}\n`);
    const spanned = lint(src).filter((d) => d.span !== undefined);
    expect(spanned.length).toBeGreaterThan(0);
    for (const d of spanned) {
      expect(text(src, d.span!)).toBe(ROOM);
      expect(byBytes(src, d.span!)).not.toBe(ROOM);
    }
  });

  it("a reroll proposal", () => {
    const run = [1, 2, 3].map((i) => `column at (${i}000,1000) size 200x200`).join("\n  ");
    const src = plan(`  ${ROOM}\n  ${DOOR}\n  ${run}\n`);
    const [r, ...rest] = reroll(src);
    expect(rest).toEqual([]);
    expect(text(src, r!.span)).toBe(run);
    expect(byBytes(src, r!.span)).not.toBe(run);
  });

  it("annotate's data-span", () => {
    const src = plan(`  ${ROOM}\n  ${DOOR}\n`);
    const { svg } = compile(src, { annotate: true, noCache: true });
    const spans = [...svg.matchAll(/data-span="(\d+):(\d+)"/g)].map((m) => src.slice(Number(m[1]), Number(m[2])));
    expect([...new Set(spans)].sort()).toEqual([DOOR, ROOM]);
  });

  it("the offset completion() takes", () => {
    const src = plan(`  ${ROOM}\n  ${DOOR}\n`);
    const at = src.indexOf("exterior", src.indexOf(DOOR));
    const labels = (o: number): string[] => completion(src, o).map((i) => i.label);
    expect(labels(at)).toContain("exterior");
    expect(labels(Buffer.byteLength(src.slice(0, at), "utf8"))).not.toEqual(labels(at));
  });
});

describe("the pages say so", () => {
  const read = (p: string): string =>
    readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");

  it("the reference's result and Diagnostics sections and the extension page name the unit; no page calls a span bytes", () => {
    const reference = read("docs/language-reference.md");
    const result = reference.slice(
      reference.indexOf("\n## Compilation result\n"),
      reference.indexOf("\n### Output formats\n"),
    );
    const from = reference.indexOf("\n### Diagnostics\n");
    const diagnostics = reference.slice(from, reference.indexOf("\n### ", from + 1));
    const extend = read("docs-site/extend.md");
    for (const part of [result, diagnostics, extend]) expect(part).toContain("UTF-16");
    // `edit` alone returns UTF-8 bytes (`src/edit.ts`): the reference does not describe its span, and a
    // sentence that comes to must say "UTF-8 byte span", which is let through.
    const wrong = /(?<!UTF-8\s)\bbyte[-\s]+`?(?:offset|span)/gi;
    expect("a byte\nspan, its byte `span`, byte-offset spans, a UTF-8 byte span".match(wrong)).toHaveLength(3);
    for (const page of [reference, extend, read("docs/says-no.md"), read("docs-site/mcp.md")])
      expect(page.match(wrong) ?? []).toEqual([]);
  });
});
