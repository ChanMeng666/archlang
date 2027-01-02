/**
 * `door … reveal outside|inside|<room> <mm> frame <mm>` (card RM9.1113, design
 * `docs/plans/product-roadmap/design/opening-depth.md`): where a door's hinge, leaf, arc, panels and jambs stand in the
 * thickness of its wall, which rules read the moved leaf and which do not, and the kinds that refuse. Every expected
 * number is worked out by hand from the plan beside it. What windows and doors share (which face is which, the refusals
 * and their hints) is tested in `test/opening-reveal.test.ts`; plans that write neither clause in
 * `test/opening-reveal-byte-identity.test.ts`.
 */

import { describe as suite, expect, it } from "vitest";
import type { Point } from "../src/ast.js";
import { scaleSource } from "../src/cli/transform.js";
import { diffPlans } from "../src/diff.js";
import { impact } from "../src/impact.js";
import {
  applyFixes,
  compile,
  describe as describePlan,
  format,
  lint,
  planFromJson,
  planToJson,
  repair,
  toDxf,
} from "../src/index.js";
import { door } from "../src/elements/door.js";
import { parse } from "../src/parser.js";
import { resolveAll } from "../src/resolve-full.js";
import { sceneOf } from "./helpers/d4-oracle.js";

const plan = (body: string): string => `plan "T" {\n  units mm\n${body}\n}\n`;
/** The design's house. The south wall runs east to west, centred at y 4360, faces at 4000 and 4720. */
const house = (door: string, more = ""): string =>
  plan(`  room id=stube at (0,0) size 5000x4000 label "Stube" uses living
  room id=kammer at (5000,0) size 4000x4000 label "Kammer" uses bedroom
  wall id=w_n exterior thickness 720 { (-360,-360) (9360,-360) }
  wall id=w_e exterior thickness 660 { (9330,-360) (9330,4360) }
  wall id=w_s exterior thickness 720 { (9360,4360) (-360,4360) }
  wall id=w_w exterior thickness 720 { (-360,4360) (-360,-360) }
  wall id=p partition thickness 400 { (5000,0) (5000,4000) }
  ${door}
  ${more}`);
const SET_BACK = "reveal outside 100 frame 70";
const front = (clauses: string, kind = "", swing = "swing inward"): string =>
  house(`door id=front ${kind} on w_s at 7000 width 1000 ${swing} ${clauses}`);

const round = (v: number): number => Math.round(v * 100) / 100 + 0;
const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
const codes = (src: string) => errors(src).map((d) => d.code);
const drawn = (src: string, id = "front") =>
  sceneOf(src).nodes.filter((n) => n.elementId === id && n.layer === "doors");
/** Each swing arc: its hinge, where its open leaf ends and where it closes. */
const arcs = (src: string, id = "front") =>
  drawn(src, id).flatMap((n) => {
    if (n.prim.t !== "arc") return [];
    const { center, start, end } = n.prim;
    return [{ hinge: center, ends: [start, end] as Point[] }];
  });
/** How far each leaf's own slab and arc run across an east-west wall. */
const depths = (src: string, id = "front"): [hinge: number, tip: number][] =>
  arcs(src, id).map(({ hinge, ends }) => {
    const [tip] = ends.map((p) => round(p.y)).filter((y) => y !== round(hinge.y));
    return [round(hinge.y), tip!];
  });
const polygons = (src: string, id = "front"): Point[][] =>
  drawn(src, id)
    .slice(1)
    .flatMap((n) => (n.prim.t === "polygon" ? [n.prim.pts] : []));
const span = (pts: readonly Point[], axis: "x" | "y"): [number, number] => {
  const v = pts.map((p) => round(p[axis]));
  return [Math.min(...v), Math.max(...v)];
};
const fact = (src: string, id = "front") => describePlan(src).doors.find((d) => d.id === id)?.reveal;
const warned = (src: string, code: string) => lint(src).filter((d) => d.code === code);

