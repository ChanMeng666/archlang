/** RM9.751 compares the reports of changes against the edits made to the two drafts. */
import { expect, it } from "vitest";
import { diffPlans } from "../src/diff.js";
import { diffReport } from "../src/diff-report.js";
import { edit } from "../src/edit.js";
import { impact } from "../src/impact.js";

const plan = (...lines: string[]) => `plan "P" {\n${lines.join("\n")}\n}\n`;

const a = 'room at (0,0) size 3000x3000 label "书房"';
const b = 'room at (4000,0) size 2000x3000 label "B"';
const one = plan(a);
const two = plan(b, a);

it.each([
  ["added", one, two, 9, 15],
  ["removed", two, one, 15, 9],
] as const)("counts only the %s room when a survivor is renumbered", (change, before, after, from, to) => {
  const rows = [{ id: "room_1", change, area_m2: { delta: to - from } }];
  const totals = { area_m2: { before: from, after: to, delta: to - from } };
  expect(impact(before, after)).toMatchObject({ ok: true, changed: rows, totals });
  expect(diffReport(before, after)).toMatchObject({ ok: true, rooms: { changed: rows, unchanged: 1 }, totals });
});

// Two explicit ids are distinct references, even if one looks like an assigned number.
const leftRoom = (id?: string) => `room${id ? ` id=${id}` : ""} at (0,0) size 3000x4000 label "甲"`;
const rightRoom = 'room at (3000,0) size 3000x4000 label "乙"';
const walls = "walls from rooms exterior 200 partition 100";
const partitionDoor = "door id=d at (3000,2000) width 900";
const pair = (id?: string) => plan(leftRoom(id), rightRoom, walls, partitionDoor);
const sameTotals = { area_m2: { before: 24, after: 24, delta: 0 } };
const unchangedFabric = { walls: { changed: [], unchanged: 2 }, openings: { changed: [], unchanged: 1 } };

it.each([
  ["exterior", "a"],
  ["a", "exterior"],
  ["room_1", "a"],
  ["a", "room_1"],
])("reports an authored rename from %s to %s without changing the partition or door", (from, to) => {
  const before = pair(from);
  const after = pair(to);
  const added = { kind: "room", id: to, change: "added", area_m2: { after: 12, delta: 12 } };
  const removed = { kind: "room", id: from, change: "removed", area_m2: { before: 12, delta: -12 } };
  const rows = from < to ? [removed, added] : [added, removed];
  expect(diffPlans(before, after)).toMatchObject({ ok: true, rooms: [], walls: [], openings: [] });
  expect(impact(before, after, { lock: ["d"] })).toMatchObject({
    ok: true,
    changed: rows,
    totals: sameTotals,
    lock: { checked: true, ok: true },
    held: [
      {
        kind: "wall",
        name: "the exterior wall derived from the rooms",
        // It stood on the room that is gone, too (RM9.932).
        because: [
          { via: "on", name: to, change: "added" },
          { via: "on", name: from, change: "removed" },
        ],
      },
    ],
  });
  expect(diffReport(before, after)).toMatchObject({
    ok: true,
    rooms: { changed: rows, unchanged: 1 },
    totals: sameTotals,
    ...unchangedFabric,
  });
});

it.each([
  ["both automatic", plan(rightRoom, leftRoom(), walls, partitionDoor)],
  ["one authored", pair("left")],
] as const)("keeps the matched rooms in both directions with %s", (_, other) => {
  const auto = pair();
  for (const [before, after] of [
    [auto, other],
    [other, auto],
  ] as const) {
    expect(impact(before, after, { lock: ["d"] })).toMatchObject({
      ok: true,
      changed: [],
      held: [],
      totals: sameTotals,
      lock: { checked: true, ok: true },
    });
    expect(diffReport(before, after)).toMatchObject({
      ok: true,
      rooms: { changed: [], unchanged: 2 },
      totals: sameTotals,
      ...unchangedFabric,
    });
  }
});

