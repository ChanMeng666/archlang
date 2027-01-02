/**
 * The eleven taste criteria of PS5.1 (R3, R6, R7, R9, R11, R12, R14, R15, R16, R17, R18), as
 * defined in the plan-soundness taste design, and
 * R20 (wet-room stacking, product-roadmap RM1.2b item 2), R38 (the entrance room, RM9.20) and R39
 * (the bedroom hierarchy, RM9.21). Each reads
 * `describe()` facts (what an agent sees) and, where `describe()` rounds or omits, the resolved
 * IR: window sizes and heights (R7), room rings at full precision (R6, R9, R16, R17, R18, R20), door
 * positions and hosts (R16), wall centrelines (R17), furniture footprints (R6), and beside the IR the
 * plan's measured `keep equal` statements (R39, `keepStateOfIr`). None reads an id
 * or a label as meaning (uses come from `describe().rooms[].uses`, which is `roomUses`). Pure,
 * deterministic, with integer score arithmetic (`./arith.ts`, `../geometry/min-rect.ts`).
 *
 * A criterion is a COST and a judge. The cost is an upper bound on the judge's work, in the
 * units the judge counts on its {@link Work} counter (one unit per loop step: a room, a window,
 * an element, an edge, a pair, a BFS visit), charged against the call's counted budget BEFORE
 * the judge runs (design §2.4); `test/taste-budget.test.ts` holds work ≤ cost on a probe plan.
 * Every lookup the judge repeats goes through a map it builds once and counts. Evidence is
 * collected up to {@link MAX_EVIDENCE} entries and only counted past that. Rooms are named in
 * messages by label; ids go only in `evidence[].ids`.
 */

import { an } from "../article.js";
import { outsideConnectors } from "../../site-shared/outside-connectors.js";
import { type AccessEdge, EXTERIOR_NODE } from "../analyze.js";
import { accessDigraph } from "../analyze/access-graph.js";
import { connectorConnection, faceProbe, isOnHost, onFace, thickHost } from "../analyze/connectors.js";
import { doorFacesBalcony } from "../analyze/storey-walk.js";
import { dwellingReading } from "../analyze/dwelling.js";
import { entranceCandidates, entranceInputs } from "../analyze/entrance.js";
import { roomsByConnector } from "../analyze/room-index.js";
import type { StoreyLight } from "../analyze/storey-light.js";
import { DEFAULT_TOL, roomBox, type RoomBox } from "../analyze/rooms.js";
import { isOpenAirForDaylight } from "../analyze/room-kind-checks.js";
import { isCirculation } from "../analyze/room-uses.js";
import { pieceMid } from "../outline-reads.js";
import { DOOR_HEAD, WINDOW_HEAD, WINDOW_SILL } from "../datum.js";
import type { Point, UseKind } from "../ast.js";
import type { LevelSummary, SceneSummary } from "../describe.js";
import { fixtureSpec } from "../fixtures-catalog.js";
import { segmentsOfWall, wallFaceProbes } from "../geometry.js";
import { type LatticePoint, latticeArea2, minAreaRect, minRectCost } from "../geometry/min-rect.js";
import type { RDoor, ResolvedPlan, RFurniture, ROpening, ROutdoor, RRoofWindow, RRoom } from "../ir.js";
import { keepStateOfIr } from "../ir/side-tables.js";
import { type KeepResult, planIdOf } from "../keep.js";
import { definingItems } from "../lint/defining.js";
import { capFirst, makeNaming, type NameableRoom, sizeWords } from "../naming.js";
import { distanceBetween } from "../algebra/coordinates.js";
import { cross3 as crossMm, polygonLabelPoint, rectRing } from "../geometry/polygon.js";
import { ringWithArcs } from "../geometry/polygon-extra.js";
import { type CompassLetter, FACINGS, oppositeLetter } from "../site.js";
import { siteOrientation } from "../site-orientation.js";
import { siteBlock } from "../site-block.js";
import { fmtRatio, lattice, latticeGap, meanPermyriad, ONE, type Ratio, ramp } from "./arith.js";
import { adviceOf, daylightAsk } from "./advice.js";
import { MAX_EVIDENCE, type TasteEvidence, type TasteSkip, type TasteSkipReason } from "./report.js";
import { pure } from "../pure.js";
import { fmtMessage } from "../num-format.js";
import { writtenLabel } from "../element-name.js";

/** One storey as taste reads it: its `describe()` summary and its resolved IR. */
export interface TasteStorey {
  /** The authored level, on a multi-storey plan only. */
  level?: number;
  summary: SceneSummary | LevelSummary;
  ir: ResolvedPlan;
  /** Not the lowest storey of a multi-storey plan (its depths wait for PS0.3). */
  upper: boolean;
  /** What lights each room: windows, glazed doors to the outside and roof windows (RM9.569). */
  light: StoreyLight;
  /** The storey's doors to the outside that are no way in (`buildingGround().notWayIn`, RM9.10: a
   *  door onto the roof of a storey below, where the storey has another arrival). Absent on a plan
   *  of one storey, which has none. R38 never reads them. */
  notWayIn?: ReadonlySet<string>;
}

/** A profile's taste numbers (PS5.2 adds `cn-`, `uk-`, `us-residential-advisory`). */
export interface TasteProfile {
  /** R7's target glazing-to-floor ratio (generic: 8 %, IRC R303.1 [S]). */
  daylightTarget: Ratio;
}

/** The judge's work counter: one unit per counted loop step. */
export interface Work {
  n: number;
}

/** What one criterion found. `p` is a permyriad, `null` when not assessable. */
export interface CriterionResult {
  reason?: TasteSkipReason;
  measured: { num: number; den: number } | null;
  p: number | null;
  message: string;
  /** At most {@link MAX_EVIDENCE} entries. */
  evidence: TasteEvidence[];
  /** How many more evidence entries there were (counted, not collected). */
  evidenceMore: number;
  /** Storey- or room-level skips that did not stop the criterion (or did, with `reason`). */
  skips: TasteSkip[];
}

export interface TasteCriterionDef {
  id: string;
  /** Which storeys supply the entrance facts this criterion uses, if any. */
  entrances?: "lowest" | "building";
  weight: number;
  /** An upper bound on the work {@link judge} counts; charged before it runs. */
  cost(storeys: readonly TasteStorey[]): number;
  judge(storeys: readonly TasteStorey[], profile: TasteProfile, work: Work): CriterionResult;
}

// ---------------------------------------------------------------------------
// Shared readings
// ---------------------------------------------------------------------------

const PUBLIC_USES = new Set(["living", "dining", "kitchen"]);
const HABITABLE_USES = new Set(["living", "dining", "kitchen", "bedroom", "office"]);
const COMMON_USES = new Set(["living", "dining"]);

/** A public room: living, dining or kitchen use (`privacy.ts`'s "public"). */
const isPublic = (uses: readonly string[]): boolean => uses.some((u) => PUBLIC_USES.has(u));
/** A bedroom: bedroom use and no public use (`privacy.ts`'s "private" bedroom test). */
const isBedroomOnly = (uses: readonly string[]): boolean => uses.includes("bedroom") && !isPublic(uses);
const isHabitable = (uses: readonly string[]): boolean => uses.some((u) => HABITABLE_USES.has(u));
const isCommon = (uses: readonly string[]): boolean => uses.some((u) => COMMON_USES.has(u));

/** Each room's name as a person reads it, built once per storey: one unit per room. A labelled
 *  room is its quoted label; an unlabelled one is named by what the plan knows of it (its use, its
 *  place, its size), never by its id (PS2.29; the one builder `lint()` uses, `src/naming.ts`).
 *  The phrase starts in lower case: a sentence that opens with it uses {@link capFirst}. The
 *  storey is named only on a plan of several (`multi`). */
function namesOf(s: TasteStorey, work: Work, multi: boolean): Map<string, string> {
  const rooms = s.summary.rooms;
  const list: NameableRoom[] = rooms.map((r) => {
    const rect =
      !r.floor_circle &&
      !r.floor_arcs &&
      r.floor_polygon.length === 4 &&
      Math.abs((r.bbox.w * r.bbox.h) / 1_000_000 - r.area_m2) < 0.01;
    return {
      id: r.id,
      ...(r.label !== undefined ? { label: r.label } : {}),
      uses: r.uses,
      point: summaryPoint(r),
      bounds: { x0: r.bbox.x, y0: r.bbox.y, x1: r.bbox.x + r.bbox.w, y1: r.bbox.y + r.bbox.h },
      size: sizeWords(rect ? { w: r.bbox.w, h: r.bbox.h } : null, r.area_m2 * 1_000_000),
    };
  });
  const naming = makeNaming(list, multi ? s.level : undefined);
  const out = new Map<string, string>();
  for (const [i, r] of rooms.entries()) {
    work.n++;
    out.set(r.id, r.label ? `"${r.label}"` : naming.phrase(list[i]!));
  }
  return out;
}

/** A point inside the room's floor: a circle's centre, the ring's label point, else the box centre. */
function summaryPoint(r: {
  bbox: { x: number; y: number; w: number; h: number };
  floor_polygon: { x: number; y: number }[];
  floor_circle?: { cx: number; cy: number };
  floor_arcs?: { from: { x: number; y: number }; center: { x: number; y: number }; r: number; sweep: number }[];
}): { x: number; y: number } {
  if (r.floor_circle) return { x: r.floor_circle.cx, y: r.floor_circle.cy };
  // An arc-edged ring (card ARC2): its label point on the curve-following ring, never a box centre.
  if (r.floor_arcs) return polygonLabelPoint(ringWithArcs(r.floor_polygon, r.floor_arcs));
  if (r.floor_polygon.length >= 3) return polygonLabelPoint(r.floor_polygon);
  return { x: r.bbox.x + r.bbox.w / 2, y: r.bbox.y + r.bbox.h / 2 };
}

/** Evidence collected up to {@link MAX_EVIDENCE} entries and counted past that. */
class EvidenceList {
  readonly items: TasteEvidence[] = [];
  more = 0;
  add(s: TasteStorey, ids: string[], fact: string): void {
    if (this.items.length >= MAX_EVIDENCE) {
      this.more++;
      return;
    }
    this.items.push({ ids, fact, ...(s.level !== undefined ? { level: s.level } : {}) });
  }
}

/** The words a skip reason is explained by in a message. */
export const TASTE_SKIP_WHY: Readonly<Record<TasteSkipReason, string>> = {
  "no-entrance": "the plan has no way in",
  "too-few-items": "there is not enough to compare",
  "too-small": "the room's floor area rounds to 0 m²",
  "upper-storey": "upper storeys are not judged until their entrance depths are reliable",
  "taste-budget": "the call's counted taste budget is spent",
  "non-dwelling": "the plan reads as a non-residential building",
  "non-rectangular-room": "the room is not rectilinear",
  "curved-room": "the room is curved",
  "door-off-ring": "the door stands on no edge of the room's floor",
  "no-main-entrance": "no main entrance can be named",
  "no-uses": "the room the main entrance opens into has no classified use",
  "no-dwelling": "bedrooms on more than one storey cannot be told apart into homes until dwellings are declared",
  "kept-equal": "the plan keeps its largest bedrooms the same size",
  "home-unclear":
    "a bedroom's home is not known, as its rooms include no living, dining or kitchen room, or two kitchens",
  "mixed-bedroom":
    "a room that is a bedroom and a living, dining or kitchen room at once is as large as the largest bedroom, so the main bedroom is not known",
  "open-runs-unread": "too many walls come out to read which rooms they leave joined",
  "window-onto-open-porch":
    "a window or glazed door looks onto a room with an open side, and how far daylight reaches there is not worked out",
};

/** The message of a criterion that cannot judge. */
export function notJudged(id: string, reason: TasteSkipReason, profile?: TasteProfile): string {
  const target = id === "R7" && profile?.daylightTarget;
  const asks = target
    ? daylightAsk(target.den === 100n ? `${target.num} %` : `${target.num}/${target.den}`)
    : adviceOf(id).asks;
  return `Not judged: ${TASTE_SKIP_WHY[reason]}. The criterion asks for ${asks}.`;
}

function skipped(
  id: string,
  reason: TasteSkipReason,
  skips: TasteSkip[] = [],
  profile?: TasteProfile,
): CriterionResult {
  return {
    reason,
    measured: null,
    p: null,
    message: notJudged(id, reason, profile),
    evidence: [],
    evidenceMore: 0,
    skips,
  };
}

/** The storeys a depth-reading criterion judges, and the upper ones it files as skipped. */
function groundStoreys(id: string, storeys: readonly TasteStorey[]): { judged: TasteStorey[]; skips: TasteSkip[] } {
  const judged = storeys.filter((s) => !s.upper);
  const skips: TasteSkip[] = storeys
    .filter((s) => s.upper)
    .map((s) => ({ criterion: id, reason: "upper-storey", ...(s.level !== undefined ? { level: s.level } : {}) }));
  return { judged, skips };
}

/** {@link groundStoreys} for a criterion that reads which rooms are joined: a storey whose demolished
 *  walls were too many to read (`access.open_runs_omitted`) is filed as skipped, never read as parted. */
function joinedStoreys(id: string, storeys: readonly TasteStorey[]): ReturnType<typeof groundStoreys> {
  const { judged, skips } = groundStoreys(id, storeys);
  const unread = judged.filter((s) => s.summary.access.open_runs_omitted);
  for (const s of unread) skips.push({ criterion: id, reason: "open-runs-unread", ...levelOf(s) });
  return { judged: judged.filter((s) => !unread.includes(s)), skips };
}

/** Why a criterion over {@link joinedStoreys} found nothing to judge: a storey not read, else `reason`. */
const orUnread = (skips: readonly TasteSkip[], reason: TasteSkipReason): TasteSkipReason =>
  skips.some((s) => s.reason === "open-runs-unread") ? "open-runs-unread" : reason;

/**
 * Is a room of a storey with a way in reached down a stair or a lift alone? Its depth is then counted from
 * where the shaft lands, not from the entrance, and `describe().access` gives it no clear width (card
 * RM9.528), so it is no nearer or farther from the entrance than any other room.
 */
const byShaftOnly = (r: TasteStorey["summary"]["access"]["rooms"][number]): boolean =>
  r.reachable && r.bottleneckClearWidth === null;

/**
 * Each room's door depth as `describe().access` reports it, built once per storey (one unit per
 * access node): from the MAIN entrance when the storey names one (PS0.10; `null` for a room
 * reached only through another way in), otherwise from the nearest entrance. `null` means not
 * reached from one, a room only a shaft reaches ({@link byShaftOnly}) included.
 */
function depthsOf(s: TasteStorey, work: Work): Map<string, number | null> {
  const out = new Map<string, number | null>();
  for (const node of s.summary.access.rooms) {
    work.n++;
    const d = "depthFromMainEntrance" in node ? (node.depthFromMainEntrance ?? null) : node.depthFromEntrance;
    out.set(node.id, byShaftOnly(node) ? null : d);
  }
  return out;
}

// ---------------------------------------------------------------------------
// R3 · intimacy gradient (zoning)
// ---------------------------------------------------------------------------

const R3: TasteCriterionDef = {
  id: "R3",
  entrances: "lowest",
  weight: 1,
  // names (V) + depths (access nodes) + the use scan (V) + the pairs (P·B), per judged storey.
  cost: (storeys) =>
    storeys
      .filter((s) => !s.upper)
      .reduce((n, s) => {
        const rooms = s.summary.rooms;
        const pub = rooms.filter((r) => isPublic(r.uses)).length;
        const bed = rooms.filter((r) => isBedroomOnly(r.uses)).length;
        return n + 2 * rooms.length + s.summary.access.rooms.length + pub * bed;
      }, 1),
  judge(storeys, _profile, work) {
    const { judged, skips } = joinedStoreys("R3", storeys);
    let pairs = 0;
    let inversions = 0;
    let anyEntrance = false;
    const evidence = new EvidenceList();
    let first: { names: Map<string, string>; p: string; dp: number; b: string; db: number } | null = null;
    for (const s of judged) {
      if (!s.summary.access.hasEntrance) continue;
      anyEntrance = true;
      const names = namesOf(s, work, storeys.length > 1);
      const depth = depthsOf(s, work);
      const pubs: Array<{ id: string; d: number }> = [];
      const beds: Array<{ id: string; d: number }> = [];
      for (const r of s.summary.rooms) {
        work.n++;
        const d = depth.get(r.id) ?? null;
        if (d === null) continue;
        if (isPublic(r.uses)) pubs.push({ id: r.id, d });
        else if (isBedroomOnly(r.uses)) beds.push({ id: r.id, d });
      }
      for (const p of pubs) {
        for (const b of beds) {
          work.n++;
          pairs++;
          // Equal depth is no inversion: two rooms off one hall is the ideal.
          if (p.d > b.d) {
            inversions++;
            evidence.add(s, [p.id, b.id], `depth ${p.d} > depth ${b.d}`);
            first ??= { names, p: p.id, dp: p.d, b: b.id, db: b.d };
          }
        }
      }
    }
    if (!anyEntrance)
      return skipped("R3", orUnread(skips, judged.length === 0 ? "upper-storey" : "no-entrance"), skips);
    if (pairs === 0) return skipped("R3", orUnread(skips, "too-few-items"), skips);
    const good = pairs - inversions;
    const p = ramp({ num: BigInt(good), den: BigInt(pairs) }, { num: 0n, den: 1n }, { num: 1n, den: 1n });
    const message = first
      ? `${capFirst(first.names.get(first.p)!)} is ${first.dp} doors in from the entrance and ${first.names.get(first.b)} ${first.db}: ` +
        `${inversions} of ${pairs} living-to-bedroom pair${pairs === 1 ? "" : "s"} ${inversions === 1 ? "puts" : "put"} the public room deeper than the bedroom.`
      : `No living, dining or kitchen room is deeper from the entrance than a bedroom (${pairs} pair${pairs === 1 ? "" : "s"}).`;
    return {
      measured: { num: good, den: pairs },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips,
    };
  },
};

