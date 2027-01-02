/**
 * The vertical prisms a Mesh3D is built of, kept as they are extruded (card DS13): a section or an
 * elevation reads a plan polygon between two heights, which a shell's triangles no longer say. The
 * mesh builder writes into a {@link SolidSink} beside every shell it makes; no shell, node or ledger
 * row of the mesh reads it back, so a build with a sink and one without are the same bytes.
 *
 * A shell the builder did not tell the sink about (a piece of furniture, a sloped roof) is counted in
 * {@link LeftOut}, never dropped silently. Some of those it knows sloping pieces of ({@link SolidSink.drawn}). A stair is told as the solids a section draws it as (`stairParts`), not
 * as its shells.
 *
 * One height under one sloped roof. A wall or a post that follows a roof has a sloping top, which no
 * prism has. Everything under one roof stops at the lowest its underside gets over the outer walls there
 * ({@link RoofStop}): the gables, the inner walls, the posts, and the doors, windows and trim in them.
 * An inner wall under the ridge kept to its own lowest top would stand up over the eaves with no roof
 * drawn to hide it, and a window would hang over a wall that stops below it.
 */
import type { Level, Polygon, Pt, Roof, Um } from "../scene3d/types.js";
import { tidyRings } from "./extrude.js";
import {
  areaUnder,
  isRoofWindow,
  type Overhead,
  OVERLAP_MIN_UM2,
  RoofCuts,
  type RoofField,
  roofField,
  type WallPart,
} from "./roof.js";
import { cutUnder, planArea } from "./slab.js";
import { type DrawnAs, type PlanePiece, planePieces, type Slope, type TopPiece } from "./sloped-pieces.js";
import type { StairPart } from "./stair.js";
import type { MeshNode, NodeKind, Shell } from "./types.js";
import { pushAll } from "../many.js";

/**
 * A foot that slopes: below it a {@link Solid} is not, so its underside is a soffit (card DS15;
 * `docs/plans/drawing-set/design/section.md` § 9). `plane`: level across the line from `from` to `to`, at
 * `z0` through `from` and `z1` through `to`. `fan`: swept by level lines through `apex`, at `z0` along the
 * line to `from` and `z1` along the one to `to`; between them a line's height goes with its share of the two
 * unit directions (`section/foot.ts`). Feet that name one `stair` are one soffit: no line is drawn between them. A {@link Solid.head}'s name does the same
 * for the tops of one plane.
 *
 * Its conditions (`footFault`, `section/foot.ts`, says which one a solid breaks): every number finite; the
 * ring convex, going round once, with no holes; a plane's `from` not its `to`; a fan's `from` and `to` not its
 * apex, the two less than 180° apart, its apex a corner of its ring and the ring inside the wedge between them.
 * And of footed solids together: no two whose moving phases share a band overlap in plan, except along shared
 * sides, whatever stair they belong to, since two moving edges crossing are not looked for (`section/sloped.ts`).
 * A view checks both before anything else (`leftOutOf`) and leaves out every solid of a stair that breaks one,
 * so a stair is drawn whole or not at all. Not checked: a fan spans one riser, the height it is read four times
 * over (§ 9.3); `stair` names one stair in the whole building, every storey's (it is made from the stair's node
 * key). Two footed solids whose `stair` is undefined are of two different stairs.
 */
export type Foot =
  | { kind: "plane"; from: Pt; to: Pt; z0: Um; z1: Um; stair?: string }
  | { kind: "fan"; apex: Pt; from: Pt; to: Pt; z0: Um; z1: Um; stair?: string };

