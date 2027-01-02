/**
 * Resolution groups and the per-element bookkeeping around them: the expanded stream partitioned
 * by `place` frame (one group per instance, the root last), an instance's view of its
 * descendants, the pre-charge for wall-deriving statements, id assignment, the placement marker,
 * demolition (`status demolish`) and opening registration.
 *
 * Invariant: an instance sees its descendants and never its parent or siblings (ADR 0016 §3), and
 * an opening finds its wall by id, never by coordinates. The step meter pays for the wall
 * index and segment lists when a door reaches a joint. {@link chargeDerivedElements} charges the element budget
 * (`MAX_ELEMENTS`, `E_ELEMENT_LIMIT`), before anything is derived.
 */

import { an } from "../article.js";
import type { Reveal } from "../elements/reveal.js";
import type { AstElement, DoorNode, FurnitureNode, OpeningNode, WindowNode } from "../ast.js";
import { noteDoorway } from "../wall-clauses.js";
import type { Frame } from "../frame.js";
import { composeFrame, makeTransformCtx, nsId, type TransformRefusal } from "../frame.js";
import type { Diagnostic, Span } from "../diagnostics.js";
import type { Registry } from "../registry.js";
import type { WallSegment } from "../geometry.js";
import type { Standing } from "../host-spot.js";
import { distPointToWallSegment, onWallReach, segmentsOfWall } from "../geometry.js";
import { bindDoorRun, ON_LINE_MM, openingOnLine, standingPoint } from "../geometry/band.js";
import type { RColumn, RWall, RRoom, RDoor, RWindow, ROpening, ResolvedElement, ResolvedPlan } from "./types.js";
import type { Entry, ElementBudget } from "./expand.js";
import { MAX_ELEMENTS, stampProvenance } from "./expand.js";
import { hasColumnBox } from "../plugin-shape.js";
import { carryPrefix, isPluginElement, thawed, yieldedWalls } from "./side-tables.js";
import { chargeSteps, elementFrames } from "../expr.js";
import { pushAll } from "../many.js";
import { cutHeights } from "../opening-floor.js";
import { demolishedWallPhrase } from "../wall-phrase.js";
import { idSpanOf, type IdDecl } from "../id-spans.js";

/** One resolution group: the entries of a single coordinate frame. */
export interface ResolveGroup {
  /** The instance frame, or absent for the root plan. */
  frame?: Frame;
  entries: Entry[];
  /** Only for opening references. A unique entry acquires its resolved cut
   * during the normal passes. Null marks a repeated or derived name. */
  jambs?: Map<string, Entry | null>;
}

/** What resolving one instance group produced, held until the groups are committed. */
export interface PlacedGroup {
  /** Every diagnostic the group raised, in the order it raised them. */
  diagnostics: Diagnostic[];
  /** Each entry's element in the instance's LOCAL frame, parallel to the group's entries;
   *  `undefined` where a plugin's result was refused at resolve (`E_PLUGIN_SHAPE`). */
  local: (ResolvedElement | undefined)[];
  /** The elements carried into plan coordinates, in entry order (dropped ones absent). */
  carried: ResolvedElement[];
  /** The stand-ins of the rooms whose plugin result was refused, in the instance's local frame
   *  ({@link refusedRoom}): they are carried by id alone. */
  refusedRooms: RRoom[];
}

/**
 * What the rest of the plan sees of a room whose plugin result was refused (`E_PLUGIN_SHAPE`,
 * RM9.311): a room of that id with no position, so a statement naming it follows its report instead
 * of calling it unknown. It is never an element of the plan, and has no shape to read or carry.
 */
export function refusedRoom(
  id: string,
  of: { span?: Span },
  /** Joined when `of` is in it: a stand-in carried on goes for the same reason. */
  roomsOfRefusal: WeakSet<object>,
  instance?: string,
): RRoom {
  const { span } = of;
  const gone: RRoom = {
    kind: "room",
    id,
    at: { x: 0, y: 0 },
    size: { w: 0, h: 0 },
    _unplaced: true,
    _errorValue: true,
    ...(span ? { span } : {}),
    ...(instance !== undefined ? { _instance: instance } : {}),
  };
  if (roomsOfRefusal.has(of)) roomsOfRefusal.add(gone);
  return gone;
}

/** How many `place`s enclose this instance's own (0 for a top-level instance). */
function frameDepth(f: Frame): number {
  let n = 0;
  for (let p = f.parent; p; p = p.parent) n++;
  return n;
}

