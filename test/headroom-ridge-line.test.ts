/**
 * The ridge the `headroom` overlay draws, from inner wall face to inner wall face and broken at text and stairs
 * (`src/overlays/ridge-line.ts`, cards RM9.305 and RM9.344).
 *
 * Every end is worked out here from the walls as written, and every gap from the boxes of the texts on the page drawn
 * WITHOUT the overlay, so moving a label cannot make one pass.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, resolvePlan } from "../src/index.js";
import { drawBudgetDiagnostic, MAX_DRAW_UNITS } from "../src/draw-budget.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { joinedOf } from "../src/analyze/carried-roof.js";
import { headroomCaps, measureHeadroom } from "../src/analyze/headroom.js";
import { roofValleys } from "../src/analyze/roof-valleys.js";
import { dashedPattern } from "../src/elements/glyph-lib.js";
import { roomRing } from "../src/geometry/room-ring.js";
import { wingFloor } from "../src/geometry/wing-ridge.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { headroomLayer, MAX_HEADROOM_LABEL_WORK } from "../src/overlays/headroom.js";
import { MAX_EAVES_MM, ridgeCutter } from "../src/overlays/ridge-line.js";
import type { RRoof, RRoom } from "../src/ir.js";
import type { Scene, SceneNode } from "../src/scene.js";
import { STAIR_LAYER } from "../src/elements/vertical-glyphs.js";
import { symbolExtent, textBox } from "../src/text-layout.js";
import { makeVirtualWorld } from "../src/world.js";
import { isRidge } from "./helpers/roof-storeys-law.js";
import { edited } from "./tables/room-past-roof-plans.js";
import { TURNS, turnedPlan } from "./helpers/turned-plan.js";
import { GABLE_ATTIC, STAIRS_ATTIC, WING_ATTIC } from "./tables/roof-storeys-plans.js";

type World = ReturnType<typeof makeVirtualWorld>;
const ON = { overlays: ["headroom"], noCache: true } as const;

const pageOf = (src: string, level: number, opts: object = {}): Scene => {
  const r = compile(src, { noCache: true, ...opts });
  expect(r.errors).toEqual([]);
  return r.pages ? r.pages.find((p) => p.level === level)!.scene : r.scene!;
};
const strokes = (s: Scene): number[][] =>
  s.nodes.filter(isRidge).flatMap(({ prim }) => (prim.t === "line" ? [[prim.a.x, prim.a.y, prim.b.x, prim.b.y]] : []));
const ridges = (src: string, level = 0, world?: World) =>
  strokes(pageOf(src, level, { ...ON, ...(world ? { world } : {}) }));
/** The box of the text `value` on the page without the overlay. */
const box = (src: string, level: number, value: string) => {
  const prim = pageOf(src, level).nodes.find((n) => n.prim.t === "text" && n.prim.value === value)?.prim;
  if (prim?.t !== "text") throw new Error(value);
  return textBox(prim, symbolExtent(prim).w).box;
};
/** One ridge along x at `y`, with a gap at each of `values` it would cross. */
const across = (src: string, level: number, y: number, start: number, end: number, ...values: string[]) => {
  const met = values.map((v) => box(src, level, v)).filter((b) => b.minY < y && b.maxY > y);
  const at = [start, ...met.flatMap((b) => [b.minX, b.maxX]), end];
  return at.flatMap((u, i) => (i % 2 ? [] : [[u, y, at[i + 1]!, y]]));
};

const ROOM = 'room id=attic at (0,1552) size 9000x3896 label "Attic" uses storage';
const WINDOW = "    window id=wa on gw at 1948 width 600 sill 300 head 900\n";
const GW = "wall id=gw exterior thickness 400 { (0,1552) (0,5448) }";
const SHELL = "wall id=shell exterior thickness 400 { (0,0) (8000,0) (8000,5000) (0,5000) close }";
const POLYGON = `plan "Polygon" {
  units mm
  ${SHELL}
  roof polygon (-600,-600) (8600,-600) (8600,5600) (-600,5600) ridge x pitch 30 eaves 2400
}
`;

