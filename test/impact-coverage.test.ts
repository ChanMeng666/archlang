/**
 * Card RM9.381 (#1909): `impact` says which storeys it compared. An edit of an upper storey used to
 * read `Changed (0): none` with nothing beside it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { impact } from "../src/impact.js";
import { coverageLines, coverageOf } from "../src/impact-coverage.js";
import { WHOLE_PLAN } from "./helpers/impact-coverage.js";

const room = (id: string, w = 4000) => `room id=${id} at (0,0) size ${w}x3000 label "${id}"`;
const roof = (d: number) => `roof polygon (0,0) (4000,0) (4000,${d}) (0,${d}) ridge x pitch 30 eaves 2500`;
const flat = (...lines: string[]) => `plan "C" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
const storeys = (...ls: Array<[number, ...string[]]>) =>
  flat(...ls.map(([n, ...lines]) => `level ${n} {\n    ${lines.join("\n    ")}\n  }`));
const LINES_1_OF_2 = [
  "Storeys compared:",
  "  level 1 (NOT level 2): rooms, walls, openings, furniture and all other elements but roofs, floor area totals",
  "  levels 1, 2: roofs and roof windows, diagnostics, keeps, automatic ids",
];
const linesOf = (r: ReturnType<typeof impact>) => {
  const at = r.summary.indexOf("Storeys compared:");
  return at < 0
    ? []
    : r.summary.slice(
        at,
        r.summary.findIndex((l) => l.startsWith("Held")),
      );
};
const lowest = { status: "compared", before: [1], after: [1], not_compared: { before: [2], after: [2] } };
const every = { status: "compared", before: [1, 2], after: [1, 2] };

suite("impact says which storeys it compared", () => {
  it("only an upper storey edited: nothing changed where it looked, and level 2 was not looked at", () => {
    const before = readFileSync(join(__dirname, "../examples/garden-house.arch"), "utf8");
    const after = before.replace("size 4200x1800", "size 4200x1200");
    expect(after).not.toBe(before);
    const r = impact(before, after);
    expect([r.ok, r.changed]).toEqual([true, []]);
    expect(r.coverage).toEqual({
      storeys: { before: [1, 2], after: [1, 2] },
      elements: lowest,
      roofs: every,
      totals: lowest,
      diagnostics: every,
      keeps: every,
      id_deltas: every,
    });
    expect(r.summary.slice(0, 5)).toEqual(["Changed (0): none", ...LINES_1_OF_2, "Held (0): none"]);
  });

  it("only the lowest storey edited: its row is there, with the same coverage", () => {
    const r = impact(storeys([1, room("a")], [2, room("b")]), storeys([1, room("a", 4500)], [2, room("b")]));
    expect(r.changed.map((c) => [c.id, c.change])).toEqual([["a", "resized"]]);
    expect(r.coverage.elements).toEqual(lowest);
    expect(linesOf(r)).toEqual(LINES_1_OF_2);
  });

  it("lowest storeys with different numbers: both are named, on their own side", () => {
    const r = impact(storeys([0, room("k")], [1, room("a")]), storeys([1, room("a")]));
    expect(r.coverage.storeys).toEqual({ before: [0, 1], after: [1] });
    expect(r.coverage.elements).toEqual({
      status: "compared",
      before: [0],
      after: [1],
      not_compared: { before: [1], after: [] },
    });
    expect(linesOf(r)[1]).toMatch(/^ {2}level 0 before, level 1 after \(NOT level 1 before, no storey after\): rooms/);
    // One storey each is still not the same storey.
    const single = impact(storeys([1, room("a")]), storeys([2, room("a")]));
    expect(linesOf(single)[1]).toMatch(/^ {2}level 1 before, level 2 after: rooms/);
    expect(single.coverage.id_deltas).toMatchObject({ before: [1], after: [], not_compared: { after: [2] } });
  });

  it("one id on two storeys: the upper one's edit is not mistaken for the lower one's sameness", () => {
    const r = impact(storeys([1, room("a")], [2, room("a")]), storeys([1, room("a")], [2, room("a", 4500)]));
    expect(r.changed).toEqual([]);
    expect(r.coverage.elements.not_compared).toEqual({ before: [2], after: [2] });
    expect(linesOf(r)).toEqual(LINES_1_OF_2);
  });

  it("an identical plan of two storeys does not claim that the upper one is the same", () => {
    const src = storeys([1, room("a")], [2, room("b")]);
    const r = impact(src, src);
    expect(r.changed).toEqual([]);
    expect(r.coverage.elements).toEqual(lowest);
    expect(linesOf(r)).toEqual(LINES_1_OF_2);
  });

  it("a plan of one storey was compared whole: the text gains no line", () => {
    const r = impact(flat(room("a")), flat(room("a")));
    expect(r.coverage).toEqual(WHOLE_PLAN);
    expect(linesOf(r)).toEqual([]);
    expect(linesOf(impact(storeys([1, room("a")]), storeys([1, room("a")])))).toEqual([]);
  });

  it("a side that does not resolve is unresolved, neither the same nor merely not compared", () => {
    const r = impact(
      storeys([1, room("a")], [2, room("b")]),
      storeys([1, room("a")], [2, "door on zz at 5 width 900"]),
    );
    expect(r.ok).toBe(false);
    expect(r.coverage.storeys).toEqual({ before: [1, 2], after: null });
    for (const k of ["elements", "roofs", "totals", "diagnostics", "keeps", "id_deltas"] as const)
      expect([k, r.coverage[k]]).toEqual([k, { status: "unresolved", before: [], after: [] }]);
    expect(r.summary[0]).toMatch(/^Not compared: a side does not resolve/);
    expect(r.diagnostics.broke.length).toBeGreaterThan(0);
  });

  it("roofs are compared on every storey, as `roofs` lists them", () => {
    const r = impact(
      storeys([1, room("a")], [2, room("b"), roof(3000)]),
      storeys([1, room("a")], [2, room("b"), roof(3500)]),
    );
    expect(r.changed).toEqual([]);
    expect(r.roofs).toMatchObject([{ level: 2, change: "resized" }]);
    expect(r.coverage.roofs).toEqual(every);
  });

  it("a spent budget is said for its own part only", () => {
    const side = { storeys: [null], lowest: null };
    const c = coverageOf(side, side, { roofs: true, ids: false });
    expect(c.roofs).toEqual({
      status: "not_compared",
      reason: "budget",
      before: [],
      after: [],
      not_compared: { before: [null], after: [null] },
    });
    expect(c.elements.status).toBe("compared");
    expect(coverageLines(c)).toContain(
      "  none, comparison budget exhausted (NOT the whole plan): roofs and roof windows",
    );
  });
});
