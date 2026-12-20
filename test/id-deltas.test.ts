/** Automatic id handoff across insertion, deletion, reorder and ambiguous edits. */
import { expect, it } from "vitest";
import { indexStatements } from "../src/analyze/depends.js";
import { idDeltas } from "../src/id-deltas.js";
import { resolvePlan } from "../src/analyze.js";
import { impact, type ImpactReport } from "../src/impact.js";
import {
  bare,
  chairs,
  copies,
  derived,
  doors,
  edits,
  floors,
  invalid,
  marker,
  markers,
  named,
  namedChair,
  namedFirst,
  placed,
  pitched,
  rename,
  reused,
  widened,
  rooms,
  upstairs,
} from "./tables/id-deltas.js";

const two = [3000, 5000];
const three = [1000, ...two];
const reversed = [5000, 3000];

function rows(a: string, b: string) {
  const report = impact(a, b);
  expect(report.ok).toBe(true);
  if (!Array.isArray(report.id_deltas)) throw new Error(report.summary.join("\n"));
  return report.id_deltas;
}

for (const { kind, prefix, draft } of edits) {
  const old = draft(two);
  const more = draft(three);
  const id = (n: number) => `${prefix}_${n}`;
  it(`${kind} insertion reports both the translation and the new occupant of the old id`, () => {
    expect(rows(old, more)).toEqual([
      { level: null, kind, before: id(1), after: id(2), status: "matched", reused: true },
      { level: null, kind, before: id(2), after: id(3), status: "matched", reused: true },
    ]);
  });
  it(`${kind} deletion refuses the removed object and follows the survivors`, () => {
    expect(rows(more, old)).toEqual([
      { level: null, kind, before: id(1), after: null, status: "removed", reused: true },
      { level: null, kind, before: id(2), after: id(1), status: "matched", reused: true },
      { level: null, kind, before: id(3), after: id(2), status: "matched" },
    ]);
  });
  it(`${kind} reorder is a permutation, not a chain of substitutions`, () => {
    expect(rows(old, draft(reversed))).toMatchObject([
      { before: id(1), after: id(2), status: "matched", reused: true },
      { before: id(2), after: id(1), status: "matched", reused: true },
    ]);
  });
}

it("leaves the original positional comparison and the lock verdict alone", () => {
  const report = impact(doors(two), doors(three), { lock: ["door_2"] });
  expect(report.changed.map((c) => [c.id, c.change])).toEqual([
    ["door_1", "moved"],
    ["door_2", "moved"],
    ["door_3", "added"],
  ]);
  expect(report.lock?.refused.map((r) => r.code)).toEqual(["E_LOCK_UNNAMED"]);
  expect(report.summary).toContain("  door door_2 → door_3 (old id reused)");
  expect(impact(doors(two), doors(two))).not.toHaveProperty("id_deltas");
  expect(impact(doors(two), doors(two)).summary.join("\n")).not.toContain("Automatic ids");
});

it("does not report a width change as renumbering or trust a newly written copy of an old id", () => {
  expect(impact(doors(two), widened)).not.toHaveProperty("id_deltas");
  expect(rows(doors(two), reused)).toMatchObject([
    { before: "door_1", status: "undecided", after: null, candidates: ["door_1"] },
  ]);
});

it("reserves written ids, even when the declaration moves, and handles naming on just one side", () => {
  expect(rows(named, namedFirst)).toMatchObject([{ before: "door_2", after: "door_3" }]);
  expect(rows(doors(two), named)).toMatchObject([{ before: "door_1", after: "entry", status: "matched" }]);
  expect(rows(chairs([3000]), namedChair)).toMatchObject([{ before: "chair_1", after: "seat" }]);
  expect(rows(namedChair, chairs([3000]))).toMatchObject([
    { before: "seat", status: "undecided", candidates: ["chair_1"] },
  ]);
});

it("multiset cancellation of identical furniture proves no individual pairing", () => {
  expect(rows(chairs([3000, 3000]), chairs([1000, 3000, 3000]))).toMatchObject([
    { before: "chair_1", status: "undecided", after: null, candidates: ["chair_2", "chair_3"], reused: true },
    { before: "chair_2", status: "undecided", after: null, candidates: ["chair_2", "chair_3"] },
  ]);
});

it("compares all levels independently even when the label and geometry survive on another floor", () => {
  expect(rows(floors(false), floors(true))).toMatchObject([
    { level: 0, kind: "room", before: "room_1", status: "removed", after: null },
    { level: 1, kind: "column", before: "column_1", status: "removed", after: null },
  ]);
  const report = impact(upstairs(two), upstairs(reversed));
  expect(report.changed).toEqual([]);
  expect(report.id_deltas).toMatchObject([
    { level: 2, before: "chair_1", after: "chair_2" },
    { level: 2, before: "chair_2", after: "chair_1" },
  ]);
});