suite("where a door is drawn", () => {
  it("the design's table: the hinge and the leaf's tip", () => {
    // In the middle of the wall, then 4720 - 100 - 35.
    expect(depths(front(""))).toEqual([[4360, 3360]]);
    expect(depths(front(SET_BACK))).toEqual([[4585, 3585]]);
    expect(depths(front("", "", "swing outward"))).toEqual([[4360, 5360]]);
    expect(depths(front(SET_BACK, "", "swing outward"))).toEqual([[4585, 5585]]);
    for (const hinge of ["hinge left", "hinge right"])
      expect(depths(front(`${hinge} ${SET_BACK}`))).toEqual([[4585, 3585]]);
    const half = (hinge: number, tip: number) => [
      [hinge, tip],
      [hinge, tip],
    ];
    expect(depths(front("", "double"))).toEqual(half(4360, 3860));
    expect(depths(front(SET_BACK, "double"))).toEqual(half(4585, 4085));
    expect(depths(front(SET_BACK, "double", "swing outward"))).toEqual(half(4585, 5085));
    expect(fact(front(SET_BACK))).toEqual({ from: "outside", mm: 100, frame_mm: 70, far_mm: 550 });
  });

  it("the doorway is cut where it was, and only a written `frame` draws jambs", () => {
    for (const kind of ["", "double", "sliding", "glazed_sliding", "pocket", "bifold"]) {
      const swing = kind === "" || kind === "double" ? "swing inward" : "";
      const at = (clauses: string) => front(clauses, kind, swing);
      expect(codes(at(SET_BACK)), kind).toEqual([]);
      expect(drawn(at(SET_BACK))[0]!.prim, kind).toEqual(drawn(at(""))[0]!.prim);
      const own = (clauses: string) => drawn(at(clauses)).length;
      expect(own("reveal outside 100"), kind).toBe(own(""));
      expect(own(SET_BACK), kind).toBe(own("") + 2);
      // 1000 wide about x 2360, 40 along the wall at each end, from 100 to 170 behind the outer face.
      const jambs = polygons(at(SET_BACK)).slice(0, 2);
      expect(jambs.map((j) => span(j, "y"))).toEqual([
        [4550, 4620],
        [4550, 4620],
      ]);
      expect(jambs.map((j) => span(j, "x")).sort((a, b) => a[0] - b[0])).toEqual([
        [1860, 1900],
        [2820, 2860],
      ]);
    }
    // At most a tenth of the width.
    const narrow = front(SET_BACK).replace("width 1000", "width 300");
    expect(
      polygons(narrow)
        .slice(0, 2)
        .map((j) => span(j, "x")[1] - span(j, "x")[0]),
    ).toEqual([30, 30]);
  });

  it.each(["sliding", "glazed_sliding", "pocket"])("the panels of a %s door stand within its frame", (kind) => {
    let read = 0;
    for (const both of kind === "sliding" ? [""] : ["", "slide both"])
      for (const open of ["open 0", "open 0.5", "open 1"])
        for (const [clause, near, far] of [
          [SET_BACK, 4550, 4620],
          ["reveal inside 0 frame 70", 4000, 4070],
          ["reveal outside 0 frame 720", 4000, 4720],
        ] as const)
          for (const n of drawn(front(`${both} ${open} ${clause}`, kind, "")).slice(1)) {
            const pts = n.prim.t === "line" ? [n.prim.a, n.prim.b] : n.prim.t === "polygon" ? n.prim.pts : [];
            if (pts.length === 0) continue;
            read++;
            const [lo, hi] = span(pts, "y");
            expect([lo >= near, hi <= far], `${both} ${open} ${clause}: ${lo} ${hi}`).toEqual([true, true]);
          }
    expect(read).toBeGreaterThan(20);
  });

  it("a folding door folds from its frame, its leaves as thick as it takes", () => {
    const track = (clauses: string) =>
      drawn(front(clauses, "bifold", "")).flatMap((n) => (n.prim.t === "line" ? [round(n.prim.a.y)] : []));
    expect(track("")).toEqual([4360]);
    expect(track(SET_BACK)).toEqual([4585]);
    expect(track("reveal inside 0 frame 70")).toEqual([4035]);
    // Two leaves on one another reach half the width into the room when open.
    const leaves = polygons(front(`open 1 swing in ${SET_BACK}`, "bifold", "")).slice(2);
    expect(leaves.map((p) => span(p, "y"))).toEqual([
      [4085, 4585],
      [4085, 4585],
    ]);
  });

  it("with `leaf` and `clear opening`, sizes along the wall", () => {
    const sizes = "leaf 926 clear opening 865";
    const src = front(`${sizes} ${SET_BACK}`);
    expect(codes(src)).toEqual([]);
    // 926 centred in 1000: 37 in from each jamb, and 926 deep from 4585.
    expect(depths(src)).toEqual([[4585, 3659]]);
    const [leaf] = arcs(src);
    expect([1897, 2823]).toContain(round(leaf!.hinge.x));
    expect(arcs(front(sizes))[0]!.hinge.x).toBe(leaf!.hinge.x);
    const d = describePlan(src).doors[0]!;
    expect(d).toMatchObject({ leaf: 926, clear_opening: 865, reveal: { mm: 100, frame_mm: 70, far_mm: 550 } });
    // In any order, and printed in one.
    expect(format(front(`frame 70 clear opening 865 reveal outside 100 leaf 926`))).toContain(`${sizes} ${SET_BACK}`);
    // A `leaf` too long is the same error, and its refusal leaves the frame alone.
    expect(codes(front(`leaf 1100 ${SET_BACK}`))).toEqual(codes(front("leaf 1100")));
  });

  it("on a curve, along the radius", () => {
    // Faces at radius 3000 and 3720; drawn so that the room is inside.
    const round720 = (clauses: string, kind = "", swing = "swing into a") =>
      plan(`  room id=a circle at (0,0) radius 3000 uses living
  wall id=c exterior thickness 720 { (3360,0) arc (-3360,0) radius 3360 arc (3360,0) radius 3360 }
  door id=front ${kind} on c at 25% width 1000 ${swing} ${clauses}`);
    const radius = (p: Point) => round(Math.hypot(p.x, p.y));
    for (const kind of ["", "double"])
      for (const swing of ["swing into a", "swing in", "swing out"])
        for (const [clauses, r] of [
          ["", 3360],
          [SET_BACK, 3585],
          ["reveal a 0 frame 70", 3035],
        ] as const) {
          const src = round720(clauses, kind, swing);
          expect(codes(src)).toEqual([]);
          const leaves = arcs(src);
          expect(leaves).toHaveLength(kind ? 2 : 1);
          for (const { hinge } of leaves) expect(radius(hinge), `${kind} ${swing} ${clauses}`).toBe(r);
          // A single leaf closes on the other jamb, on the same circle.
          if (!kind) expect(leaves[0]!.ends.map(radius)).toContain(r);
        }
    const jambs = polygons(round720(SET_BACK)).slice(0, 2);
    for (const j of jambs) expect(j.map(radius).sort()).toEqual([3550, 3550, 3620, 3620]);
  });

  it("in a component, placed, mirrored and turned", () => {
    const placed = (how: string) =>
      plan(`  component unit() {
    room id=a at (0,0) size 4000x3000 uses living
    walls from rooms exterior 480 partition 100
    door id=d on a.bottom at center width 1000 swing into a hinge left reveal a 100 frame 70
  }
  place unit() as u at (1000,1000) ${how}`);
    // The wall is centred on the room's edge, so its inner face is 240 inside that edge; 100 and 35 on from there the
    // frame's centre is 105 inside it, and the leaf 1000 further in.
    for (const [how, inward] of [
      ["", -1],
      ["mirror x", -1],
      ["mirror y", 1],
    ] as const) {
      const src = placed(how);
      expect(codes(src)).toEqual([]);
      const [[hinge, tip]] = depths(src, "u.d") as [[number, number]];
      const box = describePlan(src).rooms.find((r) => r.id === "u.a")!.bbox!;
      const edge = inward < 0 ? box.y + box.h : box.y;
      expect([round((hinge - edge) * inward), round((tip - hinge) * inward)], how).toEqual([105, 1000]);
      expect(fact(src, "u.d")).toEqual({ from: "u.a", mm: 100, frame_mm: 70, far_mm: 310 });
    }
    const turned = placed("rotate 90");
    expect(codes(turned)).toEqual([]);
    const [{ hinge, ends }] = arcs(turned, "u.d") as [{ hinge: Point; ends: Point[] }];
    expect(ends.map((p) => round(Math.abs(p.x - hinge.x))).sort((a, b) => a - b)).toEqual([0, 1000]);
  });

  it("in the standing wall, where its own is taken out", () => {
    const swap = (clauses: string) =>
      plan(`  room id=a at (0,0) size 5000x4000
  wall id=old exterior thickness 400 status demolish { (0,0) (5000,0) }
  wall id=new exterior thickness 200 status new { (0,0) (5000,0) }
  door id=front at (2500,0) width 900 swing in ${clauses}`);
    // The new wall's outer face at -100, 50 and 35 on.
    expect(depths(swap("reveal outside 50 frame 70"))).toEqual([[-15, 885]]);
    expect(codes(swap("reveal outside 300 frame 70"))).toEqual(["E_REVEAL_DEPTH"]);
  });

  it("costs its two jambs, and no more", () => {
    const cost = (src: string) => {
      const d = resolveAll(parse(src).plan!).ir!.elements.find((e) => e.id === "front")!;
      return door.drawCost!(d as never);
    };
    for (const kind of ["", "sliding", "pocket"]) {
      const swing = kind ? "" : "swing in";
      expect(cost(front(SET_BACK, kind, swing)) - cost(front("", kind, swing))).toBe(2);
      expect(cost(front("reveal outside 100", kind, swing))).toBe(cost(front("", kind, swing)));
      expect(drawn(front(SET_BACK, kind, swing)).length).toBeLessThanOrEqual(cost(front(SET_BACK, kind, swing)));
    }
  });
});

