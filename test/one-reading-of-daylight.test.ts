/**
 * One answer to "has this room a window?" (card RM9.569): a glazed door to the outside and a window in
 * the roof over a room count for `lint`, the intent check, the taste criteria and `describe()`'s
 * facts alike. A court can be a room without an authored use or a gap beyond a partition.
 */

import { describe, expect, it } from "vitest";
import {
  checkPredicates,
  compile,
  compileIntent,
  describe as describePlan,
  feedbackForResult,
  type Intent,
  lint,
  makeVirtualWorld,
  suggestTopology,
  taste,
  validateIntent,
} from "../src/index.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { resolvePlan } from "../src/resolve-full.js";
import { DEFAULT_TOL, roomBox } from "../src/analyze.js";
import { windowServesRoom } from "../src/analyze/connector-checks.js";
import { buildingLight } from "../src/analyze/storey-light.js";
import { segmentsOfWall } from "../src/geometry.js";
import { tasteWork } from "../src/taste/index.js";
import { TASTE_SOURCES, TASTE_WORLD } from "./helpers/taste-sources.js";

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
  "taste R12": !criterion(src, "R12").message.startsWith("No habitable room has a window"),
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
const ROOF = "roof overhang 500 ridge x pitch 35 eaves 2700 ceiling 2500";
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
      `${ROOF} status demolish\n${roofWindow(2000, " status demolish")}`,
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

  const pane = "door id=pane glazed_sliding";
  const court = (opening: string, neighbour = "", site = "") =>
    plan(`${site}
room id=bed at (0,0) size 4000x3000 uses bedroom
${neighbour}
wall id=p partition thickness 100 { (4000,0) (4000,3000) }
wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }
door on bed.left at center width 900
${opening} on p at center width 1200`);
  const side = (name: string) => `room id=c at (4000,0) size 2000x3000 label "${name}"`;

  it.each(["天井", "庭院", "阳台", "露台", "Court", "Light well", "Porch", "Inner LIGHT-well 2"])(
    "counts the east aspect through either kind of glazing onto %s",
    (name) => {
      for (const kind of ["window id=pane", pane]) {
        const src = court(kind, side(name));
        expect(criterion(src, "R12")).toMatchObject({
          score: 0.5,
          evidence: [{ ids: ["pane"], fact: "habitable windows face E" }],
        });
        expect(readings(src)).toEqual(all(true));
      }
    },
  );

  it("requires the whole outdoor name at the end, and respects an explicit use", { timeout: 60_000 }, () => {
    for (const other of [
      ...["阳台门厅", "小庭院房", "Courtney", "Porcher", "Porch room", "Well", "Light stair well", "Winter garden"].map(
        side,
      ),
      `${side("天井")} uses hall`,
      `${side("Porch")} uses entry`,
    ]) {
      expect(criterion(court("window", other), "R12").score, other).toBe(0);
      for (const kind of ["window", pane]) expect(readings(court(kind, other)), other).toEqual(all(false));
    }
    const empty = 'room id=light_well at (4000,0) size 2000x3000 label ""';
    expect(readings(court(pane, empty))).toEqual(all(true));
  });

  it.each([
    "Enclosed porch",
    "Glazed porch",
    "Closed balcony2",
    "Enclosed veranda",
    "Closed loggia",
    "Enclosed deck",
    "封闭露台",
    "室内庭院",
    "室内天井",
    "室内阳台",
    "封阳台",
    "室内 采光井",
    "室内 南阳台1",
    "封闭 阳台二",
    "采光井门厅",
    "closed Porch2",
    "Closed porch",
    "indoor balcony",
    "Indoor courtyard",
    "Enclosed south terrace",
    "Food court1",
    "Indoor court",
    "Squash court",
    "Food court",
    "Tennis Court",
    "Indoor basketball court",
    "badminton court",
    "volleyball court",
    "pickleball court",
    "封闭 阳台",
    "封闭阳台",
    "封闭南阳台1",
    "封闭式阳台",
    "南封闭阳台",
    "封闭 南阳台",
    "北阳台门厅",
    "Courtroom",
    "庭院灯",
    "中庭",
    "露台厨房",
    "Indoor Light Well",
  ])("keeps an indoor neighbour called %s out of the daylight reading", (name) => {
    for (const src of [court(pane, side(name)), court("window", side(name))]) {
      expect(lint(src).map((d) => d.code)).toContain("W_BEDROOM_NO_WINDOW");
      expect(criterion(src, "R7").measured).toEqual({ num: 0, den: 1 });
    }
    expect(criterion(court("window", side(name)), "R12").score).toBe(0);
  });

  it.each(["Enclosed terrace", "Indoor balcony", "Indoor pool"])(
    "keeps glazing towards %s out of the bedroom window minimum and both scores",
    (name) => {
      const src = court(pane, side(name));
      expect(lint(src).map((d) => d.code)).toContain("W_BEDROOM_NO_WINDOW");
      expect(asked(src, { min: 1 }).violations.map((v) => v.code)).toContain("E_INTENT_NO_WINDOW");
      const { criteria } = taste(src);
      expect(criteria.find((c) => c.id === "R7")?.score).toBe(0);
      expect(criteria.find((c) => c.id === "R12")?.score).toBe(0);
    },
  );

  it.each([
    "court1",
    "porch2",
    "light_well2",
    "Lightwell",
    "阳台1",
    "南阳台",
    "主卧阳台",
    "北露台12",
    "内庭院2",
    "Enclosed courtyard",
    "Enclosed garden",
    "Enclosed yard",
    "Closed yard",
    "封闭庭院",
    "2号阳台",
    "阳台二",
    "采光井",
  ])("recognises daylight from the label %s", (name) => {
    const src = court(pane, side(name));
    expect(lint(src).map((d) => d.code)).not.toContain("W_BEDROOM_NO_WINDOW");
    expect(criterion(court("window", side(name)), "R12").score).toBe(0.5);
  });

  it.each(["court1", "porch2", "light_well2", "Lightwell"])("reads %s as a fallback id", (name) => {
    const byId = court(pane, `room id=${name} at (4000,0) size 2000x3000 label ""`);
    expect(criterion(byId, "R12").score).toBe(0.5);
  });

  it("keeps the walled court in the floor area while counting its daylight", () => {
    const src = court(pane, side("庭院"));
    expect(describePlan(src).totals.floor_area_m2).toBe(18);
    expect(describePlan(src).rooms.find((r) => r.id === "c")?.area_m2).toBe(6);
    expect(criterion(src, "R7").measured).toEqual({ num: 1, den: 1 });
  });

  it.each([100, 533])("shares daylight across a drawn court on a %i mm partition", (thickness) => {
    const shared = (kind: string, beyond: string) =>
      plan(`room id=a at (0,0) size 3000x3000 uses bedroom
room id=b at (3000,0) size 3000x3000 uses bedroom
${beyond}
wall id=x partition thickness ${thickness} { (0,0) (6000,0) }
${kind} on x at 3000 width 1200`);
    const yard = 'room id=c at (0,-3000) size 6000x3000 label "庭院"';
    const split =
      'room id=l at (0,-3000) size 3000x3000 label "Court"\nroom id=r at (3000,-3000) size 3000x3000 label "Porch"';
    const dark = (src: string) => lint(src).filter((d) => d.code === "W_BEDROOM_NO_WINDOW");
    for (const other of [yard, split]) {
      for (const kind of ["window id=pane", pane]) {
        const src = shared(kind, other);
        expect(dark(src)).toHaveLength(0);
        expect(criterion(src, "R7").measured).toEqual({ num: 2, den: 2 });
        expect(criterion(src, "R12")).toMatchObject({
          score: 0.5,
          evidence: [{ ids: ["pane"], fact: "habitable windows face N" }],
        });
      }
    }
    expect(dark(shared(pane, `${yard} uses hall`))).toHaveLength(2);
    // One court of the two is enough, as for a window there (RM9.906). Two indoor rooms are not.
    expect(dark(shared(pane, `${split} uses hall`))).toHaveLength(0);
    expect(dark(shared(pane, `${split} uses hall`.replace('"Court"', '"Court" uses hall')))).toHaveLength(2);
    expect(dark(shared("door sliding", yard))).toHaveLength(2);
  });

  it("reports a stale no-window expectation once a court provides daylight", () => {
    const src = court(pane, side("庭院"), 'expect W_BEDROOM_NO_WINDOW reason "No outside wall"');
    expect(lint(src).map((d) => d.code)).toContain("W_EXPECT_UNFULFILLED");
    expect(asked(src, { max: 0 }).violations.map((v) => v.code)).toContain("E_INTENT_NO_WINDOW");
  });

  it("looks across a gap beyond a partition without making an entrance", () => {
    for (const kind of ["window id=pane", pane]) {
      const src = court(kind, "", "site { hemisphere north }");
      expect(readings(src)).toEqual(all(true));
      expect(windowDetail(src, { min: 1, facing: "E" })[0]).toBe(true);
      expect(windowDetail(src, { min: 1, facing: "W" })[0]).toBe(false);
      expect(lint(src).map((d) => d.code)).toContain("W_ROOM_NOT_EQUATOR_FACING");
      expect(criterion(src, "R12").score).toBe(0.5);
      expect(describePlan(src).access.entrances).not.toContain("pane");
    }
    expect(describePlan(court(pane)).doors.find((d) => d.id === "pane")?.between).toEqual(["bed"]);
    expect(readings(court("door sliding"))).toEqual(all(false));
  });

  it("recognises a court in both placements of an imported upper-storey bay", () => {
    const world = makeVirtualWorld({
      "lib.arch": `plan "Lib" { component Bay() {
  room id=bed polygon (0,0) (4000.5,0) (4000.5,1500) (4000.5,3000) (0,3000) label "卧室" uses bedroom
  room id=c at (4000.5,0) size 2000x3000 label "天井"
  wall id=p partition thickness 100 { (4000.5,0) (4000.5,3000) }
  door id=g glazed_sliding on p at center width 1200
}}`,
    });
    const src = `plan "Upper" {
grid 0
import "lib.arch": Bay
level 0 { room at (0,0) size 6000x3000 uses hall }
level 1 {
  place Bay() as a at (0,0) rotate 90 mirror x
  place Bay() as b at (12000,0)
}
}`;
    expect(compile(src, { world }).errors).toEqual([]);
    expect(lint(src, { world }).map((d) => d.code)).not.toContain("W_BEDROOM_NO_WINDOW");
    const { criteria } = taste(src, { world });
    expect(criteria.find((r) => r.id === "R7")?.measured).toEqual({ num: 2, den: 2 });
    expect(criteria.find((r) => r.id === "R12")).toMatchObject({
      score: 1,
      evidence: [{ level: 1, ids: ["a.g", "b.g"] }],
    });
  });

  it("reads each room in a row of equally named courts", () => {
    const src = plan(`for i in 0..2 {
  room at (i*7000,0) size 4000x3000 uses bedroom
  room at (i*7000+4000,0) size 2000x3000 label "庭院"
  wall partition thickness 100 { (i*7000+4000,0) (i*7000+4000,3000) }
  door glazed_sliding at (i*7000+4000,1500) width 1200
}`);
    expect(criterion(src, "R7").measured).toEqual({ num: 2, den: 2 });
    expect(lint(src).map((d) => d.code)).not.toContain("W_BEDROOM_NO_WINDOW");
  });

  it("respects the rounded face of a thick partition and rejects an off-wall door", () => {
    const onWall = (edge: number, other: string) =>
      plan(`grid 0
room id=bed at (0,0) size ${edge} x 3000 uses bedroom
${other}
wall id=p partition thickness 533 { (4000,0) (4000,3000) }
${pane} on p at center width 1200`);
    expect(criterion(onWall(3733, ""), "R12").score).toBe(0.5);
    expect(criterion(onWall(3732, ""), "R12").score).toBe(0);
    expect(criterion(onWall(3733, "room at (4267,0) size 3000x3000 uses hall"), "R12").score).toBe(0);
    const off = plan(`room id=bed at (0,0) size 3000x3000 uses bedroom
wall id=p partition thickness 100 { (4000,0) (4000,3000) }
${pane} at (3000,1500) width 1200`);
    expect(compile(off).diagnostics.map((d) => d.code)).toContain("W_DOOR_OFF_WALL");
    expect(criterion(off, "R12").score).toBe(0);
  });

  it("a window onto a terrace lights the bedroom, whichever room is written first", () => {
    const T = 'room id=t at (0,0) size 2000x4000 label "Terrace"';
    const BED = "room id=bed at (2000,0) size 4000x4000 uses bedroom";
    const beside = (first: string, second: string): string =>
      plan(`${first}\n${second}
wall id=shell exterior thickness 300 { (0,0) (6000,0) (6000,4000) (0,4000) close }
wall id=p partition thickness 100 { (2000,0) (2000,4000) }
door on bed.right at center width 900
window on p at 2000 width 1200`);
    for (const src of [beside(T, BED), beside(BED, T)]) {
      expect(readings(src)).toEqual(all(true));
      expect(windowDetail(src, { min: 1, facing: "W" })[0]).toBe(true);
      expect(windowDetail(src, { min: 1, facing: "E" })[0]).toBe(false);
      expect(criterion(src, "R12").message).toBe("Every habitable window faces W: a single-aspect dwelling.");
    }
  });

  it("a window between bedrooms lights neither, as a glazed door there does not (RM9.936)", () => {
    const src = plan(`wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,4000) (0,4000) close }
wall id=p partition thickness 100 { (4000,0) (4000,4000) }
room id=a at (0,0) size 4000x4000 uses bedroom
room id=b at (4000,0) size 4000x4000 uses bedroom
door on a.left at center width 900
door on p at 800 width 800
window on p at 2600 width 1200`);
    const dark = lint(src).filter((d) => d.code === "W_BEDROOM_NO_WINDOW");
    expect(dark.map((d) => d.message)).toEqual([
      "The bedroom on the left of the plan has no window to the outside (`window_1` looks into another room).",
      "The bedroom on the right of the plan has no window to the outside (`window_1` looks into another room).",
    ]);
    // `suggest` gives the reason in the same words.
    const problems = suggestTopology(src).filter((x) => x.code === "W_BEDROOM_NO_WINDOW");
    expect(problems.length).toBeGreaterThan(0);
    for (const x of problems)
      expect(x.problem).toMatch(/has no window to the outside \(`window_1` looks into another room\)\.$/);
    expect(windowDetail(src, { min: 1 })[0]).toBe(false);
    expect(criterion(src, "R7").measured).toEqual({ num: 0, den: 2 });
    // `describe()` still says which room each window is in.
    expect(describePlan(src).windows[0]!.room).toBe("a");
    // R12 measures the dwelling's outlook. Both sides of this pane are indoors.
    expect(criterion(src, "R12").measured).toEqual({ num: 0, den: 1 });
    expect(criterion(src, "R12").score).toBe(0);
  });

  const FRAMES = ["", " rotate 90", " rotate 180", " rotate 270", " mirror x", " mirror y", " rotate 90 mirror x"];
  it.each(FRAMES)("a window and a glazed door get one answer, placed%s", (frame) => {
    for (const [name, lit] of [
      ["Courtyard", true],
      ["Balcony", true],
      ["", true],
      ["Food court", false],
      ["Glazed porch", false],
      ["Living", false],
    ] as const)
      for (const thickness of [100, 533])
        for (const ends of ["(4000,0) (4000,3000)", "(4000,3000) (4000,0)"])
          for (const kind of ["window", "door glazed_sliding"]) {
            const other = name && `room id=c at (4000,0) size 2000x3000 label "${name}"`;
            const src = plan(`component u() {
room id=bed at (0,0) size 4000x3000 uses bedroom
${other}
wall id=p partition thickness ${thickness} { ${ends} }
${kind} on p at center width 1200
}
place u() as i at (20000,20000)${frame}`);
            const dark = lint(src).some((d) => d.code === "W_BEDROOM_NO_WINDOW");
            expect([kind, name, thickness, !dark]).toEqual([kind, name, thickness, lit]);
          }
  });

  it.each(FRAMES)(
    "a pane that faces undrawn ground for part of its width lights the room behind it, placed%s",
    (frame) => {
      // The clear span runs from y = 1000 to 2000. The other room takes it up to `to`.
      for (const [to, lit] of [
        [1500, true],
        [3000, false],
      ] as const)
        for (const [kind, width] of [
          ["window", 1100],
          ["door glazed_sliding", 1100],
        ] as const) {
          const src = plan(`component u() {
room id=bed at (0,0) size 4000x3000 uses bedroom
room id=h at (4000,0) size 2000x${to} uses hall
wall id=p partition thickness 100 { (4000,0) (4000,3000) }
${kind} on p at center width ${width}
}
place u() as i at (20000,20000)${frame}`);
          expect([kind, to, !lint(src).some((d) => d.code === "W_BEDROOM_NO_WINDOW")]).toEqual([kind, to, lit]);
        }
    },
  );

  it("does not take a room drawn past its own wall for another room", () => {
    const src = plan(`room id=bed at (0,0) size 4000x3000 uses bedroom
wall id=w exterior thickness 200 { (3000,0) (3000,3000) }
window on w at center width 1200`);
    expect(describePlan(src).windows).toHaveLength(1);
    expect(lint(src).filter((d) => d.message.includes("looks into another room"))).toEqual([]);
  });

  it("names the window of a living room that looks indoors, and reads no compass side from it", () => {
    const src = plan(`site { hemisphere north }
room id=liv at (0,0) size 4000x3000 uses living
room id=h at (4000,0) size 2000x3000 uses hall
wall id=p partition thickness 100 { (4000,0) (4000,3000) }
window id=w on p at center width 1200`);
    const found = lint(src);
    expect(found.find((d) => d.code === "W_HABITABLE_NO_WINDOW")?.message).toContain(
      "has no window to the outside (`w` looks into another room); a room people live in needs daylight.",
    );
    expect(found.map((d) => d.code)).not.toContain("W_ROOM_NOT_EQUATOR_FACING");
  });

  it("counts a single exterior pane serving two bedrooms once for R12", () => {
    const src = plan(`room id=a at (0,0) size 3000x3000 uses bedroom
room id=b at (3000,0) size 3000x3000 uses bedroom
wall id=x exterior thickness 200 { (0,0) (6000,0) }
window id=w on x at center width 1200`);
    expect(criterion(src, "R7").measured).toEqual({ num: 2, den: 2 });
    expect(criterion(src, "R12")).toMatchObject({
      measured: { num: 1, den: 1 },
      score: 0.5,
      evidence: [{ ids: ["w"], fact: "habitable windows face N" }],
    });
  });

  it.each(["center", "2850"])("keeps a north window at %s shared by two rooms on the same side", (at) => {
    const src = plan(`grid 0
room id=a at (0,0) size 3000x3000 uses bedroom
room id=b at (3000,0) size 3000x3000 uses bedroom
wall id=x partition thickness 200 { (0,0) (6000,0) }
window id=w on x at ${at} width 1200`);
    expect(criterion(src, "R12")).toMatchObject({
      score: 0.5,
      evidence: [{ ids: ["w"], fact: "habitable windows face N" }],
    });
  });

  it.each([
    [400, 3000, 2],
    [533, 2800, 2],
    [533, 2799, 1],
  ])("uses window contacts at a shared court on a %i mm partition at %i", (thickness, at, count) => {
    for (const kind of ["window id=w", pane]) {
      const src = plan(`grid 0
room id=a at (0,0) size 3000x3000 uses bedroom
room id=b at (3000,0) size 3000x3000 uses bedroom
wall id=x partition thickness ${thickness} { (0,0) (6000,0) }
${kind} on x at ${at} width 1200`);
      expect(lint(src).filter((d) => d.code === "W_BEDROOM_NO_WINDOW")).toHaveLength(2 - count);
      expect(criterion(src, "R7").measured).toEqual({ num: count, den: 2 });
      expect(criterion(src, "R12")).toMatchObject({ score: 0.5, evidence: [{ ids: [kind === pane ? "pane" : "w"] }] });
    }
  });

  it("lights both rooms on the same side of a four-sided court, with one aspect", () => {
    for (const kind of ["window id=w", pane]) {
      const src = plan(`room id=a at (2000,5000) size 3000x3000 uses living
room id=b at (5000,5000) size 3000x3000 uses dining
room id=gallery polygon (0,0) (10000,0) (10000,8000) (8000,8000) (8000,2000) (2000,2000) (2000,8000) (0,8000) uses hall
wall id=x partition thickness 200 { (2000,5000) (8000,5000) }
wall partition thickness 200 { (2000,5000) (2000,2000) (8000,2000) (8000,5000) }
${kind} on x at center width 1200`);
      if (kind === pane) {
        const ir = resolvePlan(src).ir!;
        const read = () => buildingLight([ir], DEFAULT_TOL);
        expect(withStepMeter(MAX_EVAL_STEPS - 1, read)).toHaveProperty("signal");
        expect(withStepMeter(0, read).used).toBeGreaterThanOrEqual(2);
      }
      for (const reading of tasteWork(src)) expect(reading.work, reading.id).toBeLessThanOrEqual(reading.cost);
      expect(lint(src).map((d) => d.code)).not.toContain("W_HABITABLE_NO_WINDOW");
      expect(criterion(src, "R7").measured).toEqual({ num: 2, den: 2 });
      expect(criterion(src, "R12")).toMatchObject({
        score: 0.5,
        evidence: [{ ids: [kind === pane ? "pane" : "w"], fact: "habitable windows face N" }],
      });
    }
  });

  it.each([
    ["Corridor", "uses hall circulation"],
    ["Bedroom", "uses bedroom"],
  ])("keeps only the west aspect with a window into a %s", (label, use) => {
    const src = plan(`room id=a at (0,0) size 3000x3000 uses bedroom
room id=b at (3000,0) size 3000x3000 label "${label}" ${use}
wall id=x exterior thickness 200 { (0,0) (0,3000) }
wall id=y partition thickness 100 { (3000,0) (3000,3000) }
window id=outer on x at center width 1200
window id=shared on y at center width 1200`);
    expect(criterion(src, "R12")).toMatchObject({
      measured: { num: 1, den: 1 },
      score: 0.5,
      evidence: [{ ids: ["outer"], fact: "habitable windows face W" }],
    });
    const budget = tasteWork(src).find((r) => r.id === "R12")!;
    const outer = tasteWork(src.replace("window id=shared on y at center width 1200", "")).find((r) => r.id === "R12")!;
    expect(budget.work).toBeGreaterThan(outer.work + 2);
    expect(budget.work).toBeLessThanOrEqual(budget.cost);
  });

  it.each(["Balcony", "Loggia", "Veranda", "Courtyard"])("keeps an outlook onto a %s", (label) => {
    // A roof over the open side does not change the daylight classifier's reading of these names.
    const cover =
      label === "Courtyard"
        ? "wall exterior thickness 200 { (4500,0) (4500,3000) }"
        : "roof polygon (3000,0) (4500,0) (4500,3000) (3000,3000) ridge x pitch 30 eaves 2700";
    const src = plan(`room id=a at (0,0) size 3000x3000 uses bedroom
room id=b at (3000,0) size 1500x3000 label "${label}"
wall id=x exterior thickness 200 { (0,0) (0,3000) }
wall id=y partition thickness 100 { (3000,0) (3000,3000) }
wall exterior thickness 200 { (3000,0) (4500,0) }
wall exterior thickness 200 { (3000,3000) (4500,3000) }
window id=outer on x at center width 1200
window id=shared on y at center width 1200
${cover}`);
    expect(criterion(src, "R12")).toMatchObject({
      measured: { num: 2, den: 1 },
      score: 1,
      evidence: [{ ids: ["outer", "shared"], fact: "habitable windows face E, W" }],
    });
  });

  it("keeps a window when one wall face has two rooms at its centre", () => {
    const src = plan(`room id=a at (0,0) size 3000x3000 uses bedroom
room id=b at (3000,0) size 1500x1500 uses hall
room id=c at (3000,1500) size 1500x1500 uses hall
wall id=y partition thickness 100 { (3000,0) (3000,3000) }
window id=w on y at center width 1200`);
    expect(criterion(src, "R12").evidence).toEqual([{ ids: ["w"], fact: "habitable windows face E" }]);
  });

  it("keeps an ambiguous pane and takes N before S in either room order", () => {
    const a = "room id=a at (0,0) size 3000x3000 uses bedroom";
    const b = "room id=b at (3000,0) size 1500x1500 uses bedroom";
    const c = "room id=c at (3000,1500) size 1500x1500 uses bedroom";
    // Each room looks across the pane's own wall, also at its corner (RM9.705). With north to
    // the left a looks S and b and c look N, so choosing the first or last room would fail.
    for (const rooms of [
      [a, b, c],
      [c, b, a],
    ]) {
      const src = plan(`north left
${rooms.join("\n")}
wall id=y partition thickness 100 { (3000,0) (3000,3000) }
window id=w on y at center width 1200`);
      expect(criterion(src, "R12").evidence).toEqual([{ ids: ["w"], fact: "habitable windows face N" }]);
    }
  });

  it("uses the rounded face of an odd-width wall and keeps a window beyond it", () => {
    // 533 / 2 rounds out to 267 mm. Only one floor touches the centreline.
    const beside = (x: number) =>
      plan(`grid 0
room id=a at (0,0) size 3000x3000 uses bedroom
room id=b at (${x},0) size 3000x3000 uses hall
wall id=y partition thickness 533 { (3000,0) (3000,3000) }
window id=w on y at center width 1200`);
    expect(criterion(beside(3267), "R12").score).toBe(0);
    expect(criterion(beside(3268), "R12").score).toBe(0.5);
  });

  it("attributes indoor panes to their own storey after rotation and reflection", () => {
    const src = plan(`component Pair() {
  room id=a at (0,0) size 3000x3000 label "卧室" uses bedroom
  room id=b at (3000,0) size 3000x3000 label "卧室" uses bedroom
  wall id=y partition thickness 100 { (3000,0) (3000,3000) }
  window id=w on y at center width 1200
}
level 0 { room at (0,0) size 3000x3000 uses living }
level 1 {
  place Pair() as p at (0,0) rotate 90 mirror x
  place Pair() as q at (12000,0)
}`);
    expect(criterion(src, "R12").evidence).toEqual([{ level: 1, ids: [], fact: "no habitable window faces outside" }]);
  });

  it("a window in a curved bay lights the bedroom behind it for `suggest` too", () => {
    const bay = (w: string): string =>
      plan(`wall id=w exterior thickness 200 { (0,0) (4800,0) (4800,6000) (4000,6000) arc (1400,6000) radius 2000 cw (0,6000) close }
room id=bed at (0,0) size 4800x6000 uses bedroom
door at (0,1000) width 900 wall w
${w}`);
    // The bay's apex, 480 mm outside the room's own edge.
    expect(readings(bay("window at (2700,6480) width 900 wall w"))).toEqual(all(true));
    expect(readings(bay(""))).toEqual(all(false));
  });

  it("the window rows are `windowServesRoom`'s answer on every corpus plan", () => {
    let served = 0;
    for (const { src } of TASTE_SOURCES) {
      const { ir, levels } = resolvePlan(src, { world: TASTE_WORLD });
      const irs = levels.length > 0 ? levels.map((l) => l.ir) : ir ? [ir] : [];
      buildingLight(irs, DEFAULT_TOL).forEach(({ windows }, i) => {
        const rects = new Map(
          irs[i]!.elements.flatMap((e) => (e.kind === "room" ? [[e.id, roomBox(e)] as const] : [])),
        );
        const segs = irs[i]!.walls.flatMap((w) => segmentsOfWall(w));
        for (const { el, rooms } of windows) {
          const ids = [...rects.keys()].filter((id) => windowServesRoom(el, id, rects, DEFAULT_TOL, segs));
          expect(rooms.map((r) => r.room)).toEqual(ids);
          served += ids.length;
        }
      });
    }
    expect(served).toBeGreaterThan(200);
  }, 30_000);

  it("describe() lists the glass the others count", () => {
    const d = describePlan(plan(`${SHELL}\n${glazed("top")}\n${ROOF}\n${roofWindow(2000)}`));
    expect(d.windows).toEqual([]);
    expect(d.doors.filter((x) => x.kind === "glazed_sliding").map((x) => x.between)).toEqual([["exterior", "bed"]]);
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
  it("the correction prompt over a `max` asks to remove, under a `min` to add", () => {
    const prompt = (src: string, w: Band): string => feedbackForResult(asked(src, w)).join("\n");
    expect(prompt(plan(two), { min: 0, max: 0 })).toContain("Remove every window of the");
    const three = plan(`${two}\nwindow on bed.bottom width 1200`);
    expect(prompt(three, { min: 1, max: 1 })).toContain("Remove windows from the");
    expect(prompt(plan(SHELL), { min: 1 })).toContain("Add a window to the");
    expect(JSON.stringify(asked(three, { min: 1, max: 1 }).assertions)).not.toContain("tooMany");
  });
  it("a summary alone gives `checkPredicates` `describe()`'s windows only", () => {
    const predicates = compileIntent({ roomsInclude: [{ concept: "bedroom", windows: { min: 1 } }] } as Intent);
    const row = (src: string) =>
      checkPredicates(predicates, describePlan(src)).find((a) => a.predicate.kind === "room-windows")!;
    expect(row(plan(two)).detail).toBe('windows: concept "bedroom" ok (found 1)');
    expect(row(plan(`${SHELL}\n${glazed("top")}`)).pass).toBe(false);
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
    // R7 shares its 1.3452 m² pane between them; both are still lit.
    expect(criterion(pair, "R7").evidence.map((e) => e.fact.split(" / ")[0])).toEqual([
      "glazing 0.67 m²",
      "glazing 0.67 m²",
    ]);
    expect(lint(pair).map((d) => d.code)).not.toContain("W_BEDROOM_NO_WINDOW");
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
    const r7 = criterion(src, "R7").evidence.map((e) => e.fact);
    expect(r7[0]).toContain("glazing 0 m²");
    expect(r7[1]).toContain("glazing 1.35 m²");
  });
});

