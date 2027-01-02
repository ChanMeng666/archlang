/** A hinged leaf that would pass through a wall, or run into a sliding door's track or panel (RM9.1014). */

import { describe, expect, it } from "vitest";
import { applyFixes, compile, lint } from "../src/index.js";

const found = (src: string) => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src).filter((d) => d.code === "W_SWING_OBSTRUCTED");
};
/** The leaf's length, the room for it and the shortfall, of each warning. */
const numbers = (src: string) =>
  found(src).map((d) => {
    const m = /leaf is (\d+) mm .*?room for (\d+) mm \((\d+) mm short\)/.exec(d.message);
    return m ? m.slice(1).map(Number) : d.message;
  });

/** A hall `clear` mm between its walls, and a door with a leaf `leaf` mm long that opens into it. */
const hall = (clear: number, leaf: number, opposite = "", door = "swing into h") => `
  wall id=s exterior thickness 100 { (0,0) (5000,0) (5000,3000) (0,3000) (0,0) }
  wall id=o exterior thickness 100 { (0,3000) (0,${3100 + clear}) (5000,${3100 + clear}) (5000,3000) }
  room id=a at (0,0) size 5000x3000 label "A"
  room id=h at (0,3000) size 5000x${100 + clear} label "Hall" uses hall
  door id=d at (2000,3000) width ${leaf} wall s ${door}
  ${opposite}
`;
/** A hinged door from x 450 to 1350, and a `barn` door with its centre at x `at` beside it. */
const beside = (at: number, barn = "slide left swing in") => `
  wall id=s exterior thickness 100 { (0,0) (5000,0) (5000,3000) (0,3000) close }
  room id=a at (0,0) size 5000x3000 label "A"
  door id=d at (900,0) width 900 wall s hinge near start swing into a
  door id=b barn at (${at},0) width 800 wall s ${barn}
`;
const plan = (body: string) => `plan "P" {\n  units mm\n${body}\n}`;
const TURNS = ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"];
/** The same drawn by a component, turned, on two storeys. */
const placed = (body: string, turn: string) => `plan "C" {
  units mm
  component c() {${body}}
  level 0 height 3000 { place c() as g at (0,0) ${turn} }
  level 1 height 3000 { place c() as g at (0,0) ${turn} }
}`;

