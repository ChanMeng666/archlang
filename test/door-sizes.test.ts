/**
 * `leaf <mm>` and `clear opening <mm>` on a hinged or double door (issue #2839): the hole in the wall, the door that
 * hangs in it and what it leaves to walk through, as three figures. Every expected number is worked out by hand from
 * the plan beside it, never read back from the compiler.
 */

import { describe as suite, expect, it } from "vitest";
import { doorLeaves, doorSwing, type DoorLike } from "../src/geometry.js";
import { isDoubleDoorPair } from "../src/geometry/swing-pair.js";
import {
  applyFixes,
  compile,
  describe as describePlan,
  format,
  lint,
  planFromJson,
  planToJson,
  toDxf,
} from "../src/index.js";
import type { RDoor } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { resolve } from "../src/resolve-full.js";

/** Two rooms either side of a partition on x = 3000; the way into the bedroom is the door under test. */
const plan = (doors: string, more = ""): string => `plan "Sizes" {
  units mm
  grid 50
  wall id=w exterior thickness 200 { (0,0) (7000,0) (7000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (3000,0) (3000,4000) }
  room id=a at (0,0) size 3000x4000 label "Living" uses living
  room id=b at (3000,0) size 4000x4000 label "Bedroom" uses bedroom
  door id=f on w at 1500 width 1000 swing inward
${doors}
${more}
}
`;
const inner = (clauses: string, kind = ""): string => plan(`  door id=d ${kind} at (3000,2500) wall p ${clauses}`);
const irOf = (src: string) => resolve(parse(src).plan!).ir;
const errors = (src: string): [string | undefined, string][] =>
  compile(src, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((e) => [e.code, src.slice(e.span?.start, e.span?.end)]);
const edge = (src: string, id = "d") => describePlan(src).access.edges.find((e) => e.doorId === id)!;
const warned = (src: string, code: string) => lint(src).filter((d) => d.code === code);

suite("the leaf is drawn and swings at its own size, centred in the hole", () => {
  const host = { a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thickness: 100, wallId: "w", category: "x" };
  const at = (more: Partial<DoorLike>): DoorLike =>
    ({ at: { x: 2000, y: 0 }, width: 900, hinge: "left", swing: "in", host, ...more }) as DoorLike;

  it("a hinged leaf gives up half the difference at each jamb", () => {
    // Hole 1550 to 2450. An 826 leaf is 1587 to 2413.
    const s = doorSwing(at({ leaf: 826 }))!;
    expect(s.hinge.x).toBeCloseTo(1587, 9);
    expect(s.farJamb.x).toBeCloseTo(2413, 9);
    expect(s.radius).toBe(826);
    expect(doorSwing(at({ leaf: 826, hinge: "right" }))!.hinge.x).toBeCloseTo(2413, 9);
  });

  it("two leaves of a double door meet in the middle", () => {
    const [l, r] = doorLeaves(at({ doorKind: "double", width: 1800, leaf: 850 }));
    expect([l!.hinge.x, l!.farJamb.x, r!.farJamb.x, r!.hinge.x].map(Math.round)).toEqual([1150, 2000, 2000, 2850]);
  });

  it("a leaf as wide as the hole is the door with none written", () => {
    const { latchJamb: _, ...full } = doorSwing(at({ leaf: 900 }))!;
    expect(full).toEqual(doorSwing(at({})));
  });

  it("on a curved wall the leaf is centred on the line between the jambs", () => {
    const src = (leaf: string) =>
      `plan "C" { units mm wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 3000 cw } door id=d on w at 50% width 900 ${leaf} }`;
    const leafOf = (leaf: string) => doorSwing(irOf(src(leaf)).elements.find((e) => e.kind === "door") as RDoor)!;
    const [whole, own] = [leafOf(""), leafOf("leaf 700")];
    expect(own.radius).toBeCloseTo(700, 6);
    expect(own.hinge.x + own.farJamb.x).toBeCloseTo(whole.hinge.x + whole.farJamb.x, 6);
    expect(own.hinge.y).toBeCloseTo(whole.hinge.y, 6);
  });

  it("two doors that share a jamb are one pair whatever the leaves leave at it", () => {
    const left = doorSwing(at({ leaf: 826 }))!;
    const right = doorSwing(at({ at: { x: 2900, y: 0 }, hinge: "right", leaf: 826 }))!;
    expect(isDoubleDoorPair(left, right)).toBe(true);
    const apart = doorSwing(at({ at: { x: 2950, y: 0 }, hinge: "right", leaf: 826 }))!;
    expect(isDoubleDoorPair(left, apart)).toBe(false);
  });

  it.each(["", "rotate 90", "rotate 180", "mirror x", "rotate 270 mirror y"])("turned with its part: %s", (turn) => {
    const src = `plan "T" {
  units mm
  component part() {
    wall id=w partition thickness 100 { (0,0) (3000,0) }
    door id=d at (1500,0) width 900 leaf 826 clear opening 765 wall w hinge left swing in
  }
  place part() as one at (5000,5000) ${turn}
}`;
    expect(errors(src)).toEqual([]);
    const door = irOf(src).elements.find((e) => e.kind === "door") as RDoor;
    expect([door.leaf, door.clearOpening]).toEqual([826, 765]);
    const s = doorSwing(door)!;
    const from = (p: { x: number; y: number }) => Math.hypot(p.x - door.at.x, p.y - door.at.y);
    expect([s.radius, from(s.hinge), from(s.farJamb)].map((n) => Math.round(n * 1e6) / 1e6)).toEqual([826, 413, 413]);
  });

  it("the hole stays `width`", () => {
    const cut = (s: string) => (irOf(s).walls.find((w) => w.id === "p")!.openings ?? []).map((o) => o.width);
    expect(cut(inner("width 900 leaf 826"))).toEqual([900]);
  });
});

suite("sizes that cannot be are refused, each at its own clause", () => {
  it.each([
    ["width 900 leaf 926", "", "leaf 926"],
    ["width 900 leaf 0", "", "leaf 0"],
    ["width 900 leaf 826 clear opening 830", "", "clear opening 830"],
    ["width 900 clear opening 930", "", "clear opening 930"],
    ["width 900 clear opening 0", "", "clear opening 0"],
    ["width 1600 leaf 801", "double", "leaf 801"],
    ["width 1600 clear opening 1601", "double", "clear opening 1601"],
    ["width 1600 leaf 700 clear opening 1401", "double", "clear opening 1401"],
  ])("%s %s", (clauses, kind, at) => {
    expect(errors(inner(clauses, kind))).toEqual([["E_DOOR_LEAF", at]]);
  });

  it("the largest that fits is taken", () => {
    expect(errors(inner("width 900 leaf 900 clear opening 900"))).toEqual([]);
    expect(errors(inner("width 1600 leaf 800 clear opening 1600", "double"))).toEqual([]);
  });

  it.each(["sliding", "glazed_sliding", "barn", "bifold", "pocket", "garage"])("%s takes neither", (kind) => {
    for (const clause of ["leaf 826", "clear opening 765"]) {
      const src = inner(`width 900 ${clause}`, kind);
      const found = compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "E_DOOR_KIND_CLAUSE");
      expect(found, clause).toHaveLength(1);
      const fixed = applyFixes(src, found[0]!.fixes ?? []).output;
      expect(fixed).not.toContain(clause);
      expect(errors(fixed)).toEqual([]);
    }
  });

  it("each is written once, and `clear` needs its second word", () => {
    expect(errors(inner("width 900 leaf 826 leaf 800"))).toEqual([["E_DUP_CLAUSE", "leaf 800"]]);
    expect(errors(inner("width 900 clear 765"))[0]![0]).toBe("E_PARSE");
  });
});