/** One vertical prism: the region inside `rings` (even-odd) from `z0` to `z1`, whole micrometres. */
export interface Solid {
  /** The Mesh3D node it belongs to (`MeshNode.key`); a node holds several. */
  key: string;
  level: number;
  kind: NodeKind;
  id: string;
  /** The outer ring first, then the holes, as `prism` extrudes them. */
  rings: Pt[][];
  z0: Um;
  z1: Um;
  /** Present on a solid whose underside slopes; without it the solid is the prism above. */
  foot?: Foot;
  /**
   * Present on a solid whose top slopes (card RM9.452): a plane it stays below, `z1` no lower than its highest point
   * over the ring or a level top that cuts it. A solid with a sloping foot too has the foot nowhere above the head: a
   * piece of roof has the two parallel, a board at a dormer's side (card RM9.453) has them slope apart.
   */
  head?: Extract<Foot, { kind: "plane" }>;
  /**
   * What is left out with it, where a view leaves it out: a roof goes with all its planes. Without it, its stair, or
   * itself. What belongs to a roof and is no plane of it (a dormer's side, a roof window) names the roof and has a `key`
   * of its own: it goes with the roof, never the roof with it. A roof window's is of kind `window`, as it is drawn.
   */
  whole?: string;
}

export type LeftOutWhy = "not-collected" | "under-slope" | "demolished";

/** What of one mesh node is in no {@link Solid}. */
export interface LeftOut {
  key: string;
  level: number;
  kind: NodeKind;
  id: string;
  part?: string;
  why: LeftOutWhy;
  /** How many of the node's shells it is about. */
  shells: number;
  /** `under-slope` only: the lowest height left out, and the highest (µm). */
  from?: Um;
  to?: Um;
}

/** Where what stands under one sloped roof stops. */
export interface RoofStop {
  level: number;
  /** The roof's id. */
  roof: string;
  /** Under the roof's wall dormers only (card RM9.430): which of them, from 1. The rest of the roof has a stop of its own. */
  dormer?: number;
  /** The one height (µm, on the scene's z). */
  at: Um;
  /** Nothing that follows a roof on its storey is left: those walls and posts are inside it. A wall with its own height is not asked. */
  inside: boolean;
}

/** What stands under the roofs and the roofs themselves, none of it cut to one height, and what is in no solid. */
export interface Standing {
  solids: Solid[];
  leftOut: LeftOut[];
}

interface Made {
  poly: Polygon;
  z0: Um;
  z1: Um;
  /** Present on a solid that follows a roof, `z1` its highest top: its lowest, and its top where no roof is over it. */
  follows?: {
    low: Um;
    outside: Um | undefined;
    /** The part of a post that the storey above stops, while another part of it goes up to the roof (card RM9.418). */
    capped: boolean;
    /** Its top in convex pieces, as the mesh cut it. */
    pieces?: readonly TopPiece[];
  };
}

/** A piece of a solid's plan and the roofs it stands under: one, none, or several where it could not be cut. */
interface Piece {
  poly: Polygon;
  roofs: number[];
  low?: Um;
  high?: Um;
}

interface Cover {
  roof: Overhead;
  dormer?: number;
  field: RoofField;
  region: Polygon[];
}

/** The part of a roof's node that closes a dormer's sides, and a wing's eaves over a lower roof (`cheekBoards`). */
export const CHEEK = "cheek";
const OPENINGS: ReadonlySet<NodeKind> = new Set<NodeKind>(["door", "window", "opening"]);
/** The core's word for a wall on the building's outside. */
const OUTER = "exterior";
const least = (xs: readonly number[]): number => xs.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);

/** Node `key`'s name for its surface in the plane `s`: one surface wherever it is cut. */
const named = (key: string, { from, to, z0, z1 }: Slope): string => [key, ...from, ...to, z0, z1].join(" ");

/** Whether two roofs over a storey share a wall there, which then follows the higher. */
const sharing = (a: Overhead, b: Overhead): boolean =>
  a.level === b.level &&
  [[a, b] as const, [b, a] as const].some(([r, o]) => r.higherWith?.has(o.id) || r.sharesWith?.includes(o.id));

/** The lowest of the heights `at` gives for `roofs`; `undefined` under none. */
const lowest = (at: readonly number[], roofs: readonly number[]): number | undefined =>
  roofs.length > 0 ? least(roofs.map((r) => at[r] as number)) : undefined;

