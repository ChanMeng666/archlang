/**
 * What `floor_offset` moves and what it does not (RM9.975, `docs/plans/product-roadmap/design/room-floor-offset.md`):
 * the limits of the value, the storeys that list their rooms, the sills and heads of the openings beside a room, the
 * checks that read them, and the headroom facts that leave the room out. Every number is worked by hand from the plan.
 */

import { describe as suite, expect, it } from "vitest";
import { MAX_HEIGHT } from "../src/datum.js";
import { checkFloorOffsetOverlaps } from "../src/floor-offset.js";
import { compile, describe, type Diagnostic, impact, lint, resolvePlan } from "../src/index.js";
import type { RRoom } from "../src/ir.js";
import { runArch } from "./helpers/cli.js";

const plan = (body: string): string => `plan "F" {\n  units mm\n${body}\n}\n`;
const codes = (src: string): (string | undefined)[] => compile(src, { noCache: true }).diagnostics.map((d) => d.code);
const errors = (src: string): string[] => compile(src, { noCache: true }).errors.map((d) => d.message);
const room = (offset: string, head = "  height 3000\n"): string =>
  plan(`${head}  room id=k at (0,0) size 3000x3000 floor_offset ${offset}`);

suite("the limits of `floor_offset`", () => {
  it("takes a sunken floor of the storey height and more, down to the limit of every height", () => {
    for (const v of ["-3000", "-4000", `-${MAX_HEIGHT}`]) expect(errors(room(v)), v).toEqual([]);
    expect(errors(room(`-${MAX_HEIGHT} - 1`))).toEqual([
      'Room "k": `floor_offset` -100001 mm is beyond ±100000 mm, the limit of every height',
    ]);
  });

  it("holds a raised floor below the storey's height, and says where 3000 comes from", () => {
    expect(errors(room("2999"))).toEqual([]);
    expect(errors(room("3000", ""))).toEqual([
      'Room "k": `floor_offset` 3000 mm is not below the storey height of 3000 mm, the default where no `height` is written',
    ]);
    expect(errors(room("2800", "  height 2800\n"))).toEqual([
      'Room "k": `floor_offset` 2800 mm is not below the storey height of 2800 mm',
    ]);
  });

  it("reads the clause on a room `from walls at`", () => {
    const src = plan(`  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=k from walls at (2000,1500) floor_offset 300`);
    expect(errors(src)).toEqual([]);
    const k = resolvePlan(src).ir!.elements.find((e): e is RRoom => e.kind === "room")!;
    expect(k.floorOffset).toBe(300);
    expect(describe(src).heights!.rooms).toEqual([{ id: "k", floor_offset: 300, elevation: 300 }]);
  });
});

suite("`heights.rooms`", () => {
  const two = (upper: string): string =>
    plan(`  level 1 height 3000 { room id=a at (0,0) size 4000x4000 }
  level 2 height 3000 { room id=b at (0,0) size 4000x4000${upper}
    room id=c at (4000,0) size 4000x4000 }`);

  it("lists the rooms of the storey where one writes the clause, and of no other", () => {
    const [low, high] = describe(two(" floor_offset 300")).levels!;
    expect(low!.heights!.rooms).toBeUndefined();
    expect(high!.heights!.rooms).toEqual([
      { id: "b", floor_offset: 300, elevation: 3300 },
      { id: "c", floor_offset: 0, elevation: 3000 },
    ]);
  });

  it("is not opened by a component nobody places", () => {
    const src = plan(`  component bay() { room id=x at (0,0) size 3000x3000 floor_offset 300 }
  room id=a at (0,0) size 4000x4000`);
    expect(errors(src)).toEqual([]);
    expect(describe(src).heights).toBeUndefined();
  });

  it("prints no rounding tail", () => {
    const src = plan(`  level 1 height 3000.1 { room id=z at (0,0) size 3000x3000 }
  level 2 height 3000 clear 2600.3 { room id=a at (0,0) size 3000x3000 floor_offset 0.2 }`);
    expect(describe(src).levels![1]!.heights!.rooms).toEqual([
      { id: "a", floor_offset: 0.2, elevation: 3000.3, clear_height: 2600.1 },
    ]);
  });

  it("gives a clear height only where the storey reports one, less the offset", () => {
    const body = (clear: string): string =>
      plan(`  height 3000${clear}
  room id=a at (0,0) size 4000x4000
  room id=b at (4000,0) size 4000x4000 floor_offset 300
  room id=c at (8000,0) size 4000x4000 floor_offset -400`);
    const clears = (src: string) => describe(src).heights!.rooms!.map((r) => r.clear_height);
    expect(clears(body(""))).toEqual([undefined, undefined, undefined]);
    expect(
      clears(
        plan(`  level 1 height 3000 clear 2600 {
    room id=a at (0,0) size 4000x4000
    room id=b at (4000,0) size 4000x4000 floor_offset 300
    room id=c at (8000,0) size 4000x4000 floor_offset -400
  }`),
      ),
    ).toEqual([2600, 2300, 3000]);
  });
});

