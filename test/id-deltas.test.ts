/** Automatic id handoff across insertion, deletion, reorder and ambiguous edits. */
import { expect, it } from "vitest";
import { indexStatements } from "../src/analyze/depends.js";
import { idDeltas } from "../src/id-deltas.js";
import { resolvePlan } from "../src/analyze.js";
import { measure, measureControls, translate, wire } from "./helpers/id-handoff.js";
import { impact } from "../src/impact.js";
import { makeVirtualWorld } from "../src/world.js";
import {
  kinds,
  disputes,
  imported,
  list,
  split,
  lostName,
  unmatched,
  relabelPlace,
  windows,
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
  plan,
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
  const ids = report.id_deltas;
  return ids.map((row) => {
    if (row.status !== "undecided" || typeof row.candidates !== "number") return row;
    const group = ids[row.candidates];
    if (group?.status !== "undecided" || !Array.isArray(group.candidates)) throw new Error("invalid reference");
    return { ...row, candidates: group.candidates };
  });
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

// The lowest storey fingerprints the value before the building-wide id comparison.
// The upper storey reaches the value through that comparison alone.
for (const floor of ["lowest", "upper"]) {
  for (const via of ["direct", "two objects", "array"]) {
    it(`refuses a plugin cycle via ${via} on the ${floor} storey`, () => {
      const plugin: typeof marker = {
        ...marker,
        resolve(node, ctx) {
          const value: { ref?: unknown } = {};
          value.ref = via === "direct" ? value : via === "array" ? [value] : { a: { b: value } };
          return { ...marker.resolve(node, ctx), value };
        },
      };
      const level = floor === "lowest" ? 0 : 1;
      const source = plan(`level 0 { column id=post at (0,0) size 200x200 ${level === 0 ? "marker (1000,0)" : ""} }
level 1 { column at (0,0) size 200x200 ${level === 1 ? "marker (1000,0)" : ""} }`);
      const report = impact(source, source, { plugins: [plugin], lock: ["post"] });
      expect(report.ok).toBe(true);
      expect(report.id_deltas).toEqual({ status: "undecided", reason: "budget" });
      expect(report.coverage.id_deltas).toMatchObject({ status: "not_compared", reason: "budget" });
      expect(report.summary).toContain("Automatic ids undecided (comparison budget exhausted)");
      expect(translate(wire(report), ["marker_1"], level)).toBeNull();
      expect(report.lock).toMatchObject({ checked: level === 1, ok: level === 1 });
      expect(report.coverage.elements.status).toBe(level === 0 ? "not_compared" : "compared");
      expect(report.summary).toContain(
        level === 0 ? "Elements not compared (plugin value exceeds comparison budget)" : "Changed (0): none",
      );
      expect(report.summary).toContain(
        level === 0 ? "Locked (1): not checked, elements not compared" : "Locked (1): none changed",
      );
      expect(JSON.parse(JSON.stringify(report)).id_deltas).toEqual(report.id_deltas);
    }, 30_000);
  }
}

function withValue(value: unknown): typeof marker {
  return { ...marker, resolve: (node, ctx) => ({ ...marker.resolve(node, ctx), value }) };
}

it("allows a shared child but refuses back edges through either side of a map or through a set", () => {
  const src = markers(two);
  const child = { x: 1 };
  const shared = new Map([[child, new Set([child])]]);
  const report = impact(src, markers(reversed), { plugins: [withValue(shared)] });
  expect(report.id_deltas).toMatchObject([{ after: "marker_2" }, { after: "marker_1" }]);
  const key = new Map();
  key.set(key, child);
  const val = new Map();
  val.set(child, val);
  const set = new Set();
  set.add(set);
  for (const value of [key, val, set]) {
    const r = impact(src, src, { plugins: [withValue(value)] });
    expect(r.id_deltas).toEqual({ status: "undecided", reason: "budget" });
  }
});

it("bounds the active plugin path, including the resolved element itself", () => {
  const src = markers([0]);
  let value: unknown = 0;
  for (let i = 0; i < 255; i++) value = [value];
  const at = impact(src, src, { plugins: [withValue(value)] });
  expect(at.ok).toBe(true);
  expect(at.coverage.id_deltas.status).toBe("compared");
  expect(at).not.toHaveProperty("id_deltas");
  const over = impact(src, src, { plugins: [withValue([value])] });
  expect(over.id_deltas).toEqual({ status: "undecided", reason: "budget" });
});

it("bounds both the element and keep comparisons across 5000 elements per draft", () => {
  const src = plan(`room id=a at (0,0) size 4000x3000
keep min clear a 2000
for i in 0..4999 { marker (i,0) }`);
  // Each copy costs at least 2 * 256 steps in either pass. Each draft
  // fits alone. Together even the array items exceed 5,000,000 steps.
  const at = { x: 0, y: 0, nested: new Map([[1, new Set([2])]]), data: Array(256).fill(1) };
  const plugin: typeof marker = { ...marker, resolve: (node, ctx) => ({ ...marker.resolve(node, ctx), at }) };
  const report = impact(src, src, { plugins: [plugin] });
  expect(report.ok).toBe(true);
  expect(report.id_deltas).toEqual({ status: "undecided", reason: "budget" });
  expect(report.coverage.elements.reason).toBe("budget");
  expect(report.coverage.keeps.reason).toBe("budget");
  expect(report.coverage.totals.status).toBe("compared");
}, 30_000);

it("keeps the independent roof row visible when only the after draft has a cycle", () => {
  const value: unknown[] = [];
  value.push(value);
  const roof = (d: number) => `roof polygon (0,0) (4000,0) (4000,${d}) (0,${d}) ridge x pitch 30 eaves 2500`;
  const r = impact(plan(roof(3000)), plan(`${roof(4000)}\nmarker (0,0)`), { plugins: [withValue(value)] });
  expect(r.ok).toBe(true);
  expect(r.id_deltas).toEqual({ status: "undecided", reason: "budget" });
  expect(r.changed).toEqual([]);
  expect(r.roofs).toMatchObject([{ id: "roof_1", change: "resized" }]);
  expect(r.summary).toContain("Roofs (1):");
  expect(r.summary).not.toContain("Changed (0): none");
  expect(r.coverage.roofs.not_read).toContain("roof.status");
});

it("refuses an upper plugin point read by a keep without losing a lowest-storey change", () => {
  const at: { x: number; y: number; ref?: unknown } = { x: 0, y: 0 };
  at.ref = at;
  const plugin: typeof marker = { ...marker, resolve: (node, ctx) => ({ ...marker.resolve(node, ctx), at }) };
  const draft = (x: number) =>
    plan(`level 0 { column id=post at (${x},0) size 200x200 }
level 1 {
  room id=a at (0,0) size 4000x3000
  keep min clear a 2000
  marker (1000,0)
}`);
  const r = impact(draft(0), draft(500), { plugins: [plugin], lock: ["post"] });
  expect(r.ok).toBe(true);
  expect(r.lock).toMatchObject({ checked: true, ok: false });
  expect(r.changed).toContainEqual(expect.objectContaining({ id: "post", change: "moved" }));
  expect(r.coverage.keeps).toMatchObject({ status: "not_compared", reason: "budget" });
  expect(r).not.toHaveProperty("keeps");
  expect(r.id_deltas).toEqual({ status: "undecided", reason: "budget" });
});

it("exposes no synthetic wall or opening name and makes no comparison on failure", () => {
  const r = impact(derived(two), derived(reversed));
  expect(r.id_deltas).toMatchObject([{ kind: "furniture" }, { kind: "furniture" }]);
  expect(JSON.stringify(r)).not.toContain("a|b");
  const failed = impact(doors(two), invalid);
  expect(failed.ok).toBe(false);
  expect(failed).not.toHaveProperty("id_deltas");
});

it("refuses the entire translation when expanded statement spans exhaust the budget", () => {
  const r = impact(copies(500), copies(501));
  expect(r.ok).toBe(true);
  expect(r.id_deltas).toEqual({ status: "undecided", reason: "budget" });
  expect(r.coverage.id_deltas).toMatchObject({ status: "not_compared", reason: "budget" });
  expect(r.coverage.roofs.status).toBe("compared");
  expect(translate(wire(r), ["column_1"])).toBeNull();
  expect(r.summary).toContain("Automatic ids undecided (comparison budget exhausted)");
}, 30_000);

it("charges both parameter spellings on every call reread in another scope", () => {
  // The named row first sees the caller's bay. The same row in the
  // whole-file scope sees the module's bay. Only the name length changes.
  const calls = 500;
  const compare = (length: number) => {
    const name = "p".repeat(length);
    const bay = `component bay(${name}) { column at (0,0) size 200x200 }`;
    const world = makeVirtualWorld({
      "kit.arch": plan(`${bay}
component row() { ${"bay(0)\n".repeat(calls)} }
column at (500,0) size 200x200`),
    });
    const src = plan(`import "kit.arch": row
import "kit.arch" as kit
${bay}
kit()`);
    const r = impact(src, src, { world });
    expect(r.ok).toBe(true);
    return r.id_deltas;
  };
  // Two drafts * 500 calls * two names. At 2500 characters those
  // comparisons alone cost 5,000,000, even when the names are equal.
  expect(compare(2000)).toBeUndefined();
  expect(compare(2500)).toEqual({ status: "undecided", reason: "budget" });
}, 30_000);

// The transport binds a response to a request. An unrelated JSON report
// cannot itself say which two sources were submitted.
function reply(a: string, b: string) {
  return { a, b, json: wire(impact(a, b)) };
}
function receive(a: string, b: string, r: ReturnType<typeof reply>, allowed: string[], level: number | null = null) {
  return a === r.a && b === r.b ? translate(r.json, allowed, level) : null;
}

it("hands off a list once, refusing deleted, ambiguous or stale targets", () => {
  const a = doors(two),
    b = doors(three);
  expect(receive(a, b, reply(a, b), ["door_2", "door_1"])).toEqual(["door_3", "door_2"]);
  expect(receive(b, a, reply(b, a), ["door_2", "door_1"])).toBeNull();
  expect(receive(a, doors(reversed), reply(a, b), ["door_2"])).toBeNull();
  const swapped = doors(reversed);
  expect(receive(a, swapped, reply(a, swapped), ["door_2"])).toEqual(["door_1"]);
  const [, , original, filtered] = disputes[1]!;
  expect(receive(original, filtered, reply(original, filtered), ["column_2"])).toBeNull();
  const base = rooms(0, 3000),
    replacement = rooms(6000, 3000);
  expect(receive(base, rename, reply(base, rename), ["room_1"])).toEqual(["room_2"]);
  expect(receive(base, replacement, reply(base, replacement), ["room_1"])).toBeNull();
  expect(receive(floors(false), floors(true), reply(floors(false), floors(true)), ["room_1"], 0)).toBeNull();
  expect(receive(a, reused, reply(a, reused), ["door_1"])).toBeNull();
  const dup = doors([3000, 3000]),
    more = doors([1000, 3000, 3000]);
  expect(receive(dup, more, reply(dup, more), ["door_2"])).toBeNull();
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

it("refuses each disputed id individually, even if another row would also stop the request", () => {
  for (const [a, b, ids] of [
    [list([1000, 5000, 9000]), list([5200, 9000]), ["chair_1", "chair_2", "chair_3"]],
    [bare([1000, 5000]), bare([5200]), ["column_1", "column_2"]],
    [...lostName, ["door_1"]],
    [...split, ["room_1"]],
    [windows(2), windows(1), ["window_1", "window_2"]],
    [...relabelPlace, ["west.chair_1", "west.chair_2"]],
  ] as const) {
    const r = impact(a, b);
    expect(r.ok).toBe(true);
    for (const id of ids) {
      expect(translate(wire(r), [id])).toBeNull();
      expect(r.id_deltas).toContainEqual(expect.objectContaining({ before: id, status: "undecided", after: null }));
    }
  }
  expect(rows(...unmatched)).toEqual([
    { level: 2, kind: "furniture", before: "chair_1", status: "undecided", after: null, candidates: [] },
  ]);
  expect(translate(wire(impact(...unmatched)), ["chair_1"], 2)).toBeNull();
  expect(translate(wire(impact(doors(two), invalid)), ["door_1"])).toBeNull();
  expect(translate(wire(impact(pitched(0), pitched(1000))), ["chair_1", "chair_2"])).toEqual(["chair_1", "chair_2"]);
});

for (const kind of kinds)
  it(`${kind[0]} hands off only the intended pieces in the seeded sweep`, () => {
    const counts = measure(kind);
    expect(counts.pairs + counts.rejected).toBe(140);
    expect(counts.matched).toBeGreaterThan(0);
    expect(counts.silent).toBeGreaterThan(0);
  }, 60_000);

it("shares one candidate list on the wire and in the summary", () => {
  const report = impact(windows(20), windows(19));
  expect(report.ok).toBe(true);
  const ids = report.id_deltas;
  if (!Array.isArray(ids)) throw new Error("expected rows");
  expect(ids).toHaveLength(20);
  expect(ids[0]).toMatchObject({ status: "undecided", candidates: expect.arrayContaining(["window_1", "window_19"]) });
  expect(ids.slice(1).every((d) => d.status === "undecided" && d.candidates === 0)).toBe(true);
  expect(report.summary.filter((s) => s.includes("same candidates as window_1"))).toHaveLength(19);
});

it("lists the survivors once when one of thousands of identical windows disappears", () => {
  const side = (n: number) => {
    const r = resolvePlan(windows(n));
    return { ...r, index: indexStatements(r.plan!) };
  };
  const bytes = (n: number) => {
    const ids = idDeltas(side(n), side(n - 1));
    if (!Array.isArray(ids)) throw new Error("missing comparison");
    expect(ids).toHaveLength(n);
    const group = ids[0];
    if (group?.status !== "undecided" || !Array.isArray(group.candidates)) throw new Error("missing candidates");
    expect(new Set(group.candidates).size).toBe(n - 1);
    expect(ids.slice(1).every((d) => d.status === "undecided" && d.candidates === 0)).toBe(true);
    return Buffer.byteLength(JSON.stringify(ids));
  };
  expect(bytes(2000)).toBeLessThan(6 * bytes(400));
}, 60_000);

for (const [name, ids, a, b] of disputes)
  it(name + " refuses every disputed slot", () => {
    expect(rows(a, b)).toEqual(
      ids.map((before) => ({
        level: null,
        kind: before.startsWith("window") ? "window" : "column",
        before,
        status: "undecided",
        after: null,
        candidates: ids,
      })),
    );
  });

for (const [name, files, ids, a, b] of imported)
  it(name + (ids.length ? " refuses every disputed slot" : " stays quiet"), () => {
    const report = impact(a, b, { world: makeVirtualWorld(files) });
    expect(report.ok).toBe(true);
    const found = report.id_deltas ?? [];
    if (!Array.isArray(found)) throw new Error(report.summary.join("\n"));
    expect(found.map((d) => [d.before, d.status, d.after])).toEqual(ids.map((id) => [id, "undecided", null]));
  });

// A matching site and address do not identify the expansion that produced it.
// Pair each conservative refusal with a change that can switch that expansion.
const doubtful = { before: "west.column_1", status: "undecided", after: null };

it("keeps a translated plain body undecided, including when another place takes the same alias", () => {
  const block = "component block() { column at (0,0) size 200x200 }";
  const place = (x: number) => `place block() as west at (${x},0)`;
  const direct = (x: number) => plan(`${block}\n${place(x)}`);
  const branch = (k: number) => plan(`${block}\nif ${k} == 0 { ${place(0)} } else { ${place(500)} }`);
  expect(rows(direct(0), direct(500))).toMatchObject([doubtful]);
  expect(rows(branch(0), branch(1))).toMatchObject([doubtful]);
});

it("keeps shadowed names undecided when an outer binding may be captured before a local let", () => {
  const draft = (k: number, initial: string) =>
    plan(`let K = ${k}
component block() {
  let K = ${initial}
  for i in K..K+1 { column at (i*500,0) size 200x200 }
}
place block() as west at (0,0)`);
  expect(rows(draft(0, "0"), draft(1, "0"))).toMatchObject([doubtful]);
  expect(rows(draft(0, "K"), draft(1, "K"))).toMatchObject([doubtful]);
});

it("keeps a new whole-file alias undecided even at the same path, which can have a different body", () => {
  const draft = (name: string) => plan(`import "kit.arch" as ${name}\nplace ${name}() as west at (0,0)`);
  const world = (k: number) =>
    makeVirtualWorld({ "kit.arch": plan(`for i in ${k}..${k + 1} { column at (0,0) size 200x200 }`) });
  for (const k of [0, 1]) {
    const r = impact(draft("first"), draft("second"), { beforeWorld: world(0), world: world(k) });
    expect(r.ok).toBe(true);
    expect(r.id_deltas).toMatchObject([doubtful]);
  }
});

for (const kind of kinds)
  it(kind[0] + " checks control edits against source tokens", () => {
    const ordinary = measureControls(kind);
    expect(ordinary).toBe(
      kind[0] === "section" ? 2 : kind[0] === "column" ? 5 : kind[0] === "roof" || kind[0] === "roof_window" ? 3 : 4,
    );
  }, 60_000);
