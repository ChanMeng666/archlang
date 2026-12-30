/**
 * A stair that climbs past a storey is one climb (card RM9.576): the storey between draws no stair of its id,
 * so the stair is built once, from the storey it climbs from to the one the core has it arrive on
 * (`Stair.climb`, from the core's `stairClimbs`; read in `mesh/stair-climb.ts`). Its door on a landing stands
 * at the height the landing is built at here, and its `describe --facts stairs` riser is the riser built.
 *
 * The core's half is `test/door-landing-climb.test.ts`.
 */
import { describe as coreDescribe } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type MeshNode } from "../src/index.js";
import { climbsFromLower, stopAbove } from "../src/mesh/stair-climb.js";
import type { Level } from "../src/scene3d/types.js";
import { EXAMPLES_LIST, WORLD } from "./corpus.js";

const MM = 1000;
const FINISH = 5 * MM;

const STAIR = (dir: string): string => `stair id=st dir ${dir} width 1000 {
      flight at (8300,2000) size 1000x1300
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1300
    }`;
const SHELL = "wall id=n exterior thickness 300 { (7000,150) (11000,150) }\n    room id=r at (7000,300) size 4000x6000";
const DOOR = "door id=front at (9430,150) width 1010 wall n on st.landing swing inward";
const VOID = "void id=v at (8300,300) size 2260x3000";

/** As `test/door-landing-climb.test.ts` writes it: the stair on the first storey, the last, and those of `drawn`. */
function building(
  levels: ReadonlyArray<readonly [number, number]>,
  drawn: readonly number[] = [],
  how?: string,
): string {
  const bodies = levels.map(([level], i) => {
    const stop = i === 0 || i === levels.length - 1 || drawn.includes(level);
    const body = [SHELL, stop ? STAIR(i === levels.length - 1 ? "down" : "up") : VOID, i === 0 ? DOOR : ""];
    return body.filter(Boolean).join("\n    ");
  });
  const heads = how ? bodies.map((b, i) => `  component k${i}() {\n    ${b}\n  }\n`).join("") : "";
  const storeys = levels.map(
    ([level, height], i) =>
      `  level ${level} height ${height} {\n    ${how ? `place k${i}() as a at (20000,20000) ${how}` : bodies[i]}\n  }\n`,
  );
  return `plan "P" {\n  units mm\n${heads}${storeys.join("")}}\n`;
}

function build(source: string) {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(JSON.stringify(r.refusal));
  return { scene: r.scene, mesh: buildMesh(r.scene) };
}

// The first rise case and the reference for the four transforms use the same scene and mesh.
const LEVELS = [
  [0, 2800],
  [1, 2800],
  [2, 2800],
] as const;
const plain = building(LEVELS);
let reference: ReturnType<typeof build> | undefined;
function built(source: string) {
  if (source !== plain) return build(source);
  reference ??= build(source);
  return reference;
}

/** A shell's box: plan x, height, plan y, low then high (µm). */
function extent(shells: MeshNode["shells"]): [number, number, number, number, number, number] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const s of shells)
    s.positions.forEach((p, i) => {
      lo[i % 3] = Math.min(lo[i % 3] as number, p);
      hi[i % 3] = Math.max(hi[i % 3] as number, p);
    });
  return [lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]] as [number, number, number, number, number, number];
}

const stairs = (m: { nodes: MeshNode[] }): MeshNode[] => m.nodes.filter((n) => n.kind === "stair" && !n.part);
const past = (m: ReturnType<typeof buildMesh>) => m.assumptions.filter((a) => a.rule === "stair-rise-past-storey");

/** The top of the widest slab of the stair's node: its level landing (µm). */
function landingTop(boxes: ReturnType<typeof extent>[]): number {
  const area = ([x0, , y0, x1, , y1]: (typeof boxes)[number]): number => (x1 - x0) * (y1 - y0);
  return boxes.reduce((a, b) => (area(b) > area(a) ? b : a))[4];
}

