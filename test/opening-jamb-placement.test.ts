/** Jamb placements against independently measured centres and complete centre controls. */
import { expect, it } from "vitest";
import { compile } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import type { RDoor, RWindow, ROpening } from "../src/ir.js";
import { haus, inside, survey } from "./helpers/wall-survey.js";

const rooms = `room id=a at (0,0) size 4000x3600
room id=b right-of a size 4000x3600`;
const walls = "walls from rooms exterior 200 partition 100";
const tape = (line: string, grid = 0) => `plan "Tape" { units mm grid ${grid}
${rooms}
${walls}
${line}
}`;
const free = (pos: string, width = 1200, points = "(4000,0) (0,0)") =>
  `plan "Free" { wall id=f exterior thickness 200 { ${points} } window id=n on f at ${pos} width ${width} }`;
const shared = (gap: number, width = 800, grid = 0, kind = "door", mark = "face a.top") =>
  tape(`${kind} id=n between a and b at ${gap} from ${mark} to jamb width ${width}`, grid);
const placed = (src: string, id = "n") => {
  expect(compile(src).errors, src).toEqual([]);
  return resolvePlan(src).ir!.elements.find((e): e is RDoor | RWindow | ROpening => e.id === id)!;
};
const problem = (src: string, code = "E_OPENING_DATUM") => {
  const d = compile(src).diagnostics.find((x) => x.code === code);
  expect(d, src).toBeDefined();
  return [d!.message, ...(d!.hints ?? [])].join(" ");
};

it.each([
  ["face a.top", 1300],
  ["a.top", 1200],
  ["face end", 2300],
  ["face a.bottom", 2300],
  ["end", 2400],
] as const)("starts the shared run at %s", (mark, y) => {
  const src = shared(800, 800, 0, "door", mark);
  const d = placed(src);
  expect(d.at).toEqual({ x: 4000, y });
  expect(d._relation?.at).toBe(`800 from ${mark} to jamb`);
  expect(compile(src).svg).toBe(compile(src.replace(`800 from ${mark} to jamb`, `${y} from start`)).svg);
});

it("draws the same schedules and dimension chains as the two independent centre controls", () => {
  const src = tape(`window id=sky on a.top at 600 from face end to jamb width 1200
    door id=d between a and b at 800 from face a.top to jamb width 800`).replace(
    "grid 0",
    "grid 0 dims auto all schedule openings sizes",
  );
  const control = src
    .replace("600 from face end to jamb", "1250 from end")
    .replace("800 from face a.top to jamb", "1300 from a.top");
  const out = compile(src);
  expect(out.errors).toEqual([]);
  expect(compile(control).errors).toEqual([]);
  expect(out.svg).toEqual(compile(control).svg);
  expect(out.scene).toEqual(compile(control).scene);
  const thick = src.replace("partition 100", "partition 200");
  expect(placed(thick, "sky").at.x).toBe(2700);
  const polygon = src
    .replace("at (0,0) size 4000x3600", "polygon (0,0) (2000,0) (4000,0) (4000,3600) (0,3600)")
    .replace("right-of a", "at (4000,0)");
  expect(placed(polygon, "sky").at.x).toBe(2750);
  expect(placed(polygon, "d").at.y).toBe(1300);
});

it("keeps the first edge fixed for a change in width and moves with a meeting face", () => {
  expect(placed(shared(800, 801)).at.y).toBe(1300.5);
  expect(placed(shared(800, 1000)).at.y).toBe(1400);
  expect(placed(shared(800).replace("exterior 200", "exterior 300")).at.y).toBe(1350);
  expect(placed(free("600 from start to jamb")).at.x).toBe(2800);
  expect(placed(free("600 from end to jamb")).at.x).toBe(1200);
  expect(placed(free("2800 from end to jamb")).at.x).toBe(3400);
  expect(placed(free("600 from a.right to jamb").replace("wall id", rooms + " wall id")).at.x).toBe(2800);
});

it.each([true, false])("uses the resolved face of the survey and the full cut (face walls %s)", (face) => {
  const orig = haus(survey(face) + inside(face));
  expect(compile(orig).errors).toEqual([]);
  const gap = orig.replace("at 3220", "at 280cm from face start to jamb");
  expect(compile(gap).svg).toBe(compile(orig).svg);
  const door = gap.replace("door on", "door id=n on").replace("280cm", "244cm");
  expect(placed(door).at).toEqual({ x: 3580, y: 2660 });
  expect(placed(door.replace("width 840", "width 940")).at.x).toBe(3630);
  expect(placed(door.replace("244cm from face start", "520 from face end")).at.x).toBe(3580);
  for (const [end, x] of [
    ["start", 1920],
    ["end", 5660],
  ] as const) {
    const win = haus(survey(face) + `\nwindow id=n on w_aussenflur at 600 from face ${end} to jamb width 1200`);
    expect(placed(win).at).toEqual({ x, y: 360 });
  }
});

it("refuses a named polyline, ring, sloping or curved target and accepts the room edge of a ring", () => {
  const ring = "(0,0) (4000,0) (4000,3600) (0,3600) close";
  for (const points of [ring, "(0,0) (2000,0) (4000,0)", "(0,0) (4000,500)", "(0,0) arc (4000,0) radius 3000"])
    expect(problem(free("600 from start to jamb", 1200, points))).toMatch(/centre/);
  const win = free("600 from face start to jamb", 1200, ring)
    .replace("wall id", rooms + " wall id")
    .replace("on f ", "on a.top ");
  expect(placed(win).at.x).toBe(1300);
  expect(problem(win.replace("window", "wall partition thickness 100 { (0,0) (500,1000) } window"))).toMatch(/square/);
});