// ---------------------------------------------------------------------------
// R7 · daylight ratio (light)
// ---------------------------------------------------------------------------

/**
 * One piece of glazing as R7 reads it in one room: its id, its area in lattice units, and whether it stands
 * at its kind's default heights (`null` for a roof window, whose length is always written).
 */
interface Glazing {
  id: string;
  area: bigint;
  defaults: boolean | null;
}

/** Did reading which rooms some storey's windows light stop at its step count? Nothing is then judged on them. */
const lightUnread = (storeys: readonly TasteStorey[]): boolean => storeys.some((s) => s.light.stop !== undefined);

/** The glazed doors and roof windows a storey's rooms list: what R7 and R12 walk of them at most. */
const lightEntries = (s: TasteStorey, doorVisits = 1): number =>
  [...s.light.other.values()].reduce((n, l) => n + doorVisits * l.doors.length + l.roof.length, 0);

/** The window walk's size: the windows, or each one's rooms where some light two. */
const windowEntries = (s: TasteStorey): number => s.light.windows.reduce((n, w) => n + Math.max(1, w.rooms.length), 0);

/**
 * The glazing of each room (`src/analyze/storey-light.ts`), built once per storey, one unit per piece
 * and room: the windows in source order, each in every room it lights (not one it looks from into another
 * room indoors), then the glazed doors to the
 * outside and the roof windows over the room. A roof window over the edge rooms share lights each of
 * them, by an even share of its pane.
 */
function glazingByRoom(s: TasteStorey, work: Work): Map<string, Glazing[]> {
  const out = new Map<string, Glazing[]>();
  const add = (room: string, g: Glazing): void => {
    const list = out.get(room);
    if (list) list.push(g);
    else out.set(room, [g]);
  };
  for (const { el, rooms, dark } of s.light.windows) {
    work.n += Math.max(1, rooms.length);
    const area = lattice(el.width) * (lattice(el.head) - lattice(el.sill));
    const defaults = el.sill === WINDOW_SILL && el.head === WINDOW_HEAD;
    for (const { room } of rooms) if (!dark.has(room)) add(room, { id: el.id, area, defaults });
  }
  const shares = new Map<RRoofWindow, bigint>();
  for (const { roof } of s.light.other.values())
    for (const w of roof) {
      work.n++;
      shares.set(w, (shares.get(w) ?? 0n) + 1n);
    }
  for (const [room, { doors, roof }] of s.light.other) {
    work.n += doors.length + roof.length;
    for (const { el } of doors) {
      const area = lattice(el.width) * (lattice(el.head) - lattice(el.sill ?? 0));
      add(room, { id: el.id, area, defaults: el.head === DOOR_HEAD && !el.sill });
    }
    for (const w of roof)
      add(room, { id: w.id, area: (lattice(w.width) * lattice(w.length)) / shares.get(w)!, defaults: null });
  }
  return out;
}

/** A shortfall can disappear at display precision. Keep the direction
 * visible when the value would print exactly like the target. */
function comparison(value: Ratio, target: Ratio, places: number, scale = 1n): string {
  const shown = fmtRatio(value.num * scale, value.den, places);
  const diff = value.num * target.den - target.num * value.den;
  if (diff === 0n || shown !== fmtRatio(target.num * scale, target.den, places)) return shown;
  return diff < 0n ? `just under ${shown}` : `just over ${shown}`;
}

const R7: TasteCriterionDef = {
  id: "R7",
  weight: 1,
  // names (V) + the IR elements (E, whose windows `buildingLight` finds) + the window index (W) + the
  // rooms (V) + each room's own windows (at most W in all; W counts a window once for each room it
  // serves), per storey; the glazed doors and roof windows three times, once to share the roof windows.
  cost: (storeys) =>
    storeys.reduce(
      (n, s) => n + 2 * s.summary.rooms.length + s.ir.elements.length + 2 * windowEntries(s) + 3 * lightEntries(s),
      1,
    ),
  judge(storeys, profile, work) {
    if (lightUnread(storeys)) return skipped("R7", "taste-budget", [], profile);
    const target = profile.daylightTarget;
    const pct = `${fmtRatio(target.num * 100n, target.den, 2)} %`;
    const items: number[] = [];
    const skips: TasteSkip[] = [];
    let meeting = 0;
    let worst: { names: Map<string, string>; id: string; v: Ratio } | null = null;
    const evidence = new EvidenceList();
    for (const s of storeys) {
      const names = namesOf(s, work, storeys.length > 1);
      const byRoom = glazingByRoom(s, work);
      for (const r of s.summary.rooms) {
        work.n++;
        if (!isHabitable(r.uses)) continue;
        const net = r.net_area_m2 !== undefined;
        // A centi-square-metre integer: `describe()` prints areas to 2 decimals, so this is exact.
        const aC = BigInt(Math.round((net ? r.net_area_m2! : r.area_m2) * 100));
        if (aC <= 0n) {
          skips.push({
            criterion: "R7",
            reason: "too-small",
            room: r.id,
            ...(s.level !== undefined ? { level: s.level } : {}),
          });
          continue;
        }
        const own = byRoom.get(r.id) ?? [];
        let g = 0n;
        // "heights default" when every window of THIS room stands at the default 900/2100 datum (a
        // glazed door at the default door head); a roof window has no default to stand at.
        let defaults = own.some((w) => w.defaults !== null);
        for (const w of own) {
          work.n++;
          g += w.area;
          if (w.defaults === false) defaults = false;
        }
        // v = G / A with G in mm²·10⁶ and A in m²/100 = mm²·10⁴: v = g / (aC · 10¹⁰).
        const v: Ratio = { num: g, den: aC * 10n ** 10n };
        const meets = v.num * target.den >= target.num * v.den;
        // Glass onto a porch lets in light that is not measured, so a figure under the target would be too low.
        if (!meets && s.light.ontoPorch.has(r.id)) {
          skips.push({ criterion: "R7", reason: "window-onto-open-porch", room: r.id, ...levelOf(s) });
          continue;
        }
        const p = ramp(v, { num: 0n, den: 1n }, target);
        items.push(p);
        if (meets) meeting++;
        if (worst === null || v.num * worst.v.den < worst.v.num * v.den) worst = { names, id: r.id, v };
        evidence.add(
          s,
          [r.id, ...own.map((w) => w.id)],
          `glazing ${fmtRatio(g, 10n ** 12n, 2)} m² / ${net ? "net" : "centreline"} floor ${fmtRatio(aC, 100n, 2)} m² = ` +
            `${meets ? fmtRatio(v.num, v.den, 4) : comparison(v, target, 4)} (target ${fmtRatio(target.num, target.den, 4)})${defaults ? "; heights default" : ""}`,
        );
      }
    }
    if (items.length === 0)
      return skipped("R7", skips.find((x) => x.reason !== "too-small")?.reason ?? "too-few-items", skips, profile);
    const p = meanPermyriad(items.map((x) => ({ p: x, w: 1 })))!;
    const n = items.length;
    const message =
      meeting === n
        ? `${n === 1 ? "The habitable room has" : `All ${n} habitable rooms have`} glazing of at least ${pct} of the floor area.`
        : `${meeting} of ${n} habitable room${n === 1 ? "" : "s"} ${meeting === 1 || n === 1 ? "reaches" : "reach"} glazing of ${pct} of the floor area; ` +
          `${worst!.names.get(worst!.id)} has ${comparison(worst!.v, target, 2, 100n)} %.`;
    return {
      measured: { num: meeting, den: n },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips,
    };
  },
};

// ---------------------------------------------------------------------------
// R14 · common area at the heart (circulation)
// ---------------------------------------------------------------------------

/**
 * Each system room's integer TOTAL DEPTH T: the sum of step distances to every other node of
 * the system (the component of `exterior`, the carrier included), on the simple access graph
 * `describe --facts syntax` reads (`accessDigraph`, an ambiguous connector joining nothing, nor a door
 * onto ground closed off from the street).
 * Within one storey, ranking by T is ranking by RRA (RRA = 2(T/(k−1) − 1)/((k−2)·D_k), one
 * D_k per storey), with no `log2`. Work: E for the graph, V + 2E for the neighbour lists, V for
 * the system, then V + 2E per system room's breadth-first walk.
 */
function totalDepths(s: TasteStorey, work: Work): Map<string, number> {
  const access = s.summary.access;
  work.n += access.edges.length;
  const g = accessDigraph(
    access.rooms.map((r) => r.id),
    access.edges.filter((e) => e.closedGround === undefined),
  );
  const nbrs = new Map<string, string[]>();
  for (const n of g.nodes) {
    const out = g.out(n);
    work.n += 1 + out.length;
    nbrs.set(n, [...new Set(out.map((e) => e.to))]);
  }
  // A room walked to only across closed ground has a depth and is not of the component; nor is one a shaft alone reaches.
  const closed = access.edges.some((e) => e.closedGround !== undefined);
  const system: string[] = [];
  for (const r of access.rooms) {
    work.n++;
    if (r.depthFromEntrance !== null && !byShaftOnly(r)) system.push(r.id);
  }
  const out = new Map<string, number>();
  for (const id of system) {
    const dist = new Map<string, number>([[id, 0]]);
    const queue = [id];
    for (let i = 0; i < queue.length; i++) {
      const n = queue[i]!;
      const next = nbrs.get(n) ?? [];
      work.n += 1 + next.length;
      for (const m of next) {
        if (dist.has(m)) continue;
        dist.set(m, dist.get(n)! + 1);
        queue.push(m);
      }
    }
    if (closed && !dist.has(EXTERIOR_NODE)) continue;
    let t = 0;
    for (const d of dist.values()) t += d;
    out.set(id, t);
  }
  return out;
}

const R14: TasteCriterionDef = {
  id: "R14",
  entrances: "lowest",
  weight: 1,
  // names (V) + the graph and walks ((V + 2)·(V + 1 + 2E) bounds E + (V + 1 + 2E) + V + V·(V + 1
  // + 2E)) + the ranks (V²) + the common-room scan (V), on the one judged storey.
  cost: (storeys) => {
    const s = storeys.find((x) => !x.upper);
    if (!s) return 1;
    const v = s.summary.access.rooms.length;
    const e = s.summary.access.edges.length;
    return 1 + 2 * s.summary.rooms.length + (v + 2) * (v + 1 + 2 * e) + v * v;
  },
  judge(storeys, _profile, work) {
    const { judged, skips } = joinedStoreys("R14", storeys);
    if (judged.length === 0) return skipped("R14", orUnread(skips, "upper-storey"), skips);
    // PS5.1a judges one storey (the lowest); a single-storey plan is that storey.
    const s = judged[0]!;
    if (!s.summary.access.hasEntrance) return skipped("R14", orUnread(skips, "no-entrance"), skips);
    const t = totalDepths(s, work);
    const n = t.size;
    if (n < 3) return skipped("R14", orUnread(skips, "too-few-items"), skips);
    // Rank 1 = the smallest T; ties share the better rank. One pass over the others per room.
    const rank = new Map<string, number>();
    for (const [id, ti] of t) {
      let r = 1;
      for (const v of t.values()) {
        work.n++;
        if (v < ti) r++;
      }
      rank.set(id, r);
    }
    const names = namesOf(s, work, storeys.length > 1);
    let best: { id: string; r: number } | null = null;
    for (const room of s.summary.rooms) {
      work.n++;
      const r = rank.get(room.id);
      if (!isCommon(room.uses) || r === undefined) continue;
      if (best === null || r < best.r) best = { id: room.id, r };
    }
    if (best === null) return skipped("R14", orUnread(skips, "too-few-items"), skips);
    const c = Math.ceil(n / 3);
    // 1 at rank ⌈n/3⌉ or better, linear to 0 at rank n.
    const p =
      best.r <= c
        ? ONE
        : ramp({ num: BigInt(best.r), den: 1n }, { num: BigInt(n), den: 1n }, { num: BigInt(c), den: 1n });
    const evidence = new EvidenceList();
    evidence.add(s, [best.id], `total depth ${t.get(best.id)}, rank ${best.r} of ${n}`);
    const heart = [...rank].filter(([, r]) => r === 1).map(([id]) => id);
    if (best.r > 1) evidence.add(s, heart, `total depth ${t.get(heart[0]!)}, rank 1 of ${n}`);
    // At most three rooms are named; the rest are counted.
    const named = heart.slice(0, 3).map((id) => names.get(id));
    const others = heart.length > 3 ? ` and ${heart.length - 3} more` : "";
    const message =
      best.r <= c
        ? `${capFirst(names.get(best.id)!)} ranks ${best.r} of ${n} rooms by total depth to every other space: at the heart of the plan.`
        : `${capFirst(names.get(best.id)!)} ranks ${best.r} of ${n} rooms by total depth to every other space; ` +
          `${named.join(" and ")}${others} ${heart.length === 1 ? "ranks" : "rank"} 1.`;
    return {
      measured: { num: best.r, den: n },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips,
    };
  },
};

// ---------------------------------------------------------------------------
// Shared readings of PS5.1b: room rings on the lattice, wet uses, circulation rooms
// ---------------------------------------------------------------------------

const WET_USES = new Set(["bath", "wc", "utility"]);
const CIRCULATION_USES = new Set(["hall", "circulation", "entry"]);
const isWetUse = (uses: readonly string[]): boolean => uses.some((u) => WET_USES.has(u));
/** A circulation room: a hall, circulation or entry use, and no public or bedroom use (a
 *  "living hall" is a living room for zoning). */
const isCirculationRoom = (uses: readonly string[]): boolean =>
  uses.some((u) => CIRCULATION_USES.has(u)) && !isPublic(uses) && !uses.includes("bedroom");

/** The storey's IR rooms, in source order. */
const irRoomsOf = (s: TasteStorey): RRoom[] => s.ir.elements.filter((e): e is RRoom => e.kind === "room");

/** How many vertices a room's ring has (a rectangle has four; a circle its tessellation). */
const ringSize = (r: RRoom): number => r.poly?.length ?? 4;

/** Reserve both walks before the judge starts, including a ring rejected at its last join. */
const circleReads = (room: RRoom): number => 2 * (room.edges?.length ?? 0);

/** Identify a full turn from the authored joins, before tessellation. Rounding a join to
 * 0.001 mm can move the two solved centres in opposite directions. Short arcs and near
 * diameters amplify that error, so weight each centre by sin²(sweep) up to a common
 * factor of r⁴. Two exact semicircles already have the same midpoint. */
function circleOf(room: RRoom, work: Work): RRoom["circle"] {
  const edges = room.edges;
  if (!edges || edges[0]?.t !== "arc") return room.circle;
  const { center, r, sweep } = edges[0].arc;
  let turn = 0;
  let weight = 0;
  let dx = 0;
  let dy = 0;
  for (const e of edges) {
    work.n++;
    if (e.t !== "arc") return;
    const a = e.arc;
    if (a.sweep * sweep <= 0 || a.r !== r) return;
    turn += a.sweep;
    const w = crossMm(a.center, a.a, a.b) ** 2;
    weight += w;
    dx += (a.center.x - center.x) * w;
    dy += (a.center.y - center.y) * w;
  }
  if (Math.abs(Math.abs(turn) - 2 * Math.PI) > 1e-3) return;
  const c = weight === 0 ? center : { x: center.x + dx / weight, y: center.y + dy / weight };
  for (const e of edges) {
    work.n++;
    // A closed loop has one join per edge. Check each against the same circle.
    if (e.t !== "arc" || Math.abs(distanceBetween(e.arc.a, c) - r) > 0.001) return;
  }
  return { c, r };
}

/** Keep the source point for distances measured relative to a corner (R16). */
interface RingPoint extends LatticePoint {
  mm: Point;
}

/**
 * A room's floor ring on the 0.001 mm lattice, from the SHAPE: the polygon a polygonal or
 * circular room carries, else the rectangle the room IS (`at`/`size` of a rectangular room is
 * its floor, not a box around one). A vertex equal on the lattice to the one before it is dropped,
 * and so is a last vertex equal to the first (an explicitly closed ring, a doubled point, a jog the
 * grid snapped onto its neighbour), as `effectiveVertices` drops them: {@link cornersOf} would read
 * both copies of a repeated vertex as a straight run and drop the corner. One unit of work per
 * vertex read.
 */
function latticeRing(r: RRoom, work: Work): RingPoint[] {
  const pts = r.poly ?? rectRing({ x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h });
  const out: RingPoint[] = [];
  for (const p of pts) {
    work.n++;
    const q = { x: lattice(p.x), y: lattice(p.y), mm: p };
    const last = out[out.length - 1];
    if (last === undefined || last.x !== q.x || last.y !== q.y) out.push(q);
  }
  while (out.length > 1 && out[0]!.x === out[out.length - 1]!.x && out[0]!.y === out[out.length - 1]!.y) out.pop();
  return out;
}

/** The ring with repeated and collinear vertices dropped, so every vertex left is a corner. */
function cornersOf(ring: readonly RingPoint[], work: Work): RingPoint[] {
  const out: RingPoint[] = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    work.n++;
    const a = ring[(i + n - 1) % n]!;
    const b = ring[i]!;
    const c = ring[(i + 1) % n]!;
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (cr !== 0n) out.push(b);
  }
  return out;
}