/**
 * The instance groups in resolution order: deepest first, ties in the original order. Every
 * descendant of an instance is strictly deeper, so it resolves before the instance does.
 */
export function deepestFirst(groups: readonly ResolveGroup[]): ResolveGroup[] {
  return groups
    .flatMap((grp, i) => (grp.frame ? [{ grp, i, depth: frameDepth(grp.frame) }] : []))
    .sort((x, y) => y.depth - x.depth || x.i - y.i)
    .map((x) => x.grp);
}

/**
 * The frame that carries descendant `d`'s local coordinates into `ancestor`'s: the authored
 * `place` frames between them, composed outermost first, with ids named relative to the
 * ancestor (`g.c2.main` is `c2.main` in `g`). That is the frame `d` would have if the
 * ancestor's body were compiled as the plan, by the same frame arithmetic. It is NOT the
 * frame `d`'s elements reach the plan by: a host found on this view is carried on by the
 * ancestor's frame, `tp(A, tp(rel, p))`, while `d`'s own wall goes through the composed
 * frame, `tp(A∘rel, p)` — equal for integers, not always for floats (grid 0). Which is why
 * `registerOpenings` matches a host to its wall by id, never by coordinates.
 * `undefined` when `d` is not a descendant of `ancestor`. Walking the chain per
 * (group, descendant) pair is quadratic in the nesting, which place depth keeps small.
 */
export function relativeFrame(ancestor: Frame, d: Frame): Frame | undefined {
  const chain: Frame[] = [];
  let f: Frame | undefined = d;
  for (; f && f !== ancestor; f = f.parent) chain.push(f);
  if (!f || chain.length === 0) return undefined;
  const localOf = (x: Frame): Frame => x.local ?? x;
  let rel = localOf(chain[chain.length - 1]!);
  for (let i = chain.length - 2; i >= 0; i--) rel = composeFrame(rel, localOf(chain[i]!));
  return { ...rel, prefix: d.prefix.slice(ancestor.prefix.length + 1) };
}

/**
 * The walls and rooms instance group `grp` can reach before its own: every descendant
 * instance's, carried into `grp`'s local frame by {@link relativeFrame}, in the original
 * group order — the order the plan-wide arrays hold instances in. Siblings and ancestors are
 * not descendants, so they never appear (a component cannot reach out of itself).
 */
export function descendantView(
  grp: ResolveGroup,
  groups: readonly ResolveGroup[],
  placed: ReadonlyMap<ResolveGroup, PlacedGroup>,
  registry: Registry,
  carry: (f: Frame, el: ResolvedElement, e: Entry) => ResolvedElement | TransformRefusal,
  /** The rooms that went only for a refused plugin result: their carried copies join it. */
  roomsOfRefusal: WeakSet<RRoom>,
): { walls: RWall[]; rooms: RRoom[]; refusedWalls: string[] } {
  const walls: RWall[] = [];
  const rooms: RRoom[] = [];
  const refusedWalls: string[] = [];
  for (const d of groups) {
    const done = placed.get(d);
    if (!d.frame || !done) continue;
    const rel = relativeFrame(grp.frame!, d.frame);
    if (!rel) continue;
    const derived: RWall[] = [];
    for (const [i, local] of done.local.entries()) {
      // Refused at resolve (`E_PLUGIN_SHAPE`): the descendant's own pass reported it.
      if (local === undefined) continue;
      const def = registry.byKind.get(local.kind);
      if (local.kind !== "wall" && local.kind !== "room" && !def?.yieldsWalls) continue;
      const v = carry(rel, local, d.entries[i]!);
      // A plugin can refuse this relative frame after accepting the plan frame.
      // Preserve the name for references here and in every enclosing group.
      if (typeof v === "string") {
        if (local.kind === "wall") refusedWalls.push(nsId(rel, local.id));
        if (local.kind === "room") {
          const gone = refusedRoom(nsId(rel, local.id), local, roomsOfRefusal, rel.prefix);
          roomsOfRefusal.add(gone);
          rooms.push(gone);
        }
        continue;
      }
      // A budget crossed while this instance reads the copy (a plugin measuring a wall's bounds)
      // names the descendant it came from, as its copy in plan coordinates does (RM9.122 (2)).
      elementFrames.set(v, d.frame);
      if (v.kind === "wall") {
        if (v.points.length > 0) walls.push(v);
        else refusedWalls.push(v.id);
      } else if (v.kind === "room") {
        if (roomsOfRefusal.has(local as RRoom)) roomsOfRefusal.add(v);
        rooms.push(v);
      } else pushAll(derived, yieldedWalls(def, v));
    }
    for (const r of done.refusedRooms) rooms.push(refusedRoom(nsId(rel, r.id), r, roomsOfRefusal, rel.prefix));
    for (const w of derived) walls.push(w);
  }
  return { walls, rooms, refusedWalls };
}

