/**
 * Room-contents advisories (plan-soundness PS2.8, PS2.9): a habitable room with no window, and
 * a furnished room missing the piece that defines it; and (product roadmap RM1.2c) a room whose
 * label names a catalogued piece it does not hold. The first two read a room's use from
 * {@link roomUses} (its `uses`, else its label through `src/vocabulary.ts`); a room with no
 * classified use is skipped and declared through `ctx.skip` (the lint coverage report is where
 * an unclassified room shows, not a guess in these rules). None reads `site` or any other storey.
 */

import { pieceMid } from "../../outline-reads.js";
import { an } from "../../article.js";
import { firstFloor, openingReach } from "../../analyze/connectors.js";
import { pointInRoomBox, pointOnRoomEdge, roomRing } from "../../analyze.js";
import { isBedroom, roomUses } from "../../analyze/room-uses.js";
import { chargeFloorProbes, roomsOfWindow } from "../../analyze/connector-facts.js";
import { mainRoom } from "../../analyze/frontage.js";
import type { Point, UseKind } from "../../ast.js";
import type { Diagnostic } from "../../diagnostics.js";
import { CATALOG_CATEGORIES, defaultFootprint, fixtureSpec } from "../../fixtures-catalog.js";
import type { FurnishItem } from "../../furnish-table.js";
import { FURNISH_TABLE, familyOf, servedBy, servedByPiece } from "../../furnish-table.js";
import {
  distPointToSegment,
  distPointToWallSegment,
  segmentDirAt,
  segmentLength,
  sub,
  type WallSegment,
} from "../../geometry.js";
import { ARC_STEP_DEG, arcAngleOffset, arcPointAt } from "../../geometry/arc.js";
import { charge } from "../../analyze/ring-charge.js";
import { meterStorey } from "../storey-steps.js";
import { lackedWindow, roomHasWindow, windowRoomsOf } from "../window-rooms.js";
import { dot2, lineLineParams } from "../../geometry/intersect.js";
import type { RFurniture, RRoom } from "../../ir.js";
import { fmt2, snapToGrid } from "../../num-format.js";
import { onDecimals } from "../../decimal-reading.js";
import { percentOf } from "../../attach.js";
import { openingOnLine } from "../../geometry/band.js";
import { junctionSpans } from "../../opening-junctions.js";
import { FALLBACK_USE_VOCABULARY, normalizeLabel, USE_VOCABULARY } from "../../vocabulary.js";
import { judgesAsDwelling, type LintContext, type LintRule } from "../context.js";
import {
  definingItems,
  itemWords,
  pasteSet,
  roomDefiningItems,
  useNoun,
  washItems,
  withClearances,
} from "../defining.js";
import { capFirst } from "../../naming.js";
import { canonicalFixture } from "../../elements/fixture-families.js";
import { SEATS } from "./furniture-relations.js";
import { areaM2, lacksZoneFixture, noFixturePaste, pasteFailureWhy } from "./per-room.js";
import { pieceName } from "../../element-name.js";

// ---------------------------------------------------------------------------
// W_HABITABLE_NO_WINDOW
// ---------------------------------------------------------------------------

/** The uses this rule asks for daylight, in the order a message names the room by. */
const HABITABLE: readonly [UseKind, string][] = [
  ["living", "Living room"],
  ["dining", "Dining room"],
  ["kitchen", "Kitchen"],
];

/** The room's area in a bracket after its name; folded into the name's own bracket ("… (1 of 2; 20 m²)")
 *  when it ends in one, never two brackets in a row. */
function withArea(name: string, area: string): string {
  return name.endsWith(")") ? `${name.slice(0, -1)}; ${area})` : `${name} (${area})`;
}

/** The ordinary outside probe. A thick host also needs the distance to its far face. */
const OUTSIDE_PROBE_MM = 400;

// Allow one room-ring chord step of variation from the local wall tangent.
const ALONG_SIN = Math.sin((ARC_STEP_DEG * Math.PI) / 180);

/** Extra reach is across a thick wall only. Measure any overrun along its
 *  centreline, including the shorter way back to the start of a curved run. */
function pastWallEnd(p: Point, s: WallSegment, tol: number): boolean {
  if (s.arc) {
    const angle = arcAngleOffset(s.arc, p);
    return Math.min(angle - Math.abs(s.arc.sweep), 2 * Math.PI - angle) * s.arc.r > tol;
  }
  const along = dot2(sub(p, s.a), segmentDirAt(s, p));
  return along < -tol || along > segmentLength(s) + tol;
}

/** Where along a curve to ask, its middle first: a room may hold only part of a bay's mouth. */
const BAY_SAMPLES = [0.5, 0.4, 0.6, 0.25, 0.75];

/** A room's edge and its unit normal away from the room's floor. */
interface RingEdge {
  a: Point;
  b: Point;
  out: Point;
}

/** The width the hints of `suggest` give a window. A bay that takes one this wide needs no word on width. */
const COMMON_WINDOW_MM = 1200;

/** Where on a wall a bay takes its window: `text` is what the hint adds to the wall's name. */
interface BayPlace {
  k: number;
  /** A wall stands on the bay's mouth: only a sample of the room's edge beside the wall's body can name it. */
  sealed: boolean;
  text: string;
}

/** The room `describe().windows[].room` gives a window of this width at `at` on `host`. Charged before it is read. */
function roomLitAt(ctx: LintContext, at: Point, width: number, host: WallSegment): string | null {
  const tol = ctx.rules.tolMm;
  const rooms = ctx.roomRects;
  charge(rooms.size);
  let corners = 0;
  for (const f of rooms.values()) corners += f.poly?.length ?? 4;
  charge(corners);
  chargeFloorProbes(host.thickness, tol, rooms.size, corners);
  // The reading is along the pane's clear span, so a spot with no room for a window is asked with a sliver.
  const pane = { at, width: Math.max(1, width), host };
  return mainRoom(pane, roomsOfWindow(pane, rooms, tol, () => ctx.wallSegs).ids, rooms, tol) ?? null;
}

/** Where segment `s` starts along its wall, and the wall's whole length: what `window on <wall> at <n>%` measures. */
function runOf(ctx: LintContext, s: WallSegment): { before: number; total: number } {
  charge(ctx.wallSegs.length);
  let before = 0;
  let total = 0;
  for (const g of ctx.wallSegs) {
    if (g.wallId !== s.wallId) continue;
    total += segmentLength(g);
    if (g.index < s.index) before += segmentLength(g);
  }
  return { before, total };
}