/** Each room's uses by id, from `describe()` (`roomUses`), built once per storey: one unit per room. */
function usesOf(s: TasteStorey, work: Work): Map<string, readonly string[]> {
  const out = new Map<string, readonly string[]>();
  for (const r of s.summary.rooms) {
    work.n++;
    out.set(r.id, r.uses);
  }
  return out;
}

/** Does the plan read as a non-residential building (lint's PS2.18 reading, every storey's
 *  rooms)? One unit of work per room. */
function nonDwelling(storeys: readonly TasteStorey[], work: Work): boolean {
  const all = storeys.flatMap((s) => s.summary.rooms);
  work.n += all.length;
  return (
    dwellingReading(all.map((r) => ({ id: r.id, label: r.label, uses: r.uses as UseKind[] }))) === "non-residential"
  );
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const levelOf = (s: TasteStorey): { level?: number } => (s.level !== undefined ? { level: s.level } : {});

// ---------------------------------------------------------------------------
// R6 · furniture–use match (furnishing)
// ---------------------------------------------------------------------------

/** The words a bedroom's defining piece is written with (`bed` and its `or` words), from the
 *  table `finish` furnishes from (`src/lint/defining.ts`). */
const BED_WORDS: ReadonlySet<string> = /* @__PURE__ */ pure(
  () => new Set(definingItems("bedroom").flatMap((i) => [i.category, ...(i.or ?? [])])),
);

/**
 * Kitchen-zoned categories R6 does not judge: a bare work surface. The catalogue zones `counter`
 * and `worktop` as kitchen so a kitchen's worktop counts as its fixture, but a counter is also a
 * laundry bench, a workshop bench or a desk (`examples/bungalow.arch`'s laundry,
 * `examples/materials.arch`'s workshop), so its presence outside a kitchen claims nothing.
 */
const R6_SURFACES: ReadonlySet<string> = new Set(["counter", "worktop"]);

/** The zones R6 reads a piece by (none for a bare work surface). */
const r6Zones = (category: string): readonly string[] =>
  R6_SURFACES.has(category) ? [] : (fixtureSpec(category)?.zones ?? []);
/** Does R6 judge a piece of this category: a zoned piece or a bedroom's defining piece? */
const r6Judges = (category: string): boolean => r6Zones(category).length > 0 || BED_WORDS.has(category);

/**
 * Is the lattice point strictly inside the ring? An exact even-odd ray cast in integers; a point
 * on the ring's boundary is in no room (it cannot be told which), so it is not judged.
 */
function strictlyInside(p: LatticePoint, ring: readonly LatticePoint[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    // On the edge a–b: collinear and within its extent.
    const cr = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (
      cr === 0n &&
      (a.x < b.x ? a.x : b.x) <= p.x &&
      p.x <= (a.x < b.x ? b.x : a.x) &&
      (a.y < b.y ? a.y : b.y) <= p.y &&
      p.y <= (a.y < b.y ? b.y : a.y)
    )
      return false;
    if (a.y > p.y !== b.y > p.y) {
      // The crossing's x against p.x, cross-multiplied by the sign of (b.y − a.y).
      const lhs = (p.x - a.x) * (b.y - a.y);
      const rhs = (b.x - a.x) * (p.y - a.y);
      if (b.y > a.y ? lhs < rhs : lhs > rhs) inside = !inside;
    }
  }
  return inside;
}

/**
 * R6 · furniture–use match. Judged pieces: a catalogue piece with a `wet` or `kitchen` zone
 * (`src/fixtures-catalog.ts`), and a bedroom's defining piece (`bed` and its `or` words). A
 * zoned piece matches a room with a use of one of its zones (wet = bath, WC or utility); a bed
 * mismatches only a room with no bedroom use AND a public or wet use (a bed in a study or an
 * unnamed spare room is no claim). Sofas and dining tables carry no zone, so they are not judged
 * (design §3: out of PS5.1), and neither is a bare work surface ({@link R6_SURFACES}). A piece
 * belongs to its declared room (`in <room>`), else to the room whose floor strictly contains its
 * footprint's centre; a piece in an unclassified room or in no room is not an item. v = 1 −
 * mismatches/pieces; ramp 0 → 1. A plan that reads as non-residential is skipped (`non-dwelling`):
 * the table describes a home's rooms, and a clinic's consulting-room basin is not a bath fitting
 * out of place (`examples/clinic.arch`).
 *
 * Source: the catalogue's own semantics (zones, the defining table), read in `src/` [V]; there is
 * no external threshold.
 */
const R6: TasteCriterionDef = {
  id: "R6",
  weight: 1,
  // the dwelling reading (V) + names (V) + uses (V) + the elements (E) + the rings (Σ ring
  // vertices) + per piece: one unit, plus its outline's points and a containment test over every ring
  // when the piece names no room.
  cost: (storeys) =>
    storeys.reduce((n, s) => {
      const rooms = irRoomsOf(s);
      const verts = rooms.reduce((k, r) => k + ringSize(r), 0);
      const pieces = s.ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
      // Only a judged piece that names no room is looked up in the rings.
      const looked = pieces.filter((f) => f.room === undefined && r6Judges(f.category));
      const points = looked.reduce((k, f) => k + (f.poly?.length ?? 0), 0);
      return (
        n +
        3 * s.summary.rooms.length +
        s.ir.elements.length +
        verts +
        pieces.length +
        points +
        looked.length * (rooms.length + verts)
      );
    }, 1),
  judge(storeys, _profile, work) {
    if (nonDwelling(storeys, work)) return skipped("R6", "non-dwelling");
    let pieces = 0;
    let mismatches = 0;
    const evidence = new EvidenceList();
    let first: { names: Map<string, string>; room: string; category: string } | null = null;
    for (const s of storeys) {
      const names = namesOf(s, work, storeys.length > 1);
      const uses = usesOf(s, work);
      const rings: Array<{ id: string; ring: LatticePoint[] }> = [];
      const furniture: RFurniture[] = [];
      for (const e of s.ir.elements) {
        work.n++;
        if (e.kind === "room") rings.push({ id: e.id, ring: latticeRing(e as RRoom, work) });
        else if (e.kind === "furniture") furniture.push(e as RFurniture);
      }
      for (const f of furniture) {
        work.n++;
        if (!r6Judges(f.category)) continue;
        const zones = r6Zones(f.category);
        let room = f.room;
        if (room === undefined) {
          // The footprint's centre, doubled so it stays on the lattice; the rings are doubled too. An outline's
          // middle is a point inside it, which its box's centre need not be.
          if (f.poly) work.n += f.poly.length;
          const mid = pieceMid(f);
          const c = f.poly
            ? { x: 2n * lattice(mid.x), y: 2n * lattice(mid.y) }
            : { x: 2n * lattice(f.at.x) + lattice(f.size.w), y: 2n * lattice(f.at.y) + lattice(f.size.h) };
          for (const r of rings) {
            work.n += 1 + r.ring.length;
            if (
              strictlyInside(
                c,
                r.ring.map((p) => ({ x: 2n * p.x, y: 2n * p.y })),
              )
            ) {
              room = r.id;
              break;
            }
          }
        }
        const u = room === undefined ? undefined : uses.get(room);
        if (room === undefined || u === undefined || u.length === 0) continue;
        pieces++;
        const ok =
          zones.length > 0
            ? (zones.includes("wet") && isWetUse(u)) || (zones.includes("kitchen") && u.includes("kitchen"))
            : u.includes("bedroom") || !(isPublic(u) || isWetUse(u));
        if (ok) continue;
        mismatches++;
        const want =
          zones.length > 0
            ? zones.map((z) => (z === "wet" ? "a bath, WC or utility" : "a kitchen")).join(" or ")
            : "a bedroom";
        evidence.add(s, [f.id, room], `${f.category} in a room with uses ${u.join(" ")}: wants ${want} use`);
        first ??= { names, room, category: f.category };
      }
    }
    if (pieces === 0) return skipped("R6", "too-few-items");
    const good = pieces - mismatches;
    const p = ramp({ num: BigInt(good), den: BigInt(pieces) }, { num: 0n, den: 1n }, { num: 1n, den: 1n });
    const message = first
      ? `${an(first.category, "A")} stands in ${first.names.get(first.room)}, whose uses do not fit it: ` +
        `${mismatches} of ${plural(pieces, "judged piece")} ${mismatches === 1 ? "is" : "are"} in a room of the wrong use.`
      : `Every judged piece (${plural(pieces, "piece")}: plumbing, kitchen fittings, beds) stands in a room of its use.`;
    return {
      measured: { num: good, den: pieces },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips: [],
    };
  },
};

// ---------------------------------------------------------------------------
// R9 · proportion and R18 · shape regularity (geometry): the exact minimum rectangle
// ---------------------------------------------------------------------------

/** The rooms R9 judges: a habitable, bath or WC use (circulation and storage are exempt). */
const r9Judges = (uses: readonly string[]): boolean =>
  isHabitable(uses) || uses.includes("bath") || uses.includes("wc");
/** The rooms R18 judges: a bedroom, bath or kitchen use. */
const r18Judges = (uses: readonly string[]): boolean =>
  uses.includes("bedroom") || uses.includes("bath") || uses.includes("kitchen");

/** R9's ramp: habitable 3 → 2, a bath or WC alone 3.5 → 2.5. */
const r9Ramp = (habitable: boolean): { zero: Ratio; one: Ratio } =>
  habitable
    ? { zero: { num: 3n, den: 1n }, one: { num: 2n, den: 1n } }
    : { zero: { num: 7n, den: 2n }, one: { num: 5n, den: 2n } };

/** The cost of judging the rooms `pick` selects by their minimum rectangle. */
const minRectCriterionCost =
  (pick: (uses: readonly string[]) => boolean) =>
  (storeys: readonly TasteStorey[]): number =>
    storeys.reduce((n, s) => {
      const uses = new Map(s.summary.rooms.map((r) => [r.id, r.uses]));
      let k = n + 2 * s.summary.rooms.length + s.ir.elements.length;
      for (const r of irRoomsOf(s)) {
        if (!pick(uses.get(r.id) ?? [])) continue;
        k += 1 + circleReads(r) + ringSize(r) + minRectCost(ringSize(r));
      }
      return k;
    }, 1);

/**
 * R9 · proportion. Per room with a habitable, bath or WC use: aspect = long / short side of the
 * MINIMUM-AREA ENCLOSING RECTANGLE of the room's ring (`src/geometry/min-rect.ts`: exact, from
 * the shape, never the bounding box). A circular room reads 1. Ramps: habitable 3 → 2, bath or
 * WC alone 3.5 → 2.5. The criterion is the mean of its rooms; `measured` counts the rooms at 1.
 *
 * Sources: Palladio, I Quattro Libri dell'Architettura I.xxi (Book I, § 52 in the 1997
 * translation): the preferred room shapes are circular, square, or rectangles of 2/1, 3/2, 4/3,
 * 5/3 or √2/1, the longest 2:1, as read in Branko Mitrović, "Andrea Palladio's Villa Cornaro in
 * Piombino Dese", Nexus Network Journal 6(2), 2004,
 * https://www.maths.tcd.ie/EMIS/journals/NNJ/Mitrovic.html [S]; the anchors
 * are ResPlan priors, "Aspect ratio (min rotated rectangle) p50/p95 bedroom 1.19/1.57; kitchen
 * 1.29/1.90; bath 1.58/2.24; living 1.32/2.26" [ResPlan prior, taste notes §4]: the habitable
 * `one` at 2 sits above every habitable p95 but living's (2.26), the bath `one` at 2.5 above the
 * bath p95 (2.24); each `zero` is one unit further out.
 */
const R9: TasteCriterionDef = {
  id: "R9",
  weight: 1,
  cost: minRectCriterionCost(r9Judges),
  judge(storeys, _profile, work) {
    const items: number[] = [];
    const skips: TasteSkip[] = [];
    let meeting = 0;
    let worst: { names: Map<string, string>; id: string; v: Ratio; one: Ratio } | null = null;
    const evidence = new EvidenceList();
    for (const s of storeys) {
      const names = namesOf(s, work, storeys.length > 1);
      const uses = usesOf(s, work);
      for (const r of s.ir.elements) {
        work.n++;
        if (r.kind !== "room") continue;
        const room = r as RRoom;
        const u = uses.get(room.id) ?? [];
        if (!r9Judges(u)) continue;
        const { zero, one } = r9Ramp(isHabitable(u));
        let long = 1n;
        let short = 1n;
        const circle = circleOf(room, work);
        if (!circle) {
          const mr = minAreaRect(latticeRing(room, work), work);
          if (mr === null) {
            skips.push({ criterion: "R9", reason: "too-small", room: room.id, ...levelOf(s) });
            continue;
          }
          long = mr.long;
          short = mr.short;
        }
        const v = { num: long, den: short };
        items.push(ramp(v, zero, one));
        if (long * one.den <= short * one.num) meeting++;
        else if (worst === null || long * worst.v.den > worst.v.num * short) worst = { names, id: room.id, v, one };
        evidence.add(
          s,
          [room.id],
          `aspect ${comparison(v, one, 2)} of the ${circle ? "circle" : "minimum enclosing rectangle"} ` +
            `(score 1 at ${fmtRatio(one.num, one.den, 1)}, 0 at ${fmtRatio(zero.num, zero.den, 1)})`,
        );
      }
    }
    if (items.length === 0) return skipped("R9", "too-few-items", skips);
    const p = meanPermyriad(items.map((x) => ({ p: x, w: 1 })))!;
    const n = items.length;
    const message =
      meeting === n
        ? `${n === 1 ? "The judged room is" : `All ${n} judged rooms are`} no longer than 2:1 (2.5:1 for a bathroom or WC).`
        : `${meeting} of ${plural(n, "room")} ${meeting === 1 || n === 1 ? "keeps" : "keep"} to 2:1 (2.5:1 for a bathroom or WC); ` +
          `${worst!.names.get(worst!.id)} is ${comparison(worst!.v, worst!.one, 2)}:1.`;
    return {
      measured: { num: meeting, den: n },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips,
    };
  },
};

/**
 * R18 · shape regularity. Per room with a bedroom, bath or kitchen use: rectangularity = ring
 * area / area of its minimum enclosing rectangle (the R9 helper), exact:
 * `area2 · |e|² / (2 · long · short)`. Ramp 0.75 → 0.9. A circular room is skipped
 * (`curved-room`): a circle is regular, and its rectangle would say π/4.
 *
 * Source: Alexander, A Pattern Language, 191 (the shape of indoor space) [V]; the anchors are
 * ResPlan priors, "Rectangularity p10 bedroom 0.83, bath 0.98, kitchen 0.93" [ResPlan prior,
 * taste notes §4]: the `one` at 0.9 sits between the bedroom and kitchen p10s, the `zero` at
 * 0.75 is an L that has lost a quarter of its rectangle.
 */
const R18: TasteCriterionDef = {
  id: "R18",
  weight: 1,
  cost: minRectCriterionCost(r18Judges),
  judge(storeys, _profile, work) {
    const target = { num: 9n, den: 10n };
    const items: number[] = [];
    const skips: TasteSkip[] = [];
    let meeting = 0;
    let worst: { names: Map<string, string>; id: string; v: Ratio } | null = null;
    const evidence = new EvidenceList();
    for (const s of storeys) {
      const names = namesOf(s, work, storeys.length > 1);
      const uses = usesOf(s, work);
      for (const r of s.ir.elements) {
        work.n++;
        if (r.kind !== "room") continue;
        const room = r as RRoom;
        if (!r18Judges(uses.get(room.id) ?? [])) continue;
        if (circleOf(room, work)) {
          skips.push({ criterion: "R18", reason: "curved-room", room: room.id, ...levelOf(s) });
          continue;
        }
        const ring = latticeRing(room, work);
        const mr = minAreaRect(ring, work);
        if (mr === null) {
          skips.push({ criterion: "R18", reason: "too-small", room: room.id, ...levelOf(s) });
          continue;
        }
        const v: Ratio = { num: latticeArea2(ring) * mr.norm2, den: 2n * mr.long * mr.short };
        items.push(ramp(v, { num: 3n, den: 4n }, target));
        if (v.num * target.den >= target.num * v.den) meeting++;
        if (worst === null || v.num * worst.v.den < worst.v.num * v.den) worst = { names, id: room.id, v };
        evidence.add(
          s,
          [room.id],
          `floor / minimum enclosing rectangle = ${comparison(v, target, 4)} (score 1 at 0.9, 0 at 0.75)`,
        );
      }
    }
    if (items.length === 0) return skipped("R18", "too-few-items", skips);
    const p = meanPermyriad(items.map((x) => ({ p: x, w: 1 })))!;
    const n = items.length;
    const message =
      meeting === n
        ? `${n === 1 ? "The judged room fills" : `All ${n} judged rooms fill`} at least 90 % of ${n === 1 ? "its" : "their"} enclosing rectangle.`
        : `${meeting} of ${plural(n, "bedroom, bathroom or kitchen", "bedrooms, bathrooms or kitchens")} ` +
          `${meeting === 1 || n === 1 ? "fills" : "fill"} 90 % of the enclosing rectangle; ` +
          `${worst!.names.get(worst!.id)} fills ${comparison(worst!.v, target, 1, 100n)} %.`;
    return {
      measured: { num: meeting, den: n },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips,
    };
  },
};

// ---------------------------------------------------------------------------
// R11 · kitchen–dining link (zoning)
// ---------------------------------------------------------------------------

/**
 * R11 · kitchen–dining link. Per room with a kitchen use: linked iff it also has a living or
 * dining use (open plan), or an access edge (a door or an opening, a derived `open between`
 * included; an ambiguous connector joins nothing) joins it to a room with a living or dining
 * use. v = linked / kitchens; ramp 0 → 1. A plan that reads as non-residential is skipped
 * (`non-dwelling`): the pattern is a home's (a café's kitchen serves a seating area, which no use
 * names, `examples/corner-cafe.arch`).
 *
 * Sources: Alexander, A Pattern Language, 139 (farmhouse kitchen) [V]; "Kitchen ↔ living 99 %
 * touch, 79 % open plan" [ResPlan prior, taste notes §4].
 */
const R11: TasteCriterionDef = {
  id: "R11",
  weight: 1,
  // the dwelling reading (V) + names (V) + uses (V) + the room scan (V) + each kitchen's edge
  // scan (K·E).
  cost: (storeys) =>
    storeys.reduce((n, s) => {
      const k = s.summary.rooms.filter((r) => r.uses.includes("kitchen")).length;
      return n + 4 * s.summary.rooms.length + k * s.summary.access.edges.length;
    }, 1),
  judge(storeys, _profile, work) {
    if (nonDwelling(storeys, work)) return skipped("R11", "non-dwelling");
    let kitchens = 0;
    let linked = 0;
    const evidence = new EvidenceList();
    let first: { names: Map<string, string>; id: string } | null = null;
    const skips: TasteSkip[] = [];
    for (const s of storeys) {
      const names = namesOf(s, work, storeys.length > 1);
      const uses = usesOf(s, work);
      for (const r of s.summary.rooms) {
        work.n++;
        if (!r.uses.includes("kitchen")) continue;
        kitchens++;
        if (isCommon(r.uses)) {
          linked++;
          evidence.add(s, [r.id], "open plan: the kitchen has a living or dining use");
          continue;
        }
        let via: { edge: string; room: string } | null = null;
        for (const e of s.summary.access.edges) {
          work.n++;
          if (via || e.ambiguous || e.exterior) continue;
          const [a, b] = e.between;
          const other = a === r.id ? b : b === r.id ? a : null;
          if (other !== null && isCommon(uses.get(other) ?? [])) via = { edge: e.doorId, room: other };
        }
        if (via) {
          linked++;
          evidence.add(s, [r.id, via.edge, via.room], "a door or opening joins the kitchen to a living or dining room");
        } else if (s.summary.access.open_runs_omitted) {
          // No door joins them, but a wall that comes out may: neither linked nor cut off.
          kitchens--;
          skips.push({ criterion: "R11", reason: "open-runs-unread", room: r.id, ...levelOf(s) });
        } else {
          evidence.add(s, [r.id], "no door or opening to a living or dining room");
          first ??= { names, id: r.id };
        }
      }
    }
    if (kitchens === 0) return skipped("R11", orUnread(skips, "too-few-items"), skips);
    const p = ramp({ num: BigInt(linked), den: BigInt(kitchens) }, { num: 0n, den: 1n }, { num: 1n, den: 1n });
    const message = first
      ? `${capFirst(first.names.get(first.id)!)} has no door or opening to a living or dining room: ` +
        `${linked} of ${plural(kitchens, "kitchen")} ${linked === 1 || kitchens === 1 ? "is" : "are"} linked to where people eat.`
      : kitchens === 1
        ? "The kitchen opens onto a living or dining room, or shares one."
        : `All ${kitchens} kitchens open onto a living or dining room, or share one.`;
    return {
      measured: { num: linked, den: kitchens },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips,
    };
  },
};

// ---------------------------------------------------------------------------
// R12 · dwelling aspect (light)
// ---------------------------------------------------------------------------

/** On ordinary walls both indoor ends must already touch the window. A thick
 * wall can reach a second room beyond the edge tolerance (including rounded faces). */
const needsAspectProbe = ({ el, rooms }: StoreyLight["windows"][number]): boolean =>
  rooms.length > 1 || (el.host?.thickness ?? 0) > 2 * DEFAULT_TOL;

/** Reads outside connectorFaces' callback. roomsAtPoint walks the ring once.
 * On each thick-wall normal firstFloor tests containment (boundary and winding)
 * and can cross every exact edge, first building those edges for a straight ring. */
function aspectContactReads(box: RoomBox, thick: boolean): number {
  const e = box.poly?.length ?? 4;
  return e + (thick ? 2 * (2 * e + (box.edges?.length ?? 2 * e)) : 0);
}

/** Cost and judge query the same source-ordered room index. Per face the connector
 * reads 2V + 3 plus the nearby rings. Each straight leg charges 2e for crossings
 * and at most (2e + 2)e for spans. An arc charges 5e and (4e + 2) · 2e instead.
 * Include centre membership and the final confirmation of the two rooms. */
function aspectWindowCost(s: TasteStorey): number {
  const cost = { n: 0 };
  let index: ReturnType<typeof aspectRooms> | undefined;
  for (const w of s.light.windows) {
    cost.n += Math.max(1, w.rooms.length);
    if (!needsAspectProbe(w)) continue;
    index ??= aspectRooms(s, cost);
    const rects = index.near(w.el);
    const thick = thickHost(w.el, DEFAULT_TOL);
    let face = 2 * rects.size + 3;
    for (const box of rects.values()) {
      const e = box.poly?.length ?? 4;
      const k = box.edges?.length ?? e;
      cost.n += aspectContactReads(box, !!thick);
      face += thick?.arc ? 9 * k + (4 * k + 2) * 2 * k : 7 * e + 2 * (2 * e + 2) * e;
    }
    cost.n += 1 + rects.size + 2 * face;
  }
  return cost.n;
}

function aspectRooms(s: TasteStorey, work: Work) {
  work.n += s.ir.elements.length;
  const rects = new Map<string, RoomBox>();
  const indoor = new Set<string>();
  for (const r of s.ir.elements) {
    if (r.kind !== "room") continue;
    rects.set(r.id, roomBox(r));
    if (!isOpenAirForDaylight(r)) indoor.add(r.id);
  }
  return { near: roomsByConnector(rects, DEFAULT_TOL), indoor };
}

/** A connection can fall back to two edge contacts on the SAME side of a partition.
 * Require the named rooms to hold opposite face probes, including on a courtyard wall. */
function indoorPane(
  el: StoreyLight["windows"][number]["el"],
  { near, indoor }: ReturnType<typeof aspectRooms>,
  work: Work,
): boolean {
  if (!el.host || !isOnHost(el)) return false;
  const rects = near(el);
  work.n += 1 + rects.size;
  const thick = !!thickHost(el, DEFAULT_TOL);
  for (const box of rects.values()) work.n += aspectContactReads(box, thick);
  const { between, ambiguous } = connectorConnection(el, rects, DEFAULT_TOL, "probe", (reads) => {
    work.n += reads;
  });
  if (ambiguous || between.length !== 2 || !between.every((id) => indoor.has(id))) return false;
  const { dist, arc } = faceProbe(el, DEFAULT_TOL);
  const { minus, plus } = wallFaceProbes(el.host, el.at, dist);
  const holds = (id: string, point: Point) => {
    const box = rects.get(id)!;
    work.n += 2 * (arc && box.edges ? box.edges.length : (box.poly?.length ?? 4));
    return onFace(point, box, !!arc);
  };
  const a = between[0]!;
  const b = between[1]!;
  return (holds(a, minus) && holds(b, plus)) || (holds(b, minus) && holds(a, plus));
}

/**
 * R12 · dwelling aspect. Pool the windows and glazed doors that look outside
 * from habitable rooms across storeys. A court can be an empty space or a
 * room recognised as open air by isOpenAirForDaylight (no explicit uses).
 * Exclude a window only when both ends are known to be indoors. Count a
 * shared pane once, taking the first habitable facing in compass order.
 * A roof window looks out on no side. 0 → 0; 1 → 0.5, or 0 when the plan declares `site` and that
 * one facing is the POLE side (the opposite of the site's `equator_side`); 2 or more → 1. A plan
 * that reads as non-residential (`dwellingReading`, PS2.18) is skipped (`non-dwelling`); a
 * multi-dwelling plan is read as one dwelling until PS2.14 (known-coarse, ADR 0032). The only
 * criterion that reads the compass: under a D4 frame with `north` fixed, it alone may move.
 *
 * Source: London Plan Policy D6 and the London Plan Guidance on housing design (C4.1: dual
 * aspect; single-aspect homes facing north avoided) [S]. "Windows on ≥ 2 sides bedroom 18 %,
 * living 41 %, kitchen 19 %" [ResPlan prior, taste notes §4], per room; this criterion asks
 * it of the dwelling.
 */
const R12: TasteCriterionDef = {
  id: "R12",
  weight: 1,
  // Dwelling reading + room scan + at most one evidence row per habitable room (3V),
  // plus the window associations, possible connections and other light.
  cost: (storeys) =>
    storeys.reduce((n, s) => n + 3 * s.summary.rooms.length + aspectWindowCost(s) + lightEntries(s, 2), 1),
  judge(storeys, _profile, work) {
    if (nonDwelling(storeys, work)) return skipped("R12", "non-dwelling");
    if (lightUnread(storeys)) return skipped("R12", "taste-budget");
    const evidence = new EvidenceList();
    const all = new Set<CompassLetter>();
    let first: TasteStorey | undefined;
    let indoorWindow: TasteStorey | undefined;
    let roofLit: TasteStorey | undefined;
    let ontoPorch = false;
    // Read off the IR, not `describe().site`: a `hemisphere` written without a `street` (RM-D144)
    // orients the plan for this criterion too, though `describe()` names no direction for it.
    let site: { equator_side: CompassLetter } | undefined;
    for (const s of storeys) {
      site ??= siteOrientation(siteBlock(s.ir));
      const habitable = new Set<string>();
      for (const r of s.summary.rooms) {
        work.n++;
        if (!isHabitable(r.uses)) continue;
        habitable.add(r.id);
        ontoPorch ||= s.light.ontoPorch.has(r.id);
      }
      if (!habitable.size) continue;
      first ??= s;
      work.n++;
      const ids: string[] = [];
      const facings = new Set<CompassLetter>();
      let index: ReturnType<typeof aspectRooms> | undefined;
      for (const window of s.light.windows) {
        const { el, rooms } = window;
        work.n += Math.max(1, rooms.length);
        // Break ties clockwise from north, independent of room order.
        let rank = FACINGS.length;
        for (const { room, facing } of rooms) {
          if (habitable.has(room)) rank = Math.min(rank, FACINGS.indexOf(facing));
        }
        const outlook = FACINGS[rank];
        if (outlook === undefined) continue;
        if (needsAspectProbe(window)) {
          index ??= aspectRooms(s, work);
          if (indoorPane(el, index, work)) {
            indoorWindow ??= s;
            continue;
          }
        }
        facings.add(outlook);
        all.add(outlook);
        if (ids.length < MAX_EVIDENCE) ids.push(el.id);
      }
      // A glazed door can serve neighbours on the same side of a court.
      // Choose one habitable outlook per pane in the same order as for windows.
      const doorFacings = new Map<RDoor, CompassLetter>();
      for (const [room, { doors, roof }] of s.light.other) {
        work.n += doors.length + roof.length;
        if (!habitable.has(room)) continue;
        if (roof.length > 0) roofLit ??= s;
        for (const { el, facing } of doors) {
          const prior = doorFacings.get(el);
          if (!prior || FACINGS.indexOf(facing) < FACINGS.indexOf(prior)) doorFacings.set(el, facing);
        }
      }
      for (const [el, facing] of doorFacings) {
        work.n++;
        if (ids.length < MAX_EVIDENCE) ids.push(el.id);
        facings.add(facing);
        all.add(facing);
      }
      if (facings.size) {
        const sides = FACINGS.filter((f) => facings.has(f));
        evidence.add(
          s,
          ids,
          `habitable windows face ${sides.join(", ")}` +
            (site ? `; the pole side is ${oppositeLetter(site.equator_side)}` : ""),
        );
      }
    }
    if (!first) return skipped("R12", "too-few-items");
    // Score the whole dwelling in compass order, with evidence local to each storey.
    const sorted = FACINGS.filter((f) => all.has(f));
    // A side seen across a porch could be one more, unless two are known already.
    if (sorted.length < 2 && ontoPorch) return skipped("R12", "window-onto-open-porch");
    // A site with neither a `street` nor a `hemisphere` (RM-D144) has no equator side, as a plan
    // with no site.
    const pole = site ? oppositeLetter(site.equator_side) : null;
    const p = sorted.length === 0 ? 0 : sorted.length >= 2 ? ONE : sorted[0] === pole ? 0 : ONE / 2;
    const roofAndIndoor = indoorWindow && roofLit;
    if (!sorted.length) {
      const fact = roofAndIndoor
        ? "habitable rooms face outside only through roof windows"
        : indoorWindow
          ? "no habitable window faces outside"
          : "habitable windows face nothing";
      evidence.add(roofAndIndoor ?? indoorWindow ?? first, [], fact + (pole ? `; the pole side is ${pole}` : ""));
    }
    const single = indoorWindow ? "The dwelling looks out only to the" : "Every habitable window faces";
    const message =
      sorted.length === 0
        ? roofAndIndoor
          ? "The habitable rooms face outside only through windows in the roof: the dwelling has no aspect."
          : indoorWindow
            ? "No habitable room has a window facing outside: the dwelling has no aspect."
            : roofLit
              ? "The habitable rooms have windows in the roof only: the dwelling has no aspect."
              : "No habitable room has a window: the dwelling has no aspect."
        : sorted.length >= 2
          ? `The habitable rooms look out on ${sorted.length} sides (${sorted.join(", ")}): a dual-aspect dwelling.`
          : sorted[0] === pole
            ? `${single} ${sorted[0]}, the pole side: a single-aspect dwelling turned away from the sun.`
            : `${single} ${sorted[0]}: a single-aspect dwelling.`;
    return {
      measured: { num: sorted.length, den: 1 },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips: [],
    };
  },
};

// ---------------------------------------------------------------------------
// R15 · night-zone contiguity (zoning)
// ---------------------------------------------------------------------------

/**
 * Connected components by breadth-first search, labelled by the first node of each component in
 * `nodes` order (so the labels do not depend on edge order). Only nodes `keep` admits are walked
 * and only edges between two of them followed. One unit per node and per neighbour scanned:
 * at most `nodes + Σ degree`.
 */
function componentsOf(
  nodes: readonly string[],
  nbrs: ReadonlyMap<string, readonly string[]>,
  keep: (id: string) => boolean,
  work: Work,
): Map<string, string> {
  const label = new Map<string, string>();
  for (const start of nodes) {
    work.n++;
    if (label.has(start) || !keep(start)) continue;
    label.set(start, start);
    const queue = [start];
    for (let q = 0; q < queue.length; q++) {
      for (const m of nbrs.get(queue[q]!) ?? []) {
        work.n++;
        if (label.has(m) || !keep(m)) continue;
        label.set(m, start);
        queue.push(m);
      }
    }
  }
  return label;
}

/**
 * R15 · night-zone contiguity. Bedroom pairs (bedroom use, no public use) JOINED in the access
 * graph without the exterior node (a proxy for "same dwelling" until PS2.14: `terrace-row`'s
 * houses are not paired across). A pair is ZONED iff a path joins them whose every intermediate
 * room is a circulation room (hall, circulation, entry; no public or bedroom use) and which has
 * at least one: a bedroom-to-bedroom door is not zoning. Computed by components of the
 * circulation-only subgraph: zoned iff both bedrooms open onto a common component. v = zoned /
 * joined pairs; ramp 0 → 1. Needs two bedrooms joined. Upper storeys skip until PS0.3.
 *
 * Sources: 动静分区 (the practice of keeping the night zone apart from the day zone);
 * Alexander, A Pattern Language, 136 (couple's realm) [V]. Redefined from taste criterion R15,
 * which rewarded a bedroom-to-bedroom door (design §0.5).
 */
const R15: TasteCriterionDef = {
  id: "R15",
  weight: 1,
  // names (V) + uses (V) + the edge filter (E) + the neighbour lists (2E) + two component
  // passes (each ≤ V + 2E) + the bedroom scan (V) + the touch sets (2E) + the pairs (B², and
  // each pair's touch scan, ≤ B·2E in all), with V counting the rooms and the access nodes.
  cost: (storeys) =>
    storeys
      .filter((s) => !s.upper)
      .reduce((n, s) => {
        const v = s.summary.rooms.length + s.summary.access.rooms.length;
        const e = s.summary.access.edges.length;
        const b = s.summary.rooms.filter((r) => isBedroomOnly(r.uses)).length;
        return n + 5 * v + 9 * e + b * b + 2 * b * e;
      }, 1),
  judge(storeys, _profile, work) {
    const { judged, skips } = joinedStoreys("R15", storeys);
    if (judged.length === 0) return skipped("R15", orUnread(skips, "upper-storey"), skips);
    let bedroomsSeen = 0;
    let pairs = 0;
    let zoned = 0;
    const evidence = new EvidenceList();
    let first: { names: Map<string, string>; a: string; b: string } | null = null;
    for (const s of judged) {
      const names = namesOf(s, work, storeys.length > 1);
      const uses = usesOf(s, work);
      const isCirc = (id: string): boolean => isCirculationRoom(uses.get(id) ?? []);
      work.n += s.summary.access.edges.length;
      // The access graph without the exterior node (and without an ambiguous connector, or one whose
      // far end is no node at all: ground closed off from the street, water, no floor).
      const nbrs = new Map<string, string[]>();
      for (const e of s.summary.access.edges) {
        if (e.ambiguous || e.exterior || e.between.includes("")) continue;
        const [a, b] = e.between;
        work.n += 2;
        for (const [x, y] of [
          [a, b],
          [b, a],
        ] as const) {
          const list = nbrs.get(x);
          if (list) list.push(y);
          else nbrs.set(x, [y]);
        }
      }
      const ids = [...s.summary.rooms.map((r) => r.id), ...s.summary.access.rooms.map((r) => r.id)];
      const joined = componentsOf(ids, nbrs, () => true, work);
      const circ = componentsOf(ids, nbrs, isCirc, work);
      const beds: string[] = [];
      for (const r of s.summary.rooms) {
        work.n++;
        if (isBedroomOnly(r.uses)) beds.push(r.id);
      }
      bedroomsSeen += beds.length;
      // Each bedroom's touch set: the circulation components it opens onto.
      const touches = new Map<string, string[]>();
      for (const bed of beds) {
        const t: string[] = [];
        for (const m of nbrs.get(bed) ?? []) {
          work.n++;
          const c = circ.get(m);
          if (c !== undefined && !t.includes(c)) t.push(c);
        }
        touches.set(bed, t);
      }
      for (let i = 0; i < beds.length; i++) {
        for (let j = i + 1; j < beds.length; j++) {
          work.n++;
          const a = beds[i]!;
          const b = beds[j]!;
          const ja = joined.get(a);
          if (ja === undefined || ja !== joined.get(b)) continue;
          pairs++;
          const ta = touches.get(a)!;
          const tb = touches.get(b)!;
          work.n += ta.length;
          if (ta.some((c) => tb.includes(c))) {
            zoned++;
            evidence.add(s, [a, b], "joined through circulation rooms only");
          } else {
            evidence.add(s, [a, b], "every path between them passes a room that is not circulation");
            first ??= { names, a, b };
          }
        }
      }
    }
    if (bedroomsSeen < 2 || pairs === 0) return skipped("R15", orUnread(skips, "too-few-items"), skips);
    const p = ramp({ num: BigInt(zoned), den: BigInt(pairs) }, { num: 0n, den: 1n }, { num: 1n, den: 1n });
    const message = first
      ? `${capFirst(first.names.get(first.a)!)} and ${first.names.get(first.b)} are not joined through a hall or corridor alone: ` +
        `${zoned} of ${plural(pairs, "bedroom pair")} ${zoned === 1 || pairs === 1 ? "shares" : "share"} a night zone.`
      : `Every bedroom pair (${plural(pairs, "pair")}) opens off a common hall or corridor: one night zone.`;
    return {
      measured: { num: zoned, den: pairs },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips,
    };
  },
};

// ---------------------------------------------------------------------------
// R16 · corner doors (circulation)
// ---------------------------------------------------------------------------

/** 15 m² in centi-square-metres: R16 judges side rooms smaller than this (design §3). */
const R16_SMALL_ROOM_CM2 = 1500n;
/** 600 mm on the lattice: the corner allowance when the host wall is thinner. */
const R16_CORNER = /* @__PURE__ */ lattice(600);

/**
 * R16 · corner doors. Per door joining two rooms, per side room whose centreline area is under
 * 15 m² and that is not a circulation room (a corridor's doors stand along its run by necessity;
 * the pattern is about rooms, as R9 exempts circulation): the room-ring edge the door stands on (an axis-parallel edge parallel to the host wall,
 * within half the host's thickness of the door's centre, which projects inside it), and the
 * distance along that edge from the nearer jamb to the nearer ring CORNER (the room's own
 * corner, not a wall corner: the datum PS2.25 debates). Pass iff that nib ≤ max(host thickness,
 * 600 mm). Rectilinear rooms only (else `non-rectangular-room`); a door whose centre is on no
 * edge of the room's ring is `door-off-ring`. v = passes / items; ramp 0 → 1.
 *
 * Sources: Alexander, A Pattern Language, 196 (corner doors) [V]; "Door jamb to nearest room
 * corner p50/p75 bedroom 0.09/0.81 m; bath 0.04/0.12 m; living 0.19/0.74 m" [ResPlan prior,
 * taste notes §4]: 600 mm passes every p50 and fails the bedroom p75.
 */
const R16: TasteCriterionDef = {
  id: "R16",
  weight: 1,
  // names (V) + the IR elements (E) + the corner rings (2 · Σ ring vertices) + the door index
  // (D) + the edge index only for a room named exterior + two corner scans per door.
  cost: (storeys) =>
    storeys.reduce((n, s) => {
      const rooms = irRoomsOf(s);
      const verts = rooms.reduce((k, r) => k + ringSize(r), 0);
      const maxRing = rooms.reduce((k, r) => Math.max(k, ringSize(r)), 0);
      const d = s.summary.doors.length;
      const edges = Object.hasOwn(s.summary.input_graph, "exterior") ? s.summary.access.edges.length : 0;
      return n + s.summary.rooms.length + s.ir.elements.length + 2 * verts + edges + d * (3 + 2 * maxRing);
    }, 1),
  judge(storeys, _profile, work) {
    let items = 0;
    let passes = 0;
    const skips: TasteSkip[] = [];
    const evidence = new EvidenceList();
    let first: { names: Map<string, string>; room: string; nib: string } | null = null;
    for (const s of storeys) {
      const names = namesOf(s, work, storeys.length > 1);
      const skippedRooms = new Set<string>();
      const rooms = new Map<string, RingPoint[] | null>();
      const irDoors: RDoor[] = [];
      for (const e of s.ir.elements) {
        work.n++;
        if (e.kind === "door") irDoors.push(e as RDoor);
        if (e.kind !== "room") continue;
        const room = e as RRoom;
        if (room.circle) {
          rooms.set(room.id, null);
          continue;
        }
        const corners = cornersOf(latticeRing(room, work), work);
        const rectilinear = corners.every((c, i) => {
          const d = corners[(i + 1) % corners.length]!;
          return c.x === d.x || c.y === d.y;
        });
        rooms.set(room.id, rectilinear && corners.length >= 4 ? corners : null);
      }
      // A centi-square-metre integer: `describe()` prints areas to 2 decimals, so this is exact.
      // A circulation side room is not judged: it reads as unbounded here.
      const area = new Map(
        s.summary.rooms.map((r) => [
          r.id,
          isCirculationRoom(r.uses) ? R16_SMALL_ROOM_CM2 : BigInt(Math.round(r.area_m2 * 100)),
        ]),
      );
      const collision = Object.hasOwn(s.summary.input_graph, "exterior");
      if (collision) work.n += s.summary.access.edges.length;
      const outside = collision ? outsideConnectors(s.summary.access.edges) : undefined;
      for (let i = 0; i < s.summary.doors.length; i++) {
        work.n++;
        const sd = s.summary.doors[i]!;
        const d = irDoors[i];
        if (d === undefined || d.id !== sd.id || sd.between.length !== 2) continue;
        if (outside ? outside.has(sd.id) : sd.between[0] === "exterior") continue;
        const t = d.host ? lattice(d.host.thickness) : 0n;
        const limit = t > R16_CORNER ? t : R16_CORNER;
        // The host's axis: a horizontal wall takes horizontal ring edges.
        const horizontal = d.host ? Math.abs(d.host.b.x - d.host.a.x) >= Math.abs(d.host.b.y - d.host.a.y) : null;
        for (const side of sd.between) {
          work.n++;
          const a = area.get(side);
          const c = rooms.get(side);
          if (a === undefined || c === undefined || a >= R16_SMALL_ROOM_CM2) continue;
          if (c === null) {
            if (!skippedRooms.has(side)) {
              skippedRooms.add(side);
              skips.push({ criterion: "R16", reason: "non-rectangular-room", room: side, ...levelOf(s) });
            }
            continue;
          }
          let best: { off: bigint; nib: bigint } | null = null;
          for (let k = 0; k < c.length; k++) {
            work.n++;
            const p = c[k]!;
            const q = c[(k + 1) % c.length]!;
            const hz = p.y === q.y;
            if (horizontal !== null && hz !== horizontal) continue;
            const axis = hz ? "x" : "y";
            const normal = hz ? "y" : "x";
            const u = d.at[axis];
            const lo = Math.min(p.mm[axis], q.mm[axis]);
            const hi = Math.max(p.mm[axis], q.mm[axis]);
            const off = latticeGap(d.at[normal], p.mm[normal]);
            if (lattice(u - lo) < 0n || lattice(hi - u) < 0n || 2n * off > t) continue;
            // A half tick in the jamb gap must round up, even for an odd-width door.
            const nib = latticeGap(u, u - lo < hi - u ? lo : hi, d.width);
            if (best === null || off < best.off) best = { off, nib };
          }
          if (best === null) {
            skips.push({ criterion: "R16", reason: "door-off-ring", room: side, ...levelOf(s) });
            continue;
          }
          items++;
          // Keep whole millimetres unless rounding would make a missed limit look met.
          const missed = best.nib > limit;
          const places = missed && (best.nib + 500n) / 1000n === (limit + 500n) / 1000n ? 3 : 0;
          const nib = fmtRatio(best.nib, 1000n, places);
          if (missed) first ??= { names, room: side, nib };
          else passes++;
          evidence.add(
            s,
            [d.id, side],
            `jamb ${nib} mm from the room's nearest corner (a corner door at most ${fmtRatio(limit, 1000n, places)} mm)`,
          );
        }
      }
    }
    if (items === 0) return skipped("R16", "too-few-items", skips);
    const p = ramp({ num: BigInt(passes), den: BigInt(items) }, { num: 0n, den: 1n }, { num: 1n, den: 1n });
    const message = first
      ? `A door into ${first.names.get(first.room)} stands ${first.nib} mm from the room's nearest corner: ` +
        `${passes} of ${plural(items, "door")} into a room under 15 m² ${passes === 1 || items === 1 ? "sits" : "sit"} at a corner.`
      : `Every door into a room under 15 m² (${plural(items, "door")}) sits at a corner, leaving the walls whole.`;
    return {
      measured: { num: passes, den: items },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips,
    };
  },
};

// ---------------------------------------------------------------------------
// R17 · axis economy (geometry)
// ---------------------------------------------------------------------------

/** 100 mm on the lattice: two lines this close are one axis (single linkage). */
const R17_GAP = /* @__PURE__ */ lattice(100);

/**
 * The fewest counted rooms R17 judges. `n` rectangles tiling an `a × b` grid need at least
 * `a + b + 2` axes, so the best value `n` rooms can reach is 4 for one room, 5/2 for two and 2 for
 * three: all above the ramp's `one` (1.5), so below four rooms the criterion would score the room
 * count, not the order. Four rooms in a 2 × 2 grid reach 6/4 = 1.5 exactly.
 */
const R17_MIN_ROOMS = 4;

/**
 * R17 · axis economy. Per storey: the x of every vertical and the y of every horizontal edge of
 * the room rings (circles left out) and of the straight wall centreline segments
 * (`segmentsOfWall`), as lattice integers, sorted; single-linkage clusters with gap ≤ 100 mm
 * (order-independent on sorted values). v = (clusters_x + clusters_y) / rooms, counting the
 * classified rooms that are not circulation (every classified room when all are circulation); a
 * storey with fewer than four such rooms is not judged ({@link R17_MIN_ROOMS}), though an
 * unclassified room's edges still count as lines (so relabelling a room to nothing never helps).
 * Ramp 2.5 → 1.5. Oblique edges are left
 * out and counted in the evidence. The criterion is the mean of its storeys; `measured` is
 * Σ clusters / Σ rooms.
 *
 * Sources: Brandão 2008 (wall segments) [S]. Ching, Architecture: Form, Space, and Order, ch. 7
 * "Principles" (the datum) [M] not shipped: the primary text was not read, only catalogue tables
 * of contents and lecture notes, so the criterion's shipped `source` does not cite it; "Distinct wall axes per plan p50/p95 15/23 (axes per non-hall room 2.33/3.0).
 * ArchLang's counting differs (room centrelines), so calibrate on the corpus: examples run
 * 0.7–2.0" [ResPlan prior, taste notes §4]: `one` at 1.5 and `zero` at 2.5 bracket that.
 */
const R17: TasteCriterionDef = {
  id: "R17",
  weight: 1,
  // uses (V) + the elements (E) + the walls + the lines (L ≤ ring vertices + wall segments),
  // added (L), sorted (L·(⌈log₂(L+1)⌉ + 1)) and walked (L).
  cost: (storeys) =>
    storeys.reduce((n, s) => {
      let verts = 0;
      let edges = 0;
      for (const r of irRoomsOf(s)) {
        verts += ringSize(r);
        edges += circleReads(r);
      }
      const segs = s.ir.walls.reduce((k, w) => k + w.points.length, 0);
      const l = verts + segs;
      let lg = 0;
      while (2 ** lg < l + 1) lg++;
      return n + s.summary.rooms.length + s.ir.elements.length + s.ir.walls.length + edges + 3 * l + l * (lg + 1);
    }, 1),
  judge(storeys, _profile, work) {
    const items: number[] = [];
    let clustersAll = 0;
    let roomsAll = 0;
    const evidence = new EvidenceList();
    let worst: { s: TasteStorey; v: Ratio } | null = null;
    for (const s of storeys) {
      const uses = usesOf(s, work);
      const xs: bigint[] = [];
      const ys: bigint[] = [];
      let oblique = 0;
      const ids: string[] = [];
      const addEdge = (p: LatticePoint, q: LatticePoint): void => {
        work.n++;
        if (p.x === q.x && p.y === q.y) return;
        if (p.x === q.x) xs.push(p.x);
        else if (p.y === q.y) ys.push(p.y);
        else oblique++;
      };
      let rooms = 0;
      let nonCirc = 0;
      for (const e of s.ir.elements) {
        work.n++;
        if (e.kind !== "room") continue;
        const room = e as RRoom;
        // Only classified rooms count (design §6 Q9: relabelling a room to nothing removes an
        // item); every room's edges are lines all the same.
        const u = uses.get(room.id) ?? [];
        if (u.length > 0) {
          rooms++;
          if (!isCirculationRoom(u)) nonCirc++;
        }
        if (circleOf(room, work)) continue;
        if (ids.length < MAX_EVIDENCE) ids.push(room.id);
        const ring = latticeRing(room, work);
        for (let i = 0; i < ring.length; i++) addEdge(ring[i]!, ring[(i + 1) % ring.length]!);
      }
      for (const w of s.ir.walls) {
        work.n++;
        for (const seg of segmentsOfWall(w)) {
          if (seg.arc) {
            work.n++;
            continue;
          }
          addEdge({ x: lattice(seg.a.x), y: lattice(seg.a.y) }, { x: lattice(seg.b.x), y: lattice(seg.b.y) });
        }
      }
      const denom = nonCirc > 0 ? nonCirc : rooms;
      if (denom < R17_MIN_ROOMS) continue;
      const clusters = (vals: bigint[]): number => {
        vals.sort((a, b) => {
          work.n++;
          return a < b ? -1 : a > b ? 1 : 0;
        });
        let c = 0;
        for (let i = 0; i < vals.length; i++) {
          work.n++;
          if (i === 0 || vals[i]! - vals[i - 1]! > R17_GAP) c++;
        }
        return c;
      };
      const cx = clusters(xs);
      const cy = clusters(ys);
      const v: Ratio = { num: BigInt(cx + cy), den: BigInt(denom) };
      items.push(ramp(v, { num: 5n, den: 2n }, { num: 3n, den: 2n }));
      clustersAll += cx + cy;
      roomsAll += denom;
      if (worst === null || v.num * worst.v.den > worst.v.num * v.den) worst = { s, v };
      evidence.add(
        s,
        ids,
        // The two directions' counts, smaller first: a quarter turn swaps x and y, never the pair.
        `${Math.min(cx, cy)} + ${Math.max(cx, cy)} axes in the two directions over ${plural(denom, "room")} = ${fmtRatio(v.num, v.den, 2)} (score 1 at 1.5, 0 at 2.5)` +
          (oblique > 0 ? `; ${plural(oblique, "oblique edge")} not counted` : ""),
      );
    }
    if (items.length === 0) return skipped("R17", "too-few-items");
    const p = meanPermyriad(items.map((x) => ({ p: x, w: 1 })))!;
    const v = worst!.v;
    const at = worst!.s.level !== undefined && storeys.length > 1 ? ` on level ${worst!.s.level}` : "";
    const message =
      2n * v.num <= 3n * v.den
        ? `The edges fall on ${fmtRatio(v.num, v.den, 2)} axes per room${at} at most: a few shared datums.`
        : `The edges fall on ${fmtRatio(v.num, v.den, 2)} distinct axes per room${at}; ` +
          "walls lined up within 100 mm on fewer axes read as one ordered plan.";
    return {
      measured: { num: clustersAll, den: roomsAll },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips: [],
    };
  },
};

// ---------------------------------------------------------------------------
// R20 · wet-room stacking (zoning)
// ---------------------------------------------------------------------------

/** R20's rooms: a bath or WC use, the reading of `isWetRoom` (`src/analyze/rooms.ts`); its source
 *  speaks of sanitary facilities, so a utility room alone is not one. */
const isSanitary = (uses: readonly string[]): boolean => uses.includes("bath") || uses.includes("wc");

/** How far one floor must reach into another, across, before the two overlap: 1 mm on the lattice,
 *  the margin `W_ROOM_OVERLAP` gives two rooms of one storey (`rectsOverlap`). */
const R20_OVERLAP = /* @__PURE__ */ lattice(1);

/** One wet room as R20 reads it: its floor's box and its convex pieces on the 0.001 mm lattice. */
interface WetFloor {
  room: RRoom;
  x0: bigint;
  y0: bigint;
  x1: bigint;
  y1: bigint;
  /** The floor cut into convex pieces, each wound so that its inside is to the left (a positive
   *  cross product): a rectangle's one piece is its box, a circle's its 48-gon, a polygon's its ring
   *  if convex, else its ear-clipped triangles. `null` until a pair first needs them. */
  pieces: LatticePoint[][] | null;
  /** The corner ring of a polygon or a circle, `null` for a rectangle. */
  ring: LatticePoint[] | null;
  /** Centre and radius for a pair of round floors, including a full turn of arcs. */
  circle: RRoom["circle"];
}

/** `(b − a) × (p − a)` on the lattice. */
const cross3 = (a: LatticePoint, b: LatticePoint, p: LatticePoint): bigint =>
  (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

/**
 * A ring of corners cut into convex pieces, each wound with its inside to the left: the ring itself
 * when it is convex (or `convex` says so: a circle's 48-gon), else ear-clipped triangles (a vertex
 * is an ear when it turns inward and no other vertex stands in or on its triangle; a vertex in line
 * with its neighbours is dropped). The ring is first turned to start at its least vertex (by x,
 * then y), so the cut does not depend on where the author started it. Exact on the lattice. A ring
 * of n corners counts at most n³ + n² + 3n units, a convex one 2n. A ring with no ear (not simple:
 * the resolver refuses one, `E_ROOM_POLY_SELF_INTERSECT`) gives no pieces, so it stacks on nothing.
 */
function convexPieces(ring: readonly LatticePoint[], work: Work, convexKnown = false): LatticePoint[][] {
  const n = ring.length;
  if (n < 3) return [];
  let area2 = 0n;
  for (let i = 0; i < n; i++) {
    work.n++;
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    area2 += a.x * b.y - b.x * a.y;
  }
  if (area2 === 0n) return [];
  const turned = area2 > 0n ? [...ring] : [...ring].reverse();
  if (convexKnown) return [turned];
  let least = 0;
  for (let i = 1; i < n; i++) {
    work.n++;
    const p = turned[i]!;
    const q = turned[least]!;
    if (p.x < q.x || (p.x === q.x && p.y < q.y)) least = i;
  }
  const wound = [...turned.slice(least), ...turned.slice(0, least)];
  let convex = true;
  for (let i = 0; i < n && convex; i++) {
    work.n++;
    if (cross3(wound[i]!, wound[(i + 1) % n]!, wound[(i + 2) % n]!) < 0n) convex = false;
  }
  if (convex) return [wound];
  const pts = wound;
  const out: LatticePoint[][] = [];
  while (pts.length > 3) {
    let cut = false;
    const m = pts.length;
    for (let i = 0; i < m && !cut; i++) {
      work.n++;
      const a = pts[(i + m - 1) % m]!;
      const b = pts[i]!;
      const c = pts[(i + 1) % m]!;
      const turn = cross3(a, b, c);
      if (turn === 0n) {
        pts.splice(i, 1);
        cut = true;
        continue;
      }
      if (turn < 0n) continue;
      let empty = true;
      for (const p of pts) {
        work.n++;
        if (p === a || p === b || p === c) continue;
        if (cross3(a, b, p) >= 0n && cross3(b, c, p) >= 0n && cross3(c, a, p) >= 0n) {
          empty = false;
          break;
        }
      }
      if (!empty) continue;
      out.push([a, b, c]);
      pts.splice(i, 1);
      cut = true;
    }
    if (!cut) return [];
  }
  if (cross3(pts[0]!, pts[1]!, pts[2]!) > 0n) out.push(pts);
  return out;
}

/** Does an edge of convex piece `p` keep every vertex of `q` within {@link R20_OVERLAP} of its
 *  outside? The inward distance of a vertex is its cross product over the edge's length, compared
 *  squared, so in integers. One unit per vertex read. */
function edgeSeparates(p: readonly LatticePoint[], q: readonly LatticePoint[], work: Work): boolean {
  const s2 = R20_OVERLAP * R20_OVERLAP;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    const len2 = (b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y);
    let all = true;
    for (const v of q) {
      work.n++;
      const c = cross3(a, b, v);
      if (c > 0n && c * c > s2 * len2) {
        all = false;
        break;
      }
    }
    if (all) return true;
  }
  return false;
}

/** The most R20 counts for one wet room's floor of `n` ring vertices: a rectangle's corner and
 *  size (n); a circle's lattice ring, its corners and its one piece (3n); a polygon's lattice
 *  ring and corners (2n) and its convex pieces (n³ + n² + 3n). */
const floorReads = (n: number, kind: "rect" | "circle" | "polygon"): number =>
  kind === "rect" ? n : kind === "circle" ? 3 * n : n * n * n + n * n + 5 * n;

/** The most R20 counts for one pair of floors of `a` and `b` ring vertices with a polygon or a
 *  circle among them: every pair of their pieces, both ways (each piece has at most as many
 *  vertices as its ring, and a ring of n corners at most n − 2 triangles or one piece of n), at
 *  most 2·9·a·b. */
const piecePairReads = (a: number, b: number): number => 18 * a * b;

/**
 * R20 · wet-room stacking (the stacking half of the design catalogue's R20, taste notes
 * §5.2). On a plan of two or more storeys that hold a bath or a WC, each such room is stacked when
 * its floor overlaps, in plan, the floor of one on the nearest storey above or below that holds one.
 * On the 0.001 mm lattice two circles are compared by their radii and centre distance.
 * Other curved boundaries use chords spanning at most 7.5°. For these and straight rings,
 * two floors overlap when their boxes overlap by more than 1 mm across
 * on both axes (for two rectangles, the floors themselves: `W_ROOM_OVERLAP`'s margin) and, with a
 * polygon or a circle among them, some convex piece of one and some of the other have no edge, of
 * either, that keeps the other within 1 mm of its outside (the separating-axis test, in integers).
 * So floors that touch, or do not meet, are never stacked; two rectangles are stacked exactly when
 * they overlap by more than 1 mm across on both axes; and a floor that reaches more than 1 mm
 * across into a polygon's floor is stacked (a bath flush with an arm of an L below, or 1.1 mm into
 * one), one that reaches 1 mm or less is not. For straight rings the verdict can go either way for
 * an overlap of 1 mm or less across, measured at an inside corner of a polygon, where an ear-clip
 * diagonal meets the overlap: there the reading depends on how the ring is cut, which a mirror or
 * a turn of the plan changes (where the author started the ring does not: it is cut from its least
 * vertex). v = stacked / wet rooms; ramp 0 → 1. One storey, or baths and WCs on one
 * storey only, has nothing to compare (`too-few-items`). Several on a storey are each judged: an
 * en-suite over the WC below and a family bath over a living room read 1 of 2 on that storey. A
 * utility room is not read (the source names sanitary facilities). Not stacking is legal and
 * often right; this is advice, and the language has no fact for a pipe wall or a duct, so a riser
 * beside the rooms is not seen. An author who means the stacking to hold writes `keep stacked <id>
 * on levels <n> <n>` on a rectangular room that carries the same id on each storey
 * (`docs/edit-one-room.md`): the keep is checked on every compile, this score only on `score --taste`.
 *
 * Work: on two storeys or more, the uses (V) and the element scan (E) of each storey, the sort of
 * the wet storeys (S²), each wet room's floor ({@link floorReads}, once), every pair of wet rooms on
 * neighbouring wet storeys (one unit, one for the box test, and with a polygon or a circle among
 * them {@link piecePairReads}; a pair whose two rooms are already both stacked is not tested), the
 * evidence pass (one unit per wet room) and the names of one storey for the message (V).
 *
 * Source: Scottish Government, *Conversion of traditional buildings: guidance*, 3.12.4 ("In
 * multi-storey projects, where possible, sanitary facilities should be stacked one above the
 * other", so that drainage and water supply pipes run through them) [V], read on gov.scot.
 */
const R20: TasteCriterionDef = {
  id: "R20",
  weight: 1,
  // One storey: nothing. Else 3V + E per storey, S² for the sort, each wet room's floor, and per
  // pair of neighbouring wet storeys X, Y in closed form: 2 units a pair, plus piecePairReads for
  // every pair but the rectangle pairs.
  cost: (storeys) => {
    if (storeys.length < 2) return 1;
    let n = 1 + storeys.length * storeys.length;
    const wet: Array<{ level: number; rooms: number; rects: number; vertices: number }> = [];
    for (const s of storeys) {
      n += 3 * s.summary.rooms.length + s.ir.elements.length;
      const ids = new Set(s.summary.rooms.filter((r) => isSanitary(r.uses)).map((r) => r.id));
      const rooms = irRoomsOf(s).filter((r) => ids.has(r.id));
      if (rooms.length === 0) continue;
      for (const r of rooms)
        n += circleReads(r) + floorReads(ringSize(r), r.circle ? "circle" : r.poly ? "polygon" : "rect");
      wet.push({
        level: s.level ?? 0,
        rooms: rooms.length,
        rects: rooms.filter((r) => !r.poly).length,
        vertices: rooms.reduce((v, r) => v + ringSize(r), 0),
      });
    }
    wet.sort((a, b) => a.level - b.level);
    for (let k = 0; k + 1 < wet.length; k++) {
      const x = wet[k]!;
      const y = wet[k + 1]!;
      // Σ over every pair of 18ab, less the rectangle pairs' 18·4·4 each.
      const pieces = piecePairReads(x.vertices, y.vertices) - x.rects * y.rects * piecePairReads(4, 4);
      n += 2 * x.rooms * y.rooms + pieces;
    }
    return n;
  },
  judge(storeys, _profile, work) {
    if (storeys.length < 2) return skipped("R20", "too-few-items");
    // The storeys that hold a wet room, lowest level first (insertion sort: counted, S² at most).
    interface WetStorey {
      s: TasteStorey;
      floors: WetFloor[];
    }
    const wet: WetStorey[] = [];
    for (const s of storeys) {
      const uses = usesOf(s, work);
      const floors: WetFloor[] = [];
      for (const r of s.ir.elements) {
        work.n++;
        if (r.kind !== "room" || !isSanitary(uses.get(r.id) ?? [])) continue;
        // The floor on the lattice: a rectangle from its corner and its size, added as integers; a
        // polygon's or a circle's ring vertex by vertex, its corners kept.
        let ring: LatticePoint[] | null = null;
        let x0: bigint;
        let y0: bigint;
        let x1: bigint;
        let y1: bigint;
        if (r.poly) {
          ring = cornersOf(latticeRing(r, work), work);
          x0 = y0 = x1 = y1 = 0n;
          for (const [i, p] of ring.entries()) {
            if (i === 0 || p.x < x0) x0 = p.x;
            if (i === 0 || p.y < y0) y0 = p.y;
            if (i === 0 || p.x > x1) x1 = p.x;
            if (i === 0 || p.y > y1) y1 = p.y;
          }
        } else {
          work.n += ringSize(r);
          x0 = lattice(r.at.x);
          y0 = lattice(r.at.y);
          x1 = x0 + lattice(r.size.w);
          y1 = y0 + lattice(r.size.h);
        }
        floors.push({ room: r, x0, y0, x1, y1, pieces: null, ring, circle: circleOf(r, work) });
      }
      if (floors.length === 0) continue;
      let at = wet.length;
      while (at > 0 && (wet[at - 1]!.s.level ?? 0) > (s.level ?? 0)) {
        work.n++;
        at--;
      }
      wet.splice(at, 0, { s, floors });
    }
    if (wet.length < 2) return skipped("R20", "too-few-items");

    const piecesOf = (f: WetFloor): LatticePoint[][] => {
      if (f.pieces === null) {
        f.pieces = f.ring
          ? convexPieces(f.ring, work, !!f.room.circle)
          : [
              [
                { x: f.x0, y: f.y0 },
                { x: f.x1, y: f.y0 },
                { x: f.x1, y: f.y1 },
                { x: f.x0, y: f.y1 },
              ],
            ];
      }
      return f.pieces;
    };
    /** Do the two floors overlap in plan? The circle or box test is the pair's second unit. */
    const floorsOverlap = (a: WetFloor, b: WetFloor): boolean => {
      if (a.circle && b.circle) {
        // The largest common disc has diameter min(2r, 2s, r+s-distance).
        // Compare squared distances only after ruling out tiny contained discs.
        const r = lattice(a.circle.r);
        const s = lattice(b.circle.r);
        if (2n * r <= R20_OVERLAP || 2n * s <= R20_OVERLAP) return false;
        const dx = latticeGap(a.circle.c.x, b.circle.c.x);
        const dy = latticeGap(a.circle.c.y, b.circle.c.y);
        const reach = r + s - R20_OVERLAP;
        return dx * dx + dy * dy < reach * reach;
      }
      const ox = (a.x1 < b.x1 ? a.x1 : b.x1) - (a.x0 > b.x0 ? a.x0 : b.x0);
      const oy = (a.y1 < b.y1 ? a.y1 : b.y1) - (a.y0 > b.y0 ? a.y0 : b.y0);
      if (ox <= R20_OVERLAP || oy <= R20_OVERLAP) return false;
      if (!a.ring && !b.ring) return true;
      for (const p of piecesOf(a))
        for (const q of piecesOf(b)) if (!edgeSeparates(p, q, work) && !edgeSeparates(q, p, work)) return true;
      return false;
    };
    // What each wet room stands over or under: the first wet room of a neighbouring wet storey
    // whose floor overlaps its own.
    const partner = new Map<RRoom, { room: RRoom; level?: number }>();
    for (let k = 0; k + 1 < wet.length; k++) {
      const lo = wet[k]!;
      const hi = wet[k + 1]!;
      for (const a of lo.floors)
        for (const b of hi.floors) {
          work.n++;
          if (partner.has(a.room) && partner.has(b.room)) continue;
          work.n++;
          if (!floorsOverlap(a, b)) continue;
          if (!partner.has(a.room)) partner.set(a.room, { room: b.room, ...levelOf(hi.s) });
          if (!partner.has(b.room)) partner.set(b.room, { room: a.room, ...levelOf(lo.s) });
        }
    }

    let total = 0;
    let stacked = 0;
    const evidence = new EvidenceList();
    let first: { w: WetStorey; room: RRoom; k: number } | null = null;
    for (const [k, w] of wet.entries()) {
      for (const { room: r } of w.floors) {
        work.n++;
        total++;
        const p = partner.get(r);
        if (p) {
          stacked++;
          evidence.add(
            w.s,
            [r.id, p.room.id],
            `its floor overlaps a bath's or WC's on level ${p.level} (${(p.level ?? 0) > (w.s.level ?? 0) ? "above" : "below"})`,
          );
        } else {
          evidence.add(w.s, [r.id], `no bath's or WC's floor overlaps it on ${neighbourLevels(wet, k)}`);
          first ??= { w, room: r, k };
        }
      }
    }
    const p = ramp({ num: BigInt(stacked), den: BigInt(total) }, { num: 0n, den: 1n }, { num: 1n, den: 1n });
    let message: string;
    if (first) {
      const { w, room, k } = first;
      // A labelled room is named by its label alone; an unlabelled one's phrase names its storey.
      const where = writtenLabel(room) !== undefined && w.s.level !== undefined ? ` on level ${w.s.level}` : "";
      message =
        `${capFirst(namesOf(w.s, work, true).get(room.id)!)}${where} stands over or under no bath or WC on ` +
        `${neighbourLevels(wet, k)}: ${stacked} of ${total} ${total === 1 ? "bath or WC is" : "baths and WCs are"} stacked.`;
    } else
      message =
        total === 2
          ? "The two baths or WCs stand one over the other."
          : `All ${total} baths and WCs stand over or under one on the next storey that has one.`;
    return {
      measured: { num: stacked, den: total },
      p,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips: [],
    };
  },
};

/** The levels of the wet storeys either side of the `k`-th, in words ("level 1", "level 1 or 3"). */
function neighbourLevels(wet: ReadonlyArray<{ s: TasteStorey }>, k: number): string {
  const ls = [wet[k - 1], wet[k + 1]].filter((w) => w !== undefined).map((w) => w.s.level);
  return ls.length === 1 ? `level ${ls[0]}` : `level ${ls[0]} or ${ls[1]}`;
}

// ---------------------------------------------------------------------------
// R38 · entrance room (circulation)
// ---------------------------------------------------------------------------

/** How the main entrance's room reads: an entrance space (`entry`), a day room that also carries
 *  an entry, hall or circulation use (`entry-day-room`, a sitting room that is the entrance room),
 *  a room that is not a day room (`other`), a day room with no entrance use (`day-room`, the one
 *  fail), or a room of no classified use. */
type R38Landing = "entry" | "entry-day-room" | "other" | "day-room" | "no-uses";

/** An entrance space as `src/analyze/rooms.ts` reads one (entry, hall or circulation use). Read
 *  off the uses `describe()` reports, never a label or an id: a room with none is not one. */
const isEntranceSpace = (uses: readonly string[]): boolean =>
  uses.length > 0 && isCirculation({ id: "", uses: uses as UseKind[] });

/** At most three names, then a count of the rest: "A", "A and B", "A, B and C", "A, B, C and 2 more". */
function nameList(names: readonly string[]): string {
  if (names.length <= 3)
    return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

/** Is door `id` one R38 never reads on storey `s`: a door `buildingGround().notWayIn` rules out? */
const r38NoWay = (s: TasteStorey, id: string): boolean => s.notWayIn?.has(id) ?? false;

/** The storey's `outdoor balcony` surfaces (a door onto one is no way in). */
const balconiesOf = (s: TasteStorey): number =>
  s.ir.elements.filter((e) => e.kind === "outdoor" && (e as { surface?: string }).surface === "balcony").length;

/** The storey's cased openings to the outside, as `describe().access` lists them. */
const exteriorOpenings = (s: TasteStorey): AccessEdge[] =>
  s.summary.access.edges.filter((e) => e.exterior && !e.ambiguous && e.kind === "opening" && !r38NoWay(s, e.doorId));

/** Does step (b) of {@link r38Pick} ask the storey's own candidates (`entranceCandidates`)? */
const r38AsksCandidates = (s: TasteStorey): boolean => {
  const access = s.summary.access;
  const fact = access.mainEntrance;
  if (!access.hasEntrance || fact?.basis === "upper-storey" || fact?.basis === "no-candidate" || fact?.basis === "tie")
    return false;
  return !fact?.door || r38NoWay(s, fact.door);
};

/** What the candidate path of storey `s` can cost, charged before it runs: `entranceInputs`' four
 *  filters over the elements (4X), the room boxes (V), the edge scan of `entranceWays` (E), and per
 *  way in the balcony probe (`balconyOfDoor`: both wall faces against every room, then every balcony;
 *  W · (2V + B)). */
const r38CandidateCost = (s: TasteStorey): number => {
  const v = s.summary.rooms.length;
  return (
    4 * s.ir.elements.length +
    v +
    s.summary.access.edges.length +
    s.summary.access.entrances.length * (2 * v + balconiesOf(s))
  );
};

/** What the opening probe of storey `s` can cost: per cased opening to the outside, the balcony
 *  probe (2V + B). */
const r38OpeningCost = (s: TasteStorey): number =>
  exteriorOpenings(s).length * (2 * s.summary.rooms.length + balconiesOf(s));

/** The storey's own candidates (`entranceCandidates`: a door with a leaf, not a garage door, not onto
 *  a balcony, not into a private room), charged at {@link r38CandidateCost} before they are built. */
function r38Candidates(s: TasteStorey, work: Work): string[] {
  work.n += r38CandidateCost(s);
  const rects = new Map<string, RoomBox>(irRoomsOf(s).map((r) => [r.id, roomBox(r)]));
  return entranceCandidates(s.summary.access, entranceInputs(s.ir, rects)).map((c) => c.door.id);
}

/**
 * The doors R38 reads (product-roadmap RM9.20, ruling of PR #1076's red-team round 2), storey by
 * storey, in level order, or `null` when no front door can be named:
 *  (a) when `describe().access.mainEntrance` names a door on any storey, that door alone, on the
 *      lowest storey that names one;
 *  (b) otherwise, the entrance candidates on every storey whose access basis is not `upper-storey`
 *      (the doors of a tie, or the storey's own candidates where `describe()` states no fact);
 *  (c) never a door `buildingGround().notWayIn` rules out ({@link TasteStorey.notWayIn}), nor one onto
 *      an `outdoor balcony` (no candidate is);
 *  (d) `null` when (a) and (b) leave nothing, and also when a storey that (b) reads has a cased
 *      opening to the outside that is a way in: the front door may be that doorway, which the choice
 *      never names, so no door is read in its place.
 * Work: per storey read, its edges (the opening scan, E) and, where asked, the candidate path and the
 * opening probes, each charged before it runs.
 */
function r38Pick(storeys: readonly TasteStorey[], work: Work): Array<{ s: TasteStorey; doors: string[] }> | null {
  for (const s of storeys) {
    const door = s.summary.access.mainEntrance?.door;
    if (door && !r38NoWay(s, door)) return [{ s, doors: [door] }];
  }
  const out: Array<{ s: TasteStorey; doors: string[] }> = [];
  for (const s of storeys) {
    const access = s.summary.access;
    const fact = access.mainEntrance;
    if (!access.hasEntrance || fact?.basis === "upper-storey" || fact?.basis === "no-candidate") continue;
    work.n += access.edges.length;
    const openings = exteriorOpenings(s);
    if (openings.length > 0) {
      work.n += r38OpeningCost(s);
      const rooms = irRoomsOf(s);
      const balconies = s.ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor" && e.surface === "balcony");
      const byId = new Map(s.ir.elements.filter((e): e is ROpening => e.kind === "opening").map((o) => [o.id, o]));
      // A cased opening onto a balcony is no way in; any other is, and names no front door.
      if (
        openings.some((e) => {
          const o = byId.get(e.doorId);
          return o === undefined || !doorFacesBalcony(o, rooms, balconies);
        })
      )
        return null;
    }
    const doors = (fact?.basis === "tie" ? [...fact.candidates] : r38Candidates(s, work)).filter(
      (d) => !r38NoWay(s, d),
    );
    if (doors.length > 0) out.push({ s, doors });
  }
  return out.length > 0 ? out : null;
}

/**
 * R38 · entrance room (product-roadmap RM9.20). The room the MAIN entrance opens into is read: a
 * living, dining or kitchen room with no entry, hall or circulation use beside it fails; an entrance
 * space (`isCirculation`, `src/analyze/rooms.ts`: a hall, foyer, vestibule, entry or corridor, of
 * any size) passes, and so does any room that is not a day room (a mud room, a utility, a porch
 * drawn as a room; a bedroom is `W_ENTRANCE_INTO_PRIVATE`'s, never this criterion's).
 *
 * Which doors are read is {@link r38Pick}'s: the main-entrance choice's (`src/analyze/entrance.ts`,
 * the one `preview --review` marks). (a) The door `describe().access.mainEntrance` names, on the
 * lowest storey that names one, alone. (b) Otherwise the entrance candidates (and the doors of a
 * tie) of every storey whose access basis is not `upper-storey`: so a front door above a basement
 * with no door out, or above a garage storey whose only door is a garage door, is the one read.
 * (c) Never a door onto the roof of a storey below that `buildingGround().notWayIn` rules out, nor a
 * door onto an `outdoor balcony`. (d) When nothing is left, or a storey read in (b) is entered by a
 * cased opening (a doorway with no leaf, which the choice never names), no front door is named
 * (`no-main-entrance`). When more than one door is read (a tie, or candidates on two storeys), every
 * one is: when all open straight into a day room the plan has no entrance room whichever is the
 * front door, and when all open into a transition it has one; when they read differently no front
 * door is named to judge (`no-main-entrance`, ADR 0005: the choice is not guessed). A plan with no
 * way in is `no-entrance`.
 *
 * Not judged: a plan that reads as non-residential (`dwellingReading`, `non-dwelling`); a plan with
 * no living, dining or kitchen room (`too-few-items`: a pass there would say nothing); a studio, a
 * plan whose one habitable room, counted over every storey, is the room the door opens into
 * (`too-few-items`: there is no other room for the doorway to screen, and the source's concern is
 * the view from the door into the rest of the home); a landing room of no classified use
 * (`no-uses`). v = 1 (a transition) or 0 (straight into a day room).
 *
 * The depth read is the first room inside the door, one door in: ArchLang's own choice, not a
 * number from the source. A plan's rooms are its only areas (a foyer is a room or nothing), so the
 * question "is there an entrance space just inside the door" can only be asked of that room; a
 * metric depth would be a foyer size, and the source gives none for the indoor part (its 20 sq ft
 * is the area OUTSIDE the door, its 5-foot circle the clear floor by the coat pegs, neither a depth),
 * nor does the language know a coat peg. No country's foyer size is assumed, and an entrance space
 * passes whatever its size. Not read (known limits): an alcove of the living room by the door, which
 * is part of that room; and outdoor ground before the door (a porch deck, a courtyard), which is not
 * a room.
 *
 * The author's intent is read the way every taste criterion reads it, from the plan's uses
 * (`describe().rooms[].uses`): a room written `uses living entry` is a sitting room that is also
 * the entrance room, which the source allows ("the inside like a hall or sitting room"), and passes,
 * its message saying it "also serves as an entry". A label is read only where it sets the uses (a
 * room with no `uses`): with `uses living`, a label "Entry / Living" is a living room. Taste never
 * reads a brief, and `lint()` never reads this criterion.
 *
 * Work: every storey's rooms for the dwelling reading and the plan-wide counts; per storey with a way
 * in, its edges for the opening scan, the opening probes ({@link r38OpeningCost}) and, where asked,
 * the candidate path ({@link r38CandidateCost}), each charged before it runs; and per storey read,
 * its names and its use map (V each), the door set (D, at most E) and its edges (E).
 *
 * Source: Alexander, Ishikawa and Silverstein, *A Pattern Language* (1977), 130 "Entrance room"
 * ("At the main entrance to a building, make a light-filled room which marks the entrance … the
 * inside like a hall or sitting room"; and "Make the inside of the entrance room zigzag, or
 * obstructed, so that a person standing on the doorstep of the open door can see no rooms inside,
 * except the entrance room itself", against "the family, sitting, talking, or at table, do not want
 * to feel disturbed or intruded upon when someone comes to the door") [V], read in the 1977 edition's
 * pages 622–626 (a page scan). Pattern 112 (entrance transition) is the street-to-door transition,
 * outside the door, so it is not cited.
 */
const R38: TasteCriterionDef = {
  id: "R38",
  entrances: "building",
  weight: 1,
  // Per storey: the rooms twice (the dwelling reading, the plan-wide counts); with a way in, the
  // rooms twice more (the names, the use map), the edges three times (the opening scan, the door
  // set, the edge scan), the opening probes, and the candidate path where it is asked.
  cost: (storeys) =>
    storeys.reduce(
      (n, s) =>
        n +
        2 * s.summary.rooms.length +
        (s.summary.access.hasEntrance
          ? 2 * s.summary.rooms.length + 3 * s.summary.access.edges.length + r38OpeningCost(s)
          : 0) +
        (r38AsksCandidates(s) ? r38CandidateCost(s) : 0),
      1,
    ),
  judge(storeys, _profile, work) {
    if (nonDwelling(storeys, work)) return skipped("R38", "non-dwelling");
    if (!storeys.some((s) => s.summary.access.hasEntrance)) return skipped("R38", "no-entrance");
    // Plan-wide counts: the habitable rooms (the studio test) and the day rooms.
    let habitable = 0;
    let dayRooms = 0;
    for (const s of storeys)
      for (const r of s.summary.rooms) {
        work.n++;
        if (isHabitable(r.uses)) habitable++;
        if (isPublic(r.uses)) dayRooms++;
      }
    // No living, dining or kitchen room: there is nothing for an entrance room to stand before.
    if (dayRooms === 0) return skipped("R38", "too-few-items");
    const picked = r38Pick(storeys, work);
    if (picked === null) return skipped("R38", "no-main-entrance");
    const multi = storeys.length > 1;
    const landings: Array<{ s: TasteStorey; name: string; door: string; room: string; reads: R38Landing }> = [];
    let doorCount = 0;
    for (const { s, doors } of picked) {
      doorCount += doors.length;
      work.n += doors.length;
      const want = new Set(doors);
      const names = namesOf(s, work, multi);
      work.n += s.summary.rooms.length;
      const uses = new Map(s.summary.rooms.map((r) => [r.id, r.uses]));
      for (const e of s.summary.access.edges) {
        work.n++;
        if (e.ambiguous || !e.exterior || !want.has(e.doorId)) continue;
        const room = e.between[1];
        const u = uses.get(room);
        if (u === undefined) continue;
        const day = isPublic(u);
        const entry = isEntranceSpace(u);
        const reads: R38Landing =
          u.length === 0 ? "no-uses" : day && entry ? "entry-day-room" : day ? "day-room" : entry ? "entry" : "other";
        landings.push({ s, name: names.get(room)!, door: e.doorId, room, reads });
      }
    }
    if (landings.length === 0) return skipped("R38", "no-main-entrance");
    if (landings.some((l) => l.reads === "no-uses")) return skipped("R38", "no-uses");
    const fails = landings.filter((l) => l.reads === "day-room");
    if (fails.length > 0 && fails.length < landings.length) return skipped("R38", "no-main-entrance");
    // A studio: the one habitable room of the whole plan is the room the door opens into.
    if (fails.length > 0 && habitable <= 1) return skipped("R38", "too-few-items");
    const evidence = new EvidenceList();
    const FACT: Readonly<Record<Exclude<R38Landing, "no-uses">, string>> = {
      "day-room": "opens straight into a living, dining or kitchen room with no entry, hall or circulation use",
      "entry-day-room": "opens into a living, dining or kitchen room that also has an entry, hall or circulation use",
      entry: "opens into a room with an entry, hall or circulation use",
      other: "opens into a room with no living, dining or kitchen use",
    };
    for (const l of landings) evidence.add(l.s, [l.door, l.room], FACT[l.reads as Exclude<R38Landing, "no-uses">]);
    const ok = fails.length === 0;
    const several = doorCount > 1 && landings.length > 1;
    const door = several
      ? `Each of the ${landings.length} doors that could be the front door opens`
      : "The main entrance opens";
    // Rooms on different storeys are named with their storey.
    const levels = new Set(landings.map((l) => l.s.level));
    const label = (l: (typeof landings)[number]): string =>
      levels.size > 1 && l.s.level !== undefined ? `${l.name} on level ${l.s.level}` : l.name;
    const named = [...new Set(landings.map(label))];
    const message = !ok
      ? `${door} straight into ${nameList(named)}, with no hall, foyer or entry between the door and the living space.`
      : landings.every((l) => l.reads === "entry-day-room")
        ? `${door} into ${nameList(named)}, which also ${named.length === 1 ? "serves" : "serve"} as an entry.`
        : landings.some((l) => l.reads === "entry-day-room")
          ? `${door} into ${nameList(named)}: an entrance space, or a day room that also serves as an entry.`
          : `${door} into ${nameList(named)}, not straight into a living, dining or kitchen room.`;
    return {
      measured: { num: ok ? 1 : 0, den: 1 },
      p: ok ? ONE : 0,
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips: [],
    };
  },
};

// ---------------------------------------------------------------------------
// R39 · bedroom hierarchy (geometry)
// ---------------------------------------------------------------------------

/** One bedroom as R39 reads it: its net floor area (the centreline area where `describe()` gives no
 *  net one) in centi-square-metres, exact at the 2 decimals `describe()` prints, and, for a
 *  rectangle, its size to the wall centrelines (`null` for any other shape). */
interface R39Bed {
  id: string;
  net: bigint;
  rect: { w: number; h: number } | null;
}

/** A `describe()` area in m² as an integer of centi-square-metres. */
const centiM2 = (m2: number): bigint => BigInt(Math.round(m2 * 100));

/** The room's size to the wall centrelines when it is a rectangle (four corners, its box its floor,
 *  as {@link namesOf} reads one), else `null`. */
const rectOf = (r: SceneSummary["rooms"][number]): { w: number; h: number } | null =>
  !r.floor_circle &&
  !r.floor_arcs &&
  r.floor_polygon.length === 4 &&
  Math.abs((r.bbox.w * r.bbox.h) / 1_000_000 - r.area_m2) < 0.01
    ? { w: r.bbox.w, h: r.bbox.h }
    : null;

/** A rectangle's size in words, the shorter side first, so a turned or mirrored plan reads the same. */
const rectWords = (r: { w: number; h: number }): string =>
  `${fmtMessage(Math.min(r.w, r.h))} x ${fmtMessage(Math.max(r.w, r.h))}`;

/** Are two bedrooms the same size: the same net floor area to 0.01 m², or drawn alike (two
 *  rectangles of the same width and depth, either way round, whose walls alone make the net areas
 *  differ)? */
const sameSize = (a: R39Bed, b: R39Bed): boolean =>
  a.net === b.net ||
  (a.rect !== null &&
    b.rect !== null &&
    ((a.rect.w === b.rect.w && a.rect.h === b.rect.h) || (a.rect.w === b.rect.h && a.rect.h === b.rect.w)));

/** The storey's measured keeps (ADR 0033), in source order; none on a plan that declares none. */
const keepsOf = (s: TasteStorey): readonly KeepResult[] => keepStateOfIr.get(s.ir)?.results ?? [];

/** What reading the storey's keeps costs ({@link r39Kept}): per keep one unit, and per target four
 *  (the index, the walk's start, the statement read and the target read). */
const keepCost = (s: TasteStorey): number => keepsOf(s).reduce((n, k) => n + 1 + 4 * k.targets.length, 0);

/** For each room the storey's holding `keep equal` statements tie together, its class: two rooms of
 *  one class are kept equal in that measure, by one statement or a chain of them. One map per measure. */
interface R39Kept {
  width: Map<string, number>;
  depth: Map<string, number>;
}

/**
 * The classes of the storey's `keep equal width` and `keep equal depth` statements that HOLD: per
 * measure, the components of the rooms they name, joined by each statement (so `keep equal width a b`
 * and `keep equal width b c` keep `a` and `c` equal too, as the measures they hold do). A broken keep,
 * of any grade (`advisory` included), states nothing about the plan as drawn and is not read. Work, at
 * most {@link keepCost}: one unit per keep and per target to index them, then per measure one per room
 * named, one per statement a room is named in, and one per target of each statement walked.
 */
function r39Kept(s: TasteStorey, work: Work): R39Kept {
  const keeps = keepsOf(s);
  const named = { width: new Map<string, number[]>(), depth: new Map<string, number[]>() };
  keeps.forEach((k, i) => {
    work.n++;
    if (k.node.form !== "equal" || !k.holds) return;
    // A component's keep names its own rooms and measures: a quarter-turn stands its widths down the page.
    const quarter = k.frame !== undefined && k.frame.a === 0;
    const byRoom = named[quarter ? (k.node.measure === "width" ? "depth" : "width") : k.node.measure];
    for (const own of k.targets) {
      const t = planIdOf(k, own);
      work.n++;
      const list = byRoom.get(t);
      if (list === undefined) byRoom.set(t, [i]);
      else list.push(i);
    }
  });
  const out: R39Kept = { width: new Map(), depth: new Map() };
  for (const m of ["width", "depth"] as const) {
    const byRoom = named[m];
    const cls = out[m];
    const walked = new Set<number>();
    let next = 0;
    for (const room of byRoom.keys()) {
      work.n++;
      if (cls.has(room)) continue;
      const c = next++;
      cls.set(room, c);
      const queue = [room];
      for (let q = 0; q < queue.length; q++) {
        for (const i of byRoom.get(queue[q]!)!) {
          work.n++;
          if (walked.has(i)) continue;
          walked.add(i);
          for (const own of keeps[i]!.targets) {
            const t = planIdOf(keeps[i]!, own);
            work.n++;
            if (cls.has(t)) continue;
            cls.set(t, c);
            queue.push(t);
          }
        }
      }
    }
  }
  return out;
}

/** Are `a` and `b` of one class of `cls` (kept equal in that measure)? */
const keptTogether = (cls: ReadonlyMap<string, number>, a: string, b: string): boolean =>
  cls.has(a) && cls.get(a) === cls.get(b);

/** One home as R39 reads it: its bedrooms; how many living, dining or kitchen rooms and how many
 *  kitchens its rooms on the storey include; whether a stair or lift stops in one of its rooms; and
 *  its largest room that is a bedroom and a day room at once (`uses bedroom living`), if any. */
interface R39Home {
  beds: R39Bed[];
  dayRooms: number;
  kitchens: number;
  stair: boolean;
  mixed: { id: string; net: bigint } | null;
}

/** An edge `r39Homes` walks: between two rooms, not to the outside, not ambiguous. */
const isInsideEdge = (e: AccessEdge): boolean => !e.ambiguous && !e.exterior && e.between[0] !== e.between[1];

/**
 * The bedrooms of one storey grouped into homes: the components of the storey's access graph with
 * the outside taken out (two rooms are of one home when one is reached from the other without going
 * outside, through doors and openings `describe().access.edges` lists, an ambiguous one joining
 * nothing), each with the living, dining or kitchen rooms and the kitchens it reaches. A bedroom on no
 * edge is a home of its own. Homes are in the order of their first bedroom, each in source order.
 * `uses` is the storey's rooms' uses by id, built by the caller's counted room scan; the walk steps
 * only onto a room of it (an end of an edge need not be a room: `describe()` gives a door into no room
 * an empty one). Work: E for the neighbour lists, then at most min(V, B + 2I) visits (each room at most
 * once; each is a bedroom or the end of one of the I inside edges) and 2I neighbour reads for the walks,
 * 2B to make the homes and file the bedrooms, and one unit per stair or lift stop on the storey (S).
 * `mixed` is the net area of each room that is a bedroom and a day room at once.
 */
function r39Homes(
  s: TasteStorey,
  beds: readonly R39Bed[],
  uses: ReadonlyMap<string, readonly string[]>,
  mixed: ReadonlyMap<string, bigint>,
  work: Work,
): R39Home[] {
  const nbrs = new Map<string, string[]>();
  for (const e of s.summary.access.edges) {
    work.n++;
    if (!isInsideEdge(e)) continue;
    const [a, b] = e.between;
    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const) {
      const list = nbrs.get(x);
      if (list === undefined) nbrs.set(x, [y]);
      else list.push(y);
    }
  }
  const home = new Map<string, number>();
  const out: R39Home[] = [];
  for (const bed of beds) {
    if (home.has(bed.id)) continue;
    const k = out.length;
    const h: R39Home = { beds: [], dayRooms: 0, kitchens: 0, stair: false, mixed: null };
    out.push(h);
    work.n++;
    home.set(bed.id, k);
    const queue = [bed.id];
    for (let q = 0; q < queue.length; q++) {
      work.n++;
      const u = uses.get(queue[q]!) ?? [];
      if (isPublic(u)) h.dayRooms++;
      if (u.includes("kitchen")) h.kitchens++;
      const m = mixed.get(queue[q]!);
      if (m !== undefined && (h.mixed === null || m > h.mixed.net)) h.mixed = { id: queue[q]!, net: m };
      for (const nb of nbrs.get(queue[q]!) ?? []) {
        work.n++;
        if (home.has(nb) || !uses.has(nb)) continue;
        home.set(nb, k);
        queue.push(nb);
      }
    }
  }
  for (const bed of beds) {
    work.n++;
    out[home.get(bed.id)!]!.beds.push(bed);
  }
  // The homes a stair or lift stops in: the room `describe().verticals[].room` names on this storey.
  for (const v of s.summary.verticals ?? []) {
    work.n++;
    const k = v.room === null ? undefined : home.get(v.room);
    if (k !== undefined) out[k]!.stair = true;
  }
  return out;
}

/**
 * R39 · bedroom hierarchy (product-roadmap RM9.21). In a home of two bedrooms or more, the largest
 * bedroom (by net floor area, the first in source order on a tie) is read against the others: it
 * fails when another bedroom is the same size as it, and passes when it is larger than every other.
 * The same size is the same net floor area as `describe()` prints it, to 0.01 m² (the figure the
 * message prints: two areas that print alike are equal), or two rectangles drawn alike, of the same
 * width and depth either way round, whose net areas differ only by the walls round them (a corner room
 * has a second outside wall). A bedroom is a room whose uses are a bedroom's and no living, dining or
 * kitchen use (a studio's one room is not one).
 *
 * The source, and what is ArchLang's own: the Nationally Described Space Standard, 10(e), asks a larger
 * least width of ONE double bedroom (2.75 m) than of every other double (2.55 m). ArchLang reads that
 * as the standard recognising a principal bedroom in a home, and so asks whether the plan draws one
 * bedroom larger than the rest: that reading is ArchLang's own; the standard sets least widths only, and a home whose doubles are
 * all 2.75 m wide meets it. Only equality is judged: the standard gives no ratio between a principal
 * bedroom and the others, and its least areas (10(c), (d): 7.5 m² for a single, 11.5 m² for a double)
 * need the bedspaces, which a plan does not say, so no size is used and the advice never names an
 * area to make any bedroom. `repair` and `finish` never read it.
 *
 * A home is read from the storey ({@link r39Homes}): its rooms are those reached from one another
 * without going outside, so the four houses of a terrace are four homes. The plan is not judged
 * (`home-unclear`) when a bedroom's home cannot be told: a home with no living, dining or kitchen room
 * (a bedroom wing reached from the garden or by its own stair, a bedroom with no door), or one with
 * two kitchens or more (two flats off a common corridor drawn inside the building). The one exception
 * is a sleeping floor, the bedrooms of a house whose day rooms are on another storey, read when all of
 * these hold: the storey has no living, dining or kitchen room; its bedrooms are one home; a stair or
 * lift stops in a room of that home (`describe().verticals[].room`: the stair arrives inside it); the
 * plan has a day room on another storey; and the other storeys have at most one kitchen. A home with
 * a room that is a bedroom and a day room at once (`uses bedroom living`, a suite with its sitting
 * room) as large as its largest bedroom or larger is not judged (`mixed-bedroom`, filed with that
 * room): it may be the main bedroom. On a plan of several storeys whose bedrooms stand on more than one of them, the
 * bedrooms cannot be told apart into homes (a house's main bedroom below, the children's rooms above)
 * until dwellings are declared (PS2.14), and the criterion is not judged (`no-dwelling`, as
 * `W_ROOM_TOO_NARROW`'s main-double-bedroom arm files it). Not judged either: a plan that reads as
 * non-residential (`non-dwelling`), and a plan where no home has two bedrooms (`too-few-items`).
 *
 * The author's intent is read from the plan, as every taste criterion reads it: taste reads no
 * brief, and no room use says "these bedrooms are meant to match". A plan says so with `keep equal
 * width` and `keep equal depth` that hold the largest bedroom equal to each bedroom the same size as
 * it, by one statement or a chain of them ({@link r39Kept}; a house share, two main bedrooms), and
 * that hold as drawn: a broken keep, of any grade, is not read. That home is not judged, and is filed
 * as a `kept-equal` skip with its largest bedroom; when no home is left to judge the criterion is
 * `kept-equal`. A keep that names the rooms in one measure only is an alignment, not a statement of
 * equal size, and is not read. v = the share of the homes judged whose largest bedroom is larger than
 * every other.
 *
 * Work: every storey's rooms twice (the dwelling reading, the bedroom scan); on the storey read, the
 * homes ({@link r39Homes}: E + min(V, B + 2I) + 2I + 2B, with I the inside edges) and their scan (B), the names (V), the keep
 * classes ({@link keepCost}), each home's bedrooms twice (2B), one unit per bedroom the same size as
 * its home's largest (B), their evidence (B) and their names in the message (B). Every loop over
 * rooms, edges, stair stops, bedrooms, homes and keeps is counted; not counted are the loop over the
 * storeys, the loop over the two measures of the keeps, and `namesOf`'s naming of unlabelled rooms
 * (`makeNaming`, shared with every criterion).
 *
 * Source: Technical housing standards – nationally described space standard (DCLG, 27 March 2015),
 * 10(e) ("1 double (or twin bedroom) is at least 2.75m wide and every other double (or twin) bedroom
 * is at least 2.55m wide") and 10(c), (d) [V], read on gov.uk.
 */
const R39: TasteCriterionDef = {
  id: "R39",
  weight: 1,
  // Every storey's rooms twice (the dwelling reading, the bedroom scan). When the bedrooms stand on
  // one storey, two or more of them, that storey's homes (E + min(V, B + 2I) + 2I + 2B + S, with I its
  // inside edges and S its stair and lift stops), their scan (B), the names (V), the keeps, the two scans of each home (2B), and per
  // bedroom the same size as its home's largest one unit, its evidence and its name in the message (3B).
  cost: (storeys) => {
    let n = 1;
    const withBeds: Array<{ s: TasteStorey; b: number }> = [];
    for (const s of storeys) {
      n += 2 * s.summary.rooms.length;
      const b = s.summary.rooms.filter((r) => isBedroomOnly(r.uses)).length;
      if (b > 0) withBeds.push({ s, b });
    }
    const one = withBeds.length === 1 ? withBeds[0]! : null;
    if (one === null || one.b < 2) return n;
    const { s, b } = one;
    const v = s.summary.rooms.length;
    const inside = s.summary.access.edges.filter(isInsideEdge).length;
    const stops = s.summary.verticals?.length ?? 0;
    return (
      n + v + s.summary.access.edges.length + Math.min(v, b + 2 * inside) + 2 * inside + stops + 8 * b + keepCost(s)
    );
  },
  judge(storeys, _profile, work) {
    if (nonDwelling(storeys, work)) return skipped("R39", "non-dwelling");
    const withBeds: Array<{
      s: TasteStorey;
      beds: R39Bed[];
      dayRooms: number;
      uses: Map<string, readonly string[]>;
      mixed: Map<string, bigint>;
    }> = [];
    // The living, dining or kitchen rooms and the kitchens of the storeys with no bedroom.
    let otherDayRooms = 0;
    let otherKitchens = 0;
    for (const s of storeys) {
      const beds: R39Bed[] = [];
      let dayRooms = 0;
      let kitchens = 0;
      const uses = new Map<string, readonly string[]>();
      const mixed = new Map<string, bigint>();
      for (const r of s.summary.rooms) {
        work.n++;
        uses.set(r.id, r.uses);
        if (isPublic(r.uses)) dayRooms++;
        if (r.uses.includes("kitchen")) kitchens++;
        if (!r.uses.includes("bedroom")) continue;
        const net = centiM2(r.net_area_m2 ?? r.area_m2);
        // A bedroom that is also a living, dining or kitchen room is no bedroom R39 counts, but it may
        // be the main one (a suite with its sitting room).
        if (!isBedroomOnly(r.uses)) mixed.set(r.id, net);
        else beds.push({ id: r.id, net, rect: rectOf(r) });
      }
      if (beds.length > 0) withBeds.push({ s, beds, dayRooms, uses, mixed });
      else {
        otherDayRooms += dayRooms;
        otherKitchens += kitchens;
      }
    }
    if (withBeds.length > 1) return skipped("R39", "no-dwelling");
    const one = withBeds[0];
    if (one === undefined || one.beds.length < 2) return skipped("R39", "too-few-items");
    const { s, beds } = one;
    // Its homes are the rooms joined to one another.
    if (s.summary.access.open_runs_omitted) return skipped("R39", "open-runs-unread");
    const all = r39Homes(s, beds, one.uses, one.mixed, work);
    // A storey of bedrooms alone, one home that a stair or lift arrives in: the sleeping floor of a
    // house whose day rooms are on another storey.
    const sleepingFloor =
      one.dayRooms === 0 && all.length === 1 && all[0]!.stair && otherDayRooms > 0 && otherKitchens <= 1;
    const homes: R39Home[] = [];
    for (const h of all) {
      work.n++;
      if (!sleepingFloor && (h.dayRooms === 0 || h.kitchens > 1)) return skipped("R39", "home-unclear");
      if (h.beds.length > 1) homes.push(h);
    }
    if (homes.length === 0) return skipped("R39", "too-few-items");
    const names = namesOf(s, work, storeys.length > 1);
    const kept = r39Kept(s, work);
    const m2 = (c: bigint): string => fmtRatio(c, 100n, 2);
    const evidence = new EvidenceList();
    const skips: TasteSkip[] = [];
    let good = 0;
    let bad = 0;
    let firstBad: { main: R39Bed; twins: R39Bed[]; beds: number } | null = null;
    let firstGood: { main: R39Bed; next: R39Bed; others: number } | null = null;
    for (const { beds: home, mixed: suite } of homes) {
      let main = home[0]!;
      for (const b of home) {
        work.n++;
        if (b.net > main.net) main = b;
      }
      // A room that is a bedroom and a day room at once, as large as the largest bedroom or larger, may
      // be the main bedroom: which one is cannot be told.
      if (suite !== null && suite.net >= main.net) {
        skips.push({ criterion: "R39", reason: "mixed-bedroom", room: suite.id, ...levelOf(s) });
        continue;
      }
      // The bedrooms the same size as the largest, and the next largest.
      const twins: R39Bed[] = [];
      let next: R39Bed | null = null;
      for (const b of home) {
        work.n++;
        if (b === main) continue;
        if (sameSize(b, main)) twins.push(b);
        if (next === null || b.net > next.net) next = b;
      }
      if (twins.length === 0) {
        good++;
        firstGood ??= { main, next: next!, others: home.length - 1 };
        evidence.add(
          s,
          [main.id, next!.id],
          `largest bedroom net ${m2(main.net)} m²; next largest net ${m2(next!.net)} m²`,
        );
        continue;
      }
      // Declared the same size: every twin kept equal to the largest, by keeps that hold, in width
      // and in depth.
      let declared = true;
      for (const t of twins) {
        work.n++;
        if (!keptTogether(kept.width, main.id, t.id) || !keptTogether(kept.depth, main.id, t.id)) {
          declared = false;
          break;
        }
      }
      if (declared) {
        skips.push({ criterion: "R39", reason: "kept-equal", room: main.id, ...levelOf(s) });
        continue;
      }
      bad++;
      firstBad ??= { main, twins, beds: home.length };
      for (const t of twins) {
        work.n++;
        evidence.add(
          s,
          [main.id, t.id],
          t.net === main.net
            ? `same net floor area, ${m2(main.net)} m²`
            : `drawn alike, ${rectWords(main.rect!)} mm to the wall centrelines (net ${m2(main.net)} and ${m2(t.net)} m²)`,
        );
      }
    }
    const judged = good + bad;
    if (judged === 0) return skipped("R39", skips[0]!.reason, skips);
    let message: string;
    if (firstBad !== null) {
      const { main, twins, beds: inHome } = firstBad;
      const t = twins[0]!;
      const size = t.net === main.net ? `net ${m2(main.net)} m²` : `drawn alike, ${rectWords(main.rect!)} mm`;
      const named: string[] = [names.get(main.id)!];
      for (const b of twins) {
        work.n++;
        named.push(names.get(b.id)!);
      }
      const what = `${nameList(named)} ${named.length === 2 ? "are" : "are all"} the same size (${size})`;
      message =
        judged === 1
          ? `${capFirst(what)}: the home has no bedroom larger than the ${inHome === 2 ? "other" : "others"}.`
          : `${bad} of ${judged} homes have no bedroom larger than the others; in the first, ${what}.`;
    } else {
      const { main, next, others } = firstGood!;
      const rest = others === 1 ? "the other bedroom" : `the ${others} other bedrooms`;
      message =
        judged === 1
          ? `The largest bedroom, ${names.get(main.id)!}, is larger than ${rest} of its home (net ${m2(main.net)} m² against ${m2(next.net)} m² for the next largest).`
          : `In each of the ${judged} homes the largest bedroom is larger than every other bedroom.`;
    }
    return {
      measured: { num: good, den: judged },
      p: ramp({ num: BigInt(good), den: BigInt(judged) }, { num: 0n, den: 1n }, { num: 1n, den: 1n }),
      message,
      evidence: evidence.items,
      evidenceMore: evidence.more,
      skips,
    };
  },
};

/** The criteria of PS5.1, R20, R38 and R39, in R-number order. */
export const TASTE_CRITERIA: readonly TasteCriterionDef[] = [
  R3,
  R6,
  R7,
  R9,
  R11,
  R12,
  R14,
  R15,
  R16,
  R17,
  R18,
  R20,
  R38,
  R39,
];