/**
 * The doors, windows and cased openings an element is or derives, that stand in a wall. A plugin's own
 * element is read as it stands and none of its hooks is called: this is read for advice alone.
 */
export function openingsOf(el: ResolvedElement, registry: Registry): Standing[] {
  if (el.kind === "door" || el.kind === "window" || el.kind === "opening") return el.host ? [el] : [];
  const def = isPluginElement(el) ? undefined : registry.byKind.get(el.kind);
  return def?.yieldsWalls && def.yieldsElements ? def.yieldsElements(el).flatMap((x) => openingsOf(x, registry)) : [];
}

/**
 * The openings of the instances `grp` can reach, in its own frame (plan coordinates for the root): read
 * for a hint or a fix alone (RM9.564), so nothing here can refuse, report or charge. Where one stands is
 * moved by the frame itself, never by the element's `transform`, which may be a plugin's.
 */
export function descendantOpenings(
  grp: ResolveGroup,
  groups: readonly ResolveGroup[],
  placed: ReadonlyMap<ResolveGroup, PlacedGroup>,
  registry: Registry,
  proposed?: WeakMap<ResolvedElement, Standing>,
): Standing[] {
  const out: Standing[] = [];
  for (const d of groups) {
    const done = placed.get(d);
    if (!d.frame || !done) continue;
    const rel = grp.frame ? relativeFrame(grp.frame, d.frame) : d.frame;
    if (!rel) continue;
    const t = makeTransformCtx(rel, "");
    for (const local of done.local) {
      if (local === undefined) continue;
      // A child settles first. Its off-wall edits can land on the same
      // wall as a later edit in the parent, in a different frame.
      const reserved = proposed?.get(local);
      for (const o of reserved ? [reserved] : openingsOf(local, registry))
        out.push({
          at: t.point(proposed ? standingPoint(o) : o.at),
          width: o.width,
          host: o.host && t.segment(o.host),
          ...(o.jambs ? { jambs: o.jambs } : {}),
          // A slide is read along the wall, whose direction the frame carries with it.
          ...(o.doorKind ? { doorKind: o.doorKind } : {}),
          ...(o.hinge && o.swing
            ? { hinge: o.hinge, swing: t.reflected ? (o.swing === "in" ? "out" : "in") : o.swing }
            : {}),
          ...(o.slide ? { slide: o.slide } : {}),
          ...(o.leaf !== undefined ? { leaf: o.leaf } : {}),
        });
    }
  }
  return out;
}

/** The columns `grp` can see, its own and those of the instances it reaches, in its own frame, once all have
 *  resolved. Read for a hint or a fix alone, as {@link descendantOpenings} is: the caller charges for it. */
export function columnsSeen(
  grp: ResolveGroup,
  groups: readonly ResolveGroup[],
  placed: ReadonlyMap<ResolveGroup, PlacedGroup>,
): RColumn[] {
  // A plugin's own counts where it has the built-in's rectangle, as it does for `lint`.
  const isColumn = (e: ResolvedElement | undefined): e is RColumn => e?.kind === "column" && hasColumnBox(e);
  const out = grp.entries.flatMap(({ resolved: e }) => (isColumn(e) ? [e] : []));
  for (const d of groups) {
    const done = placed.get(d);
    const rel = d.frame && done && (grp.frame ? relativeFrame(grp.frame, d.frame) : d.frame);
    if (!rel) continue;
    const t = makeTransformCtx(rel, "");
    for (const c of done.local) if (isColumn(c)) out.push({ ...c, ...t.rect(c.at, c.size) });
  }
  return out;
}

