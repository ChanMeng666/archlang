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

  const DISCONNECTED = "W_ROOM_DISCONNECTED";
  /** Hall and Study only: the door in the wall between them is the Study's one door. */
  const two = (t: number, x: number): string =>
    one(
      "wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }",
      `wall id=p partition thickness ${t} { (4000,0) (4000,4000) }`,
      `room id=a at (0,0) size ${4000 - t / 2}x4000 label "Hall"`,
      `room id=b at (${4000 + t / 2},0) size ${4000 - t / 2}x4000 label "Study"`,
      "door id=d1 at (1000,0) width 900 wall w",
      `door id=d2 at (${x},2000) width 900 wall p`,
    );

  it("a room whose one door misses it is told the same", () => {
    const [d, ...more] = found(two(300, 3850), DISCONNECTED);
    expect(more).toEqual([]);
    expect(d!.message).toBe('Room "Study" has no door or opening that reaches it — it can\'t be entered.');
    expect(d!.hints![0]).toMatch(WHY);
    expect(d!.hints![0]).toContain("`at (4000,2000)`");
    expect(found(two(300, 4000), DISCONNECTED)).toEqual([]);
    for (const x of [3750, 4000]) {
      expect(hints(two(500, x), DISCONNECTED)).toMatch(WHY);
      expect(hints(two(500, x), DISCONNECTED)).toContain("Draw both rooms to within 200 mm");
    }
    const [none] = found(two(300, 3850).replace(/ +door id=d2.*\n/, ""), DISCONNECTED);
    expect(none!.message).toContain("has no door or opening — it can't be entered.");
    expect(none!.hints).toHaveLength(1);
  });

  it("where three rooms meet it says nothing, in either room order: the door is ambiguous, not too far", () => {
    const rooms = [
      'room id=b at (4000,0) size 4000x2000 label "Study"',
      'room id=c at (4000,2000) size 4000x2000 label "Store"',
      'room id=a at (0,0) size 4000x4000 label "Hall"',
    ];
    for (const order of [rooms, [...rooms].reverse()]) {
      const src = one(
        "wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }",
        "wall id=p partition thickness 100 { (4000,0) (4000,4000) }",
        "wall id=q partition thickness 100 { (4000,2000) (8000,2000) }",
        ...order,
        "door id=d1 at (1000,0) width 900 wall w",
        "door id=d2 at (4000,2000) width 900 wall p",
      );
      expect(found(src, "W_CONNECTOR_AMBIGUOUS")).toHaveLength(1);
      expect(found(src, UNREACHABLE)).toHaveLength(2);
      expect(hints(src, UNREACHABLE)).not.toMatch(/stands in wall/);
    }
  });

  it("in a slanted wall the point it prints is one that joins the rooms", () => {
    const slant = (dx: number, dy: number, at = "1661,1882"): string =>
      one(
        "wall id=p partition thickness 400 { (0,0) (3000,4000) }",
        `room id=a polygon (${dx},${-dy}) (${3000 + dx},${4000 - dy}) (6160,${4000 - dy}) (6160,${-dy}) label "Hall"`,
        `room id=b polygon (${-dx},${dy}) (${3000 - dx},${4000 + dy}) (-3000,${4000 + dy}) (-3000,${dy}) label "Study"`,
        "wall id=e exterior thickness 200 { (6160,-120) (6160,3880) }",
        "door id=d1 at (6160,2000) width 900 wall e",
        `door id=d2 at (${at}) width 900 wall p`,
      );
    for (const [dx, dy] of [
      [159.8, 119.5],
      [159, 119],
    ] as const) {
      const at = hints(slant(dx, dy), DISCONNECTED).match(/`at \((\d+,\d+)\)`/)![1]!;
      expect(found(slant(dx, dy, at), DISCONNECTED), at).toEqual([]);
    }
    // 199.88 mm from each room at the centreline: no whole-number point near it is within 200 mm of both.
    expect(hints(slant(160, 119.8), DISCONNECTED)).toContain("Move the door onto the wall's centreline.");
  });

  it("a door on no wall is reported when the plan compiles", () => {
    const { diagnostics } = compile(row(200, 4000).replace("wall p", "wall nosuch"), { noCache: true });
    expect(diagnostics.map((d) => d.code)).toContain("W_DOOR_OFF_WALL");
  });
});