describe("a stair that climbs past a storey is built once, over the whole climb (card RM9.576)", () => {
  it.each([
    ["past one storey", LEVELS, 5600],
    [
      "past two",
      [
        [0, 2800],
        [1, 2800],
        [2, 2800],
        [3, 2800],
      ],
      8400,
    ],
    [
      "past storeys of other heights",
      [
        [0, 2600],
        [1, 3100],
        [2, 2800],
      ],
      5700,
    ],
    [
      "from a basement",
      [
        [-2, 2350],
        [-1, 2500],
        [0, 2800],
      ],
      4850,
    ],
  ] as const)("%s", (_name, levels, rise) => {
    const src = building(levels);
    const { scene, mesh } = built(src);
    const low = scene.levels[0] as Level;
    expect(stairs(mesh).map((n) => n.key)).toEqual([`L${low.level}/stair:st`]);
    expect(past(mesh).map((a) => [a.id, a.field, a.value])).toEqual([
      ["st", `rise(L${low.level})`, { to_level: levels[levels.length - 1]?.[0], rise_mm: rise }],
    ]);
    // The landing is built at the height the core stands its door at, and the door is built there.
    const door = coreDescribe(src, { world: WORLD }).doors?.[0];
    expect(door?.sill).toBe(rise / 2);
    const node = stairs(mesh)[0] as MeshNode;
    const boxes = node.shells.map((sh) => extent([sh]));
    expect(landingTop(boxes)).toBe(low.elevation + FINISH + (door?.sill as number) * MM);
    const leaf = mesh.nodes.filter((n) => n.kind === "door" && n.key.includes("front"));
    expect(leaf.length).toBeGreaterThan(0);
    expect(Math.min(...leaf.map((n) => extent(n.shells)[1]))).toBe(low.elevation + (door?.sill as number) * MM);
    // The last tread is one riser under the floor it climbs to, on the riser `describe --facts stairs` gives.
    const fact = coreDescribe(src, { world: WORLD, facts: ["stairs"] }).levels?.[0]?.stairs?.[0];
    const treads = boxes.map((box) => box[4]);
    const top = Math.max(...treads);
    expect(top).toBe(low.elevation + FINISH + Math.round((rise * MM * 11) / 12));
    expect(((rise - (top - low.elevation - FINISH) / MM) as number).toFixed(3)).toBe(fact?.riser_mm?.toFixed(3));
  });

  it("builds a climb a storey where the storey between draws the stair, with no row", () => {
    const { mesh } = built(building(LEVELS, [1]));
    expect(stairs(mesh).map((n) => n.key)).toEqual(["L0/stair:st", "L1/stair:st"]);
    expect(past(mesh)).toEqual([]);
    const tops = stairs(mesh).map((node) => landingTop(node.shells.map((sh) => extent([sh]))));
    expect(tops[0]).toBe(FINISH + 1400 * MM);
    expect(tops[1]).toBe(2800 * MM + FINISH + 1400 * MM);
  });

  it("builds the turned and the mirrored plan to the same heights", () => {
    const heights = (m: ReturnType<typeof buildMesh>): number[] =>
      (stairs(m)[0] as MeshNode).shells.map((sh) => extent([sh])[4]).sort((a, b) => a - b);
    const expectedHeights = heights(built(plain).mesh);
    for (const how of ["rotate 90", "rotate 180", "mirror x", "mirror y"]) {
      const { mesh } = built(building(LEVELS, [], how));
      expect(
        stairs(mesh).map((n) => n.key),
        how,
      ).toEqual(["L0/stair:a.st"]);
      expect(heights(mesh), how).toEqual(expectedHeights);
      expect(
        past(mesh).map((a) => a.value),
        how,
      ).toEqual([{ to_level: 2, rise_mm: 5600 }]);
    }
  });

  it("still builds a `dir down` stop that nothing climbs to from the storey under it", () => {
    const src = plain.replace(STAIR("up"), VOID.replace("id=v", "id=v0")).replace(DOOR, "");
    const { mesh } = built(src);
    expect(stairs(mesh).map((n) => [n.key, n.extras.from_storey_above])).toEqual([["L1/stair:st", true]]);
    expect(past(mesh)).toEqual([]);
  });

  it("reads the climb the core wrote on the stair, and works none out (review m2)", () => {
    const lv = (level: number, dir?: "up" | "down", to?: number): Level =>
      ({
        level,
        stairs: dir ? [{ id: "s", dir, ...(to === undefined ? {} : { climb: { to, rise: 1 } }) }] : [],
      }) as unknown as Level;
    const levels = [lv(0, "up", 3), lv(1), lv(2), lv(3, "down"), lv(4)];
    expect([0, 1, 2, 3, 4].map((i) => stopAbove(levels, i, "s"))).toEqual([
      3,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(stopAbove(levels, 0, "other")).toBeUndefined();
    // The stop on storey 3 is the head of the climb from storey 0, so storey 2 builds nothing for it.
    expect([0, 1, 2].map((i) => climbsFromLower(levels, i, "s"))).toEqual([false, false, true]);
    // The same storeys without the fact: nothing is known to climb past a storey.
    const bare = [lv(0, "up"), lv(1), lv(2), lv(3, "down")];
    expect(stopAbove(bare, 0, "s")).toBeUndefined();
    expect(climbsFromLower(bare, 2, "s")).toBe(false);
  });

  for (const [name, source] of EXAMPLES_LIST) {
    it(`${name} has no stair that climbs past a storey`, () => {
      const r = adaptPlan(source, { world: WORLD });
      if (!r.ok) throw new Error(JSON.stringify(r.refusal));
      const { levels } = r.scene;
      const skips = levels.flatMap((lv, i) =>
        lv.stairs.filter((s) => {
          const top = stopAbove(levels, i, s.id);
          return top !== undefined && top !== i + 1;
        }),
      );
      expect(
        skips.map((s) => s.id),
        name,
      ).toEqual([]);
    });
  }
});