/**
 * Partition the expanded entry stream by coordinate frame — one group per `place`d
 * instance (keyed on the frame OBJECT, which every entry of that instance shares), plus
 * the root plan.
 *
 * Instance groups come FIRST, in first-appearance order, and the root LAST. That is the
 * order the groups' effects are COMMITTED in (the plan-wide wall/room arrays, instance bodies,
 * diagnostics); the instances RESOLVE deepest first ({@link deepestFirst}) so each one can
 * reference its descendants, and the root resolves last so it can reference every
 * instance (`door on west.perimeter`). Element ORDER in the drawing is untouched —
 * `elements` is rebuilt from `entries` in source order after every group has resolved.
 *
 * A plan with no `place` yields exactly one group holding every entry: the historical
 * single pass.
 */
export function groupEntries(entries: Entry[]): ResolveGroup[] {
  const byFrame = new Map<Frame, Entry[]>();
  const root: Entry[] = [];
  for (const e of entries) {
    if (!e.frame) {
      root.push(e);
      continue;
    }
    const got = byFrame.get(e.frame);
    if (got) got.push(e);
    else byFrame.set(e.frame, [e]);
  }
  const out: ResolveGroup[] = [];
  for (const [frame, grouped] of byFrame) out.push({ frame, entries: grouped });
  out.push({ entries: root });
  return out;
}

/**
 * What one `walls from rooms` statement is charged per room of its group at expansion, toward
 * {@link MAX_ELEMENTS}, before anything resolves (ADR 0028 §3, "Bounds, charged before
 * allocating"): `6n` partition pieces and `4n` ring vertices for `n` rooms. It is NOT an upper
 * bound on what the statement derives: every authored wall lying on a derived line splits it
 * once more, so the derivation counts its real walls again before allocating them and charges
 * any excess over this pre-charge (`ResolveCtx.elementBudget`, `E_ELEMENT_LIMIT`).
 */
export const DERIVED_ELEMENTS_PER_ROOM = 10;

/**
 * Count each wall-deriving statement (`ElementDef.yieldsWalls`) toward the element budget
 * with the upper bound of what it can derive, once expansion is done and the groups are
 * known: `DERIVED_ELEMENTS_PER_ROOM` per room its group declares. A statement that would
 * cross the cap is `E_ELEMENT_LIMIT` at the statement, reported once, and it and every later
 * deriving statement are removed, so nothing past the cap is derived. A plan with no such
 * statement is untouched.
 */
export function chargeDerivedElements(
  entries: Entry[],
  groups: ResolveGroup[],
  registry: Registry,
  budget: ElementBudget,
  diagnostics: Diagnostic[],
): Map<Entry, number> {
  const charged = new Map<Entry, number>();
  const refused = new Set<Entry>();
  for (const grp of groups) {
    let rooms = -1;
    for (const e of grp.entries) {
      const def = registry.byKind.get(e.node.kind);
      // A statement that is no deriver may still count toward the budget beyond itself (a
      // `wall … around` ring, ADR 0028 §4): `ElementDef.expansionCharge`.
      const extra = def?.yieldsWalls ? undefined : def?.expansionCharge?.(e.node);
      if (!def?.yieldsWalls && !(extra && extra.count > 0)) continue;
      if (budget.capped) {
        refused.add(e);
        continue;
      }
      let count: number;
      let what: string;
      if (extra) {
        count = extra.count;
        what = extra.what;
      } else {
        if (rooms < 0) rooms = grp.entries.filter((x) => x.node.kind === "room").length;
        count = DERIVED_ELEMENTS_PER_ROOM * rooms;
        charged.set(e, count);
        what = `\`walls from rooms\` over ${rooms} rooms may derive up to ${count} walls`;
      }
      budget.count += count;
      if (budget.count <= MAX_ELEMENTS) continue;
      budget.capped = true;
      refused.add(e);
      diagnostics.push(
        stampProvenance(
          {
            severity: "error",
            message: `Plan expands to more than ${MAX_ELEMENTS} elements: ${what}, so it derives none`,
            code: "E_ELEMENT_LIMIT",
            ...(e.node.span ? { span: e.node.span } : {}),
          },
          e.frame,
          e.file,
        ),
      );
    }
  }
  if (refused.size === 0) return charged;
  const keep = (e: Entry): boolean => !refused.has(e);
  const kept = entries.filter(keep);
  entries.length = 0;
  pushAll(entries, kept);
  for (const grp of groups) grp.entries = grp.entries.filter(keep);
  return charged;
}

/** Assign ids in registry order: explicit ids are checked for duplicates; missing
 *  ones get `<prefix>_<n>` numbered globally per kind, so auto-ids stay unique
 *  across component instances. */