describe("a leaf longer than the room it opens into", () => {
  it("is reported with the room there is, and one that just fits is not", () => {
    for (const clear of [400, 600, 800, 848])
      expect(numbers(plan(hall(clear, 850)))).toEqual([[850, clear, 850 - clear]]);
    for (const clear of [849, 850, 851, 1200]) expect(numbers(plan(hall(clear, 850)))).toEqual([]);
    expect(numbers(plan(hall(800, 800)))).toEqual([]);
  });

  it("turned and mirrored, in a component, on two storeys", () => {
    for (const turn of TURNS) {
      const at = (clear: number) => [turn, numbers(placed(hall(clear, 850), turn))];
      expect(at(600)).toEqual([
        turn,
        [
          [850, 600, 250],
          [850, 600, 250],
        ],
      ]);
      expect(at(850)).toEqual([turn, []]);
    }
  });

  it("on walls of a 3-4-5 slope", () => {
    const slope = (clear: number) => {
      const at = (x: number, y: number) => `(${(4 * x - 3 * y) / 5},${(3 * x + 4 * y) / 5})`;
      const far = 3100 + clear;
      return plan(`
  wall id=s exterior thickness 100 { ${at(0, 0)} ${at(5000, 0)} ${at(5000, 3000)} ${at(0, 3000)} ${at(0, 0)} }
  wall id=o exterior thickness 100 { ${at(0, 3000)} ${at(0, far)} ${at(5000, far)} ${at(5000, 3000)} }
  room id=a polygon ${at(0, 0)} ${at(5000, 0)} ${at(5000, 3000)} ${at(0, 3000)} label "A"
  room id=h polygon ${at(0, 3000)} ${at(5000, 3000)} ${at(5000, far)} ${at(0, far)} label "Hall" uses hall
  door id=d at ${at(2000, 3000)} width 850 wall s swing into h`);
    };
    expect(numbers(slope(600))).toEqual([[850, 600, 250]]);
    expect(numbers(slope(850))).toEqual([]);
  });

  it("in feet, where a leaf as long as the hall is wide fits", () => {
    const feet = (deep: string) =>
      plan(`
  room id=a at (0,0) size 16ft x 10ft label "A"
  room id=h at (0,10ft) size 16ft x ${deep} label "Hall" uses hall
  walls from rooms exterior 4in partition 4in
  door id=d between a and h at 6ft from start width 2ft10in swing into h`);
    expect(numbers(feet("3ft2in"))).toEqual([]);
    expect(numbers(feet("2ft10in"))).toEqual([[864, 762, 102]]);
  });

  it("both leaves of a `double` door, and a shorter `leaf`", () => {
    expect(numbers(plan(hall(700, 1600).replace("door id=d", "door id=d double")))).toEqual([[800, 700, 100]]);
    expect(numbers(plan(hall(800, 1600).replace("door id=d", "door id=d double")))).toEqual([]);
    expect(numbers(plan(hall(800, 850, "", "leaf 800 swing into h")))).toEqual([]);
  });

  it("a doorway or a demolished wall opposite lets it through; a window does not", () => {
    const opposite = (what: string) => numbers(plan(hall(600, 850, `${what} at (2000,3700) width 1800 wall o`)));
    expect(opposite("opening")).toEqual([]);
    expect(opposite("window")).toEqual([[850, 600, 250]]);
    const gone = hall(600, 850).replace("id=o exterior thickness 100", "id=o exterior thickness 100 status demolish");
    expect(gone).toContain("demolish");
    expect(numbers(plan(gone))).toEqual([]);
  });

  it("a wall beside the leaf, and one that stands in the doorway, are not in its way", () => {
    // Flush with the hinge's jamb, and one that meets the doorway: a junction, told as one.
    const wall = (x: number) =>
      plan(`${hall(1500, 850)}\n  wall id=w partition thickness 100 { (${x},3000) (${x},4600) }`);
    for (const x of [1525, 2475]) expect(numbers(wall(x))).toEqual([]);
    expect(numbers(wall(2100))).toEqual([]);
    expect(lint(wall(2100)).map((d) => d.code)).toContain("W_OPENING_AT_JUNCTION");
    // The control: a stub that stops before the doorway is in its way.
    const stub = plan(`${hall(1500, 850)}\n  wall id=w partition thickness 100 { (2100,3500) (2100,4600) }`);
    expect(numbers(stub)).toHaveLength(1);
  });

  it("each hint it gives clears it, and none leads into another wall", () => {
    const src = plan(hall(800, 850));
    const [d] = found(src);
    expect(d!.hints!.join("\n")).toContain("Open it to the other side of the wall");
    expect(d!.hints!.join("\n")).toContain("Narrow the door to 800 mm or less");
    for (const [from, to] of [
      ["width 850", "width 800"],
      ["swing into h", "swing into a"],
      ["door id=d at", "door id=d pocket at"],
    ] as const)
      expect(found(src.replace(from, to).replace(/(pocket .*) swing into h/, "$1"))).toEqual([]);
    // Two shallow rooms back to back: the other side is no way out.
    const both = plan(`
  room id=a at (0,0) size 5000x700 label "A"
  room id=h at (0,700) size 5000x700 label "Hall" uses hall
  walls from rooms exterior 100 partition 100
  door id=d between a and h at 2000 from start width 850 swing into h`);
    const [e] = found(both);
    expect(e!.hints!.join("\n")).not.toContain("Open it to the other side");
    expect(e!.hints!.join("\n")).not.toContain("Hang the leaf on the other jamb");
  });

  it("a flip offered for a piece of furniture does not swing the leaf into a wall", () => {
    // A chest stands by the far jamb's side; hung there, the leaf would meet the stub.
    const body = (stub: string) =>
      plan(`${hall(1500, 850, stub)}
  furniture id=c dresser at (2350,3650) size 400x400`);
    const fixes = (src: string) => found(src).flatMap((d) => d.fixes ?? []);
    const open = body("");
    expect(fixes(open)).toHaveLength(1);
    expect(found(applyFixes(open, fixes(open)).output)).toEqual([]);
    expect(fixes(body("wall id=w partition thickness 100 { (1600,3600) (1600,4600) }"))).toEqual([]);
  });
});

describe("a leaf and a door that slides beside it", () => {
  it("runs into the track of a `barn` door until it just clears it", () => {
    // The track reaches one leaf and a half from the barn door's centre on the side it slides to: 1200 mm.
    expect(numbers(plan(beside(2200)))).toEqual([[900, 550, 350]]);
    expect(numbers(plan(beside(2540)))).toEqual([[900, 890, 10]]);
    for (const at of [2549, 2550, 2560]) expect(numbers(plan(beside(at)))).toEqual([]);
    expect(found(plan(beside(2200)))[0]!.hints!.join("\n")).toContain("track or panel it meets is `b`");
  });

  it("not where the door slides the other way, or hangs on the other side", () => {
    expect(numbers(plan(beside(2200, "slide right swing in")))).toEqual([]);
    expect(numbers(plan(beside(2200, "slide left swing out")))).toEqual([]);
    expect(numbers(plan(beside(2050, "slide both swing in")))).toEqual([[900, 800, 100]]);
  });

  it("turned and mirrored, in a component, on two storeys", () => {
    for (const turn of TURNS) {
      expect([turn, found(placed(beside(2200), turn)).length]).toEqual([turn, 2]);
      expect([turn, found(placed(beside(2550), turn)).length]).toEqual([turn, 0]);
    }
  });

  it("the panel of a `sliding` door in the wall opposite, past the wall's face", () => {
    for (const [kind, room] of [
      ["sliding", 825],
      ["glazed_sliding", 820],
    ] as const) {
      const at = (leaf: number) => numbers(plan(hall(800, leaf, `door id=b ${kind} at (2000,3900) width 1800 wall o`)));
      expect([kind, at(850)]).toEqual([kind, [[850, room, 850 - room]]]);
      expect([kind, at(room)]).toEqual([kind, []]);
    }
  });
});