/** Collects the prisms of one build. Looked up by shell, never iterated. */
export class SolidSink {
  readonly solids: Solid[] = [];
  readonly leftOut: LeftOut[] = [];
  /** How far an opening went to the ground with its wall, µm, by its id and storey as a ledger row names them. */
  readonly down = new Map<string, Um>();
  readonly roofStops: RoofStop[] = [];
  /** Everything as the mesh has it (card RM9.452); the roofs join it last (`withRoofs`). */
  readonly standing: Standing = { solids: [], leftOut: [] };
  private readonly roofs = new Map<string, { level: number; roof: Roof; e: Um; openings: readonly Polygon[] }>();
  private readonly made = new WeakMap<Shell, Made | "with-the-first">();
  /** The pieces of shells that are in no solid of {@link standing} (`drawn`). */
  private readonly pieces = new WeakMap<Shell, readonly PlanePiece[]>();
  /** By node, how many of its shells {@link pieces} has, and the solids they are. */
  private readonly details = new Map<string, { shells: number; roof?: string; solids: Solid[] }>();
  /** The keys of the stair nodes a section draws as their own solids (`stair`). */
  private readonly stairs = new Set<string>();
  /** The nodes of a storey with a sloped roof, until it ends: its roofs' heights need every one of them. */
  private held: MeshNode[] = [];
  private sloped = false;
  private readonly parts = new WeakMap<Polygon, WallPart[]>();
  private readonly lintels = new Map<string, WallPart[][]>();
  private byRoom = false;

  /** What follows is `lv`'s, up to {@link endStorey}, under `roofs` (its own, and those carried onto it, `roofsOver`). */
  storey(lv: Level, roofs: readonly Overhead[] = lv.roofs): void {
    this.sloped = roofs.some((r) => r.planes);
    // Where roofs share a wall, the higher has it: only the cells the mesh was cut in say which (card RM9.969).
    this.byRoom = roofs.some((r) => r.rooms || r.higherWith || r.sharesWith);
    this.lintels.clear();
  }

  /** The same cells as the wall mesh, even over a cut where the lintel has zero height. */
  wallParts(poly: Polygon, openings: readonly string[] = []): WallPart[] | undefined {
    if (!this.byRoom) return undefined;
    const parts: WallPart[] = [];
    this.parts.set(poly, parts);
    for (const id of openings) this.lintels.set(id, [...(this.lintels.get(id) ?? []), parts]);
    return parts;
  }

  /** `shell` is the prism over `poly` from `z0` to `z1`. */
  prism(shell: Shell, poly: Polygon, z0: Um, z1: Um): void {
    this.made.set(shell, { poly, z0, z1 });
  }

  /** `to` is `shell` moved up by `dz` (card RM9.557). */
  moved(shell: Shell, to: Shell, dz: Um): void {
    const m = this.made.get(shell);
    if (m) this.made.set(to, m === "with-the-first" ? m : { ...m, z0: m.z0 + dz, z1: m.z1 + dz });
  }

  /**
   * `shells` together are the solid over `poly` from `z0` up to a roof's underside, its tops from `low` to
   * `high`, and to `outside` where no roof is over it (a post has no such part).
   */
  follows(
    shells: ReadonlyArray<Shell | null>,
    poly: Polygon,
    z0: Um,
    { low, high, capped, pieces }: { low: Um; high: Um; capped: boolean; pieces?: readonly TopPiece[] },
    outside?: Um,
  ): void {
    let first = true;
    for (const s of shells) {
      if (!s) continue;
      this.made.set(
        s,
        first
          ? { poly, z0, z1: high, follows: { low, outside, capped, ...(pieces ? { pieces } : {}) } }
          : "with-the-first",
      );
      first = false;
    }
  }