/** Two rooms 4 m square with a 100 mm wall `p` between them at x 4000, and 200 mm walls round both. */
const pair = (a: number, b: number, more: string, height = 3000): string =>
  plan(`  height ${height}
  room id=a at (0,0) size 4000x4000 floor_offset ${a}
  room id=b at (4000,0) size 4000x4000 floor_offset ${b}
  wall id=x exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,4000) }
${more}`);

suite("sills and heads", () => {
  it("counts a window from the floor of its one room, default heights included", () => {
    const at = (b: number, clauses: string) => {
      const d = describe(pair(0, b, `  window id=w at (8000,2000) width 1000${clauses}`));
      return [d.windows[0]!.sill, d.windows[0]!.head];
    };
    expect(at(300, " sill 900 head 2100")).toEqual([1200, 2400]);
    expect(at(300, "")).toEqual([1200, 2400]);
    expect(at(-400, " sill 900 head 2100")).toEqual([500, 1700]);
    expect(at(0, " sill 900 head 2100")).toEqual([900, 2100]);
  });

  it("counts a door, a window and an opening between two rooms from the higher floor, whichever side it is on", () => {
    const more = `  door id=d on p at 20% width 800 head 2000
  window id=w on p at 50% width 600 sill 900 head 2100
  opening id=o on p at 80% width 800 head 2200`;
    for (const [a, b, floor] of [
      [0, 300, 300],
      [300, 0, 300],
      [-400, -100, -100],
      [-100, -400, -100],
      [-400, 0, 0],
    ] as const) {
      const d = describe(pair(a, b, more));
      const got = [d.doors[0]!.head, d.windows[0]!.sill, d.windows[0]!.head, d.openings![0]!.head];
      expect(got, `${a} and ${b}`).toEqual([2000, 900, 2100, 2200].map((z) => z + floor));
    }
  });

  it("ends an opening with no `head` at the top of its wall", () => {
    expect(describe(pair(0, 300, "  opening id=o on p at 50% width 800")).openings![0]!.head).toBe(3000);
    expect(describe(pair(-400, -400, "  opening id=o on p at 50% width 800")).openings![0]!.head).toBe(3000);
  });

  it("reads the floor off the room's own outline on a slanted and on a curved wall", () => {
    const slanted = plan(`  height 3000
  room id=a polygon (0,0) (4000,0) (0,4000) floor_offset 300
  room id=b polygon (4000,0) (4000,4000) (0,4000) floor_offset -400
  wall id=s partition thickness 100 { (4000,0) (0,4000) }
  window id=w on s at 50% width 600 sill 900 head 2100`);
    expect(describe(slanted).windows[0]).toMatchObject({ sill: 1200, head: 2400 });
    const round = plan(`  height 3000
  room id=a circle at (3000,3000) radius 3000 floor_offset 300
  wall id=s exterior thickness 200 { (0,3000) arc (6000,3000) radius 3000 arc (0,3000) radius 3000 close }
  window id=w on s at 25% width 800 sill 900 head 2100`);
    expect(describe(round).windows[0]).toMatchObject({ sill: 1200, head: 2400 });
  });

  it("counts from a room the plan draws round a component's wall, turned and mirrored", () => {
    for (const turn of ["", " rotate 90", " mirror x"]) {
      const src = plan(`  height 3000
  component front() { wall id=f exterior thickness 200 height 3000 { (0,0) (4000,0) }
    window id=w on f at 50% width 1000 sill 900 head 2100 }
  room id=a at (-4000,-4000) size 8000x8000 floor_offset 300
  place front() as p at (0,0)${turn}`);
      expect(errors(src), turn).toEqual([]);
      expect(describe(src).windows[0], turn).toMatchObject({ sill: 1200, head: 2400 });
    }
  });

  it("measures the headroom of a lift door from its raised head", () => {
    const garage = (offset: string) =>
      describe(
        plan(`  height 3000
  room id=k at (0,0) size 5000x6000${offset}
  walls from rooms exterior 200 partition 100
  door garage id=g on k.bottom at center width 2400 head 2100 lift standard`),
      ).doors[0]!;
    // 3000 to the top of the wall, less the head at 2100 or at 2400. The panel itself stays 2100 long.
    expect(garage("").lift).toMatchObject({ headroom_mm: 900, overhead_depth_mm: 2100 });
    expect(garage(" floor_offset 300")).toMatchObject({
      head: 2400,
      lift: { headroom_mm: 600, overhead_depth_mm: 2100 },
    });
  });

  it("prints no height on a plan that writes none but the offset", () => {
    const src = pair(0, 300, "  window id=w at (8000,2000) width 1000").replace("  height 3000\n", "");
    const w = describe(src).windows[0]!;
    expect([w.sill, w.head]).toEqual([undefined, undefined]);
  });
});