suite("the kinds that refuse", () => {
  it.each(["barn", "garage"])("a %s door: one error for both clauses, whose fix deletes them", (kind) => {
    for (const [clauses, words] of [
      [SET_BACK, "`reveal` or `frame`"],
      ["reveal outside 100", "`reveal`"],
      ["frame 70", "`frame`"],
      ["frame 70 reveal outside 9000", "`reveal` or `frame`"],
    ] as const) {
      const src = front(clauses, kind, "");
      const found = errors(src);
      expect(found.map((d) => d.code)).toEqual(["E_DOOR_KIND_CLAUSE"]);
      expect(found[0]!.message).toContain(words);
      const fixed = applyFixes(
        src,
        found.flatMap((d) => d.fixes ?? []),
      ).output;
      expect(fixed).not.toMatch(/reveal|frame/);
      expect(codes(fixed)).toEqual([]);
      expect(compile(fixed, { noCache: true }).svg).toBe(compile(front("", kind, ""), { noCache: true }).svg);
    }
    // The kinds its hint offers take them.
    const hint = errors(front(SET_BACK, kind, ""))[0]!.hints!.join(" ");
    const offered = [...hint.split("one of the kinds")[1]!.matchAll(/`(\w+)`/g)].map((m) => m[1]!);
    expect(offered).toHaveLength(6);
    for (const k of offered) expect(codes(front(SET_BACK, k, "")), k).toEqual([]);
  });

  it("what a door shares with a window is refused the same way", () => {
    expect(codes(front("reveal outside 700 frame 70"))).toEqual(["E_REVEAL_DEPTH"]);
    expect(errors(front("reveal outside 700 frame 70"))[0]!.message).toContain('Door "front"');
    expect(codes(house("door id=front on p at 2000 width 900 reveal outside 50"))).toEqual(["E_REVEAL_SIDE"]);
    expect(codes(front(`${SET_BACK} frame 80`))).toEqual(["E_DUP_CLAUSE"]);
    // Refused, the leaf hangs in the middle.
    const d = resolveAll(parse(front("reveal outside 700 frame 70")).plan!).ir!.elements.find((e) => e.id === "front")!;
    expect((d as { _reveal?: unknown })._reveal).toBeUndefined();
  });
});

