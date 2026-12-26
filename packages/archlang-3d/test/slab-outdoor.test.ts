/**
 * The floor under a terrace over a room (card RM9.558): the storey's slab goes on under what of an `outdoor` surface
 * lies over a room of the storey below. Every expected number is worked out from the plan's own figures.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, drawView, type Mesh3D, type Scene3D } from "../src/index.js";
import { storeySlab } from "../src/mesh/slab-outdoor.js";
import { planArea } from "../src/mesh/slab.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { checkShells } from "../src/node.js";
import { inside, type V3 } from "./probe.js";

const DECK = "outdoor id=t deck at (6150,150) size 3850x5700";
const ROOF = "roof overhang 300 ridge y pitch 30 eaves 2500";
const ROOM = "room id=l at (0,0) size 10000x6000 uses living";
/** A house 10 m long, its upper storey 6 m, the rest of its living room under a terrace. */
const house = (over = DECK, more: { below?: string; room?: string; roof?: string; head?: string } = {}): string =>
  `plan "Roof terrace" {
  units mm
  north up
  section A (-1000,3000)->(11000,3000) look north
  level 0 "G" height 2800 {
    ${more.room ?? ROOM}
    walls from rooms exterior 300 partition 100
    ${more.below ?? ""}
  }
  level 1 "F" height 2600${more.head ?? ""} {
    room id=b at (0,0) size 6000x6000 uses bedroom
    walls from rooms exterior 300 partition 100
    ${over}
    ${more.roof ?? ROOF}
  }
}`;

function built(src: string): { scene: Scene3D; mesh: Mesh3D } {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return { scene: r.scene, mesh };
}
const at = (x: number, y: number, z: number): V3 => [x * 1000, z * 1000, y * 1000];
const slabAt = (m: Mesh3D, x: number, y: number, z: number, level = 1): boolean =>
  m.nodes.some((n) => n.kind === "slab" && n.level === level && n.shells.some((s) => inside(s, at(x, y, z))));
const rows = (m: Mesh3D, rule = "slab-under-outdoor") => m.assumptions.filter((a) => a.rule === rule);
const notes = (src: string): string[] => {
  const d = drawView(src, { kind: "section", at: "A" });
  if (!d.ok) throw new Error(d.refusal.message);
  return d.notes.map((n) => n.en);
};
const NO_ROOF = 'The plan writes no roof over part of the storey "G".';