suite("a head against its wall", () => {
  const above = (src: string): Diagnostic[] =>
    compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "E_OPENING_ABOVE_WALL");

  it("reports one that the offset puts above the wall, written or default, at the opening", () => {
    const src = pair(0, 1200, "  window id=w at (8000,2000) width 1000 sill 900 head 2100");
    const [d, ...rest] = above(src);
    expect(rest).toEqual([]);
    expect(d!.message).toBe(
      'Window "w" has a `head` of 2100 mm from its room\'s floor at 1200 mm, which is 3300 mm above the storey floor, but its host wall is only 3000 mm tall — the opening would run out through the top of the wall',
    );
    expect(src.slice(d!.span!.start, d!.span!.end)).toContain("window id=w");
    expect(d!.hints).toEqual([
      "Write a `head` of 1800 mm or less, or raise the wall's `height`: a wall's height is measured from the storey floor.",
    ]);
    expect(above(src.replace("head 2100", "head 1800"))).toEqual([]);
    expect(above(pair(0, 1200, "  door id=d on p at 50% width 800"))).toHaveLength(1);
    expect(above(pair(0, 900, "  door id=d on p at 50% width 800"))).toEqual([]);
  });

  it("does not report a head above the wall as written that a sunken floor brings under it", () => {
    const src = pair(0, -400, "  window id=w at (8000,2000) width 1000 sill 900 head 3300");
    expect(above(src)).toEqual([]);
    expect(describe(src).windows[0]).toMatchObject({ sill: 500, head: 2900 });
    expect(above(src.replace("head 3300", "head 3401"))).toHaveLength(1);
    // The same head on the other room's wall, which is not sunken.
    expect(above(pair(0, -400, "  window id=w at (0,2000) width 1000 sill 900 head 3300"))).toHaveLength(1);
  });

  /** A window in a component, in the wall a room of the plan goes round. */
  const placed = (offset: number, head: number): string =>
    plan(`  height 3000
  component front() { wall id=f exterior thickness 200 { (0,0) (4000,0) }
    window id=w on f at 50% width 1000 sill 900 head ${head} }
  room id=a at (-4000,-4000) size 8000x8000 floor_offset ${offset}
  place front() as p at (0,0)`);

  it("judges an opening of a component by the room the plan puts round it", () => {
    expect(errors(placed(-400, 3300))).toEqual([]);
    expect(describe(placed(-400, 3300)).windows[0]).toMatchObject({ sill: 500, head: 2900 });
    expect(above(placed(-400, 3401))).toHaveLength(1);
    expect(above(placed(300, 2800))).toHaveLength(1);
  });

  it("offers the head that fits from the floor it stands on, and the plan compiles with it", () => {
    for (const [src, head] of [
      [pair(0, 300, "  window id=w at (8000,2000) width 1000 sill 900 head 3200"), 2700],
      [pair(0, 300, "  window id=w at (8000,2000) width 1000 sill 900 head 2800"), undefined],
      [pair(0, -400, "  window id=w at (8000,2000) width 1000 sill 900 head 3500"), 3400],
      [pair(0, -400, "  window id=w at (0,2000) width 1000 sill 900 head 3300"), 3000],
      [placed(300, 3300), 2700],
    ] as const) {
      const [d, ...rest] = above(src);
      expect(rest).toEqual([]);
      // One that the written number alone does not put above the wall is explained by its hint.
      if (head === undefined) {
        expect(d!.fixes).toBeUndefined();
        continue;
      }
      const edit = d!.fixes![0]!.edits[0]!;
      expect(edit.newText).toBe(`head ${head}`);
      expect(errors(src.slice(0, edit.span.start) + edit.newText + src.slice(edit.span.end))).toEqual([]);
    }
  });

  it("reports a head above the wall once, as a plan with no offset does", () => {
    expect(above(pair(0, 300, "  door id=d on p at 50% width 800 head 3200"))).toHaveLength(1);
  });

  it("reports an opening whose wall ends below its floor", () => {
    const src = plan(`  height 3000
  room id=a at (0,0) size 4000x4000
  room id=b at (4000,0) size 4000x4000 floor_offset 1000
  wall id=p partition thickness 100 height 900 { (4000,0) (4000,4000) }
  opening id=o on p at 50% width 800`);
    expect(above(src).map((d) => d.message)).toEqual([
      'Opening "o" stands on its room\'s floor at 1000 mm but its host wall is only 900 mm tall — no wall is left above that floor to open',
    ]);
    expect(above(src.replace("height 900", "height 1100"))).toEqual([]);
  });
});

