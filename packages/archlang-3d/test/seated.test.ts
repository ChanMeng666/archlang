/**
 * A symbol that draws its own seats is built as it is drawn (card RM9.934): its top and every seat
 * stand where the plan draws them, at every size and in every pose. One side is the core's scene, the
 * primitives the SVG is written from; the other is the built mesh's own vertices. Neither side reads
 * `symbolSeating`, the layout both are made from.
 */
import * as core from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Shell } from "../src/index.js";
import { WORLD } from "./corpus.js";

/** A plan rectangle, mm. */
type Box = [x0: number, x1: number, y0: number, y1: number];
type Node = ReturnType<typeof core.toScene>["nodes"][number];

const union = (bs: readonly Box[]): Box => [
  Math.min(...bs.map((b) => b[0])),
  Math.max(...bs.map((b) => b[1])),
  Math.min(...bs.map((b) => b[2])),
  Math.max(...bs.map((b) => b[3])),
];

/** The box of a drawn primitive, its arcs' own extremes included. */
function boxOf({ prim }: Node): Box {
  const pts: Array<readonly [number, number]> = [];
  if (prim.t === "circle") {
    for (const s of [-1, 1]) pts.push([prim.center.x + s * prim.r, prim.center.y + s * prim.r]);
  } else if (prim.t === "polygon") {
    for (const p of prim.pts) pts.push([p.x, p.y]);
  } else if (prim.t === "path") {
    for (const loop of prim.loops) {
      let from = loop.start;
      for (const e of loop.edges) {
        pts.push([from.x, from.y], [e.to.x, e.to.y]);
        if (e.t === "arc") {
          const at = (p: { x: number; y: number }) => Math.atan2(p.y - e.center.y, p.x - e.center.x);
          const turn = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
          const [a, b] = e.sweep ? [at(from), at(e.to)] : [at(e.to), at(from)];
          for (const [k, ux, uy] of [
            [0, 1, 0],
            [1, 0, 1],
            [2, -1, 0],
            [3, 0, -1],
          ] as const)
            if (turn((k * Math.PI) / 2 - a) < turn(b - a)) pts.push([e.center.x + e.r * ux, e.center.y + e.r * uy]);
        }
        from = e.to;
      }
    }
  } else throw new Error(`a ${prim.t} has no box here`);
  return [
    Math.min(...pts.map((p) => p[0])),
    Math.max(...pts.map((p) => p[0])),
    Math.min(...pts.map((p) => p[1])),
    Math.max(...pts.map((p) => p[1])),
  ];
}

/** Chairs are drawn as a seat and its backrest bar, one pair each. */
const pairs = (nodes: readonly Node[]): Box[] =>
  Array.from({ length: nodes.length / 2 }, (_, i) => union([boxOf(nodes[2 * i]!), boxOf(nodes[2 * i + 1]!)]));

interface Family {
  /** The drawn seats, read off the symbol's own nodes in its drawing order. */
  seats(nodes: readonly Node[]): Box[];
  /** The built seats and top, by slot and by the height (mm above the floor finish) each ends at. */
  seat: readonly [slot: string, top: number];
  top: readonly [slot: string, top: number];
  sizes: ReadonlyArray<readonly [number, number]>;
}

