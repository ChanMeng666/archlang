/**
 * A worktop that turns a corner (`furniture worktop back …`, card RM9.1130): one cabinet run a segment of its back line.
 *
 * Every layer of a run (plinth, carcass, worktop, the worktop's bevelled front) is the strip between two lines laid
 * `from` and `to` across the piece from its back. Both lines turn at the same corners, so a run ends on the slant from
 * the corner at the back to the corner in front, and the next begins on that very face: they share its corners, lie
 * nowhere over each other and leave nothing between them. The heights and recesses are `cabinet`'s (`t0-kit.ts`), so a
 * straight counter beside it lines up.
 *
 * Bounded: a run is at most four strips and two parts a door, `MAX_DOORS` at most, and the core draws five segments at most.
 */
import { minOf } from "../many.js";
import type { BackLine, Pt, Um } from "../scene3d/types.js";
import { roundUm } from "../units.js";
import { clamp, MAX_DOORS, P, type Part, span } from "./t0-kit.js";
import type { Shell } from "./types.js";

const MM = 1000;
/** `cabinet`'s own, mm: the worktop's underside, the plinth's top, the recesses of the two and the doors' front. */
const UNDERSIDE = 870;
const PLINTH = 100;
const PLINTH_BACK = 70;
const CARCASS_BACK = 40;
const DOOR_BACK = 22;
const PULL_BACK = 8;
/** The bevel along the worktop's front: how far it runs back and down, and the flat left behind it. */
const BEVEL = 6;
const FLAT = 0.25;
/** A strip or a row of doors thinner than this is left out, as a part is (`clipPart`). */
const MIN = 1;

/** One row of doors and pulls: its parts about the middle of the row, +z the way it faces, the back line at z = 0. */
export interface DoorRow {
  parts: Part[];
  centre: Pt;
  /** The quarter turn that lays them on the plan, as `quarter` gives it. */
  turn: [number, number];
}

/** The way each segment faces, a unit vector along x or y. */
function facings({ points, side }: BackLine): Pt[] {
  const s = side === "left" ? 1 : -1;
  return points.slice(1).map((b, i): Pt => {
    const a = points[i] as Pt;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    return Math.abs(dx) >= Math.abs(dy) ? [0, Math.sign(dx) * s] : [-Math.sign(dy) * s || 0, 0];
  });
}

/** The corners of the line laid `by` µm across the piece. */
function laid(points: readonly Pt[], across: readonly Pt[], by: Um): Pt[] {
  return points.map(([x, y], i) => {
    const [u, v] = [across[i - 1], across[i]];
    return [x + ((u?.[0] ?? 0) + (v?.[0] ?? 0)) * by, y + ((u?.[1] ?? 0) + (v?.[1] ?? 0)) * by];
  });
}

/** The closed solid through rings of four corners each, one over the other. */
function through(rings: ReadonlyArray<{ z: Um; ring: readonly Pt[] }>, slot: NonNullable<Shell["slot"]>): Shell {
  const positions = rings.flatMap(({ z, ring }) => ring.flatMap(([x, y]) => [x, z, y]));
  const first = rings[0]?.ring ?? [];
  // Seen from above with y down the page, a ring of positive area is the one whose walls below look out.
  const turn = first.reduce((a, [x, y], i) => {
    const [p, q] = first[(i + 1) % 4] as Pt;
    return a + x * q - p * y;
  }, 0);
  const indices: number[] = [];
  const face = (a: number, b: number, c: number) => (turn > 0 ? indices.push(a, b, c) : indices.push(a, c, b));
  const top = 4 * (rings.length - 1);
  face(0, 1, 2);
  face(0, 2, 3);
  face(top, top + 2, top + 1);
  face(top, top + 3, top + 2);
  for (let k = 0; k < top; k += 4)
    for (let i = 0; i < 4; i++) {
      const [a, b] = [k + i, k + ((i + 1) % 4)];
      face(a, a + 4, b);
      face(b, a + 4, b + 4);
    }
  return { positions, indices, slot };
}

