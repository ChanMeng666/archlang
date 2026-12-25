/**
 * RM9.575: `diffPlans` pairs the doors, windows and cased openings with no written id as `impact` does, by the
 * place they stand, and a finding above the lowest storey follows its door or piece as one on the lowest does.
 */
import { describe as suite, expect, it } from "vitest";
import { diffPlans, impact } from "../src/index.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";

const plan = (...lines: string[]) => `plan "D" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
const shell = [
  "room id=g at (0,0) size 12000x5000",
  "wall id=n exterior thickness 200 { (0,0) (12000,0) }",
  "wall id=s exterior thickness 200 { (0,5000) (12000,5000) }",
];
const cut = (x: number, { id = "", width = 900, wall = "n", kind = "door", tail = "" } = {}) =>
  `${kind} ${id && `id=${id} `}on ${wall} at ${x} width ${width}${tail}`;
const flat = (...lines: string[]) => plan(...shell, ...lines);
const storeys = (low: string[], up: string[]) =>
  plan(`level 1 { ${[...shell, ...low].join("\n")} }`, `level 2 { ${[...shell, ...up].join("\n")} }`);

type Row = { id?: string; kind: string; change: string; by_number?: true };
const OPENINGS = ["door", "window", "opening"];
const spelled = (rows: readonly Row[]) =>
  rows
    .filter((c) => OPENINGS.includes(c.kind) && c.change !== "moved" && c.change !== "changed")
    .map((c) => [c.kind, c.id, c.change, c.by_number ?? false].join(" "))
    .sort();
/** The opening rows of both reports, which must be the same: `diffPlans` has no row for a door that only slid. */
const both = (a: string, b: string, opts = {}) => {
  const [d, r] = [diffPlans(a, b, opts), impact(a, b, opts)];
  expect([d.ok, r.ok]).toEqual([true, true]);
  expect(spelled(d.openings)).toEqual(spelled(r.changed));
  return spelled(d.openings);
};

suite("`diffPlans` and `impact` say the same of openings with no `id=`", () => {
  // Widths differ, so that a pairing by number reports every one of them as resized.
  const two = (kind: string) => [cut(4000, { kind, width: 800 }), cut(8000, { kind, width: 1000 })];
  const first = (kind: string) => cut(2000, { kind, width: 600 });

  for (const [where, wrap] of [
    ["on one storey", flat],
    ["on the lowest of two", (...lines: string[]) => storeys(lines, two("door"))],
  ] as const)
    it.each(OPENINGS)(`a %s put in ahead, taken out or written in another order, ${where}`, (kind) => {
      const [x, y] = two(kind) as [string, string];
      expect(both(wrap(x, y), wrap(first(kind), x, y))).toEqual([`${kind} ${kind}_1 added false`]);
      expect(both(wrap(first(kind), x, y), wrap(x, y))).toEqual([`${kind} ${kind}_1 removed false`]);
      expect(both(wrap(x, y), wrap(y, x))).toEqual([]);
    });
  it("the same edit on the upper storey is the same rows of `impact`, and none of the lowest storey's", () => {
    const [x, y] = two("door") as [string, string];
    for (const [from, to] of [
      [
        [x, y],
        [first("door"), x, y],
      ],
      [
        [first("door"), x, y],
        [x, y],
      ],
      [
        [x, y],
        [y, x],
      ],
    ]) {
      expect(both(storeys([x], from!), storeys([x], to!))).toEqual([]);
      const r = impact(storeys([x], from!), storeys([x], to!));
      expect(spelled(r.other_storeys?.[0]?.changed ?? [])).toEqual(both(flat(...from!), flat(...to!)));
    }
  });
  it.each(["rotate 90", "mirror x"])("in a part placed with %s", (how) => {
    const part = (...lines: string[]) =>
      plan(`component c() { ${[...shell, ...lines].join("\n")} }`, `place c() as u at (20000,20000) ${how}`);
    expect(both(part(...two("door")), part(first("door"), ...two("door")))).toEqual(["door u.door_1 added false"]);
  });
  it("a row names the wall and the figures of its own door", () => {
    // Two slid 100 mm and one was put in ahead, so only an order says which became which.
    const x = cut(4000, { width: 800 });
    const [a, b] = [flat(x, cut(6000), cut(8000)), flat(first("door"), x, cut(6100), cut(8100))];
    const d = diffPlans(a, b);
    expect(d.openings.map((o) => [o.id, o.change, o.widthBeforeMm, o.widthAfterMm, o.by_number])).toEqual([
      ["door_1", "resized", 800, 600, true],
      ["door_2", "resized", 900, 800, true],
      ["door_4", "added", undefined, 900, true],
    ]);
    // The mark is explained once, in the words `impact` uses.
    const note = d.summary.filter((s) => s.startsWith("(each door with no id="));
    expect(note).toHaveLength(1);
    expect(impact(a, b).summary.map((s) => s.trim())).toContain(note[0]);
  });
  it("those only an order pairs are marked, also where the door that moved has no row", () => {
    // Every door slid, so nothing tells which is new: `diffPlans` lists the added one alone.
    const [a, b] = [flat(cut(4000), cut(8000)), flat(cut(2500), cut(4500), cut(8500))];
    expect(both(a, b)).toEqual(["door door_3 added true"]);
  });
  it("where one is left on each side there is nothing to mistake it for, and no mark", () => {
    const [x, y] = two("door") as [string, string];
    // Moved to the other wall and wider: nothing but the count says that it is the same door.
    const other = cut(3000, { width: 1100, wall: "s" });
    for (const [a, b, id] of [
      [flat(y), flat(other), "door_1"],
      [flat(x, y), flat(x, other), "door_2"],
    ] as const) {
      expect(both(a, b)).toEqual([`door ${id} resized false`]);
      expect(diffPlans(a, b).summary.filter((s) => !s.startsWith("Walk to"))).toEqual([
        `door ${id} width 1000 mm → 1100 mm`,
        `door ${id} re-hosted: wall "n" → wall "s"`,
      ]);
    }
  });
  it("an `id=` written on a numbered door is no change; one taken off again is another door, as for a lock", () => {
    const [x, y] = two("door") as [string, string];
    const named = cut(4000, { width: 800, id: "e" });
    expect(both(flat(x, y), flat(named, y))).toEqual([]);
    expect(both(flat(named, y), flat(x, y)).map((r) => r.replace(/ (true|false)$/, ""))).toEqual([
      "door door_1 added",
      "door e removed",
    ]);
  });
  it("one number can stand on two rows: the door that is gone, and the one that has it now", () => {
    const on = (wall: string, ...lines: string[]) =>
      plan(shell[0]!, `wall id=${wall} exterior thickness 200 { (0,0) (12000,0) }`, ...lines);
    const kept = (wall: string) => cut(4000, { width: 700, wall });
    const d = diffPlans(on("n", cut(2000), kept("n")), on("m", kept("m")));
    expect(d.openings.map((o) => [o.id, o.change])).toEqual([
      ["door_1", "removed"],
      ["door_1", "rehosted"],
    ]);
  });
  it("a deleted door whose number is written on a window now is gone, and marked as in `impact`", () => {
    const [a, b] = [flat(cut(4000)), flat(cut(8000, { kind: "window", id: "door_1" }))];
    expect(spelled(diffPlans(a, b).openings)).toEqual(["door door_1 removed true", "window door_1 added false"]);
    expect(impact(a, b).changed.map((c) => [c.id, c.by_number])).toEqual([["door_1", true]]);
  });
  it("lowest storeys of other numbers, and a kind a plugin replaced, pair by number and say so", () => {
    const on = (n: number, ...lines: string[]) => plan(`level ${n} { ${[...shell, ...lines].join("\n")} }`);
    const rows = ["door door_1 resized true", "door door_2 resized true", "door door_3 added true"];
    expect(both(on(1, ...two("door")), on(2, first("door"), ...two("door")))).toEqual(rows);
    const core = BUILTIN_REGISTRY.byKind.get("door")!;
    const plugins = [{ ...core, resolve: ((n, c) => core.resolve(n, c)) as typeof core.resolve }];
    expect(both(flat(...two("door")), flat(first("door"), ...two("door")), { plugins })).toEqual(rows);
  });
  it("with every id written nothing is marked, whatever changed", () => {
    const [x, y] = [cut(4000, { id: "x" }), cut(8000, { id: "y" })];
    const d = diffPlans(flat(x, y), flat(cut(2000, { id: "z" }), cut(4000, { id: "x", width: 700 })));
    expect(d.openings.map((o) => [o.id, o.change])).toEqual([
      ["x", "resized"],
      ["y", "removed"],
      ["z", "added"],
    ]);
    expect(JSON.stringify(d)).not.toContain("by_number");
    expect(d.summary.join()).not.toContain("order written");
  });
  it("a window with a written sill that only got another number has no row", () => {
    const w = (x: number) => cut(x, { kind: "window", tail: " sill 800 head 2000" });
    const r = impact(flat(w(4000), w(8000)), flat(w(2000), w(4000), w(8000)));
    expect(r.changed.map((c) => [c.id, c.change])).toEqual([["window_1", "added"]]);
  });
});

suite("a finding above the lowest storey follows its door or piece", () => {
  const told = (r: ReturnType<typeof impact>) => [
    r.diagnostics.broke.map((d) => d.code),
    r.diagnostics.healed.map((d) => [d.code, d.element]),
  ];
  const up = (...lines: string[]) => storeys([], lines);
  const narrow = cut(4000, { width: 300 });

  it("a door", () => {
    const r = impact(up(narrow, cut(8000)), up(cut(2000), narrow, cut(8000)));
    expect(told(r)).toEqual([[], []]);
    const gone = impact(up(narrow, cut(8000)), up(cut(8000)));
    expect(gone.diagnostics.healed).toContainEqual(
      expect.objectContaining({ code: "W_DOOR_CLEARANCE", element: "door_1", level: 2 }),
    );
  });
  it("a door of a part that stands on both storeys, by the door on its own storey", () => {
    const src = (...ahead: string[]) =>
      plan(
        `component c() { ${[...shell, narrow].join("\n")} }`,
        "level 1 { place c() as u at (0,0) }",
        `level 2 { ${[...ahead, "place c() as u at (0,0)"].join("\n")} }`,
      );
    const r = impact(src(), src("room id=k at (0,9000) size 3000x3000"));
    expect(told(r).flat().join()).not.toContain("W_DOOR_CLEARANCE");
  });
  it("a written id of a part placed under another name on each storey: the storey's own name", () => {
    const src = (...low: string[]) =>
      plan(
        `component c() { ${[...shell, cut(4000, { width: 300, id: "x" })].join("\n")} }`,
        `level 1 { ${["room id=k at (0,9000) size 3000x3000", ...low].join("\n")} }`,
        "level 2 { place c() as b at (0,0) }",
      );
    const r = impact(src("place c() as a at (0,0)"), src());
    const found = [...r.diagnostics.broke, ...r.diagnostics.healed].filter((d) => d.code === "W_DOOR_CLEARANCE");
    expect(found.map((d) => [d.level, d.element])).toEqual([[1, "a.x"]]);
  });
  it("furniture, as on the lowest storey", () => {
    const bed = (x: number) => `furniture bed at (${x},300) size 900x2000`;
    // The second bed stands in the wall; another put in ahead gives it a new number.
    const stuck = "furniture bed at (11600,300) size 900x2000";
    const [a, b] = [
      [bed(2000), stuck],
      [bed(500), bed(2000), stuck],
    ] as const;
    const alone = impact(flat(...a), flat(...b));
    expect(alone.diagnostics.unchanged_count).toBeGreaterThan(0);
    const r = impact(up(...a), up(...b));
    expect(told(r)).toEqual(told(alone));
  });
  it("a loop split in two keeps its findings", () => {
    const loop = (list: string) => `for x in [${list}] { furniture bed at (x,300) size 900x2000 }`;
    const [a, b] = [[loop("2000, 11600")], [loop("2000"), loop("11600")]] as const;
    expect(impact(up(...a), up(...a)).diagnostics.unchanged_count).toBeGreaterThan(0);
    expect(told(impact(up(...a), up(...b)))).toEqual([[], []]);
  });
});