const TABLES = [
  [2000, 1400],
  [1400, 2000],
  [1500, 1500],
  [3600, 1100],
  [363, 220],
  [1617.3, 912.7],
] as const;
const FAMILIES: Readonly<Record<string, Family>> = {
  dining_table: { seats: (n) => pairs(n.slice(2)), seat: ["fabric", 820], top: ["wood", 750], sizes: TABLES },
  meeting_table: { seats: (n) => pairs(n.slice(2)), seat: ["fabric", 820], top: ["wood", 745], sizes: TABLES },
  // A round top is the top and the parasol ring; a long one has a bevel as well.
  outdoor_table: {
    seats: (n) => pairs(n.slice(n.length % 2 === 0 ? 2 : 3)),
    seat: ["wood", 820],
    top: ["wood", 740],
    sizes: TABLES,
  },
  // Eight nodes a desk pair, the chairs' two each last: half of them, less the desk splits'.
  workstation: {
    seats: (n) => pairs(n.slice(n.length / 2)),
    seat: ["fabric", 820],
    top: ["wood", 745],
    sizes: [
      [2800, 2400],
      [2400, 2800],
      [1600, 1600],
      [5200, 2200],
    ],
  },
  reception_desk: {
    seats: (n) => pairs(n.slice(-2)),
    seat: ["fabric", 480],
    top: ["stone", 770],
    sizes: [
      [2400, 1800],
      [1800, 2400],
      [1617.3, 912.7],
    ],
  },
  bar_counter: {
    seats: (n) => n.slice(2).map(boxOf),
    seat: ["cushion", 770],
    top: ["stone", 1050],
    sizes: [
      [2400, 900],
      [900, 1400],
      [4200, 1000],
      [1617.3, 912.7],
    ],
  },
  vanity: {
    seats: (n) => [boxOf(n.at(-2)!)],
    seat: ["cushion", 460],
    top: ["wood", 760],
    sizes: [
      [1200, 500],
      [900, 900],
      [517.3, 612.7],
    ],
  },
  piano: {
    seats: (n) => [boxOf(n.at(-2)!)],
    seat: ["rubber", 520],
    top: ["wood_dark", 700],
    sizes: [
      [1500, 2100],
      [1450.3, 2312.7],
    ],
  },
  picnic_table: {
    seats: (n) => n.slice(3, 5).map(boxOf),
    seat: ["wood", 450],
    top: ["wood", 750],
    sizes: [
      [1800, 1500],
      [1500, 1800],
      [2417.3, 1512.7],
    ],
  },
};

const ROOM = `wall id=w exterior thickness 200 { (0,0) (12000,0) (12000,12000) (0,12000) close } room id=r at (0,0) size 12000x12000`;
/** Every way a piece is written; each gives a plan with `piece` in it once. */
const POSES: Readonly<Record<string, (family: string, size: string) => string>> = {
  plain: (f, s) => `plan "t" { units mm ${ROOM} furniture ${f} id=p at (3000,2000) size ${s} }`,
  ...Object.fromEntries(
    [90, 180, 270].map((deg) => [
      `rotate ${deg}`,
      (f: string, s: string) =>
        `plan "t" { units mm ${ROOM} furniture ${f} id=p at (3000,2000) size ${s} rotate ${deg} }`,
    ]),
  ),
  mirror: (f, s) => `plan "t" { units mm ${ROOM} furniture ${f} id=p at (3000,2000) size ${s} mirror }`,
  "rotate 90 mirror": (f, s) =>
    `plan "t" { units mm ${ROOM} furniture ${f} id=p at (3000,2000) size ${s} rotate 90 mirror }`,
  "the piece written before the room and the walls": (f, s) =>
    `plan "t" { units mm furniture ${f} id=p at (3000,2000) size ${s} room id=r at (0,0) size 12000x12000 wall id=w exterior thickness 200 { (0,12000) (12000,12000) (12000,0) (0,0) close } }`,
  "in a mirrored component": (f, s) =>
    `plan "t" { units mm component c() { furniture ${f} at (300,200) size ${s} } ${ROOM} place c() as c1 at (3000,2000) mirror x }`,
  "in a component turned and mirrored": (f, s) =>
    `plan "t" { units mm component c() { furniture ${f} at (300,200) size ${s} } ${ROOM} place c() as c1 at (6000,6000) rotate 90 mirror y }`,
};