export function assignIds(group: ResolveGroup, registry: Registry, diagnostics: Diagnostic[]) {
  const { entries } = group;
  let later: string[] | undefined;
  let seeds = false;
  const seen = new Set<string>();
  // AF1 notes compare only declarations in the compiled source. Keep the earliest one
  // of each id, and for each duplicate the earliest one seen before it.
  const earliest = new Map<string, Span>();
  const dups: [Diagnostic, string, Span?][] = [];
  const assignId = (provided: string, prefix: string, idx: number, span?: Span, file?: string): string => {
    if (provided) {
      const here = file === undefined ? span : undefined;
      const e = earliest.get(provided);
      if (seen.has(provided)) {
        const d: Diagnostic = { severity: "error", message: `Duplicate id "${provided}"`, code: "E_DUP_ID", span };
        diagnostics.push(stampProvenance(d, undefined, file));
        if (here) dups.push([d, provided, e]);
      }
      if (here && !(e && e.start <= here.start)) earliest.set(provided, here);
      later?.push(provided);
      seen.add(provided);
      return provided;
    }
    let auto = `${prefix}_${idx}`;
    while (seen.has(auto)) auto = `${auto}_`;
    seen.add(auto);
    return auto;
  };
  for (const def of registry.order) {
    let idx = 0;
    for (const e of entries) {
      if (e.node.kind !== def.kind) continue;
      idx++;
      if (e.node.kind === "room" && e.node.seed) seeds = true;
      if (!group.jambs && (e.node.kind === "door" || e.node.kind === "window" || e.node.kind === "opening")) {
        const pos = (e.node.attach ?? ("between" in e.node ? e.node.between : undefined))?.pos;
        if (pos?.kind === "from" && pos.jamb?.opening) {
          chargeSteps(1);
          group.jambs = new Map();
        }
      }
      e.idAuthored = Boolean(e.node.id);
      e.id = assignId(e.node.id, def.idPrefix(e.node), idx, e.node.span, e.file);
    }
    // Capture the actual assignment order, including child names checked below.
    if (def.kind === "furniture" && idx > 0) later = [];
  }
  // The ids a statement gives the elements it derives (`ElementDef.authoredChildIds`): checked
  // against every other id, after them, so a duplicate is reported on the later name.
  for (const e of entries) {
    const index = group.jambs;
    if (index) {
      chargeSteps(2);
      index.set(e.id, index.has(e.id) ? null : e);
    }
    for (const c of registry.byKind.get(e.node.kind)?.authoredChildIds?.(e.node) ?? []) {
      if (index) {
        chargeSteps(1);
        index.set(c.id, null);
      }
      assignId(c.id, "", 0, c.span, e.file);
    }
  }
  // Each duplicate points at the earliest declaration in the source, or, when it is that one
  // itself (ids are checked in registry order, not source order), at the one it duplicates, which
  // comes later ("also declared here"). A legacy component called twice declares an id at one
  // span, which would only repeat the error's own.
  for (const [d, id, prev] of dups) {
    const s = d.span!.start;
    const e = earliest.get(id)!;
    const o = e.start !== s ? e : prev;
    if (o && o.start !== s) d.relatedSpans = [{ span: o, message: `${o.start < s ? "first" : "also"} declared here` }];
  }
  return { seeds, names: later && { taken: seen, later } };
}

/**
 * Record how an element's position was authored — the degrees-of-freedom marker
 * read by `describe().freedom`. Pure classification from the AST node (and the
 * strip origin); sets an internal `_placement` field that never reaches the Scene.
 * `node.kind === r.kind` here (the resolve loop matches by kind), so the casts are safe.
 */
export function markPlacement(r: ResolvedElement, node: AstElement, fromStrip: boolean): void {
  switch (r.kind) {
    case "room":
      r._placement = fromStrip ? "strip" : r._rel !== undefined ? "relational" : "absolute";
      return;
    case "door":
    case "window":
    case "opening":
      // A relational opening (ADR 0028 §5) marked itself when it resolved.
      if (r._placement === "relational") return;
      r._placement = (node as DoorNode | WindowNode | OpeningNode).attach !== undefined ? "attached" : "absolute";
      return;
    case "furniture": {
      const fn = node as FurnitureNode;
      r._placement =
        fn.againstEdge !== undefined
          ? "relational"
          : fn.against !== undefined
            ? "against-wall"
            : fn.place !== undefined
              ? "anchored"
              : "absolute";
      return;
    }
    default: {
      // Kinds `describe().freedom` does not place. A new kind still fails the type check.
      const unhandled: {
        kind:
          | "wall"
          | "dim"
          | "column"
          | "stair"
          | "elevator"
          | "escalator"
          | "roof"
          | "void"
          | "outdoor"
          | "fence"
          | "walls"
          | "section"
          | "route"
          | "roof_window";
      } = r;
      void unhandled;
    }
  }
}

