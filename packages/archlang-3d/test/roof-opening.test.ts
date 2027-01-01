/** A flue takes its whole outside section out of a roof, including boards and every
 * adjoining slope. Dimensions below come from the authored centrelines and thickness. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { collectMesh } from "../src/mesh/build.js";
import { cutUnder, rectPolygon } from "../src/mesh/slab.js";
import { houseStack, sharedStack } from "../src/mesh/stack.js";
import { RoofCuts, roofParts } from "../src/mesh/roof.js";
import { measureRoof } from "./roof-opening-probe.js";

const roof = "roof polygon (0,0) (8000,0) (8000,6000) (0,6000) ridge x pitch 30 eaves 2400";
const shell = "wall id=house exterior thickness 200 { (600,600) (7400,600) (7400,5400) (600,5400) close }";
const plan = (walls: string, cover = roof) => `plan "Flue" { units mm height 2700
  ${shell}
  ${walls}
  ${cover}
}`;
const ring = (x: number, y: number, id = "ch") =>
  `wall id=${id} partition thickness 120 height 5000 { (${x - 300},${y - 250}) (${x + 300},${y - 250}) (${x + 300},${y + 250}) (${x - 300},${y + 250}) close }`;
const whole = 8000 * 6000;
const outside = (600 + 120) * (500 + 120);
const height = (y: number) => 2400 + Math.min(y, 6000 - y) * Math.tan(Math.PI / 6);
const openings = (m: Mesh3D) => m.assumptions.filter((a) => a.rule === "roof-opened-for-chimney");
/** The walls the ledger has going through a roof, the shell under a slope apart. */
const goesThrough = (m: Mesh3D) => m.assumptions.filter((a) => a.rule === "wall-through-roof").map((a) => a.id);
const closed = (m: Mesh3D) => m.assumptions.filter((a) => a.rule === "roof-chimney-closed");

function built(source: string) {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  const m = buildMesh(r.scene);
  expect(checkShells(m).failures).toEqual([]);
  for (const n of m.nodes) for (const s of n.shells) expect(s.positions.every(Number.isInteger), n.key).toBe(true);
  return { ...measureRoof(m), mesh: m, scene: r.scene };
}