suite("the hole a sunken room's opening makes in its wall", () => {
  // From 2700 to 2900 above the storey floor, in a wall 3000 high: as written, 3100 to 3300 is above its top.
  const high = "sill 3100 head 3300";
  const holes = (walls: readonly { openings: readonly { sill?: number; head?: number }[] }[]) =>
    walls.flatMap((w) => w.openings.map((o) => [o.sill, o.head]));

  it("ends at the top of the wall and keeps its height, so the window has glass", () => {
    const src = pair(-400, -400, `  window id=w on p at 50% width 1000 ${high}`);
    expect(errors(src)).toEqual([]);
    expect(holes(resolvePlan(src).ir!.walls)).toEqual([[2800, 3000]]);
    // `--view` draws the one written from 2800 to the wall's top.
    const view = (s: string): string => compile(s, { noCache: true, view: "iso" }).svg;
    expect(view(src)).toBe(view(src.replace(high, "sill 2800 head 3000")));
    // A door has nothing below it to give.
    const door = pair(-400, -400, "  door id=d on p at 50% width 800 head 3200");
    expect(holes(resolvePlan(door).ir!.walls)).toEqual([[0, 3000]]);
  });

  it("is the same in the wall that is taken down and in the one that stands", () => {
    const src = plan(`  height 3000
  room id=a at (0,0) size 4000x4000 floor_offset -400
  room id=b at (4000,0) size 4000x4000 floor_offset -400
  wall id=old partition thickness 100 status demolish { (4000,0) (4000,4000) }
  wall id=new partition thickness 100 status new { (4000,0) (4000,4000) }
  window id=w at (4000,2000) width 1000 ${high}`);
    expect(errors(src)).toEqual([]);
    const ir = resolvePlan(src).ir!;
    expect(holes(ir.drawn!.walls)).toEqual([[2800, 3000]]);
    expect(holes(ir.walls)).toEqual([[2800, 3000]]);
  });
});

/** One room under a 45° ridge roof: at the wall of window `w` the lining starts 2200 mm above the storey floor. */
const roofed = (offset: string): string =>
  plan(`  height 3000
  room id=a at (0,0) size 4000x6000 label "Bedroom" uses bedroom${offset}
  walls from rooms exterior 200 partition 100
  window id=w on a.top at center width 1000 sill 900 head 2100
  roof overhang 300 ridge x pitch 45 eaves 2300 ceiling 2200`);

