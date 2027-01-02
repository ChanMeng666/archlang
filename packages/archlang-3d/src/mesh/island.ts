/**
 * An island with stools along one side (card RM9.957): the worktop and the cabinets raised from their own outlines, and
 * a stool at each of the core's middles. Both heights are the catalogue pieces' own (`T0_HEIGHT_MM`), a drafting
 * default the ledger records.
 */
import type { Furniture, FurnitureSeating, Polygon, Pt } from "../scene3d/types.js";
import { roundUm } from "../units.js";
import { prism, rect } from "./extrude.js";
import { planArea } from "./slab.js";
import type { Shell } from "./types.js";

/** The side of the square of floor a stool takes, mm: the core's. */
export const STOOL_MM = 400;
/** How high the worktop's underside is, mm. Its top is the island's `T0_HEIGHT_MM`. */
export const WORKTOP_UNDERSIDE_MM = 870;

const MM = 1000;

/** The unit vector along the seated side. A stool's own width runs along it. */
function along({ edge: [a, b] }: FurnitureSeating): Pt {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
}

/** The worktop, the cabinets and every stool, with the floor finish at `floor` (µm); `stool` is one in its own frame. */
export function islandShells(
  seating: FurnitureSeating,
  floor: number,
  heightMm: number,
  stool: readonly (Shell | null)[],
): Array<Shell | null> {
  const [c, s] = along(seating);
  const raise = (ring: Pt[], from: number, to: number, slot: NonNullable<Shell["slot"]>): Shell | null => {
    const shell = prism({ outer: ring }, floor + from * MM, floor + to * MM);
    return shell && { ...shell, slot };
  };
  return [
    raise(seating.cabinet, 0, WORKTOP_UNDERSIDE_MM, "paint"),
    raise(seating.top, WORKTOP_UNDERSIDE_MM, heightMm, "stone"),
    ...seating.stools.flatMap(([x, y]) =>
      stool.map(
        (part) =>
          part && {
            ...part,
            positions: part.positions.map((v, i, all) => {
              if (i % 3 === 1) return floor + v;
              const [u, w] = [all[i - (i % 3)] as number, all[i - (i % 3) + 2] as number];
              return i % 3 === 0 ? roundUm(x + u * c - w * s) : roundUm(y + u * s + w * c);
            }),
          },
      ),
    ),
  ];
}

/** Whether the worktop fills the box `size` round it, to a micrometre a side. */
export function fillsItsBox({ top }: FurnitureSeating, { w, d }: Furniture["size"]): boolean {
  return w * d - planArea([{ outer: top }]) <= 2 * (w + d);
}

/** The floor a piece stands on, one outline each: its own outline or its box, or an island's worktop and the square under each stool. */
export function standsOn(f: Furniture): Polygon[] {
  if (!f.seating) {
    if (f.outline) return [{ outer: f.outline }];
    const [x, y] = f.centre;
    const { w, d } = f.size;
    return [rect(x - w / 2, y - d / 2, x + w / 2, y + d / 2)];
  }
  const [c, s] = along(f.seating);
  const half = (STOOL_MM / 2) * MM;
  const corners = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ] as const;
  return [
    { outer: f.seating.top },
    ...f.seating.stools.map(([x, y]) => ({
      outer: corners.map(([u, w]): Pt => [roundUm(x + u * c - w * s), roundUm(y + u * s + w * c)]),
    })),
  ];
}