describe("a terrace over a room", () => {
  it("lies on its storey's slab, 200 mm thick, and the ledger says how much of it", () => {
    const { mesh } = built(house());
    for (const [x, y] of [
      [6200, 200],
      [8000, 3000],
      [9950, 5800],
    ] as const) {
      expect(slabAt(mesh, x, y, 2610), `${x},${y}`).toBe(true);
      expect(slabAt(mesh, x, y, 2590), `${x},${y}`).toBe(false);
    }
    expect(rows(mesh)).toEqual([
      {
        kind: "slab",
        id: "t",
        field: "under_outdoor(L1)",
        value: { area_mm2: 3850 * 5700, over_storey: 0 },
        provenance: "derived",
        rule: "slab-under-outdoor",
      },
    ]);
  });

  it("stands on the wall below, which stops under it, and no wall stands in it", () => {
    const { mesh } = built(house());
    const wall = (z: number) =>
      mesh.nodes.some((n) => n.kind === "wall" && n.level === 0 && n.shells.some((s) => inside(s, at(9900, 3000, z))));
    expect([wall(2590), wall(2610)]).toEqual([true, false]);
    expect(slabAt(mesh, 9900, 3000, 2610)).toBe(true);
  });

  it("is cut by the section as the slab beside it is", () => {
    const d = drawView(house(), { kind: "section", at: "A" });
    if (!d.ok) throw new Error(d.refusal.message);
    expect(d.assumptions.filter((a) => a.rule === "slab-under-outdoor")).toHaveLength(1);
    expect(d.notes.map((n) => n.en)).not.toContain(NO_ROOF);
  });

  it.each([
    ["as thick as its storey's slab", house(DECK, { head: " slab 300" }), 21_945_000, 2510],
    ["wider than the room: over the room alone", house("outdoor id=t deck at (6150,-1500) size 6000x9000"), 23_100_000],
    ["a polygon", house("outdoor id=t deck polygon (6150,150) (9850,150) (8000,5850) (6150,5850)"), 15_817_500],
    [
      "reaching in under the upper room: what its slab has not",
      house("outdoor id=t deck at (5000,0) size 5000x6000"),
      23_100_000,
    ],
    [
      "a balcony with its railing",
      house("outdoor id=t balcony at (6150,150) size 3850x5700 rail top right bottom"),
      21_945_000,
    ],
    ["steps leading down from it", house(`${DECK} steps down right risers 3 going 280`), 21_945_000],
    [
      "over two rooms, no seam between",
      house(DECK, { room: "room id=l at (0,0) size 8000x6000\n    room id=k at (8000,0) size 2000x6000" }),
      21_945_000,
    ],
    ["with a void in it", house(`${DECK}\n    void id=v at (7000,1000) size 1000x1000`), 20_945_000],
  ])("%s", (_, src, area, z = 2610) => {
    const { mesh } = built(src);
    expect(rows(mesh).map((r) => (r.value as { area_mm2: number }).area_mm2)).toEqual([area]);
    expect(slabAt(mesh, 6600, 3000, z)).toBe(true);
  });

  it("a void in the terrace opens the slab, and the 50 mm surface goes on over it", () => {
    const { mesh } = built(house(`${DECK}\n    void id=v at (7000,1000) size 1000x1000`));
    expect(slabAt(mesh, 7500, 1500, 2700)).toBe(false);
    const deck = mesh.nodes.filter((n) => n.kind === "outdoor").flatMap((n) => n.shells);
    expect(deck.some((s) => inside(s, at(7500, 1500, 2775)))).toBe(true);
  });

  it("two surfaces that overlap share one slab", () => {
    const { mesh } = built(
      house("outdoor id=t deck at (6150,150) size 3850x3000\n    outdoor id=u lawn at (6150,2000) size 3850x3850"),
    );
    // The second has what the first left: y 3150 to 5850.
    expect(rows(mesh).map((r) => [r.id, (r.value as { area_mm2: number }).area_mm2])).toEqual([
      ["t", 3850 * 3000],
      ["u", 3850 * 2700],
    ]);
  });

  it("turned and mirrored, it is the same slab", () => {
    const turned = (room: string, bed: string, deck: string): string => `plan "T" {
  units mm
  level 0 height 2800 { room id=l at ${room} \n walls from rooms exterior 300 partition 100 }
  level 1 height 2600 { room id=b at ${bed} \n walls from rooms exterior 300 partition 100 \n outdoor id=t deck at ${deck} }
}`;
    for (const src of [
      turned("(0,0) size 10000x6000", "(4000,0) size 6000x6000", "(0,150) size 3850x5700"),
      turned("(0,0) size 6000x10000", "(0,0) size 6000x6000", "(150,6150) size 5700x3850"),
      turned("(0,0) size 6000x10000", "(0,4000) size 6000x6000", "(150,0) size 5700x3850"),
    ])
      expect(rows(built(src).mesh).map((r) => (r.value as { area_mm2: number }).area_mm2)).toEqual([21_945_000]);
  });

  it("a storey with nothing but a terrace has its slab too, and one over a cellar", () => {
    const only = built(`plan "R" {
  units mm
  level -1 height 2800 { ${ROOM}\n walls from rooms exterior 300 partition 100 }
  level 0 height 2600 { outdoor id=t patio at (150,150) size 9700x5700 }
}`).mesh;
    expect(rows(only).map((r) => r.value)).toEqual([{ area_mm2: 9700 * 5700, over_storey: -1 }]);
    expect(slabAt(only, 5000, 3000, 2700, 0)).toBe(true);
  });
});

