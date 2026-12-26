/** `toDxf` files the walls from the join `compile()` made: no second split; the same bytes as joining again; a changed Scene is joined again; what is kept is bounded. */

import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { clearCache, compile, type Scene, toDxf } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { meterDraw } from "../src/draw-meter.js";
import { clearKeptJoins, KEPT_EDGES, keptEdges } from "../src/geometry/joinery-keep.js";
import { corpusFiles } from "./helpers/corpus.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";

afterEach(clearCache);

const OPTIONS = [{}, { roomAreas: true }, { loadBearingLayer: true }] as const;

/** Every storey's Scene, freshly compiled. */
function storeys(source: string, world?: ReturnType<typeof makeNodeWorld>): Scene[] {
  const r = compile(source, { noCache: true, ...(world ? { world } : {}) });
  return r.errors.length > 0 || !r.scene ? [] : (r.pages?.map((p) => p.scene) ?? [r.scene]);
}

/** A DXF, and the joinery units it took to write: classification, split. */
function counted(scene: Scene, options = {}): { dxf: string; classify: number; split: number } {
  let dxf = "";
  const { used, signal } = meterDraw(() => {
    dxf = toDxf(scene, options);
  });
  expect(signal).toBeUndefined();
  return { dxf, classify: used[0]!, split: used[2]! };
}

/** The file from the kept join, checked against the one joined again once nothing is kept. */
function law(scenes: readonly Scene[]): { classify: number }[] {
  const first = scenes.map((s) => OPTIONS.map((o) => counted(s, o)));
  clearKeptJoins();
  scenes.forEach((s, i) => {
    OPTIONS.forEach((o, k) => {
      const again = counted(s, o);
      if (s.walls?.length) {
        expect(first[i]![k]!.split).toBe(0);
        expect(again.split).toBeGreaterThan(0);
      }
      expect(first[i]![k]!.dxf === again.dxf).toBe(true);
    });
  });
  return first.map((f) => f[0]!);
}

describe("over the corpus", () => {
  it("splits no wall again and writes the same bytes", { timeout: 120_000 }, async () => {
    let walled = 0;
    for (const file of corpusFiles()) {
      const scenes = storeys(readFileSync(file, "utf8"), makeNodeWorld(dirname(file)));
      law(scenes);
      walled += scenes.filter((s) => s.walls?.length).length;
      await yieldToEventLoop();
    }
    expect(walled).toBeGreaterThan(80);
  });
});

const PLANS: Record<string, string> = {
  "equal walls of two classes, crossing and meeting": `plan "p" {
    wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    wall partition thickness 200 { (4000,0) (4000,6000) }
    wall partition thickness 200 { (0,3000) (9000,3000) }
  }`,
  "a remodel in three materials": `plan "p" {
    wall exterior thickness 200 material concrete { (0,0) (9000,0) (9000,6000) (0,6000) close }
    wall partition thickness 100 material brick status new { (4000,0) (4000,6000) }
    wall partition thickness 100 status new load_bearing { (4000,3000) (9000,3000) }
    wall partition thickness 100 status demolish { (2000,0) (2000,6000) }
    wall partition thickness 100 status demolish load_bearing { (0,2000) (2000,2000) }
  }`,
  "a demolished wall under a standing one": `plan "p" {
    wall exterior thickness 200 { (0,0) (9000,0) }
    wall exterior thickness 200 status demolish { (0,0) (9000,0) }
  }`,
  "curves, openings and an open end": `plan "p" {
    wall id=w exterior thickness 200 { (0,0) (9000,0) arc (9000,6000) radius 3000 (0,6000) }
    wall id=v partition thickness 200 { (4000,0) (4000,6000) }
    door on v at 50% width 900
    window on w at 10% width 1200
  }`,
  "a courtyard with one more point on a side": `plan "p" {
    wall exterior thickness 200 { (0,0) (4500,0) (9000,0) (9000,9000) (0,9000) close }
    wall exterior thickness 200 { (3000,3000) (6000,3000) (6000,6000) (3000,6000) close }
  }`,
};

