/**
 * `scene3d.schema.json`, the TypeScript types and the zero-dependency `validateScene3D` say the
 * same thing: every corpus Scene3D passes both judges, and each planted fault fails both (ajv is a
 * dev dependency only; the validator ships).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { adaptPlan, type Scene3D, validateScene3D } from "../src/index.js";
import { EXAMPLES_LIST, REPO, WORLD } from "./corpus.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(join(HERE, "../src/scene3d/scene3d.schema.json"), "utf8"));
const ajv = new Ajv2020({ allErrors: true, strict: true });
const schemaValid = ajv.compile(schema);

const scenes: Array<[string, Scene3D]> = EXAMPLES_LIST.flatMap(([n, s]) => {
  const r = adaptPlan(s, { world: WORLD });
  return r.ok ? [[n, JSON.parse(JSON.stringify(r.scene)) as Scene3D] as [string, Scene3D]] : [];
});

describe("Scene3D v1: the schema and the validator agree", () => {
  it("adapts the whole corpus", () => {
    expect(scenes.length).toBe(EXAMPLES_LIST.length);
  });

  it("every corpus scene passes the JSON Schema and the validator", () => {
    for (const [n, sc] of scenes) {
      expect(schemaValid(sc) ? [] : schemaValid.errors, n).toEqual([]);
      expect(validateScene3D(sc), n).toEqual([]);
    }
  });

  type Plant = [name: string, mutate: (s: any) => void, schemaSees: boolean];
  const set =
    (f: (s: any) => void) =>
    (s: any): void => {
      f(s);
    };
  const PLANTS: Plant[] = [
    ["a string followsRoof", set((s) => Object.assign(s.levels[0].walls[0], { followsRoof: "false" })), true],
    ["a non-integer length", set((s) => Object.assign(s.levels[0].walls[0], { height: 2999.5 })), true],
    ["a millimetre float in a ring", set((s) => s.levels[0].walls[0].footprint[0].outer[0].splice(0, 1, 0.25)), true],
    ["an unknown key", set((s) => Object.assign(s.levels[0].walls[0], { colour: "red" })), true],
    ["an unknown floor side", set((s) => Object.assign(s.levels[0].openings[0], { floorSide: 0 })), true],
    ["a two-point ring", set((s) => s.levels[0].openings[0].cut.splice(2)), true],
    [
      "an unknown door kind",
      set((s) =>
        Object.assign(
          s.levels[0].openings.find((o: any) => o.kind === "door"),
          { doorKind: "revolving" },
        ),
      ),
      true,
    ],
    ["a missing required field", set((s) => Reflect.deleteProperty(s.levels[0].walls[0], "height")), true],
    ["a wrong version", set((s) => Object.assign(s, { version: 0 })), true],
    ["an empty id", set((s) => Object.assign(s.levels[0].walls[0], { id: "" })), true],
    // `mirror` is recorded only as `true` (cards V5/V6): never a string, never `false`.
    ["a non-boolean mirror", set((s) => Object.assign(s.levels[0].furniture[0], { mirror: "yes" })), true],
    ["a false mirror", set((s) => Object.assign(s.levels[0].furniture[0], { mirror: false })), true],
    // Card DS12: `meta.groundZ` and a level's `axes`.
    ["no section", set((s) => Object.assign(s.levels[0].furniture[0], { sections: { height: 1, items: [] } })), true],
    [
      "a section of no known kind",
      set((s) =>
        Object.assign(s.levels[0].furniture[0], { sections: { height: 1, items: [{ kind: "fridge", height: 1 }] } }),
      ),
      true,
    ],
    [
      "a section of no height",
      set((s) =>
        Object.assign(s.levels[0].furniture[0], { sections: { height: 0, items: [{ kind: "oven", height: 0 }] } }),
      ),
      true,
    ],
    [
      "25 sections",
      set((s) =>
        Object.assign(s.levels[0].furniture[0], {
          sections: { height: 25, items: Array(25).fill({ kind: "oven", height: 1 }) },
        }),
      ),
      true,
    ],
    [
      "sections short of the cabinet",
      set((s) =>
        Object.assign(s.levels[0].furniture[0], { sections: { height: 2, items: [{ kind: "oven", height: 1 }] } }),
      ),
      false,
    ],
    ["a millimetre float groundZ", set((s) => Object.assign(s.meta, { groundZ: 0.5 })), true],
    // Card RM9.427: `meta.groundLevels`, the storeys at a ground the plan declares.
    ["an empty groundLevels", set((s) => Object.assign(s.meta, { groundLevels: [] })), true],
    ["a groundLevels entry that is not a number", set((s) => Object.assign(s.meta, { groundLevels: ["0"] })), true],
    [
      "groundLevels without a groundZ",
      set((s) => {
        Object.assign(s.meta, { groundLevels: [s.levels[0].level] });
        Reflect.deleteProperty(s.meta, "groundZ");
      }),
      false,
    ],
    ["a groundLevels entry naming no level", set((s) => Object.assign(s.meta, { groundLevels: [99] })), false],
    ["an unknown axis", set((s) => Object.assign(s.levels[0], { axes: [{ axis: "z", pos: 0, label: "1" }] })), true],
    ["an empty axis label", set((s) => Object.assign(s.levels[0], { axes: [{ axis: "x", pos: 0, label: "" }] })), true],
    [
      "a millimetre float axis",
      set((s) => Object.assign(s.levels[0], { axes: [{ axis: "y", pos: 0.5, label: "A" }] })),
      true,
    ],
    // Card RM6.1b: a level's `slab`, integer µm like every length.
    ["a millimetre float slab", set((s) => Object.assign(s.levels[0], { slab: 320.5 })), true],
    ["a zero slab", set((s) => Object.assign(s.levels[0], { slab: 0 })), true],
    // What a JSON Schema cannot state, the validator still catches.
    [
      "an opening hosted by no wall",
      set((s) => Object.assign(s.levels[0].openings[0], { host: "no-such-wall" })),
      false,
    ],
    ["a duplicate wall id", set((s) => Object.assign(s.levels[0].walls[1], { id: s.levels[0].walls[0].id })), false],
    ["a cut naming no opening", set((s) => s.levels[0].walls[0].cuts.push("ghost")), false],
  ];

  it("accepts a pre-A7 two-point leaf (no open tip), and rejects a one-point or four-point one", () => {
    const base = scenes.find(([n]) => n === "laneway-house.arch")?.[1];
    const leafOf = (s: any) => s.levels[0].openings.find((o: any) => o.leaves).leaves[0];
    expect(leafOf(base)).toHaveLength(3);
    const two = structuredClone(base);
    leafOf(two).splice(2);
    expect(validateScene3D(two)).toEqual([]);
    expect(schemaValid(two) ? [] : schemaValid.errors).toEqual([]);
    for (const n of [1, 4]) {
      const bad = structuredClone(base);
      const leaf = leafOf(bad);
      if (n === 1) leaf.splice(1);
      else leaf.push(leaf[0]);
      expect(validateScene3D(bad).length, `${n} points`).toBeGreaterThan(0);
      expect(schemaValid(bad), `${n} points`).toBe(false);
    }
  });

  // Card RM9.145: how far a door that slides stands open, and the reflection of its tracks.
  it("takes a door's `open` from 0 to 1 and its `mirror` only as `true`", () => {
    const base = scenes.find(([n]) => n === "laneway-house.arch")?.[1];
    const judged = (patch: object) => {
      const sc: any = structuredClone(base);
      Object.assign(
        sc.levels[0].openings.find((o: any) => o.doorKind === "sliding"),
        patch,
      );
      return [schemaValid(sc), validateScene3D(sc).length === 0];
    };
    for (const patch of [{ open: 0 }, { open: 0.3 }, { open: 1 }, { mirror: true }])
      expect(judged(patch), JSON.stringify(patch)).toEqual([true, true]);
    for (const patch of [{ open: -0.1 }, { open: 1.5 }, { open: "half" }, { mirror: false }, { mirror: "yes" }])
      expect(judged(patch), JSON.stringify(patch)).toEqual([false, false]);
  });

  // Card RM6.1b: no shipped example writes a `slab`, so the corpus never shows `Level.slab`. The
  // core's RM6.1 fixture does (320 mm on two of its three storeys): both judges accept it.
  it("accepts a level's `slab` (the core's slab-clear fixture)", () => {
    const r = adaptPlan(readFileSync(join(REPO, "test/fixtures/slab-clear/levels.arch"), "utf8"), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const sc = JSON.parse(JSON.stringify(r.scene));
    expect(sc.levels.map((l: any) => l.slab)).toEqual([undefined, 320_000, 320_000]);
    expect(schemaValid(sc) ? [] : schemaValid.errors).toEqual([]);
    expect(validateScene3D(sc)).toEqual([]);
  });

  // Card RM9.432: no shipped example writes `steps`.
  it("judges a surface's `steps` alike", () => {
    const r = adaptPlan(`plan "S" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000
  outdoor id=p paving at (5000,0) size 1000x1000 steps down right risers 3 going 300 drop 510
}`);
    if (!r.ok) throw new Error(r.refusal.message);
    const judged = (patch: object) => {
      const sc: any = structuredClone(r.scene);
      Object.assign(sc.levels[0].outdoor[0].steps, patch);
      return [schemaValid(sc), validateScene3D(sc).length === 0];
    };
    expect(r.scene.levels[0]?.outdoor[0]?.steps).toEqual({
      dir: "down",
      side: "right",
      risers: 3,
      run: 600_000,
      drop: 510_000,
      from: "authored",
    });
    for (const patch of [{}, { startUnknown: true }, { drop: 0 }, { omitted: "no-height" }, { dir: "up" }])
      expect(judged(patch), JSON.stringify(patch)).toEqual([true, true]);
    for (const patch of [
      { risers: 1 },
      { risers: 2.5 },
      { run: -1 },
      { drop: 0.5 },
      { drop: -340 },
      { startUnknown: false },
      { omitted: "forgotten" },
      { side: "north" },
      { going: 300 },
    ])
      expect(judged(patch), JSON.stringify(patch)).toEqual([false, false]);
  });

  it("checks roof window structure, host, plane, and containment including a notch", () => {
    const r = adaptPlan(readFileSync(join(HERE, "fixtures/roofs/window-gable.arch"), "utf8"));
    if (!r.ok) throw new Error(r.refusal.message);
    const sc = r.scene;
    expect(schemaValid(sc)).toBe(true);
    expect(validateScene3D(sc)).toEqual([]);
    const plant = (patch: object, shape = false) => {
      const bad = structuredClone(sc);
      const w = bad.levels[0]?.roofWindows?.[0];
      if (!w) throw new Error("missing window");
      Object.assign(w, patch);
      expect(schemaValid(bad)).toBe(!shape);
      expect(validateScene3D(bad).length).toBeGreaterThan(0);
    };
    plant({ roof: "absent" });
    plant({ plane: 99 });
    plant({ plane: -1 }, true);
    plant({ status: "new" }, true);
    plant(
      {
        footprint: [
          [0, 0],
          [0, 1],
          [1, 1],
        ],
      },
      true,
    );
    plant(
      {
        footprint: [
          [0, 0],
          [1.5, 0],
          [1, 1],
          [0, 1],
        ],
      },
      true,
    );
    plant({
      footprint: [
        [-100, 0],
        [100, 0],
        [100, 200],
        [-100, 200],
      ],
    });
    const mono = adaptPlan(readFileSync(join(HERE, "fixtures/roofs/window-mono.arch"), "utf8"));
    if (!mono.ok) throw new Error(mono.refusal.message);
    const plane = mono.scene.levels[0]?.roofs[0]?.planes?.[0];
    if (!plane) throw new Error("missing plane");
    // Window spans x 3700..4700, y 2900..3700 mm. A 200 mm notch in the
    // north edge reaches its middle while all four corners remain inside.
    plane.ring = [
      [0, 0],
      [4100000, 0],
      [4100000, 3300000],
      [4300000, 3300000],
      [4300000, 0],
      [12000000, 0],
      [12000000, 8000000],
      [0, 8000000],
    ];
    plane.z = plane.ring.map(() => 0);
    plane.edges = plane.ring.map(() => "verge");
    expect(validateScene3D(mono.scene).map((e) => e.path)).toEqual(["/levels/0/roofWindows/0/footprint"]);
    plane.ring[2]![1] = plane.ring[3]![1] = 2900001;
    expect(validateScene3D(mono.scene)).toEqual([]);
  });

  it("accepts windows that touch their plane's edge, straight, oblique and turned", () => {
    const read = (name: string) => readFileSync(join(HERE, `fixtures/roofs/window-${name}.arch`), "utf8");
    const at = (name: string, from: string, to: string) => {
      const src = read(name);
      expect(src).toContain(from);
      return src.replace(from, to);
    };
    // Plan depth 1600 · cos 60° = 800 mm. North slope y 0..4000: flush with the eaves at 400, with the ridge at 3600.
    // On the hip from (0,0) the left lower corner (x - 500, y + 400) meets x = y at x = y + 900.
    for (const src of [
      read("rotated"),
      at("gable", "at (2800,1900)", "at (2800,400)"),
      at("gable", "at (2800,1900)", "at (2800,3600)"),
      at("hip", "at (2850,1900)", "at (2800,1900)"),
    ]) {
      const r = adaptPlan(src);
      if (!r.ok) throw new Error(r.refusal.message);
      expect(r.scene.levels[0]?.roofWindows?.length).toBeGreaterThan(0);
      expect(validateScene3D(r.scene)).toEqual([]);
    }
  });

  it.each([
    ["flat", ""],
    ["gable", " ridge x pitch 35 eaves 2600"],
  ])("accepts a listed %s roof and checks its ordered wall ids", (form, slope) => {
    const r = adaptPlan(`plan "Listed" { units mm
      wall id=north exterior thickness 200 { (0,0) (6000,0) }
      wall id=rest exterior thickness 420 { (6000,0) (6000,5000) (0,5000) (0,0) }
      roof overhang 400 wall (north,rest)${slope}
    }`);
    if (!r.ok) throw new Error(r.refusal.message);
    const scene = r.scene;
    expect(scene.levels[0]!.roofs[0]).toMatchObject({ form, walls: ["north", "rest"] });
    expect(schemaValid(scene) ? [] : schemaValid.errors).toEqual([]);
    expect(validateScene3D(scene)).toEqual([]);

    const reject = (patch: object, path: string, schemaSees = true) => {
      const bad = structuredClone(scene);
      Object.assign(bad.levels[0]!.roofs[0]!, patch);
      expect(schemaValid(bad), JSON.stringify(patch)).toBe(!schemaSees);
      expect(validateScene3D(bad).map((e) => e.path)).toContain(`/levels/0/roofs/0/${path}`);
    };
    reject({ walls: "north" }, "walls");
    reject({ walls: [] }, "walls");
    reject({ walls: ["north"] }, "walls");
    reject({ walls: ["north", ""] }, "walls/1");
    reject({ walls: ["north", "north"] }, "walls/1");
    reject({ wall: "north" }, "wall");
    // Only the runtime validator can look up each id on the roof's level.
    reject({ walls: ["north", "missing"] }, "walls/1", false);
  });

  // Card RM9.77: no shipped example declares roof planes.
  it("accepts declared roof planes and an authored wall height, and rejects each field broken", () => {
    const r = adaptPlan(
      readFileSync(join(REPO, "packages/archlang-3d/test/fixtures/roofs/gable-cottage.arch"), "utf8"),
      { world: WORLD },
    );
    if (!r.ok) throw new Error(r.refusal.code);
    const sc = JSON.parse(JSON.stringify(r.scene));
    expect(validateScene3D(sc)).toEqual([]);
    expect(schemaValid(sc) ? [] : schemaValid.errors).toEqual([]);
    expect(sc.levels[0].walls.map((w: any) => [w.id, w.heightAuthored])).toEqual([
      ["shell", undefined],
      ["mid", undefined],
      ["ch", true],
    ]);
    const plants: Array<[string, (roof: any, level: any) => void, boolean]> = [
      ["an unknown form", (f) => Object.assign(f, { form: "hip" }), true],
      ["an unknown edge word", (f) => f.planes[0].edges.splice(0, 1, "ridge"), true],
      ["a millimetre float height", (f) => f.planes[0].z.splice(0, 1, 0.5), true],
      ["a plane of two points", (f) => f.planes[0].ring.splice(2), true],
      ["a false heightAuthored", (_, lv) => Object.assign(lv.walls[0], { heightAuthored: false }), true],
      ["fewer heights than points", (f) => f.planes[0].z.pop(), false],
      ["a pitched roof without planes", (f) => delete f.planes, false],
      // Card DS23: a plane's declared datum, integer micrometres, a line of two points, the core's sources.
      ["a millimetre float datum", (f) => Object.assign(f.planes[0].datum, { z: 2600.5 }), true],
      ["an unknown datum source", (f) => Object.assign(f.planes[0].datum, { source: "ridge" }), true],
      ["a datum line of one point", (f) => f.planes[0].datum.line.splice(1), true],
      ["a datum without its source", (f) => delete f.planes[0].datum.source, true],
      ["an unknown key in a datum", (f) => Object.assign(f.planes[0].datum, { side: "left" }), true],
      ["a datum line of three points", (f) => f.planes[0].datum.line.push([0, 0]), true],
      [
        "a datum with no line, its z a float",
        (f) => {
          delete f.planes[0].datum.line;
          f.planes[0].datum.z = 0.5;
        },
        true,
      ],
    ];
    for (const [name, plant, schemaSees] of plants) {
      const bad = structuredClone(sc);
      plant(bad.levels[0].roofs[0], bad.levels[0]);
      expect(validateScene3D(bad).length, name).toBeGreaterThan(0);
      if (schemaSees) expect(schemaValid(bad), name).toBe(false);
    }
    // A datum with no line (a flat patch's) is whole: both judges accept it.
    const noLine = structuredClone(sc);
    delete noLine.levels[0].roofs[0].planes[0].datum.line;
    expect(validateScene3D(noLine)).toEqual([]);
    expect(schemaValid(noLine) ? [] : schemaValid.errors).toEqual([]);
  });

  // Card RM1.2g: no shipped example has a `winders` landing, so the corpus never shows the field.
  it("accepts a winder landing's tapered treads, and rejects one tread or a millimetre float", () => {
    const r = adaptPlan(
      `plan "L" { units mm height 2750
        wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
        room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
        door at (3000,6000) width 900 wall shell
        stair id=s dir up width 1000 {
          flight at (1500,1100) size 1000x1100
          landing at (1500,100) size 1000x1000 winders 3
          flight at (620,100) size 880x1000
        } }`,
      { world: WORLD },
    );
    if (!r.ok) throw new Error(r.refusal.code);
    const sc = JSON.parse(JSON.stringify(r.scene));
    const winders = (s: any) => s.levels[0].stairs[0].landings[0].winders;
    expect(winders(sc)).toHaveLength(3);
    expect(validateScene3D(sc)).toEqual([]);
    expect(schemaValid(sc) ? [] : schemaValid.errors).toEqual([]);
    const one = structuredClone(sc);
    winders(one).splice(1);
    const float = structuredClone(sc);
    winders(float)[0][0].splice(0, 1, 0.25);
    for (const [name, bad] of [
      ["one tread", one],
      ["a float", float],
    ] as const) {
      expect(validateScene3D(bad).length, name).toBeGreaterThan(0);
      expect(schemaValid(bad), name).toBe(false);
    }
  });

  // Card RM9.77: no shipped example has a roof carried onto the storey above; issue #1731's attic does.
  it("accepts a roof carried onto the storey above, and rejects each field broken", () => {
    const r = adaptPlan(readFileSync(join(REPO, "packages/archlang-3d/test/fixtures/roofs/gable-attic.arch"), "utf8"), {
      world: WORLD,
    });
    if (!r.ok) throw new Error(r.refusal.code);
    const sc = JSON.parse(JSON.stringify(r.scene));
    expect(sc.levels[1].carried).toHaveLength(1);
    expect(validateScene3D(sc)).toEqual([]);
    expect(schemaValid(sc) ? [] : schemaValid.errors).toEqual([]);
    const plants: Array<[string, (c: any, s: any) => void, boolean]> = [
      ["a millimetre float drop", (c) => Object.assign(c, { drop: 2570.5 }), true],
      ["empty room list", (c) => Object.assign(c, { outlinedRooms: [] }), true],
      ["unknown room", (c) => Object.assign(c, { outlinedRooms: ["missing"] }), false],
      ["no drop", (c) => Object.assign(c, { drop: 0 }), true],
      ["a box of three", (c) => c.box.pop(), true],
      ["a negative roof index", (c) => Object.assign(c, { roof: -1 }), true],
      ["an unknown key", (c) => Object.assign(c, { planes: [] }), true],
      ["an empty list", (_, s) => Object.assign(s.levels[1], { carried: [] }), true],
      ["a roof the storey below does not have", (c) => Object.assign(c, { roof: 1 }), false],
      ["a storey that is not below", (c) => Object.assign(c, { level: 3 }), false],
      [
        "a flat roof",
        (_, s) => Object.assign(s.levels[0].roofs[0], { form: "flat", planes: undefined, fields: undefined }),
        false,
      ],
    ];
    for (const [name, plant, schemaSees] of plants) {
      const bad = JSON.parse(JSON.stringify(sc));
      plant(bad.levels[1].carried[0], bad);
      const sane = JSON.parse(JSON.stringify(bad));
      expect(validateScene3D(sane).length, name).toBeGreaterThan(0);
      if (schemaSees) expect(schemaValid(sane), name).toBe(false);
    }
  }, 60_000);

  for (const [name, mutate, schemaSees] of PLANTS) {
    it(`rejects ${name}`, () => {
      const sc = structuredClone(scenes.find(([n]) => n === "laneway-house.arch")?.[1]);
      mutate(sc);
      expect(validateScene3D(sc).length).toBeGreaterThan(0);
      expect(schemaValid(sc)).toBe(!schemaSees);
    });
  }
});