/**
 * Each hosted door/window/opening voids its wall's solid. The owning wall is found by
 * IDENTITY: the host segment came from `segmentsOfWall`, so it carries its wall's id, and a
 * `place` frame namespaces that id with the same `nsId` as the wall's own. Coordinates are
 * not an identity: a host an instance found on a DESCENDANT's wall was carried by the
 * descendant's frame and then by the instance's (`tp(P, tp(C, s))`), while the wall itself
 * was carried by the composed frame (`tp(P∘C, s)`) — the same point by two float evaluation
 * orders, which need not be equal when the grid is 0. Endpoint equality survives only to
 * choose among walls that share an id (an `E_DUP_ID` plan), and as the fallback for a host
 * whose id names no wall.
 */
/**
 * {@link ResolvedPlan}'s `elements`/`walls`/`drawn` from the storey as resolved (B3a): the very
 * arrays when no wall is `status demolish`, else the plan after the demolition plus `drawn`.
 *
 * The plan after the demolition drops every demolished wall and every opening a `walls from rooms
 * … status demolish` statement derived on one (it stood in the wall). An opening step 3d re-hosted
 * on a standing wall is a copy carrying its new host, and that wall a copy carrying the opening,
 * so the drawn objects (the hosting the drawing always had) are never touched.
 *
 * The plan as drawn drops that derived opening too (A8): it goes with its wall, so the sheet draws
 * no opening, tags none and schedules none that `describe()` does not know. The demolished wall
 * keeps the void the opening cut in it: that gap is the wall's own outline as it stands before the
 * works, and the wall is drawn dashed with it. A window or a door that writes `reveal` or `frame` (`refitted`) is drawn in the
 * wall that takes it: its place is a distance from that wall's face.
 */
export function afterDemolition(
  elements: ResolvedElement[],
  walls: RWall[],
  rehosted: ReadonlyMap<ResolvedElement, WallSegment>,
  refitted: ReadonlyMap<ResolvedElement, Reveal | undefined>,
): Pick<ResolvedPlan, "elements" | "walls" | "drawn"> {
  if (!walls.some((w) => w.status === "demolish")) return { elements, walls };
  const demolished = (e: ResolvedElement): boolean => e.kind === "wall" && (e as RWall).status === "demolish";
  const onDemolished = (e: ResolvedElement): boolean =>
    e.kind === "opening" && e._derived !== undefined && !!e.host && hostWallOf(e.host, walls)?.status === "demolish";
  const standingWalls = walls.filter((w) => !demolished(w));
  // The standing walls that take a re-hosted opening, as copies with the opening appended.
  const bind = doorRuns(standingWalls);
  const copies = new Map<RWall, RWall>();
  const moved = new Map<ResolvedElement, ResolvedElement>();
  for (const [el, seg] of rehosted) {
    const o = el as RDoor | RWindow | ROpening;
    const target = hostWallOf(seg, standingWalls);
    if (!target) continue;
    const copy = copies.get(target) ?? carryPrefix(target, { ...target, openings: [...target.openings] });
    // On the new host's line, from the point it was written at, as `settleOnLine` puts it on the first.
    const written = o._written ?? o.at;
    const on = openingOnLine(written, seg);
    const { _written: _, jambs: _old, ...rest } = o;
    const form = seg.arc ? { jambs: o.kind === "window" ? "radial" : "parallel" } : {};
    const place = on ? { at: on, _written: written } : { at: written };
    const stands = carryPrefix(o, { ...rest, ...place, ...form, host: o.kind === "door" ? bind(seg) : seg } as
      | RDoor
      | RWindow
      | ROpening);
    // Its frame stands in the new wall by that wall's thickness.
    if (stands.kind !== "opening" && refitted.has(el)) {
      const frame = refitted.get(el);
      if (frame) stands._reveal = frame;
      else delete stands._reveal;
    }
    copy.openings.push({
      at: place.at,
      width: o.width,
      kind: o.kind,
      ownerId: o.id,
      ...cutHeights(stands, target),
      ...(stands.jambs ? { jambs: stands.jambs } : {}),
      ...hostedSegment(stands, target),
    });
    copies.set(target, copy);
    moved.set(el, stands);
  }
  const after = (e: ResolvedElement): ResolvedElement =>
    moved.get(e) ?? (e.kind === "wall" ? (copies.get(e as RWall) ?? e) : e);
  return {
    elements: elements.filter((e) => !demolished(e) && !onDemolished(e)).map(after),
    walls: standingWalls.map((w) => copies.get(w) ?? w),
    drawn: {
      elements: elements.filter((e) => !onDemolished(e)).map((e) => (refitted.has(e) ? after(e) : e)),
      walls,
    },
  };
}