describe("a wall below that goes on up past the terrace", () => {
  const stack = (x: number, height = 6000): string =>
    `wall id=stack partition thickness 100 height ${height} { (${x},2000) (${x + 600},2000) (${x + 600},2600) (${x},2600) close }`;
  const standsAt = (m: Mesh3D, id: string, x: number, y: number, z: number): boolean =>
    m.nodes.some(
      (n) => n.kind === "wall" && n.id === id && n.level === 0 && n.shells.some((s) => inside(s, at(x, y, z))),
    );
  /** Up from the floor to its top, and no slab in it at any height. */
  const whole = (m: Mesh3D, id: string, points: ReadonlyArray<readonly [number, number]>, top: number): void => {
    for (const [x, y] of points) {
      for (const z of [100, 2590, 2610, 2700, 2790, 2810, top - 5])
        expect(standsAt(m, id, x, y, z), `${x},${y},${z}`).toBe(true);
      expect(standsAt(m, id, x, y, top + 5), `${x},${y}`).toBe(false);
      for (const z of [2610, 2700, 2790]) expect(slabAt(m, x, y, z), `${x},${y},${z}`).toBe(false);
    }
  };
  const stopRows = (m: Mesh3D, id: string) =>
    m.assumptions.filter((a) => a.id === id && /slab-above/.test(a.rule)).map((a) => a.rule);

  it("a chimney in the room stands whole, and the slab goes round it", () => {
    const { mesh } = built(house(DECK, { below: stack(8000) }));
    whole(
      mesh,
      "stack",
      [
        [8000, 2300],
        [8600, 2300],
        [8300, 2000],
        [8300, 2600],
      ],
      6000,
    );
    expect(stopRows(mesh, "stack")).toEqual([]);
    // Closed by its outer face, 700 by 700 mm: no slab inside it.
    expect(slabAt(mesh, 8300, 2300, 2700)).toBe(false);
    expect([7940, 8660].map((x) => slabAt(mesh, x, 2300, 2700))).toEqual([true, true]);
    expect(rows(mesh).map((r) => (r.value as { area_mm2: number }).area_mm2)).toEqual([21_945_000 - 700 * 700]);
  });

  it("one over the outside wall is not stopped on one side alone", () => {
    const { mesh } = built(house(DECK, { below: stack(9700) }));
    whole(
      mesh,
      "stack",
      [
        [9700, 2300],
        [10300, 2300],
      ],
      6000,
    );
    expect(stopRows(mesh, "stack")).toEqual([]);
    expect(slabAt(mesh, 9640, 2300, 2700)).toBe(true);
  });

  it("an outside wall written as its own parapet keeps its thickness, and stops under the upper room as before", () => {
    const src = house("outdoor id=t deck at (6150,0) size 3850x6000").replace(
      "walls from rooms exterior 300 partition 100",
      "wall id=ex exterior thickness 300 height 3700 { (0,0) (10000,0) (10000,6000) (0,6000) close }",
    );
    const { mesh } = built(src);
    // Both halves of its 300 mm, on the three sides of the terrace.
    whole(
      mesh,
      "ex",
      [
        [9880, 3000],
        [10120, 3000],
        [8000, -120],
        [8000, 120],
        [8000, 5880],
        [8000, 6120],
      ],
      3700,
    );
    expect([standsAt(mesh, "ex", 0, 3000, 2590), standsAt(mesh, "ex", 0, 3000, 2610)]).toEqual([true, false]);
    expect(rows(mesh).map((r) => (r.value as { area_mm2: number }).area_mm2)).toEqual([3700 * 5700]);
  });

  it("an open wall is one too; one that ends at the floor or under it is covered", () => {
    const wall = (h: number) => `wall id=fw partition thickness 100 height ${h} { (6950,1000) (9050,1000) }`;
    whole(
      built(house(DECK, { below: wall(4500) })).mesh,
      "fw",
      [
        [7000, 1000],
        [8000, 1000],
        [9000, 1000],
      ],
      4500,
    );
    for (const h of [2750, 2800]) {
      const { mesh } = built(house(DECK, { below: wall(h) }));
      expect(stopRows(mesh, "fw")).toEqual(["stops-under-slab-above"]);
      expect(slabAt(mesh, 8000, 1000, 2700)).toBe(true);
    }
  });

  it("the same in a plan without a roof, where the terrace within its walls is open to the sky (card RM9.547)", () => {
    const pp = "wall id=pp exterior thickness 300 height 900 { (6000,0) (10000,0) (10000,6000) (6000,6000) }";
    const flat = (m: Mesh3D, x: number): boolean =>
      m.nodes.some(
        (n) => n.kind === "roof" && n.shells.some((s) => [5450, 5500].some((z) => inside(s, at(x, 3000, z)))),
      );
    const { mesh } = built(house(DECK, { below: stack(8000), roof: " " }));
    whole(
      mesh,
      "stack",
      [
        [8000, 2300],
        [8600, 2300],
      ],
      6000,
    );
    expect([slabAt(mesh, 7000, 3000, 2700), flat(mesh, 3000), flat(mesh, 7000)]).toEqual([true, true, false]);
    const walled = built(house(`${DECK}\n    ${pp}`, { roof: " " })).mesh;
    expect([slabAt(walled, 7000, 3000, 2700), flat(walled, 3000), flat(walled, 7000)]).toEqual([true, true, false]);
  });

  it("where a roof is said to be carried onto the storey below, nothing is laid under it", () => {
    const { scene } = built(house());
    const roof = [
      [6000, 0],
      [11000, 0],
      [11000, 7000],
      [6000, 7000],
    ].map(([x, y]) => [x! * 1000, y! * 1000] as [number, number]);
    const laid = storeySlab(scene.levels, 1, [], new SlabCuts(), { carried: [{ outer: roof }] });
    expect(laid?.added).toBeUndefined();
    expect(storeySlab(scene.levels, 1, [], new SlabCuts())?.added?.parts).toHaveLength(1);
  });
});