suite("the checks", () => {
  it("the estimate reads the leaf, and the written figure stands beside it", () => {
    expect(edge(inner("width 900"))).toMatchObject({ nominalWidth: 900, estimatedClearWidth: 840 });
    expect(edge(inner("width 900"))).not.toHaveProperty("clearOpening");
    const e = edge(inner("width 900 leaf 826 clear opening 765"));
    expect(e).toMatchObject({ nominalWidth: 900, estimatedClearWidth: 766, clearOpening: 765 });
    expect(edge(inner("width 1800 leaf 850", "double")).estimatedClearWidth).toBe(790);
  });

  it("the route reads the written figure, above or below the estimate", () => {
    const width = (s: string) => describePlan(s).access.rooms.find((r) => r.id === "b")!.bottleneckClearWidth;
    expect(width(inner("width 900 leaf 826 clear opening 690"))).toBe(690);
    expect(width(inner("width 900 leaf 826 clear opening 800"))).toBe(800);
  });

  it("on a double door the written figure is both leaves', and the estimate stays one leaf's", () => {
    const src = (more = ""): string =>
      // A way in from outside wide enough to hold nothing up.
      plan("  door id=d double at (3000,2000) width 1800 leaf 850 clear opening 1580 wall p", more).replace(
        "width 1000 swing",
        "width 2500 swing",
      );
    expect(edge(src())).toMatchObject({ estimatedClearWidth: 790, clearOpening: 1580 });
    const width = (s: string) => describePlan(s).access.rooms.find((r) => r.id === "b")!.bottleneckClearWidth;
    const walk = (s: string) =>
      describePlan(s).circulation!.rooms.find((r) => r.roomId === "b")!.bottleneckClearWidthMm;
    expect(width(src())).toBe(1580);
    expect(walk(src())).toBe(1580);
    // Chests before the leaf from 1100 to 2000, on either side of the wall, leave the other leaf: half of 1580.
    for (const x of [2450, 3050])
      expect(walk(src(`  furniture id=c dresser at (${x},1050) size 500x900`)), String(x)).toBe(790);
    // One that stands clear of the doorway takes nothing from it.
    expect(walk(src("  furniture id=c dresser at (6400,3400) size 500x500"))).toBe(1580);
  });

  it("W_PATH_TOO_NARROW names what to change, and the change clears it", () => {
    const narrow = (clauses: string, kind = "") => warned(inner(clauses, kind), "W_PATH_TOO_NARROW");
    const hint = (clauses: string, kind = "") => narrow(clauses, kind)[0]!.hints![0];
    expect(hint("width 900 leaf 826 clear opening 650")).toContain("`clear opening 700` (now 650),");
    expect(narrow("width 900 leaf 826 clear opening 700")).toEqual([]);
    expect(hint("width 900 leaf 740")).toContain("`leaf 760` (now 740),");
    expect(narrow("width 900 leaf 760")).toEqual([]);
    expect(hint("width 700 leaf 690 clear opening 600")).toContain(
      "`width 800` (now 700), `leaf 760` (now 690) and `clear opening 700` (now 600),",
    );
    expect(narrow("width 800 leaf 760 clear opening 700")).toEqual([]);
    expect(hint("width 1300 leaf 640", "double")).toContain("`width 1550` (now 1300) and `leaf 760` (now 640),");
    expect(narrow("width 1550 leaf 760", "double")).toEqual([]);
    // The written figure is both leaves', so each needs half of the 700, and the 700 a door needs.
    const both = "width 1300 leaf 640 clear opening 650";
    expect(hint(both, "double")).toContain(
      "`width 1400` (now 1300), `leaf 700` (now 640) and `clear opening 700` (now 650),",
    );
    expect(narrow(both, "double")[0]!.message).not.toContain("one of its two leaves");
    expect(narrow("width 1400 leaf 700 clear opening 700", "double")).toEqual([]);
  });

  it("W_DOOR_CLEARANCE and W_LEAF_TOO_WIDE read the leaf", () => {
    expect(warned(inner("width 900 leaf 690"), "W_DOOR_CLEARANCE")[0]!.message).toContain("690 mm");
    expect(warned(inner("width 900 leaf 700"), "W_DOOR_CLEARANCE")).toEqual([]);
    expect(warned(inner("width 1300 leaf 640", "double"), "W_DOOR_CLEARANCE")[0]!.hints![0]).toContain("1400 mm");
    // A hole of 1250 is over the 1219 a leaf may be; a leaf of 1200 in it is not.
    expect(warned(inner("width 1250"), "W_LEAF_TOO_WIDE")).toHaveLength(1);
    expect(warned(inner("width 1250 leaf 1200"), "W_LEAF_TOO_WIDE")).toEqual([]);
  });

  it("a swing reaches as far as the leaf does", () => {
    // Open, the leaf lies along y from its hinge; the chest stands 850 to 1000 mm off the partition.
    const chest = (clauses: string) =>
      warned(
        plan(
          `  door id=d at (3000,2500) width 900 wall p hinge left swing in ${clauses}`,
          "  furniture id=c dresser at (1650,1950) size 500x300",
        ),
        "W_SWING_OBSTRUCTED",
      );
    expect(chest("")).toHaveLength(1);
    expect(chest("leaf 740")).toEqual([]);
    const hints = chest("leaf 890 clear opening 830")[0]!.hints!;
    const narrowed = hints.map((h) => /`leaf` to (\d+) mm or less/.exec(h)?.[1]).find(Boolean);
    expect(Number(narrowed)).toBeGreaterThan(740);
    expect(chest(`leaf ${narrowed}`)).toEqual([]);
    expect(chest(`leaf ${Number(narrowed) + 1}`)).toHaveLength(1);
  });

  it("two doors written as a pair are read by the leaf that leaves more", () => {
    const pair = (a: string, b: string) =>
      edge(
        plan(
          `  door id=d at (3000,2100) width 800 wall p hinge left ${a}\n  door id=e at (3000,2900) width 800 wall p hinge right ${b}`,
        ),
      );
    expect(pair("", "")).toMatchObject({ leaves: ["d", "e"], estimatedClearWidth: 740 });
    const e = pair("clear opening 600", "leaf 760");
    expect(e).toMatchObject({ leaves: ["d", "e"], nominalWidth: 1600, estimatedClearWidth: 700 });
    expect(e).not.toHaveProperty("clearOpening");
    expect(pair("leaf 760", "clear opening 720")).toMatchObject({ clearOpening: 720 });
  });
});