/** `E_OPENING_ON_DEMOLISHED_WALL`: a door, window or opening stands in a `status demolish` wall.
 *  Named as a person would (the kind and the line the wall runs on); the ids are in the hint. */
export function demolishedHostDiagnostic(el: RDoor | RWindow | ROpening, host: RWall): Diagnostic {
  return {
    severity: "error",
    code: "E_OPENING_ON_DEMOLISHED_WALL",
    message: `${an(el.kind, "A")} stands in the ${demolishedWallPhrase(host.category, el.host!)} hosts nothing`,
    ...(el.span ? { span: el.span } : {}),
    hints: [
      `The ${el.kind} is "${el.id}" and the wall "${host.id}". Remove the ${el.kind} (it goes with the wall), host it on a wall that stays, or keep the wall (\`status existing\`).`,
    ],
  };
}

/** Keep the write in resolveBody and the copy in stampable under the same condition. */
export function needsDoorRun(door: RDoor): door is RDoor & { host: WallSegment } {
  return !!door.host?.arcWall && (!door.doorKind || door.doorKind === "hinged" || door.doorKind === "double");
}

/** Bind doors on walls with curves, after frames have been applied and before
 * the range check reads their leaves. Flatten each such wall at most once. */
export function doorRuns(walls: readonly RWall[]) {
  let byId: Map<string, RWall> | undefined;
  const runs = new Map<RWall, WallSegment[]>();
  const segments = (host: WallSegment): readonly WallSegment[] => {
    if (!byId) {
      chargeSteps(walls.length);
      byId = new Map(walls.map((w) => [w.id, w]));
    }
    const wall = byId.get(host.wallId);
    if (!wall || wall.points.length < 3) return [];
    let run = runs.get(wall);
    if (!run) {
      chargeSteps(wall.points.length);
      run = segmentsOfWall(wall);
      runs.set(wall, run);
    }
    return run;
  };
  return (host: WallSegment): WallSegment => {
    if (!host.arcWall) return host;
    // WallGrid shares segments across openings. Keep the cut reader local to
    // this door, including for probes with a different position or width.
    const own = { ...host };
    bindDoorRun(own, segments);
    return own;
  };
}

/** The wall a hosted opening's segment belongs to: by id when that is unique, else the wall
 *  (among the named ones, or all) that has exactly this segment. */
export function hostWallOf(seg: WallSegment, walls: readonly RWall[]): RWall | undefined {
  const sameSegment = (w: RWall) =>
    segmentsOfWall(w).some((s) => s.a.x === seg.a.x && s.a.y === seg.a.y && s.b.x === seg.b.x && s.b.y === seg.b.y);
  const named = walls.filter((w) => w.id === seg.wallId);
  if (named.length === 1) return named[0];
  return (named.length > 1 ? named : walls).find(sameSegment);
}

/**
 * Put each hosted door, window and opening ON its host's line, before anything reads where it stands
 * (card RM9.520): the grid snap leaves a point placed along a slanted or curved wall beside the line,
 * and `at (x,y)` can be written there. The hole was already cut on the line (card RM8.8d); the symbol,
 * `describe()` and `lint()` now read that same point. The one written stays as `_written`.
 *
 * Not one that is off its wall: written at a point past {@link onWallReach}, which `W_DOOR_OFF_WALL`
 * and its kin report. One its statement hosts (`on <wall> at …`, `between A and B`) goes to the line from
 * any distance, as its cut does. A frozen plugin element is copied, and `copied` told.
 */