suite("the rules that read the leaf", () => {
  /** A chair in front of the door, its near edge at y 3460: 540 mm from the inner face. */
  const chair = (clauses: string) =>
    house(
      `door id=front on w_s at 7000 width 1000 swing inward ${clauses}`,
      "furniture id=ch chair at (2135,3010) size 450x450",
    );

  it("the chair's three answers, and `repair` clears the third", () => {
    // The leaf reaches y 3360, 3585 and 3030.
    expect(warned(chair(""), "W_SWING_OBSTRUCTED")).toHaveLength(1);
    expect(warned(chair(SET_BACK), "W_SWING_OBSTRUCTED")).toEqual([]);
    const third = chair("reveal inside 0");
    expect(warned(third, "W_SWING_OBSTRUCTED")).toHaveLength(1);
    const r = repair(third);
    expect(r.changes.map((c) => c.id)).toEqual(["ch"]);
    expect(warned(r.source, "W_SWING_OBSTRUCTED")).toEqual([]);
    expect(r.source).toContain("swing inward reveal inside 0");
    // Where the leaf clears the chair there is nothing to move.
    expect(repair(chair(SET_BACK)).changed).toBe(false);
  });

  it("a stair in front of the door", () => {
    const stair = (clauses: string) =>
      house(
        `door id=front on w_s at 7000 width 1000 swing inward ${clauses}`,
        "stair id=st at (1860,100) size 1000x3000 dir up",
      );
    // Its foot at y 3100, and 400 kept clear before it: the leaf reaches y 3360, 3585 and 3030.
    expect(warned(stair(""), "W_SWING_OVER_STAIR")).toHaveLength(1);
    expect(warned(stair(SET_BACK), "W_SWING_OVER_STAIR")).toEqual([]);
    expect(warned(stair("reveal inside 0"), "W_SWING_OVER_STAIR")).toHaveLength(1);
  });

  it("two doors facing each other across a hall", () => {
    // The hall is 1500 between centrelines in walls of 300: 900 leaves meet from the centrelines (1800 of 1500),
    // and set back to the bedrooms' faces they hang 1740 apart.
    const hall = (one: string, two: string) =>
      plan(`  room id=a at (0,0) size 4000x3000 uses bedroom
  room id=h at (0,3000) size 4000x1560 uses hall
  room id=b at (0,4560) size 4000x3000 uses bedroom
  walls from rooms exterior 300 partition 300
  door id=d1 between a and h at center width 900 swing into h ${one}
  door id=d2 between h and b at center width 900 swing into h ${two}`);
    expect(warned(hall("", ""), "W_SWING_OBSTRUCTED")).toHaveLength(1);
    expect(warned(hall("reveal a 0 frame 60", "reveal b 0 frame 60"), "W_SWING_OBSTRUCTED")).toEqual([]);
  });
});

