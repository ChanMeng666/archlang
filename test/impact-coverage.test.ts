/**
 * Card RM9.381 (#1909): `impact` says which storeys it compared. An edit of an upper storey used to
 * read `Changed (0): none` with nothing beside it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { impact } from "../src/impact.js";
import { coverageLines, coverageOf } from "../src/impact-coverage.js";
import { ELEMENTS_NOT_READ, ROOFS_NOT_READ, WHOLE_PLAN } from "./helpers/impact-coverage.js";

const room = (id: string, w = 4000) => `room id=${id} at (0,0) size ${w}x3000 label "${id}"`;
const roof = (d: number) => `roof polygon (0,0) (4000,0) (4000,${d}) (0,${d}) ridge x pitch 30 eaves 2500`;
const flat = (...lines: string[]) => `plan "C" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
const storeys = (...ls: Array<[number, ...string[]]>) =>
  flat(...ls.map(([n, ...lines]) => `level ${n} {\n    ${lines.join("\n    ")}\n  }`));
const LINES_BOTH = [
  "Storeys compared:",
  "  levels 1, 2: rooms, walls (line and thickness of those not demolished), openings, furniture and all other elements but roofs, held, floor area totals, roofs and roof windows (outline, planes, place and size of those not demolished), diagnostics, keeps, automatic ids",
  "  level 1 (NOT level 2): locks",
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
const elementsRead = { ...lowest, not_read: ELEMENTS_NOT_READ };
const roofsRead = { ...every, not_read: ROOFS_NOT_READ };

const othersRead = { status: "compared", before: [2], after: [2], not_read: ELEMENTS_NOT_READ };

suite("impact says which storeys it compared", () => {
  it("only an upper storey edited: nothing changed on the lowest, and level 2 has the row", () => {
    const before = readFileSync(join(__dirname, "../examples/garden-house.arch"), "utf8");
    const after = before.replace("size 4200x1800", "size 4200x1200");
    expect(after).not.toBe(before);
    const r = impact(before, after);
    expect([r.ok, r.changed]).toEqual([true, []]);
    expect(r.coverage).toEqual({
      storeys: { before: [1, 2], after: [1, 2] },
      elements: elementsRead,
      roofs: roofsRead,
      totals: lowest,
      diagnostics: every,
      keeps: every,
      id_deltas: every,
      other_storeys: othersRead,
    });
    expect(r.other_storeys?.map((s) => s.level)).toEqual([2]);
    expect(r.other_storeys?.[0]?.changed.map((c) => c.change)).toContain("resized");
    expect(r.summary[0]).toBe("Changed (0): none");
    expect(r.summary[1]).toMatch(/^Changed on level 2 \(\d+\):$/);
    expect(linesOf(r)).toEqual(LINES_BOTH);
  }, 60_000);

  it("only the lowest storey edited: its row is there, with the same coverage", () => {
    const r = impact(storeys([1, room("a")], [2, room("b")]), storeys([1, room("a", 4500)], [2, room("b")]));
    expect(r.changed.map((c) => [c.id, c.change])).toEqual([["a", "resized"]]);
    expect(r.other_storeys).toBeUndefined();
    expect(r.coverage.elements).toEqual(elementsRead);
    expect(r.coverage.other_storeys).toEqual(othersRead);
    expect(linesOf(r)).toEqual(LINES_BOTH);
  });

  it("lowest storeys with different numbers: both are named, on their own side", () => {
    const r = impact(storeys([0, room("k")], [1, room("a")]), storeys([1, room("a")]));
    expect(r.coverage.storeys).toEqual({ before: [0, 1], after: [1] });
    expect(r.coverage.elements).toEqual({
      status: "compared",
      before: [0],
      after: [1],
      not_compared: { before: [1], after: [] },
      not_read: ELEMENTS_NOT_READ,
    });
    expect(linesOf(r)[1]).toMatch(/^ {2}level 0 before, level 1 after \(NOT level 1 before, no storey after\): rooms/);
    // One storey each is still not the same storey.
    const single = impact(storeys([1, room("a")]), storeys([2, room("a")]));
    expect(linesOf(single)[1]).toMatch(/^ {2}level 1 before, level 2 after: rooms/);
    expect(single.coverage.id_deltas).toEqual({
      status: "not_compared",
      reason: "no_common_storey",
      before: [],
      after: [],
      not_compared: { before: [1], after: [2] },
    });
    expect(linesOf(single)).toContain(
      "  none, no storey number on both sides (NOT level 1 before, level 2 after): automatic ids",
    );
    expect(r.coverage.id_deltas).toEqual({
      status: "compared",
      before: [1],
      after: [1],
      not_compared: { before: [0], after: [] },
    });
  });

  it("one id on two storeys: the upper one's edit is not mistaken for the lower one's sameness", () => {
    const r = impact(storeys([1, room("a")], [2, room("a")]), storeys([1, room("a")], [2, room("a", 4500)]));
    expect(r.changed).toEqual([]);
    expect(r.other_storeys?.map((s) => [s.level, s.changed.map((c) => [c.id, c.change])])).toEqual([
      [2, [["a", "resized"]]],
    ]);
    expect(linesOf(r)).toEqual(LINES_BOTH);
  });

  it("an identical plan of two storeys: no entry, and the coverage says the upper one was compared", () => {
    const src = storeys([1, room("a")], [2, room("b")]);
    const r = impact(src, src);
    expect(r.changed).toEqual([]);
    expect("other_storeys" in r).toBe(false);
    expect(r.coverage.elements).toEqual(elementsRead);
    expect(r.coverage.other_storeys).toEqual(othersRead);
    expect(linesOf(r)).toEqual(LINES_BOTH);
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
    for (const k of ["elements", "roofs", "totals", "diagnostics", "keeps", "id_deltas", "other_storeys"] as const)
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
    expect(r.coverage.roofs).toEqual(roofsRead);
  });

  it("a roof edit nobody reports is named in `not_read`, above the lowest storey and on it", () => {
    const tie = (roofLine: string) => [room("a"), "walls from rooms exterior 200 partition 100", roofLine];
    const lined = (mm: number) => `roof overhang 500 ridge x pitch 45 eaves 600 ceiling ${mm}`;
    const poly = (tail: string) => `roof polygon (0,0) (4000,0) (4000,3000) (0,3000) ${tail}`;
    const window = (x: number) =>
      `${roof(3000)}\n    roof_window id=w at (${x},700) width 600 length 800 status demolish`;
    for (const [what, x, y] of [
      ["roof.status", roof(3000), `${roof(3000)} status new`],
      ["roof.ceiling", lined(500), lined(400)],
      ["roof.demolished", `${roof(3000)} status demolish`, `${roof(3500)} status demolish`],
      ["roof.demolished", window(1500), window(2500)],
      ["roof.edges", poly("edges eave verge eave verge pitch 30"), poly("edges eave wall eave verge pitch 30")],
      // The same outline from the wall it follows, and written out.
      ["roof.overhang", "roof overhang 500", "roof polygon (-600,-600) (4600,-600) (4600,3600) (-600,3600)"],
      ["roof.within_tolerance", poly("ridge x pitch 30 eaves 2500"), poly("ridge x pitch 30 eaves 2505")],
    ] as const) {
      const up = impact(storeys([1, room("b")], [2, ...tie(x)]), storeys([1, room("b")], [2, ...tie(y)]));
      expect([what, up.ok, up.changed, up.roofs, up.roof_windows]).toEqual([what, true, [], undefined, undefined]);
      expect(up.coverage.roofs).toEqual(roofsRead);
      expect(up.coverage.roofs.not_read).toContain(what);
      const one = impact(storeys([1, ...tie(x)]), storeys([1, ...tie(y)]));
      expect([what, one.ok, one.changed.length]).toEqual([what, true, 1]);
      expect(one.coverage.roofs.not_read).toEqual(["roof.demolished_one_side"]);
    }
    const gone = impact(storeys([1, room("a")]), storeys([1, room("a"), `${roof(3000)} status demolish`]));
    expect([gone.ok, gone.changed]).toEqual([true, []]);
    expect(gone.coverage.roofs.not_read).toEqual(["roof.demolished_one_side"]);
  });

  it("a wall edit nobody reports is named in `not_read`", () => {
    const wall = ({ kind = "partition", tail = "", x = 1000 } = {}) =>
      flat(room("a"), `wall id=w ${kind} thickness 100 ${tail} { (${x},0) (${x},2000) }`);
    for (const [what, p, q] of [
      ["wall.status", {}, { tail: "status new" }],
      ["wall.height", {}, { tail: "height 1200" }],
      ["wall.material", {}, { tail: "material brick" }],
      ["wall.category", {}, { kind: "exterior" }],
      ["wall.retaining", {}, { tail: "retaining left" }],
      ["wall.load_bearing", {}, { tail: "load_bearing" }],
      ["wall.within_tolerance", {}, { x: 1005 }],
      ["wall.demolished", { tail: "status demolish" }, { tail: "status demolish", x: 2000 }],
    ] as const) {
      expect(wall(p)).not.toBe(wall(q));
      const r = impact(wall(p), wall(q));
      expect([what, r.ok, r.changed]).toEqual([what, true, []]);
      expect(r.coverage.elements.not_read).toContain(what);
    }
  });

  it("a spent roof budget is said for the roofs only", () => {
    // Two combs of 1,500 teeth: every edge pair is read for the shared area.
    const comb = (d: number) => {
      const pts = ["(0,0)", `(${3000 * 20},0)`];
      for (let i = 3000; i > 0; i--) pts.push(`(${i * 20},${i % 2 ? 5000 + d : 5000})`);
      return flat(`roof polygon ${pts.join(" ")}`);
    };
    const r = impact(comb(300), comb(600));
    expect([r.ok, r.roofs_omitted]).toEqual([true, "budget"]);
    expect(r.coverage).toEqual({
      ...WHOLE_PLAN,
      roofs: {
        status: "not_compared",
        reason: "budget",
        before: [],
        after: [],
        not_compared: { before: [null], after: [null] },
      },
    });
    expect(linesOf(r)).toContain(
      "  none, comparison budget exhausted (NOT the whole plan): roofs and roof windows (outline, planes, place and size of those not demolished)",
    );
  }, 60_000);

  it("so is a spent id budget, for the ids only", () => {
    const side = { storeys: [null], lowest: null };
    const c = coverageOf(side, side, { roofs: false, ids: true });
    expect(c.id_deltas).toEqual({
      status: "not_compared",
      reason: "budget",
      before: [],
      after: [],
      not_compared: { before: [null], after: [null] },
    });
    expect(c.elements.status).toBe("compared");
    expect(coverageLines(c)).toContain("  none, comparison budget exhausted (NOT the whole plan): automatic ids");
  });
});