it("allows a flush cased opening through half a millimetre", () => {
  for (const gap of [0, 0.5]) expect(placed(shared(gap, 800, 0, "opening")).at.y).toBe(500 + gap);
  problem(shared(1, 800, 0, "opening"), "E_OPENING_NIB");
  problem(shared(-1));
  problem(shared(800, 801, 50));
  problem(shared(33554433), "E_OUT_OF_RANGE");
});

it.each([800, 1000])("pastes only verified gap and width advice at width %i", (width) => {
  const replay = (src: string, expected: string, code = "E_OPENING_DATUM") => {
    expect(problem(src, code)).toContain(expected);
    const fixed = src.replace(/at [^\n]+? to jamb/, expected);
    expect(fixed).not.toBe(src);
    expect(compile(fixed).errors, fixed).toEqual([]);
  };
  const slope = free("600 from face end to jamb", width).replace(
    "window",
    "wall partition thickness 100 { (0,0) (300,900) } window",
  );
  replay(slope, "at 600 from end to jamb");
  replay(free("600 from face end to jamb", width), "at 600 from end to jamb");
  replay(free(`${4001 - width} from end to jamb`, width), `at ${4000 - width} from end to jamb`, "E_ATTACH_POS_RANGE");
  replay(shared(99, width, 0, "door", "face end"), "at 100 from face end to jamb", "E_OPENING_NIB");
  replay(shared(99, width), "at 100 from face a.top to jamb", "E_OPENING_NIB");
  replay(shared(3301 - width, width), `at ${3300 - width} from face a.top to jamb`, "E_OPENING_NIB");
  for (const gap of [750, 800]) replay(shared(775, width, 50), `at ${gap} from face a.top to jamb`);
  const big = shared(100, width + 2500);
  expect(problem(big, "E_OPENING_NIB")).toContain("width 3200");
  expect(placed(big.replace(`width ${width + 2500}`, "width 3200")).at.y).toBe(1800);
});

it.each([800.4, 900.4])("uses decimal grid readings for width %i and its proposed moves", (width) => {
  const src = free("600 from start to jamb", width, "(0,0) (4000,0)").replace("wall id", "grid 0.1 wall id");
  const centre = 600 + width / 2;
  expect(placed(src)).toMatchObject({ at: { x: centre, y: 0 }, width });
  const off = src.replace("600 from", "600.05 from");
  const why = problem(off);
  expect(why).toContain("would snap to 600.1 mm");
  problem(src.replace("600 from", "600.000000001 from"));
  for (const gap of ["600", "600.1"]) {
    const move = `at ${gap} from start to jamb`;
    expect(why).toContain(move);
    expect(placed(off.replace("at 600.05 from start to jamb", move)).at.x).toBeCloseTo(centre + Number(gap) - 600, 8);
  }
  expect(problem(src.replace(`width ${width}`, `width ${width + 0.01}`))).toContain("grid changes width");
});

it("reports the actual jamb clearance and distinguishes a wall inside the opening", () => {
  const nib = (gap: number) => problem(shared(gap, 800, 0, "door", "start"), "E_OPENING_NIB");
  expect(nib(150)).toContain("50 mm at the near jamb");
  expect(nib(2650)).toContain("50 mm at the far jamb");
  expect(nib(50)).toContain("wall stands inside the opening");
  expect(placed(shared(200, 800, 0, "door", "start")).at.y).toBe(600);
});

it("names the affected opening in measurement refusals", () => {
  expect(problem(free("600 from face end to jamb"))).toMatch(/Window "n".*no perpendicular wall/);
  expect(problem(free("-1 from end to jamb"))).toContain('Window "n"');
  expect(problem(free("600 from z.top to jamb"), "E_UNKNOWN_REF")).toContain('Window "n"');
  expect(problem(free("2801 from end to jamb"), "E_ATTACH_POS_RANGE")).toContain('Window "n"');
  expect(problem(shared(99), "E_OPENING_NIB")).toContain('Door "n"');
  expect(problem(shared(775, 800, 50))).toContain('Door "n"');
  expect(problem(shared(1, 800, 0, "opening"), "E_OPENING_NIB")).toContain('Opening "n"');
});

it("reads a decimal face on the grid without rounding a written gap onto it", () => {
  const src = free("600 from face end to jamb", 800.4, "(0.3,0) (4000.3,0)").replace(
    "wall id=f",
    "grid 0.1 wall partition thickness 200.4 { (4000.3,0) (4000.3,3000) } wall id=f",
  );
  // 4000.3 - 100.2 - 600 - 400.2
  expect(placed(src).at.x).toBe(2899.9);
  expect(problem(src.replace("600 from", "600.000000001 from"))).toContain("would snap");
  const off = src.replace("600 from", "600.05 from");
  const why = problem(off);
  for (const gap of ["600", "600.1"]) {
    const hint = `at ${gap} from face end to jamb`;
    expect(why).toContain(hint);
    expect(placed(off.replace("at 600.05 from face end to jamb", hint)).at.x).toBe(gap === "600" ? 2899.9 : 2899.8);
  }
});