  /**
   * The stair whose node is `key` is drawn as `parts` (`stairParts`, card DS15), not as its shells: open treads,
   * stringers and a balustrade no section draws; `plinth`: what is assumed under its foot (`stair-plinth.ts`), a solid
   * without a foot of its own. Told before its nodes, none of whose shells is then left out.
   */
  stair(
    key: string,
    level: number,
    id: string,
    parts: readonly StairPart[],
    plinth: ReadonlyArray<{ rings: Pt[][]; z0: Um; z1: Um }>,
  ): void {
    const shared = { key, level, kind: "stair" as const, id };
    for (const s of [
      ...parts.map((p): Solid => ({ ...shared, rings: [p.ring], z0: p.z0, z1: p.z1, foot: p.foot })),
      ...plinth.map((p): Solid => ({ ...shared, ...p })),
    ]) {
      this.solids.push(s);
      this.standing.solids.push(s);
    }
    if (parts.length > 0) this.stairs.add(key);
  }

  /** The pitched roof whose nodes are `key`, cut by `openings`: the last told of one roof is how it is built. */
  roof(key: string, level: number, roof: Roof, e: Um, openings: readonly Polygon[]): void {
    this.roofs.set(key, { level, roof, e, openings });
  }

  /** What each of these shells is drawn as, where a view draws the pitched roofs whole (card RM9.453). */
  drawn(shells: DrawnAs): void {
    for (const [s, pieces] of shells) this.pieces.set(s, pieces);
  }

  /**
   * {@link standing} with the pitched roofs in it, `undefined` where the mesh has none. Each plane is its whole
   * outline, boards and all, less the openings the mesh cut in it. The cuts are charged to an allowance of their own,
   * as large as the mesh's; a roof it does not reach to stays left out. `detailed` has what the mesh builds round
   * them as well (`drawn`), where it builds any.
   */
  withRoofs(): { standing: Standing; detailed?: Standing } | undefined {
    if (this.roofs.size === 0) return undefined;
    const cuts = new RoofCuts();
    const drawn = new Set<string>();
    for (const [key, { level, roof, e, openings }] of this.roofs) {
      const planes = (roof.planes ?? []).map((p, k) => {
        const polys = cuts.split({ outer: p.ring }, openings);
        return polys && planePieces(p, polys, e, `${key}:plane-${k}`);
      });
      if (planes.some((p) => p === null)) continue;
      drawn.add(key);
      for (const { ring, ...of } of planes.flatMap((p) => p ?? []))
        this.standing.solids.push({ key, level, kind: "roof", id: roof.id, rings: [ring], ...of, whole: key });
    }
    const inRoof = (l: LeftOut): boolean =>
      l.kind === "roof" && l.part !== CHEEK && !isRoofWindow(l) && drawn.has(`L${l.level}/roof:${l.id}`);
    const { solids } = this.standing;
    const leftOut = this.standing.leftOut.filter((l) => !inRoof(l));
    // A window the mesh took away again (`openRoofs`) is no longer left out either: nothing of it is there.
    const more = leftOut.flatMap((l) => {
      const d = l.why === "not-collected" ? this.details.get(l.key) : undefined;
      return d && (d.roof === undefined || drawn.has(d.roof)) ? [[l, d] as const] : [];
    });
    if (more.length === 0) return { standing: { solids, leftOut } };
    const found = new Map(more);
    return {
      standing: { solids, leftOut },
      detailed: {
        solids: [...solids, ...more.flatMap(([, d]) => d.solids)],
        leftOut: leftOut.flatMap((l) => {
          const shells = l.shells - (found.get(l)?.shells ?? 0);
          return shells > 0 ? [{ ...l, shells }] : [];
        }),
      },
    };
  }

  /** `n` is in the mesh: its prisms are kept, and what of it is none is counted. */
  node(n: MeshNode): void {
    this.stand(n);
    if (this.sloped) this.held.push(n);
    else this.keep(n, () => []);
  }