describe("the taste criteria", () => {
  it("R7 adds a glazed door's opening and a roof window's pane, each at its own size", () => {
    const note = (body: string): string => criterion(plan(`${SHELL}\n${body}`), "R7").evidence[0]!.fact;
    expect(note(glazed("top"))).toContain("glazing 4.2 m²"); // 2000 × 2100
    expect(note(glazed("top"))).toContain("heights default");
    expect(note(glazed("top", " head 2400"))).toContain("glazing 4.8 m²");
    expect(note(glazed("top", " head 2400"))).not.toContain("heights default");
    expect(note(`${ROOF}\n${roofWindow(2000)}`)).toContain("glazing 1.35 m²"); // 1140 × 1180
  });
  it("R12 takes a glazed door's side as an aspect, and says so when the only windows are in the roof", () => {
    const r12 = (body: string) => criterion(plan(`${SHELL}\n${body}`), "R12");
    expect(r12("window on bed.right width 1200").measured?.num).toBe(1);
    expect(r12(`window on bed.right width 1200\n${glazed("top")}`).measured?.num).toBe(2);
    const roof = r12(`${ROOF}\n${roofWindow(2000)}`);
    expect(roof.score).toBe(0);
    expect(roof.message).toBe("The habitable rooms have windows in the roof only: the dwelling has no aspect.");
  });
  it("R12 distinguishes a roof window and an indoor pane from a room with no outside view", () => {
    const src = plan(`wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,4000) (0,4000) close }
room id=a at (0,0) size 4000x4000 uses bedroom
room id=b at (4000,0) size 4000x4000 uses bedroom
wall id=p partition thickness 100 { (4000,0) (4000,4000) }
window on p at center width 1200
${ROOF}
${roofWindow(2000)}`);
    expect(criterion(src, "R12")).toMatchObject({
      score: 0,
      measured: { num: 0, den: 1 },
      message: "The habitable rooms face outside only through windows in the roof: the dwelling has no aspect.",
      evidence: [{ ids: [], fact: "habitable rooms face outside only through roof windows" }],
    });
  });
  it("R12 reads what stands behind a window at its centre, where its two ends can disagree", () => {
    const src = plan(`wall id=w partition thickness 200 { (0,3000) (9000,3000) }
room id=a at (3000,0) size 4000x3000 label "Living"
room id=b at (1000,3100) size 2500x3000 label "Kitchen"
room id=c at (3500,3100) size 1500x3000 label "Bedroom"
window id=o on w at 2900 width 600`);
    expect(criterion(src, "R12")).toMatchObject({ measured: { num: 1, den: 1 }, evidence: [{ ids: ["o"] }] });
  });
  it("a criterion's cost still bounds its work with many roof windows over one room", () => {
    const many = Array.from({ length: 300 }, (_, i) => `roof_window at (${400 + i * 14},1000) width 10 length 10`);
    for (const { id, cost, work } of tasteWork(plan(`${SHELL}\n${glazed("top")}\n${ROOF}\n${many.join("\n")}`)))
      expect(work, id).toBeLessThanOrEqual(cost);
  });
});
