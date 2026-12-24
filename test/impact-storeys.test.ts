/**
 * Card RM9.504: `impact` compares every storey both plans have. `changed` stays the lowest storey's and
 * `other_storeys` holds the rest, so a plan of one storey reports exactly what it did.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { impact } from "../src/impact.js";
import { coverageOf } from "../src/impact-coverage.js";
import { marker } from "./tables/id-deltas.js";

const room = (id: string, w = 4000, x = 0) => `room id=${id} at (${x},0) size ${w}x3000 label "${id}"`;
const flat = (...lines: string[]) => `plan "S" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
const storeys = (...ls: Array<[number, ...string[]]>) =>
  flat(...ls.map(([n, ...lines]) => `level ${n} {\n    ${lines.join("\n    ")}\n  }`));
/** `[level, [id, change][]]` of each entry. */
const rows = (r: ReturnType<typeof impact>) =>
  (r.other_storeys ?? []).map((s) => [s.level, s.changed.map((c) => [c.id, c.change])]);

suite("impact compares every storey", () => {
  it("an upper storey's entry is what the same edit reports on a plan of that storey alone", () => {
    const body = (w: number) => [
      `let W = ${w}`,
      "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,3000) (0,3000) close }",
      "wall id=p partition thickness 100 { (4000,0) (4000,3000) }",
      'room id=a at (0,0) size W x 3000 label "A"',
      'room id=b right-of a size 8000-W x 3000 label "B"',
      "furniture bed id=f at (300,300) size 900x2000",
      "door id=d at (4000,1500) width 900 wall p",
    ];
    const alone = impact(flat(...body(4000)), flat(...body(4500)));
    const up = (w: number) => storeys([0, room("g", 8000)], [1, ...body(w)], [2, room("top", 8000)]);
    const r = impact(up(4000), up(4500));
    expect([alone.ok, r.ok, r.changed, r.held]).toEqual([true, true, [], []]);
    expect(alone.changed.map((c) => c.id)).toEqual(expect.arrayContaining(["a", "b"]));
    expect(alone.held.length).toBeGreaterThan(0);
    // The storey above it did not change, so it has no entry; the coverage says it was read.
    expect(r.other_storeys).toEqual([{ level: 1, changed: alone.changed, held: alone.held, totals: alone.totals }]);
    expect(r.coverage.other_storeys).toMatchObject({ status: "compared", before: [1, 2], after: [1, 2] });
    expect(r.coverage.other_storeys).not.toHaveProperty("not_compared");
    expect(r.totals?.area_m2.delta).toBe(0);
    expect(r.summary).toContain(`Changed on level 1 (${alone.changed.length}):`);
    expect(r.summary).toContain(`Held on level 1 (${alone.held.length}):`);
  });

  it("one id on two storeys, both edited: each storey has its own row", () => {
    const r = impact(
      storeys([1, room("a")], [2, room("a", 5000)]),
      storeys([1, room("a", 4500)], [2, room("a", 5200)]),
    );
    expect(r.changed.map((c) => [c.id, c.area_m2?.delta])).toEqual([["a", 1.5]]);
    expect(r.other_storeys?.map((s) => [s.level, s.changed[0]?.area_m2?.delta, s.totals.area_m2.delta])).toEqual([
      [2, 0.6, 0.6],
    ]);
  });

  it("a storey only one side has is not compared, and is named", () => {
    const one = storeys([1, room("a")]);
    const r = impact(one, storeys([1, room("a")], [2, room("b")]));
    expect("other_storeys" in r).toBe(false);
    expect(r.coverage.other_storeys).toEqual({
      status: "not_compared",
      reason: "no_common_storey",
      before: [],
      after: [],
      not_compared: { before: [], after: [2] },
    });
    const three = impact(
      storeys([1, room("a")], [2, room("b")]),
      storeys([1, room("a")], [2, room("b", 4500)], [3, room("c")]),
    );
    expect(rows(three)).toEqual([[2, [["b", "resized"]]]]);
    expect(three.coverage.other_storeys?.not_compared).toEqual({ before: [], after: [3] });
  });

  it("lowest storeys of different numbers: the storey both have is still compared with itself", () => {
    const r = impact(storeys([0, room("k")], [1, room("a")]), storeys([1, room("a", 4500)]));
    expect(rows(r)).toEqual([[1, [["a", "resized"]]]]);
    expect(r.coverage.other_storeys).toMatchObject({
      before: [1],
      after: [1],
      not_compared: { before: [0], after: [] },
    });
  });

  it("a roof above the lowest storey stays in `roofs` and is not said twice", () => {
    const roof = (d: number) => `roof polygon (0,0) (4000,0) (4000,${d}) (0,${d}) ridge x pitch 30 eaves 2500`;
    const r = impact(
      storeys([1, room("a")], [2, room("b"), roof(3000)]),
      storeys([1, room("a")], [2, room("b"), roof(3500)]),
    );
    expect(r.roofs).toMatchObject([{ level: 2, change: "resized" }]);
    expect(r.other_storeys).toBeUndefined();
  });

  it("unnamed furniture and walls from rooms are followed upstairs as they are below", () => {
    const body = (extra: string[], label = "B") => [
      room("a"),
      room("b", 4000, 4000).replace('"b"', `"${label}"`),
      "walls from rooms exterior 200 partition 100",
      ...extra,
      "furniture bed at (300,300) size 900x2000",
    ];
    const x = body([]);
    const y = body(["furniture desk at (5000,300) size 1200x600"], "C");
    const alone = impact(flat(...x), flat(...y));
    const r = impact(storeys([0, room("g")], [1, ...x]), storeys([0, room("g")], [1, ...y]));
    expect(alone.changed.length).toBeGreaterThan(0);
    expect(r.other_storeys?.[0]?.changed).toEqual(alone.changed);
  });

  it("a lock still reads the lowest storey only", () => {
    const x = storeys([1, room("a")], [2, room("a")]);
    const r = impact(x, storeys([1, room("a")], [2, room("a", 4500)]), { lock: ["a"] });
    expect(r.lock).toMatchObject({ ok: true, lowest_only: ["a"] });
    expect(rows(r)).toEqual([[2, [["a", "resized"]]]]);
  });

  it("a spent budget is said for the other storeys only", () => {
    const side = { storeys: [1, 2], lowest: 1 };
    const c = coverageOf(side, side, { roofs: false, ids: false, others: true });
    expect(c.other_storeys).toEqual({
      status: "not_compared",
      reason: "budget",
      before: [],
      after: [],
      not_compared: { before: [2], after: [2] },
    });
    expect(c.elements.status).toBe("compared");
  });

  it("a storey that exhausts the step budget: none is given, and the report and its text say why", () => {
    // A value that contains itself cannot be read to its end.
    const plugin: typeof marker = {
      ...marker,
      resolve(node, ctx) {
        const value: { ref?: unknown } = {};
        value.ref = value;
        return { ...marker.resolve(node, ctx), value };
      },
    };
    const src = (w: number) => storeys([1, room("a", w)], [2, room("b", w), "marker (1000,0)"], [3, room("c", w)]);
    const r = impact(src(4000), src(4500), { plugins: [plugin] });
    expect([r.ok, r.changed.map((c) => c.id), "other_storeys" in r]).toEqual([true, ["a"], false]);
    expect(r.coverage.other_storeys).toEqual({
      status: "not_compared",
      reason: "budget",
      before: [],
      after: [],
      not_compared: { before: [2, 3], after: [2, 3] },
    });
    expect(r.summary).toContain(
      "  none, comparison budget exhausted (NOT levels 2, 3): the same on the other storeys, automatic ids",
    );
  }, 30_000);

  it("every shipped plan of several storeys, against itself: no entry, every storey read", () => {
    for (const f of ["two-storey", "garden-house"]) {
      const src = readFileSync(join(__dirname, `../examples/${f}.arch`), "utf8");
      const r = impact(src, `# a comment\n${src}`);
      expect([f, r.ok, r.changed, "other_storeys" in r]).toEqual([f, true, [], false]);
      expect(r.coverage.other_storeys).not.toHaveProperty("not_compared");
    }
  });
});