describe("chimney openings in the built roof", () => {
  it("removes the outer area, right to the outside face", () => {
    const { area, hit, mesh } = built(plan(ring(2500, 1500)));
    expect(whole - area).toBeCloseTo(outside, 3);
    expect(hit(2500, 1500)).toBeUndefined();
    expect(hit(2859, 1500)).toBeUndefined();
    expect(hit(2861, 1500)).toBeCloseTo(height(1500), 2);
    expect(openings(mesh)).toEqual([
      {
        kind: "roof",
        id: "roof_1",
        field: "opening(L1)",
        provenance: "derived",
        rule: "roof-opened-for-chimney",
        value: { level: 1, wall: "ch", flashing: "not modelled", fire_clearance: "not modelled" },
      },
    ]);
  });

  it("clears both sides of the ridge", () => {
    const { area, hit, mesh } = built(plan(ring(2500, 3000)));
    for (const y of [2900, 3100]) {
      expect(hit(2500, y)).toBeUndefined();
      expect(hit(2139, y)).toBeCloseTo(height(y), 2);
    }
    expect(whole - area).toBeCloseTo(outside, 3);
    expect(openings(mesh)).toHaveLength(1);
  });

  it("clears both sides of a diagonal hip", () => {
    const { area, hit } = built(plan(ring(1500, 1500), roof.replace("ridge x", "edges eave eave eave eave")));
    expect(hit(1400, 1600)).toBeUndefined();
    expect(hit(1600, 1400)).toBeUndefined();
    expect(hit(1139, 1500)).toBeCloseTo(height(1139), 2);
    expect(hit(1500, 1189)).toBeCloseTo(height(1189), 2);
    expect(whole - area).toBeCloseTo(outside, 3);
  });

  it("notches the fascia and the verge, and keeps the board on either side", () => {
    const { area, hit, mesh, scene } = built(plan(`${ring(2500, 100)}\n${ring(100, 2000, "second")}`));
    expect(hit(2500, 10)).toBeUndefined();
    expect(hit(2500, 200)).toBeUndefined();
    expect(hit(10, 2000)).toBeUndefined();
    expect(hit(200, 2000)).toBeUndefined();
    for (const x of [2139, 2861]) expect(hit(x, 10)).toBeCloseTo(height(10), 2);
    for (const y of [1689, 2311]) expect(hit(10, y)).toBeCloseTo(height(y), 2);
    expect(whole - area).toBeCloseTo(720 * 410 + 460 * 620, 3);
    expect(openings(mesh)).toHaveLength(2);
    const kept = collectMesh(scene);
    expect(kept.mesh).toEqual(mesh);
    for (const n of mesh.nodes.filter((n) => n.kind === "roof"))
      expect(kept.leftOut.find((o) => o.key === n.key)?.shells).toBe(n.shells.length);
  });

  it("opens two aligned flues on one slope, keeping the roof between", () => {
    const { area, hit, mesh } = built(plan(`${ring(2000, 1500)}\n${ring(5000, 1500, "other")}`));
    expect(whole - area).toBeCloseTo(2 * outside, 3);
    for (const x of [2000, 5000]) expect(hit(x, 1500)).toBeUndefined();
    expect(hit(3500, 1500)).toBeCloseTo(height(1500), 2);
    expect(openings(mesh)).toHaveLength(2);
  });

  it("opens only the lower of two adjacent roofs when the same ring falls short of the other", () => {
    const covers = `roof polygon (0,0) (4000,0) (4000,6000) (0,6000) rise down pitch 10 eaves 2300
      roof polygon (4000,0) (8000,0) (8000,6000) (4000,6000) rise down pitch 10 eaves 4100`;
    const { area, hit, mesh } = built(plan(ring(4000, 1500).replace("height 5000", "height 3200"), covers));
    expect(whole - area).toBeCloseTo(outside / 2, 3);
    expect(hit(3900, 1500)).toBeUndefined();
    expect(hit(4100, 1500)).toBeCloseTo(4100 + 1500 * Math.tan(Math.PI / 18), 2);
    expect(openings(mesh)).toMatchObject([{ id: "roof_1" }]);
  });

  it("mirrors the hole of a turned 600 by 500 ring, including its oblique edges", () => {
    const turned = (mirror: boolean) => {
      const points = [
        [2600, 1150],
        [2960, 1630],
        [2560, 1930],
        [2200, 1450],
      ] as const;
      const path = points.map(([x, y]) => `(${mirror ? 8000 - x : x},${y})`).join(" ");
      return built(plan(`wall id=ch partition thickness 120 height 5000 { ${path} close }`));
    };
    const a = turned(false);
    const b = turned(true);
    for (const r of [a, b]) expect(whole - r.area).toBeCloseTo(outside, 2);
    // From the centre along the 3:4 axis, the outer face is 360 mm away.
    for (const t of [-365, -355, 0, 355, 365]) {
      const x = 2580 + 0.6 * t;
      const y = 1540 + 0.8 * t;
      for (const z of [a.hit(x, y), b.hit(8000 - x, y)]) {
        if (Math.abs(t) < 360) expect(z).toBeUndefined();
        else expect(z).toBeCloseTo(height(y), 2);
      }
    }
    expect(b.hit(2580, 1540)).toBeCloseTo(height(1540), 2);
  });

  it("opens the carried roof only for the upper chimney and keeps its written top", () => {
    const source = readFileSync(new URL("./fixtures/roofs/gable-attic.arch", import.meta.url), "utf8");
    const { hit, mesh, area } = built(source);
    const plain = built(source.replace("height 2100", ""));
    expect(plain.hit(4500, 4500)).toBeDefined();
    expect(plain.area - area).toBeCloseTo(outside, 3);
    expect(hit(4500, 4500)).toBeUndefined();
    expect(hit(4861, 4500)).toBeCloseTo(1250 + (7200 - 4500) * Math.tan((37 * Math.PI) / 180), 2);
    const top = mesh.nodes
      .find((n) => n.key === "L3/wall:ch3")
      ?.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1));
    expect(Math.max(...(top ?? [])) / 1000).toBe(2570 + 2100);
    expect(openings(mesh)).toMatchObject([{ field: "opening(L2)", value: { level: 3, wall: "ch3" } }]);
  });

  const wall = ring(2500, 1500);
  const upper = "roof polygon (2000,500) (3000,500) (3000,2500) (2000,2500) rise down pitch 10 eaves 3400";

  for (const n of [2, 12]) {
    const at = n === 2 ? [2000, 5000] : Array.from({ length: n }, (_, i) => 1000 * (i + 1));
    const cover = n === 2 ? roof : "roof polygon (0,0) (13000,0) (13000,13000) (0,13000) ridge x pitch 10 eaves 2400";
    const full = n === 2 ? whole : 13000 ** 2;
    it(`cuts ${n} notches along one fascia`, () => {
      const { hit, mesh, area } = built(plan(at.map((x, i) => ring(x, 100, `c${i}`)).join("\n"), cover));
      expect(full - area).toBeCloseTo(n * 720 * 410, 3);
      expect(openings(mesh)).toHaveLength(n);
      for (const x of at) {
        expect(hit(x, 10)).toBeUndefined();
        expect(hit(x + 361, 10)).toBeDefined();
      }
    });
    it(`cuts ${n} notches along one continuous verge`, () => {
      const walls = at.map((y, i) => ring(100, y, `c${i}`).replace("height 5000", "height 6000")).join("\n");
      const { hit, mesh, area } = built(plan(walls, cover.replace("ridge x", "rise down")));
      expect(full - area).toBeCloseTo(n * 460 * 620, 3);
      expect(openings(mesh)).toHaveLength(n);
      for (const y of at) {
        expect(hit(10, y)).toBeUndefined();
        expect(hit(10, y + 311)).toBeDefined();
      }
    });
  }

  // The upper face ranges from 3087 to just over 3445 mm across the outside of this wall.
  it.each([2900, 3000, 3400, 3445, 3446])("checks the full roof thickness for a %i mm wall", (z) => {
    const { hit, area, mesh } = built(plan(wall.replace("5000", String(z))));
    if (z === 3446) {
      expect(hit(2500, 1500)).toBeUndefined();
      expect(whole - area).toBeCloseTo(outside, 3);
      expect(openings(mesh)).toHaveLength(1);
    } else {
      expect(hit(2500, 1500)).toBeCloseTo(height(1500), 2);
      expect(area).toBeCloseTo(whole, 3);
      expect(openings(mesh)).toEqual([]);
    }
    if (z === 2900 || z === 3446) expect(closed(mesh)).toEqual([]);
    else
      expect(closed(mesh)).toMatchObject([
        { id: "roof_1", value: { wall: "ch", reason: "top does not clear the entire roof thickness" } },
      ]);
  });

  for (const upperFirst of [false, true]) {
    const covers = (high: string) => (upperFirst ? [high, roof] : [roof, high]).join("\n");
    it(`opens both overlapping roofs with the upper roof written ${upperFirst ? "first" : "last"}`, () => {
      const { area, hit, mesh } = built(plan(wall, covers(upper)));
      expect(whole + 1000 * 2000 - area).toBeCloseTo(2 * outside, 3);
      expect(hit(2500, 1500)).toBeUndefined();
      expect(openings(mesh).map((a) => a.id)).toEqual(["roof_1", "roof_2"]);
    });
    it(`opens only the lower roof with the upper roof written ${upperFirst ? "first" : "last"}`, () => {
      const { area, hit, mesh } = built(plan(wall.replace("5000", "3450"), covers(upper.replace("3400", "4000"))));
      expect(whole + 1000 * 2000 - area).toBeCloseTo(outside, 3);
      expect(hit(2500, 1500)).toBeCloseTo(4000 + 1000 * Math.tan(Math.PI / 18), 2);
      expect(openings(mesh)).toMatchObject([{ id: upperFirst ? "roof_2" : "roof_1" }]);
      expect(closed(mesh)).toEqual([]);
    });
  }

  it.each([1, -1])("follows a row back to the closed stack, in direction %i", (dir) => {
    const stack = (x: number, id: string) =>
      `wall id=${id} partition thickness 120 height 5000 { (${x},1200) (${x + 700},1200) (${x + 700},1800) (${x},1800) close }`;
    const pair = [stack(2600 - dir * 700, "ch"), stack(2600, "twin")].join("\n");
    const three = `${pair}\n${stack(2600 + dir * 700, "last")}`;
    const row = built(plan(three));
    expect(whole - row.area).toBeCloseTo(820 * 720, 3);
    expect(closed(row.mesh).map((a) => a.value)).toEqual(
      ["twin", "last"].map((wall) => ({
        level: 1,
        wall,
        reason: "shared wall leaves no independent loop",
      })),
    );
    // The 580 × 480 inside is larger than the remaining masonry.
    // Test a room to the centreline and one lying between the two faces.
    for (const room of ["at (2600,1200) size 700x600", "at (2650,1240) size 600x520"]) {
      for (const walls of [pair, three]) {
        const cabin = built(plan(`${walls}\nroom id=cabin ${room} label "Cabin" uses storage`));
        expect(closed(cabin.mesh)).toEqual([]);
        expect(whole - cabin.area).toBeCloseTo(820 * 720, 3);
      }
    }
  });

  it("reuses a neighbour's bounds without changing the scan charges", () => {
    const source = `wall id=apart partition thickness 100 height 3500 { (6000,1000) (6000,3000) }
      ${ring(2000, 1500, "first")}
      ${ring(2600, 1500, "next")}`;
    const lv = built(plan(source)).scene.levels[0]!;
    const next = lv.walls.find((w) => w.id === "next")!;
    const piece = lv.walls.find((w) => w.id === "apart")!.footprint[0]!;
    let reads = 0;
    piece.outer = new Proxy(piece.outer, {
      get(points, key, receiver) {
        if (key === "0") reads++;
        return Reflect.get(points, key, receiver);
      },
    });
    const charges: number[] = [];
    const meter = { charge: (n: number) => charges.push(n) > 0 };
    expect(sharedStack(next, lv, meter)?.on).toBe("first");
    // The later house contact check has its own cache. Only the initial scan concerns this neighbour.
    const scan = [1 + lv.walls.length, next.footprint[0]!.outer.length, piece.outer.length];
    expect(charges.slice(0, scan.length)).toEqual(scan);
    charges.length = 0;
    expect(reads).toBe(1);
    expect(sharedStack(next, lv, meter)?.on).toBe("first");
    expect(charges.slice(0, scan.length)).toEqual(scan);
    expect(reads).toBe(1);
    expect(sharedStack(next, lv, { ...meter })?.on).toBe("first");
    expect(reads).toBe(2);
  });

  it("reserves each neighbour scan and its edge pairs before walking the row", () => {
    const source = [2000, 2600, 3200].map((x, i) => ring(x, 1500, `stack${i}`)).join("\n");
    const lv = built(plan(source)).scene.levels[0]!;
    const last = lv.walls.find((w) => w.id === "stack2")!;
    const costs: number[] = [];
    const charge = (n: number) => {
      costs.push(n);
      return true;
    };
    expect(sharedStack(last, lv, { charge })?.on).toBe("stack1");
    const scan = 1 + lv.walls.length;
    expect(costs[0]).toBe(scan);
    expect(costs.filter((n) => n === scan).length).toBeGreaterThanOrEqual(2);
    const edgePair =
      (last.footprint[0]!.outer.length + lv.walls.find((w) => w.id === "stack1")!.footprint[0]!.outer.length) ** 2;
    expect(costs).toContain(edgePair);
    const denied = vi.fn((n: number) => n !== edgePair);
    expect(sharedStack(last, lv, { charge: denied })).toBeUndefined();
    expect(denied).toHaveBeenLastCalledWith(edgePair);
  });

  it("accepts exactly two crossings per opening edge and rejects the next grid", () => {
    const slab = rectPolygon([-20000, -20000, 120000, 120000]);
    const grid = (n: number) =>
      Array.from({ length: n }, (_, i) => {
        const x = 5000 + i * 10000;
        return [rectPolygon([x, 0, x + 5000, 100000]), rectPolygon([0, x, 100000, x + 5000])];
      }).flat();
    // 4n² proper crossings, 8n cutter edges. The unrestricted cut
    // proves that the fifth row fails solely because of the guard.
    expect(cutUnder(slab, grid(4), "roof-opening")?.clear).toHaveLength(10);
    expect(cutUnder(slab, grid(5), "roof")?.clear).toHaveLength(17);
    expect(cutUnder(slab, grid(5), "roof-opening")).toBeNull();
  });

  const through = (opening: string, cover = roof, height = 7000) => `plan "Through" {
    units mm
    level 0 "Down" height 2600 {
      ${shell}
      ${ring(2500, 1450).replace("5000", String(height))}
    }
    level 1 "Up" height 2600 {
      ${shell.replace("house", "upper")}
      ${opening}
      ${cover}
    }
  }`;
  const gap = "void id=v at (2000,1000) size 1000x1000";
  for (const [name, cover] of [
    ["gable", roof],
    ["mono", roof.replace("ridge x", "rise down")],
    ["flat", roof.split(" ridge")[0]!],
  ] as const)
    it(`opens the upper ${name} roof for the lower flue only through a complete void`, () => {
      for (const opening of [gap, "void id=v at (2140,1140) size 720x620"]) {
        const { mesh, hit, area } = built(through(opening, cover));
        expect(whole - area).toBeCloseTo(outside, 3);
        expect(hit(2500, 1450)).toBeUndefined();
        expect(openings(mesh)).toMatchObject([{ field: "opening(L1)", value: { level: 0, wall: "ch" } }]);
      }
      for (const opening of ["", "void id=v at (2141,1140) size 720x620"]) {
        const { mesh, area } = built(through(opening, cover));
        expect(area).toBeCloseTo(whole, 3);
        expect(openings(mesh)).toEqual([]);
      }
    });

  for (const [name, cover, id] of [
    ["gable", roof, "roof_1"],
    ["flat", roof.split(" ridge")[0]!, "roof_1"],
    ["assumed flat", "", "roof"],
  ] as const)
    it(`says why each other stack from below leaves the ${name} roof above it closed (RM9.502)`, () => {
      const NO_VOID = "it does not come up through a void of the storey above";
      const why = (source: string) => {
        const { mesh } = built(source);
        expect(mesh.assumptions.filter((a) => a.rule === "roof-chimney-cut-unresolved")).toEqual([]);
        return closed(mesh).map((a) => [a.id, a.field, a.value]);
      };
      const row = (wall: string, reason: string, level = 1) => [[id, `opening(L${level})`, { level: 0, wall, reason }]];
      // The second of two flues in one void. The first opens the roof as it does alone.
      const twin = ring(3100, 1450, "twin").replace("5000", "7000");
      const wide = "void id=v at (2000,1000) size 1700x1000";
      const two = through(wide, cover).replace(/(wall id=ch .*)/, `$1\n${twin}`);
      expect(why(two)).toEqual(row("twin", "shared wall leaves no independent loop"));
      expect(openings(built(two).mesh)).toMatchObject([{ value: { level: 0, wall: "ch" } }]);
      expect(why(through(gap, cover).replace("ch partition", "ch exterior"))).toEqual(row("ch", "exterior wall"));
      // 1 mm and 100 mm of the ring stand under the slab, and the rest goes up. With no void none of it does.
      for (const x of [2141, 2240])
        expect(why(through(`void id=v at (${x},1140) size 720x620`, cover)), String(x)).toEqual(row("ch", NO_VOID));
      expect(why(through("", cover))).toEqual([]);
      expect(why(through(gap, cover))).toEqual([]);

      const up = (height: number) =>
        through(gap, "", height).replace(
          /\}\s*\}$/,
          `}
          level 2 "Top" height 2600 {
            ${shell.replace("house", "top")}
            void id=u at (2000,1000) size 1000x1000
            ${cover}
          }
        }`,
        );
      expect(why(up(10_000))).toEqual(row("ch", "it starts more than one storey below this roof", 2));
      // It ends in the room under that roof.
      expect(why(up(6000))).toEqual([]);
    });

  it("a stack beside the upper storey is told where it stands through the eaves, and only there (RM9.502)", () => {
    // Its east outer face is on the upper wall's west face, then 1 mm outside the roof.
    const beside = (x: number) =>
      through("", roof).replace(ring(2500, 1450).replace("5000", "7000"), ring(x, 3000).replace("5000", "7000"));
    expect(closed(built(beside(140)).mesh)).toMatchObject([{ value: { wall: "ch" } }]);
    expect(closed(built(beside(-361)).mesh)).toEqual([]);
  });

  it("measures the full upper roof thickness from the upper floor", () => {
    const limit = 2600 + height(1760);
    const short = built(through(gap, roof, Math.floor(limit)));
    expect(short.area).toBeCloseTo(whole, 3);
    expect(closed(short.mesh)).toMatchObject([
      { value: { level: 0, wall: "ch", reason: "top does not clear the entire roof thickness" } },
    ]);
    expect(openings(built(through(gap, roof, Math.ceil(limit))).mesh)).toHaveLength(1);
  });

  it("leaves the chimney allowance available after 360 distant low partitions", () => {
    const low = Array.from({ length: 360 }, (_, i) => {
      const x = 3400 + 190 * (i % 20);
      const y = 900 + 240 * Math.floor(i / 20);
      return `wall id=p${i} partition thickness 60 height 1100 { (${x},${y}) (${x},${y + 100}) }`;
    });
    const { mesh, area, hit } = built(plan([...low, ring(2300, 1500)].join("\n")));
    expect(whole - area).toBeCloseTo(outside, 3);
    expect(hit(2300, 1500)).toBeUndefined();
    expect(openings(mesh)).toMatchObject([{ value: { wall: "ch" } }]);
    expect(closed(mesh)).toEqual([]);
  }, 60_000);

  const pair = `${ring(2300, 1500)}\n${ring(2900, 1500, "twin")}`;
  const flatPair = "roof polygon (1700,1000) (3500,1000) (3500,2000) (1700,2000)";

  for (const [name, cover] of [
    ["pitched", roof],
    ["flat", flatPair],
  ] as const) {
    it(`keeps both exterior flues closed under a ${name} roof at its own height`, () => {
      const { mesh, hit } = built(plan(pair.replaceAll("partition", "exterior"), cover));
      expect(openings(mesh)).toEqual([]);
      expect(closed(mesh)).toMatchObject([
        { value: { wall: "ch", reason: "exterior wall" } },
        { value: { wall: "twin", reason: "shared wall leaves no independent loop" } },
      ]);
      expect(hit(1800, 1500)).toBeCloseTo(name === "flat" ? 2700 + 150 : height(1500), 2);
      if (name === "flat")
        expect(mesh.assumptions.filter((a) => a.rule === "roof-flat-height")).toMatchObject([
          { value: { bottom: 2700, from: "storey height" } },
        ]);
    });

    it(`names the refused room check for the second flue under a ${name} roof`, () => {
      const { scene } = built(plan(`${pair}\nroom id=h at (3400,3400) size 1200x1200`, cover));
      // The room alone costs more than the 8M edge-pair allowance.
      scene.levels[0]!.floors[0]!.polygon.outer = Array.from({ length: 3000 }, (_, i) => {
        const a = (i * 2 * Math.PI) / 3000;
        return [Math.round(4000000 + 600000 * Math.cos(a)), Math.round(4000000 + 600000 * Math.sin(a))];
      });
      const mesh = buildMesh(scene);
      expect(checkShells(mesh).failures).toEqual([]);
      expect(openings(mesh)).toEqual([]);
      expect(closed(mesh)).toContainEqual(
        expect.objectContaining({
          value: expect.objectContaining({ wall: "twin", reason: "room check exceeds geometry budget" }),
        }),
      );
    });
  }
  it("does not count the building shell as an exterior flue", () => {
    const source = plan(ring(7700, 1500)).replace("thickness 200 {", "thickness 200 height 5000 {");
    const { mesh, area } = built(source);
    // The flue on it opens the roof (ruling RM-D438). The shell, which goes as high, opens none.
    // Its outside goes on past the roof's edge at 8000.
    expect(whole - area).toBeCloseTo((8000 - 7340) * 620, 3);
    expect(openings(mesh)).toMatchObject([{ value: { wall: "ch" } }]);
    expect(closed(mesh)).toEqual([]);
    expect(goesThrough(mesh)).toEqual(["house"]);
  });

  describe("a chimney on a house wall (RM9.321)", () => {
    const box = (x0: number, y0: number, x1: number, y1: number, id = "ch", height = 5000) =>
      `wall id=${id} partition thickness 120 height ${height} { (${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1}) close }`;
    const card = box(7400, 1200, 7900, 1800);
    const flat = roof.split(" ridge")[0]!;

    it("opens the roof along its whole outside, over the gable too", () => {
      const { area, hit, mesh } = built(plan(card));
      // Outside faces x 7340 to 7960, y 1140 to 1860. The gable goes from 7300 to 7500.
      expect(whole - area).toBeCloseTo(620 * 720, 3);
      for (const x of [7341, 7450, 7650, 7959]) expect(hit(x, 1500), String(x)).toBeUndefined();
      for (const [x, y] of [
        [7339, 1500],
        [7961, 1500],
        [7650, 1139],
        [7650, 1861],
      ] as const)
        expect(hit(x, y)).toBeCloseTo(height(y), 2);
      expect(openings(mesh)).toMatchObject([{ id: "roof_1", field: "opening(L1)", value: { level: 1, wall: "ch" } }]);
      expect(closed(mesh)).toEqual([]);
      expect(goesThrough(mesh)).toEqual([]);
    });

    it.each([
      // The house wall owns the side of each. Its centreline is 7400, whatever the chimney's own line is.
      ["1 mm out", box(7401, 1200, 7900, 1800), 620 * 720],
      ["inside the house", box(6900, 1200, 7400, 1800), 620 * 720],
      // Its brick shows on both sides of the gable, so the outline is the one drawn.
      ["50 mm in", box(7350, 1200, 7900, 1800), 670 * 720],
      ["half on either side", box(7100, 1200, 7700, 1800), 720 * 720],
      ["on the west gable", box(100, 1200, 600, 1800), 620 * 720],
      // The eaves wall's centreline is y 600.
      ["on the eaves wall", box(3000, 200, 3600, 600), 720 * 520],
      // Free of the wall by 1 mm, it is a chimney of its own.
      ["1 mm off", box(7561, 1200, 7900, 1800), 459 * 720],
    ])("opens it for one %s", (_, wall, hole) => {
      for (const cover of [roof, roof.replace("ridge x", "rise down"), flat]) {
        const { area, mesh } = built(plan(wall, cover));
        expect(whole - area, cover).toBeCloseTo(hole, 3);
        expect(openings(mesh)).toHaveLength(1);
      }
    });

    it("opens it on a house turned by a 3-4-5 angle, whose corners round to the micrometre", () => {
      const turned = (mirror: boolean) =>
        plan(card).replace(/\((\d+),(\d+)\)/g, (_, a, b) => {
          const [x, y] = [Number(a), Number(b)];
          const [u, v] = [0.8 * x - 0.6 * y, 0.6 * x + 0.8 * y];
          return `(${(mirror ? -u : u).toFixed(3)},${v.toFixed(3)})`;
        });
      for (const mirror of [false, true]) {
        const src = turned(mirror).replace(/ ridge x.*/, "");
        const { area, mesh } = built(src);
        expect(whole - area).toBeCloseTo(620 * 720, 0);
        expect(openings(mesh)).toHaveLength(1);
      }
    });

    it("keeps the roof whole, and says it goes through, where it ends inside the roof", () => {
      // The roof's top over it is 3473.89 at y 1860.
      for (const [z, open] of [
        [3000, false],
        [3473, false],
        [3474, true],
      ] as const) {
        const { area, mesh } = built(plan(card.replace("5000", String(z))));
        expect(whole - area, String(z)).toBeCloseTo(open ? 620 * 720 : 0, 3);
        expect(goesThrough(mesh)).toEqual(open ? [] : ["ch"]);
        expect(closed(mesh)).toMatchObject(
          open ? [] : [{ value: { wall: "ch", reason: "top does not clear the entire roof thickness" } }],
        );
      }
      const low = built(plan(card.replace("5000", "2500")));
      expect([goesThrough(low.mesh), closed(low.mesh)]).toEqual([[], []]);
    });

    it("opens it for the first of several flues in a row, and names the side the others lack", () => {
      const along = [card, box(7400, 1800, 7900, 2400, "twin"), box(7400, 2400, 7900, 3000, "last")];
      const behind = [box(7400, 1200, 7640, 1800), box(7640, 1200, 7880, 1800, "twin")];
      const apart = [card, box(7400, 3300, 7900, 3900, "twin")];
      for (const cover of [roof, flat])
        for (const [walls, hole, shut] of [
          [along.slice(0, 2), 620 * 720, ["twin"]],
          [along, 620 * 720, ["twin", "last"]],
          [behind, 360 * 720, ["twin"]],
          [apart, 2 * 620 * 720, []],
        ] as const) {
          const { area, mesh } = built(plan(walls.join("\n"), cover));
          // A flat slab also stops at the faces of a wall that goes through it.
          if (cover === roof) expect(whole - area).toBeCloseTo(hole, 3);
          expect(openings(mesh)).toHaveLength(walls.length - shut.length);
          expect(closed(mesh).map((a) => a.value)).toEqual(
            shut.map((wall) => ({ level: 1, wall, reason: "shared wall leaves no independent loop" })),
          );
          expect(goesThrough(mesh)).toEqual(shut);
        }
    });

    it.each([
      ["a room in it", `${card}\nroom id=r at (7400,1200) size 500x600 label "Store" uses storage`],
      ["a door in it", `${card}\ndoor id=d on ch at 250 width 200`],
      ["an opening into it from the house", `${card}\nopening id=d on house at 7700 width 300`],
      ["no height of its own", card.replace("height 5000", "")],
      ["an exterior wall", card.replace("partition", "exterior")],
      ["a side left open", card.replace(" close", "").replace("(7400,1800)", "(7600,1800)")],
      ["a straight wall", "wall id=ch partition thickness 120 height 5000 { (7400,1200) (7900,1200) }"],
    ])("leaves the roof whole over a ring with %s", (_, walls) => {
      const { area, mesh } = built(plan(walls));
      expect(area).toBeCloseTo(whole, 3);
      expect(openings(mesh)).toEqual([]);
      expect(closed(mesh)).toEqual([]);
    });

    it("keeps the row of one that goes through where the roof cannot be cut", () => {
      const fault = vi.spyOn(RoofCuts.prototype, "split").mockReturnValue(null);
      try {
        for (const cover of [roof, flat]) {
          const { mesh, area } = built(plan(card, cover));
          expect(area).toBeCloseTo(whole, 3);
          expect(openings(mesh)).toEqual([]);
          expect(goesThrough(mesh)).toEqual(["ch"]);
          expect(mesh.assumptions.some((a) => a.rule === "roof-chimney-cut-unresolved")).toBe(true);
        }
      } finally {
        fault.mockRestore();
      }
    });

    it("takes one up to 1200 mm wide for a chimney, and a wider ring for the annexe it is", () => {
      // The outside is 120 more than the lines, 1800 mm along the other way.
      for (const [width, open] of [
        [1080, true],
        [1081, false],
      ] as const)
        for (const cover of [roof, flat]) {
          const { area, mesh } = built(plan(box(7400, 1200, 8900, 1200 + width), cover));
          if (cover === roof) expect(whole - area).toBeCloseTo(open ? (8000 - 7340) * 1200 : 0, 3);
          expect(openings(mesh)).toHaveLength(open ? 1 : 0);
          expect(closed(mesh)).toEqual([]);
          const rows = mesh.assumptions.filter((a) => a.rule === "wall-through-roof");
          expect(rows).toMatchObject(
            open ? [] : [{ id: "ch", value: { no_chimney: "built on a house wall and more than 1200 mm wide" } }],
          );
        }
      // A narrow flue beside an annexe says why it opens none, whether the house or its own brick closes the annexe.
      for (const x0 of [7400, 7500]) {
        const { mesh } = built(plan(`${box(x0, 1200, 9400, 3800, "porch")}\n${box(x0, 3800, x0 + 500, 4400)}`));
        expect(openings(mesh)).toEqual([]);
        expect(closed(mesh)).toMatchObject([
          { value: { wall: "ch", reason: "shared wall leaves no independent loop" } },
        ]);
      }
      // Free of the house it is a chimney at any size.
      expect(openings(built(plan(box(2000, 1200, 4000, 3000))).mesh)).toHaveLength(1);
    });

    it("opens it in a corner of the house, and where two house walls meet behind it", () => {
      const halves = (y: number) =>
        `wall id=h1 exterior thickness 200 { (7400,${y}) (7400,600) (600,600) (600,5400) }
         wall id=h2 exterior thickness 200 { (600,5400) (7400,5400) (7400,${y}) }`;
      for (const cover of [roof, flat]) {
        const corner = built(plan(box(600, 600, 1200, 1100), cover));
        expect(whole - corner.area).toBeCloseTo(720 * 620, 3);
        // The joint is behind the flue, then behind the brick of one side.
        for (const y of [1500, 1800]) {
          const met = built(plan(card, cover).replace(shell, halves(y)));
          expect(whole - met.area, String(y)).toBeCloseTo(620 * 720, 3);
          expect([openings(met.mesh).length, goesThrough(met.mesh)]).toEqual([1, []]);
        }
        expect([openings(corner.mesh).length, goesThrough(corner.mesh)]).toEqual([1, []]);
      }
    });

    /** The plan under a flat roof, turned. */
    const turnedFlat = (walls: string, deg: number) => {
      const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      return plan(walls, flat).replace(/\((\d+),(\d+)\)/g, (_, a, b) => {
        const [x, y] = [Number(a), Number(b)];
        return `(${(c * x - s * y).toFixed(4)},${(s * x + c * y).toFixed(4)})`;
      });
    };

    it.each([
      ["50 mm in", box(7350, 1200, 7900, 1800), 670 * 720],
      ["half on either side", box(7100, 1200, 7700, 1800), 720 * 720],
      ["in a corner", box(600, 600, 1200, 1100), 720 * 620],
    ])("opens it for one %s of a house turned by 30°", (_, wall, hole) => {
      const { area, mesh } = built(turnedFlat(wall, 30));
      // Every corner is rounded to the micrometre, on an outline of 28 m.
      expect(Math.abs(whole - area - hole)).toBeLessThan(28);
      expect(openings(mesh)).toHaveLength(1);
    });

    it("takes no window beside it for one into it", () => {
      // The brick is from 1140 to 1860 and the flue from 1260 to 1740. The window is 800 wide.
      const window = (from: number) => `${card}\nwindow id=w at (7400,${from + 400}) width 800`;
      for (const [from, open] of [
        [1739, false],
        [1740, true],
        [1860, true],
        [1861, true],
        [2060, true],
      ] as const) {
        const { area, mesh } = built(plan(window(from)));
        expect(whole - area, String(from)).toBeCloseTo(open ? 620 * 720 : 0, 3);
        expect(goesThrough(mesh)).toEqual(open ? [] : ["ch"]);
      }
      // Turned, the boxes round the two overlap. A window straight across the house is not behind it either.
      for (const deg of [36.8698976, 30]) expect(openings(built(turnedFlat(window(2060), deg)).mesh)).toHaveLength(1);
      expect(openings(built(plan(`${card}\nwindow id=w at (600,1500) width 800`)).mesh)).toHaveLength(1);
    });

    it("gives the reason where a room with very many corners uses up the allowance", () => {
      const corner = (_: unknown, i: number) => {
        const a = (2 * Math.PI * i) / 3000;
        return `(${(3000 + 1500 * Math.cos(a)).toFixed(3)},${(3000 + 1500 * Math.sin(a)).toFixed(3)})`;
      };
      const room = `room id=r polygon ${Array.from({ length: 3000 }, corner).join(" ")} label "R"`;
      const { mesh, area } = built(plan(`${card}\n${room}`));
      expect(area).toBeCloseTo(whole, 3);
      expect(closed(mesh)).toMatchObject([{ value: { wall: "ch", reason: "room check exceeds geometry budget" } }]);
      const low = plan(`${card}\n${room}`, "").replace("thickness 200 {", "thickness 200 height 2200 {");
      expect(built(low).mesh.assumptions.filter((a) => a.rule === "roof-flat-height")).toMatchObject([
        { value: { bottom: 2700, unresolved: "whether ch is a chimney: past the geometry budget" } },
      ]);
    }, 30_000);

    it("pays for each of a long row once, and leaves the other chimneys theirs", () => {
      const flues = Array.from({ length: 120 }, (_, i) => box(600 + 400 * i, 0, 1000 + 400 * i, 500, `c${i}`));
      const source = `plan "Row" { units mm height 2700
        wall id=house exterior thickness 200 { (0,500) (50000,500) (50000,6000) (0,6000) close }
        ${flues.join("\n")}
        ${ring(2500, 2500, "free")}
        roof polygon (0,0) (50000,0) (50000,6300) (0,6300) ridge x pitch 30 eaves 2400
      }`;
      const { mesh, scene } = built(source);
      expect(openings(mesh).map((a) => (a.value as { wall: string }).wall)).toEqual(["c0", "free"]);
      expect(closed(mesh)).toHaveLength(119);
      const lv = scene.levels[0]!;
      const paid = (last: number): number => {
        let n = 0;
        const meter = {
          charge: (c: number) => {
            n += c;
            return true;
          },
        };
        for (const w of lv.walls.filter((w) => Number(w.id.slice(1)) < last)) houseStack(w, lv, meter);
        return n;
      };
      // Every flue scans the walls, and none walks back over the row.
      expect(paid(120) / paid(60)).toBeLessThan(2.2);
    }, 30_000);

    it("asks nothing more of a straight wall, and a face at a time of the house", () => {
      const { scene } = built(
        plan(
          `${card}\nwall id=s partition thickness 100 height 1100 { (3000,700) (3000,2000) }\nroom id=r at (600,600) size 6800x4800 label "R"`,
        ),
      );
      const lv = scene.levels[0]!;
      const paid = (id: string) => {
        let n = 0;
        const charge = (c: number) => {
          n += c;
          return true;
        };
        const found = houseStack(lv.walls.find((w) => w.id === id)!, lv, { charge });
        return { n, found };
      };
      expect(paid("s")).toEqual({ n: 1, found: undefined });
      const all = paid("ch");
      expect(all.found).toMatchObject({ house: "house" });
      // Refused before its outline is known it is no chimney rather than half of one, and after that the reason is given.
      const refused: unknown[] = [];
      for (let k = 0; k < all.n; k++) {
        let left = k;
        const charge = (c: number) => {
          left -= c;
          return left >= 0;
        };
        const found = houseStack(lv.walls.find((w) => w.id === "ch")!, lv, { charge });
        if (found) refused.push(found.reason);
        else expect(refused, String(k)).toEqual([]);
      }
      expect(new Set(refused)).toEqual(new Set(["room check exceeds geometry budget"]));
    });
  });

  it("explains the second flue closed by a shared side", () => {
    const { hit, mesh, area } = built(plan(`${ring(2300, 1500)}\n${ring(2900, 1500, "twin")}`));
    expect(whole - area).toBeCloseTo(outside, 3);
    expect(hit(2300, 1500)).toBeUndefined();
    expect(hit(2900, 1500)).toBeCloseTo(height(1500), 2);
    expect(closed(mesh)).toMatchObject([{ value: { wall: "twin", reason: "shared wall leaves no independent loop" } }]);
  });

  it("explains a free-standing exterior ring inside the shell", () => {
    const { mesh, area } = built(plan(wall.replace("partition", "exterior")));
    expect(area).toBeCloseTo(whole, 3);
    expect(closed(mesh)).toMatchObject([{ value: { wall: "ch", reason: "exterior wall" } }]);
  });

  it("discards every tentative slab and board when a later split fails", () => {
    const source = plan(ring(2500, 100), `${roof}\n${upper}`);
    const control = built(source.replace("height 5000", "height 1800"));
    const roofs = (m: Mesh3D) => m.nodes.filter((n) => n.kind === "roof");
    const split = RoofCuts.prototype.split;
    const fault = vi
      .spyOn(RoofCuts.prototype, "split")
      .mockImplementationOnce(function (this: RoofCuts, poly, rings) {
        return split.call(this, poly, rings);
      })
      .mockReturnValueOnce(null);
    try {
      const { mesh } = built(source);
      expect(roofs(mesh)).toEqual(roofs(control.mesh));
      expect(openings(mesh)).toEqual([]);
      expect(mesh.assumptions.filter((a) => a.rule === "roof-chimney-cut-unresolved")).toMatchObject([
        { id: "roof_1", value: { wall: "ch" } },
      ]);
    } finally {
      fault.mockRestore();
    }
  });

  it("can open an ordinary roof after refusing an oversized split", () => {
    const { scene, mesh } = built(plan(wall));
    const level = scene.levels[0]!;
    const r = level.roofs[0]!;
    const hole = { outer: level.walls.find((w) => w.id === "ch")!.footprint[0]!.outer };
    const cuts = new RoofCuts();
    expect(roofParts(r, 0, cuts, Array(1000).fill(hole)).failed).toBe(true);
    const next = roofParts(r, 0, cuts, [hole]);
    expect(next.failed).toBe(false);
    for (const part of next.parts)
      expect(part.shells).toEqual(mesh.nodes.find((n) => n.kind === "roof" && n.part === part.part)?.shells);
  });

  it.each([
    ["room inside the ring", plan(`${wall}\nroom id=inside at (2200,1250) size 600x500 label "Cabin" uses storage`)],
    ["door in the ring", plan(`${wall}\ndoor id=d on ch at 300 width 300`)],
    [
      "partition surrounding the roof",
      plan("wall id=p partition thickness 200 height 5000 { (0,0) (8000,0) (8000,6000) (0,6000) close }"),
    ],
    ["open wall", plan(wall.replace(" close", ""))],
    ["unwritten height", plan(wall.replace("height 5000", ""))],
    ["below the roof", plan(wall.replace("5000", "1800"))],
    ["exterior walls standing above the eaves", plan("").replace("thickness 200", "thickness 200 height 5000")],
    [
      "parapet surrounding the roof",
      plan("").replace(
        shell,
        "wall id=parapet exterior thickness 200 height 5000 { (0,0) (8000,0) (8000,6000) (0,6000) close }",
      ),
    ],
  ])("leaves the full roof over %s", (_, source) => {
    const { area, hit, mesh } = built(source);
    expect(area).toBeCloseTo(whole, 3);
    expect(hit(2500, 1500)).toBeCloseTo(height(1500), 2);
    expect(openings(mesh)).toEqual([]);
    expect(closed(mesh)).toEqual([]);
  });
});
