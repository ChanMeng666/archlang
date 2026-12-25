/**
 * RM9.458 (3), RM9.470 (2) and (6): what a comparison says of a room that changed and was relabeled, of a
 * locked wall whose material changed, and of an element whose id changed only because of its neighbours.
 */
import { describe as suite, expect, it } from "vitest";
import { diffPlans, impact } from "../src/index.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";

const plan = (...lines: string[]) => `plan "R" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
const ground = "room id=g at (0,0) size 12000x5000";
const shown = (a: string, b: string, kinds: string[]) => {
  const r = impact(a, b);
  expect(r.ok).toBe(true);
  return r.changed.filter((c) => kinds.includes(c.kind)).map((c) => [c.name, c.change, c.detail]);
};

suite("a room that changed and was relabeled (RM9.458)", () => {
  const src = (label: string, w: number, x = 0) => plan(`room id=a at (${x},0) size ${w}x3000${label}`);
  it.each([
    ["resized", src(' label "Z"', 3500), 'resized (9 m² → 10.5 m²; right edge +500 mm); relabeled "Z"'],
    ["moved", src(' label "Z"', 3000, 500), 'moved 500 mm right; relabeled "Z"'],
    ["resized, its label taken away", src("", 3500), 'resized (9 m² → 10.5 m²; right edge +500 mm); relabeled ""'],
    ["resized only", src(' label "A"', 3500), "resized (9 m² → 10.5 m²; right edge +500 mm)"],
  ])("%s", (_, after, detail) => {
    const r = impact(src(' label "A"', 3000), after);
    expect(r.changed.map((c) => c.detail)).toEqual([detail]);
    expect(r.summary).toContain(`  room a ${detail}`);
  });
  it("reads the two rooms the diff paired, not the ones that share a number", () => {
    const bath = 'room at (15000,0) size 2000x2000 label "Bath"';
    const hall = 'room at (0,0) size 3000x3000 label "Hall"';
    const kitchen = (w: number, y = 0) => `room at (3000,${y}) size ${w}x3000 label "Kitchen"`;
    // Before, `room_3` is the Study; after, it is the Kitchen.
    const study = 'room at (8000,0) size 5000x5000 label "Study"';
    const detail = (after: string) =>
      impact(plan(hall, kitchen(3000), study), after).changed.find((c) => c.id === "room_3")!.detail;
    expect(detail(plan(bath, hall, kitchen(3500), study))).toBe("resized (9 m² → 10.5 m²; right edge +500 mm)");
    expect(detail(plan(bath, hall, kitchen(3000, 1000), study))).toBe("moved 1000 mm down");
  });
});

suite("a locked wall's material and hatch (RM9.470)", () => {
  const wall = (tail: string, x = 3000) =>
    plan(ground, `wall id=w partition thickness 100 ${tail} { (${x},0) (${x},5000) }`);
  it.each([
    ["material", "", "material brick", 'Locked wall "w" material poche → brick.'],
    ["hatch scale", "material brick", "material brick scale 2", 'Locked wall "w" hatch scale 1 → 2.'],
    ["hatch angle", "material brick", "material brick angle 30", 'Locked wall "w" hatch angle 0 → 30.'],
  ])("%s", (_, a, b, message) => {
    for (const [p, q] of [
      [wall(a), wall(b)],
      [wall(b), wall(a)],
    ] as const)
      expect(impact(p, q, { lock: ["w"] }).lock).toMatchObject({ ok: false, checked: true, violations: [{ id: "w" }] });
    expect(impact(wall(a), wall(b), { lock: ["w"] }).lock!.violations[0]!.message).toBe(message);
    // The report without a lock has no row for it, and still says so.
    expect(impact(wall(a), wall(b)).changed).toEqual([]);
  });
  it("the default material written out is no change", () => {
    expect(impact(wall(""), wall("material poche"), { lock: ["w"] }).lock).toMatchObject({ ok: true });
  });
  it("the last bit of a sum is no change", () => {
    const [sum, one] = [
      wall("material brick scale (0.1+0.2) angle (0.1+0.2)"),
      wall("material brick scale 0.3 angle 0.3"),
    ];
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(impact(sum, one, { lock: ["w"] }).lock).toMatchObject({ ok: true, checked: true });
    expect(impact(sum, wall("material brick scale 0.4 angle 0.3"), { lock: ["w"] }).lock!.violations[0]!.detail).toBe(
      "hatch scale 0.3 → 0.4",
    );
  });
  it("is said beside a move too small for a row", () => {
    const v = impact(wall(""), wall("material brick", 3005), { lock: ["w"] }).lock!.violations;
    expect(v.map((x) => x.detail)).toEqual([expect.stringMatching(/5 mm right.*; material poche → brick$/)]);
  });
});

suite("a wall with no `id=` when one is written ahead of it (RM9.470)", () => {
  const walls = (xs: number[], ...more: string[]) =>
    plan(ground, ...xs.map((x) => `wall partition thickness 100 { (${x},0) (${x},5000) }`), ...more);
  const door = "door id=d at (8000,2000) width 900";

  it("inserted or taken away: that wall is the one row, and the door in another keeps its host", () => {
    const [two, three] = [walls([4000, 8000], door), walls([2000, 4000, 8000], door)];
    expect(shown(two, three, ["wall", "door"])).toEqual([["partition_1", "added", "added"]]);
    expect(shown(three, two, ["wall", "door"])).toEqual([["partition_1", "removed", "removed"]]);
    expect(diffPlans(two, three).walls.map((w) => [w.id, w.change])).toEqual([["partition_1", "added"]]);
    expect(diffPlans(two, three).openings).toEqual([]);
  });
  it("taken from the middle, the two after it stay", () => {
    expect(shown(walls([2000, 4000, 6000, 8000]), walls([2000, 6000, 8000]), ["wall"])).toEqual([
      ["partition_2", "removed", "removed"],
    ]);
  });
  it("a wall that also changed its thickness says that, under its own number", () => {
    const thick = walls([2000, 4000, 8000]).replace("thickness 100 { (8000", "thickness 150 { (8000");
    expect(shown(walls([4000, 8000]), thick, ["wall"])).toEqual([
      ["partition_1", "added", "added"],
      ["partition_3", "rethickened", "thickness 100 mm → 150 mm"],
    ]);
  });
  it("an arc turned into the rest of its circle is another wall, though its ends and radius stay", () => {
    const arc = (major: string) =>
      `wall partition thickness 100 { (6000,1000) arc (6000,3000) radius 1500 cw${major} }`;
    const src = (curve: string, xs: number[]) => walls(xs, curve);
    for (const [a, b] of [
      ["", " major"],
      [" major", ""],
    ] as const)
      for (const [p, q] of [
        [src(arc(a), [4000]), src(arc(b), [2000, 4000])],
        [src(arc(a), [2000, 4000]), src(arc(b), [4000])],
      ] as const) {
        const curved = diffPlans(p, q).walls.filter((w) => {
          const mm = [w.lengthBeforeMm, w.lengthAfterMm].filter((v) => v !== undefined);
          return mm.some((v) => v !== 5000);
        });
        expect(curved.length).toBeGreaterThan(0);
        expect(shown(p, q, ["wall"]).length).toBeGreaterThan(1);
      }
    // Left as it is, it stays paired.
    expect(shown(src(arc(" major"), [4000]), src(arc(" major"), [2000, 4000]), ["wall"])).toEqual([
      ["partition_1", "added", "added"],
    ]);
  });
  it("that takes a deleted wall's written id: only the deleted one is gone, and back", () => {
    const line = (id: string, x: number) => `wall${id} partition thickness 100 { (${x},0) (${x},5000) }`;
    const both = plan(ground, line(" id=partition_1", 2000), line("", 4000), line("", 8000), door);
    const rest = plan(ground, line("", 4000), line("", 8000), door);
    expect(shown(both, rest, ["wall", "door"])).toEqual([["partition_1", "removed", "removed"]]);
    expect(shown(rest, both, ["wall", "door"])).toEqual([["partition_1", "added", "added"]]);
    // With another taken away in the same edit.
    expect(shown(both, plan(ground, line("", 4000)), ["wall"]).map((r) => r[1])).toEqual(["removed", "removed"]);
  });
  it("is still read by number where a place proves nothing", () => {
    // Moved by its own pitch while it grew: only part of it stands where a wall stood.
    expect(shown(walls([2000, 4000]), walls([4000, 6000, 8000]), ["wall"]).map((r) => r.slice(0, 2))).toEqual([
      ["partition_1", "moved"],
      ["partition_2", "moved"],
      ["partition_3", "added"],
    ]);
    // As many as before: one moved over the other, or two moved.
    expect(shown(walls([2000, 4000]), walls([4000, 6000]), ["wall"]).map((r) => r.slice(0, 2))).toEqual([
      ["partition_1", "moved"],
      ["partition_2", "moved"],
    ]);
  });
  it("in a placed, turned and mirrored part, each instance by itself", () => {
    for (const how of ["", " rotate 90", " mirror x"]) {
      const part = (xs: number[]) =>
        plan(
          `component c(k) { ${ground}\n${xs.map((x) => `wall partition thickness 100 { (${x},0) (${x},5000) }`).join("\n")} }`,
          `place c(1) as u at (20000,20000)${how}`,
          `place c(2) as v at (60000,20000)${how}`,
        );
      const rows = shown(part([4000, 8000]), part([2000, 4000, 8000]), ["wall"]);
      expect([how, rows.map((r) => r.slice(0, 2))]).toEqual([
        how,
        [
          ["u.partition_1", "added"],
          ["v.partition_1", "added"],
        ],
      ]);
    }
  });
});

suite("an `open between` whose room was renamed (RM9.470)", () => {
  const two = (b: string, { label = "", y = 0, head = "" } = {}) =>
    plan(
      "room id=a at (0,0) size 4000x8000",
      `room id=${b} at (4000,${y}) size 3000x3000${label}`,
      `walls from rooms exterior 200 partition 100 { open between a and ${b}${head} }`,
    );
  const label = ' label "B"';

  it("has no row when the label shows the room is the same", () => {
    expect(shown(two("b", { label }), two("c", { label }), ["opening"])).toEqual([]);
    expect(diffPlans(two("b", { label }), two("c", { label })).openings).toEqual([]);
  });
  it("with no label it is one opening, joining another room id, as a door is", () => {
    expect(shown(two("b"), two("c"), ["opening"])).toEqual([
      ["opening between a and c", "rehosted", "re-hosted: joins a and b → a and c"],
    ]);
  });
  it("renamed and moved with its room, it moved", () => {
    expect(shown(two("b", { label, y: 1000 }), two("c", { label, y: 2000 }), ["opening"])).toEqual([
      ["opening between a and c", "moved", "moved 1000 mm down"],
    ]);
  });
  it("renamed and moved with nothing to tell the room by, it is removed and added", () => {
    expect(shown(two("b", { y: 1000 }), two("c", { y: 2000 }), ["opening"]).map((r) => r[1])).toEqual([
      "removed",
      "added",
    ]);
  });
});

suite("the automatic id of a roof with a new outline (RM9.470)", () => {
  const roof = (h: number, x = 0) =>
    `roof polygon (${x},0) (${x + 4000},0) (${x + 4000},${h}) (${x},${h}) ridge x pitch 30 eaves 2500`;
  const matched = { kind: "roof", before: "roof_1", status: "matched", after: "roof_2", reused: true };

  it("is translated as the diff paired it, on any storey", () => {
    const [p, q] = [
      [ground, roof(3000)],
      [ground, roof(3000, 6000), roof(3500)],
    ] as const;
    expect(impact(plan(...p), plan(...q)).id_deltas).toEqual([{ level: null, ...matched }]);
    const up = (lines: readonly string[]) => plan(`level 1 { ${ground} }`, `level 2 {\n${lines.join("\n")}\n}`);
    expect(impact(up(p), up(q)).id_deltas).toEqual([{ level: 2, ...matched }]);
  });
  it("stays undecided when a loop chose other roofs, and when a parameter moved them (review of #2286)", () => {
    const one = roof(3000).replaceAll("(0,", "(i*5000,").replaceAll("(4000,", "(i*5000+4000,");
    const loop = (skip: number) =>
      plan("room id=g at (0,0) size 30000x5000", `for i in 0..5 { if i != ${skip} { ${one} } }`);
    const before = (r: ReturnType<typeof impact>) =>
      Array.isArray(r.id_deltas) ? r.id_deltas.map((d) => [d.before, d.status]) : r.id_deltas;
    // The roof at i=2 goes and one at i=1 comes: both are `roof_2`, and no row would say it is the same one.
    expect(before(impact(loop(1), loop(2)))).toContainEqual(["roof_2", "undecided"]);
    const param = (h: number, ahead: string) => plan(`let H = ${h}`, ground, ahead, roof(3000).replaceAll("3000", "H"));
    expect(before(impact(param(3000, ""), param(3500, roof(3000, 6000))))).toEqual([["roof_1", "undecided"]]);
  });
  it("stays undecided where the diff did not pair it", () => {
    const r = impact(plan(ground, roof(3000)), plan(ground, roof(3500, 6000), roof(4000, 20000)));
    expect(r.roofs!.map((x) => x.change)).toEqual(expect.arrayContaining(["added", "removed"]));
    expect(r.id_deltas).toMatchObject([{ before: "roof_1", status: "undecided" }]);
  });
});

suite("doors, windows and cased openings with no `id=` (RM9.509)", () => {
  const hosts = [
    ground,
    "wall id=n exterior thickness 200 { (0,0) (12000,0) }",
    "wall id=s exterior thickness 200 { (0,5000) (12000,5000) }",
  ];
  const cut = (x: number, { id = "", width = 900, wall = "n", kind = "door" } = {}) =>
    `${kind} ${id && `id=${id} `}on ${wall} at ${x} width ${width}`;
  const src = (...lines: string[]) => plan(...hosts, ...lines);
  const rows = (a: string, b: string) => {
    const r = impact(a, b);
    expect(r.ok).toBe(true);
    return (r.other_storeys?.[0] ?? r).changed.map((c) => [c.id, c.change, c.detail, c.by_number ?? false]);
  };

  it.each(["door", "window", "opening"])(
    "a %s put in, taken out or written in another order is told by its place",
    (k) => {
      const at = (...xs: number[]) => src(...xs.map((x) => cut(x, { kind: k })));
      expect(rows(at(4000, 8000), at(2000, 4000, 8000))).toEqual([[`${k}_1`, "added", "added", false]]);
      expect(rows(at(2000, 4000, 8000), at(4000, 8000))).toEqual([[`${k}_1`, "removed", "removed", false]]);
      expect(rows(at(4000, 8000), at(8000, 4000))).toEqual([]);
    },
  );
  it.each(["rotate 90", "mirror x", "mirror y"])("in a part placed with %s, each instance by itself", (how) => {
    const part = (...xs: number[]) =>
      plan(
        `component c() { ${[...hosts, ...xs.map((x) => cut(x))].join("\n")} }`,
        `place c() as u at (20000,20000) ${how}`,
        "place c() as v at (60000,20000)",
      );
    expect(rows(part(4000, 8000), part(2000, 4000, 8000))).toEqual([
      ["u.door_1", "added", "added", false],
      ["v.door_1", "added", "added", false],
    ]);
  });
  it("on another storey as on the lowest", () => {
    const up = (...xs: number[]) =>
      plan(`level 1 { ${hosts.join("\n")} }`, `level 2 { ${[...hosts, ...xs.map((x) => cut(x))].join("\n")} }`);
    expect(rows(up(4000, 8000), up(2000, 4000, 8000))).toEqual([["door_1", "added", "added", false]]);
  });
  it("a row names the wall and rooms of the door it is about, not of the one with its number", () => {
    // Read by number, `door_1` was re-hosted from s to n and `door_2` from n to s.
    const [a, b] = [cut(4000, { wall: "s" }), cut(8000, { width: 1000 })];
    expect(rows(src(a, b), src(cut(2000), a, b))).toEqual([["door_1", "added", "added", false]]);
  });
  it("an id written on a numbered one, or on the one put in ahead under an old number", () => {
    expect(rows(src(cut(4000), cut(8000)), src(cut(4000, { id: "e" }), cut(8000)))).toEqual([]);
    const taken = src(cut(2000, { id: "door_1" }), cut(4000), cut(8000));
    expect(rows(src(cut(4000), cut(8000)), taken)).toEqual([["door_1", "added", "added", false]]);
    expect(rows(taken, src(cut(4000), cut(8000)))).toEqual([["door_1", "removed", "removed", false]]);
  });
  it("two rows can carry one number: the one that is gone, and the one that has it now", () => {
    // `door_1` is gone; the 700 one is `door_1` now, on a wall with another name.
    const other = (id: string) => [ground, `wall id=${id} exterior thickness 200 { (0,0) (12000,0) }`];
    const a = plan(...other("n"), cut(2000), cut(4000, { width: 700 }));
    const b = plan(...other("m"), cut(4000, { width: 700, wall: "m" }));
    expect(rows(a, b).filter((r) => String(r[0]).startsWith("door"))).toEqual([
      ["door_1", "rehosted", 're-hosted: wall "n" → wall "m"', false],
      ["door_1", "removed", "removed", false],
    ]);
  });
  it("those left undecided pair in the order written, and say so", () => {
    // Nothing matched: by number, whether or not the two sides have as many.
    expect(rows(src(cut(4000), cut(8000)), src(cut(4500), cut(8500)))).toEqual([
      ["door_1", "moved", "moved 500 mm right", true],
      ["door_2", "moved", "moved 500 mm right", true],
    ]);
    // One edited number is no doubt.
    expect(rows(src(cut(4000), cut(8000)), src(cut(4000), cut(8500)))).toEqual([
      ["door_2", "moved", "moved 500 mm right", false],
    ]);
  });
  it("those left beside a matched one pair in the order written, not by number", () => {
    const [x, y] = [cut(4000), cut(8000)];
    // Two alike: which is which stays undecided, and `door_1` became `door_3`. By number, `door_3` was gone.
    expect(impact(src(y, x, x), src(x, x, y)).id_deltas).toMatchObject([
      { before: "door_1", status: "matched", after: "door_3" },
      { before: "door_2", status: "undecided" },
      { before: "door_3", status: "undecided" },
    ]);
    expect(rows(src(y, x, x), src(x, x, y))).toEqual([]);
    // One more put in ahead of the two: the rows of the two say that only an order pairs them.
    expect(rows(src(x, x, y), src(cut(2000), x, x, y))).toEqual([
      ["door_1", "moved", "moved 2000 mm left", true],
      ["door_3", "added", "added", true],
    ]);
  });
  it("a new number of another element's old id leaves the group paired by number", () => {
    const a = src(cut(4000), cut(8000, { id: "door_2", kind: "window" }));
    expect(rows(a, src(cut(2000), cut(4000))).map((r) => [r[0], r[1], r[3]])).toEqual([
      ["door_1", "moved", true],
      ["door_2", "moved", true],
    ]);
  });
  it("a written id that names another kind now is a change of it, for a lock too, not a loss", () => {
    const a = src(cut(2000, { id: "x", width: 300 }), cut(6000));
    const b = src(cut(2000, { id: "x", width: 300, kind: "window" }), cut(6000));
    for (const [p, q] of [
      [a, b],
      [b, a],
    ] as const) {
      const r = impact(p, q, { lock: ["x"] });
      expect(r.changed.map((c) => [c.id, c.change])).toEqual([["x", "changed"]]);
      expect(r.lock!.violations.map((v) => [v.id, v.change])).toEqual([["x", "changed"]]);
    }
  });
  it("a written id that becomes an `open between`, or stops being one, is still that id", () => {
    const two = (inner: string, ...lines: string[]) =>
      plan(
        "room id=a at (0,0) size 4000x3000",
        "room id=b at (4000,0) size 3000x3000",
        `walls from rooms exterior 200 partition 100${inner && ` { ${inner} }`}`,
        ...lines,
      );
    // With `x` gone from the numbered ones, the second is `opening_1` where it was `opening_2`.
    const apart = (width: number) =>
      two("", `opening id=x between a and b at center width ${width}`, "opening on a.top at 2000 from start width 900");
    const between = (width: number) =>
      two(`open id=x between a and b width ${width}`, "opening on a.top at 2000 from start width 900");
    for (const [p, q] of [
      [apart(900), between(900)],
      [between(900), apart(900)],
      [apart(900), between(1000)],
    ] as const) {
      const r = impact(p, q, { lock: ["x"] });
      expect(r.changed.filter((c) => c.change === "added" || c.change === "removed")).toEqual([]);
      expect(r.lock!.violations.map((v) => v.change)).not.toContain("vanished");
    }
    expect(impact(apart(900), between(1000), { lock: ["x"] }).lock!.violations).toMatchObject([
      { id: "x", change: "resized" },
    ]);
    // Its finding stays its own, whichever way it is written, while the numbered one beside it gets another number.
    const ahead = "opening on a.top at 1000 from start width 300";
    const rest = [
      "wall id=t partition thickness 100 { (500,1500) (4000,1500) }",
      "opening on a.top at 2500 from start width 900",
    ];
    const open = two("open id=x between a and b width 900", ahead, ...rest);
    const typed = two("", ...rest, "opening id=x at (4000,1500) width 900 wall partition");
    for (const [p, q] of [
      [open, typed],
      [typed, open],
    ] as const) {
      const r = impact(p, q);
      expect(r.id_deltas).toContainEqual(expect.objectContaining({ kind: "opening", status: "matched" }));
      expect(r.diagnostics.unchanged_count).toBe(1);
      const both = [...r.diagnostics.broke, ...r.diagnostics.healed].map((d) => d.code);
      expect(both).not.toContain("W_OPENING_AT_JUNCTION");
    }
  });
  it("a deleted door whose number is written on a window now has one row, marked", () => {
    const r = impact(src(cut(4000)), src(cut(8000, { kind: "window", id: "door_1" })));
    expect(r.changed.map((c) => [c.id, c.kind, c.change, c.by_number])).toEqual([["door_1", "window", "moved", true]]);
  });
  it("doors a `for` makes from a list with one more value pair in the order written, and say so", () => {
    const loop = (xs: string) => src(`for x in [${xs}] { door on n at x width 900 }`);
    expect(rows(loop("4000, 8000"), loop("2000, 4000, 8000")).map((r) => [r[0], r[1], r[3]])).toEqual([
      ["door_1", "moved", true],
      ["door_2", "moved", true],
      ["door_3", "added", true],
    ]);
  });
  it("doors of a part placed elsewhere pair in the order written, and say so", () => {
    const part = (x: number) =>
      plan(`component c() { ${[...hosts, cut(4000), cut(8000)].join("\n")} }`, `place c() as u at (${x},20000)`);
    expect(
      rows(part(20000), part(20500))
        .filter((r) => String(r[0]).startsWith("u.door"))
        .map((r) => [r[0], r[1], r[3]]),
    ).toEqual([
      ["u.door_1", "moved", true],
      ["u.door_2", "moved", true],
    ]);
  });
  it.each(["door", "window", "opening"])("a %s a plugin replaced pairs by number, and says so", (kind) => {
    const core = BUILTIN_REGISTRY.byKind.get(kind)!;
    const plugins = [{ ...core, resolve: ((n, c) => core.resolve(n, c)) as typeof core.resolve }];
    const at = (...xs: number[]) => src(...xs.map((x) => cut(x, { kind })));
    const marks = (a: string, b: string) =>
      impact(a, b, { plugins }).changed.map((c) => [c.id, c.change, c.by_number ?? false]);
    expect(marks(at(4000, 8000), at(2000, 4000, 8000))).toEqual([
      [`${kind}_1`, "moved", true],
      [`${kind}_2`, "moved", true],
      [`${kind}_3`, "added", true],
    ]);
    expect(marks(at(4000), at(4000, 8000))).toEqual([[`${kind}_2`, "added", false]]);
  });
  it("a finding follows its door", () => {
    const narrow = cut(4000, { width: 300 });
    const r = impact(src(narrow, cut(8000)), src(cut(2000), narrow, cut(8000)));
    expect(r.diagnostics.broke.map((d) => d.code)).not.toContain("W_DOOR_CLEARANCE");
    expect(r.diagnostics.healed.map((d) => d.code)).not.toContain("W_DOOR_CLEARANCE");
    const gone = impact(src(narrow, cut(8000)), src(cut(8000)));
    expect(gone.diagnostics.healed).toContainEqual(
      expect.objectContaining({ code: "W_DOOR_CLEARANCE", element: "door_1" }),
    );
  });
});
