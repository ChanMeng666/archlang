/** The one place the "read the other way round" rule is stated for a roof's and a roof window's change. */
import type { RoofChange, RoofWindowChange } from "../../src/diff-roofs.js";

const FLIP = { added: "removed", removed: "added" } as const;
const flip = <T extends string>(c: T): T => ((FLIP as Record<string, string>)[c] ?? c) as T;
const back = (o: { dx: number; dy: number }) => ({ dx: 0 - o.dx, dy: 0 - o.dy });

/** Swap every `…Before…`/`…After…` pair of figures (the ids are swapped by the callers). */
function swapSides(r: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) {
    out[k.includes("Before") ? k.replace("Before", "After") : k.replace("After", "Before")] = v;
  }
  return out;
}
const sorted = <T>(o: Record<string, unknown>): T =>
  Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))) as T;

/** `r` as the comparison run the other way reports it, its keys sorted (compare with {@link sortKeys}). */
export function invertRoof(r: RoofChange): RoofChange {
  const { id, idBefore, edges, offset, ...rest } = r;
  return sorted({
    ...swapSides(rest),
    change: flip(r.change),
    id: idBefore ?? id,
    ...(idBefore === undefined ? {} : { idBefore: id }),
    ...(offset ? { offset: back(offset) } : {}),
    ...(edges
      ? {
          edges: { top: 0 - edges.top, bottom: 0 - edges.bottom, left: 0 - edges.left, right: 0 - edges.right },
        }
      : {}),
  });
}

export function invertRoofWindow(w: RoofWindowChange): RoofWindowChange {
  const { id, idBefore, roof, roofBefore, offset, ...rest } = w;
  return sorted({
    ...swapSides(rest),
    change: flip(w.change),
    id: idBefore ?? id,
    ...(idBefore === undefined ? {} : { idBefore: id }),
    roof: roofBefore ?? roof,
    ...(roofBefore === undefined ? {} : { roofBefore: roof }),
    ...(offset ? { offset: back(offset) } : {}),
  });
}

export const sortKeys = <T extends object>(o: T): T => sorted<T>(o as Record<string, unknown>);