  /** Every node of the storey is in: what the sloped roofs over it stop is stopped. */
  endStorey(lv: Level, roofs: readonly Overhead[] = lv.roofs): void {
    const nodes = this.held;
    this.held = [];
    if (!this.sloped) return;
    this.sloped = false;
    const covers: Cover[] = roofs.flatMap((r) => {
      const cover = (planes: Roof["planes"], dormer?: number): Cover[] => {
        const field = roofField([planes === r.planes ? r : { ...r, planes }]);
        const region = (planes ?? []).map((p) => ({ outer: p.ring }));
        return field ? [{ roof: r, ...(dormer ? { dormer } : {}), field, region }] : [];
      };
      const dormers = r.planes?.filter((p) => p.dormer) ?? [];
      if (!dormers.length) return cover(r.planes);
      // Each dormer's front goes up to its own eaves: a height a dormer, and one for the rest of the roof.
      return [...cover(r.planes?.filter((p) => !p.dormer)), ...dormers.flatMap((p, k) => cover([p], k + 1))];
    });
    // A carried roof can have the same id as a local one. Use the actual roof from the mesh field.
    const index = new Map<Roof, number[]>();
    covers.forEach((c, i) => {
      index.set(c.roof, [...(index.get(c.roof) ?? []), i]);
    });
    const regions = covers.map((c) => c.region);
    /** The part of a wall one roof takes, whole; where that roof has dormers, in the pieces under each. */
    const owned = (p: WallPart): Piece[] => {
      const at = (p.roof && index.get(p.roof)) ?? [];
      if (at.length < 2) return [{ ...p, roofs: at }];
      const pieces = split(
        p.poly,
        at.map((i) => regions[i] as Polygon[]),
      );
      return pieces.map((q) => ({ ...q, roofs: q.roofs.map((k) => at[k] as number) }));
    };
    const follower = (n: MeshNode): Made[] => this.known(n).filter((m) => m.follows);
    const standing = nodes.filter((n) => n.extras.status !== "demolish" && follower(n).length > 0);
    /** A post belongs whole to the roof its centre is under, as the mesh builds it; a wall is cut where roofs end. */
    const piecesOf = (n: MeshNode, poly: Polygon): Piece[] => {
      const parts = this.parts.get(poly);
      if (parts?.length) return parts.flatMap(owned);
      if (n.kind !== "column") return split(poly, regions);
      // Its own centre, not that of the piece the storey above left of it.
      const post = this.known(n).flatMap((m) => m.poly.outer);
      const xs = post.map((p) => p[0]);
      const ys = post.map((p) => p[1]);
      const mid: Pt = [(least(xs) - least(xs.map((x) => -x))) / 2, (least(ys) - least(ys.map((y) => -y))) / 2];
      const over = covers.flatMap((c, k) => (c.field.over(mid) ? [k] : []));
      const height = (k: number): number => covers[k]?.field.underside([poly])?.high ?? -Infinity;
      // The first written, or the higher of those it shares a wall with, as the mesh ranks them.
      const roof = over.reduce<number | undefined>(
        (best, k) =>
          best === undefined || (sharing(covers[best]!.roof, covers[k]!.roof) && height(k) > height(best)) ? k : best,
        undefined,
      );
      return [{ poly, roofs: roof === undefined ? [] : [roof] }];
    };
    /** Each follower's lowest top under each roof over it (µm on the scene's z, never below its floor). */
    const lows = new Map<string, number[]>();
    for (const n of standing) {
      const at = covers.map(() => Number.POSITIVE_INFINITY);
      for (const m of follower(n).filter((x) => !x.follows?.capped))
        for (const { poly, roofs, low: built } of piecesOf(n, m.poly))
          for (const roof of roofs) {
            if (built !== undefined) {
              at[roof] = Math.min(at[roof] as number, built);
              continue;
            }
            // A post's outer half may stand past the roof's edge, still in its plane: the mesh's own lowest top.
            const under = n.kind === "column" ? undefined : covers[roof]?.field.underside([poly]);
            const low = n.kind === "column" ? m.follows?.low : under && lv.elevation + Math.max(0, under.low);
            if (low !== undefined) at[roof] = Math.min(at[roof] as number, low);
          }
      lows.set(n.key, at);
    }
    const stops = covers.map((_, k): number => {
      const over = (of: (n: MeshNode) => boolean): number =>
        least(standing.filter(of).map((n) => (lows.get(n.key) as number[])[k] as number));
      for (const of of [
        (n: MeshNode) => n.kind === "wall" && n.extras.category === OUTER,
        (n: MeshNode) => n.kind === "wall",
        () => true,
      ]) {
        const at = over(of);
        if (at < Number.POSITIVE_INFINITY) return at;
      }
      return Number.POSITIVE_INFINITY;
    });
    /** The height `n` stops at under each roof: the roof's, or its own lowest top where that is lower. */
    const limits = (n: MeshNode): number[] =>
      (lows.get(n.key) as number[]).map((z, k) => Math.min(z, stops[k] as number));
    const before = this.solids.length;
    const byWall = new Map(standing.filter((n) => n.kind === "wall").map((n) => [n.id, limits(n)] as const));
    const openings = new Map(lv.openings.map((o) => [o.id, o] as const));
    for (const n of nodes) {
      if (lows.has(n.key)) {
        const at = limits(n);
        this.keep(n, (m) =>
          piecesOf(n, m.poly).map(({ poly, roofs, high }) => {
            const low = lowest(at, roofs);
            // A post built in parts: each no higher than its own lowest top.
            const own = m.follows?.capped ? m.follows.low : undefined;
            return { poly, at: own === undefined || low === undefined ? low : Math.min(low, own), high };
          }),
        );
        continue;
      }
      const o = OPENINGS.has(n.kind) ? openings.get(n.id) : undefined;
      const host = o && byWall.get(o.host);
      if (!o || !host) {
        this.keep(n, () => []);
        continue;
      }
      // What fills an opening stops where the wall round it does, its casing past the cut too.
      // A cut whose lintel told no cell (`[[]]`) is asked like one with no lintel at all (card RM9.345).
      const cells = this.lintels.get(o.id)?.flat() ?? [];
      const over = (cells.length > 0 ? cells.flatMap(owned) : split({ outer: o.cut }, regions)).flatMap((p) => p.roofs);
      const at = lowest(host, over);
      this.keep(n, (m) => [{ poly: m.poly, at }]);
    }
    const left = this.solids.slice(before).some((s) => lows.has(s.key));
    covers.forEach((c, k) => {
      const at = stops[k] as number;
      if (at < Number.POSITIVE_INFINITY)
        this.roofStops.push({
          level: lv.level,
          roof: c.roof.id,
          ...(c.dormer ? { dormer: c.dormer } : {}),
          at,
          inside: !left && at === lv.elevation,
        });
    });
  }

