/**
 * The outlines of the flat pieces in the 3D preview (the floors and the site's surfaces), browser-safe
 * and pure: no line on the seam where two pieces of one finish meet at one height.
 *
 * Why not three.js's `EdgesGeometry` per node: each room's floor is its own thin prism
 * (`mesh/build.ts`), so outlining each on its own drew its whole rim, also where it runs on into the
 * next room's floor in the same finish with no wall over the seam (an `open between`, a room split
 * into zones): a line across the floor, in line with the walls it continues. Where the finishes
 * differ (timber against tile) the line stays: the floor really changes there. A site surface
 * (`outdoor`) beside another of its colour is the same case.
 *
 * How: a node's edges are `EdgesGeometry`'s at 30° (an edge of one triangle, or of two whose normals
 * differ by more than 30°). Two flat nodes are partners when they are of one kind, one finish or
 * colour, one lift and span one height range. Each horizontal edge is cut where a partner's
 * horizontal edge at the same height lies along it on the same plan line (`planLine`); the overlap is
 * the seam. A node's own pieces (a room's floor cut round a void) cut each other the same way, and
 * that seam is never drawn: the node rises as one piece. A vertical edge (the prism's thin side, at a
 * corner) is a seam when, with the seams left out, the outline at its plan point stops or runs on
 * within 30°: no corner is left there.
 *
 * A seam is drawn by its node until every partner it meets stands at full height (`FlatLines.shared`;
 * `mount.ts` picks per frame): the replay raises each node on its own, so until then each one's rim is
 * whole.
 *
 * Coordinates are integer micrometres (Mesh3D's contract): every comparison is exact, and every list
 * is built in node, edge and place order, so the result depends on no `Map` or `Set` iteration order.
 */
import { det, type LineSource, nearlyFlat, planLine } from "./wall-lines.js";
import { pushAll } from "../many.js";

/** A flat node as the replay carries it (`ReplayNode`). */
export interface FlatSource extends LineSource {
  lift?: number;
  finish?: string;
  colour?: string;
}

/** A flat node's outline: `own` always drawn, each `shared` run while one of its `partners` is not up. */
export interface FlatLines {
  /** Flat `[x, y, z, …]` in µm, a segment per six numbers. */
  own: number[];
  /** Seams, by the partners (node indices, ascending) whose standing hides them. */
  shared: Array<{ partners: number[]; positions: number[] }>;
}

/** Whether `flatLines` outlines this node: a floor or a site surface (a fence is edgeless). */
export function takesFlatLines(n: { kind: string }): boolean {
  return n.kind === "floor" || n.kind === "outdoor";
}

type P3 = readonly [number, number, number];

interface Seg {
  a: P3;
  b: P3;
}

const ptKey = (p: P3) => `${p[0]},${p[1]},${p[2]}`;

/**
 * Its edges as `EdgesGeometry(geo, 30)` keeps them, step for step on the exact coordinates: per
 * triangle in order (a degenerate one skipped), an edge meeting its reverse already seen is kept when
 * the two normals differ by 30° or more and is then closed; an edge not seen is opened; an edge still
 * open at the end (a rim, or one that more than two triangles share) is kept.
 */
export function featureEdges(n: LineSource): Seg[] {
  const at = (v: number): P3 => [
    n.positions[v * 3] as number,
    n.positions[v * 3 + 1] as number,
    n.positions[v * 3 + 2] as number,
  ];
  const out: Seg[] = [];
  const open = new Map<string, { a: P3; b: P3; normal: P3 } | null>();
  for (let i = 0; i + 2 < n.indices.length; i += 3) {
    const p = [at(n.indices[i] as number), at(n.indices[i + 1] as number), at(n.indices[i + 2] as number)] as const;
    const keys = p.map(ptKey);
    if (keys[0] === keys[1] || keys[1] === keys[2] || keys[2] === keys[0]) continue;
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]] as const;
    const w = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]] as const;
    const normal: P3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (let k = 0; k < 3; k++) {
      const a = p[k] as P3;
      const b = p[(k + 1) % 3] as P3;
      const hash = `${keys[k]}_${keys[(k + 1) % 3]}`;
      const reverse = `${keys[(k + 1) % 3]}_${keys[k]}`;
      const sibling = open.get(reverse);
      if (sibling) {
        if (!within30(normal, sibling.normal)) out.push({ a, b });
        open.set(reverse, null);
      } else if (!open.has(hash)) open.set(hash, { a, b, normal });
    }
  }
  for (const e of open.values()) if (e) out.push({ a: e.a, b: e.b });
  return out;
}

/** Whether two face normals differ by less than 30° (`EdgesGeometry` keeps an edge at 30° or more). */
function within30(p: P3, q: P3): boolean {
  const d = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const lp = Math.hypot(p[0], p[1], p[2]);
  const lq = Math.hypot(q[0], q[1], q[2]);
  return lp > 0 && lq > 0 && d > Math.cos(Math.PI / 6) * lp * lq;
}