suite("every format carries both sizes", () => {
  const src = inner("clear opening 765 width 900 leaf 826 hinge left swing in");

  it("describe", () => {
    const d = describePlan(src).doors.find((x) => x.id === "d")!;
    expect(d).toMatchObject({ width: 900, leaf: 826, clear_opening: 765 });
    expect(describePlan(src).doors.find((x) => x.id === "f")).not.toHaveProperty("leaf");
  });

  it("format prints them in one order, and the plan stays the same", () => {
    const out = format(src);
    expect(out).toContain("leaf 826 clear opening 765");
    expect(format(out)).toBe(out);
    expect(compile(out).svg).toBe(compile(src).svg);
  });

  it("Plan JSON there and back", () => {
    const { json } = planToJson(src);
    const row = json!.openings.find((o) => o.id === "d")!;
    expect(row).toMatchObject({ width: 900, leaf: 826, clear_opening: 765 });
    const back = planFromJson(json!);
    expect(back.diagnostics).toEqual([]);
    expect(compile(back.source!).svg).toBe(compile(src).svg);
    const bad = (more: object) =>
      planFromJson({ ...json, openings: [{ ...row, ...more }] })
        .diagnostics.map((d) => d.message)
        .join("\n");
    expect(bad({ leaf: 0 })).toContain("greater than 0");
    expect(bad({ door_kind: "pocket" })).toContain("only a hinged or double door");
  });

  it("the schedule has a column for each size some door writes", () => {
    const cells = (doors: string): string[] =>
      [...compile(plan(doors, "  schedule openings")).svg.matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map((m) => m[1]!);
    const none = cells("  door id=d at (3000,2500) width 900 wall p");
    expect(none).not.toContain("LEAF");
    expect(none).not.toContain("CLEAR");
    const both = cells("  door id=d at (3000,2500) width 900 leaf 826 clear opening 765 wall p");
    for (const c of ["LEAF", "CLEAR", "826", "765"]) expect(both).toContain(c);
    const leaf = cells("  door id=d at (3000,2500) width 900 leaf 826 wall p");
    expect(leaf).toContain("LEAF");
    expect(leaf).not.toContain("CLEAR");
  });

  it("two doors in the same hole with unlike leaves are two DXF blocks", () => {
    const dxf = toDxf(
      compile(
        plan(
          "  door id=d at (3000,1000) width 900 leaf 826 wall p\n  door id=e at (3000,2500) width 900 leaf 776 wall p",
        ),
      ).scene!,
    );
    expect(dxf).toContain("DOOR-HINGED-900-826");
    expect(dxf).toContain("DOOR-HINGED-900-776");
  });
});
