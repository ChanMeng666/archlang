/** One plan written in the eight frames of a turn and a mirror, with its rooms as rectangles or as polygons (RM9.923). */
import type { Point } from "../../src/ast.js";
import { describe, lint } from "../../src/index.js";
import { rng } from "./order-shuffle.js";

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A plan in absolute numbers, so a turned plan is another file and no `place` is involved. */
export interface Drawn {
  walls: Array<{ id: string; thickness: number; points: Point[]; close?: boolean }>;
  /** `bite`: a corner cut off the floor, which makes an L of it. */
  rooms: Array<Box & { id: string; label: string; uses: string; bite?: Point[] }>;
  doors: Array<{ id: string; wall: string; at: Point; width: number }>;
  pieces: Array<Box & { name: string }>;
}
export type Spelling = "rectangle" | "polygon" | "reversed" | "extra vertex";

/** The eight frames: turned by a quarter `q` times, and mirrored first or not. */
export const FRAMES = [false, true].flatMap((mirror) => [0, 1, 2, 3].map((q) => ({ mirror, q })));
type Frame = (typeof FRAMES)[number];

const moved = ({ mirror, q }: Frame, p: Point): Point => {
  let { x, y } = mirror ? { x: -p.x, y: p.y } : p;
  for (let i = 0; i < q; i++) [x, y] = [-y, x];
  return { x: x + 0, y: y + 0 };
};
const ring = ({ x, y, w, h }: Box): Point[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const pt = (p: Point): string => `(${p.x},${p.y})`;

/** `plan` in `frame`, its rooms spelt as `how` says. */
export function written(plan: Drawn, frame: Frame, how: Spelling = "rectangle"): string {
  const at = (p: Point): Point => moved(frame, p);
  const box = (b: Box): string => {
    const ps = ring(b).map(at);
    const [x, y] = [Math.min(...ps.map((p) => p.x)), Math.min(...ps.map((p) => p.y))];
    const [w, h] = frame.q % 2 ? [b.h, b.w] : [b.w, b.h];
    return `at (${x},${y}) size ${w}x${h}`;
  };
  const floor = (r: Drawn["rooms"][number]): string => {
    let ps = (r.bite ?? ring(r)).map(at);
    if (how === "rectangle" && !r.bite) return box(r);
    if (how === "reversed") ps = [...ps].reverse();
    if (how === "extra vertex")
      ps = ps.flatMap((p, i) => {
        const n = ps[(i + 1) % ps.length]!;
        return [p, { x: (p.x + n.x) / 2, y: (p.y + n.y) / 2 }];
      });
    return `polygon ${ps.map(pt).join(" ")}`;
  };
  return [
    `plan "P" {`,
    ...plan.walls.map(
      (w) =>
        `  wall id=${w.id} ${w.close ? "exterior" : "partition"} thickness ${w.thickness} { ${w.points.map((p) => pt(at(p))).join(" ")}${w.close ? " close" : ""} }`,
    ),
    ...plan.rooms.map((r) => `  room id=${r.id} ${floor(r)} label "${r.label}" uses ${r.uses}`),
    ...plan.doors.map((d) => `  door id=${d.id} at ${pt(at(d.at))} width ${d.width} wall ${d.wall}`),
    ...plan.pieces.map((f) => `  furniture ${f.name} ${box(f)}`),
    `}`,
    ``,
  ].join("\n");
}

const WALK = new Set(["W_PATH_TOO_NARROW", "W_ROOM_NO_CLEAR_PATH", "W_CIRCUITOUS_PATH"]);
/** What `lint()` says of the walk, in the order it says it: no message here quotes a place on the page. */
export const verdict = (src: string): string[] =>
  lint(src)
    .filter((d) => WALK.has(d.code ?? ""))

    .map((d) => `${d.code} ${d.message}`);

/** Every number `describe()` gives of the walk. */
export const walk = (src: string): string => {
  const c = describe(src).circulation;
  return JSON.stringify(c && [c.rooms, c.routes, c.blocked, c.unmeasured]);
};

const PIECES: ReadonlyArray<[string, number, number]> = [
  ["bed", 1500, 2000],
  ["wardrobe", 1200, 600],
  ["sofa", 2000, 900],
  ["table", 1400, 800],
  ["cabinet", 1200, 500],
  ["armchair", 800, 800],
];

/** Two rooms in a row with furniture at random, every length a multiple of `step`. */
export function furnished(seed: number, step: number): Drawn {
  const r = rng(seed);
  const pick = (lo: number, hi: number): number =>
    step * (Math.ceil(lo / step) + Math.floor(r() * (Math.floor(hi / step) - Math.ceil(lo / step) + 1)));
  const [W, H] = [pick(5000, 7000), pick(3000, 4200)];
  const m = pick(2300, W - 2400);
  const pieces: Drawn["pieces"] = [];
  for (let k = 0; k < 4; k++) {
    const [name, a, b] = PIECES[Math.floor(r() * PIECES.length)]!;
    const [w, h] = r() < 0.5 ? [a, b] : [b, a];
    const [x0, x1] = r() < 0.5 ? [0, m] : [m, W];
    if (x1 - x0 < w + 300 || H < h + 300) continue;
    pieces.push({ name, x: pick(x0 + 100, x1 - w - 100), y: pick(100, H - h - 100), w, h });
  }
  const p = (x: number, y: number): Point => ({ x, y });
  return {
    walls: [
      { id: "s", thickness: 200, points: ring({ x: 0, y: 0, w: W, h: H }), close: true },
      { id: "m", thickness: 100, points: [p(m, 0), p(m, H)] },
    ],
    rooms: [
      { id: "a", label: "Living", uses: "living", x: 0, y: 0, w: m, h: H },
      { id: "b", label: "Bedroom", uses: "bedroom", x: m, y: 0, w: W - m, h: H },
    ],
    doors: [
      { id: "front", wall: "s", at: p(0, pick(700, H - 700)), width: 900 },
      { id: "inner", wall: "m", at: p(m, pick(700, H - 700)), width: 900 },
    ],
    pieces,
  };
}
