/**
 * The edits that put an opening on a wall, held to what stands in the way besides `keepOuts` (RM9.704): a wall
 * whose end stands against the run on its cap, a curve that passes it part-way along (`./wall-bodies.ts`), and a
 * column in front of a door or doorway.
 *
 * It is marked free of side effects, so a page whose chunk only names this file's importers leaves it out.
 *
 * Every compile but the playground page's first has these. The page loads them with `lint`, which its editor
 * waits for: until then it shows no edit, and takes `EDIT_ADVICE` (`./publish-fixes.ts`), which leaves all to review.
 */

import { DOOR_HEAD } from "./datum.js";
import { pointAt } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import { attachPosFix, type Doorway, type PositionFix, UNCHECKED, type WallChecks } from "./attach-pos-fix.js";
import { DIAGNOSTIC_STEPS, tryChargeAdvice } from "./expr.js";
import { distPointToWallSegment, segmentDirAt, segmentLength, segmentsOfWall, type WallSegment } from "./geometry.js";
import { wallEndFaces } from "./geometry/free-ends.js";
import { convexMeet, rectRing } from "./geometry/polygon.js";
import { alongHost, clearAt, type PanelStops, straightRun, type Stretch } from "./host-spot.js";
import type { RWall } from "./ir.js";
import {
  activeLeafWidth,
  FLUSH_MM,
  JUNCTION_EPS,
  MEET_TOL_MM,
  openBoundaryIds,
  requiredOpeningNib,
  standingJunctionSpans,
} from "./opening-junctions.js";
import { pairReads } from "./lint/pair-steps.js";
import { type EditAdvice, publishFixes } from "./publish-fixes.js";
import { bodyReads, DOORWAY_LANDING_MM, thickAcross, type WallBody, wallBodies, wallBodySpans } from "./wall-bodies.js";

/** A read of `n` plain comparisons, as `lint` counts it. A small one is covered by the diagnostic's fixed charge. */
const pay = (n: number): boolean => pairReads(n) <= DIAGNOSTIC_STEPS || tryChargeAdvice(pairReads(n));

/** What the edits of one group of walls share: it is read once, however many openings want a place. */
interface Group {
  segs: number;
  voided: ReadonlySet<string>;
  list: readonly WallBody[];
  /** {@link isCapped} of an end, by the wall and the end. */
  caps: Map<string, boolean>;
}

const GROUPS = new WeakMap<readonly RWall[], Group>();

/** The group's ends and curves, or null past the allowance. */
function groupOf(walls: readonly RWall[], all: readonly WallSegment[]): Group | null {
  const had = GROUPS.get(walls);
  if (had?.segs === all.length) return had;
  if (!pay(4 * all.length)) return null;
  const voided = openBoundaryIds(walls);
  const closed = new Set(walls.filter((w) => w.closed).map((w) => w.id));
  const list = wallBodies(all, voided, (id) => !closed.has(id));
  const group: Group = { segs: all.length, voided, list, caps: new Map() };
  GROUPS.set(walls, group);
  return group;
}

/**
 * Is this end of a wall drawn with its square cap? The answer `./ir/side-tables.ts` holds is not settled while a
 * group resolves, so it is asked here, of the ends whose cap could reach `host` and the walls that touch them.
 * Past the allowance an end counts as capped: the place is then refused, never offered wrongly.
 */
function isCapped(
  { s }: WallBody,
  end: "a" | "b",
  host: WallSegment,
  walls: readonly RWall[],
  { segs, caps }: Group,
): boolean {
  const p = s[end];
  if (distPointToWallSegment(p, host) > host.thickness + s.thickness + MEET_TOL_MM) return false;
  const key = `${s.wallId}|${end}`;
  const had = caps.get(key);
  if (had !== undefined) return had;
  if (!tryChargeAdvice(segs)) return true;
  const near = walls.filter(
    (w) =>
      w.status !== "demolish" &&
      segmentsOfWall(w).some(
        (o) => o.wallId === s.wallId || distPointToWallSegment(p, o) <= (o.thickness + s.thickness) / 2 + MEET_TOL_MM,
      ),
  );
  const n = near.reduce((k, w) => k + segmentsOfWall(w).length, 0);
  const own = near.findIndex((w) => w.id === s.wallId);
  const capped =
    near.length === 1 || !tryChargeAdvice(n * n) || !wallEndFaces(near)?.[own]?.[end === "a" ? "start" : "end"];
  caps.set(key, capped);
  return capped;
}

/** Those of a group's ends and curves that can stand in `host`'s way. */
function bodiesNear(host: WallSegment, walls: readonly RWall[], group: Group): WallBody[] {
  return group.list.flatMap((b): WallBody[] => {
    // The host itself is not in its own way.
    if (
      b.s.wallId === host.wallId &&
      !b.s.arc &&
      distPointToWallSegment(b.s.a, host) + distPointToWallSegment(b.s.b, host) <= MEET_TOL_MM
    )
      return [];
    const cap = {
      a: b.cap.a && isCapped(b, "a", host, walls, group),
      b: b.cap.b && isCapped(b, "b", host, walls, group),
    };
    return b.s.arc || cap.a || cap.b ? [{ ...b, cap }] : [];
  });
}