suite("the rules that do not", () => {
  const at =
    (pos: number, width: number, kind = "", more = "swing inward") =>
    (clauses: string) =>
      `door id=front ${kind} on w_s at ${pos} width ${width} ${more} ${clauses}`;
  const WARDROBE = "furniture id=ch wardrobe at (1760,3300) size 1200x600";
  /** `more: null`: the row writes its whole plan. */
  const CASES: readonly [code: string, door: (clauses: string) => string, more: string | null][] = [
    ["W_DOOR_CLEARANCE", at(7000, 600), ""],
    ["W_LEAF_TOO_WIDE", at(7000, 1300), ""],
    [
      "W_DOOR_NEAR_CORNER",
      (c) =>
        plan(`  room id=a at (0,0) size 9000x4000 uses living
  wall id=w exterior thickness 720 { (0,4000) (9000,4000) (9000,0) (0,0) close }
  door id=front on w at 1100 width 900 swing inward ${c}`),
      null,
    ],
    ["W_OPENING_OVERLAP", at(7000, 1000), "window id=v on w_s at 6500 width 900"],
    [
      // A curved facade, which `dims auto` skips.
      "W_OPENING_NOT_DIMENSIONED",
      (c) =>
        plan(`  dims auto
  room id=a circle at (0,0) radius 3000 uses living
  wall id=c exterior thickness 720 { (3360,0) arc (-3360,0) radius 3360 arc (3360,0) radius 3360 }
  door id=front on c at 25% width 1000 swing into a ${c}`),
      null,
    ],
    ["W_DOORWAY_BLOCKED", at(7000, 1000), WARDROBE],
    ["W_DOORWAY_BLOCKED", at(7000, 1400, "double"), WARDROBE],
    ["W_DOORWAY_BLOCKED", at(7000, 1400, "sliding", ""), WARDROBE],
    ["W_PATH_TOO_NARROW", at(7000, 1000), WARDROBE],
    ["W_EXIT_APPROACH_BLOCKED", at(7000, 1000), "furniture id=ch chair at (2135,3010) size 450x450"],
    ["W_PATH_TOO_NARROW", at(7000, 1000, "", "swing inward leaf 700 clear opening 600"), ""],
  ];
  const facts = (src: string) => JSON.stringify({ ...describePlan(src), doors: [] });
  it.each(CASES)("%s is the same with every clause", (code, statement, more) => {
    const written = (clauses: string) => (more === null ? statement(clauses) : house(statement(clauses), more));
    const all = (clauses: string, profile?: string) =>
      lint(written(clauses), { profile })
        .filter((d) => d.code !== "W_SWING_OBSTRUCTED")
        .map((d) => `${d.code} ${d.message}`);
    expect(all("").join("\n")).toContain(code);
    for (const clauses of [SET_BACK, "reveal inside 0", "reveal outside 0 frame 720", "frame 70"]) {
      expect(codes(written(clauses))).toEqual([]);
      expect(all(clauses), clauses).toEqual(all(""));
      expect(all(clauses, "accessibility"), clauses).toEqual(all("", "accessibility"));
      // The walks, the access graph and every other fact too.
      expect(facts(written(clauses)), clauses).toBe(facts(written("")));
    }
  });
});