it("keeps the two written ids distinct on an upper storey with a derived opening", () => {
  const upstairs = (id: string) =>
    plan(
      "level 0 { room id=g at (0,0) size 6000x4000 }",
      "level 1 {",
      leftRoom(id),
      'room id=b at (3000,0) size 3000x4000 label "乙"',
      `${walls} { open between ${id} and b width 1200 }`,
      "}",
    );
  expect(impact(upstairs("left"), upstairs("a"))).toMatchObject({
    ok: true,
    changed: [],
    other_storeys: [
      {
        level: 1,
        changed: [
          { id: "a", change: "added" },
          { id: "left", change: "removed" },
        ],
        held: [
          { kind: "opening", name: "opening between a and b" },
          { kind: "wall", name: "the exterior wall derived from the rooms" },
        ],
        totals: sameTotals,
      },
    ],
  });
});

it("also follows a definite match on a column", () => {
  const column = "column at (0,0) size 200x200";
  const extra = "column at (4000,0) size 200x200";
  expect(impact(plan(column), plan(extra, column)).changed).toMatchObject([{ id: "column_1", change: "added" }]);
  expect(diffReport(plan(extra, column), plan(column)).other.changed).toMatchObject([
    { id: "column_1", change: "removed" },
  ]);
});

it("keeps removed and resized rooms separate when they share a number", () => {
  const larger = plan(a.replace("3000x3000", "3500x3000"));
  const rows = [
    { id: "room_1", change: "removed", area_m2: { before: 6, delta: -6 } },
    { id: "room_1", change: "resized", area_m2: { before: 9, after: 10.5, delta: 1.5 } },
  ];
  expect(impact(two, larger).changed).toMatchObject(rows);
  expect(diffReport(two, larger).rooms).toMatchObject({ changed: rows, unchanged: 0 });
});

it("uses the room pairing on the upper floor too", () => {
  const upstairs = (rooms: string) => plan("level 0 { room id=g at (0,0) size 6000x3000 }", `level 1 {\n${rooms}\n}`);
  const upper = diffReport(upstairs(a), upstairs(`${b}\n${a}`));
  expect(upper.other_storeys).toMatchObject([{ level: 1, rooms: { unchanged: 1, changed: [{ change: "added" }] } }]);
});

it("lets the edit through when arithmetic leaves the locked column at zero", () => {
  const source = plan(
    "let W = 3000",
    "room id=a at (0,0) size W x 3000",
    "column id=c at (W*0.1-W/10,500) size 200x200",
  );
  const target = source.replace("3000\n", "3202\n");
  const lock = ["c"];
  const rows = [{ id: "a", change: "resized" }];
  expect(edit(source, source, { room: "a", via: "W", set: "size.w=3202", old: "3000", lock })).toMatchObject({
    ok: true,
    source: target,
    impact: { changed: rows },
  });
  expect(impact(target, source, { lock })).toMatchObject({ ok: true, changed: rows, lock: { ok: true } });
  expect(diffReport(source, target).other.changed).toEqual([]);
});

it("compares coordinate differences across rounding boundaries and keeps real sub-millimetre moves", () => {
  const col = (x: string) => plan(`column id=c at (${x},0) size 200x200`);
  for (const [x, y] of [
    ["0.0000004", "0.0000013"],
    ["-0.0000004", "-0.0000013"],
  ] as const)
    expect(impact(col(x), col(y), { lock: ["c"] })).toMatchObject({ ok: true, changed: [], lock: { ok: true } });
  for (const dx of ["0.000001", "-0.001"])
    expect(impact(col("0"), col(dx), { lock: ["c"] })).toMatchObject({
      ok: true,
      changed: [{ id: "c", change: "moved" }],
      lock: { ok: false, violations: [{ id: "c", change: "moved" }] },
    });
});

const door = (w: number, at: string) =>
  plan(
    `let W = ${w}`,
    "room id=a at (0,0) size W x 3000",
    "wall id=w exterior thickness 200 { (0,0) (6000,0) }",
    `door id=d on w at ${at} width W/5`,
  );