describe("what stays as it was", () => {
  const same = (src: string): void => {
    const { mesh, scene } = built(src);
    expect(rows(mesh)).toEqual([]);
    const ledger: Mesh3D["assumptions"] = [];
    // The very slab of the rooms and walls: the upper storey with its outdoor surfaces taken away.
    const bare = scene.levels.map((l) => ({ ...l, outdoor: [] }));
    expect(storeySlab(scene.levels, 1, ledger, new SlabCuts())).toEqual(storeySlab(bare, 1, [], new SlabCuts()));
  };
  it.each([
    ["a deck beside the house, over the ground", house("outdoor id=t deck at (10150,0) size 3000x3000")],
    [
      "one over a courtyard inside the walls",
      house(DECK, {
        room: "room id=l at (0,0) size 6000x6000",
        below:
          "wall id=yard exterior thickness 300 { (6000,0) (10000,0) (10000,6000) (6000,6000) }\n    outdoor id=c patio at (6150,0) size 3700x5850",
      }),
    ],
    [
      "one over a flat roof the plan writes",
      house(DECK, { below: "roof polygon (6150,-150) (10150,-150) (10150,6150) (6150,6150)" }),
    ],
    [
      "one over a pitched roof",
      house(DECK, {
        below: "roof polygon (6150,-300) (10300,-300) (10300,6300) (6150,6300) rise left pitch 10 eaves 2000",
      }),
    ],
    [
      "one within a parapet, which the slab reached already",
      house(
        `${DECK}\n    wall id=pp exterior thickness 300 height 900 { (6150,0) (10000,0) (10000,6000) (6150,6000) }`,
      ),
    ],
  ])("%s", (_, src) => same(src));

  it("without a cut to spend, nothing is laid and the ledger says so", () => {
    const { scene } = built(house());
    const spent = new SlabCuts();
    while (spent.charge(1_000_000));
    while (spent.charge(1));
    const ledger: Mesh3D["assumptions"] = [];
    const laid = storeySlab(scene.levels, 1, ledger, spent);
    expect(planArea(laid!.region)).toBe(6300 * 6300 * 1e6);
    expect(ledger.map((a) => [a.id, a.rule])).toEqual([["t", "slab-under-outdoor-unresolved"]]);
  });
});

describe("the section's note of a room without a roof", () => {
  it("is not said for the strip between a terrace and the middle of the walls it ends at", () => {
    expect(notes(house(DECK, { roof: " " }))).not.toContain(NO_ROOF);
  });

  it("is said where the terrace leaves part of the room open", () => {
    expect(notes(house("outdoor id=t deck at (6150,150) size 2000x5700"))).toContain(NO_ROOF);
    // A low wall does not close it: 150 mm along it, over 3850 mm twice and 6000 mm once, stays open.
    const low = house(DECK, { roof: " " }).replace(
      "walls from rooms exterior 300 partition 100",
      "wall id=ex exterior thickness 300 height 2500 { (0,0) (10000,0) (10000,6000) (0,6000) close }",
    );
    expect(notes(low)).toContain(NO_ROOF);
  });
});