/**
 * Where along the curved wall `s` a window lights room `r` through the mouth of a bay: the first of
 * {@link BAY_SAMPLES} that looks into the room past no wall and no other room's floor, else the first that
 * lights it. `null`: a bay of this room that no sample lights it through. `undefined`: no bay, or
 * one this room holds a part of, so the samples of the room's edges decide.
 *
 * A bay stands clear of the room's edge by its depth, so no distance from the edge finds it, and its
 * ends are near the edge even when its mouth is walled up. Each sample is read where the author's
 * `at <n>%` puts the window, grid and all. Look from there to the curve's centre: the mouth is where
 * that line meets the chord, and it must lie on an edge the curve bulges out past. No other room's
 * floor may stand behind the wall, and no wall on the mouth of a bay in a thin wall.
 * Then {@link roomLitAt} decides, so the hint and `describe()` agree.
 */
function bayPlace(ctx: LintContext, r: RRoom, edges: readonly RingEdge[], s: WallSegment): BayPlace | null | undefined {
  const arc = s.arc!;
  const tol = ctx.rules.tolMm;
  const own = ctx.roomRects.get(r.id);
  const reach = openingReach({ at: s.a, host: s }, tol);
  const clear = (p: number, q: number, u: number, v: number): boolean =>
    Math.min(p, q) - reach > Math.max(u, v) || Math.max(p, q) + reach < Math.min(u, v);
  charge(edges.length);
  const near = edges.filter(({ a, b }) => !clear(s.a.x, s.b.x, a.x, b.x) && !clear(s.a.y, s.b.y, a.y, b.y));
  if (near.length === 0) return undefined;
  charge(2 * near.length);
  const ends = [s.a, s.b].every((p) => near.some(({ a, b }) => distPointToSegment(p, a, b) <= reach));
  const { before, total } = runOf(ctx, s);
  const chord = sub(s.b, s.a);
  const len = segmentLength(s);
  // A jamb keeps clear of a wall that meets the curve's end, as W_OPENING_AT_JUNCTION asks.
  charge(4 * ctx.wallSegs.length);
  const nib = Math.max(ctx.rules.minJunctionNibMm, s.thickness * ctx.rules.junctionNibThicknessRatio);
  let from = 0;
  let to = len;
  for (const j of junctionSpans(s, ctx.wallSegs)) {
    if (j.lo <= 0) from = Math.max(from, j.hi + nib);
    else to = Math.min(to, j.lo - nib);
  }
  // The grid rounds a width too, perhaps up.
  const step = ctx.ir.grid > 0 ? ctx.ir.grid * Math.ceil(50 / ctx.ir.grid) : 50;
  const snap = (v: number): number => onDecimals(snapToGrid(v, ctx.ir.grid));
  let bay = false;
  let blocked: BayPlace | undefined;
  for (const k of BAY_SAMPLES) {
    charge(near.length);
    const pct = fmt2(((before + k * len) / total) * 100);
    const on = arcPointAt(arc, (percentOf(total, Number(pct)) - before) / len);
    const at = openingOnLine({ x: snap(on.x), y: snap(on.y) }, s) ?? on;
    const hit = lineLineParams(at, sub(arc.center, at), s.a, chord);
    if (!hit || hit.s <= 0 || hit.u < 0 || hit.u > 1) continue;
    const mouth = { x: s.a.x + chord.x * hit.u, y: s.a.y + chord.y * hit.u };
    const past = sub(at, mouth);
    if (!near.some(({ a, b, out }) => distPointToSegment(mouth, a, b) <= reach && dot2(out, past) > 0)) continue;
    const depth = Math.hypot(past.x, past.y);
    bay ||= ends && depth > reach;
    const dir = { x: past.x / depth, y: past.y / depth };
    const behind = s.thickness / 2 + 1;
    if (firstFloor(at, dir, ctx.roomRects, 0, behind, own, charge).distance <= behind) continue;
    charge(ctx.wallSegs.length);
    const walled = ctx.wallSegs.some((g) => g !== s && distPointToWallSegment(mouth, g) <= g.thickness / 2);
    const sealed = walled && bay;
    if (sealed && s.thickness < 2 * tol) continue;
    const along = arcAngleOffset(arc, at) * arc.r;
    const widest = Math.max(0, Math.floor((2 * Math.min(along - from, to - along)) / step) * step);
    if (roomLitAt(ctx, at, Math.min(widest, COMMON_WINDOW_MM), s) !== r.id) continue;
    const words = [
      ...(pct === "50" ? [] : [`\`at ${pct}%\``]),
      ...(widest === 0
        ? ["close to a wall or to its end"]
        : widest < COMMON_WINDOW_MM
          ? [`up to ${fmt2(widest)} mm wide`]
          : []),
    ];
    const place = { k, sealed, text: words.length > 0 ? ` (${words.join(", ")})` : "" };
    if (!walled && widest > 0 && firstFloor(mouth, dir, ctx.roomRects, 0, depth, own, charge).distance > depth)
      return place;
    if (!blocked || (blocked.sealed && !sealed)) blocked = place;
  }
  return blocked ?? (bay ? null : undefined);
}

/**
 * Ids of the `exterior` walls along the room's own edge with no room on their far side,
 * sampled at ¼, ½ and ¾ of each ring edge and probed {@link OUTSIDE_PROBE_MM} outward (the
 * side the room's floor is not on): an exterior wall shared with an attached wing is not an
 * outside face. Each comes with the {@link BayPlace} text where a bay is all the wall offers, else `""`.
 */
