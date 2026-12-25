/**
 * One answer to "has this room a window?" (card RM9.569): a glazed door to the outside and a window in
 * the roof over a room count for `lint`, the intent check, the taste criteria and `describe()`'s
 * facts alike. A plan with ordinary windows only reads as it did.
 */

import { describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  type Intent,
  lint,
  suggestTopology,
  taste,
  validateIntent,
} from "../src/index.js";
import { tasteWork } from "../src/taste/index.js";

const plan = (body: string): string => {
  const src = `plan "P" {\n  units mm\n${body}\n}`;
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return src;
};
type Band = { min?: number; max?: number; facing?: "N" | "S" | "E" | "W" | "equator_side" };
const asked = (src: string, windows: Band, concept = "bedroom") =>
  validateIntent(src, { roomsInclude: [{ concept, windows }] } as Intent);
const windowDetail = (src: string, windows: Band, concept?: string): [boolean, string] => {
  const a = asked(src, windows, concept).assertions.find((x) => x.predicate.kind === "room-windows")!;
  return [a.pass, a.detail];
};
const criterion = (src: string, id: string) => taste(src).criteria.find((c) => c.id === id)!;

/** What each reader says of a plan whose one habitable room is a bedroom: has it a window? */
const readings = (src: string): Record<string, boolean> => ({
  lint: !lint(src).some((d) => d.code === "W_BEDROOM_NO_WINDOW"),
  suggest: !suggestTopology(src).some((s) => s.code === "W_BEDROOM_NO_WINDOW"),
  intent: asked(src, { min: 1 }).violations.every((v) => v.code !== "E_INTENT_NO_WINDOW"),
  "intent, none wanted": asked(src, { min: 0, max: 0 }).violations.some((v) => v.code === "E_INTENT_NO_WINDOW"),
  "taste R7": criterion(src, "R7").score! > 0,
  "taste R12": criterion(src, "R12").message !== "No habitable room has a window: the dwelling has no aspect.",
});
const all = (v: boolean) => ({
  lint: v,
  suggest: v,
  intent: v,
  "intent, none wanted": v,
  "taste R7": v,
  "taste R12": v,
});

const SHELL = `wall id=shell exterior thickness 300 { (0,0) (5000,0) (5000,4000) (0,4000) close }
room id=bed at (0,0) size 5000x4000 label "Bedroom" uses bedroom
door on bed.left at 3000 from start width 900 swing into bed`;
const ROOF = "roof id=rf overhang 500 ridge x pitch 35 eaves 2700 ceiling 2500";
const roofWindow = (x: number, tail = ""): string => `roof_window at (${x},1000) width 1140 length 1180${tail}`;
const glazed = (edge: string, tail = ""): string => `door glazed_sliding on bed.${edge} at center width 2000${tail}`;

describe("every reader gives one answer", () => {
  it.each([
    ["no glazing", "", false],
    ["a window", "window on bed.top width 1200", true],
    ["a glazed door to the outside", glazed("top"), true],
    ["a solid sliding door", "door sliding on bed.top at center width 2000", false],
    ["a roof window over it", `${ROOF}\n${roofWindow(2000)}`, true],
    ["a roof window that comes out", `${ROOF}\n${roofWindow(2000, " status demolish")}`, false],
    [
      "a roof window in a roof that comes out",
      `${ROOF.replace("roof ", "roof ")} status demolish\n${roofWindow(2000, " status demolish")}`,
      false,
    ],
  ])("%s", (_name, body, lit) => {
    expect(readings(plan(`${SHELL}\n${body}`))).toEqual(all(lit));
  });

  it("a glazed door to a terrace lights the room, one to a hall does not", () => {
    const beside = (other: string): string =>
      plan(`room id=bed at (0,0) size 5000x4000 uses bedroom
room id=o right-of bed size 2000x4000 ${other}
walls from rooms exterior 300 partition 100
door on bed.left at center width 900 swing into bed
door on o.right at center width 900
door glazed_sliding between bed and o at center width 1800`);
    expect(readings(beside('label "Terrace"'))).toEqual(all(true));
    expect(readings(beside("uses hall"))).toEqual(all(false));
  });

  it("describe() lists the glass the others count", () => {
    const d = describePlan(plan(`${SHELL}\n${glazed("top")}\n${ROOF}\n${roofWindow(2000)}`));
    expect(d.windows).toEqual([]);
    expect(d.doors.filter((x) => x.kind === "glazed_sliding").map((x) => x.between)).toEqual([["bed", "exterior"]]);
    expect(d.roof_windows).toHaveLength(1);
  });

  it("a door or a window in a wall that comes out is refused, so none is left to count", () => {
    const src = (opening: string): string =>
      `plan "P" {\nunits mm\n${SHELL}\nwall id=old partition thickness 100 status demolish { (5000,0) (8000,0) }\n${opening}\n}`;
    for (const o of ["window on old at 1500 width 900", "door glazed_sliding on old at 1500 width 1800"])
      expect(compile(src(o)).diagnostics.map((d) => d.code)).toContain("E_OPENING_ON_DEMOLISHED_WALL");
  });
});