suite("a head against the roof, and the headroom", () => {
  it("adds the offset where a roof stands over the opening", () => {
    const seen = (src: string) => lint(src).filter((d) => d.code?.startsWith("W_OPENING_ABOVE"));
    expect(seen(roofed(""))).toEqual([]);
    expect(seen(roofed(" floor_offset -400"))).toEqual([]);
    const [d] = seen(roofed(" floor_offset 600"));
    expect(d!.message).toContain("the head is at 2700 mm above the storey floor");
  });

  it("leaves the room out of headroom and WoFlV, and says why", () => {
    const facts = (src: string) => {
      const d = describe(src, { facts: ["headroom", "woflv"] });
      return [d.headroom!.rooms[0]!, d.woflv!.rooms[0]!] as const;
    };
    const [plain] = facts(roofed(""));
    expect(plain.omitted).toBeUndefined();
    expect(facts(roofed(" floor_offset 0"))[0]).toEqual(plain);
    for (const v of ["600", "-20"]) {
      const [h, w] = facts(roofed(` floor_offset ${v}`));
      expect(h).toEqual({ id: "a", omitted: "floor-offset" });
      expect(w).toEqual({ id: "a", withheld: "coverage", withheld_by: ["floor-offset"] });
    }
  });

  it("names the room in the overlay and marks it in the WoFlV table", () => {
    const src = roofed(" floor_offset 600");
    const shown = compile(src, { noCache: true, overlays: ["headroom"] }).diagnostics.filter(
      (d) => d.code === "W_HEADROOM_NOT_DRAWN",
    );
    expect(shown).toHaveLength(1);
    expect(shown[0]!.message).toContain("its floor is off the storey's by its `floor_offset`");
    const table = compile(src, { noCache: true, overlays: ["woflv"] }).svg;
    expect(table).toContain("(f) the room");
    expect(compile(roofed(""), { noCache: true, overlays: ["woflv"] }).svg).not.toContain("(f)");
  });
});

suite("overlapping rooms", () => {
  const stack = (n: number): RRoom[] =>
    Array.from({ length: n }, (_, i) => ({
      kind: "room",
      id: `r${i}`,
      at: { x: 0, y: 0 },
      size: { w: 1000, h: 1000 },
      floorOffset: i,
    })) as unknown as RRoom[];

  it("lists so many pairs and counts the rest in one error", () => {
    const out: Diagnostic[] = [];
    checkFloorOffsetOverlaps(stack(5), out, 3);
    // 5 rooms make 10 pairs.
    expect(out).toHaveLength(4);
    expect(out[3]!.message).toBe("…and 7 more room pairs overlap at different floor offsets (first 3 listed)");
  });

  it("overlap where `W_ROOM_OVERLAP` says so, rectangles and polygons alike", () => {
    const poly = (x0: number, x1: number): string => `polygon (${x0},0) (${x1},0) (${x1},3000) (${x0},3000)`;
    const rect = (x0: number, x1: number): string => `at (${x0},0) size ${x1 - x0}x3000`;
    for (const shape of [rect, poly])
      for (const [end, hit] of [
        [3333.4, false],
        [3334, false],
        [3334.5, true],
      ] as const) {
        const both = (offset: string) =>
          codes(plan(`  room id=a ${shape(0, end)}\n  room id=b ${shape(3333, 6333)}${offset}`));
        expect(both("").includes("W_ROOM_OVERLAP"), `${end}`).toBe(hit);
        expect(both(" floor_offset 300").includes("E_ROOM_FLOOR_OFFSET_OVERLAP"), `${end}`).toBe(hit);
      }
  });

  it("writes the sunken part of a large room as the reference shows, without an overlap", () => {
    const src =
      plan(`  room id=living polygon (0,0) (7000,0) (7000,5000) (3000,5000) (3000,2000) (0,2000) label "Living"
  room id=pit at (0,2000) size 3000x3000 label "Pit" floor_offset -400`);
    expect(codes(src).filter((c) => c?.includes("OVERLAP"))).toEqual([]);
    expect(errors(src)).toEqual([]);
  });
});

suite("`archlang transform`", () => {
  it("scales the plan and keeps the floor as written", async () => {
    const r = await runArch(["transform", "-", "--scale", "2"], { input: room("300") });
    expect(r.stderr + r.stdout).not.toContain("has no rule");
    expect(r.stdout).toContain("floor_offset 300");
  });
});

