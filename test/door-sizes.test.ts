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
  diffPlans,
  format,
  impact,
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

  it("on a double door the written figure is both leaves', and the checks read one: half of it", () => {
    const src = (more = ""): string =>
      // A way in from outside wide enough to hold nothing up.
      plan("  door id=d double at (3000,2000) width 1800 leaf 850 clear opening 1560 wall p", more).replace(
        "width 1000 swing",
        "width 2500 swing",
      );
    expect(describePlan(src()).doors.find((x) => x.id === "d")).toMatchObject({ leaf: 850, clear_opening: 1560 });
    expect(edge(src())).toMatchObject({ estimatedClearWidth: 790, clearOpening: 780 });
    const width = (s: string) => describePlan(s).access.rooms.find((r) => r.id === "b")!.bottleneckClearWidth;
    const walk = (s: string) =>
      describePlan(s).circulation!.rooms.find((r) => r.roomId === "b")!.bottleneckClearWidthMm;
    expect(width(src())).toBe(780);
    expect(walk(src())).toBe(780);
    // A chest before the leaf from 1100 to 2000, on either side of the wall, leaves the other leaf.
    for (const x of [2450, 3050])
      expect(walk(src(`  furniture id=c dresser at (${x},1050) size 500x900`)), String(x)).toBe(780);
  });

  it("a written figure for both leaves does not silence a leaf too narrow to pass", () => {
    const at = (clauses: string) => warned(inner(clauses, "double"), "W_PATH_TOO_NARROW");
    // One leaf of 720 leaves 660, by the estimate and by half of 1320 alike.
    for (const clauses of ["width 1500 leaf 720", "width 1500 leaf 720 clear opening 1320"])
      expect(at(clauses)[0]!.message, clauses).toContain("660 mm clear");
  });

  it("an exterior double door is one leaf's way in", () => {
    const src = (clauses: string) =>
      plan("  door id=d at (3000,2500) width 1000 wall p").replace(
        "door id=f on w at 1500 width 1000",
        `door id=f double on w at 1500 ${clauses}`,
      );
    const wide = src("width 1800 leaf 850 clear opening 1560");
    expect(errors(wide)).toEqual([]);
    expect(edge(wide, "f")).toMatchObject({ exterior: true, estimatedClearWidth: 790, clearOpening: 780 });
    expect(describePlan(wide).circulation!.rooms.find((r) => r.roomId === "a")!.bottleneckClearWidthMm).toBe(780);
    expect(warned(wide, "W_PATH_TOO_NARROW")).toEqual([]);
    const found = warned(src("width 1500 leaf 720 clear opening 1320"), "W_PATH_TOO_NARROW");
    expect(found[0]!.message).toContain("660 mm");
    expect(found[0]!.hints!.join()).toContain("`clear opening 1400` (now 1320)");
  });

  it("on a slanted wall the sizes are the leaf's own, along the wall", () => {
    // A 3-4-5 wall, 5000 long: its middle is (1500, 2000).
    const src = (clauses: string) =>
      `plan "S" { units mm wall id=w exterior thickness 200 { (0,0) (3000,4000) } door id=d on w at 2500 ${clauses} }`;
    const ok = src("width 1000 leaf 900 clear opening 840");
    expect(errors(ok)).toEqual([]);
    const s = doorSwing(irOf(ok).elements.find((e) => e.kind === "door") as RDoor)!;
    expect(s.radius).toBeCloseTo(900, 6);
    // Half a leaf, 450, either way along (0.6, 0.8).
    const ends = [s.hinge, s.farJamb].sort((p, q) => p.x - q.x).flatMap((p) => [p.x, p.y]);
    [1230, 1640, 1770, 2360].forEach((n, i) => {
      expect(ends[i]).toBeCloseTo(n, 6);
    });
    expect(edge(ok)).toMatchObject({ estimatedClearWidth: 840, clearOpening: 840 });
    expect(errors(src("width 1000 leaf 1001"))).toEqual([["E_DOOR_LEAF", "leaf 1001"]]);
  });

  it("sizes written in inches are read as written", () => {
    const src = inner("width 36in leaf 34in clear opening 32in").replace("grid 50", "");
    expect(errors(src)).toEqual([]);
    const door = irOf(src).elements.find((e) => e.kind === "door" && e.id === "d") as RDoor;
    // 914.4, 863.6 and 812.8 mm: a length in inches comes to the nearest whole one.
    expect([door.width, door.leaf, door.clearOpening]).toEqual([914, 864, 813]);
    expect(errors(src.replace("leaf 34in", "leaf 37in"))).toEqual([["E_DOOR_LEAF", "leaf 37in"]]);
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
    // The written figure is both leaves', so it has to come up to twice the 700 one of them needs.
    const both = "width 1300 leaf 640 clear opening 1250";
    expect(hint(both, "double")).toContain(
      "`width 1550` (now 1300), `leaf 760` (now 640) and `clear opening 1400` (now 1250),",
    );
    expect(narrow(both, "double")[0]!.message).toContain("one of its two leaves");
    expect(narrow("width 1550 leaf 760 clear opening 1400", "double")).toEqual([]);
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

suite("a hint names every size that has to change", () => {
  /** Every diagnostic of a plan, and the hint of `code`. */
  const hintOf = (src: string, code: string): string => {
    const all = [...compile(src, { noCache: true }).diagnostics, ...lint(src)].filter((d) => d.code === code);
    expect(all.length, code).toBeGreaterThan(0);
    return [all[0]!.message, ...(all[0]!.hints ?? [])].join("\n");
  };

  it("W_LEAF_TOO_WIDE: the clear opening comes down with the leaf, and no other kind keeps either", () => {
    const hint = hintOf(inner("width 1400 leaf 1300 clear opening 1240"), "W_LEAF_TOO_WIDE");
    expect(hint).toContain("to 1219 mm or less, with `clear opening` 1219 or less, or");
    expect(hint).toContain("`bifold` door with no `leaf` or `clear opening`,");
    const fixed = inner("width 1400 leaf 1219 clear opening 1219");
    expect([errors(fixed), warned(fixed, "W_LEAF_TOO_WIDE")]).toEqual([[], []]);
    // One that still fits is not named.
    expect(hintOf(inner("width 1400 leaf 1300 clear opening 1200"), "W_LEAF_TOO_WIDE")).toContain(
      "1219 mm or less, or",
    );
    // On a double door both leaves together: 2 x 1219.
    expect(hintOf(inner("width 2700 leaf 1300 clear opening 2500", "double"), "W_LEAF_TOO_WIDE")).toContain(
      "to 1219 mm or less, with `clear opening` 2438 or less, or",
    );
    // With no `leaf`, `width` comes down: to a step of the grid of 50.
    expect(hintOf(inner("width 1400 clear opening 1300"), "W_LEAF_TOO_WIDE")).toContain(
      "to 1200 mm or less, with `clear opening` 1200 or less, or",
    );
  });

  it("an opening too wide for its place: the sizes that fit in the narrower width", () => {
    const on = (length: number, at: number, clauses: string, kind = "") =>
      `plan "N" { units mm wall id=w exterior thickness 200 { (0,0) (${length},0) } door id=d ${kind} at (${at},0) ${clauses} wall w }`;
    const long = "width 1100 leaf 1050 clear opening 1000";
    expect(hintOf(on(1000, 500, long), "W_OPENING_LONGER_THAN_WALL")).toContain(
      "Use width 1000 here, with `leaf` 1000 or less, or",
    );
    // Centred 400 from the end: 800 is the widest.
    expect(hintOf(on(3000, 400, "width 1000 leaf 926 clear opening 865"), "W_OPENING_PAST_WALL_END")).toContain(
      "Or use width 800, with `leaf` 800 or less and `clear opening` 800 or less, the widest",
    );
    expect(
      hintOf(on(4000, 800, "width 1800 leaf 850 clear opening 1560", "double"), "W_OPENING_PAST_WALL_END"),
    ).toContain("Or use width 1600, with `leaf` 800 or less, the widest");
    expect(hintOf(on(3000, 400, "width 1000 leaf 750"), "W_OPENING_PAST_WALL_END")).toContain(
      "Or use width 800, the widest",
    );
  });

  it("a doorway too wide for its curve", () => {
    const src = (clauses: string) =>
      `plan "C" { units mm wall id=w exterior thickness 200 { (0,0) arc (1000,0) radius 520 cw } door id=d on w at 50% ${clauses} }`;
    // The inner circle is 840 across, and the jambs must cross it.
    const found = compile(src("width 900 leaf 850 clear opening 800"), { noCache: true }).diagnostics.find(
      (d) => d.code === "E_ARC_DOORWAY_WIDTH",
    )!;
    expect(found.message).toContain("`width 839` at most (mm), with `leaf` 839 or less.");
    expect(found.fixes).toBeUndefined();
    const plain = compile(src("width 900 leaf 800"), { noCache: true }).diagnostics.find(
      (d) => d.code === "E_ARC_DOORWAY_WIDTH",
    )!;
    expect(plain.fixes).toHaveLength(1);
  });

  it("a double door on that curve: two whole-millimetre leaves are what its clear opening has to fit", () => {
    // `2 * r - 200` is the inner circle, and the doorway one millimetre less: 839, 841, 843 and the even 840.
    for (const [r, width, leaf, clear] of [
      [520, 839, 419, 838],
      [521, 841, 420, 840],
      [522, 843, 421, 842],
      [520.5, 840, 420, 840],
    ] as const) {
      const src = (w: number, l: number, c: number) =>
        `plan "C" { units mm wall id=w exterior thickness 200 { (0,0) arc (1000,0) radius ${r} cw } door double id=d on w at 50% width ${w} leaf ${l} clear opening ${c} }`;
      expect(hintOf(src(900, 440, 860), "E_ARC_DOORWAY_WIDTH"), `${r}`).toContain(
        `\`width ${width}\` at most (mm), with \`leaf\` ${leaf} or less and \`clear opening\` ${clear} or less.`,
      );
      expect(errors(src(width, leaf, clear)), `${r}`).toEqual([]);
    }
    // With no leaf written nothing is rounded: the whole 839 may be clear. A leaf that fits keeps its size.
    const said = (sizes: string) =>
      hintOf(
        `plan "C" { units mm wall id=w exterior thickness 200 { (0,0) arc (1000,0) radius 520 cw } door double id=d on w at 50% width 900 ${sizes} }`,
        "E_ARC_DOORWAY_WIDTH",
      );
    expect(said("clear opening 860")).toContain("at most (mm), with `clear opening` 839 or less.");
    expect(said("clear opening 839")).toContain("at most (mm).");
    expect(said("leaf 419.5 clear opening 839")).toContain("at most (mm).");
  });

  it("a door told to have no swinging leaf is told to lose its sizes too, and then compiles", () => {
    /** The bathroom door's open leaf parks before the bedroom door; `clauses` is how the bathroom door is written. */
    const src = (clauses: string) => `plan "P" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  wall id=p partition thickness 100 { (0,2000) (6000,2000) }
  wall id=q partition thickness 100 { (3000,2000) (3000,5000) }
  room id=hall at (0,0) size 6000x2000 label "Hall" uses hall
  room id=bed at (0,2000) size 3000x3000 label "Bedroom" uses bedroom
  room id=bath at (3000,2000) size 3000x3000 label "Bathroom" uses bath
  door id=f on w at 800 width 1000 swing inward
  door ${clauses}
  door id=b on p at 2300 width 800 hinge left swing out
}`;
    for (const [kind, place, hang, words] of [
      ["", "id=a on q at 600 width 800", "hinge left swing in", "`hinge`, `swing`"],
      ["double ", "id=a on q at 800 width 1400", "swing in", "`swing`"],
    ] as const)
      for (const [sizes, more] of [
        ["leaf 690", " or `leaf`"],
        ["clear opening 680", " or `clear opening`"],
        ["leaf 690 clear opening 680", ", `leaf` or `clear opening`"],
      ] as const) {
        const hint = hintOf(src(`${kind}${place} ${hang} ${sizes}`), "W_LEAF_ACROSS_DOORWAY");
        expect(hint, sizes).toContain(`a \`pocket\` door (with \`slide right\`, without ${words}${more})`);
        const told = src(`pocket ${place} slide right`);
        expect(errors(told), sizes).toEqual([]);
        expect(warned(told, "W_LEAF_ACROSS_DOORWAY"), sizes).toEqual([]);
        // Left as they were, the sizes are an error of their own.
        expect(errors(src(`pocket ${place} slide right ${sizes}`))[0]![0]).toBe("E_DOOR_KIND_CLAUSE");
      }
    // A door with no size of its own reads as it did.
    expect(hintOf(src("id=a on q at 600 width 800 hinge left swing in"), "W_LEAF_ACROSS_DOORWAY")).toContain(
      "without `hinge` or `swing`)",
    );
  });

  /** Walls meet the partition at 1000, 2000 and 3200. The widest bay, 2050 to 3150, is 1100 clear, less 100 at each side. */
  const bays = (at: string, clauses: string): string =>
    plan(
      `  door id=d between a and b at ${at} ${clauses}`,
      [1000, 2000, 3200].map((y) => `  wall partition thickness 100 { (3000,${y}) (5000,${y}) }`).join("\n"),
    );

  it("an opening refused for its nib: no edit that would leave a size too wide", () => {
    const src = (clauses: string) => bays("2600 from start", clauses);
    const refused = (clauses: string) =>
      compile(src(clauses), { noCache: true }).diagnostics.find((d) => d.code === "E_OPENING_NIB")!;
    const own = refused("width 1200 leaf 1126 clear opening 1065");
    expect(own.hints![0]).toBe(
      "The widest fit here is `width 900`, with `leaf` 900 or less and `clear opening` 900 or less.",
    );
    expect(own.fixes).toBeUndefined();
    expect(errors(src("width 900 leaf 900 clear opening 900"))).toEqual([]);
    // Sizes that fit in the narrower width leave the edit as it was.
    const fits = refused("width 1200 leaf 826");
    expect(fits.hints![0]).toBe("The widest fit here is `width 900`.");
    expect(
      errors(applyFixes(src("width 1200 leaf 826"), fits.fixes!, { maxApplicability: "maybe-incorrect" }).output),
    ).toEqual([]);
  });

  it("a gap measured to a jamb: the same", () => {
    const hint = hintOf(bays("2150 from start to jamb", "width 1200 leaf 1126 clear opening 1065"), "E_OPENING_NIB");
    expect(hint).toContain("the widest fit is `width 900`, with `leaf` 900 or less and `clear opening` 900 or less.");
  });

  it("a width the grid moved is said to be the grid's", () => {
    const src = (w: number) => inner(`width ${w} leaf 926`).replace("grid 50", "grid 100");
    expect(hintOf(src(940), "E_DOOR_LEAF")).toContain(
      "`leaf 926`, wider than its `width` of 900 mm, which `grid 100` makes of 940 mm",
    );
    expect(hintOf(src(900), "E_DOOR_LEAF")).not.toContain("grid");
  });

  it("`leaf (…)` reads as a call, and says so", () => {
    expect(hintOf(inner("width 900 leaf (900 - 74)"), "E_UNKNOWN_COMPONENT")).toContain("`leaf 826`");
    expect(errors(inner("width 900 leaf 2 * (400 + 13)"))).toEqual([]);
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

  it("`impact` says what it was and what it is, alone, beside a width, a move or a head", () => {
    const detail = (a: string, b: string) =>
      impact(inner(a), inner(b)).changed.flatMap((c) => (c.id === "d" ? [c.detail] : []));
    const was = "width 900 leaf 826";
    expect(detail(was, "width 900 leaf 800")).toEqual(["leaf sizes: leaf 826 → leaf 800"]);
    expect(detail(was, "width 900")).toEqual(["leaf sizes: leaf 826 → none"]);
    expect(detail("width 900", `${was} clear opening 765`)).toEqual(["leaf sizes: none → leaf 826 clear opening 765"]);
    expect(detail(was, "width 950 leaf 876")).toEqual(["width 900 mm → 950 mm; leaf sizes: leaf 826 → leaf 876"]);
    expect(detail(was, "width 900 leaf 800 head 2000")).toEqual([
      "leaf sizes: leaf 826 → leaf 800; its other fields changed",
    ]);
    expect(detail(was, was)).toEqual([]);
  });

  it("`diff` says what it was and what it is, beside a width or alone", () => {
    const rows = (a: string, b: string) => {
      const r = diffPlans(inner(a), inner(b));
      return { sentences: r.summary, rows: r.openings };
    };
    const alone = rows("width 900 leaf 826 clear opening 765", "width 900 leaf 800 clear opening 765");
    expect(alone.rows).toHaveLength(1);
    expect(alone.rows[0]).toMatchObject({
      id: "d",
      change: "changed",
      sizesBefore: "leaf 826 clear opening 765",
      sizesAfter: "leaf 800 clear opening 765",
    });
    expect(alone.sentences).toEqual(["door d leaf sizes: leaf 826 clear opening 765 → leaf 800 clear opening 765"]);
    expect(rows("width 900", "width 900 clear opening 765").rows[0]).toMatchObject({
      sizesBefore: "none",
      sizesAfter: "clear opening 765",
    });
    expect(rows("width 900 leaf 826", "width 950 leaf 876").rows[0]).toMatchObject({
      change: "resized",
      sizesAfter: "leaf 876",
    });
    expect(rows("width 900 leaf 826", "width 950 leaf 826").rows[0]).not.toHaveProperty("sizesBefore");
    expect(rows("width 900 leaf 826", "leaf 826 width 900").rows).toEqual([]);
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
