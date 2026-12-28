/** Kitchen runs on partly named or derived walls (ADR 0025 §5). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { codesOf } from "../src/finish.js";
import { furnishCheckBound, furnishStage } from "../src/furnish.js";
import { checkedKitchen } from "./helpers/finish-kitchen.js";

const kitchen = (w: number, walls: string, h = 1800) => `plan "Run" {
  units mm
  room id=k at (0,0) size ${w}x${h} label "" uses kitchen
  ${walls}
}
`;
const wall = (a: number, b: number, t = 100, y = 0) => `wall partition thickness ${t} { (${a},${y}) (${b},${y}) }`;

describe("the backing is measured across each piece", () => {
  it("keeps the original sink anchor when the offset walls cannot back an edge (LOST-110)", async () => {
    const src = `plan "h" {
  units mm
  room id=k at (0,0) size 3174x4200 uses kitchen
  wall id=w0 partition thickness 150 { (1250,-75) (-75,-75) }
  wall id=w1 partition thickness 100 { (1250,-50) (3000,-50) }
  wall exterior thickness 150 { (3174,-75) (3000,-75) }
  wall partition thickness 100 { (3174,4250) (-50,4250) }
  wall partition thickness 100 { (-50,-50) (-50,3066) }
  wall partition thickness 100 { (-50,3066) (-50,4200) }
}`;
    const r = await checkedKitchen(src);
    expect(r.changes.map((c) => c.text)).toEqual([
      "furniture kitchen_sink in k anchor top-left flush size 600x800 rotate 270",
      "furniture counter against wall w1 offset 300 side left in k",
      "furniture stove against wall w1 offset 900 side left in k",
      "furniture counter against wall w1 offset 1400 side left size 400x600 in k",
    ]);
    expect(r.unresolved).toEqual([]);
    expect(codesOf(r.source, {}, new Map()).codes.has("W_HOB_NO_LANDING")).toBe(false);
  });

  it("keeps both hob landings even when edge candidates exhaust the budget (HOBWORSE-1110)", async () => {
    const src = `plan "h" {
  units mm
  room id=k at (0,0) size 5800x2000 uses kitchen living
  wall id=w0 partition thickness 100 { (0,0) (5400,0) }
  wall partition thickness 100 { (5400,0) (5800,0) }
  wall partition thickness 100 { (5800,0) (5800,784) }
  wall exterior thickness 100 { (5800,784) (5800,974) }
  wall partition thickness 100 { (2100,2000) (0,2000) }
  wall exterior thickness 100 { (2100,2000) (3500,2000) }
  wall id=w1 partition thickness 100 { (5800,2000) (3500,2000) }
}`;
    const r = await checkedKitchen(src);
    expect(r.changes.map((c) => c.text)).toEqual([
      "furniture counter against wall w0 offset 300 side left in k",
      "furniture stove against wall w0 offset 900 side left in k",
      "furniture counter against wall w0 offset 1500 side left in k",
      "furniture kitchen_sink against wall w0 offset 5000 side left in k",
      "furniture fridge against wall w0 offset 4300 side left in k",
      "furniture sofa in k anchor top flush size 2000x900 rotate 0",
    ]);
    expect(r.unresolved).toEqual([]);
    expect(codesOf(r.source, {}, new Map()).codes.has("W_HOB_NO_LANDING")).toBe(false);
  });

  it("keeps the sofa at equal kitchen capacity (flip-1081)", async () => {
    const src = `plan "h" {
  units mm
  room id=k at (0,0) size 2100x3530 uses kitchen living
  wall partition thickness 100 { (0,0) (2100,0) }
  wall exterior thickness 300 { (0,0) (0,300) }
  wall id=w0 partition thickness 300 { (0,300) (0,2550) }
  wall partition thickness 100 { (0,3530) (0,2550) }
  wall id=w1 partition thickness 150 { (2100,3530) (1800,3530) }
  wall partition thickness 150 { (950,3530) (1800,3530) }
  wall exterior thickness 150 { (950,3530) (0,3530) }
  wall partition thickness 100 { (2100,0) (2100,770) }
  wall partition thickness 100 { (2100,3200) (2100,770) }
  wall id=w2 exterior thickness 100 { (2100,3530) (2100,3200) }
}`;
    const r = await checkedKitchen(src);
    const words = r.changes.map((c) => c.text.split(" ")[1]);
    expect(words).toContain("sofa");
    expect(words).toContain("kitchen_sink");
    expect(words).toContain("stove");
    expect(words.filter((word) => word === "counter")).toHaveLength(2);
    expect(words).toContain("fridge");
    expect(codesOf(r.source, {}, new Map()).codes.has("W_HOB_NO_LANDING")).toBe(false);
  });

  it("keeps the dining table at equal kitchen capacity (on-3135)", async () => {
    const src = `plan "h" {
  units mm
  room id=k at (0,0) size 3700x4587 uses kitchen dining
  wall id=w0 partition thickness 150 { (0,0) (3500,0) }
  wall partition thickness 150 { (3700,0) (3500,0) }
  wall partition thickness 150 { (3700,4587) (3700,0) }
  wall exterior thickness 150 { (1250,4587) (0,4587) }
  wall exterior thickness 150 { (1250,4587) (2720,4587) }
  wall exterior thickness 150 { (2720,4587) (3700,4587) }
  wall exterior thickness 300 status demolish { (0,0) (0,2330) }
  wall partition thickness 150 { (0,2330) (0,4587) }
}`;
    const r = await checkedKitchen(src);
    const words = r.changes.map((c) => c.text.split(" ")[1]);
    expect(words).toContain("dining_table");
    expect(words).toContain("kitchen_sink");
    expect(words).toContain("stove");
    expect(words.filter((word) => word === "counter")).toHaveLength(2);
    expect(words).toContain("fridge");
    expect(codesOf(r.source, {}, new Map()).codes.has("W_HOB_NO_LANDING")).toBe(false);
  });

  it("keeps the dining table beside a placed wall (comp-5176)", async () => {
    const src = `plan "h" {
  units mm
  component c() {
    wall exterior thickness 200 { (2080,0) (2080,2900) }
  }
  room id=k at (0,0) size 2100x3700 uses kitchen living dining
  wall exterior thickness 100 { (300,-20) (2100,-20) }
  wall partition thickness 200 { (2120,2900) (2120,3280) }
  wall exterior thickness 300 { (2100,3700) (2100,3280) }
  wall exterior thickness 150 status demolish { (790,3700) (0,3700) }
  wall partition thickness 200 { (2100,3700) (790,3700) }
  wall id=w0 exterior thickness 200 { (0,1600) (0,0) }
  wall id=w1 exterior thickness 200 { (0,1600) (0,2600) }
  wall partition thickness 100 { (0,2600) (0,3000) }
  wall id=w2 partition thickness 200 { (0,3700) (0,3000) }
  place c() as c1 at (0,0)
}`;
    const r = await checkedKitchen(src);
    const words = r.changes.map((c) => c.text.split(" ")[1]);
    expect(words).toContain("dining_table");
    expect(words).toContain("kitchen_sink");
    expect(words).toContain("stove");
    expect(words.filter((word) => word === "counter")).toHaveLength(2);
    expect(codesOf(r.source, {}, new Map()).codes.has("W_HOB_NO_LANDING")).toBe(false);
  });

  // Keep the sample repeatable. Each seed fixes the room offset, wall directions, ids and seam.
  const sample = (seed: number): string => {
    let state = seed;
    const draw = (n: number): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state % n;
    };
    const width = draw(2301);
    const h = 2100 + draw(2101);
    const shift = seed === 1 ? 0 : seed === 2 ? 250 : draw(251);
    const mode = draw(5);
    const w = (mode < 2 ? 3400 : 1980) + width;
    const seam = 1400 + draw(w - 1700);
    const edge = (a: number, b: number, y: number, id: string): string => {
      const kind = draw(3) === 0 ? "exterior" : "partition";
      const span = draw(3) === 0 ? [b, a] : [a, b];
      return `wall ${id}${kind} thickness 100 { (${span[0]},${y}) (${span[1]},${y}) }`;
    };
    const walls =
      mode === 0
        ? ["walls from rooms exterior 200 partition 100"]
        : [
            edge(0, seam, 0, mode === 1 ? "" : "id=topWall "),
            edge(seam, w, 0, mode === 3 ? "id=endWall " : ""),
            edge(0, w, h, mode === 2 || mode === 3 ? "id=bottomWall " : ""),
          ];
    return `plan "Sample" {
  units mm
  room id=k at (${shift},0) size ${w}x${h} uses kitchen
  ${walls.join("\n  ")}
}`;
  };

  // [seed, kitchen pieces] from 1.81.0 before the edge change. None gained a
  // W_HOB_NO_LANDING. The final five seeds lost a fridge with the edge order.
  // Use one case per seed so every plan gets a full check within the default timeout.
  for (const [seed, previous] of [
    [1, 5],
    [2, 0],
    [3, 5],
    [4, 5],
    [5, 4],
    [6, 0],
    [7, 0],
    [8, 5],
    [9, 5],
    [10, 5],
    [11, 0],
    [12, 0],
    [40, 5],
    [86, 5],
    [206, 5],
    [211, 5],
    [216, 5],
  ] as const)
    it(`preserves kitchen capacity and hob landings across wall forms (seed ${seed})`, async () => {
      const r = await checkedKitchen(sample(seed));
      const words = r.changes.filter((c) => c.room === "k").map((c) => c.text.split(" ")[1]);
      expect(words).toContain("kitchen_sink");
      expect(words).toContain("stove");
      expect(words.length).toBeGreaterThanOrEqual(previous);
      expect(codesOf(r.source, {}, new Map()).codes.has("W_HOB_NO_LANDING")).toBe(false);
    });

  // These are the five placements from the named-wall search before room edges were offered.
  for (const [start, end, y, other] of [
    [0, 3400, -50, "(3400,-50) (4000,-50)"],
    [0, 3400, 50, "(3400,0) (4000,0)"],
    [700, 4000, 50, "(0,0) (700,0)"],
  ] as const)
    it(`keeps a previously furnished kitchen on the named wall from (${start},${y})`, async () => {
      const src = `plan "h" { units mm
 room id=k at (0,0) size 4000x3000 uses kitchen
 wall id=w exterior thickness 100 { (${start},${y}) (${end},${y}) }
 wall exterior thickness 100 { ${other} } }`;
      const r = await checkedKitchen(src);
      expect(r.changes.map((c) => c.text)).toEqual([
        "furniture kitchen_sink against wall w offset 400 side left in k",
        "furniture counter against wall w offset 1100 side left in k",
        "furniture stove against wall w offset 1700 side left in k",
        "furniture counter against wall w offset 2300 side left in k",
        "furniture fridge against wall w offset 2900 side left in k",
      ]);
      expect(r.unresolved).toEqual([]);
    });

  it("retains both hob landings when only the original mixed-wall layout has them", async () => {
    const src = readFileSync("tools/editor-host/example/changes/partitions.arch", "utf8");
    const r = await checkedKitchen(src);
    expect(r.changes.filter((c) => c.room === "b").map((c) => c.text)).toEqual([
      "furniture kitchen_sink against b.right offset 500 in b",
      "furniture counter against wall shell segment 2 offset 5050 side left in b",
      "furniture stove against wall shell segment 2 offset 4450 side left in b",
      "furniture counter against wall shell segment 2 offset 3850 side left in b",
      "furniture fridge against wall shell segment 2 offset 3250 side left in b",
    ]);
    expect(r.unresolved.filter((u) => u.room === "b")).toEqual([]);
    expect(codesOf(r.source, {}, new Map()).codes.has("W_HOB_NO_LANDING")).toBe(false);
  });

  it("joins three reversed collinear segments, even across the first piece", async () => {
    const src = kitchen(3200, [wall(3200, 1500), wall(300, 0), wall(1500, 300)].join("\n  "));
    const r = await checkedKitchen(src);
    expect(r.changes.map((c) => c.text)).toEqual([
      "furniture kitchen_sink against k.top offset 400 in k",
      "furniture counter against k.top offset 1100 in k",
      "furniture stove against k.top offset 1700 in k",
      "furniture counter against k.top offset 2300 in k",
      "furniture fridge against k.top offset 2900 in k",
    ]);
  });

  for (const [name, seam, second] of [
    ["1 mm gap", 800, wall(801, 1800)],
    ["parallel wall 1 mm away", 800, wall(800, 1800, 100, 1)],
    ["missing wall", 900, ""],
    ["demolished wall", 900, "wall partition thickness 100 status demolish { (900,0) (1800,0) }"],
    ["change of thickness across the hob", 900, wall(900, 1800, 200)],
  ] as const)
    it(`rejects a ${name} before the first compile check`, async () => {
      const src = kitchen(1800, wall(0, seam) + "\n  " + second);
      const r = await checkedKitchen(src);
      expect(r.source).toBe(src);
      expect(r.unresolved[0]?.reason).toContain("solid wall of one thickness");
      const calls: string[] = [];
      const check = furnishStage(src, {}, (s) => {
        calls.push(s);
        return { codes: new Map(), errors: false };
      });
      expect(calls).toEqual([src]);
      expect(check.checks).toBe(0);
    });

  it("allows separate thicknesses on opposite sides of the seam, with the correct local face", async () => {
    const r = await checkedKitchen(kitchen(1800, wall(0, 800) + "\n  " + wall(800, 1800, 200)));
    expect(r.changes.map((c) => c.text)).toEqual([
      "furniture kitchen_sink against k.top offset 400 in k",
      "furniture stove against k.top offset 1100 in k",
      "furniture counter against k.top offset 1600 size 400x600 in k",
    ]);
  });

  for (const first of [true, false])
    it(`keeps the named half in wall coordinates, even on a reversed wall (named first: ${first})`, async () => {
      const left = wall(1800, 0);
      const right = wall(3600, 1800);
      const named = (w: string) => w.replace("wall partition", "wall id=m partition");
      const src = kitchen(3600, [first ? named(left) : left, first ? right : named(right)].join("\n  "));
      const r = await checkedKitchen(src);
      expect(r.changes.map((c) => c.text)).toEqual([
        `furniture kitchen_sink against ${first ? "wall m offset 1400 side right" : "k.top offset 400"} in k`,
        `furniture counter against ${first ? "wall m offset 700 side right" : "k.top offset 1100"} in k`,
        "furniture stove against k.top offset 1700 in k",
        `furniture counter against ${first ? "k.top offset 2300" : "wall m offset 1300 side right"} in k`,
        `furniture fridge against ${first ? "k.top offset 2900" : "wall m offset 700 side right"} in k`,
      ]);
    });

  it("takes the 400 mm module at exactly 1800 mm and leaves the whole set out 1 mm below", async () => {
    const exact = await checkedKitchen(kitchen(1800, wall(0, 1800)));
    expect(exact.changes.map((c) => c.text.split(" ")[1])).toEqual(["kitchen_sink", "stove", "counter"]);
    expect(exact.changes[2]?.text).toBe("furniture counter against k.top offset 1600 size 400x600 in k");
    expect(exact.unresolved[0]).toMatchObject({ room: "k", codes: ["W_HOB_NO_LANDING"] });
    const short = await checkedKitchen(kitchen(1799, wall(0, 1799)));
    expect(short.changes).toEqual([]);
    expect(short.unresolved[0]?.reason).toContain("worktop");
  });

  it("butts the sink up to a hob landing when a void blocks the far corner", async () => {
    const r = await checkedKitchen(`plan "Abut" {
  units mm
  room id=k at (0,0) size 3400x2500 uses kitchen
  wall exterior thickness 200 { (0,0) (3400,0) }
  window on k.top at 2000 from start width 1100
  void id=v at (2650,0) size 600x1600
}`);
    expect(r.changes.map((c) => c.text)).toEqual([
      "furniture counter against k.top offset 300 in k",
      "furniture stove against k.top offset 900 in k",
      "furniture counter against k.top offset 1500 in k",
      "furniture kitchen_sink against k.top offset 2200 in k",
    ]);
  });

  it("does not start a second row at a spilled worktop, even with room for a fridge beside it", async () => {
    const src = kitchen(1800, wall(0, 1400) + "\n  " + wall(0, 1200, 100, 3000), 3000);
    const memo = new Map();
    const first = furnishStage(src, {}, (s) => codesOf(s, {}, memo), { upgrade: false });
    expect(first.changes.map((c) => c.text)).toEqual([
      "furniture kitchen_sink against k.top offset 400 in k",
      "furniture stove against k.top offset 1100 in k",
      "furniture counter against k.bottom offset 300 in k",
    ]);
    const r = await checkedKitchen(src);
    expect(r.changes.map((c) => c.text)).toEqual([
      "furniture counter against k.top offset 200 size 400x600 in k",
      "furniture stove against k.top offset 700 in k",
      "furniture counter against k.top offset 1200 size 400x600 in k",
      "furniture kitchen_sink against k.bottom offset 400 in k",
    ]);
  });

  it("spills the worktop to another edge when only the sink and stove fit together", async () => {
    const src = kitchen(1800, wall(0, 1400) + "\n  " + wall(0, 1000, 100, 3000), 3000);
    const memo = new Map();
    const first = furnishStage(src, {}, (s) => codesOf(s, {}, memo), { upgrade: false });
    expect(first.changes.map((c) => c.text)).toEqual([
      "furniture kitchen_sink against k.top offset 400 in k",
      "furniture stove against k.top offset 1100 in k",
      "furniture counter against k.bottom offset 300 in k",
    ]);
    expect((await checkedKitchen(first.source)).changed).toBe(false);
    const landed = await checkedKitchen(src);
    expect(landed.changes.map((c) => c.text)).toEqual([
      "furniture counter against k.top offset 200 size 400x600 in k",
      "furniture stove against k.top offset 700 in k",
      "furniture counter against k.top offset 1200 size 400x600 in k",
      "furniture kitchen_sink against k.bottom offset 400 in k",
    ]);
  });
});

describe("room edges are local to the run and storey", () => {
  it("starts at the polygon's corner, merging a redundant vertex", async () => {
    const src = `plan "L" {
  units mm
  room id=k polygon (0,0) (1800,0) (1800,-1600) (4000,-1600) (6000,-1600) (6000,4600) (0,4600) uses kitchen
  wall partition thickness 100 { (6000,-1600) (1800,-1600) }
}`;
    const r = await checkedKitchen(src);
    expect(r.changes[0]?.text).toBe("furniture kitchen_sink against k.top offset 400 in k");
  });

  it("declines a polygon edge that names two runs", async () => {
    const src = `plan "U" {
  units mm
  room id=k polygon (0,0) (4000,0) (4000,2000) (5000,2000) (5000,0) (9000,0) (9000,4000) (0,4000) uses kitchen
  ${wall(0, 4000)}
  ${wall(5000, 9000)}
}`;
    const r = await checkedKitchen(src);
    expect(r.changes).toEqual([]);
    expect(r.unresolved[0]?.room).toBe("k");
  });

  const twoLevels = (lower = "", upper = "") => `plan "Two" {
  units mm
  level 0 {
    room id=k at (0,0) size 5000x3600 label "厨房" uses kitchen
    walls from rooms exterior 200 partition 100
    door on k.bottom at center width 900 swing into k${lower}
  }
  level 1 {
    room id=k at (0,0) size 3600x5000 label "厨房" uses kitchen
    walls from rooms exterior 300 partition 100
    window on k.left width 1200${upper}
  }
}`;
  // Each first centre is half the wall thickness plus half the 800 mm sink.
  // From there the next centre is 700 mm away, then 600 mm for each neighbour.
  const expected = twoLevels(
    `
    furniture kitchen_sink against k.top offset 500 in k
    furniture counter against k.top offset 1200 in k
    furniture stove against k.top offset 1800 in k
    furniture counter against k.top offset 2400 in k
    furniture fridge against k.top offset 3000 in k`,
    `
    furniture kitchen_sink against k.right offset 550 in k
    furniture counter against k.right offset 1250 in k
    furniture stove against k.right offset 1850 in k
    furniture counter against k.right offset 2450 in k
    furniture fridge against k.right offset 3050 in k`,
  );

  it("writes each repeated room id inside its own level", async () => {
    const r = await checkedKitchen(twoLevels());
    expect(r.source).toBe(expected);
    const [lower, upper] = r.source.split("level 1");
    for (const [level, block, target] of [
      [0, lower, "k.top offset 500"],
      [1, upper, "k.right offset 550"],
    ] as const) {
      const pieces = r.changes.filter((c) => c.level === level);
      expect(pieces).toHaveLength(5);
      expect(pieces[0]?.text).toBe(`furniture kitchen_sink against ${target} in k`);
      for (const c of pieces) expect(block).toContain(`    ${c.text}\n`);
    }
  });

  it("writes the same two complete runs within the compile bound", () => {
    const memo = new Map();
    const stage = furnishStage(twoLevels(), {}, (s) => codesOf(s, {}, memo));
    expect(stage.rooms).toBe(2);
    expect(stage.checks).toBeLessThanOrEqual(furnishCheckBound(2));
    expect(stage.source).toBe(expected);
  });
});