suite("`archlang impact`", () => {
  const two = (rest: string): string =>
    plan(`  room id=a at (0,0) size 3000x3000 label "A"\n  room id=b at (3000,0) size 3000x3000 ${rest}`);
  const said = (before: string, after: string) => {
    const r = impact(two(before), two(after));
    return r.changed.filter((c) => c.kind === "room").map((c) => [c.name, c.change, c.detail]);
  };

  it("says what the offset was and is, beside whatever else changed", () => {
    expect(said('label "B"', 'label "B" floor_offset 300')).toEqual([["b", "changed", "floor_offset 0 → 300 mm"]]);
    expect(said('label "B" floor_offset 300', 'label "C" floor_offset -20.5')).toEqual([
      ["b", "relabeled", 'relabeled "C"; floor_offset 300 → -20.5 mm'],
    ]);
    expect(said('label "B"', 'label "B" floor tile floor_offset 300')).toEqual([
      ["b", "changed", "floor_offset 0 → 300 mm; its other fields changed"],
    ]);
    const grown = impact(
      two('label "B"'),
      two('label "B" floor_offset 300').replace(/3000x3000 label "B"/, '4000x3000 label "B"'),
    );
    expect(grown.changed.find((c) => c.name === "b")!.detail).toMatch(/^resized .*; floor_offset 0 → 300 mm$/);
  });

  it("reads `floor_offset 0` as no clause at all, and every other number as a change (RM9.1100)", () => {
    const room = (rest: string) => `label "B"${rest}`;
    const zero = " floor_offset 0";
    for (const [a, b] of [
      ["", zero],
      [zero, ""],
      ["", " floor_offset 100 - 100"],
      [" floor tile", ` floor tile${zero}`],
    ] as const) {
      const r = impact(two(room(a)), two(room(b)), { lock: ["b"] });
      expect(r.changed, `${a} → ${b}`).toEqual([]);
      expect(r.lock).toMatchObject({ ok: true, violations: [] });
    }
    expect(said(room(zero), room(" floor_offset -20"))).toEqual([["b", "changed", "floor_offset 0 → -20 mm"]]);
    expect(said(room(" floor_offset -20"), room(""))).toEqual([["b", "changed", "floor_offset -20 → 0 mm"]]);
    expect(said(room(""), `label "C"${zero}`)).toEqual([["b", "relabeled", 'relabeled "C"']]);
    expect(said(room(""), `label "B" floor tile${zero}`)).toEqual([["b", "changed", "changed"]]);
    // A room that writes 0 on both sides still has its shape compared.
    const grown = impact(two(room(zero)), two(room(zero)).replace(/3000x3000 label "B"/, '4000x3000 label "B"'));
    expect(grown.changed.find((c) => c.name === "b")!.change).toBe("resized");
  });

  it("reads it so on a room of every form and on an upper storey", () => {
    for (const src of [
      (z: string) =>
        plan(`  strip right at (0,0) gap 0 height 3000 {\n    room id=a size 3000\n    room id=b size 3000${z}\n  }`),
      (z: string) => plan(`  room id=b polygon (0,0) (3000,0) (3000,3000) (1000,3000) (0,2000)${z}`),
      (z: string) => plan(`  room id=b circle at (3000,3000) radius 2000${z}`),
      (z: string) => plan(`  room id=a at (0,0) size 3000x3000\n  room id=b right-of a size 3000x3000${z}`),
      (z: string) =>
        plan(`  component c() { room id=b at (0,0) size 3000x3000${z} }\n  place c() as k at (0,0) rotate 90`),
      (z: string) =>
        plan(`  level 0 { room id=a at (0,0) size 3000x3000 }\n  level 1 { room id=b at (0,0) size 3000x3000${z} }`),
    ]) {
      expect(errors(src("")), src("")).toEqual([]);
      const none = impact(src(""), src(" floor_offset 0"));
      expect([none.changed, none.other_storeys], src("")).toEqual([[], undefined]);
      expect(JSON.stringify(impact(src(""), src(" floor_offset 300"))), src("")).toContain("floor_offset 0 → 300 mm");
    }
  });
});
