/** The placement order is independent of export order. Expected points are survey controls. */
import { expect, it } from "vitest";
import { compile, planToJson } from "../src/index.js";

const plan = (body: string) => `plan "Tape" { ${body} }`;
const rooms = `room id=a at (0,0) size 4000x3600
  room id=b right-of a size 4000x3600
  walls from rooms exterior 200 partition 100`;
const edge = (body: string) => plan(rooms + "\n" + body);
const sky = "window id=sky on a.top at 600 from face end to jamb width 1200";
const next = "window id=next on a.top at 400 from sky.start to jamb width 800";
const points = (src: string) => {
  expect(compile(src).errors, src).toEqual([]);
  return planToJson(src).json!.openings.map(({ x, y, width }) => [x, y, width]);
};
const refusal = (src: string, ref: string, code = "E_OPENING_DATUM") => {
  const d = compile(src).diagnostics.find((d) => d.code === code);
  expect(d, src).toBeDefined();
  expect(src.slice(d!.span!.start, d!.span!.end)).toBe(`from ${ref}`);
  return d!.message;
};

it.each([
  ["door", "door", true, false],
  ["door", "window", false, false],
  ["door", "opening", false, false],
  ["window", "door", true, true],
  ["window", "window", true, false],
  ["window", "opening", false, false],
  ["opening", "door", true, true],
  ["opening", "window", true, true],
  ["opening", "opening", true, false],
] as const)("places a %s relative to a %s in both written orders", (target, anchor, first, last) => {
  const a = `${anchor} id=entry on a.top at 1350 from start width 800`;
  const b = `${target} id=sky on a.top at 400 from entry.end to jamb width 1200`;
  for (const [body, ok] of [
    [a + "\n" + b, first],
    [b + "\n" + a, last],
  ] as const) {
    const src = edge(body);
    if (ok) {
      expect(points(src)).toContainEqual([2750, 0, 1200]);
      const control = src.replace("400 from entry.end to jamb", "1250 from end");
      expect(compile(control).errors).toEqual([]);
      expect(compile(src).svg).toBe(compile(control).svg);
    } else refusal(src, "entry.end");
  }
});

it("measures outwards from either cut and distinguishes an unknown id from a later pass", () => {
  expect(points(edge(sky + "\n" + next))).toEqual([
    [2750, 0, 1200],
    [1350, 0, 800],
  ]);
  const fixed = "door id=entry on a.top at 1350 from start width 800";
  const reverse = "window id=sky on a.top at 400 from entry.end to jamb width 1200";
  for (const order of [true, false]) {
    const door = fixed.replace("1350 from start", "400 from sky.start to jamb");
    const src = edge(order ? sky + "\n" + door : door + "\n" + sky);
    expect(refusal(src, "sky.start")).toContain("Doors are placed before windows");
    refusal(src.replace("sky.start", "skyy.start"), "skyy.start", "E_UNKNOWN_REF");
    for (const width of [800, 900]) {
      const repaired = src.replace(door, fixed).replace(sky, reverse).replace("width 800", `width ${width}`);
      expect(points(repaired)).toContainEqual([2750 + (width - 800) / 2, 0, 1200]);
    }
  }
});