describe("the intent's window count", () => {
  const two = `${SHELL}\nwindow on bed.right width 1200\n${glazed("top")}\n${ROOF}\n${roofWindow(2000)}`;

  it("counts each kind and names it", () => {
    expect(windowDetail(plan(two), { min: 3 })).toEqual([
      true,
      'windows: concept "bedroom" ok (found 1 window(s) and 1 glazed door(s) and 1 roof window(s))',
    ]);
    expect(windowDetail(plan(two), { min: 4 })[0]).toBe(false);
  });
  it("holds neither against a `max` of one or more", () => {
    expect(windowDetail(plan(two), { min: 1, max: 1 })[0]).toBe(true);
    expect(windowDetail(plan(`${two}\nwindow on bed.bottom width 1200`), { min: 1, max: 1 })[0]).toBe(false);
  });
  it("`facing` reads the way a glazed door looks, under `north` too; a roof window looks no way", () => {
    const door = `${SHELL}\n${glazed("top")}`;
    expect(windowDetail(plan(door), { min: 1, facing: "N" })[0]).toBe(true);
    expect(windowDetail(plan(door), { min: 1, facing: "S" })[0]).toBe(false);
    expect(windowDetail(plan(`north down\n${door}`), { min: 1, facing: "S" })[0]).toBe(true);
    const roof = plan(`${SHELL}\n${ROOF}\n${roofWindow(2000)}`);
    for (const facing of ["N", "E", "S", "W"] as const)
      expect(windowDetail(roof, { min: 1, facing })[0], facing).toBe(false);
  });
  it("counts one roof window over the edge two rooms share once", () => {
    const pair = plan(`wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,4000) (0,4000) close }
wall id=p partition thickness 100 { (4000,0) (4000,4000) }
room id=a at (0,0) size 4000x4000 uses bedroom
room id=b at (4000,0) size 4000x4000 uses bedroom
door on a.left at center width 900
door on p at 2000 width 800
${ROOF}\n${roofWindow(4000)}`);
    expect(windowDetail(pair, { min: 1 })[1]).toContain("0 window(s) and 1 roof window(s)");
  });
  it("reads each storey's own light, the loft's from the roof the storey below writes", () => {
    const house = (loft: string): string => `plan "P" {
units mm
level 0 "G" height 2700 {
wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
room id=r at (0,0) size 9000x7000 uses living
door on r.bottom at 1000 from start width 1000 swing into r
roof overhang 500 ridge x pitch 35 eaves 2700 ceiling 2500
roof_window at (2200,2200) width 1140 length 1180
}
level 1 "L" height 2500 {
wall id=shell2 exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
${loft}
}
}`;
    const src = house("room id=r at (0,0) size 9000x7000 uses bedroom");
    expect(windowDetail(src, { min: 1 })[0]).toBe(true);
    expect(windowDetail(src, { min: 1 }, "living-room")[0]).toBe(false);
    const r7 = criterion(src, "R7").evidence.map((e) => e.note);
    expect(r7[0]).toContain("glazing 0 m²");
    expect(r7[1]).toContain("glazing 1.35 m²");
  });
});

describe("the taste criteria", () => {
  it("R7 adds a glazed door's opening and a roof window's pane, each at its own size", () => {
    const note = (body: string): string => criterion(plan(`${SHELL}\n${body}`), "R7").evidence[0]!.note;
    expect(note(glazed("top"))).toContain("glazing 4.2 m²"); // 2000 × 2100
    expect(note(glazed("top"))).toContain("heights default");
    expect(note(glazed("top", " head 2400"))).toContain("glazing 4.8 m²");
    expect(note(glazed("top", " head 2400"))).not.toContain("heights default");
    expect(note(`${ROOF}\n${roofWindow(2000)}`)).toContain("glazing 1.35 m²"); // 1140 × 1180
  });
  it("R12 takes a glazed door's side as an aspect, and says so when the only windows are in the roof", () => {
    const r12 = (body: string) => criterion(plan(`${SHELL}\n${body}`), "R12");
    expect(r12("window on bed.right width 1200").measured).toBe(1);
    expect(r12(`window on bed.right width 1200\n${glazed("top")}`).measured).toBe(2);
    const roof = r12(`${ROOF}\n${roofWindow(2000)}`);
    expect(roof.score).toBe(0);
    expect(roof.message).toBe("The habitable rooms have windows in the roof only: the dwelling has no aspect.");
  });
  it("a criterion's cost still bounds its work with many roof windows over one room", () => {
    const many = Array.from({ length: 300 }, (_, i) => `roof_window at (${400 + i * 14},1000) width 10 length 10`);
    for (const { id, cost, work } of tasteWork(plan(`${SHELL}\n${glazed("top")}\n${ROOF}\n${many.join("\n")}`)))
      expect(work, id).toBeLessThanOrEqual(cost);
  });
});