suite("the readers", () => {
  it("Plan JSON carries them both ways, and refuses them where the language does", () => {
    for (const kind of ["", "double", "sliding", "glazed_sliding", "pocket", "bifold"]) {
      const src = front(SET_BACK, kind, "");
      const json = planToJson(src).json!;
      expect(json.openings[0]).toMatchObject({ reveal: { from: "outside", mm: 100 }, frame: 70 });
      const back = planFromJson(json).source!;
      expect(back).toContain(SET_BACK);
      expect(compile(back, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
      for (const no of ["barn", "garage"]) {
        const bad = structuredClone(json);
        Object.assign(bad.openings[0]!, { door_kind: no });
        const said = planFromJson(bad).diagnostics.filter((d) => d.severity === "error");
        expect(said.length, no).toBeGreaterThan(0);
        expect(said.map((d) => d.message).join()).toContain("takes `reveal`");
      }
    }
    const opening = structuredClone(planToJson(front(SET_BACK)).json!);
    Object.assign(opening.openings[0]!, { kind: "opening" });
    expect(
      planFromJson(opening)
        .diagnostics.map((d) => d.message)
        .join(),
    ).toContain("takes `reveal`");
  });

  it("`diff` and `impact` say which clause changed, and nothing moved", () => {
    const [a, b] = [front(SET_BACK), front("reveal outside 150 frame 70")];
    expect(diffPlans(a, b).openings).toEqual([
      expect.objectContaining({ id: "front", change: "changed", revealBefore: SET_BACK }),
    ]);
    const row = impact(a, b).changed.find((c) => c.id === "front")!;
    expect(row).toMatchObject({
      change: "changed",
      detail: `frame in the wall: ${SET_BACK} → reveal outside 150 frame 70`,
    });
    expect(diffPlans(a, a).openings).toEqual([]);
  });

  it("`transform --scale` keeps them, as it keeps the wall's thickness, and a wall of either name", () => {
    const s = scaleSource(front(SET_BACK), "2");
    if (!s.ok) throw new Error(s.error);
    expect(s.source).toContain("width 1000 swing inward reveal outside 100 frame 70");
    for (const word of ["reveal", "frame"]) {
      const r = scaleSource(
        plan(`  room id=a at (0,0) size 5000x4000
  wall id=${word} exterior thickness 400 { (0,0) (5000,0) }
  door id=v on ${word} at 2000 width 900 swing into a leaf 826 reveal outside 50 frame 70`),
        "2",
      );
      if (!r.ok) throw new Error(r.error);
      expect(r.source).toContain(`on ${word} at 4000 width 900`);
      expect(r.source).toContain("reveal outside 50 frame 70");
    }
  });

  it("two depths of one width are two DXF blocks", () => {
    const two = house(
      `door id=front on w_s at 7000 width 1000 swing inward ${SET_BACK}`,
      "door id=back on w_s at 3000 width 1000 swing inward reveal inside 0",
    );
    const blocks = (src: string) => toDxf(sceneOf(src)).match(/^BLOCK\r?$/gm)!.length;
    expect(blocks(two)).toBe(blocks(two.replace("reveal inside 0", SET_BACK)) + 1);
  });
});
