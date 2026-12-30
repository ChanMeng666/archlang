/** RM9.751 follows aligned rooms into derived partitions and door explanations, and tests the lock's coordinate tolerance. */
import { expect, it } from "vitest";
import { diffPlans } from "../src/diff.js";
import { diffReport } from "../src/diff-report.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { sameFingerprint } from "../src/id-deltas.js";
import { impact } from "../src/impact.js";
import { buildManifest } from "../src/manifest.js";

const plan = (...lines: string[]) => `plan "P" {\n${lines.join("\n")}\n}\n`;
const lock = ["d"];
const room = "room id=a at (0,0) size 4000x3000";
const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) }";
const direct = "on w at 2000";
const edge = "on a.top at center";
const place = 'placement rule changed: wall "w" → on a.top';
const door = plan(room, wall, `door id=d ${direct} width 900`);

it("describes areas by the matched room even when a number is reused", () => {
  const summary = buildManifest("test").commands.find((c) => c.name === "impact")?.output;
  expect(summary).toContain("areas follow the matched room");
});

it("keeps both the placement rule and swing in the lock violation", () => {
  const out = door.replace("width 900", "width 900 swing out");
  expect(impact(door, out.replace(direct, edge), { lock })).toMatchObject({
    ok: true,
    lock: { ok: false, violations: [{ change: "changed", detail: `${place}; swing left in → left out` }] },
  });
  expect(impact(door, out, { lock }).lock?.violations).toMatchObject([
    { change: "swing", detail: "swing left in → left out" },
  ]);
});

const A = 'room at (4000,0) size 4000x3000 label "A"';
const B = 'room at (8000,0) size 4000x3000 label "B"';
const X = 'room at (0,0) size 4000x3000 label "X"';
const partition = "wall id=w partition thickness 100 { (8000,0) (8000,3000) }";
const entry = "door id=d at (8000,1500) width 900";

it.each([3000, 3500])("traces loss of a joined room even when the survivor takes its number (height %i)", (h) => {
  const result = impact(plan(B, A, partition, entry), plan(A.replace("3000", String(h)), partition, entry));
  expect(result.ok).toBe(true);
  expect(result.changed.find((row) => row.id === "d")).toMatchObject({
    change: "rehosted",
    why: [{ via: "joins", name: "room_1", change: "removed" }],
    root: "edited",
  });
});

const derived = "walls from rooms exterior 200 partition 100";
const ab = plan(A, B, derived, entry);
const xab = plan(X, A, B, derived, entry);
it.each([
  ["added", ab, xab],
  ["removed", xab, ab],
] as const)("follows the A/B partition and its door when X is %s", (change, before, after) => {
  const walls = [
    { name: "the exterior wall derived from the rooms", change: "resized" },
    { name: 'the partition between "room_1" and "room_2"', change },
  ];
  expect(diffPlans(before, after)).toMatchObject({ ok: true, walls, openings: [] });
  expect(diffReport(before, after)).toMatchObject({
    ok: true,
    walls: { changed: expect.arrayContaining(walls.map((w) => expect.objectContaining(w))), unchanged: 1 },
    openings: { changed: [], unchanged: 1 },
  });
  const i = impact(before, after, { lock });
  expect(i).toMatchObject({ ok: true, lock: { ok: true, checked: true } });
  expect(i.changed).toHaveLength(3);
  expect(i.changed.find((row) => row.kind === "room")).toMatchObject({ id: "room_1", change });
});

it("still reports a partition that moves as its room ids shift", () => {
  const grown = plan(
    X,
    A.replace("size 4000", "size 4500"),
    B.replace("8000", "8500"),
    derived,
    entry.replace("8000", "8500"),
  );
  const diff = diffPlans(ab, grown);
  expect(diff.ok).toBe(true);
  expect(diff.walls.find((w) => w.name.includes('"room_3"'))).toMatchObject({
    change: "moved",
    offset: { dx: 500, dy: 0 },
  });
  expect(impact(ab, grown, { lock }).lock?.violations).toMatchObject([
    { change: "moved", detail: "moved 500 mm right" },
  ]);
});

const polygon = (ring: string) => plan(`room id=r polygon ${ring}`);
const first = "(0,0) (3000,0) (3000,1000) (1000,1000) (1000,3000) (0,3000)";
const curve = "(0,0) (4000,0) arc (4000,4000) radius 2500 cw (0,4000)";
const quiet = (a: string, b: string) => {
  expect(impact(polygon(a), polygon(b), { lock: ["r"] })).toMatchObject({
    ok: true,
    changed: [],
    lock: { checked: true, ok: true },
  });
};