function outsideWallsAlong(ctx: LintContext, r: RRoom): Map<string, string> {
  const box = ctx.roomRects.get(r.id)!;
  const ring = roomRing(box);
  const floors = [...ctx.roomRects.values()];
  const farthest = ctx.wallSegs.reduce((d, s) => Math.max(d, s.thickness + 1), OUTSIDE_PROBE_MM);
  const tol = ctx.rules.tolMm;
  const edges: RingEdge[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
    charge(2 * ring.length);
    const side = pointInRoomBox({ x: (a.x + b.x) / 2 + n.x, y: (a.y + b.y) / 2 + n.y }, box) ? -1 : 1;
    edges.push({ a, b, out: { x: side * n.x, y: side * n.y } });
  }
  charge(ctx.wallSegs.length);
  const outside = ctx.wallSegs.filter((s) => s.category === "exterior");
  const bays = new Map<WallSegment, BayPlace | null>();
  for (const s of outside) {
    const place = s.arc && bayPlace(ctx, r, edges, s);
    if (place !== undefined) bays.set(s, place);
  }
  // The walls whose bay has a place to name.
  const placed = new Set([...bays].flatMap(([s, place]) => (place && !place.sealed ? [s.wallId] : [])));
  const out = new Map<string, string>();
  for (const { a, b, out: n } of edges) {
    for (const t of [0.25, 0.5, 0.75]) {
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const probe = { x: p.x + n.x * OUTSIDE_PROBE_MM, y: p.y + n.y * OUTSIDE_PROBE_MM };
      if (floors.some((other) => pointInRoomBox(probe, other))) continue;
      let gap: number | undefined;
      charge(outside.length);
      for (const s of outside) {
        const bay = bays.get(s);
        if (out.has(s.wallId) || bay === null || bay?.sealed === false) continue;
        const distance = distPointToWallSegment(p, s);
        if (distance > openingReach({ at: p, host: s }, tol)) continue;
        // A perpendicular return near an endpoint cannot take this window, so it never hides the place on a bay.
        if ((distance > tol || placed.has(s.wallId)) && Math.abs(dot2(n, segmentDirAt(s, p))) > ALONG_SIN) continue;
        if (s.thickness >= 2 * tol && pastWallEnd(p, s, tol)) continue;
        // Check the whole crossing once per sample. The first floor may be
        // a shallow neighbour, or an attached wing beyond a thick wall.
        if (s.thickness > OUTSIDE_PROBE_MM) {
          gap ??= firstFloor(p, n, ctx.roomRects, 0, farthest, box).distance;
          if (gap <= distance + s.thickness / 2 + 1) continue;
        }
        out.set(s.wallId, bay?.text ?? "");
      }
    }
  }
  // A wall found above takes the window anywhere along the room: no place to give.
  const best = new Map<string, BayPlace>();
  for (const [s, place] of bays) {
    if (place === null || place.sealed || out.has(s.wallId)) continue;
    const had = best.get(s.wallId);
    if (!had || Math.abs(place.k - 0.5) < Math.abs(had.k - 0.5)) best.set(s.wallId, place);
  }
  for (const [id, { text }] of best) {
    // Include the authored-id lookup and its text in the hint.
    charge(ctx.ir.walls.length + id.length + 1);
    out.set(id, text);
  }
  return out;
}

/**
 * Does a window the analysis attributes to NO room stand on an arc wall edge whose chord ends
 * both lie on this room's perimeter? A window on an arc host is on no room's straight edge, and
 * where the shape cannot attribute it either ({@link arcWindowRoom}: no floor behind either
 * face, and no bay opening into a room through the chord) `describe().windows[].room` reads
 * `null` for it even when it may light this room: whether the room has daylight is unknown,
 * and the rule says nothing (attribution unknown). A window the shape does attribute is read
 * by {@link roomHasWindow} instead.
 */
function arcWindowUnattributed(ctx: LintContext, r: RRoom): boolean {
  const box = ctx.roomRects.get(r.id)!;
  const tol = ctx.rules.tolMm;
  return ctx.windows.some(
    (w) =>
      w.host?.arc !== undefined &&
      windowRoomsOf(ctx).served.get(w)?.length === 0 &&
      ctx.wallSegs.some(
        (s) =>
          s.arc !== undefined &&
          distPointToWallSegment(w.at, s) <= tol &&
          pointOnRoomEdge(s.a, box, tol) &&
          pointOnRoomEdge(s.b, box, tol),
      ),
  );
}

/**
 * `W_HABITABLE_NO_WINDOW`: a room whose use is living, dining or kitchen with no window on any
 * of its walls. The window test is `W_BEDROOM_NO_WINDOW`'s ({@link roomHasWindow}, the fact
 * `describe().windows[].room` is built from), so lint and describe read one attribution. A
 * bedroom is that rule's report, never this one's: one code per room. A bath, WC, hall or any
 * other use is never asked, and a room with no classified use is skipped (declared to the
 * coverage report). A room bounded by an arc wall edge carrying a window the analysis gives to
 * no room is skipped too (attribution unknown; PS0.12, declared as `arc-window-unattributed`):
 * its bay may well light it. A room whose only habitable use is kitchen is judged only on a plan
 * that reads as a dwelling (PS2.18, {@link judgesAsDwelling}): on a café or an office it is
 * declared as `non-dwelling`, window or not. Living and dining rooms are judged on every plan.
 */
