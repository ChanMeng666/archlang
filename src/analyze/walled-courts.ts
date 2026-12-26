/**
 * The open air a storey's own walls close in (card RM9.613): a door onto it is no way into the building.
 *
 * The regions are the holes {@link wallFaces} reads, the ones `describe({ facts: ["egress"] })` calls a
 * courtyard (`egress-walk.ts`), so `access` and `egress` say one thing of a door. A region is shut unless
 *
 * - a door or cased opening with no room on either face (a gate in a garden wall) joins it to the outside,
 *   or to a region that is not shut. Two shut regions with a gate between them are one, under one key;
 * - a stair, lift or escalator stands in it, in no room: it leads out, as on any closed ground (RM1.3e).
 *
 * A gap in the walls leaves no hole. Fences and water close nothing here. A storey past `wallFaces`' caps has
 * no shut region: each of its doors is read as it always was.
 */

import type { Point } from "../ast.js";
import { outdoorRing } from "../elements/outdoor.js";
import { wallFaceProbes } from "../geometry.js";
import type { Edge } from "../geometry/band.js";
import type { GridBox } from "../geometry/grid-index.js";
import { crossPoints } from "../geometry/joinery.js";
import { pointInPolygon } from "../geometry/polygon.js";
import type { RDoor, ResolvedPlan, ROpening, ROutdoor } from "../ir.js";
import { boardedFlight, verticalsOf } from "../vertical.js";
import { outwardProbe } from "./connectors.js";
import { wallFaces } from "./wall-faces.js";

/** A storey's shut courts. */
export interface WalledCourts {
  /** Is there one at all? */
  any: boolean;
  /**
   * The key of the shut court `p` stands in. As `egress` names a courtyard: the `outdoor` surface the first
   * connector into it opens onto, when no other court is named so, else `@<that connector>`. A court no
   * connector opens into has a key that names nothing (`@`, before the `#`).
   */
  at(p: Point): string | undefined;
  /** The stretches of the line `a`–`b` in a shut court, as `StoreyGround.closedAlong` gives them. */
  along(a: Point, b: Point): Array<{ from: number; to: number; key: string }>;
}

const NONE: WalledCourts = { any: false, at: () => undefined, along: () => [] };

/** Read one storey's shut courts. `onFloor` says whether a point is on a room's floor. */
export function walledCourts(
  ir: ResolvedPlan,
  outdoors: readonly ROutdoor[],
  onFloor: (p: Point) => boolean,
): WalledCourts {
  const wf = wallFaces(ir.walls);
  if (wf === null || "refused" in wf || wf.faces.length === 0) return NONE;
  // Union-find over the regions, and one more for the outside.
  const OUTSIDE = wf.faces.length;
  const parent = Array.from({ length: OUTSIDE + 1 }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const join = (a: number, b: number): void => {
    parent[find(a)] = find(b);
  };
  /** The region of `p`; undefined on a wall's body. */
  const regionAt = (p: Point): number | undefined => {
    const k = wf.faceAt(p);
    return k >= 0 ? k : wf.solid(p) ? undefined : OUTSIDE;
  };
  const connectors = [
    ...ir.elements.filter((e): e is RDoor => e.kind === "door"),
    ...ir.elements.filter((e): e is ROpening => e.kind === "opening"),
  ];
  const into: Array<{ id: string; p: Point; region: number }> = [];
  for (const c of connectors) {
    if (!c.host) continue;
    const { plus, minus } = wallFaceProbes(c.host, c.at, Math.max(c.host.thickness, 1));
    if (onFloor(plus) || onFloor(minus)) {
      const p = outwardProbe(c, onFloor)?.p;
      const region = p && regionAt(p);
      if (p && region !== undefined) into.push({ id: c.id, p, region });
      continue;
    }
    const [a, b] = [regionAt(plus), regionAt(minus)];
    if (a !== undefined && b !== undefined) join(a, b);
  }
  for (const v of verticalsOf(ir)) {
    const f = boardedFlight(v);
    const c = { x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 };
    const region = onFloor(c) ? undefined : regionAt(c);
    if (region !== undefined) join(region, OUTSIDE);
  }
  const shut = (region: number): boolean => find(region) !== find(OUTSIDE);
  if (!wf.faces.some((_, k) => shut(k))) return NONE;

  /** Per shut court a connector opens into, in connector order: the surface there, and that connector. */
  const first = new Map<number, { surface: string | undefined; via: string }>();
  const times = new Map<string, number>();
  for (const { id, p, region } of into) {
    if (!shut(region) || first.has(find(region))) continue;
    const surface = outdoors.find((o) => pointInPolygon(p.x, p.y, outdoorRing(o)))?.id;
    first.set(find(region), { surface, via: id });
    if (surface !== undefined) times.set(surface, (times.get(surface) ?? 0) + 1);
  }
  const keyOf = (region: number | undefined): string | undefined => {
    if (region === undefined || !shut(region)) return undefined;
    const c = first.get(find(region));
    if (!c) return `@#${find(region)}`;
    return c.surface !== undefined && times.get(c.surface) === 1 ? c.surface : `@${c.via}`;
  };

  let edges: Array<{ e: Edge; box: GridBox }> | undefined;
  const known = new Map<string, ReturnType<WalledCourts["along"]>>();
  return {
    any: true,
    at: (p) => keyOf(regionAt(p)),
    along: (a, b) => {
      const name = `${a.x},${a.y},${b.x},${b.y}`;
      const had = known.get(name);
      if (had) return had;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const l2 = dx * dx + dy * dy;
      const out: ReturnType<WalledCourts["along"]> = [];
      if (!(l2 > 0)) return out;
      // Cut the line wherever a wall's face may cross it: between two cuts it stands in one region.
      edges ??= wf.outline.flatMap((loop) => loop.map((e) => ({ e, box: edgeBox(e) })));
      const line: Edge = { t: "line", a, b };
      const own = edgeBox(line);
      const cuts = [0, 1];
      for (const { e, box } of edges) {
        if (box.minX > own.maxX || own.minX > box.maxX || box.minY > own.maxY || own.minY > box.maxY) continue;
        for (const q of crossPoints(line, e)) {
          const t = ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2;
          if (t > 0 && t < 1) cuts.push(t);
        }
      }
      cuts.sort((p, q) => p - q);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const [from, to] = [cuts[i]!, cuts[i + 1]!];
        if (to - from < 1e-9) continue;
        const m = (from + to) / 2;
        const key = keyOf(regionAt({ x: a.x + dx * m, y: a.y + dy * m }));
        if (key === undefined) continue;
        const last = out.at(-1);
        if (last && last.key === key && from - last.to < 1e-9) last.to = to;
        else out.push({ from, to, key });
      }
      known.set(name, out);
      return out;
    },
  };
}

/** A box round an edge: a filter only, so an arc's is its whole circle's. */
function edgeBox(e: Edge): GridBox {
  if (e.t === "arc") {
    const { center: c, r } = e.arc;
    return { minX: c.x - r, minY: c.y - r, maxX: c.x + r, maxY: c.y + r };
  }
  return {
    minX: Math.min(e.a.x, e.b.x),
    minY: Math.min(e.a.y, e.b.y),
    maxX: Math.max(e.a.x, e.b.x),
    maxY: Math.max(e.a.y, e.b.y),
  };
}