it("matches an L across a change of lowest vertex and winding", () => {
  quiet(first, first.replace("(0,0)", "(0.0000004,0)"));
  expect(
    diffPlans(polygon(first), polygon("(1000,3000) (1000,1000) (3000,1000) (3000,0) (0.0000004,0) (0,3000)")),
  ).toMatchObject({ ok: true, rooms: [] });
  quiet(first, "(1000,3000) (1000,1000) (3000,1000) (3000,0) (0.0000004,0) (0,3000)");
});

it("matches a numeric arc across roundoff and a different first edge", () => {
  quiet(curve, curve.replace("4000,4000", "4000,4000.0000004"));
  quiet(curve, "(0,4000) (0,0) (4000,0) arc (4000,4000.0000004) radius 2500 cw");
});

it.each([
  [first, first.replace("(0,0)", "(0.001,0)")],
  [curve, curve.replace("2500", "2500.001")],
])("keeps real sub-millimetre changes to %s", (a, b) => {
  expect(impact(polygon(a), polygon(b), { lock: ["r"] })).toMatchObject({
    ok: true,
    changed: [{ id: "r" }],
    lock: { checked: true, ok: false, violations: [{ id: "r" }] },
  });
});

it("charges paired fingerprints before either parse and shares the meter across repeated comparisons", () => {
  const fp = (x: number) =>
    JSON.stringify({
      kind: "room",
      poly: [
        { x, y: 0 },
        { x: 10, y: 0 },
        { x: 0, y: 10 },
      ],
    });
  const a = fp(0);
  const b = JSON.stringify({
    kind: "room",
    poly: [
      { x: 0, y: 10 },
      { x: 0.0000004, y: 0 },
      { x: 10, y: 0 },
    ],
  });
  const cost = a.length + b.length;
  const compare = () => [sameFingerprint(a, a), sameFingerprint(a, b), sameFingerprint(b, a)];
  expect(withStepMeter(0, compare)).toEqual({ value: [true, true, true], used: 2 * cost });
  expect(withStepMeter(MAX_EVAL_STEPS - 2 * cost, compare)).toMatchObject({
    value: [true, true, true],
    used: MAX_EVAL_STEPS,
  });
  expect(withStepMeter(MAX_EVAL_STEPS - 2 * cost + 1, compare)).toHaveProperty("signal");
});

it.each(["window", "opening"])("reports a placement switch and a simultaneous slide and resize for %s", (kind) => {
  const source = door.replace("door id=", `${kind} id=`);
  expect(impact(source, source.replace(direct, edge), { lock })).toMatchObject({
    ok: true,
    lock: { violations: [{ change: "changed", detail: place }] },
  });
  expect(impact(source, source.replace("2000 width 900", "2250 width 950"), { lock })).toMatchObject({
    ok: true,
    lock: { violations: [{ change: "resized", detail: "width 900 mm → 950 mm; moved 250 mm right" }] },
  });
});

it("uses the chord displacement of a sliding window on a semicircle", () => {
  const arc = "wall id=w exterior thickness 200 { (0,0) arc (6000,0) radius 3000 cw }";
  const source = plan(arc, "window id=d on w at 50% width 800");
  expect(impact(source, source.replace("50% width 800", "75% width 900"), { lock })).toMatchObject({
    ok: true,
    lock: { violations: [{ change: "resized", detail: "width 800 mm → 900 mm; moved 2121 mm right, 879 mm down" }] },
  });
  expect(impact(source, source.replace("50%", "center"), { lock })).toMatchObject({
    ok: true,
    changed: [],
    lock: { ok: true },
  });
});

it("keeps a transformed opening's direction and distinguishes a rule from a new host", () => {
  const wing = (at: string, width: number) =>
    plan(
      "component wing() {",
      room,
      wall,
      `opening id=d ${at} width ${width}`,
      "}",
      "place wing() as q at (0,9000) rotate 90 mirror x",
    );
  const source = wing(direct, 800);
  expect(impact(source, wing("on w at 2250", 900))).toMatchObject({
    ok: true,
    changed: [{ id: "q.d", detail: "width 800 mm → 900 mm; moved 250 mm up" }],
  });
  expect(impact(source, wing(edge, 800))).toMatchObject({
    ok: true,
    changed: [{ id: "q.d", change: "changed", detail: expect.stringContaining("placement rule changed:") }],
  });
});
