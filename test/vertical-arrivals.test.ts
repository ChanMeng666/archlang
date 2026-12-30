/** RM9.780: the floor and the room where a person steps off a flight or car. */
import { expect, it } from "vitest";
import { describe, lint } from "../src/index.js";
import type { RRoom } from "../src/ir.js";
import { liftSides } from "../src/lift-sides.js";
import { D4_ELEMENTS, type GroupElement } from "./helpers/d4-oracle.js";

function place(g: GroupElement, name: string): string {
  return `place ${name}() as u at (0,0)${g.rotate ? ` rotate ${g.rotate}` : ""}${g.mirror ? " mirror x" : ""}`;
}

it("a cut below a turn leaves the wall across the departing flight", () => {
  // 12 of 18 risers at 3600 / 18 = 200 mm put the floor at 2400, in the wall from head to top.
  for (const g of D4_ELEMENTS) {
    const plan = (head: string, wall = "") => `plan "Turn" {
  height 3600
  component turn() {
    stair id=s dir up width 1000 {
      flight at (1000,2000) size 1000x3080 risers 12
      landing at (1000,1000) size 1000x1000
      flight at (2000,1000) size 1400x1000 risers 6
    }
    wall id=w interior thickness 100 ${wall} { (0,1500) (3000,1500) }
    opening at (1500,1500) width 1400 wall w ${head}
  }
  ${place(g, "turn")}
}`;
    for (const [src, blocked] of [
      [plan("head 2100"), true],
      [plan("head 2400"), true],
      [plan("head 2401"), false],
      [plan(""), false],
      [plan("head 2100", "height 2400"), false],
    ] as const) {
      const d = describe(src, { facts: ["stairs", "clearances"] });
      expect(
        d.diagnostics.filter((x) => x.severity === "error"),
        src,
      ).toEqual([]);
      expect(d.stairs![0]!.landings![0]!.level_mm).toBe(2400);
      expect(d.clearances!.stairs![0]!.landings.find((l) => l.end === "turn")).toEqual({
        end: "turn",
        need_mm: 1000,
        clear_mm: blocked ? 0 : 1000,
        by: blocked ? { kind: "wall", id: "u.w" } : null,
      });
      expect(lint(src).filter((x) => x.code === "W_STAIR_NO_LANDING")).toHaveLength(blocked ? 1 : 0);
    }
  }
});

/** A placed component per storey, retaining one shaft id through every frame. */
function building(g: GroupElement, ...storeys: [number, string][]): string {
  return `plan "Arrival" {
  grid 1
  ${storeys.map(([, body], i) => `component floor${i}() {\n${body}\n  }`).join("\n  ")}
  ${storeys.map(([level], i) => `level ${level} { ${place(g, `floor${i}`)} }`).join("\n  ")}
}`;
}

it("reaches a different room on the same storey by changing cars, but never seeds a return trip", () => {
  const a = "elevator id=a at (1000,1000) size 1500x1500";
  const b = "elevator id=b at (5000,1000) size 1500x1500";
  const c = "elevator id=c at (5000,2600) size 1000x1000";
  for (const g of D4_ELEMENTS) {
    // A from -1 through 2/r to 7, B from 7 to 2/q, C from there to 4.
    const src = building(
      g,
      [
        -1,
        `room id=r at (0,0) size 4000x4000
        wall id=w exterior thickness 200 { (0,0) (4000,0) }
        door on w at 2000 width 1000
        ${a}`,
      ],
      [
        2,
        `wall interior thickness 100 { (4000,0) (4000,4000) }
        room id=r at (0,0) size 4000x4000
        room id=q at (4000,0) size 4000x4000
        ${a}
        ${b}
        ${c}`,
      ],
      [4, `room id=other at (4000,0) size 4000x4000\n${c}`],
      [7, `room id=r at (0,0) size 8000x4000\n${a}\n${b}`],
    );
    const d = describe(src, { facts: ["egress"] });
    expect(d.ok, src).toBe(true);
    expect(d.vertical!.reachable_levels).toEqual([-1, 2, 4, 7]);
    const middle = d.levels![1]!;
    expect(d.egress!.rooms.find((r) => r.id === "u.q")!.no_route).toBe("lift-only");
    expect(middle.access.rooms.find((r) => r.id === "u.q")).toMatchObject({ reachable: true, depthFromEntrance: 1 });
    expect(middle.circulation!.rooms.find((r) => r.roomId === "u.q")).toMatchObject({ entranceId: "u.b" });
    expect(lint(src).filter((x) => x.code === "W_ROOM_UNREACHABLE")).toEqual([]);

    // With A ending on 2, both B and C can only bring us back to q through its door.
    const back = src
      .replace(`8000x4000\n${a}`, "8000x4000")
      .replace("wall interior", "wall id=p interior")
      .replace("room id=q", "door on p at 2000 width 1000\nroom id=q");
    const again = describe(back);
    expect(again.ok, back).toBe(true);
    expect(again.levels![1]!.access.rooms.find((r) => r.id === "u.q")!.depthFromEntrance).toBe(2);
  }
});