export function settleOnLine(
  elements: ResolvedElement[],
  copied: (from: ResolvedElement, to: ResolvedElement) => void,
): void {
  for (const [i, el] of elements.entries()) {
    if ((el.kind !== "door" && el.kind !== "window" && el.kind !== "opening") || !el.host) continue;
    const at = standingPoint(el);
    if (at === el.at) continue;
    const own = carryPrefix(el, thawed(el));
    own._written = el.at;
    own.at = at;
    if (own === el) continue;
    elements[i] = own;
    copied(el, own);
  }
}

export function registerOpenings(elements: ResolvedElement[], walls: RWall[]): void {
  const wallOfSegment = (seg: WallSegment): RWall | undefined => hostWallOf(seg, walls);
  for (const el of elements) {
    if ((el.kind === "door" || el.kind === "window" || el.kind === "opening") && el.host) {
      // Wall lowering reads the position, width, segment and jamb form. The
      // owner and vertical extents also let a 2.5D slice identify the void.
      let wall = wallOfSegment(el.host);
      // A room edge or shared run can only stand on a straight segment.
      if (wall && el._placement === "relational") noteDoorway(wall.points, Infinity);
      else if (wall && el.kind !== "window")
        noteDoorway(wall.points, el.width, el.kind === "door" ? el.doorKind : undefined);
      if (wall && !Object.isExtensible(wall.openings)) {
        // A plugin froze the list (RM9.311): the wall, or its copy when it is frozen too, takes a new one.
        const own = carryPrefix(wall, thawed(wall));
        own.openings = [...own.openings];
        walls[walls.indexOf(wall)] = own;
        wall = own;
      }
      wall?.openings.push({
        at: el.at,
        width: el.width,
        kind: el.kind,
        ownerId: el.id,
        ...cutHeights(el, wall),
        ...(wall ? hostedSegment(el, wall) : {}),
        ...(el.jambs ? { jambs: el.jambs } : {}),
      });
    }
  }
}

/**
 * The segment an opening cuts, when its point no longer says so: hosted by its statement (`on <wall> at …`,
 * `between A and B`), or put on the line from a point beside it ({@link settleOnLine}), it can stand past an
 * end of its segment and nearer another one, or off them all (cards RM8.8d, RM9.520).
 */
function hostedSegment(el: RDoor | RWindow | ROpening, wall: RWall): { seg: number } | undefined {
  const host = el.host;
  if (!host || ((el._placement ?? "absolute") === "absolute" && !el._written)) return undefined;
  const d = distPointToWallSegment(el.at, host);
  if (d <= ON_LINE_MM) return undefined;
  const segs = segmentsOfWall(wall);
  const seg = segs.findIndex(
    (s) => s.a.x === host.a.x && s.a.y === host.a.y && s.b.x === host.b.x && s.b.y === host.b.y,
  );
  if (seg < 0) return undefined;
  if (d > onWallReach(wall.thickness)) return { seg };
  // The cut's own rule: the nearest segment, the first of several as near.
  const other = segs.some((s, i) => {
    const e = distPointToWallSegment(el.at, s);
    return e < d || (e === d && i < seg);
  });
  return other ? { seg } : undefined;
}

/**
 * Every id `grp` can look up, as it names it: its own entries' and, under their relative prefix
 * (`west.main`), those of the instances below it (RM9.53). Built only for the language service's
 * reference index (`openIdScope`, `src/id-spans.ts`); a compile never calls it.
 */
export function idDeclsOf(
  grp: ResolveGroup,
  groups: readonly ResolveGroup[],
  registry: Registry,
): ReadonlyMap<string, IdDecl> {
  const base = grp.frame?.prefix;
  const under = base === undefined ? undefined : `${base}.`;
  const out = new Map<string, IdDecl>();
  for (const d of groups) {
    const p = d.frame?.prefix;
    let rel: string;
    if (d === grp) rel = "";
    else if (p !== undefined && (under === undefined || p.startsWith(under)))
      rel = `${under === undefined ? p : p.slice(under.length)}.`;
    else continue;
    for (const e of d.entries) {
      const file = e.file === undefined ? {} : { file: e.file };
      const span = e.idAuthored === true ? idSpanOf(e.node) : undefined;
      out.set(rel + e.id, { kind: e.node.kind, local: e.id, ...(span ? { span } : {}), ...file });
      for (const c of registry.byKind.get(e.node.kind)?.authoredChildIds?.(e.node) ?? [])
        out.set(rel + c.id, { kind: "derived", local: c.id, span: c.span, ...file });
    }
  }
  return out;
}