  private known(n: MeshNode): Made[] {
    return n.shells.flatMap((s) => {
      const m = this.made.get(s);
      return m === undefined || m === "with-the-first" ? [] : [m];
    });
  }

  /** `n` as the mesh has it, into {@link standing}. */
  private stand(n: MeshNode): void {
    const { key, level, kind, id, part } = n;
    const left = (why: LeftOutWhy, shells: number): void => {
      this.standing.leftOut.push({ key, level, kind, id, ...(part ? { part } : {}), why, shells });
    };
    if (n.extras.status === "demolish") {
      left("demolished", n.shells.length);
      return;
    }
    if (kind === "stair" && this.stairs.has(`L${level}/stair:${id}`)) return;
    for (const m of this.known(n)) {
      if (m.follows?.pieces) {
        for (const { ring, z1, head } of m.follows.pieces)
          if (z1 > m.z0)
            this.standing.solids.push({
              key,
              level,
              kind,
              id,
              rings: [ring],
              z0: m.z0,
              z1,
              // Named for its plane: a top that folds under two is two surfaces.
              ...(head ? { head: { ...head, stair: named(key, head) } } : {}),
            });
        continue;
      }
      const rings = m.z1 > m.z0 ? tidyRings(m.poly) : null;
      if (rings) this.standing.solids.push({ key, level, kind, id, rings, z0: m.z0, z1: m.z1 });
    }
    const unknown = n.shells.filter((s) => !this.made.has(s)).length;
    if (unknown > 0) left("not-collected", unknown);
    const known = n.shells.flatMap((s) => this.pieces.get(s) ?? []);
    const shells = n.shells.filter((s) => this.pieces.has(s)).length;
    if (shells === 0) return;
    const window = isRoofWindow(n);
    const roof = kind === "roof" ? `L${level}/roof:${window ? n.extras.roof : id}` : undefined;
    const solids = known.map(
      ({ ring, z0, z1, foot, head }): Solid => ({
        key,
        level,
        kind: window ? "window" : kind,
        id,
        rings: [ring],
        z0,
        z1,
        ...(foot ? { foot: { ...foot, stair: named(key, foot) } } : {}),
        ...(head ? { head: { ...head, stair: named(key, head) } } : {}),
        ...(roof === undefined ? {} : { whole: roof }),
      }),
    );
    this.details.set(key, { shells, ...(roof === undefined ? {} : { roof }), solids });
  }

