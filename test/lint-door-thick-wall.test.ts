/**
 * `W_ROOM_UNREACHABLE` on a door whose point misses a room across a thick wall (card RM9.141): the hint says why.
 */
import { describe as suite, expect, it } from "vitest";

import { compile, lint } from "../src/index.js";

const one = (...body: string[]): string => `plan "F" {\n  units mm\n  height 2745\n    ${body.join("\n    ")}\n}\n`;
const found = (src: string, code: string) => {
  expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src).filter((d) => d.code === code);
};
const hints = (src: string, code: string): string =>
  found(src, code)
    .flatMap((d) => d.hints ?? [])
    .join("\n");

suite("a door at the face of a thick wall (RM9.141)", () => {
  const UNREACHABLE = "W_ROOM_UNREACHABLE";
  /** Hall, Study and Store in a row; the Study's door stands at `x` in a wall `t` thick on x 4000. */
  const row = (t: number, x: number): string =>
    one(
      "wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,4000) (0,4000) close }",
      `wall id=p partition thickness ${t} { (4000,0) (4000,4000) }`,
      "wall id=q partition thickness 100 { (8000,0) (8000,4000) }",
      `room id=a at (0,0) size ${4000 - t / 2}x4000 label "Hall"`,
      `room id=b at (${4000 + t / 2},0) size ${4000 - t / 2}x4000 label "Study"`,
      'room id=c at (8000,0) size 4000x4000 label "Store"',
      "door id=d1 at (1000,0) width 900 wall w",
      `door id=d2 at (${x},2000) width 900 wall p`,
      "door id=d3 at (8000,2000) width 900 wall q",
    );
  const WHY =
    /door "d2" stands in wall "p" between "Study" and "Hall" but does not join them|door "d2" stands in wall "p" between "Hall" and "Study" but does not join them/;

  it("says so, and moving it onto the centreline as written clears it", () => {
    for (const x of [3850, 4150]) {
      const src = row(300, x);
      expect(hints(src, UNREACHABLE)).toMatch(WHY);
      expect(hints(src, UNREACHABLE)).toContain("onto the wall's centreline: `at (4000,2000)`");
      expect(found(src.replace(`(${x},2000)`, "(4000,2000)"), UNREACHABLE)).toEqual([]);
    }
  });

  it("where no point of the wall is near enough to both, the rooms are what to draw nearer", () => {
    for (const x of [3750, 4000, 4250]) {
      expect(hints(row(500, x), UNREACHABLE)).toMatch(WHY);
      expect(hints(row(500, x), UNREACHABLE)).toContain("Draw both rooms to within 200 mm of the wall's centreline");
    }
    const drawn = row(500, 4000)
      .replace("size 3750x4000", "size 4000x4000")
      .replace("at (4250,0) size 3750x4000", "at (4000,0) size 4000x4000");
    expect(found(drawn, UNREACHABLE)).toEqual([]);
  });

  it("an ordinary wall, and a room with no door, get no such hint", () => {
    expect(found(row(200, 3900), UNREACHABLE)).toEqual([]);
    const none = row(300, 3850).replace(/ +door id=d2.*\n/, "");
    expect(hints(none, UNREACHABLE)).not.toMatch(/stands in wall/);
  });

  it("a door on no wall is reported when the plan compiles", () => {
    const { diagnostics } = compile(row(200, 4000).replace("wall p", "wall nosuch"), { noCache: true });
    expect(diagnostics.map((d) => d.code)).toContain("W_DOOR_OFF_WALL");
  });
});