describe("the hard cases", () => {
  for (const [name, source] of Object.entries(PLANS)) {
    it(name, () => {
      const scenes = storeys(source);
      expect(scenes).toHaveLength(1);
      expect(scenes[0]!.walls!.length).toBeGreaterThan(0);
      law(scenes);
    });
  }

  it("classifies again only where walls of two classes tie", () => {
    const tied = law(storeys(PLANS["equal walls of two classes, crossing and meeting"]!));
    const plain = law(storeys(PLANS["a courtyard with one more point on a side"]!));
    // One group read alone is charged 40 units (`GROUP_WORK`): laying the bands takes the few there are.
    expect(tied[0]!.classify).toBeGreaterThan(400);
    expect(plain[0]!.classify).toBeLessThan(40);
  });
});

describe("a Scene a caller changed", () => {
  const source = PLANS["equal walls of two classes, crossing and meeting"]!;
  const CHANGES: Record<string, (s: Scene) => Scene> = {
    "a wall's point moved": (s) => {
      (s.walls![1]!.points[0] as { x: number }).x += 500;
      return s;
    },
    "a wall made thicker": (s) => {
      (s.walls![1] as { thickness: number }).thickness = 300;
      return s;
    },
    "a wall taken out": (s) => {
      s.walls = s.walls!.slice(1);
      return s;
    },
    "a wall put in another class": (s) => {
      (s.walls![1] as { category: string }).category = "exterior";
      return s;
    },
    "a drawn point moved": (s) => {
      for (const n of s.nodes) if (n.prim.t === "hatch") (n.prim.region[0]![0] as { x: number }).x += 500;
      return s;
    },
    "a spread": (s) => ({ ...s }),
    "a structured clone": (s) => structuredClone(s),
  };
  for (const [name, change] of Object.entries(CHANGES)) {
    it(`${name}: the file of a Scene with nothing kept`, () => {
      const scene = change(storeys(source)[0]!);
      const dxf = toDxf(scene);
      clearKeptJoins();
      expect(toDxf(scene)).toBe(dxf);
    });
  }

  it("the kept join is no part of the Scene as data", () => {
    const scene = storeys(source)[0]!;
    const before = JSON.stringify(scene);
    clearKeptJoins();
    expect(JSON.stringify(scene)).toBe(before);
    expect(storeys(source)[0]).toEqual(scene);
  });
});

describe("what is kept is bounded", () => {
  const grid = (n: number, shift: number) => `plan "p" {
    for i in 0..${n - 1} {
      wall exterior thickness 100 { (${shift},i*1000) (${(n - 1) * 1000 + shift},i*1000) }
      wall exterior thickness 100 { (i*1000+${shift},0) (i*1000+${shift},${(n - 1) * 1000}) }
    }
  }`;

  it("by edges, whatever the number of compiles, and clearCache() empties it", { timeout: 60_000 }, async () => {
    clearCache();
    const oldest = storeys(grid(60, 0))[0]!;
    const one = keptEdges();
    expect(one).toBeGreaterThan(10_000);
    const dxf = toDxf(oldest);
    let most = one;
    for (let i = 1; i * one <= KEPT_EDGES + one; i++) {
      storeys(grid(60, i));
      expect(keptEdges()).toBeLessThanOrEqual(KEPT_EDGES);
      most = Math.max(most, keptEdges());
      await yieldToEventLoop();
    }
    expect(most).toBeGreaterThan(KEPT_EDGES - one);
    // The first one's join is gone by now: it is made again, with the same file.
    const again = counted(oldest);
    expect(again.split).toBeGreaterThan(0);
    expect(again.dxf === dxf).toBe(true);
    clearCache();
    expect(keptEdges()).toBe(0);
  });
});
