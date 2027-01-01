/**
 * How many catalogued codes can carry a machine fix (a span edit, `Diagnostic.fixes`), read from
 * the source by `scripts/fix-coverage.ts` (card U.17). The floor below is the count the script
 * printed when the card landed; a fix producer that is removed, or a raise site that stops
 * attaching its fix, turns this red. A new one raises the count: add its code here.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fixCoverage, renderFixCoverage } from "../scripts/fix-coverage.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";

/** The codes with a span edit when U.17 measured them (26 of 270), plus AF2's did-you-mean
 *  fix on `E_LAYOUT_REF` and `E_PARSE`, and AF9's moves and skeletons for refused openings and
 *  blocked doorways, and RM9.793's nearest name for a wall, room or other id that names nothing. */
const WITH_EDIT_FLOOR = [
  "E_ARC_RADIUS",
  "E_ATTACH_POS_RANGE",
  "E_ATTACH_WALL_REF",
  "E_DIM_CURVE_REF",
  "E_DOOR_KIND_CLAUSE",
  "E_DOOR_LANDING",
  "E_DOOR_OPEN_RANGE",
  "E_DOOR_WIDTH",
  "E_FACING_TARGET",
  "E_FURN_AGAINST",
  "E_FURN_ROOM",
  "E_HEIGHT_RANGE",
  "E_LAYOUT_REF",
  "E_OPENING_ABOVE_WALL",
  "E_OPENING_DATUM",
  "E_OPENING_HOST_AMBIGUOUS",
  "E_OPENING_NIB",
  "E_OPENING_NO_SHARED_WALL",
  "E_OPENING_WIDTH",
  "E_PARSE",
  "E_PLACE_REF",
  "E_ROOF_WALL",
  "E_ROOM_ALIGN",
  "E_ROOM_ALIGN_AXIS",
  "E_ROOM_ARC_RADIUS",
  "E_SILL_ABOVE_HEAD",
  "E_WALL_BETWEEN_ROOM",
  "E_WINDOW_KIND_CLAUSE",
  "E_WINDOW_WIDTH",
  "W_ALIAS_MATCH",
  "W_DIM_INSIDE",
  "W_DIM_OVERLAP",
  "W_DIM_TEXT_MISMATCH",
  "W_DOOR_OFF_WALL",
  "W_DOORWAY_BLOCKED",
  "W_FIXTURE_BACK_TO_ROOM",
  "W_FOOTPRINT_TRANSPOSED",
  "W_OPENING_OFF_WALL",
  "W_POCKET_RUN",
  "W_SWING_OBSTRUCTED",
  "W_SWING_ROOM_NOT_ADJACENT",
  "W_UNKNOWN_FURNITURE",
  "W_WHILE_DEPRECATED",
  "W_WINDOW_OFF_WALL",
];

describe("fix coverage (U.17)", () => {
  const c = fixCoverage();

  it('prints "N of M codes have a span edit"', () => {
    const lines = renderFixCoverage(c).split("\n");
    const m = /^(\d+) of (\d+) codes have a span edit$/.exec(lines[0]!);
    expect(m).not.toBeNull();
    // M from the catalogue itself; N from the measured code set (deduplicated) and from the
    // listed rows, never from the fields the sentence is rendered from.
    expect(Number(m![2])).toBe(Object.keys(ERROR_CATALOG).length);
    expect(Number(m![1])).toBe(new Set(c.withEdit).size);
    expect(Number(m![1])).toBe(lines.filter((l) => /^ {2}[EW]_[A-Z0-9_]+$/.test(l)).length);
    expect(Number(m![1])).toBeGreaterThanOrEqual(WITH_EDIT_FLOOR.length);
  });

  it("does not drop below the measured floor", () => {
    expect(c.withEdit.length).toBeGreaterThanOrEqual(WITH_EDIT_FLOOR.length);
    expect(WITH_EDIT_FLOOR.filter((code) => !c.withEdit.includes(code))).toEqual([]);
  });

  it("reads a code for every fix site, and only catalogued codes", () => {
    expect(c.unattributed).toEqual([]);
    expect(c.uncatalogued).toEqual([]);
  });

  it("sees each attach shape it documents, and misses a code with no fix", () => {
    const root = mkdtempSync(join(tmpdir(), "fix-coverage-"));
    try {
      mkdirSync(join(root, "src"));
      writeFileSync(
        join(root, "src", "a.ts"),
        [
          'const a = { code: "E_ARC_RADIUS", ...fixesFrom(x) };',
          'const b = { code: ok ? "E_DOOR_WIDTH" : "E_WINDOW_WIDTH", fixes: [f] };',
          'const c = { code: "E_HEIGHT_RANGE", ...(ok ? { fixes: [f] } : {}) };',
          'const d = ds.map((d) => (d.code !== "W_POCKET_RUN" ? d : { ...d, fixes: [f] }));',
          "const e = { ...d, fixes: d.fixes.map((f) => f) };",
          'const g = { code: "W_DOOR_CLEARANCE", message: "no fix" };',
          "const h = { fixes: [f] };",
          // The three shapes the AF8 review found the scan blind to: a spread local, an assignment
          // and a copy of another object's fixes (a push is the assignment's sibling).
          'function i() { const x = fixesFrom(f); return { code: "E_ROOM_ALIGN", ...x }; }',
          "function j(d) { d.fixes = made; }",
          'const k = { code: "W_DIM_INSIDE", fixes: r.fixes };',
          "function l(d) { d.fixes.push(f); }",
          // …and the two pass-throughs that stay out: a spread whole diagnostic, and fixes re-mapped whole.
          "function m(d) { return { ...d, message: m }; }",
          "function o(d, out) { out.fixes = d.fixes.map((f) => ({ ...f, file })); }",
        ].join("\n"),
      );
      const t = fixCoverage(root);
      expect(t.withEdit).toEqual([
        "E_ARC_RADIUS",
        "E_DOOR_WIDTH",
        "E_HEIGHT_RANGE",
        "E_ROOM_ALIGN",
        "E_WINDOW_WIDTH",
        "W_DIM_INSIDE",
        "W_POCKET_RUN",
      ]);
      expect(t.unattributed.map((s) => s.text)).toEqual(["{ fixes: [f] }", "d.fixes = made", "d.fixes.push(f)"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
