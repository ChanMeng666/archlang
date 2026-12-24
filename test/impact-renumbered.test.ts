/**
 * RM9.458 (3), RM9.470 (2) and (6): what a comparison says of a room that changed and was relabeled, of a
 * locked wall whose material changed, and of an element whose id changed only because of its neighbours.
 */
import { describe as suite, expect, it } from "vitest";
import { diffPlans, impact } from "../src/index.js";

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
  it("stays undecided where the diff did not pair it", () => {
    const r = impact(plan(ground, roof(3000)), plan(ground, roof(3500, 6000), roof(4000, 20000)));
    expect(r.roofs!.map((x) => x.change)).toEqual(expect.arrayContaining(["added", "removed"]));
    expect(r.id_deltas).toMatchObject([{ before: "roof_1", status: "undecided" }]);
  });
});