  /**
   * `n`'s prisms, each in the pieces `cut` gives (none: whole) and up to the piece's own height at the
   * most (none: as high as it is); what they stop short of is counted.
   */
  private keep(n: MeshNode, cut: (m: Made) => Array<{ poly: Polygon; at: number | undefined; high?: Um }>): void {
    const left = (why: LeftOutWhy, shells: number, range?: { from: Um; to: Um }): void => {
      const { key, level, kind, id, part } = n;
      this.leftOut.push({ key, level, kind, id, ...(part ? { part } : {}), why, shells, ...range });
    };
    if (n.extras.status === "demolish") {
      left("demolished", n.shells.length);
      return;
    }
    // A stair drawn as its own solids, every part of it (`stair`).
    if (n.kind === "stair" && this.stairs.has(`L${n.level}/stair:${n.id}`)) return;
    let [above, from, to] = [0, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const m of this.known(n)) {
      const pieces = cut(m);
      let short = false;
      if (pieces.length === 0) pieces.push({ poly: m.poly, at: undefined });
      for (const { poly, at, high } of pieces) {
        // Charge only the height this piece loses. A sheltered gable can be taller than the ridge.
        const outside = at === undefined ? m.follows?.outside : undefined;
        const top = Math.min(m.z1, high ?? outside ?? m.z1);
        const z1 = Math.min(top, at ?? top);
        const rings = z1 > m.z0 ? tidyRings(poly) : null;
        if (rings) this.solids.push({ key: n.key, level: n.level, kind: n.kind, id: n.id, rings, z0: m.z0, z1 });
        if (top <= z1) continue;
        short = true;
        from = Math.min(from, Math.max(z1, m.z0));
        to = Math.max(to, top);
      }
      if (short) above++;
    }
    const unknown = n.shells.filter((s) => !this.made.has(s)).length;
    if (unknown > 0) left("not-collected", unknown);
    if (above > 0) left("under-slope", above, { from, to });
  }
}

/**
 * `poly` in the pieces that lie under each roof, the first of two that overlap taking what both cover, and
 * what lies under none. A piece `cut` cannot cut stays whole under every roof over any of it, and so stops at
 * the lowest of them: lower, never higher, than it is.
 */
export function split(poly: Polygon, regions: ReadonlyArray<readonly Polygon[]>, cut = cutUnder): Piece[] {
  const out: Piece[] = [];
  const touches = (p: Polygon, region: readonly Polygon[]): number =>
    areaUnder(
      p,
      region.map((r) => r.outer),
    );
  let rest = [poly];
  regions.forEach((region, roof) => {
    rest = rest.flatMap((p) => {
      const under = touches(p, region);
      if (under <= OVERLAP_MIN_UM2) return [p];
      if (planArea([p]) - under <= OVERLAP_MIN_UM2) {
        out.push({ poly: p, roofs: [roof] });
        return [];
      }
      const parts = cut(p, [...region]);
      if (!parts) {
        const over = regions.flatMap((r, k) => (k >= roof && touches(p, r) > OVERLAP_MIN_UM2 ? [k] : []));
        out.push({ poly: p, roofs: over });
        return [];
      }
      pushAll(
        out,
        parts.under.map((q) => ({ poly: q, roofs: [roof] })),
      );
      return parts.clear;
    });
  });
  return [...out, ...rest.map((p) => ({ poly: p, roofs: [] }))];
}