/** A horizontal edge on its plan line: places `t0 < t1` and the points there. */
interface Run {
  node: number;
  y: number;
  key: string;
  t0: number;
  t1: number;
  p0: P3;
  p1: P3;
}

function runOf(node: number, s: Seg): Run {
  const line = planLine(s.a[0], s.a[2], s.b[0], s.b[2]);
  const tOf = (p: P3) => (line.dx !== 0 ? p[0] : p[2]);
  const [p0, p1] = tOf(s.a) < tOf(s.b) ? [s.a, s.b] : [s.b, s.a];
  return { node, y: s.a[1], key: `${s.a[1]}|${line.key}`, t0: tOf(p0), t1: tOf(p1), p0, p1 };
}

/** The point at place `t` of run `r` (`t` is one of the places the runs on its line end at). */
function pointAt(r: Run, t: number, ends: ReadonlyMap<number, P3>): P3 {
  if (t === r.t0) return r.p0;
  if (t === r.t1) return r.p1;
  return ends.get(t) as P3;
}

/**
 * Each flat node's outline (`takesFlatLines`), `undefined` for every other node. A node of one
 * piece with no partner keeps exactly `EdgesGeometry`'s edges, as `own`.
 */
export function flatLines(nodes: readonly FlatSource[]): Array<FlatLines | undefined> {
  const out: Array<FlatLines | undefined> = nodes.map(() => undefined);
  const edges: Seg[][] = nodes.map(() => []);
  const bodyKey: Array<string | undefined> = nodes.map(() => undefined);
  const yTop: number[] = nodes.map(() => 0);
  for (const [i, n] of nodes.entries()) {
    if (!takesFlatLines(n) || n.positions.length === 0) continue;
    edges[i] = featureEdges(n);
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 1; k < n.positions.length; k += 3) {
      lo = Math.min(lo, n.positions[k] as number);
      hi = Math.max(hi, n.positions[k] as number);
    }
    yTop[i] = hi;
    bodyKey[i] = `${n.kind}|${n.finish ?? ""}|${n.colour ?? ""}|${n.lift ?? 0}|${lo}|${hi}`;
    out[i] = { own: [], shared: [] };
  }

  // Every horizontal run of every flat node, by its height and plan line.
  const runs: Run[][] = nodes.map(() => []);
  const onLine = new Map<string, Run[]>();
  for (const [i, es] of edges.entries()) {
    for (const s of es) {
      if (s.a[1] !== s.b[1]) continue;
      const r = runOf(i, s);
      runs[i]?.push(r);
      const list = onLine.get(r.key);
      if (list) list.push(r);
      else onLine.set(r.key, [r]);
    }
  }

  // Cut each horizontal run where a partner's run lies along it.
  const kept: Run[] = [];
  /** By plan point at a height: the partners whose seams end or pass there. */
  const seamAt = new Map<string, Set<number>>();
  const noteSeam = (p: P3, partner: number) => {
    const k = ptKey(p);
    const s = seamAt.get(k);
    if (s) s.add(partner);
    else seamAt.set(k, new Set([partner]));
  };
  for (const [i, rs] of runs.entries()) {
    const fix = out[i];
    if (!fix) continue;
    for (const r of rs) {
      // A partner's run, or another of this node's own (a room's floor cut into pieces round a void).
      const cover = (onLine.get(r.key) ?? []).filter(
        (q) => (q.node !== i ? bodyKey[q.node] === bodyKey[i] : q !== r) && q.t0 < r.t1 && q.t1 > r.t0,
      );
      if (cover.length === 0) {
        pushAll(fix.own, [...r.p0, ...r.p1]);
        kept.push(r);
        continue;
      }
      const ends = new Map<number, P3>();
      for (const q of cover) {
        ends.set(q.t0, q.p0);
        ends.set(q.t1, q.p1);
      }
      const ts = [...new Set([r.t0, r.t1, ...cover.flatMap((q) => [q.t0, q.t1])])]
        .filter((t) => t >= r.t0 && t <= r.t1)
        .sort((a, b) => a - b);
      for (let k = 0; k + 1 < ts.length; k++) {
        const t0 = ts[k] as number;
        const t1 = ts[k + 1] as number;
        const p0 = pointAt(r, t0, ends);
        const p1 = pointAt(r, t1, ends);
        const by = cover
          .filter((q) => q.t0 <= t0 && q.t1 >= t1)
          .map((q) => q.node)
          .sort((a, b) => a - b)[0];
        if (by === undefined) {
          pushAll(fix.own, [...p0, ...p1]);
          kept.push({ ...r, t0, t1, p0, p1 });
        } else {
          // A seam inside one node is never drawn: the node rises as one piece.
          if (by !== i) pushShared(fix, [by], [...p0, ...p1]);
          noteSeam(p0, by);
          noteSeam(p1, by);
        }
      }
    }
  }

  // The outline left at a plan point at a height: the directions it leaves the point in. The kept
  // runs are looked up by the grid cells (`CELL`) their boxes cover, so a point meets only its
  // neighbours, never every run of the storey. A slanted run whose box covers more than `WIDE` cells
  // (it grows with the square of the run's length) goes in one list per height and kind that every
  // lookup reads instead, so the index stays linear in the runs' lengths.
  const CELL = 1_000_000;
  const WIDE = 64;
  const wideIn = new Map<string, Run[]>();
  const cellKey = (y: number, body: string, cx: number, cz: number) => `${y}|${body}|${cx}|${cz}`;
  const keptIn = new Map<string, Run[]>();
  for (const r of kept) {
    const body = bodyKey[r.node] as string;
    const [x0, x1] = [Math.min(r.p0[0], r.p1[0]), Math.max(r.p0[0], r.p1[0])];
    const [z0, z1] = [Math.min(r.p0[2], r.p1[2]), Math.max(r.p0[2], r.p1[2])];
    const nx = Math.floor(x1 / CELL) - Math.floor(x0 / CELL) + 1;
    const nz = Math.floor(z1 / CELL) - Math.floor(z0 / CELL) + 1;
    if (nx > 1 && nz > 1 && nx * nz > WIDE) {
      const k = `${r.y}|${body}`;
      const list = wideIn.get(k);
      if (list) list.push(r);
      else wideIn.set(k, [r]);
      continue;
    }
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const k = cellKey(r.y, body, cx, cz);
        const list = keptIn.get(k);
        if (list) list.push(r);
        else keptIn.set(k, [r]);
      }
  }
  /** Whether the outline left at `p` stops there or runs on, turning by less than 30° (no corner). */
  const noCorner = (p: P3, body: string): boolean => {
    const dirs: Array<[number, number]> = [];
    // Every run through `p` is in `p`'s own cell (its box holds `p`), or among the wide ones.
    const near = [
      ...(keptIn.get(cellKey(p[1], body, Math.floor(p[0] / CELL), Math.floor(p[2] / CELL))) ?? []),
      ...(wideIn.get(`${p[1]}|${body}`) ?? []),
    ];
    for (const r of near) {
      const dx = r.p1[0] - r.p0[0];
      const dz = r.p1[2] - r.p0[2];
      if (det(dx, dz, p[0] - r.p0[0], p[2] - r.p0[2]) !== 0) continue;
      const tp = r.p0[0] !== r.p1[0] ? p[0] : p[2];
      if (tp < r.t0 || tp > r.t1) continue;
      if (tp > r.t0) dirs.push([-dx, -dz]);
      if (tp < r.t1) dirs.push([dx, dz]);
    }
    if (dirs.length === 0) return true;
    if (dirs.length !== 2) return false;
    const [u, v] = dirs as [[number, number], [number, number]];
    // Leaving `p` in `u` and `v`: a straight run has `v = −u`; a bend under 30° keeps them near it.
    return nearlyFlat(u, [-v[0], -v[1]], 1, 1);
  };

  // A vertical edge: a seam where no corner is left at its top.
  for (const [i, es] of edges.entries()) {
    const fix = out[i];
    const body = bodyKey[i];
    if (!fix || body === undefined) continue;
    for (const s of es) {
      if (s.a[1] === s.b[1]) continue;
      const vertical = s.a[0] === s.b[0] && s.a[2] === s.b[2];
      const top: P3 = s.a[1] > s.b[1] ? s.a : s.b;
      const partners = vertical && top[1] === yTop[i] ? seamAt.get(ptKey(top)) : undefined;
      if (partners && partners.size > 0 && noCorner(top, body)) {
        const others = [...partners].filter((j) => j !== i).sort((a, b) => a - b);
        if (others.length > 0) pushShared(fix, others, [...s.a, ...s.b]);
      } else pushAll(fix.own, [...s.a, ...s.b]);
    }
  }
  return out;
}

function pushShared(fix: FlatLines, partners: number[], seg: number[]): void {
  const key = partners.join(",");
  const at = fix.shared.find((s) => s.partners.join(",") === key);
  if (at) pushAll(at.positions, seg);
  else fix.shared.push({ partners, positions: seg });
}

/**
 * Whether a seam is drawn this frame: until every partner it meets is shown at full height
 * (`standing(j)`: node `j` shown and risen, `rise >= 1`). The one place this rule lives: `mount.ts`'s
 * `draw` and the tests call it.
 */
export function seamShown(partners: readonly number[], standing: (j: number) => boolean): boolean {
  return !partners.every(standing);
}