const before = door(4000, "W/2");
const after = door(4500, "W/2");
const detail = "width 800 mm → 900 mm; moved 250 mm right";
const row = { id: "d", change: "resized", detail };

it("reports the slide alongside a width change through the lock", () => {
  expect(impact(before, after, { lock: ["w", "d"] })).toMatchObject({
    ok: true,
    changed: [{ id: "a" }, row],
    lock: { ok: false, violations: [row] },
  });
});

it("passes both changes through a successful edit", () => {
  expect(edit(before, before, { room: "a", via: "W", set: "size.w=4500", old: "4000", lock: ["w"] })).toMatchObject({
    ok: true,
    source: after,
    impact: { changed: [{ id: "a" }, row] },
  });
});

it("reverses the slide and leaves a fixed centre out of the width line", () => {
  expect(diffReport(after, before).openings.changed).toMatchObject([
    { detail: "width 900 mm → 800 mm; moved 250 mm left" },
  ]);
  expect(diffReport(door(4000, "2000"), door(4500, "2000")).openings.changed).toEqual([
    { id: "d", name: "d", kind: "door", change: "resized", detail: "width 800 mm → 900 mm" },
  ]);
});

const direct = plan(
  "room id=a at (0,0) size 4000x3000",
  "wall id=w exterior thickness 200 { (0,0) (4000,0) }",
  "door id=d on w at 2000 width 900",
);
const edge = direct.replace("on w at 2000", "on a.top at center");
const placement = 'placement rule changed: wall "w" → on a.top';
it("locks a new placement rule without claiming that the door changed walls", () => {
  const detail = placement;
  const row = { id: "d", change: "changed", detail };
  const lock = ["d"];
  expect(impact(direct, edge, { lock })).toMatchObject({
    ok: true,
    changed: [row],
    lock: { ok: false, violations: [{ ...row, code: "E_LOCKED_ELEMENT_CHANGED" }] },
  });
  expect(diffReport(edge, direct).openings.changed).toMatchObject([
    { change: "changed", detail: 'placement rule changed: on a.top → wall "w"' },
  ]);
});

it("names a rule change on the paired wall, including on a resize", () => {
  const detail = placement;
  const lock = ["d"];
  const pair = diffPlans(direct, edge);
  expect(pair.openings).toMatchObject([
    { change: "changed", placementChanged: true, hostBefore: 'wall "w"', hostAfter: 'wall "w"' },
  ]);
  expect(pair.summary).toContain(`door d ${detail}`);
  expect(diffPlans(direct, edge.replace("900", "800")).openings).toMatchObject([
    { change: "resized", placementChanged: true },
  ]);
  expect(impact(direct, edge.replace("900", "800"), { lock }).lock?.violations).toMatchObject([
    { change: "resized", detail: `width 900 mm → 800 mm; ${detail}` },
  ]);
});

it("accepts equivalent arithmetic and keeps a real change of wall distinct", () => {
  const lock = ["d"];
  expect(impact(direct, direct.replace("2000", "(1000+1000)"), { lock })).toMatchObject({
    ok: true,
    changed: [],
    lock: { ok: true },
  });
  const bottom = direct.replace("door id=d", "wall id=q exterior thickness 200 { (0,3000) (4000,3000) }\ndoor id=d");
  expect(impact(bottom, bottom.replace("on w", "on q"), { lock }).lock?.violations).toMatchObject([
    { id: "d", change: "rehosted", detail: 're-hosted: wall "w" → wall "q"' },
  ]);
});

it("keeps the sign of movement on a vertical wall on the upper storey", () => {
  const level = (at: number, width: number) =>
    plan(
      "level 0 { room id=g at (0,0) size 3000x6000 }",
      "level 1 {",
      "wall id=w exterior thickness 200 { (0,6000) (0,0) }",
      `door id=d on w at ${at} width ${width}`,
      "}",
    );
  expect(diffReport(level(2000, 800), level(2250, 900)).other_storeys).toMatchObject([
    { level: 1, openings: { changed: [{ id: "d", detail: "width 800 mm → 900 mm; moved 250 mm up" }] } },
  ]);
});
