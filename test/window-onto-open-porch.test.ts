/**
 * RM9.1016: a window or glazed door onto a room with a side left open (a roofed porch). Light comes in there, and
 * nothing in the project says how far, so every reader says "not checked" and none says "no daylight".
 */
import { describe, expect, it } from "vitest";
import { compile, type Intent, lint, lintCoverage, suggestTopology, taste, validateIntent } from "../src/index.js";

interface Porch {
  /** The walls round the porch, which lies at x 4000–6000, y 0–3000, east of the bedroom. */
  walls?: string;
  glass?: string;
  porch?: string;
  more?: string;
  use?: string;
}
const ALL = "(4000,0) (6000,0) (6000,3000) (4000,3000)";
const SIDES =
  "wall exterior thickness 200 { (4000,0) (6000,0) } wall exterior thickness 200 { (4000,3000) (6000,3000) }";
const body = ({ walls = SIDES, glass = "window id=pane", porch, more = "", use = "bedroom" }: Porch) =>
  `room id=bed at (0,0) size 4000x3000 label "" uses ${use}
  ${porch ?? 'room id=p at (4000,0) size 2000x3000 label "敞廊" uses circulation'}
  wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  ${walls}
  door on bed.left at center width 900
  ${glass} on bed.right at center width 1200
  ${more}`;
const plan = (p: Porch, frame = ""): string => {
  const src = frame
    ? `plan "P" { component k() { ${body(p)} } place k() as k at (20000,20000) ${frame} }`
    : `plan "P" { ${body(p)} }`;
  expect(compile(src).errors).toEqual([]);
  return src;
};

const DARK = ["W_BEDROOM_NO_WINDOW", "W_HABITABLE_NO_WINDOW"];
/** What `lint()` says of the room by the porch: lit, dark, or not checked. */
function verdict(src: string): string {
  const dark = lint(src).some((d) => DARK.includes(d.code!));
  const skipped = lintCoverage(src)!.families.some((f) =>
    f.skipped?.some((s) => s.reason === "window-onto-open-porch"),
  );
  expect(dark && skipped).toBe(false);
  return dark ? "dark" : skipped ? "not checked" : "lit";
}

const FRAMES = [0, 90, 180, 270].flatMap((r) => ["", " mirror x"].map((m) => `rotate ${r}${m}`));

describe("a window onto a room with an open side", () => {
  it.each(FRAMES)("is not checked with the side open and dark with it walled, in %s", (frame) => {
    expect(verdict(plan({}, frame))).toBe("not checked");
    expect(verdict(plan({ walls: `wall exterior thickness 200 { ${ALL} }` }, frame))).toBe("dark");
  });

  it("reads a glazed door, a living room and a storey above the same", () => {
    expect(verdict(plan({ glass: "door glazed_sliding" }))).toBe("not checked");
    expect(verdict(plan({ use: "living" }))).toBe("not checked");
    const two = `plan "P" { level 1 { ${body({ walls: `wall exterior thickness 200 { ${ALL} }` })} }
      level 2 { ${body({})} } }`;
    expect(compile(two).errors).toEqual([]);
    expect(
      lint(two)
        .filter((d) => DARK.includes(d.code!))
        .map((d) => d.level),
    ).toEqual([1]);
  });

  it("calls a side open past 300 mm of missing wall, as W_ROOM_NOT_ENCLOSED does", () => {
    const front = (end: number) =>
      `${SIDES} wall exterior thickness 200 { (6000,0) (6000,${end}) }
       wall exterior thickness 200 { (6000,2500) (6000,3000) }`;
    // Square caps close 100 mm more at each end.
    expect(verdict(plan({ walls: front(1900) }))).toBe("not checked");
    expect(verdict(plan({ walls: front(2400) }))).toBe("dark");
  });

  it("looks over a low wall and not over one as high as a door", () => {
    const low = (h: number) => `wall exterior thickness 200 height ${h} { ${ALL} }`;
    expect(verdict(plan({ walls: low(1000) }))).toBe("not checked");
    expect(verdict(plan({ walls: low(2400) }))).toBe("dark");
  });

  it("is dark where the open side gives onto another indoor room, and lit where it is a terrace", () => {
    const beyond = (label: string) => `room id=q at (6000,0) size 2000x3000 label "${label}"
      wall exterior thickness 200 { (6000,0) (8000,0) (8000,3000) (6000,3000) }`;
    expect(verdict(plan({ more: beyond("Hall") }))).toBe("dark");
    expect(verdict(plan({ more: beyond("Terrace") }))).toBe("not checked");
    expect(verdict(plan({ porch: 'room id=p at (4000,0) size 2000x3000 label "Porch"' }))).toBe("lit");
  });

  it("reads the shape of the porch: a spare vertex, a slope, a curve", () => {
    const poly = (points: string) => `room id=p polygon ${points} label "p" uses circulation`;
    for (const points of [
      "(4000,0) (6000,0) (6000,1500) (6000,3000) (4000,3000)",
      "(4000,0) (6000,0) (5000,3000) (4000,3000)",
      "(4000,0) arc (4000,3000) radius 1500 cw",
    ]) {
      expect(verdict(plan({ porch: poly(points), walls: "" }))).toBe("not checked");
      expect(verdict(plan({ porch: poly(points), walls: `wall exterior thickness 200 { ${points} }` }))).toBe("dark");
    }
  });

  it("does not take a plan whose own walls are missing for a porch", () => {
    const sketch = `plan "P" { room id=bed at (0,0) size 4000x3000 label "" uses bedroom
      room id=p at (4000,0) size 2000x3000 label "" uses circulation
      wall id=s partition thickness 100 { (4000,0) (4000,3000) }
      window on s at center width 1200 }`;
    expect(compile(sketch).errors).toEqual([]);
    expect(verdict(sketch)).toBe("dark");
  });

  it("has an ordinary window elsewhere count as before", () => {
    expect(verdict(plan({ more: "window on bed.top at center width 1200" }))).toBe("lit");
  });

  it("asks nothing of suggest, leaves the brief unmeasured and the taste figures out", () => {
    const open = plan({});
    const shut = plan({ walls: `wall exterior thickness 200 { ${ALL} }` });
    const codes = (src: string) => suggestTopology(src).map((s) => s.code);
    const brief = { roomsInclude: [{ concept: "bedroom", windows: { min: 1 } }] } as Intent;
    const asked = (src: string) => validateIntent(src, brief).violations.map((v) => v.code);
    const reason = (src: string, id: string) => taste(src).criteria.find((c) => c.id === id)!.reason;
    expect(codes(open)).not.toContain("W_BEDROOM_NO_WINDOW");
    expect(codes(shut)).toContain("W_BEDROOM_NO_WINDOW");
    expect(asked(open)).toEqual(["E_INTENT_UNMEASURED"]);
    expect(asked(shut)).toEqual(["E_INTENT_NO_WINDOW"]);
    for (const id of ["R7", "R12"]) {
      expect(reason(open, id)).toBe("window-onto-open-porch");
      expect(reason(shut, id)).not.toBe("window-onto-open-porch");
    }
  });
});
