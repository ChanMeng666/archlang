/**
 * RM2.3, the locating part of PS4.6: which element a diagnostic in `impact`'s `broke`/`healed` is
 * about when its statement made several (a component placed twice, a `for` body), on which storey,
 * and on which side. A diagnostic that does not say which copy it means names none and lists them
 * (`among`, `among_count`); `preview --review` reads the same rule.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { buildReviewSheet } from "../src/cli/review.js";
import { AMONG_MAX } from "../src/impact.js";
import { applyLetOverride, impact } from "../src/index.js";

const set = (source: string, name: string, value: string): string => {
  const o = applyLetOverride(source, name, value);
  if (!o.ok) throw new Error(`--set ${name} refused`);
  return o.source;
};
const found = (ds: ReturnType<typeof impact>["diagnostics"]["broke"]) =>
  ds.map((d) => [d.code, d.element, d.among, d.among_count, d.level]);

const TWICE = `plan "G" {
  units mm
  grid 50
  let A = 1500
  let B = 1500
  let W = 3000
  component unit(o, w) {
    wall id=w exterior thickness 200 { (0,0) (w,0) (w,3000) (0,3000) close }
    room id=r at (0,0) size w x 3000 label "Bedroom"
    door id=d at (o,0) width 800 wall exterior
  }
  place unit(A, 3000) as p at (0,0)
  place unit(B, W) as q at (6000,0)
}
`;

suite("one statement, two instances (PS4.6)", () => {
  it("a diagnostic that carries its instance is on that instance's element, not the first copy", () => {
    const r = impact(TWICE, set(TWICE, "B", "1505"));
    expect(found(r.diagnostics.broke)).toEqual([["W_GRID_SNAPPED", "q.d", undefined, undefined, undefined]]);
    expect(r.summary.some((l) => l.startsWith("  W_GRID_SNAPPED on q.d:"))).toBe(true);
  });
  it("one that carries none names neither copy, and lists both with the reason", () => {
    const r = impact(TWICE, set(TWICE, "W", "1000"));
    const small = r.diagnostics.broke.filter((d) => d.code === "W_ROOM_TOO_SMALL");
    expect(found(small)).toEqual([["W_ROOM_TOO_SMALL", undefined, ["p.r", "q.r"], 2, undefined]]);
    expect(
      r.summary.some((l) =>
        l.startsWith(
          "  W_ROOM_TOO_SMALL on one of p.r, q.r (2 elements of one repeated statement; which one is not recorded):",
        ),
      ),
    ).toBe(true);
  });
  it("preview --review rings the instance a diagnostic carries, where it rang none", () => {
    const sheet = buildReviewSheet(set(TWICE, "B", "1505"), {});
    if ("kind" in sheet) throw new Error(`no sheet: ${sheet.kind}`);
    const snap = sheet.marks.find((m) => m.code === "W_GRID_SNAPPED")!;
    expect(snap.ringed.map((x) => x.id)).toEqual(["q.d"]);
    expect(snap.unringed).toBeUndefined();
  });
});

suite("a `for` body (PS4.6)", () => {
  const ROW = `plan "F" {
  units mm
  let D = 1200
  room id=hall at (0,0) size 12000x4000 label "Hall"
  for i in 0..6 {
    furniture chair at (500 + i*D, 500) size 600x600
  }
}
`;
  it("lists the first copies and counts them all", () => {
    const r = impact(ROW, set(ROW, "D", "500"));
    const overlaps = r.diagnostics.broke.filter((d) => d.code === "W_FURNITURE_OVERLAP");
    expect(overlaps.length).toBeGreaterThan(0);
    for (const d of overlaps) {
      expect(d.element).toBeUndefined();
      expect(d.among).toEqual(["chair_1", "chair_2", "chair_3", "chair_4"]);
      expect(d.among).toHaveLength(AMONG_MAX);
      expect(d.among_count).toBe(6);
    }
    expect(
      r.summary.some((l) => l.includes("on one of chair_1, chair_2, chair_3, chair_4 and 2 more (6 elements")),
    ).toBe(true);
  });
  it("a hint that quotes one copy's id places the diagnostic on it", () => {
    const loop = readFileSync("test/review-sheet/p10-loopfurn.arch", "utf8");
    const bare = loop.slice(0, loop.indexOf("  for i in")) + "}\n";
    const r = impact(bare, loop);
    expect(r.ok).toBe(true);
    const facing = r.diagnostics.broke.filter((d) => d.code === "W_SEAT_FACING_AWAY").map((d) => d.element);
    // The three in the loop by the id their hint quotes; `chair_7` is the one written on its own.
    expect(facing.slice().sort()).toEqual(["chair_2", "chair_4", "chair_6", "chair_7"]);
    // An overlap quotes the category, not an id: one on a loop's chair names none of the three.
    const overlaps = r.diagnostics.broke.filter((d) => d.code === "W_FURNITURE_OVERLAP");
    expect(overlaps.filter((d) => d.among).length).toBeGreaterThan(0);
    for (const d of overlaps) {
      if (d.element !== undefined) expect(d.among).toBeUndefined();
      else expect(d.among_count).toBe(3);
    }
  });
  it("matches the two sides as before: an unchanged plan has nothing broke or healed", () => {
    const tight = set(ROW, "D", "500");
    const r = impact(tight, tight);
    expect(r.diagnostics.broke).toEqual([]);
    expect(r.diagnostics.healed).toEqual([]);
    expect(r.diagnostics.unchanged_count).toBeGreaterThan(0);
  });
});

suite("two storeys with the same room (PS4.6)", () => {
  const HOUSE = `plan "L" {
  units mm
  let A = 3000
  let B = 3000
  component unit(w) {
    room id=r at (0,0) size w x 3000 label "Bedroom"
  }
  level 1 "Ground" {
    place unit(A) as u at (0,0)
  }
  level 2 "First" {
    place unit(B) as u at (0,0)
  }
}
`;
  it("only the storey that changed has the diagnostic, on its own element", () => {
    const up = impact(HOUSE, set(HOUSE, "B", "1000"));
    expect(found(up.diagnostics.broke.filter((d) => d.code === "W_ROOM_TOO_SMALL"))).toEqual([
      ["W_ROOM_TOO_SMALL", "u.r", undefined, undefined, 2],
    ]);
    const down = impact(HOUSE, set(HOUSE, "A", "1000"));
    expect(found(down.diagnostics.broke.filter((d) => d.code === "W_ROOM_TOO_SMALL"))).toEqual([
      ["W_ROOM_TOO_SMALL", "u.r", undefined, undefined, 1],
    ]);
  });
});

suite("an element that was taken away (PS4.6)", () => {
  it("its healed diagnostic is read on the before side only", () => {
    const before = set(TWICE, "B", "1505");
    const after = before.replace("  place unit(B, W) as q at (6000,0)\n", "");
    expect(after).not.toBe(before);
    const r = impact(before, after);
    expect(found(r.diagnostics.healed.filter((d) => d.code === "W_GRID_SNAPPED"))).toEqual([
      ["W_GRID_SNAPPED", "q.d", undefined, undefined, undefined],
    ]);
    expect(r.diagnostics.broke.filter((d) => d.element === "q.d" || d.among?.includes("q.d"))).toEqual([]);
    // What is left of the statement is one element, so a diagnostic on it names it again.
    const small = impact(after, set(after, "A", "1505"));
    expect(found(small.diagnostics.broke)).toEqual([["W_GRID_SNAPPED", "p.d", undefined, undefined, undefined]]);
  });
});
