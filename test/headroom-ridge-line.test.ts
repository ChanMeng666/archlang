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
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { headroomLayer, MAX_HEADROOM_LABEL_WORK } from "../src/overlays/headroom.js";
import { MAX_EAVES_MM } from "../src/overlays/ridge-line.js";
import type { RRoom } from "../src/ir.js";
import type { Scene, SceneNode } from "../src/scene.js";
import { symbolExtent, textBox } from "../src/text-layout.js";
import { makeVirtualWorld } from "../src/world.js";
import { isRidge } from "./helpers/roof-storeys-law.js";
import { edited } from "./tables/room-past-roof-plans.js";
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

  it("gives way to a stair, whose arrow and word it would cross", () => {
    for (const level of [2, 3])
      expect(ridges(STAIRS_ATTIC, level)).toEqual([
        [200, 3500, 2950, 3500],
        [6050, 3500, 8800, 3500],
      ]);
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

  it("follows a roof being demolished to the ring being demolished with it", () => {
    const src = `plan "Out" {
  units mm
  wall id=old exterior thickness 400 status demolish { (0,0) (8000,0) (8000,5000) (0,5000) close }
  roof overhang 600 wall old ridge x pitch 30 eaves 2400 status demolish
}
`;
    if (compile(src).errors.length === 0) expect(ridges(src)).toEqual([[200, 2500, 7800, 2500]]);
    else
      expect(
        compile(src)
          .errors.map((e) => e.message)
          .join(),
      ).toContain("demolish");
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

  it("past the shared reads the ridge is drawn whole, after the labels have had theirs", () => {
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