/** The layers of a run `D` mm deep, from the floor up: each strip's back and front, and its heights, mm. */
function layersOf(D: number, height: number) {
  const joint = D >= BEVEL + FLAT + MIN ? D - BEVEL - FLAT : D;
  const layers = [
    { slot: "rubber" as const, from: 0, to: D - PLINTH_BACK, low: 0, high: PLINTH },
    { slot: "paint" as const, from: 0, to: D - CARCASS_BACK, low: PLINTH, high: UNDERSIDE },
    { slot: "stone" as const, from: 0, to: joint, low: UNDERSIDE, high: height },
    { slot: "stone" as const, from: joint, to: D, low: UNDERSIDE, high: height, bevelled: true },
  ].filter((l) => l.to - l.from >= MIN);
  // A piece too shallow for a plinth stands on the floor with what is left of it.
  const lowest = minOf(layers.map((l) => l.low));
  return layers.map((l) => (l.low === lowest ? { ...l, low: 0 } : l));
}

/** The doors along each segment: from the face of the run across an inner corner, or round an outer one to its edge. */
function rowsOf({ points, depth }: BackLine, across: readonly Pt[]): DoorRow[] {
  const D = depth / MM;
  if (D - CARCASS_BACK < MIN) return [];
  return across.flatMap(([ux, uy], i): DoorRow[] => {
    const [a, b] = [points[i] as Pt, points[i + 1] as Pt];
    const long = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    const [ax, ay] = [Math.sign(b[0] - a[0]) * (uy === 0 ? 0 : 1), Math.sign(b[1] - a[1]) * (ux === 0 ? 0 : 1)];
    /** How far the neighbour's way takes the end in (an inner corner) or out. */
    const taken = (n: Pt | undefined, sign: number): Um => {
      const inward = n ? (n[0] * ax + n[1] * ay) * sign : 0;
      return inward > 0 ? depth : inward < 0 ? CARCASS_BACK * MM - depth : 0;
    };
    const [lo, hi] = [taken(across[i - 1], 1), long - taken(across[i + 1], -1)];
    const W = (hi - lo) / MM;
    if (W - 4 < MIN) return [];
    const parts = span(clamp(Math.round(W / 600), 1, MAX_DOORS), W / 2 - 2, 4).flatMap(([x0, x1]) => {
      const pull = Math.min((x1 - x0) * 0.45, 160) / 2;
      const c = (x0 + x1) / 2;
      return [
        P("paint", x0, x1, D - CARCASS_BACK, D - DOOR_BACK, PLINTH + 6, UNDERSIDE - 8),
        P("metal", c - pull, c + pull, D - DOOR_BACK, D - PULL_BACK, UNDERSIDE - 60, UNDERSIDE - 46, {
          axis: "x",
          round: true,
        }),
      ];
    });
    const mid = roundUm((lo + hi) / 2);
    return [{ parts, centre: [a[0] + ax * mid, a[1] + ay * mid], turn: [uy, 0 - ux] }];
  });
}

/** How many shells `bentCounter` and its rows come to, with no strip built. */
export function bentPartCount(line: BackLine, heightMm: number): number {
  const across = facings(line);
  const doors = rowsOf(line, across).reduce((n, r) => n + r.parts.length, 0);
  return across.length * layersOf(line.depth / MM, heightMm).length + doors;
}

/** The strips of every run, with the floor finish at `floor` (µm), and the doors `t0.ts` lays in front of them. */
export function bentCounter(line: BackLine, floor: Um, heightMm: number): { shells: Shell[]; rows: DoorRow[] } {
  const across = facings(line);
  const layers = layersOf(line.depth / MM, heightMm).map((l) => {
    const at = (by: number): Pt[] => laid(line.points, across, roundUm(by * MM));
    const back = at(l.from);
    const levels = [
      { z: l.low, back, front: at(l.to) },
      ...("bevelled" in l ? [{ z: l.high - BEVEL, back, front: at(l.to) }] : []),
      { z: l.high, back, front: at("bevelled" in l ? l.from + FLAT : l.to) },
    ];
    return { slot: l.slot, levels };
  });
  const shells = across.flatMap((_, i) =>
    layers.map(({ slot, levels }) =>
      through(
        levels.map(({ z, back, front }) => ({
          z: floor + z * MM,
          ring: [back[i] as Pt, back[i + 1] as Pt, front[i + 1] as Pt, front[i] as Pt],
        })),
        slot,
      ),
    ),
  );
  return { shells, rows: rowsOf(line, across) };
}
