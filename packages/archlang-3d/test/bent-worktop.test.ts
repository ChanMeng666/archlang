/**
 * A worktop that turns a corner (`furniture worktop back …`, card RM9.1130) and a piece with an outline of its own are
 * built over the floor the plan draws them on, never over the box round it. What is built is read by a ray up through
 * each solid's triangles; what it should cover is worked out here from the points written.
 */
import { resolvePlan } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Shell, walkFloor } from "../src/index.js";
import { MAX_FURNITURE_PARTS } from "../src/mesh/parts-budget.js";
import { minOf } from "../src/many.js";
import { spotOf } from "../src/mesh/outline.js";
import { t0PartCount } from "../src/mesh/t0.js";
import { buildScene3D } from "../src/scene3d/build.js";
import { validateScene3D } from "../src/scene3d/validate.js";

type P = readonly [number, number];

const house = (body: string, room = ""): string => `plan "K" {
  units mm grid 0
  wall id=w exterior thickness 200 { (-100,-100) (8100,-100) (8100,7100) (-100,7100) close }
  room id=k at (0,0) size 8000x7000 label "Kitchen" ${room}
  door id=d on w at 50% width 900
  ${body}
}`;

function build(src: string) {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(`${r.refusal.message} ${JSON.stringify(r.refusal.diagnostics)}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  const piece = r.scene.levels[0]!.furniture[0]!;
  const node = mesh.nodes.find((n) => n.kind === "furniture" && n.id === piece.id)!;
  return { scene: r.scene, mesh, piece, node };
}

const corners = (s: Shell, t: number): Array<[number, number, number]> =>
  [0, 1, 2].map((c) => {
    const k = s.indices[t + c]! * 3;
    return [s.positions[k]! / 1000, s.positions[k + 1]! / 1000, s.positions[k + 2]! / 1000];
  });

/** Whether the solid `s` holds the plan point (x, y) at the height `h`: a ray straight up leaves it an odd number of times. */
function holds(s: Shell, [x, y]: P, h: number): boolean {
  let odd = false;
  for (let t = 0; t < s.indices.length; t += 3) {
    const [a, b, c] = corners(s, t) as [number[], number[], number[]];
    const side = (p: number[], q: number[]) => (q[0]! - p[0]!) * (y - p[2]!) - (q[2]! - p[2]!) * (x - p[0]!);
    const [u, v, w] = [side(b, c), side(c, a), side(a, b)];
    if (!((u > 0 && v > 0 && w > 0) || (u < 0 && v < 0 && w < 0))) continue;
    if ((u * a[1]! + v * b[1]! + w * c[1]!) / (u + v + w) > h) odd = !odd;
  }
  return odd;
}
const count = (shells: readonly Shell[], p: P, h: number): number => shells.filter((s) => holds(s, p, h)).length;

/** Positive where the faces look out, and nothing where an edge has no partner. */
function solid(s: Shell): number {
  const open = new Map<string, number>();
  let six = 0;
  for (let t = 0; t < s.indices.length; t += 3) {
    const [a, b, c] = corners(s, t) as [number[], number[], number[]];
    six +=
      a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) +
      a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) +
      a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!);
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const [forth, back] = [`${p}|${q}`, `${q}|${p}`];
      if (open.get(back)) open.set(back, open.get(back)! - 1);
      else open.set(forth, (open.get(forth) ?? 0) + 1);
    }
  }
  expect([...open.values()].filter((n) => n > 0)).toEqual([]);
  return six;
}

/** The floor of each segment `deep` mm from its back, squares at the corners with it: the union is the piece so deep. */
function arms(line: readonly P[], side: 1 | -1, deep: number): Array<[number, number, number, number]> {
  const ways = line.slice(1).map((b, i): P => {
    const a = line[i]!;
    return [-Math.sign(b[1] - a[1]) * side, Math.sign(b[0] - a[0]) * side];
  });
  return ways.map((way, i) => {
    const ends = [line[i]!, line[i + 1]!].map((p, k): P => {
      const n = ways[i + (k ? 1 : -1)] ?? [0, 0];
      return [p[0] + n[0] * deep, p[1] + n[1] * deep];
    });
    const all = [line[i]!, line[i + 1]!, ...ends, ...ends.map((p): P => [p[0] + way[0] * deep, p[1] + way[1] * deep])];
    // At an inner corner the neighbour's floor is taken whole, at an outer one the square outside it.
    const xs = all.map((p) => p[0]);
    const ys = all.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
}
const over = (rects: ReadonlyArray<readonly number[]>, [x, y]: P): boolean =>
  rects.some(([a, b, c, d]) => x > a! && x < c! && y > b! && y < d!);

/** Points spread over the room at an odd step, so that none lies on an edge. */
function spread(box: readonly [number, number, number, number]): P[] {
  const out: P[] = [];
  for (let i = 0; i < 800; i++)
    out.push([
      box[0] + ((i * 0.754877666) % 1) * (box[2] - box[0]) + 0.0137,
      box[1] + ((i * 0.569840291) % 1) * (box[3] - box[1]) + 0.0071,
    ]);
  return out;
}

const L: P[] = [
  [100, 2700],
  [100, 100],
  [3700, 100],
];
const U: P[] = [...L, [3700, 2700]];
/** Steps, with a bend each way. */
const STEPS: P[] = [
  [100, 3000],
  [1500, 3000],
  [1500, 1500],
  [3500, 1500],
  [3500, 200],
  [6000, 200],
];
/** Round the outside of a block that stands in the room: both bends outward. */
const ROUND: P[] = [
  [3000, 4000],
  [3000, 2500],
  [5000, 2500],
  [5000, 4000],
];
const text = (line: readonly P[]): string => line.map(([x, y]) => `(${x},${y})`).join(" ");

describe("a worktop that turns a corner", () => {
  it.each([
    ["an L", "worktop", L, 1, 600, ""],
    ["an L on the other side of the same line, written backwards", "worktop", [...L].reverse(), -1, 600, "side right"],
    ["a U", "counter", U, 1, 600, ""],
    ["a line of five segments with bends each way", "worktop", STEPS, 1, 600, ""],
    ["the same on its other side", "worktop", STEPS, -1, 450, "side right"],
    ["outward bends alone", "worktop", ROUND, -1, 600, "side right"],
    ["a shallow shelf of one", "worktop", L, 1, 60, ""],
    ["a depth with a fraction", "worktop", U, 1, 612.5, ""],
  ] as const)(
    "%s: one cabinet run a segment, nothing twice and nothing between them",
    (_, kind, line, s, deep, tail) => {
      const { node, piece } = build(house(`furniture ${kind} id=t back ${text(line)} depth ${deep} ${tail}`));
      expect(node.extras.asset).toBe("t0:counter");
      for (const shell of node.shells) expect(solid(shell)).toBeGreaterThan(0);
      const [whole, carcass, plinth] = [0, 40, 70].map((back) => arms(line, s, deep - back));
      const box = [0, 1].map((k) => whole!.map((r) => r[k]!)).map((v) => Math.min(...v));
      const far = [2, 3].map((k) => Math.max(...whole!.map((r) => r[k]!)));
      const at = { plinth: 55, low: 500, top: 885 };
      const seen = { top: 0, free: 0 };
      for (const p of spread([box[0]! - 200, box[1]! - 200, far[0]! + 200, far[1]! + 200])) {
        const floor = 5;
        const inside = over(whole!, p);
        // The worktop covers the piece's floor, once everywhere.
        expect(count(node.shells, p, floor + at.top), `top ${p}`).toBe(inside ? 1 : 0);
        // Carcass and plinth, each to its own recess. In front of the carcass is a door or nothing.
        const low = count(node.shells, p, floor + at.low);
        if (deep > 41 && over(carcass!, p)) expect(low, `carcass ${p}`).toBe(1);
        else expect(low, `in front ${p}`).toBeLessThanOrEqual(inside ? 1 : 0);
        if (deep > 71) expect(count(node.shells, p, floor + at.plinth), `plinth ${p}`).toBe(over(plinth!, p) ? 1 : 0);
        seen.top += Number(inside);
        seen.free += Number(!inside);
      }
      expect(seen.top).toBeGreaterThan(deep < 100 ? 10 : 100);
      expect(seen.free).toBeGreaterThan(100);
      // Every segment has doors of its own, and no more parts are built than were counted.
      const doors = node.shells.filter((q) => q.slot === "metal");
      expect(doors.length).toBeGreaterThanOrEqual(line.length - 1);
      expect(t0PartCount(piece)).toBe(node.shells.length);
    },
  );

  it("the doors leave an inner corner clear and go to the edge of an outer one", () => {
    const reach = (line: readonly P[], tail = "") =>
      build(house(`furniture worktop back ${text(line)} depth 600 ${tail}`))
        .node.shells.filter((s) => s.slot === "paint")
        .slice(line.length - 1)
        .map((s) => [0, 2].map((c) => s.positions.filter((_, i) => i % 3 === c).map((v) => v / 1000)))
        .map(([x, y]) => [Math.min(...x!), Math.max(...x!), Math.min(...y!), Math.max(...y!)]);
    const rows = reach(L);
    // The upright run ends where the level run's worktop does, and the other way round.
    expect(Math.min(...rows.filter((r) => r[0] === 660).map((r) => r[2]!))).toBe(702);
    expect(Math.min(...rows.filter((r) => r[2] === 660).map((r) => r[0]!))).toBe(702);
    const round = reach(ROUND, "side right");
    expect(Math.min(...round.filter((r) => r[3] === 1940).map((r) => r[0]!))).toBe(3000 - 560 + 2);
  });

  it("has the heights, slots and ledger rows of a straight worktop", () => {
    const rows = (src: string) => {
      const { mesh, node } = build(house(src));
      const ys = (slot: string) => {
        const all = node.shells
          .filter((s) => s.slot === slot)
          .flatMap((s) => s.positions.filter((_, i) => i % 3 === 1));
        return [Math.min(...all), Math.max(...all)];
      };
      return [["stone", "paint", "rubber", "metal"].map(ys), mesh.assumptions.filter((a) => a.kind === "furniture")];
    };
    expect(rows(`furniture worktop id=t back ${text(L)} depth 600`)).toEqual(
      rows("furniture worktop id=t at (100,100) size 3000x600"),
    );
  });

  it("one segment is the rectangle in its place, to the byte", () => {
    const bytes = (src: string) => JSON.stringify(build(house(src)).node);
    expect(bytes("furniture worktop id=t back (100,100) (3100,100) depth 600")).toBe(
      bytes("furniture worktop id=t at (100,100) size 3000x600"),
    );
  });

  it("follows the component it stands in, turned and mirrored", () => {
    for (const how of ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "rotate 90 mirror y"]) {
      const { node, piece } = build(
        house(
          `component run() { furniture worktop back ${text(L)} depth 600 }\nplace run() as r at (4000,3400) ${how}`,
        ),
      );
      expect(node.shells, how).toHaveLength(24);
      const ring = piece.outline!.map(([x, y]): P => [x / 1000, y / 1000]);
      expect(ring, how).toHaveLength(6);
      const inRing = ([x, y]: P) =>
        ring.reduce((odd, a, i) => {
          const b = ring[(i + 1) % 6]!;
          return a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]) ? !odd : odd;
        }, false);
      const xs = ring.map((p) => p[0]);
      const ys = ring.map((p) => p[1]);
      let free = 0;
      for (const p of spread([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]).slice(0, 300)) {
        expect(count(node.shells, p, 890), `${how} ${p}`).toBe(inRing(p) ? 1 : 0);
        free += Number(!inRing(p));
      }
      expect(free, how).toBeGreaterThan(100);
      for (const shell of node.shells) expect(solid(shell)).toBeGreaterThan(0);
    }
  });

  it("stands on a raised floor", () => {
    const low = (src: string) =>
      Math.min(...build(src).node.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1)));
    const L_ = `furniture worktop back ${text(L)} depth 600`;
    const rect = "furniture worktop at (100,100) size 3000x600";
    for (const room of ["", "floor_offset 150", "floor_offset -100"])
      for (const where of ["", " in k"])
        expect(low(house(L_ + where, room)), room).toBe(low(house(rect + where, room)));
  });

  it("builds each storey's own line on that storey's floor", () => {
    const storey = (n: number, line: readonly P[]) => `level ${n} "L${n}" {
      wall id=w${n} exterior thickness 200 { (-100,-100) (8100,-100) (8100,7100) (-100,7100) close }
      room id=k${n} at (0,0) size 8000x7000 label "K"
      furniture worktop id=t${n} back ${text(line)} depth 600 in k${n}
    }`;
    const r = adaptPlan(`plan "K" { units mm grid 0\n${storey(1, L)}\n${storey(2, STEPS)}\n}`);
    if (!r.ok) throw new Error(r.refusal.message);
    const mesh = buildMesh(r.scene);
    const shells = (n: number) => mesh.nodes.find((x) => x.kind === "furniture" && x.id === `t${n}`)!.shells;
    const low = (n: number) => minOf(shells(n).flatMap((s) => s.positions.filter((_, i) => i % 3 === 1))) / 1000;
    const rise = low(2) - low(1);
    expect(rise).toBe((r.scene.levels[1]!.elevation - r.scene.levels[0]!.elevation) / 1000);
    expect(rise).toBeGreaterThan(2000);
    // Each covers its own line and not the other's.
    for (const [n, own, other] of [
      [1, L, STEPS],
      [2, STEPS, L],
    ] as const) {
      const [here, there] = [arms(own, 1, 600), arms(other, 1, 600)];
      let apart = 0;
      for (const p of spread([0, 0, 6500, 4000]).slice(0, 400)) {
        expect(count(shells(n), p, low(n) + 885), `storey ${n} ${p}`).toBe(over(here, p) ? 1 : 0);
        apart += Number(over(there, p) && !over(here, p));
      }
      expect(apart).toBeGreaterThan(20);
    }
  });

  it("is never left out: under 1 mm deep it is a block of its outline, and says so", () => {
    for (const deep of [0.6, 1]) {
      const { node, scene } = build(house(`furniture worktop id=t back ${text(L)} depth ${deep}`));
      expect(node.shells.length, `${deep}`).toBeGreaterThan(0);
      for (const shell of node.shells) expect(solid(shell)).toBeGreaterThan(0);
      const rows = scene.meta.assumptions.filter(
        (a) => a.id === "t" && a.rule === "furniture-polygon-as-outline-block",
      );
      expect(rows, `${deep}`).toHaveLength(deep < 1 ? 1 : 0);
    }
  });

  it("leaves the aisle of a U to walk in", () => {
    const { scene, mesh } = build(house(`furniture worktop back ${text(U)} depth 600`));
    const floor = walkFloor(scene.levels[0]!, 1600, mesh);
    expect(floor.place(1900, 1800, 0, 0)).toBeDefined();
    expect(floor.place(400, 1800, 0, 0)).toBeUndefined();
    expect(floor.place(1900, 400, 0, 0)).toBeUndefined();
  });

  it("is a block of its outline where a core does not give the line, and past the limit on the parts", () => {
    const src = house(`furniture worktop id=t back ${text(L)} depth 600`);
    const ir = resolvePlan(src, {}).ir!;
    const old = buildScene3D([{ level: 1, ir }], { coreVersion: "x" });
    const [free, on]: P[] = [
      [2000, 1800],
      [2000, 400],
    ];
    const check = (mesh: ReturnType<typeof buildMesh>) => {
      const { shells, extras } = mesh.nodes.find((n) => n.id === "t")!;
      expect([shells.length, extras.asset, count(shells, free!, 300), count(shells, on!, 300)]).toEqual([
        1,
        "greybox",
        0,
        1,
      ]);
    };
    check(buildMesh(old));
    expect(old.meta.assumptions).toContainEqual(
      expect.objectContaining({ id: "t", value: "greybox", rule: "furniture-polygon-as-outline-block" }),
    );
    const { scene, piece } = build(src);
    const level = scene.levels[0]!;
    const many = Math.ceil(MAX_FURNITURE_PARTS / t0PartCount(piece)!) + 1;
    const far = Array.from({ length: many }, (_, i) => ({ ...piece, id: `far${i}` }));
    check(buildMesh({ ...scene, levels: [{ ...level, furniture: [...level.furniture, ...far] }] }));
  }, 30_000);
});

describe("a piece with an outline of its own", () => {
  it.each(["sofa", "bench_seat", "counter"])("a %s is a block of that outline, and says so", (kind) => {
    const ring: P[] = [
      [500, 500],
      [3500, 500],
      [3500, 1200],
      [1500, 1600],
      [1500, 2900],
      [500, 2900],
    ];
    const { node, scene } = build(house(`furniture ${kind} id=t polygon ${text(ring)}`));
    expect(node.shells).toHaveLength(1);
    expect(solid(node.shells[0]!)).toBeGreaterThan(0);
    expect(count(node.shells, [1000, 2500], 300)).toBe(1);
    expect(count(node.shells, [3000, 1100], 300)).toBe(1);
    expect(count(node.shells, [3000, 1400], 300)).toBe(0);
    expect(count(node.shells, [2500, 2500], 300)).toBe(0);
    expect(scene.meta.assumptions.filter((a) => a.id === "t" && a.field === "asset")).toEqual([
      expect.objectContaining({ value: "greybox", rule: "furniture-polygon-as-outline-block" }),
    ]);
  });

  it("reads its floor where it stands, not in the middle of its box", () => {
    // The middle of the box is in the raised room the arms go round; the piece stands outside it.
    const src = house(`furniture bench_seat id=t back (100,4000) (100,100) (4000,100) depth 600`).replace(
      "room id=k at (0,0) size 8000x7000",
      "room id=k at (900,900) size 2600x2600 floor_offset 300",
    );
    const { node, piece } = build(src);
    expect(spotOf(piece).map((v) => v / 1000)).toEqual([400, 2050]);
    expect(Math.min(...node.shells[0]!.positions.filter((_, i) => i % 3 === 1))).toBe(5000);
  });
});
