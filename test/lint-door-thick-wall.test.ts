/**
 * `W_ROOM_UNREACHABLE` on a door whose point misses a room across a thick wall (card RM9.141): the hint says why.
 * A door written beside the wall's line stands on it (card RM9.520), so what is left to miss is a room drawn too far.
 */
import { describe as suite, expect, it } from "vitest";

import { compile, describe as describePlan, lint, lintWithCoverage, makeVirtualWorld } from "../src/index.js";
import { buildReviewSheet } from "../src/cli/review.js";
import { runArch } from "./helpers/cli.js";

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
  const row = (t: number, x: number, gap = 0): string =>
    one(
      "wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,4000) (0,4000) close }",
      `wall id=p partition thickness ${t} { (4000,0) (4000,4000) }`,
      "wall id=q partition thickness 100 { (8000,0) (8000,4000) }",
      `room id=a at (0,0) size ${4000 - t / 2 - gap}x4000 label "Hall"`,
      `room id=b at (${4000 + t / 2 + gap},0) size ${4000 - t / 2 - gap}x4000 label "Study"`,
      'room id=c at (8000,0) size 4000x4000 label "Store"',
      "door id=d1 at (1000,0) width 900 wall w",
      `door id=d2 at (${x},2000) width 900 wall p`,
      "door id=d3 at (8000,2000) width 900 wall q",
    );
  const WHY =
    /door "d2" stands in wall "p" between "Study" and "Hall" but does not join them|door "d2" stands in wall "p" between "Hall" and "Study" but does not join them/;

  it("written at a face, it joins the rooms as on the centreline (RM9.520)", () => {
    for (const x of [3850, 4150]) {
      const src = row(300, x);
      expect(found(src, UNREACHABLE)).toEqual([]);
      const between = (s: string) => describePlan(s).access.edges.find((e) => e.doorId === "d2")!.between;
      expect(between(src)).toEqual(["a", "b"]);
      expect(between(src)).toEqual(between(src.replace(`(${x},2000)`, "(4000,2000)")));
    }
  });

  it("where no point of the wall is near enough to both, the rooms are what to draw nearer", () => {
    for (const x of [3750, 4000, 4250]) {
      expect(found(row(500, x), UNREACHABLE)).toEqual([]);
      // One millimetre of daylight beyond each face still breaks the connection.
      expect(hints(row(500, x, 1), UNREACHABLE)).toMatch(WHY);
      expect(hints(row(500, x, 1), UNREACHABLE)).toContain("Draw both rooms to within 250 mm of the wall's centreline");
      expect(hints(row(400, x, 1), UNREACHABLE)).toContain("Draw both rooms to within 200 mm of the wall's centreline");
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
  const two = (t: number, x: number, gap = 0): string =>
    one(
      "wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }",
      `wall id=p partition thickness ${t} { (4000,0) (4000,4000) }`,
      `room id=a at (0,0) size ${4000 - t / 2 - gap}x4000 label "Hall"`,
      `room id=b at (${4000 + t / 2 + gap},0) size ${4000 - t / 2 - gap}x4000 label "Study"`,
      "door id=d1 at (1000,0) width 900 wall w",
      `door id=d2 at (${x},2000) width 900 wall p`,
    );

  it("a room whose one door misses it is told the same", () => {
    for (const x of [3850, 4000, 4150]) expect(found(two(300, x), DISCONNECTED), `${x}`).toEqual([]);
    expect(found(two(500, 4000), DISCONNECTED)).toEqual([]);
    const said = found(two(500, 4000, 1), DISCONNECTED).map((d) => d.message);
    expect(said).toContain('Room "Study" has no door or opening that reaches it — it can\'t be entered.');
    for (const x of [3750, 4000]) {
      expect(hints(two(500, x, 1), DISCONNECTED)).toMatch(WHY);
      expect(hints(two(500, x, 1), DISCONNECTED)).toContain("Draw both rooms to within 250 mm");
      expect(hints(two(400, x, 1), DISCONNECTED)).toContain("Draw both rooms to within 200 mm");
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

  it("in a slanted wall a door the whole numbers leave beside the line joins the rooms (RM9.520)", () => {
    const slant = (dx: number, dy: number, at = "1661,1882"): string =>
      one(
        "wall id=p partition thickness 400 { (0,0) (3000,4000) }",
        `room id=a polygon (${dx},${-dy}) (${3000 + dx},${4000 - dy}) (6160,${4000 - dy}) (6160,${-dy}) label "Hall"`,
        `room id=b polygon (${-dx},${dy}) (${3000 - dx},${4000 + dy}) (-3000,${4000 + dy}) (-3000,${dy}) label "Study"`,
        "wall id=e exterior thickness 200 { (6160,-120) (6160,3880) }",
        "door id=d1 at (6160,2000) width 900 wall e",
        `door id=d2 at (${at}) width 900 wall p`,
      );
    // The last pair is 199.88 mm from each room at the centreline, and no whole number near it is within 200 of both.
    for (const [dx, dy] of [
      [159, 119],
      [159.8, 119.5],
      [160, 119.8],
    ] as const) {
      const src = slant(dx, dy);
      expect(found(src, DISCONNECTED), `${dx}`).toEqual([]);
      const edge = describePlan(src).access.edges.find((e) => e.doorId === "d2")!;
      expect([...edge.between].sort(), `${dx}`).toEqual(["a", "b"]);
    }
    // Past the door's reach it is the rooms that are too far, and the hint says so: half the wall, and on a slope
    // the whole-millimetre diagonal the points of wall and room can stand apart by (`slopeSlack`), 201.41 mm.
    expect(hints(slant(168, 126), DISCONNECTED)).toContain("Draw both rooms to within 201 mm");
  });

  it("a door on no wall is reported when the plan compiles", () => {
    const { diagnostics } = compile(row(200, 4000).replace("wall p", "wall nosuch"), { noCache: true });
    expect(diagnostics.map((d) => d.code)).toContain("W_DOOR_OFF_WALL");
  });

  it("reports a missing host in standalone lint and only once alongside compile", async () => {
    const code = "W_DOOR_OFF_WALL";
    const good = row(200, 4000);
    const src = good.replace("wall p", "wall nosuch");
    const [d] = found(src, code);
    expect(d?.message).toBe("A door has no host wall.");
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("door id=d2 at (4000,2000) width 900 wall nosuch");
    expect(d!.relatedSpans?.[0]?.span).toEqual(compile(src).diagnostics[0]!.relatedSpans![0]!.span);
    expect(lintWithCoverage(src).diagnostics).toEqual([d]);
    expect(found(good, code)).toEqual([]);
    expect(found(one("door at (0,0) width 900"), code)).toEqual([]);
    // A distant point still has a nearest segment. That remains a compile warning.
    expect(compile(row(200, 4600)).diagnostics.map((w) => w.code)).toContain(code);
    expect(found(row(200, 4600), code)).toEqual([]);
    for (const args of [
      ["lint"],
      ["validate"],
      ["validate", "--profile", "residential-basic"],
      ["compile", "--strict"],
    ]) {
      const r = await runArch([...args, "-", "--json"], { input: src });
      expect(JSON.parse(r.stdout).diagnostics.filter((w: { code: string }) => w.code === code)).toHaveLength(1);
    }
    const sheet = buildReviewSheet(src);
    if ("kind" in sheet) throw new Error(sheet.kind);
    expect(sheet.marks.filter((m) => m.code === code).map((m) => m.channel)).toEqual(["compile"]);
  });

  it("reports unhosted windows and cased openings once and keeps each instance's span", async () => {
    const src = one(
      "wall id=w exterior thickness 200 { (0,0) (6000,0) }",
      "window id=p at (1000,0) width 900 wall bad",
      "opening id=q at (3000,0) width 900 wall bad",
    );
    const codes = ["W_WINDOW_OFF_WALL", "W_OPENING_OFF_WALL"];
    const missing = (s: string) => lint(s).filter((d) => codes.includes(d.code!));
    const warnings = missing(src);
    expect(warnings.map((d) => d.code)).toEqual(codes);
    expect(warnings.map((d) => d.message)).toEqual(["A window has no host wall.", "A cased opening has no host wall."]);
    expect(warnings.map((d) => d.span)).toEqual(compile(src).diagnostics.map((d) => d.span));
    const good = src.replaceAll("wall bad", "wall w");
    expect(compile(good).diagnostics).toEqual([]);
    expect(missing(good)).toEqual([]);
    expect(missing(good.replaceAll(",0) width", ",800) width"))).toEqual([]);
    for (const args of [["lint"], ["validate"], ["compile", "--strict"]]) {
      const r = await runArch([...args, "-", "--json"], { input: src });
      const ds = JSON.parse(r.stdout).diagnostics as { code: string }[];
      expect(ds.filter((d) => codes.includes(d.code)).map((d) => d.code)).toEqual(codes);
    }
  });

  it("keeps a missing host after the findings of lower storeys", () => {
    const src = one(
      'level 1 { room at (0,0) size 3000x3000 label "Bedroom" uses bedroom }',
      "level 2 { wall partition thickness 100 { (0,0) (3000,0) } door at (1500,0) width 900 wall absent }",
    );
    expect(compile(src).errors).toEqual([]);
    expect(
      lint(src)
        .filter((d) => d.code === "W_NO_ENTRANCE" || d.code === "W_DOOR_OFF_WALL")
        .map((d) => [d.level, d.code]),
    ).toEqual([
      [1, "W_NO_ENTRANCE"],
      [2, "W_DOOR_OFF_WALL"],
    ]);
  });

  it("keeps each imported instance and storey even at a shared door span", () => {
    const lib = one(
      "component Bay() {",
      "wall id=w exterior thickness 200 { (0,0) (4000,0) }",
      "door id=d at (2000,0) width 900 wall absent",
      "}",
    );
    const src = one(
      'import "bay.arch": Bay',
      "level 1 { place Bay() as a at (0,0) rotate 90 }",
      "level 2 { place Bay() as a at (0,0) mirror x",
      "place Bay() as b at (6000,0) }",
    );
    const read = (text: string) => {
      const world = makeVirtualWorld({ "bay.arch": text });
      expect(compile(src, { world }).errors).toEqual([]);
      return lint(src, { world }).filter((d) => d.code === "W_DOOR_OFF_WALL");
    };
    expect(read(lib).map((d) => [d.file, d.level, d.instance])).toEqual([
      ["bay.arch", 1, "a"],
      ["bay.arch", 2, "a"],
      ["bay.arch", 2, "b"],
    ]);
    expect(read(lib.replace("wall absent", "wall w"))).toEqual([]);
  });
});