suite("a roof that follows a ring, on its own storey and on the attic above", () => {
  it("runs from inner face to inner face, windows included, with a gap at the room's name", () => {
    // 400 mm gables on x 0 and 9000; the ridge is midway between the 400 mm walls on y 0 and 7000.
    expect(ridges(GABLE_ATTIC, 2)).toEqual(across(GABLE_ATTIC, 2, 3500, 200, 8800, "Living"));
    expect(ridges(GABLE_ATTIC, 2)).toHaveLength(2);
    expect(ridges(GABLE_ATTIC, 3)).toEqual(across(GABLE_ATTIC, 3, 3500, 200, 8800, "Attic"));
  });

  it("keeps a ridge on either edge of the only room, clipped to the gable faces", () => {
    for (const y of [1552, 3500]) {
      const src = edited(GABLE_ATTIC, ["at (0,1552) size 9000x3896", `at (0,${y}) size 9000x1948`]);
      expect(ridges(src, 3)).toEqual([[200, 3500, 8800, 3500]]);
    }
    expect(ridges(edited(GABLE_ATTIC, ["9000x3896", "9000x1947"]), 3)).toEqual([]);
  });

  it("breaks a newly visible edge ridge at a pinned name", () => {
    const src = edited(GABLE_ATTIC, ["9000x3896", "9000x1948"], ['label "Attic"', 'label "阁楼" at (4200,3500)']);
    expect(ridges(src, 3)).toEqual(across(src, 3, 3500, 200, 8800, "阁楼"));
    expect(ridges(src, 3)).toHaveLength(2);
  });

  it("includes only the two arms of a notched room, even with an extra vertex on the edge", () => {
    const shape =
      "polygon (0,1552) (9000,1552) (9000,3500) (6000,3500) (6000,2600) (3000,2600) (3000,3500) (800,3500) (0,3500)";
    expect(ridges(edited(GABLE_ATTIC, [ROOM, `room id=attic ${shape} label "" uses storage`]), 3)).toEqual([
      [200, 3500, 3000, 3500],
      [6000, 3500, 8800, 3500],
    ]);
  });

  it("gives way to a stair, whose arrow and word it would cross", () => {
    for (const level of [2, 3])
      expect(ridges(STAIRS_ATTIC, level)).toEqual([
        [200, 3500, 2950, 3500],
        [6050, 3500, 8800, 3500],
      ]);
  });

  it("leaves an equally small piece at a stair alone", () => {
    const ir = resolvePlan(STAIRS_ATTIC).levels.find((l) => l.level === 2)!.ir;
    const page = pageOf(STAIRS_ATTIC, 2);
    const cut = ridgeCutter(ir, page.nodes, 100, () => true);
    const a = { x: 2946, y: 3500 };
    expect(cut({ a, b: { x: 8800, y: 3500 } })?.[0]).toEqual([a, { x: 2950, y: 3500 }]);
  });

  it("never restores a sub-dash between text and a stair, even with both ends hidden", () => {
    const src = 'plan "Gap" { room at (0,0) size 3000x3000 label "Room" }';
    const ir = resolvePlan(src).ir!;
    const node = pageOf(src, 0).nodes.find((n) => n.prim.t === "text" && n.prim.value === "Room")!;
    const boxOfText = box(src, 0, "Room");
    const x = boxOfText.maxX;
    const point = (u: number, dy = 0) => ({ x: u, y: (boxOfText.minY + boxOfText.maxY) / 2 + dy });
    const a = point(boxOfText.minX + 1);
    const b = point(x + 6800);
    for (const gap of [60, 100]) {
      const pts = [point(x + gap, -50), point(b.x + 200, -50), point(b.x + 200, 50), point(x + gap, 50)];
      const stair: SceneNode = { ...node, layerName: STAIR_LAYER, prim: { t: "polygon", pts } };
      const cut = ridgeCutter(ir, [node, stair], 100, () => true);
      expect(cut({ a, b })).toEqual(gap < 100 ? [] : [[point(x), point(x + gap)]]);
      expect(cut({ a: b, b: a })).toEqual(gap < 100 ? [] : [[point(x + gap), point(x)]]);
    }
  });

  it("omits tiny text-side remnants but keeps the longest visible part of a short ridge", () => {
    const src = 'plan "Short" { room at (0,0) size 3000x3000 label "Room" }';
    const ir = resolvePlan(src).ir!;
    const nodes = pageOf(src, 0).nodes.filter((n) => n.prim.t === "text" && n.prim.value === "Room");
    const b = box(src, 0, "Room");
    const point = (x: number) => ({ x, y: (b.minY + b.maxY) / 2 });
    const cut = ridgeCutter(ir, nodes, 100, () => true);
    const a = point(b.minX - 4);
    const end = point(b.maxX + 1000);
    const right = point(b.maxX);
    expect(cut({ a, b: end })).toEqual([[right, end]]);
    expect(cut({ a: end, b: a })).toEqual([[end, right]]);
    const limit = point(b.minX - 10);
    expect(cut({ a: limit, b: end })).toEqual([
      [limit, point(b.minX)],
      [right, end],
    ]);
    expect(cut({ a: point(b.minX - 9.99), b: end })).toEqual([[right, end]]);
    const short = point(b.maxX + 7);
    expect(cut({ a, b: short })).toEqual([[right, short]]);
    expect(cut({ a, b: point(b.minX - 1) })).toEqual([[a, point(b.minX - 1)]]);
    expect(cut({ a: point(b.minX), b: right })).toEqual([]);
  });

  it("a wing's ridge keeps the end where it meets the main roof, past its own ring, and drops a stray mark", () => {
    const [name, area] = ["Bedroom", "20.6 m²"].map((v) => box(WING_ATTIC, 2, v));
    // The 92 mm between the name and the area is less than one dash.
    expect(area!.minY - name!.maxY).toBeGreaterThan(50);
    expect(ridges(WING_ATTIC, 2)).toEqual([
      ...across(WING_ATTIC, 2, 8170, 210, 11290, "Living", "Hall"),
      [8700, 210, 8700, name!.minY],
      [8700, area!.maxY, 8700, expect.closeTo(7369, 0)],
    ]);
    const attic = ridges(WING_ATTIC, 3);
    expect(attic.slice(0, 2)).toEqual(across(WING_ATTIC, 3, 8170, 210, 11290, "Attic"));
    expect(attic.slice(2)).toEqual([[8700, 6200, 8700, expect.closeTo(7369, 0)]]);
  });

  const ring = (id: string, [x0, y0, x1, y1]: number[], t = 420) =>
    `wall id=${id} exterior thickness ${t} { (${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1}) close }`;
  const plan = (...lines: string[]) => `plan "Wing" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
  const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);
  const wingOf = (src: string) => ridges(src).filter(([ax, ay, bx, by]) => ax === bx && ay !== by);

  it("a link between two houses keeps both ends where it meets them", () => {
    // 2600 + 3010 · tan 22° high, so that much over 1250 up each 37° slope from the outer faces y 4190 and 210.
    const src = plan(
      ring("main", [0, 4400, 11500, 11940]),
      ring("wing", [5900, 0, 11500, 4400]),
      ring("m2", [0, -7540, 11500, 0]),
      "roof overhang 400 wall main ridge x pitch 37 eaves 1250",
      "roof overhang 350 wall wing ridge y pitch 22 eaves 2600",
      "roof overhang 400 wall m2 ridge x pitch 37 eaves 1250",
    );
    const run = (1350 + 3010 * tan(22)) / tan(37);
    const got = wingOf(src);
    expect(got).toEqual([[8700, expect.closeTo(210 - run, 6), 8700, expect.closeTo(4190 + run, 6)]]);
  });

  it("a low porch loses its overhang, though its ridge ends before its ring's second wall", () => {
    const porch = (y: string, order: string[]) =>
      plan(
        ring("main", [0, 4400, 11500, 11940]),
        `wall id=porch exterior thickness 300 { ${order.join(" ")} close }`,
        "roof overhang 600 wall main ridge x pitch 45 eaves 2600",
        `roof overhang 200 wall porch ridge y pitch 20 eaves 2100${y}`,
      );
    // The porch's front wall is y 1250 to 1550. It meets the main plane, which is 2600 high 600 mm out, below it.
    const corners = ["(5500,1400)", "(7500,1400)", "(7500,4400)", "(5500,4400)"];
    for (const order of [corners, [...corners].reverse()]) {
      const [got, ...more] = wingOf(porch("", order));
      expect(more).toEqual([]);
      expect(got!.slice(0, 3)).toEqual([6500, 1550, 6500]);
      expect(got![3]).toBeLessThan(4250);
      expect(got![3]).toBeCloseTo(4190 - (500 - 1150 * tan(20)) / tan(45), 6);
    }
  });
});

suite("only a wall across the ridge moves an end", () => {
  const halves = `room id=attic at (0,1552) size 4500x1948 label "Attic" uses storage
    room id=loft at (0,3500) size 4500x1948 label "Loft" uses storage
    room id=store at (4500,1552) size 4500x3896 label "Store" uses storage
    `;
  it.each([
    ["part of the way", "(0,3500) (4500,3500)"],
    ["the other way round", "(4500,3500) (0,3500)"],
    ["with a corner at its end", "(0,3500) (4500,3500) (4500,5448)"],
    ["all the way", "(0,3500) (9000,3500)"],
  ])("a partition running along it, %s, takes nothing away", (_, points) => {
    const src = edited(GABLE_ATTIC, [ROOM, `${halves}wall id=sp partition thickness 100 { ${points} }`]);
    expect(ridges(src, 3)).toEqual(across(src, 3, 3500, 200, 8800, "Store"));
  });

  it("a partition across the middle does not break it, and one across an end does stop it", () => {
    const split = (rest: string) =>
      edited(GABLE_ATTIC, [
        ROOM,
        `room id=attic at (0,1552) size 4500x3896 label "Attic" uses storage\n${rest}    wall id=mid partition thickness 100 { (4500,1552) (4500,5448) }`,
      ]);
    const both = split('    room id=store at (4500,1552) size 4500x3896 label "Store" uses storage\n');
    expect(ridges(both, 3)).toEqual(across(both, 3, 3500, 200, 8800, "Attic", "Store"));
    const one = split("");
    expect(ridges(one, 3)).toEqual(across(one, 3, 3500, 200, 4450, "Attic"));
  });

  it("a slanting gable stops it at its own face, a wall nearer to along it leaves the end", () => {
    const gable = (points: string) => edited(GABLE_ATTIC, [WINDOW, ""], [GW, GW.replace("(0,1552) (0,5448)", points)]);
    // A 3:4:5 run through (0,3500): 200 mm square to it is 250 mm along the ridge.
    const steep = gable("(-600,2700) (600,4300)");
    expect(ridges(steep, 3)).toEqual(across(steep, 3, 3500, 250, 8800, "Attic"));
    const flat = gable("(-800,2900) (800,4100)");
    expect(ridges(flat, 3)).toEqual(across(flat, 3, 3500, 0, 8800, "Attic"));
  });

  it("no wall at an end leaves it on the room's edge, and a wall built against the gable is passed too", () => {
    const bare = edited(GABLE_ATTIC, [WINDOW, ""], [`    ${GW}\n`, ""]);
    expect(ridges(bare, 3)).toEqual(across(bare, 3, 3500, 0, 8800, "Attic"));
    const lined = edited(GABLE_ATTIC, [
      ROOM,
      `${ROOM}\n    wall id=in partition thickness 100 { (250,1552) (250,5448) }`,
    ]);
    expect(ridges(lined, 3)).toEqual(across(lined, 3, 3500, 300, 8800, "Attic"));
  });
});

suite("a `polygon` roof, which names no ring", () => {
  const cases: [string, string][] = [
    ["a closed ring", SHELL],
    ["the ring the other way round", SHELL.replace("(8000,0) (8000,5000) (0,5000)", "(0,5000) (8000,5000) (8000,0)")],
    ["a U with one side open", "wall id=shell exterior thickness 400 { (0,0) (0,5000) (8000,5000) (8000,0) }"],
    [
      "two separate gables",
      "wall id=w exterior thickness 400 { (0,0) (0,5000) }\n  wall id=e exterior thickness 400 { (8000,0) (8000,5000) }",
    ],
  ];
  it.each(cases)("%s: the overhang is taken off to the inner faces", (_, walls) => {
    expect(ridges(edited(POLYGON, [SHELL, walls]))).toEqual([[200, 2500, 7800, 2500]]);
  });

  it("an outline on the outer face, the centreline or the inner face ends on the inner face", () => {
    for (const x of [-200, 0, 200])
      expect(ridges(POLYGON.replaceAll("(-600,", `(${x},`)), `${x}`).toEqual([[200, 2500, 7800, 2500]]);
  });

  it(`an end past ${MAX_EAVES_MM} mm out is a roof over something else, a carport, and stays`, () => {
    const out = (mm: number) => ridges(POLYGON.replaceAll("(8600,", `(${8200 + mm},`));
    expect(out(MAX_EAVES_MM)).toEqual([[200, 2500, 7800, 2500]]);
    expect(out(MAX_EAVES_MM + 1)).toEqual([[200, 2500, 8200 + MAX_EAVES_MM + 1, 2500]]);
  });

  it("an end in a room, or under another roof, runs into the house and stays, however near the next wall", () => {
    const wing = (y: number, over: string) => `plan "Polygon wing" {
  units mm
  wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  wall id=wing exterior thickness 300 { (3000,7000) (3000,11000) (7000,11000) (7000,7000) }
  ${over}
  roof polygon (2350,${y}) (7650,${y}) (7650,11650) (2350,11650) ridge y pitch 45 eaves 1500
}
`;
    const drawn = (y: number, over: string) => ridges(wing(y, over)).filter(([ax, , bx]) => ax === 5000 && bx === 5000);
    const room = "room id=main at (0,0) size 9000x7000";
    const outline = "roof overhang 500 wall shell";
    // The shell's wall is y 6850 to 7150: 890 mm on from 5960, and the wing's far wall ends y 10850.
    for (const y of [3900, 5960, 6849])
      for (const over of [room, outline]) expect(drawn(y, over), `${y} ${over}`).toEqual([[5000, y, 5000, 10850]]);
    // In the wall it stops at the face, room or no room.
    expect(drawn(6900, room)).toEqual([[5000, 7150, 5000, 10850]]);
    // A demolished roof reaches nothing, so there it is an end in the open.
    expect(drawn(5960, `${outline} status demolish`)).toEqual([[5000, 7150, 5000, 10850]]);
  });

  it("a canopy on one outside wall keeps its open end and stops at the wall", () => {
    const canopy = (inner: number) =>
      edited(POLYGON, [
        "(-600,-600) (8600,-600) (8600,5600) (-600,5600)",
        `(-1200,1500) (${inner},1500) (${inner},3500) (-1200,3500)`,
      ]);
    for (const inner of [-200, 0, 200]) expect(ridges(canopy(inner)), `${inner}`).toEqual([[-1200, 2500, -200, 2500]]);
  });
});

suite("turned and mirrored with a placed import", () => {
  // Everything but the letters turns with the plan, so it is read on a plan with none.
  const local = [200, 2500, 7800, 2500];
  for (const rotate of [0, 90, 180, 270])
    for (const mirror of ["", " mirror x", " mirror y"])
      it(`rotate ${rotate}${mirror}`, () => {
        const turn = rotate ? ` rotate ${rotate}` : "";
        const src = `plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at (1300,-700)${turn}${mirror}\n}\n`;
        const world = makeVirtualWorld({ "m.arch": POLYGON });
        const got = ridges(src, 0, world);
        expect(got).toHaveLength(1);
        // The ring's corners, as placed, give the inner box; the ridge spans it along its own axis, midway.
        const { walls } = resolvePlan(src, { world }).ir!;
        const xs = walls[0]!.points.map((p) => p.x);
        const ys = walls[0]!.points.map((p) => p.y);
        const [x0, x1, y0, y1] = [
          Math.min(...xs) + 200,
          Math.max(...xs) - 200,
          Math.min(...ys) + 200,
          Math.max(...ys) - 200,
        ];
        const wide = x1 - x0 > y1 - y0;
        expect(wide).toBe(rotate % 180 === 0);
        const [ax, ay, bx, by] = got[0]!;
        const sorted = [Math.min(ax!, bx!), Math.min(ay!, by!), Math.max(ax!, bx!), Math.max(ay!, by!)];
        const mid = wide ? (y0 + y1) / 2 : (x0 + x1) / 2;
        expect(sorted).toEqual(wide ? [x0, mid, x1, mid] : [mid, y0, mid, y1]);
        expect(sorted[2]! - sorted[0]! + sorted[3]! - sorted[1]!).toBe(local[2]! - local[0]!);
      });
});

suite("what it costs", () => {
  const layerOf = (src: string) => {
    const { levels, ir } = resolvePlan(src);
    return headroomLayer(levels.length ? levels : [{ ir: ir! }], undefined);
  };
  const LETTERED = edited(POLYGON, ["  roof", '  room id=r at (0,0) size 8000x5000 label "Room"\n  roof']);

  it("counts one unit per ridge up front, and takes each further piece from what the budget has left", () => {
    const layer = layerOf(LETTERED);
    expect(layer.units).toBe(1);
    const draw = (room?: { units: number }) => {
      const scene = pageOf(LETTERED, 0);
      layer.draw!(0, scene, undefined, room);
      return strokes(scene);
    };
    const room = { units: 5 };
    expect(draw(room)).toEqual(across(LETTERED, 0, 2500, 200, 7800, "Room"));
    expect(room.units).toBe(4);
    // Too little left: the ridge as it always was, not an error.
    for (const none of [{ units: 0 }, undefined]) expect(draw(none)).toEqual([[-600, 2500, 8600, 2500]]);
  });

  it("what the budget has left is the budget less the estimate, the overlay's own units included", () => {
    const storeys = [{ ir: resolvePlan(LETTERED).ir! }];
    const left = (overlay: number): number => {
      const room = { units: -1 };
      expect(drawBudgetDiagnostic(storeys, BUILTIN_REGISTRY, undefined, overlay, room)).toBeUndefined();
      return room.units;
    };
    const free = left(0);
    expect(free).toBeLessThan(MAX_DRAW_UNITS);
    expect(left(free)).toBe(0);
  });

  it("past the shared reads the ridge is drawn whole; the ridges are cut first, so the labels cannot spend theirs", () => {
    const src = LETTERED;
    const ir = resolvePlan(src).ir!;
    const roof = ir.elements.find((e) => e.kind === "roof")!;
    const base = pageOf(src, 0);
    const name = base.nodes.find((n) => n.prim.t === "text" && n.prim.value === "Room")!;
    const count = 1200;
    const layer = headroomLayer(
      [
        {
          ir: {
            ...ir,
            elements: [...ir.elements.filter((e): e is RRoom => e.kind === "room"), ...Array(count).fill(roof)],
          },
        },
      ],
      undefined,
    );
    const scene = { ...base, nodes: Array<SceneNode>(count).fill(name) };
    const room = { units: MAX_DRAW_UNITS };
    layer.draw!(0, scene, undefined, room);
    const drawn = strokes(scene);
    expect(count * count * 4).toBeGreaterThan(MAX_HEADROOM_LABEL_WORK);
    expect(drawn[0]![0]).toBe(200);
    expect(drawn.at(-1)).toEqual([-600, 2500, 8600, 2500]);
    expect(drawn.length).toBe(count + MAX_DRAW_UNITS - room.units);
  }, 30_000);

  it("reads no wall and no page once the reads are spent", () => {
    const ir = resolvePlan(LETTERED).ir!;
    const roof = ir.elements.find((e): e is RRoof => e.kind === "roof")!;
    let read = 0;
    const counted = <T extends object>(list: T[]): T[] =>
      new Proxy(list, {
        get: (t, k, r) => {
          if (typeof k === "string" && /^\d+$/.test(k)) read++;
          return Reflect.get(t, k, r);
        },
      });
    const cut = ridgeCutter({ ...ir, walls: counted(ir.walls) }, counted(pageOf(LETTERED, 0).nodes), 1, () => false);
    for (const own of [roof, { ...roof, _follows: "shell" }])
      expect(cut({ a: { x: -600, y: 2500 }, b: { x: 8600, y: 2500 }, own })).toBeUndefined();
    expect(read).toBe(0);
  });

  it("moves neither `describe()` nor `lint()`, and nothing on the page but the ridge", () => {
    for (const src of [GABLE_ATTIC, WING_ATTIC, STAIRS_ATTIC]) {
      const facts = [describe(src), lint(src)];
      const on = compile(src, ON);
      expect([describe(src), lint(src)]).toEqual(facts);
      const plain = compile(src, { noCache: true });
      on.pages!.forEach((p, i) => {
        const own = p.scene.nodes.filter((n) => !isRidge(n) && n.layerName !== "A-CLNG-HGHT");
        expect(own).toEqual(plain.pages![i]!.scene.nodes);
      });
    }
  });
});

suite("a wing's ridge over the floor in no room (RM9.305, RM9.666)", () => {
  // The reported attic: its room starts at y 7500, past the valley's end at y 7369, under none of the wing's ridge.
  const cut = WING_ATTIC.replace(
    "room id=attic at (0,6200) size 11500x3940",
    "room id=attic at (0,7500) size 11500x2640",
  );

  it("is drawn whether or not a room of the attic reaches under it", () => {
    const [wing, ...more] = ridges(cut, 3).filter(([a, , b]) => a === b);
    expect(more).toEqual([]);
    // At the wing's ridge the 20° plane starts 1300 higher and climbs for 3010 mm.
    const slope = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
    const end = 4190 + (1300 + 3010 * slope(20)) / slope(37);
    expect(wing).toEqual([8700, 6200, 8700, expect.closeTo(end, 6)]);
    const closed = edited(
      cut,
      ["(0,6200) (0,10140)", "(0,6200) (0,10140) (11500,10140) (11500,6200) close"],
      ["    wall id=ge exterior thickness 420 { (11500,6200) (11500,10140) }\n", ""],
    );
    expect(ridges(closed, 3).filter(([x, , u]) => x === u)).toEqual([[8700, 6410, 8700, expect.closeTo(end, 6)]]);
    for (const src of [
      edited(cut, ["(0,7500) size 11500x2640", "(0,6800) size 11500x3340"]),
      edited(cut, ['    room id=attic at (0,7500) size 11500x2640 label "Attic" uses storage\n', ""]),
    ]) {
      expect(ridges(src, 3).filter(([x, , u]) => x === u)).toEqual([[8700, 6200, 8700, expect.closeTo(end, 6)]]);
    }
  });

  /**
   * A house 10000 × 8000 and a wing on x 2000 to 7000 against its wall on y 3000, one pitch, the eaves of both at one
   * height, so the wing's ridge, 2500 + 400 in from its eaves, meets the main slope 2900 in from the main roof's: on
   * y 5500. The attic's room starts at y 6000, past that end.
   */
  const plan = (walls: string, room = 6000): string => `plan "Attic" {
  units mm
  level 1 "Upper floor" height 2600 {
    wall id=main exterior thickness 300 { (0,3000) (10000,3000) (10000,11000) (0,11000) close }
    wall id=wing exterior thickness 300 { (2000,-2000) (7000,-2000) (7000,3000) (2000,3000) close }
    roof overhang 400 wall main ridge x pitch 40 eaves 2500
    roof overhang 400 wall wing ridge y pitch 40 eaves 2500
  }
  level 2 "Attic" height 4000 {
    ${walls}
    room id=attic polygon (0,${room}) (10000,${room}) (10000,9000) (0,9000) uses living
  }
}
`;
  const ring = (...pts: string[]): string => `wall exterior thickness 300 { ${pts.join(" ")} close }`;
  const BOX = ring("(0,4000)", "(10000,4000)", "(10000,9000)", "(0,9000)");
  /** Each attic's walls, and where its wing's ridge, on x 4500, runs. */
  const SIDES = ["(0,4000) (10000,4000)", "(10000,4000) (10000,9000)", "(10000,9000) (0,9000)", "(0,9000) (0,4000)"];
  /** The ring as four walls, those in `gone` demolished. */
  const without = (...gone: number[]): string =>
    SIDES.map((s, i) => `wall exterior thickness 300${gone.includes(i) ? " status demolish" : ""} { ${s} }`).join(
      "\n    ",
    );
  const BEARING = (pts: string): string => `wall partition thickness 200 load_bearing { ${pts} }`;
  const OPEN = (pts: string): string => `wall exterior thickness 300 { ${pts} }\n`;
  const LONG = OPEN("(0,3500) (0,9000)") + OPEN("(10000,3500) (10000,9000)");
  const FRONT = "(0,4500) (10000,4500)";
  const STUBS = OPEN("(0,3000) (0,4000)") + OPEN("(10000,3000) (10000,4000)");
  const loggia = ["(4000,4000) (4000,5000)", "(4000,5000) (5000,5000)", "(5000,5000) (5000,4000)"];
  const court = ["(4000,4500) (4000,5000)", loggia[1]!, "(5000,5000) (5000,4500)", "(5000,4500) (4000,4500)"];
  const CASES: [string, string, [number, number][], number?][] = [
    [
      "a loggia cut into the ring",
      BOX + "\n" + OPEN("(4000,4000) (4000,5000) (5000,5000) (5000,4000)"),
      [[5150, 5500]],
    ],
    ["a loggia in separate walls", BOX + "\n" + loggia.map(OPEN).join(""), [[5150, 5500]]],
    ["a court in four loose walls: stop at its near face", BOX + "\n" + court.map(OPEN).join(""), [[5150, 5500]]],
    ["an open wall along the ridge inside a ring", BOX + "\n" + OPEN("(4500,4000) (4500,9000)"), []],
    ["an open wall in the ridge's path", BOX + "\n" + OPEN("(4500,4100) (4500,5000)"), [[5150, 5500]]],
    // 3:4:5 across (4500,4000), 150 normal to the wall is 187.5 on the ridge.
    ["a sloping front", LONG + OPEN("(500,1000) (8500,7000)"), [[4187.5, 5500]]],
    ["a glancing wall", LONG + OPEN("(4480,3000) (4520,9000)"), []],
    ["a ring: from its inner face", BOX, [[4150, 5500]]],
    ["gables alone: as far as both run", GABLES([0, 4000], [10000, 4600]), [[4600, 5500]]],
    ["no exterior wall", "", []],
    ["a ring that stops short of the wing", ring("(0,6000)", "(10000,6000)", "(10000,9000)", "(0,9000)"), []],
    [
      "a ring with a corner cut off beside the ridge",
      ring("(0,4000)", "(4000,4000)", "(4000,6000)", "(10000,6000)", "(10000,9000)", "(0,9000)"),
      [],
    ],
    [
      "a court under the ridge: a hole",
      `${BOX}\n    ${ring("(4000,4500)", "(5000,4500)", "(5000,5000)", "(4000,5000)")}`,
      [
        [4150, 4350],
        [5150, 5500],
      ],
    ],
    [
      "a corner of the ring on the ridge's line",
      ring("(0,4000)", "(4500,4000)", "(10000,4000)", "(10000,9000)", "(0,9000)"),
      [[4150, 5500]],
    ],
    ["the wall across it demolished: as far as the side walls run", without(0), [[4000, 5500]]],
    ["the wall past its far end demolished", without(2), [[4150, 5500]]],
    ["a side wall demolished: open on that hand", without(3), []],
    ["every wall demolished", without(0, 1, 2, 3), []],
    [
      "a load-bearing wall inside, across it: no end",
      `${BOX}\n    ${BEARING("(0,4800) (10000,4800)")}`,
      [[4150, 5500]],
    ],
    [
      "one beside it, between two gables",
      `${GABLES([0, 4000], [10000, 4600])}\n    ${BEARING("(3000,4000) (3000,9000)")}`,
      [[4600, 5500]],
    ],
    // A front set back between the gables: what lies past it is outside, however far the gables go on.
    ["a front set back", `${LONG}\n    ${OPEN(FRONT)}`, [[4650, 5500]]],
    ["the same, the room up to it", `${LONG}\n    ${OPEN(FRONT)}`, [[4650, 5500]], 4500],
    // At 4499 the room end still lies in the wall. The ordinary end cut on main also gives 4650.
    ["the same, the room a millimetre past it", `${LONG}\n    ${OPEN(FRONT)}`, [[4650, 5500]], 4499],
    ["two fronts", `${LONG}\n    ${OPEN(FRONT)}\n    ${OPEN("(0,4000) (10000,4000)")}`, [[4650, 5500]]],
    ["a front that ends on the ridge", `${LONG}\n    ${OPEN("(0,4500) (4500,4500)")}`, [[4650, 5500]]],
    ["the same from the other side", `${LONG}\n    ${OPEN("(4500,4500) (10000,4500)")}`, [[4650, 5500]]],
    [
      "a gap in it",
      `${LONG}\n    ${OPEN("(0,4500) (3500,4500)")}\n    ${OPEN("(5500,4500) (10000,4500)")}`,
      [[4650, 5500]],
    ],
    ["a front behind the ridge's end", `${LONG}\n    ${OPEN("(0,5800) (10000,5800)")}`, []],
    ["a front its body reaches past", `${LONG}\n    ${OPEN("(0,5400) (10000,5400)")}`, []],
    ["a front within a ring", BOX + "\n" + OPEN(FRONT), [[4650, 5500]]],
    [
      "the same front cut by an opening",
      LONG + "wall id=f exterior thickness 300 { " + FRONT + " }\n    window on f at 4500 width 1000",
      [[4650, 5500]],
    ],
    ["a loose pier to one side", BOX + "\n" + OPEN("(6000,5100) (6200,5100)"), [[4150, 5500]]],
    ["a front exactly at the end", LONG + OPEN("(0,5350) (10000,5350)"), []],
    ["a front a millimetre clear", LONG + OPEN("(0,5349) (10000,5349)"), [[5499, 5500]]],
    ["the room drawn through the front", LONG + OPEN(FRONT), [[4000, 5500]], 4000],
    ["a ring with two stubs in front", `${BOX}\n    ${STUBS}`, [[4150, 5500]]],
    ["four walls with two stubs in front", `${without()}\n    ${STUBS}`, [[4150, 5500]]],
    [
      "the court, in four walls: as far as its wall",
      `${without()}\n    ${ring("(4000,4500)", "(5000,4500)", "(5000,5000)", "(4000,5000)")}`,
      [[5150, 5500]],
    ],
    ["a wall to one side in the ring", `${BOX}\n    ${OPEN("(7000,4000) (7000,9000)")}`, [[4150, 5500]]],
    [
      "gables with one more vertex",
      OPEN("(0,4000) (0,5000) (0,9000)") + OPEN("(10000,4000) (10000,9000)"),
      [[4000, 5500]],
    ],
    // Along the ridge: on the wall's line, and in its body, it is in no room and outside no less.
    ["a side wall on the ridge's line", ring("(0,4000)", "(4500,4000)", "(4500,9000)", "(0,9000)"), []],
    ["its mirror", ring("(4500,4000)", "(10000,4000)", "(10000,9000)", "(4500,9000)"), []],
    ["a millimetre beside it", ring("(0,4000)", "(4501,4000)", "(4501,9000)", "(0,9000)"), []],
    ["on the wall face", ring("(0,4000)", "(4650,4000)", "(4650,9000)", "(0,9000)"), []],
    ["just clear of its body", ring("(0,4000)", "(4651,4000)", "(4651,9000)", "(0,9000)"), [[4150, 5500]]],
    [
      "a notch in the ring round the ridge",
      ring(
        "(0,3500)",
        "(3000,3500)",
        "(3000,5800)",
        "(6000,5800)",
        "(6000,3500)",
        "(10000,3500)",
        "(10000,9000)",
        "(0,9000)",
      ),
      [],
    ],
  ];
  function GABLES(...ends: [number, number][]): string {
    return ends.map(([x, y]) => `wall exterior thickness 300 { (${x},${y}) (${x},9000) }`).join("\n    ");
  }

  it.each(CASES)("%s in all eight orientations", (_shape, walls, want, room) => {
    for (const [name, turn] of TURNS) {
      const strokesOf = ridges(turnedPlan(plan(walls, room), turn), 2);
      const sorted = (l: number[][]): number[][] =>
        l
          .map(([a, b, c, d]) => (a! < c! || (a === c && b! < d!) ? [a!, b!, c!, d!] : [c!, d!, a!, b!]))
          .sort((p, q) => p[0]! - q[0]! || p[1]! - q[1]!);
      const [ux] = turn(1, 0);
      const wing = strokesOf.filter(([a, b, c, d]) => (ux === 0 ? b === d : a === c));
      const expected = want.map(([u, v]) => [...turn(4500, u), ...turn(4500, v)].map((n) => n + 0));
      const [got, exp] = [sorted(wing), sorted(expected)];
      expect(got.length, name).toBe(exp.length);
      got.forEach((l, i) => {
        l.forEach((n, j) => {
          expect(n, name).toBeCloseTo(exp[i]![j]!, 2);
        });
      });
    }
  });

  const house = "(0,3000) (10000,3000) (10000,11000) (0,11000)";
  const wing = "(2000,-2000) (7000,-2000) (7000,3000) (2000,3000)";
  const joined = "(0,3000) (2000,3000) (2000,-2000) (7000,-2000) (7000,3000) (10000,3000) (10000,11000) (0,11000)";
  const tee = "(0,5000) (3000,5000) (3000,4000) (7000,4000) (7000,5000) (10000,5000) (10000,9000) (0,9000)";
  const ends = (shape: string): string[] =>
    shape.split(" ").map((p, i, pts) => OPEN(p + " " + pts[(i + 1) % pts.length]));
  const upperRoom = (shape: string, label = "(2800,7500)") =>
    `room polygon ${shape} label "A" at ${label} uses living\n`;
  const attic = (walls: string, rooms: string): string =>
    edited(plan(walls), ["room id=attic polygon (0,6000) (10000,6000) (10000,9000) (0,9000) uses living", rooms]);
  const runs = (src: string, turn: (typeof TURNS)[number][1]): number[][] => {
    const [dx, dy] = turn(0, 1);
    const [x, y] = turn(4500, 0);
    return ridges(turnedPlan(src, turn), 2)
      .flatMap(([a, b, c, d]) =>
        (dx === 0 ? a === x && c === x : b === y && d === y)
          ? [[a! * dx + b! * dy, c! * dx + d! * dy].sort((u, v) => u - v)]
          : [],
      )
      .sort((a, b) => a[0]! - b[0]!);
  };

  it.each(TURNS)("keeps a room edge even along a closed exterior wall, %s", (_, turn) => {
    const src = plan(BOX, 4000).replaceAll("(10000,4000) (10000,9000)", "(4500,4000) (4500,9000)");
    expect(runs(src, turn)).toEqual([[4000, 5500]]);
  });

  it.each(TURNS)("keeps the T's neck with separate walls or one ring, %s", (_, turn) => {
    const back = upperRoom("(0,5000) (10000,5000) (10000,9000) (0,9000)");
    const nose = upperRoom("(3000,4000) (7000,4000) (7000,5000) (3000,5000)", "(3600,4500)");
    const pieces = ends(tee);
    const walls = [7, 5, 6, 0, 4, 1, 3, 2].map((i) => pieces[i]).join("");
    for (const rooms of [upperRoom(tee), back + nose, back, ""]) {
      for (const outline of [walls, ring(tee)]) {
        expect(runs(attic(outline, rooms), turn)).toEqual([[4150, 5500]]);
      }
    }
  });

  it.each(TURNS)("joins adjacent closed rings through the shared wall, %s", (_, turn) => {
    const rooms = upperRoom(house) + upperRoom(wing, "(3000,1000)");
    for (const occupancy of [rooms, upperRoom(joined), upperRoom(house), ""]) {
      for (const walls of [ring(house) + ring(wing), ring(wing) + ring(house)]) {
        expect(runs(attic(walls, occupancy), turn)).toEqual([[-1850, 5500]]);
      }
    }
  });

  it("uses the thickest fragment on either side of a gap in every declaration order", () => {
    const left = OPEN("(0,4500) (3500,4500)").replace("300", "200");
    const wide = OPEN("(100,4500) (3400,4500)").replace("300", "500");
    const right = OPEN("(5500,4500) (10000,4500)").replace("300", "200");
    for (const order of [
      [left, wide, right],
      [wide, left, right],
      [right, left, wide],
      [right, wide, left],
      [left, right, wide],
      [wide, right, left],
    ]) {
      const walls = LONG + order.join("");
      expect(runs(attic(walls, ""), TURNS[0]![1])).toEqual([[4750, 5500]]);
      // The same gap is no evidence against floor already present in a room.
      expect(runs(plan(walls, 4000), TURNS[0]![1])).toEqual([[4000, 5500]]);
    }
  });

  it("keeps the room run across both a loggia and a loose pier", () => {
    for (const walls of [loggia.map(OPEN).join(""), OPEN("(4000,4000) (4000,5000) (5000,5000) (5000,4000)")]) {
      expect(runs(plan(BOX + "\n" + walls, 4000), TURNS[0]![1])).toEqual([[4150, 5500]]);
    }
    expect(runs(plan(BOX + "\n" + OPEN(loggia[1]!), 4000), TURNS[0]![1])).toEqual([[4150, 5500]]);
  });

  it("keeps a room end which would become a short dash between two labels", () => {
    const src = attic(
      BOX,
      'room polygon (0,4750) (10000,4750) (10000,9000) (0,9000) label "M" at (4500,5000) uses living\n' +
        'room polygon (0,7200) (1000,7200) (1000,8900) (0,8900) label "S" at (4500,4650) uses living',
    );
    // The upper edge of M's box is measured on the page with no overlay.
    const end = box(src, 2, "M").minY;
    expect(end).toBeGreaterThan(4750);
    expect(runs(src, TURNS[0]![1])).toContainEqual([4750, end]);
  });

  it("leaves the room reading alone under another roof, a curve or a sloping corner", () => {
    for (const addition of [
      "roof overhang 200",
      OPEN("(100,6500) arc (1100,6500) radius 800"),
      OPEN("(100,6500) (600,6900) (1100,6500)"),
      OPEN("(100,6500) (600,6900)"),
    ]) {
      const walls = BOX + "\n" + addition;
      expect(runs(attic(walls, ""), TURNS[0]![1])).toEqual([]);
      if (!addition.startsWith("roof")) expect(runs(plan(walls, 4800), TURNS[0]![1])).toEqual([[4800, 5500]]);
    }
  });

  it("does not read overlapping rings as a shell and court on section evidence alone", () => {
    // Its left edge continues beyond the house. The two crossings on the ridge alone look nested.
    const overlap = ring("(-100,4500)", "(5000,4500)", "(5000,5000)", "(-100,5000)");
    const walls = BOX + "\n" + overlap;
    expect(runs(attic(walls, ""), TURNS[0]![1])).toEqual([]);
    expect(runs(plan(walls, 4000), TURNS[0]![1])).toEqual([[4150, 5500]]);
  });

  const occupiedRecess = (left = 4000, back = 5000) => {
    const inside = `(${left},4000) (${left},${back}) (5000,${back}) (5000,4000)`;
    const around = `(0,4000) ${inside} (10000,4000) (10000,9000) (0,9000)`;
    const walls = ends(inside).slice(0, 3).join("");
    return attic(BOX + "\n" + walls, upperRoom(inside, `(${left},4500)`) + upperRoom(around));
  };
  const splitFront = (front = FRONT, gap = 1000) =>
    plan(LONG + OPEN(front) + OPEN(`(0,3500) (${4500 - gap},3500)`) + OPEN(`(${4500 + gap},3500) (10000,3500)`), 3500);
  const alongRing = (outer: string, near = 4300, far = 5000) =>
    plan(outer + "\n" + ring(`(4500,${near}) (5500,${near}) (5500,${far}) (4500,${far})`), 4000);

  it.each(TURNS)("keeps the room inside three walls and the attic around it, %s", (_, turn) => {
    expect(runs(occupiedRecess(), turn)).toEqual([[4150, 5500]]);
  });

  it.each(TURNS)("keeps the room through a front behind two separate wall fragments, %s", (_, turn) => {
    expect(runs(splitFront(), turn)).toEqual([[3500, 5500]]);
  });

  it.each(TURNS)("keeps the room along an inner ring with either spelling of the outer walls, %s", (_, turn) => {
    for (const outer of [without(), BOX]) expect(runs(alongRing(outer), turn)).toEqual([[4150, 5500]]);
  });

  // The room-only algorithm from main (9ab95f778), restricted to plan()'s single wing.
  // Use its carried patches, half-open crossings, union and ordinary page cuts. Never
  // consult wingFloor or the overlay under test to decide which intervals to keep.
  function mainRoomRuns(src: string, turn: (typeof TURNS)[number][1]): [number, number][] {
    const source = turnedPlan(src, turn);
    const page = pageOf(source, 2);
    const plans = resolvePlan(source).levels.map((l) => l.ir);
    const upper = plans[1]!;
    const rooms = upper.elements.filter((e): e is RRoom => e.kind === "room");
    const measured = measureHeadroom(plans, headroomCaps(plans))[1]!;
    const joined = roofValleys(plans[0]!).surfaces;
    const [dx, dy] = turn(0, 1);
    const along = dx === 0 ? "y" : "x";
    const across = dx === 0 ? "x" : "y";
    const axis = dx === 0 ? 1 : 0;
    const spans: [number, number][] = [];
    let at: number | undefined;
    measured.forEach((m, k) => {
      const ring = roomRing(rooms[k]!);
      for (const c of m.under ?? []) {
        const wings = new Set((joinedOf(c)?.faces ?? []).map(({ of }) => of));
        wings.delete(c.roof);
        for (const surfaces of [c.roof.surfaces, ...Array.from(wings, (w) => joined.get(w))]) {
          const ridge = surfaces?.find((s) => s.kind === "roof" && s.ridge)?.ridge;
          if (!ridge || ridge[0][across] !== ridge[1][across]) continue;
          const [a, b] = ridge;
          at = a[across];
          const lo = Math.max(Math.min(a[along], b[along]), c.box[axis]!);
          const hi = Math.min(Math.max(a[along], b[along]), c.box[axis + 2]!);
          const cuts: number[] = [];
          for (const [i, p] of ring.entries()) {
            const q = ring[(i + 1) % ring.length]!;
            if (p[across] > at !== q[across] > at)
              cuts.push(p[along] + ((at - p[across]) * (q[along] - p[along])) / (q[across] - p[across]));
          }
          cuts.sort((u, v) => u - v);
          for (let j = 0; j + 1 < cuts.length; j += 2) {
            const [u, v] = [Math.max(cuts[j]!, lo), Math.min(cuts[j + 1]!, hi)];
            if (v > u) spans.push([u, v]);
          }
        }
      }
    });
    if (at === undefined) throw new Error(source);
    const runs: [number, number][] = [];
    for (const [u, v] of spans.sort((a, b) => a[0] - b[0])) {
      const last = runs.at(-1);
      if (last && u <= last[1]) last[1] = Math.max(last[1], v);
      else runs.push([u, v]);
    }
    const cut = ridgeCutter(upper, page.nodes, dashedPattern(page.sizes)[0], () => true);
    const lineAt = at;
    const point = (t: number) => (along === "x" ? { x: t, y: lineAt } : { x: lineAt, y: t });
    const visible: [number, number][] = [];
    for (const [u, v] of runs) {
      if (v - u < 0.01) continue;
      const pieces = cut({ a: point(u), b: point(v) });
      if (!pieces) throw new Error(source);
      for (const [a, b] of pieces) {
        const sign = dx || dy;
        visible.push(sign > 0 ? [a[along], b[along]] : [-b[along], -a[along]]);
      }
    }
    return visible.sort((a, b) => a[0] - b[0]);
  }

  function sampleWings(seed: number, count: number) {
    const pick = (n: number): number => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return Math.floor((seed / 2 ** 32) * n);
    };
    return Array.from({ length: count }, (_, i) => {
      const front = 3700 + pick(500);
      const shoulder = 4500 + pick(600);
      const l = 1500 + pick(1800);
      const r = 5800 + pick(2300);
      const half = 50 + pick(160);
      const gap = OPEN(`(0,${shoulder}) (${l},${shoulder})`) + OPEN(`(${r},${shoulder}) (10000,${shoulder})`);
      const shape = `(0,${shoulder}) (${l},${shoulder}) (${l},${front}) (${r},${front}) (${r},${shoulder}) (10000,${shoulder}) (10000,9000) (0,9000)`;
      const turn = TURNS[pick(TURNS.length)]![1];
      switch (i % 9) {
        case 0: {
          // Omit the back. There is no closed-loop shortcut to preserving this room.
          const sides = ends(shape);
          sides.splice(6, 1);
          return { src: attic(sides.join(""), upperRoom(shape)), turn };
        }
        case 1: {
          const walls = ring(house) + ring(wing).replace("thickness 300", `thickness ${2 * half}`);
          return { src: attic(walls, upperRoom(house) + upperRoom(wing, "(3000,1000)")), turn };
        }
        case 2:
          return { src: plan(LONG + gap, front), turn };
        case 3:
          return { src: plan(BOX + "\n" + OPEN(`(${l},${shoulder}) (${r},${shoulder})`), 4000), turn };
        case 4:
          return { src: plan(BOX, shoulder), turn, extendsRoom: true };
        case 5:
          return { src: plan(LONG + OPEN(`(0,${shoulder}) (10000,${shoulder})`), front), turn };
        case 6:
          return { src: occupiedRecess(3700 + pick(301), 4700 + pick(500)), turn };
        case 7:
          return { src: splitFront(`(0,${shoulder}) (10000,${shoulder})`, 300 + pick(2000)), turn };
        default:
          return { src: alongRing(without(), 4200 + pick(300), 4800 + pick(450)), turn };
      }
    });
  }

  it.each(sampleWings(9666, 90))("contains every room interval from main, wing %#", ({ src, turn, extendsRoom }) => {
    const original = mainRoomRuns(src, turn);
    const got = runs(src, turn);
    expect(original.length, src).toBeGreaterThan(0);
    for (const [u, v] of original)
      expect(
        got.some(([a, b]) => a! <= u && b! >= v),
        src,
      ).toBe(true);
    if (extendsRoom) expect(got, src).toEqual(mainRoomRuns(plan(BOX, 4000), turn));
    else expect(got, src).toEqual(original);
  });

  it("pays for the wall reading before reading the first point", () => {
    const wall = resolvePlan(plan(BOX)).levels[1]!.ir.walls[0]!;
    const read = () => wingFloor([wall], "y", 4500, 7000, 3000, 5500);
    // Two wall reads, then four points at 12 + 4 * ceil(log2(4 + 1)).
    expect(withStepMeter(MAX_EVAL_STEPS - 98, read)).toEqual({
      used: MAX_EVAL_STEPS,
      value: { spans: [[4150, 5500]] },
    });
    let touched = false;
    const points = new Proxy(wall.points, {
      get(target, key, receiver) {
        if (key === "0") touched = true;
        return Reflect.get(target, key, receiver);
      },
    });
    const short = withStepMeter(MAX_EVAL_STEPS - 97, () =>
      wingFloor([{ ...wall, points }], "y", 4500, 7000, 3000, 5500),
    );
    expect("signal" in short).toBe(true);
    expect(touched).toBe(false);
  });

  it("carries a wing over a roomless storey only when its own walls and the roof justify it", () => {
    const bare = edited(plan(BOX), [
      "    room id=attic polygon (0,6000) (10000,6000) (10000,9000) (0,9000) uses living\n",
      "",
    ]);
    expect(ridges(bare, 2)).toEqual([[4500, 4150, 4500, 5500]]);
    const overBoth = ring(
      "(0,4000)",
      "(3000,4000)",
      "(3000,-1000)",
      "(6000,-1000)",
      "(6000,4000)",
      "(10000,4000)",
      "(10000,9000)",
      "(0,9000)",
    );
    expect(ridges(edited(bare, [BOX, overBoth]), 2)).toEqual([[4500, -850, 4500, 5500]]);
    expect(ridges(edited(bare, ["height 2600", "height 6000"]), 2)).toEqual([]);
    expect(ridges(edited(bare, ["height 2600", ""]), 2)).toEqual([]);
    expect(ridges(edited(bare, [BOX, BOX + "\n    roof overhang 200"]), 2)).toEqual([]);
    expect(ridges(edited(bare, ["ridge y pitch 40", "rise right pitch 40"]), 2)).toEqual([]);
  });
});