it("intersects every part of the head with the upper floor, including between voids", () => {
  const run = "stair id=s at (0,2000) size 1500x4000 dir";
  const tongue = "room id=r polygon (0,0) (3000,0) (3000,2000) (700,2000) (700,3000) (100,3000) (100,2000) (0,2000)";
  const outer = "wall exterior thickness 100 { (-500,0) (2500,0) (2500,7000) (-500,7000) close }";
  const court = "wall exterior thickness 100 { (-100,1000) (2000,1000) (2000,6500) (-100,6500) close }";
  for (const g of D4_ELEMENTS) {
    const warnings = (floor: string) => {
      const src = building(g, [-1, `${run} up`], [3, `${floor}\n${run} down`]);
      expect(describe(src).ok, src).toBe(true);
      return lint(src)
        .filter((x) => x.code === "W_STAIR_NO_VOID")
        .map((x) => x.level);
    };
    // At y = 2001 only x = 100..700 carries floor. No old sample (1, 750, 1499) hits it.
    expect(warnings(tongue)).toEqual([3]);
    expect(warnings(`${tongue}\nvoid at (100,2000) size 600x1000`)).toEqual([]);
    expect(warnings(`${tongue}\nvoid at (100,2000) size 200x1000\nvoid at (310,2000) size 390x1000`)).toEqual([3]);
    expect(warnings(outer)).toEqual([3]);
    expect(warnings(outer.replace("close", ""))).toEqual([]);
    expect(warnings(`${outer}\n${court}`)).toEqual([]);
  }
});

it("sizes the head for the arriving flight even when a narrower symbol shares its box", () => {
  for (const g of D4_ELEMENTS) {
    const plan = (lower: number, upper: number, x: number) =>
      building(
        g,
        [-1, `stair id=s at (0,1500) size 1500x4200 dir up width ${lower}`],
        [
          3,
          `stair id=s at (0,1500) size 1500x4200 dir down width ${upper}
          void id=v at (${x},1000) size 200x500`,
        ],
      );
    // The arriving square is [0,1500]². The 900-wide symbol spans only x = 300..1200.
    const src = plan(1500, 900, 0);
    const head = describe(src, { facts: ["clearances"] }).levels![1]!.clearances!.stairs![0]!.landings;
    expect(head.find((l) => l.end === "head")!.need_mm).toBe(1500);
    const warnings = (s: string) => {
      expect(describe(s).ok, s).toBe(true);
      return lint(s).filter((x) => x.code === "W_STAIR_HEAD_VOID");
    };
    expect(warnings(src).map((w) => w.message)).toEqual([expect.stringContaining("1500 mm short")]);
    expect(warnings(plan(1500, 900, -200))).toEqual([]);
    expect(warnings(plan(900, 1500, 0))).toEqual([]);
    // The 900 mm head starts at x=300. rectsOverlap requires more than 1 mm.
    expect(warnings(plan(900, 1500, 101))).toEqual([]);
    expect(warnings(plan(900, 1500, 102))).toHaveLength(1);
  }
});

it("needs continuous floor over the entire lift exit, across and out from the face", () => {
  const car = "elevator id=e at (1500,1500) size 1500x1500";
  for (const g of D4_ELEMENTS) {
    // A 400 mm notch between y = 3100 and 3500 cuts every way out to the south.
    const src = building(
      g,
      [
        -1,
        `room id=r at (0,0) size 5000x5000
       wall id=w exterior thickness 200 { (0,0) (5000,0) }
       door on w at 2500 width 1000
       ${car}`,
      ],
      [
        4,
        `room id=r polygon (0,0) (5000,0) (5000,3100) (1000,3100) (1000,3500) (5000,3500) (5000,5000) (0,5000)
       ${car}
       room id=q at (5000,0) size 3000x3000
       wall id=p interior thickness 100 { (5000,0) (5000,3000) }
       door on p at 1000 width 1000`,
      ],
    );
    const d = describe(src);
    expect(d.ok, src).toBe(true);
    expect(d.levels![1]!.circulation!.rooms.find((r) => r.roomId === "u.q")).toMatchObject({
      walkDistanceMm: 3500,
      bottleneckClearWidthMm: 900,
    });
  }

  // Two one-mm gaps between the old 50 mm ways. The middle strip is the only candidate.
  const box = (x: number, y: number, w: number, h: number) => ({ at: { x, y }, size: { w, h } });
  const lift = { id: "e", rect: { x: 1500, y: 1500, w: 1500, h: 1500 }, room: "r", tail: "bottom" as const };
  const sides = (width: number, gap: number) => {
    const rooms = [
      { id: "r", ...box(0, 0, 5000, 3100) },
      { id: "a", ...box(0, 3100 + gap, 1924, 500) },
      { id: "b", ...box(1925, 3100 + gap, width, 500) },
      { id: "c", ...box(2526, 3100 + gap, 1000, 500) },
    ] as RRoom[];
    return liftSides([lift], { rooms, connectors: [], walls: [], runs: [], voids: [] }).get("e");
  };
  expect(sides(600, 0)).toEqual(["bottom"]);
  expect(sides(599, 0)).toEqual(["top"]);
  expect(sides(600, 1)).toEqual(["top"]);
});