/**
 * Where a pocket door may not stand on `host`, by what its panel needs past each jamb (`W_POCKET_RUN` reads the same):
 * the panel slides on along the straight run, to its end, to the near face of a thicker wall across it, or to a wall
 * of it lower than the door's head, which is never above its own wall. Past the allowance, nowhere.
 */
const panelStops: PanelStops = ({ a, b }, head = DOOR_HEAD, host, walls) => {
  const all = walls.flatMap((w) => (w.status === "demolish" ? [] : segmentsOfWall(w)));
  const group = groupOf(walls, all);
  if (!group || !pay(9 * all.length + bodyReads(group.list) + walls.length)) return [{ lo: -Infinity, hi: Infinity }];
  const { run, offset, line, owns } = straightRun(host, all, group.voided);
  const spans = wallBodySpans(run, bodiesNear(run, walls, group), standingJunctionSpans(run, all, group.voided));
  const tops = new Map(walls.map((w) => [w.id, w.height]));
  const least = Math.min(head, tops.get(host.wallId) ?? head) - JUNCTION_EPS;
  return [
    { lo: -Infinity, hi: 0 },
    { lo: segmentLength(host), hi: Infinity },
    { lo: -Infinity, hi: a - offset },
    { lo: segmentLength(run) - offset - b, hi: Infinity },
    ...[
      ...thickAcross(run, spans).map((k) => ({ lo: k.lo - offset, hi: k.hi - offset })),
      ...line.filter(({ s }) => owns(s) && tops.get(s.wallId)! < least),
    ].map((k) => ({ lo: k.lo - b, hi: k.hi + a })),
  ];
};

const CHECKS: WallChecks = {
  bodies(host, all, walls, flush = false) {
    const group = groupOf(walls, all);
    if (!group) return null;
    if (host.arc || group.list.length === 0) return [];
    if (!pay(bodyReads(group.list))) return null;
    const near = bodiesNear(host, walls, group);
    if (near.length === 0) return [];
    const need = requiredOpeningNib(host.thickness);
    return wallBodySpans(host, near, standingJunctionSpans(host, all, group.voided)).flatMap(
      ({ lo, hi, foot }): Stretch[] => {
        if (foot === undefined) return [];
        const strip: Stretch = { lo: lo - need, hi: hi + need };
        // A cased opening can use the wall's face as its jamb, as `keepOuts` has it.
        if (flush)
          strip.allows = (c, half) => {
            const gap = Math.max(lo - c - half, c - half - hi);
            return gap >= -JUNCTION_EPS && gap <= FLUSH_MM;
          };
        return [strip];
      },
    );
  },
  // A column a placed component draws is not in the group, and is not seen.
  front(o, at, run, entries) {
    if (o.kind === "window" || o.doorKind === "garage") return "";
    const d = segmentDirAt(run, at);
    const corner = (x: number, y: number): Point => pointAt(at.x + d.x * x - d.y * y, at.y + d.y * x + d.x * y);
    const w = o.width / 2;
    // A hinged leaf swings as far out as it is wide. Nothing else leaves the wall.
    const swings = o.kind === "door" && (!o.doorKind || o.doorKind === "double");
    const deep = Math.max(DOORWAY_LANDING_MM, swings ? activeLeafWidth(o) : 0) + run.thickness / 2;
    const landing = [corner(-w, -deep), corner(w, -deep), corner(w, deep), corner(-w, deep)];
    if (!pay(entries.length)) return UNCHECKED;
    const columns = entries.flatMap(({ resolved: e }) => (e?.kind === "column" ? [e] : []));
    if (columns.length > DIAGNOSTIC_STEPS && !tryChargeAdvice(columns.length)) return UNCHECKED;
    return columns.some((e) => convexMeet(landing, rectRing({ ...e.at, ...e.size })))
      ? ", where a column stands in front of it"
      : "";
  },
};

const checked: PositionFix = /* @__PURE__ */ Object.assign(
  (...[f, others]: Parameters<PositionFix>) => attachPosFix(f, others, CHECKS),
  {
    key: "",
    stops: panelStops,
    stands: ((o, at, half, run, all, walls, own) => {
      const bodies = CHECKS.bodies(run, all, walls, o.kind === "opening");
      if (!bodies) return UNCHECKED;
      const c = alongHost(run, at);
      if (!run.arc && (c === undefined || !clearAt(c, half, bodies))) return null;
      const leaf: Doorway = { kind: o.kind, width: o.width, ...(o.kind === "door" ? { doorKind: o.doorKind } : {}) };
      return CHECKS.front(
        leaf,
        at,
        run,
        own.map((resolved) => ({ resolved })),
      );
    }) satisfies PositionFix["stands"],
  },
);

/** `EDIT_ADVICE` with every place it offers checked. */
export const WALL_ADVICE: EditAdvice = { attachPosFix: checked, publishFixes };
