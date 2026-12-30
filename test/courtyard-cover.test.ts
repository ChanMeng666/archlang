/** Courtyard coverage in `walls from rooms` counts only rectilinear surfaces. */
import { expect, it } from "vitest";
import { compile, describe } from "../src/index.js";
import { D4_ELEMENTS, frameFor, lin } from "./helpers/d4-oracle.js";

const shell = `room polygon (0,0) (5000,0) (5000,1000) (1000,1000) (1000,4000) (5000,4000) (5000,5000) (0,5000)
  room at (4000,1000) size 1000x3000`;
const a = "outdoor id=a deck polygon (1000,1000) (4000,1000) (1000,4000)";
const b = "outdoor id=b water polygon (1000,4000) (4000,1000) (4000,4000)";
const deck = "outdoor id=a deck at (1000,1000) size 3000x3000";
const courtyard = (surfaces: string) => `plan "P" {
  units mm
  schedule outdoor
  ${shell}
  ${surfaces}
  walls from rooms exterior 200 partition 100
}`;

function refusal(src: string) {
  const c = compile(src);
  expect(c.diagnostics.filter((d) => d.severity === "error").map((d) => d.code)).toEqual(["E_ROOMS_NOT_TILING"]);
  expect(c.svg).toBe("");
  return c.errors[0]!.message;
}

it("names an excluded triangle and accepts the rectilinear replacement in every orientation", () => {
  // Turn the input vertices themselves so the coverage test sees each orientation.
  const triangle = courtyard(`${a}\n  ${b}`);
  const fixed = courtyard("outdoor id=a deck polygon (1000,1000) (2500,1000) (4000,1000) (4000,4000) (1000,4000)");
  for (const g of D4_ELEMENTS) {
    const frame = frameFor(g, 1);
    const turn = (src: string) =>
      src
        .replaceAll("at (4000,1000) size 1000x3000", "polygon (4000,1000) (5000,1000) (5000,4000) (4000,4000)")
        .replaceAll(/\((\d+),(\d+)\)/g, (_, x: string, y: string) => {
          const v = lin(frame, { x: Number(x) - 2500, y: Number(y) - 2500 });
          return `(${v.x + 2500},${v.y + 2500})`;
        });
    const message = refusal(turn(triangle));
    expect(message).toContain(
      'outdoor surface "a" has a slanted edge, so it does not count; cover the whole hole with surfaces whose edges are all horizontal or vertical',
    );
    const repaired = turn(fixed);
    expect(compile(repaired).errors).toEqual([]);
    expect(describe(repaired).totals).toMatchObject({ floor_area_m2: 16, outdoor_area_m2: 9 });
  }
});

it("keeps the split, partial and overlapping cover verdicts", () => {
  const split = `${a}\n  ${b}`;
  const message = refusal(courtyard(split));
  expect(message).toContain('outdoor surface "a"');
  expect(message).not.toContain('"b"');
  const alone = describe(`plan "P" { schedule outdoor\n${split}\n}`);
  expect(alone.schedule_outdoor?.map((s) => s.area_m2)).toEqual([4.5, 4.5]);
  expect(compile(courtyard(deck)).errors).toEqual([]);
  expect(compile(courtyard(`${deck}\n  ${b}`)).errors).toEqual([]);
  const short = deck.replaceAll("3000x3000", "2999x3000");
  expect(refusal(courtyard(short))).not.toContain("slanted");
  expect(refusal(courtyard(`${short}\n  ${b}`))).toContain('outdoor surface "b"');
  const overlap = courtyard(`${deck}\n  outdoor id=b water at (2000,2000) size 1000x1000`);
  expect(describe(overlap).totals.outdoor_area_m2).toBe(10);
});

it("ignores unrelated slopes, including contact and overlapping boxes without interior overlap", () => {
  const touching = "outdoor id=c deck polygon (0,0) (1000,1000) (0,5000)";
  const misses = "outdoor id=d deck polygon (0,0) (1500,0) (0,1500)";
  const other = `${touching}\n  ${misses}`;
  expect(refusal(courtyard(other))).toBe(refusal(courtyard("")));
  expect(refusal(courtyard(`${other}\n  ${a}`))).toContain('outdoor surface "a"');
});

it("bounds the name and the number of surfaces in the explanation", () => {
  const msg = refusal(courtyard(`${a.replaceAll("id=a", "id=" + "a".repeat(60_000))}\n  ${b}`));
  expect(msg).toContain("slanted edge");
  expect(msg.length).toBeLessThan(600);
});

it.each([33554433, -33554433])("checks bounds only for a resolved void ring at x=%i", (end) => {
  const codes = (x: number) =>
    compile(`plan "P" { grid 0 void polygon (0,0) (${end},0) (${x},3700) (0,3700) }`).diagnostics.map((d) => d.code);
  expect(codes(Math.sign(end) * 3200)).toEqual(["E_VOID_POLY"]);
  expect(codes(end)).toEqual(["E_OUT_OF_RANGE"]);
});

it.each([
  ["polygon (0,0) (0,5000) (1000,5000) (1000,0) rail top", "E_VOID_RAIL"],
  ["polygon (0,0) (0,5000) (1000,5000) (1000,0) rail 5", "E_VOID_RAIL"],
  ["at (0,0) size 0x1200", "E_VOID_SIZE"],
  ["at (0,0) size 1200x1200 rail 2", "E_VOID_RAIL"],
])("quotes a bounded void name for %s", (body, code) => {
  const src = `plan "P" { grid 0 void id=${"w".repeat(60_000)} ${body} }`;
  const errors = compile(src).diagnostics.filter((d) => d.code === code);
  expect(errors).toHaveLength(1);
  const msg = errors[0]!.message;
  expect(msg.length).toBeLessThan(600);
  expect(msg).toContain(`Void "${"w".repeat(200)}…"`);
});

it("names an excluded slanted void at this hole and accepts its horizontal and vertical replacement", () => {
  const gap = (ring: string) => courtyard(`void id=well polygon ${ring}`);
  const message = (src: string) => {
    const errors = compile(src).diagnostics.filter((d) => d.severity === "error");
    expect(errors.map((e) => e.code)).toEqual(["E_VOID_POLY", "E_ROOMS_NOT_TILING"]);
    return errors[1]!.message;
  };
  const bad = gap("(1000,1000) (4000,1000) (3500,4000) (1000,4000)");
  expect(message(bad)).toContain('void "well" has a slanted edge');
  expect(message(bad.replaceAll("well", "w".repeat(60_000))).length).toBeLessThan(600);
  expect(message(gap("(0,0) (1000,0) (1000,1000) (0,500)"))).not.toContain("well");
  expect(compile(gap("(1000,1000) (2500,1000) (4000,1000) (4000,4000) (1000,4000)")).errors).toEqual([]);
  expect(compile(courtyard("void id=well at (1000,1000) size 3000x3000")).errors).toEqual([]);
});