/** The symbol's drawn nodes, and the built piece's shells (slot, plan box in mm, height of its top). */
function bothSides(source: string) {
  const { ir, diagnostics } = core.resolvePlan(source);
  if (!ir) throw new Error(diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
  const nodes = core.toScene(ir).nodes.filter((n) => n.layer === "furniture");
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(r.refusal.code);
  const piece = r.scene.levels[0]?.furniture ?? [];
  expect(piece).toHaveLength(1);
  const shells = buildMesh(r.scene).nodes.find((n) => n.id === piece[0]?.id)?.shells ?? [];
  const floor = (r.scene.levels[0]?.elevation ?? 0) + 5000;
  const axis = (s: Shell, k: number) => s.positions.filter((_, i) => i % 3 === k);
  return {
    nodes,
    centre: (piece[0]?.centre ?? [0, 0]).map((v) => v / 1000) as [number, number],
    built: (slot: string, top: number): Box[] =>
      shells
        .filter((s) => s.slot === slot && Math.max(...axis(s, 1)) === floor + top * 1000)
        .map(
          (s): Box => [
            Math.min(...axis(s, 0)) / 1000,
            Math.max(...axis(s, 0)) / 1000,
            Math.min(...axis(s, 2)) / 1000,
            Math.max(...axis(s, 2)) / 1000,
          ],
        ),
  };
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.0015;
const sorted = (bs: readonly Box[]): Box[] =>
  [...bs].sort((a, b) => Math.round(a[0] + a[1] - b[0] - b[1]) || a[2] + a[3] - b[2] - b[3]);
const show = (b: Box): string =>
  `${(b[1] - b[0]).toFixed(2)}x${(b[3] - b[2]).toFixed(2)} at (${b[0].toFixed(2)},${b[2].toFixed(2)})`;

/**
 * A built seat is the drawn one, and may run on under the top, where a drawing seen from above hides
 * it: on at most one side, and never past the middle of the piece.
 */
function seatDiffers(drawn: Box, built: Box, [cx, cy]: readonly [number, number]): string | null {
  const off = [0, 1, 2, 3].filter((k) => !near(drawn[k] as number, built[k] as number));
  const why = `drawn ${show(drawn)}, built ${show(built)}`;
  if (off.length === 0) return null;
  if (off.length > 1) return why;
  const k = off[0] as number;
  const mid = k < 2 ? cx : cy;
  const [d, b] = [drawn[k] as number, built[k] as number];
  return k % 2 === 0 ? (b < d && b >= mid ? null : why) : b > d && b <= mid ? null : why;
}

describe("a symbol that draws its own seats is built as it is drawn (RM9.934)", () => {
  for (const [name, family] of Object.entries(FAMILIES)) {
    for (const [pose, write] of Object.entries(POSES)) {
      it(`${name}, ${pose}: the top and every seat are the plan's`, () => {
        const wrong: string[] = [];
        for (const [w, h] of family.sizes) {
          // `size` is the piece as it stands on the page: a quarter turn stands on end.
          const size = /rotate (90|270)/.test(pose) && !pose.includes("component") ? `${h}x${w}` : `${w}x${h}`;
          const { nodes, built, centre } = bothSides(write(name, size));
          const tops = built(...family.top);
          const top = boxOf(nodes[0]!);
          const madeTop = tops.length > 0 ? union(tops) : null;
          if (!madeTop || ![0, 1, 2, 3].every((k) => near(top[k] as number, madeTop[k] as number)))
            wrong.push(`${size} top: drawn ${show(top)}, built ${madeTop ? show(madeTop) : "none"}`);
          const drawn = sorted(family.seats(nodes));
          const made = sorted(built(...family.seat));
          expect(drawn.length).toBeGreaterThan(0);
          if (drawn.length !== made.length) wrong.push(`${size}: ${drawn.length} seats drawn, ${made.length} built`);
          else
            drawn.forEach((d, i) => {
              const why = seatDiffers(d, made[i] as Box, centre);
              if (why) wrong.push(`${size} seat ${i}: ${why}`);
            });
        }
        expect(wrong.join("\n")).toBe("");
      });
    }
  }
});