export const habitableNoWindow: LintRule = {
  name: "habitable-no-window",
  family: "daylight",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_HABITABLE_NO_WINDOW"],
  check(ctx: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    let baySteps = 0;
    for (const r of ctx.rooms) {
      const uses = roomUses(r);
      if (uses.size === 0) ctx.skip("no-uses", r);
      const kind = HABITABLE.find(([u]) => uses.has(u));
      if (kind === undefined || isBedroom(r)) continue;
      // PS2.18: a kitchen's daylight is a dwelling's need; an office kitchenette has no such duty.
      if (kind[0] === "kitchen" && !judgesAsDwelling(ctx)) {
        ctx.skip("non-dwelling", r);
        continue;
      }
      if (roomHasWindow(ctx, r) !== false) continue;
      if (arcWindowUnattributed(ctx, r)) {
        ctx.skip("arc-window-unattributed", r);
        continue;
      }
      // Share the extra bay readings across the storey. An incomplete
      // reading still warrants the warning, without naming a wall.
      const run = meterStorey(ctx.building.planSteps, baySteps, () => outsideWallsAlong(ctx, r));
      baySteps += run.spent;
      if (run.stop) ctx.skip(run.stop === "budget" ? "enclosure-budget" : run.stop, r);
      const along = run.stop ? new Map<string, string>() : run.value;
      // Only an authored id can be named back to the author; a generated one is not in the source.
      const named = [...along.keys()].filter((id) => ctx.ir.walls.find((w) => w.id === id)?._idAuthored === true);
      const where = run.stop
        ? "Check for an outside edge where this room can take a `window`."
        : along.size === 0
          ? `No \`exterior\` wall runs along an outside edge of this room (\`${r.id}\`): give it an outside wall to take a \`window\`, or accept that it is an inner room.`
          : named.length === 0
            ? `Add a \`window\` on the \`exterior\` wall that runs along this room's (\`${r.id}\`) outside edge.`
            : `Add a \`window\` on ${named.length === 1 ? "wall" : "one of walls"} ${named.map((w) => `\`${w}\`${along.get(w)}`).join(", ")}, which ${named.length === 1 ? "runs" : "run"} along this room's (\`${r.id}\`) outside edge.`;
      out.push({
        severity: "warning",
        code: "W_HABITABLE_NO_WINDOW",
        ...ctx.at(r),
        message: `${withArea(capFirst(ctx.nameOf(r, kind[1].toLowerCase())), `${fmt2(areaM2(r))} m²`)} has ${lackedWindow(ctx, r.id, "no window on any of its walls")}; a room people live in needs daylight.`,
        hints: [
          where,
          "A glass sliding door counts when it is written `door glazed_sliding` and leads outside, to a terrace, to a balcony or to a light well or courtyard; plain `sliding` is a solid panel. It does not count where another wall stands within 300 mm of it with an indoor room behind. A `roof_window` counts when it lies on one roof slope above this room and no room on a higher storey lies between. Accept the warning if a light in a flat roof lights the room.",
        ],
      });
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// W_ROOM_MISSING_DEFINING
// ---------------------------------------------------------------------------

const spoken = (category: string): string => category.replace(/_/g, " ");

/** The pieces whose footprint centre is on the room's floor, read off its shape. */
function heldIn(ctx: LintContext, r: RRoom): RFurniture[] {
  const rect = ctx.roomRects.get(r.id)!;
  return ctx.furniture.filter((f) => pointInRoomBox(pieceMid(f), rect));
}

/** Does one of `held` do an item's job (its own family, the one the catalogue says it serves, or a
 *  fitting its symbol draws into itself: `servedByPiece`)? */
function holdsOf(held: readonly RFurniture[]): (i: FurnishItem) => boolean {
  const families = new Set(held.flatMap(servedByPiece));
  return (i) => itemWords(i).some((w) => families.has(familyOf(w)));
}

/** Is `item` held in a room joined to `r` directly by a door or opening, that is not a kitchen
 *  (Approved Document G: a basin in a space giving direct access to the WC, not one used to
 *  prepare food)? */
function basinNextDoor(ctx: LintContext, r: RRoom, item: FurnishItem): boolean {
  // Past the budget any room could be the next one (`openRunsStop`), so none is said to lack it.
  if (ctx.openRunsStop) return true;
  for (const e of ctx.access().edges) {
    if (!e.between.includes(r.id)) continue;
    const other = ctx.rooms.find((x) => x.id === (e.between[0] === r.id ? e.between[1] : e.between[0]));
    if (other === undefined || other === r || roomUses(other).has("kitchen")) continue;
    if (holdsOf(heldIn(ctx, other))(item)) return true;
  }
  return false;
}

/**
 * What `W_ROOM_MISSING_DEFINING` reports of room `r` of `uses`, which holds `held` (at least one
 * piece): the defining items it lacks, by use, skipping the wet and kitchen uses `W_ROOM_NO_FIXTURE`
 * already reports; else (PS2.66) the basin a held WC brings with it, here or through a door (not
 * into a kitchen), asked only of a room with every defining piece, so a room already reported keeps
 * its message. Nothing reported: both empty. `W_LABEL_PIECE_MISSING` reads it to leave a piece to
 * this rule exactly when this rule reports it.
 */
function definingReport(
  ctx: LintContext,
  r: RRoom,
  uses: readonly UseKind[],
  held: readonly RFurniture[],
): { missing: { use: UseKind; items: FurnishItem[] }[]; wash: FurnishItem | undefined; washUse: UseKind | undefined } {
  const noFixture = lacksZoneFixture(ctx, r);
  const holds = holdsOf(held);
  const missing: { use: UseKind; items: FurnishItem[] }[] = [];
  for (const use of uses) {
    if (noFixture && (use === "bath" || use === "wc" || use === "kitchen")) continue;
    const items = definingItems(use).filter((i) => !holds(i) && !missing.some((m) => m.items.includes(i)));
    if (items.length > 0) missing.push({ use, items });
  }
  let wash: FurnishItem | undefined;
  let washUse: UseKind | undefined;
  if (missing.length === 0) {
    for (const use of uses) {
      const w = washItems(use);
      if (wash || !w || (noFixture && use === "bath") || !holds(w.held) || holds(w.needs)) continue;
      if (basinNextDoor(ctx, r, w.needs)) continue;
      wash = w.needs;
      washUse = use;
    }
  }
  return { missing, wash, washUse };
}

/** The items `W_ROOM_MISSING_DEFINING` says room `r` lacks, each with the use that asks for it: what
 *  {@link definingReport} reports of it, for the `furnish` stage to name beside its own list (RM9.933). */
export function definingLacks(ctx: LintContext, r: RRoom): { use: UseKind; item: FurnishItem }[] {
  const held = heldIn(ctx, r);
  if (held.length === 0) return [];
  const { missing, wash, washUse } = definingReport(ctx, r, [...roomUses(r)], held);
  if (wash) return [{ use: washUse!, item: wash }];
  return missing.flatMap(({ use, items }) => items.map((item) => ({ use, item })));
}

/**
 * `W_ROOM_MISSING_DEFINING`: a room that holds at least one piece of furniture (so the author
 * furnished it) but lacks a piece its use is defined by (`DEFINING`, `src/lint/defining.ts`). A
 * piece is in the room when its footprint centre is on the room's floor, read off the shape
 * ({@link pointInRoomBox}: the polygon when there is one), as `W_ROOM_NO_FIXTURE` reads it. A
 * held piece does the job of its own family and of the one the catalogue says it `serves`
 * (`double_bed` serves `bed`), the reading `finish` uses. An empty room is never reported, and
 * neither are the wet and kitchen uses of a room `W_ROOM_NO_FIXTURE` already reports. A room
 * with no classified use is skipped (declared to the coverage report). A bath that holds a WC
 * and no basin is reported too (`WASH_WITH`, PS2.66), unless a basin stands in a room joined to it
 * directly by a door or opening that is not a kitchen (Approved Document G's reading). No machine
 * fix: where a piece goes is the author's decision; the hint quotes statements checked together.
 */
export const roomMissingDefining: LintRule = {
  name: "room-missing-defining",
  family: "contents",
  layer: "validity",
  category: "pedantic",
  stage: "fixtures",
  codes: ["W_ROOM_MISSING_DEFINING"],
  check(ctx: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    for (const r of ctx.rooms) {
      const uses = [...roomUses(r)];
      if (uses.length === 0) {
        ctx.skip("no-uses", r);
        continue;
      }
      const held = heldIn(ctx, r);
      if (held.length === 0) continue;
      const { missing, wash, washUse } = definingReport(ctx, r, uses, held);
      if (missing.length === 0 && wash === undefined) continue;
      const items = wash ? [wash] : missing.flatMap((m) => m.items);
      const pieces = [...new Set(held.map((f) => spoken(f.category)))].join(", ");
      const lackList = items.map((i) => `no ${itemWords(i).map(spoken).join(" or ")}`);
      // "no A, no B and no C", as `W_WET_ROOM_DOOR` lists rooms, never "no A and no B and no C".
      const lacks =
        lackList.length <= 1
          ? (lackList[0] ?? "")
          : `${lackList.slice(0, -1).join(", ")} and ${lackList[lackList.length - 1]}`;
      const nouns = missing.map((m) => `a ${useNoun(m.use)}`).join(" and ");
      const said = wash
        ? `${lacks}: a room with a WC needs one to wash hands at, in the room or in one a door joins it to (not a kitchen)`
        : `${lacks}: ${items.length === 1 ? "the piece that makes" : "the pieces that make"} it ${nouns}`;
      const paste = withClearances(ctx, r, items, pasteSet(ctx, r, items));
      const add =
        "stmts" in paste
          ? `Add ${paste.stmts.length === 1 ? "it" : "them"} (nothing to import), e.g. ${paste.stmts.map((s) => `\`${s}\``).join(" and ")}.`
          : `Add \`furniture ${paste.item.category} in ${r.id} …\`${paste.footprint ? ` (${fmt2(paste.footprint.along)} along a wall, ${fmt2(paste.footprint.depth)} deep)` : ""}; ${pasteFailureWhy(ctx, paste.failure, paste.item.category)}.`;
      out.push({
        severity: "warning",
        code: "W_ROOM_MISSING_DEFINING",
        ...ctx.at(r),
        message: `${capFirst(ctx.nameOf(r))} is furnished (${pieces}) but has ${said}.`,
        hints: [
          add,
          `If \`${r.id}\` is not ${wash ? `a ${useNoun(washUse!)}` : nouns}, say what it is with \`uses …\`: a room's use is read from its \`uses\`, or from its label when it has none.`,
        ],
      });
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// W_LABEL_PIECE_MISSING
// ---------------------------------------------------------------------------

/** A text's lower-case words: its `normalizeLabel` form, split at anything not a letter or a digit
 *  ("Piano, Desk and TV" is four words and an "and"). */
const wordsOf = (s: string): string[] =>
  normalizeLabel(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Does the word run `a` stand, word for word and in order, inside the run `b`? */
function runIn(a: readonly string[], b: readonly string[]): boolean {
  for (let i = 0; i + a.length <= b.length; i++) if (a.every((w, k) => b[i + k] === w)) return true;
  return false;
}

/**
 * The catalogue words a label uses to name the ROOM, not a piece in it: each whose words stand
 * inside a word of the use vocabularies (`USE_VOCABULARY`, `FALLBACK_USE_VOCABULARY`,
 * `src/vocabulary.ts`), which read a room's use from its label. "Bed 2" is a bedroom and "Shower"
 * a shower room, "Pantry" and "Wardrobe" are stores, "Plant" and "Boiler" a utility room and "Car
 * port" a garage. Derived from those tables, never listed here: a word added to them is excluded
 * with it. `W_LABEL_PIECE_MISSING` never reads them (kept by ruling RM-D35a).
 */
export const ROOM_NAMING_PIECES: readonly string[] = /* @__PURE__ */ (() => {
  const room = [...Object.values(USE_VOCABULARY), ...Object.values(FALLBACK_USE_VOCABULARY)].flatMap(
    (v: { canonical: readonly string[]; aliases: readonly string[] }) => [...v.canonical, ...v.aliases].map(wordsOf),
  );
  return CATALOG_CATEGORIES.filter((c) => room.some((w) => runIn(wordsOf(c), w)));
})();

/** Every catalogue word a label can name a piece by, as its run of words, the longest runs first
 *  (a stable sort, so catalogue order among runs of one length): not a {@link ROOM_NAMING_PIECES}
 *  word, and not a word of a family the catalogue marks a `place` (a pool, a tree, a rock, a
 *  gazebo: ruling RM-D35a), which a label names as where the room is, not as a piece it holds. */
const PIECE_WORDS: readonly (readonly [string, string[]])[] = /* @__PURE__ */ CATALOG_CATEGORIES.filter(
  (c) => !ROOM_NAMING_PIECES.includes(c) && fixtureSpec(familyOf(c))?.place !== true,
)
  .map((c) => [c, wordsOf(c)] as [string, string[]])
  .sort((a, b) => b[1].length - a[1].length);

/**
 * The words that take a piece OUT of a label (ruling RM-D35a): a label also says what a room does
 * not hold, held once, or will hold later ("Bedroom (no TV)", "Lounge without Piano", "Store
 * (ex-Piano Room)", "Study (future Piano)", "Bedroom (TV-free)", "Lounge (TV removed)"). A short
 * closed list of English grammar, not vocabulary: the determiner, preposition and prefixes of absence
 * and time that stand BEFORE a noun, and the two words that say it AFTER the noun. A piece next to
 * one is never read, so the warning cannot claim a piece the label says is not there.
 */
const NOT_BEFORE: ReadonlySet<string> = new Set(["no", "without", "ex", "future"]);
const NOT_AFTER: ReadonlySet<string> = new Set(["free", "removed"]);

/**
 * Catalogue words that, right before one of the head nouns listed for each, say what the room is FOR, not
 * what it holds (card RM1.2i): painting is done in a "Painting Studio", a "Spa Suite" is the spa, a "Buffet
 * Area" is where the meal is served. Closed pairs, read only in the singular. Before any other head the word
 * is the piece, as ruling RM-D35a reads it: a "Spa Deck" holds a spa and a "Buffet Nook" a buffet.
 */
const PURPOSE_BEFORE_HEAD: ReadonlyMap<string, readonly string[]> = new Map([
  ["painting", ["studio", "room"]],
  ["spa", ["suite"]],
  ["buffet", ["area"]],
]);

/** Runs of words that name something else than the piece one of them names, read by neither form: table
 *  tennis is a game, not a table ("Table Tennis Room"; card RM1.2i). "Table Tennis Table" still names one. */
const NOT_A_PIECE: readonly (readonly string[])[] = [["table", "tennis"]];

/** One label word against one catalogue word: the same, or, for the run's last word, its regular
 *  plural ("Lockers", "Benches"). */
const sameWord = (said: string | undefined, w: string, last: boolean): boolean =>
  said === w || (last && (said === `${w}s` || (/(s|x|z|ch|sh)$/.test(w) && said === `${w}es`)));

/** A label word: lower case, and as the label writes it. */
interface Said {
  readonly low: string;
  readonly text: string;
}
const saidOf = (s: string): Said[] =>
  s
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((text) => ({ low: text.toLowerCase(), text }));

/** A piece a label names: its catalogue word, and the label's own words for it. */
export interface NamedPiece {
  readonly word: string;
  readonly said: string;
}

/** Without trailing numbers ("Nook 2" has the head "Nook"). */
function unnumbered(words: readonly Said[]): Said[] {
  let n = words.length;
  while (n > 0 && /^\p{N}+$/u.test(words[n - 1]!.low)) n--;
  return words.slice(0, n);
}

/**
 * The catalogue words a room label names as pieces the room holds, in the label's order, one per
 * family: whole words only, never a part of one ("Bedroom" names no bed, "Bathroom" no bath), in
 * any case. A word run of several words ("coffee table") matches only as consecutive words, and at
 * each place the longest run wins ("Dining Table" is a dining table, not a table).
 *
 * Three readings give a word to the ROOM, not to a piece in it, and are never read:
 * {@link ROOM_NAMING_PIECES}, a word of a `place` family (`src/fixtures-catalog.ts`: "Palm Court",
 * "Rock Garden"), and the label's head noun. An English head noun comes last (as `namesOpenAir`
 * reads a label, `src/vocabulary.ts`): "Desk Nook" is a nook, so its desk is a piece it holds, but
 * "Pavilion", "Desk 2" and a café's "Serving Counter" name the room itself, as the thing it is or
 * the place round it. A number after the head ("Nook 2") is not one.
 *
 * Ruling RM-D35a reads more forms. A modifier run joined by `and` or `&` is read word by word
 * ("Piano and Desk Room", "Piano & Desk Room": every word before the head). A label of names written
 * `a / b` has a head in each name ("Counter / servery" names two rooms), unless the last name has
 * words before its head: then the names before it share that head ("Washer / Dryer Closet" is a
 * closet for both). The words after `with` and inside parentheses are lists of pieces ("Lounge with
 * Piano", "Utility (Washer)", "Room with Desk and TV"): each noun phrase of the list (split at
 * `and`, `or`, `with`, `&`, a comma) names the piece its LAST word ends, so "Room with Swing Door"
 * and "Lounge with Picture Window" name a door and a window, not a swing or a picture. A word next
 * to a negation ({@link NOT_BEFORE}, {@link NOT_AFTER}) is never read: "Bedroom (no TV)",
 * "Kitchen (with Fridge, no Island)" names a fridge and no island.
 *
 * Two closed lists take out words with a second sense (card RM1.2i): {@link PURPOSE_BEFORE_HEAD}
 * ("Painting Studio") and {@link NOT_A_PIECE} ("Table Tennis Room").
 */
export function labelPieceWords(label: string): NamedPiece[] {
  const out: NamedPiece[] = [];
  // `end`: a run must end before that word (a name's head), or, `atEnd`, end exactly at it (the
  // last word of a list's noun phrase).
  const read = (words: readonly Said[], end: number, atEnd: boolean): void => {
    for (let i = 0; i < end; ) {
      const other = NOT_A_PIECE.find((run) => run.every((w, k) => words[i + k]?.low === w));
      if (other) {
        i += other.length;
        continue;
      }
      const hit = PIECE_WORDS.find(([, run]) =>
        run.every((w, k) => sameWord(words[i + k]?.low, w, k === run.length - 1)),
      );
      const n = hit?.[1].length ?? 1;
      const negated = NOT_BEFORE.has(words[i - 1]?.low ?? "") || NOT_AFTER.has(words[i + n]?.low ?? "");
      // Before the head itself: the name's last word, straight after this one.
      const purpose =
        !atEnd && i + 2 === words.length && PURPOSE_BEFORE_HEAD.get(words[i]!.low)?.includes(words[i + 1]!.low);
      if (
        hit &&
        (atEnd ? i + n === end : i + n <= end) &&
        !negated &&
        !purpose &&
        !out.some((p) => familyOf(p.word) === familyOf(hit[0]))
      )
        out.push({
          word: hit[0],
          said: words
            .slice(i, i + n)
            .map((w) => w.text)
            .join(" "),
        });
      i += n;
    }
  };
  const lists: string[] = [];
  const outside = label.replace(/\(([^()]*)\)/g, (_, inner: string) => {
    lists.push(inner);
    return " ";
  });
  // `with` as a whole word (no lookbehind: the core runs in browsers that have none).
  const [name = "", ...afterWith] = outside.split(/(?:^|[^\p{L}\p{N}])with(?=[^\p{L}\p{N}]|$)/iu);
  const names = name.split("/").map((n) => unnumbered(saidOf(n)));
  const shared = (names[names.length - 1]?.length ?? 0) >= 2;
  for (let k = 0; k < names.length; k++) {
    const words = names[k]!;
    read(words, shared && k < names.length - 1 ? words.length : words.length - 1, false);
  }
  for (const list of [...afterWith, ...lists])
    for (const phrase of list.split(/[,;&+/]|(?:^|[^\p{L}\p{N}])(?:and|or|with)(?=[^\p{L}\p{N}]|$)/iu)) {
      const words = unnumbered(saidOf(phrase));
      read(words, words.length, true);
    }
  return out;
}

/** {@link labelPieceWords}, the catalogue words only. */
export const labelPieces = (label: string): string[] => labelPieceWords(label).map((p) => p.word);

/** A label's words for a piece as a message says them: a word written in title case is lower-cased
 *  ("Desk" is a desk), any other spelling is the label's own ("TV", "iMac"). */
const asSaid = (said: string): string =>
  said
    .split(" ")
    .map((w) => (/^\p{Lu}\p{Ll}*$/u.test(w) ? w.toLowerCase() : w))
    .join(" ");

/**
 * Do the pieces `held` stand for the piece the catalogue word `word` names (the word the label said,
 * its plural folded): one of them is of its family or does its job (its own family, or the one the
 * catalogue says it `serves`, as `W_ROOM_MISSING_DEFINING` reads a held piece), or is a more
 * specific piece named after that word? Only the held piece's OWN word is read, never its family's
 * aliases, and only the label's word, never its family's: a held compound longer than the word
 * counts when it begins with it, a piece made for it ("TV" is held by a `tv_unit`, "Bike" by a
 * `bike_rack`), or, when the word is its family's own name, when it ends with it, a kind of it
 * ("Table" by a `dining_table`, "Chair" by an `office_chair`). An alias names its family's piece, so
 * a compound ending in one is not a kind of it: a "Tub Bath" is not held by a `hot_tub`.
 */
function standsFor(held: readonly string[], word: string): boolean {
  const family = familyOf(word);
  if (held.flatMap(servedBy).includes(family)) return true;
  const said = wordsOf(word);
  const at = (run: readonly string[], from: number): boolean => said.every((w, k) => run[from + k] === w);
  return held
    .map(wordsOf)
    .some((run) => run.length > said.length && (at(run, 0) || (word === family && at(run, run.length - said.length))));
}

/** The furniture category a pasted statement places (`furniture <category> …`). */
const pastedCategory = (stmt: string): string => /^furniture (\S+)/.exec(stmt)?.[1] ?? "";

/**
 * `W_LABEL_PIECE_MISSING` (product roadmap RM1.2c, rulings RM-D35 and RM-D35a): a room whose label
 * names a catalogued piece ({@link labelPieceWords}) that no piece in the room stands for
 * ({@link standsFor}). A piece is in the room when its footprint centre is on the room's floor,
 * read off the room's shape ({@link heldIn}), on the room's own storey. A room with no label is
 * not read: an id is a handle, not a claim.
 *
 * One warning for one missing piece: a piece is left to `W_ROOM_MISSING_DEFINING` when that rule
 * reports it ({@link definingReport}: none of its item's words is held, so a "Tub Bath" with a
 * shower and no tub is this rule's), and to `W_ROOM_NO_FIXTURE` when that rule reports the room
 * and its hint already places the piece ({@link noFixturePaste}), or names it, when no set fits.
 *
 * The hint quotes checked statements that place the pieces, as `W_ROOM_MISSING_DEFINING`'s does.
 * In a room that holds no furniture, or one `W_ROOM_NO_FIXTURE` reports, the set also places the
 * room's defining pieces the named ones do not stand for: a pasted desk alone would leave a
 * "Desk Bedroom" furnished and bedless, which `W_ROOM_MISSING_DEFINING` would then report.
 */
export const labelPieceMissing: LintRule = {
  name: "label-piece-missing",
  family: "contents",
  layer: "validity",
  category: "pedantic",
  stage: "fixtures",
  codes: ["W_LABEL_PIECE_MISSING"],
  check(ctx: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    for (const r of ctx.rooms) {
      if (!r.label) continue;
      const named = labelPieceWords(r.label);
      if (named.length === 0) continue;
      const held = heldIn(ctx, r);
      const has = held.map((f) => f.category);
      const uses = [...roomUses(r)];
      const report = held.length > 0 && uses.length > 0 ? definingReport(ctx, r, uses, held) : null;
      const reported = report
        ? (report.wash ? [report.wash] : report.missing.flatMap((m) => m.items)).flatMap(itemWords)
        : [];
      const noFixture = lacksZoneFixture(ctx, r);
      const fixtureHint = noFixture ? noFixturePaste(ctx, r) : null;
      const offered =
        fixtureHint === null
          ? []
          : "stmts" in fixtureHint
            ? fixtureHint.stmts.map(pastedCategory)
            : roomDefiningItems(r).flatMap(itemWords);
      const lack = named.filter(
        (p) => !standsFor(has, p.word) && !standsFor(reported, p.word) && !standsFor(offered, p.word),
      );
      if (lack.length === 0) continue;
      const nos = lack.map((p) => `no ${asSaid(p.said)}`);
      const one = lack.length === 1;
      // Each piece as the furnish table writes it (its sizes), else as the catalogue does; the ones
      // with no footprint to try are named, not placed: their size is the author's to give. Never
      // the words the table tries in its place: a "Tub" is pasted as a bathtub, never a shower.
      const items = lack.map((p): FurnishItem => {
        const row = Object.values(FURNISH_TABLE)
          .flat()
          .find((i) => i?.category === familyOf(p.word));
        return row
          ? { category: row.category, required: true, place: row.place, ...(row.sizes ? { sizes: row.sizes } : {}) }
          : { category: p.word, required: true, place: "wall" };
      });
      const sized = items.filter((i) => (i.sizes?.length ?? 0) > 0 || defaultFootprint(i.category) !== null);
      const unsized = items
        .filter((i) => !sized.includes(i))
        .map((i) => `\`furniture ${i.category} at (x,y) size … in ${r.id}\``);
      // The room's defining pieces the set brings with it (an empty room, or one with no fixture).
      const brings =
        held.length === 0 || noFixture
          ? roomDefiningItems(r).filter(
              (i) =>
                !itemWords(i).some((w) => standsFor(has, w)) &&
                !itemWords(i).some((w) => sized.some((s) => standsFor([s.category], w))),
            )
          : [];
      const set = [...sized, ...brings];
      const paste = sized.length > 0 ? pasteSet(ctx, r, set) : null;
      const nouns = uses
        .filter((u) => definingItems(u).some((i) => brings.includes(i)))
        .map((u) => `a ${useNoun(u)}`)
        .join(" and ");
      const withBrought =
        brings.length === 0
          ? ""
          : `, with the ${brings.map((i) => spoken(i.category)).join(" and ")} that ${brings.length === 1 ? "makes" : "make"} it ${nouns}`;
      const hints =
        paste === null
          ? []
          : "stmts" in paste
            ? [
                `Add ${sized.length === 1 ? "it" : "them"}${withBrought} (nothing to import), e.g. ${paste.stmts.map((s) => `\`${s}\``).join(" and ")}.`,
              ]
            : [
                `Add \`furniture ${paste.item.category} in ${r.id} …\`; ${pasteFailureWhy(ctx, paste.failure, paste.item.category)}.`,
              ];
      if (unsized.length > 0)
        hints.push(
          `Add ${unsized.join(" and ")}: the catalogue gives ${unsized.length === 1 ? "it" : "them"} no default size.`,
        );
      out.push({
        severity: "warning",
        code: "W_LABEL_PIECE_MISSING",
        ...ctx.at(r),
        message: `${capFirst(ctx.nameOf(r, "room"))} holds ${one ? nos[0] : `${nos.slice(0, -1).join(", ")} and ${nos[nos.length - 1]}`}, though its label names ${one ? "one" : "them"}.`,
        hints: [
          ...hints,
          `If \`${r.id}\` is not meant to hold ${one ? "one" : "them"}, change its label, which says it does.`,
        ],
      });
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// W_TABLE_NO_SEAT
// ---------------------------------------------------------------------------

/**
 * The tables this rule reads: the catalogue's words that do a dining table's job (`serves:
 * "dining_table"`, `src/fixtures-catalog.ts`), today the bare `table`. Derived, never typed. The
 * `dining_table` itself is not one of them: its symbol draws its chairs inside its own footprint
 * (`drawDiningTable`, `src/elements/glyphs-living.ts`), so it is never a table without a seat. A
 * `coffee_table`, `side_table`, `desk` or `meeting_table` serves no dining table, so none is read.
 */
const DINING_TABLE_WORDS: ReadonlySet<string> = /* @__PURE__ */ new Set(
  CATALOG_CATEGORIES.filter((c) => fixtureSpec(c)?.serves === "dining_table"),
);

/**
 * The seats a table is sat at, by family: the chairs `W_SEAT_FACING_AWAY` judges ({@link SEATS}),
 * and the two seats it leaves unjudged because neither has one front to turn to a table, a `stool`
 * (`barstool`; its symbol is symmetric) and a `bench`. A sofa, an armchair and the like are lounge
 * seats, set around a coffee table: a table with only a sofa in its room still has nowhere to eat.
 */
const TABLE_SEATS: ReadonlySet<string> = /* @__PURE__ */ new Set([...SEATS, "stool", "bench"]);

/**
 * A `table`'s label that says it IS a dining table: one of these whole words, in any case, and the
 * table is read whatever else the label says ("Dining island", "TV dinner table", "Coffee & dining
 * table").
 */
const TABLE_LABEL_DINING: ReadonlySet<string> = /* @__PURE__ */ new Set([
  "dining",
  "dinner",
  "dine",
  "eat",
  "breakfast",
]);

/**
 * A `table`'s label that names another piece, read only when no dining word is in it: one of these
 * whole words, in any case ("Kitchen island", "Bedside"), or one of the two-word phrases below. "side"
 * or "tv" alone never names a piece ("Table - garden side", "Sideboard", "side-board" are read). Its size
 * is not read: a small table may still be a dining table.
 */
const TABLE_LABEL_OTHER_PIECE: ReadonlySet<string> = /* @__PURE__ */ new Set([
  "desk",
  "island",
  "nightstand",
  "bedside",
  "dressing",
  "console",
  "coffee",
]);
const TABLE_LABEL_OTHER_PHRASES: readonly (readonly [string, string])[] = [
  ["side", "table"],
  ["end", "table"],
  ["tv", "table"],
  ["tv", "stand"],
];

/** Is a table read as a dining table by its label ({@link TABLE_LABEL_DINING}, {@link TABLE_LABEL_OTHER_PIECE})? */
function labelReadsAsDiningTable(label: string | undefined): boolean {
  if (!label) return true;
  const words = label
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "");
  if (words.some((w) => TABLE_LABEL_DINING.has(w))) return true;
  if (words.some((w) => TABLE_LABEL_OTHER_PIECE.has(w))) return false;
  for (let i = 0; i + 1 < words.length; i++)
    if (TABLE_LABEL_OTHER_PHRASES.some(([x, y]) => words[i] === x && words[i + 1] === y)) return false;
  return true;
}

/** The day uses of {@link HABITABLE} a table's room is judged by: living, dining, kitchen. */
const TABLE_DAY_USES: readonly UseKind[] = HABITABLE.map(([u]) => u);

/**
 * `W_TABLE_NO_SEAT` (product roadmap RM9.6, coverage class CV13; plan-soundness PS2.31): a dining
 * table ({@link DINING_TABLE_WORDS}, read by its label as {@link labelReadsAsDiningTable} says) in a
 * room of a home with a day use (living, dining or kitchen, {@link TABLE_DAY_USES}; a studio's
 * `uses living bedroom` is judged, a bedroom-only room never is) whose floor holds no seat
 * ({@link TABLE_SEATS}). A piece is in a room when its footprint centre is on the room's floor, read
 * off the room's shape ({@link heldIn}), on its own storey; a seat in any room that holds the table
 * seats it, and a table in no room is not read. A room with no classified use that holds a table the
 * rule does not report is declared once (`no-uses`), and a plan that reads as non-residential is not
 * judged (`non-dwelling`, {@link judgesAsDwelling}): coverage class CV23 leaves a café's or a
 * classroom's furnishing out of lint. No distance: the version that asks whether a seat is within
 * reach of the table waits for `seatTableReachMm` to have a read source (it is a `convention`
 * today, `src/lint/provenance.ts`). One warning per table, at the table. No machine fix: where a
 * chair goes is the author's decision.
 *
 * Work: one pass per room reads its uses, its pieces (rooms × pieces centre tests, charged to
 * `ctx.work.tableSeatTests`) and whether one of them is a seat, and files each read table under the
 * rooms that hold it; each table then reads only its own rooms. Nothing is per (table, room).
 */
export const tableNoSeat: LintRule = {
  name: "table-no-seat",
  family: "contents",
  layer: "validity",
  category: "pedantic",
  stage: "fixtures",
  codes: ["W_TABLE_NO_SEAT"],
  check(ctx: LintContext): Diagnostic[] {
    const tables = ctx.furniture.filter((f) => DINING_TABLE_WORDS.has(f.category) && labelReadsAsDiningTable(f.label));
    if (tables.length === 0) return [];
    // CV23: lint judges a home's furnishing; a café's, a classroom's or a workshop's tables are not.
    if (!judgesAsDwelling(ctx)) {
      ctx.skip("non-dwelling");
      return [];
    }
    const read = new Set(tables);
    // Once per room: its uses, whether one of its pieces is a seat, and the read tables on its floor.
    interface Home {
      r: RRoom;
      seated: boolean;
      dayUse: boolean;
      noUses: boolean;
    }
    const homesOf = new Map<RFurniture, Home[]>();
    for (const r of ctx.rooms) {
      ctx.work.tableSeatTests += ctx.furniture.length;
      const held = heldIn(ctx, r);
      const uses = roomUses(r);
      const home: Home = {
        r,
        seated: held.some((f) => TABLE_SEATS.has(canonicalFixture(f.category) ?? "")),
        dayUse: TABLE_DAY_USES.some((u) => uses.has(u)),
        noUses: uses.size === 0,
      };
      for (const f of held) {
        if (!read.has(f)) continue;
        const list = homesOf.get(f);
        if (list) list.push(home);
        else homesOf.set(f, [home]);
      }
    }
    const out: Diagnostic[] = [];
    const declared = new Set<RRoom>();
    for (const t of tables) {
      // Every room whose floor holds the table: a seat in any of them seats it, so two rooms drawn
      // over one floor neither report it twice nor miss the other's chair.
      const homes = homesOf.get(t) ?? [];
      if (homes.some((h) => h.seated)) continue;
      // A table is a dining table where a home eats: a room with a day use, a studio's included;
      // a bedroom-only room, a study or a workshop is not read.
      const r = homes.find((h) => h.dayUse)?.r;
      if (r === undefined) {
        // Not reported: a room with no classified use is declared, once, not guessed at.
        for (const h of homes)
          if (h.noUses && !declared.has(h.r)) {
            declared.add(h.r);
            ctx.skip("no-uses", h.r);
          }
        continue;
      }
      const theTable = t.label ? `the ${spoken(t.category)} "${pieceName(t)}"` : an(spoken(t.category));
      // An auto id is never quoted: naming the table renumbers nothing, quoting `table_6` would
      // break the moment an earlier piece is named (ADR 0029 §6).
      const which =
        t._idAuthored === true ? `"${t.id}"` : `the ${spoken(t.category)}${t.label ? ` "${pieceName(t)}"` : ""}`;
      const inRoom = r._idAuthored === true ? ` in ${r.id}` : "";
      out.push({
        severity: "warning",
        code: "W_TABLE_NO_SEAT",
        ...ctx.at(t),
        message: `${capFirst(theTable)} stands in ${ctx.nameOf(r)}, which holds no seat lint counts for a table (a chair, stool or bench).`,
        hints: [
          `Add a chair at ${which}, its front toward the table (\`furniture chair …${inRoom}\`), or draw ${which} as a \`dining_table\`, whose symbol includes its chairs (its size is then the table and the chairs together).`,
        ],
      });
    }
    return out;
  },
};