it("can follow a renamed, reordered room but a reused label alone proves nothing", () => {
  expect(rows(rooms(0, 3000), rename)).toMatchObject([
    { before: "room_1", after: "room_2" },
    { before: "room_2", after: "room_1" },
  ]);
  expect(rows(rooms(0, 3000), rooms(6000, 3000))).toMatchObject([
    { before: "room_1", status: "undecided", after: null },
  ]);
});

it.each(["rotate 90", "mirror x"])("follows loop values within each placed component in a %s frame", (frame) => {
  expect(rows(placed(two, frame), placed(reversed, frame)).map((d) => [d.before, d.after])).toEqual([
    ["east.chair_1", "east.chair_2"],
    ["east.chair_2", "east.chair_1"],
    ["west.chair_1", "west.chair_2"],
    ["west.chair_2", "west.chair_1"],
  ]);
});

it("distinguishes calls of a bare component and values of an extension kind", () => {
  expect(rows(bare(two), bare(reversed)).map((d) => d.after)).toEqual(["column_2", "column_1"]);
  expect(impact(markers(two), markers(reversed), { plugins: [marker] }).id_deltas).toMatchObject([
    { kind: "marker", before: "marker_1", after: "marker_2" },
    { kind: "marker", before: "marker_2", after: "marker_1" },
  ]);
});

it("exposes no synthetic wall or opening name and makes no comparison on failure", () => {
  const r = impact(derived(two), derived(reversed));
  expect(r.id_deltas).toMatchObject([{ kind: "furniture" }, { kind: "furniture" }]);
  expect(JSON.stringify(r)).not.toContain("a|b");
  const failed = impact(doors(two), invalid);
  expect(failed.ok).toBe(false);
  expect(failed).not.toHaveProperty("id_deltas");
});

it("refuses the entire translation when the candidate lists exhaust the budget", () => {
  const r = impact(copies(500), copies(501));
  expect(r.ok).toBe(true);
  expect(r.id_deltas).toEqual({ status: "undecided", reason: "budget" });
  expect(r.summary).toContain("Automatic ids undecided (comparison budget exhausted)");
}, 30_000);

// Independent consumer for absolute doors and rectangular rooms. Only the two sources and the serialized
// section cross the boundary. Check the intended point again, including on a silent id.
function translate(a: string, b: string, json: string, allowed: string[], level: number | null = null) {
  const ids: ImpactReport["id_deltas"] = JSON.parse(json);
  function storey(src: string) {
    const r = resolvePlan(src);
    return level === null ? r.ir : r.levels.find((l) => l.level === level)?.ir;
  }
  const old = storey(a),
    next = storey(b);
  if (!old || !next || !Array.isArray(ids)) return null;
  const result: string[] = [];
  for (const id of allowed) {
    const d = ids.find((r) => r.level === level && r.before === id);
    if (d && d.status !== "matched") return null;
    const from = old.elements.find((e) => e.id === id);
    const to = next.elements.find((e) => e.id === (d?.after ?? id));
    if ((from?.kind !== "door" && from?.kind !== "room") || to?.kind !== from.kind) return null;
    if (from.at.x !== to.at.x || from.at.y !== to.at.y) return null;
    result.push(to.id);
  }
  return result;
}

it("hands off a list once, refusing deleted, ambiguous or stale targets", () => {
  const a = doors(two),
    b = doors(three);
  const wire = (x: string, y: string) => JSON.stringify(impact(x, y).id_deltas);
  expect(translate(a, b, wire(a, b), ["door_2", "door_1"])).toEqual(["door_3", "door_2"]);
  expect(translate(b, a, wire(b, a), ["door_2", "door_1"])).toBeNull();
  expect(translate(a, doors(reversed), wire(a, b), ["door_2"])).toBeNull();
  const base = rooms(0, 3000),
    replacement = rooms(6000, 3000);
  expect(translate(base, rename, wire(base, rename), ["room_1"])).toEqual(["room_2"]);
  expect(translate(base, replacement, wire(base, replacement), ["room_1"])).toBeNull();
  expect(translate(floors(false), floors(true), wire(floors(false), floors(true)), ["room_1"], 0)).toBeNull();
  expect(translate(a, reused, wire(a, reused), ["door_1"])).toBeNull();
  const dup = doors([3000, 3000]),
    more = doors([1000, 3000, 3000]);
  expect(translate(dup, more, wire(dup, more), ["door_2"])).toBeNull();
});

it("uses the shared pairing when the row moves by its own pitch", () => {
  const r = impact(pitched(0), pitched(1000));
  expect(r.changed.map((c) => c.change)).toEqual(["moved", "moved", "moved"]);
  expect(r).not.toHaveProperty("id_deltas");
});

it("the shared comparison works on resolved drafts without an impact report", () => {
  const side = (src: string) => {
    const r = resolvePlan(src);
    return { ...r, index: indexStatements(r.plan!) };
  };
  const a = placed(two, "mirror x"),
    b = placed(reversed, "mirror x");
  expect(idDeltas(side(a), side(b))).toEqual(rows(a, b));
});
