/** RM9.751 compares the reports of changes against the edits made to the two drafts. */
import { expect, it } from "vitest";
import { diffReport } from "../src/diff-report.js";
import { impact } from "../src/impact.js";

const plan = (...lines: string[]) => `plan "P" {\n${lines.join("\n")}\n}\n`;

const a = 'room at (0,0) size 3000x3000 label "书房"';
const b = 'room at (4000,0) size 2000x3000 label "B"';
const one = plan(a);
const two = plan(b, a);

it("counts a renumbered room once in both directions", () => {
  for (const [before, after, change, from, to] of [
    [one, two, "added", 9, 15],
    [two, one, "removed", 15, 9],
  ] as const) {
    const rows = [{ id: "room_1", change, area_m2: { delta: to - from } }];
    const totals = { area_m2: { before: from, after: to, delta: to - from } };
    expect(impact(before, after)).toMatchObject({ ok: true, changed: rows, totals });
    expect(diffReport(before, after)).toMatchObject({ ok: true, rooms: { changed: rows, unchanged: 1 }, totals });
  }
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
