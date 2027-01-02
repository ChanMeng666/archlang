/**
 * The did-you-mean for a wall, room or other id a statement names and the plan does not have
 * (card RM9.793). The distance and its limit are {@link spelling}'s, as for a keyword or a
 * relational reference; this adds what an id of the author's own needs: a name two things share
 * is never offered (writing it would be refused as ambiguous), and names exactly as near are all
 * given, in name order, so the answer never depends on the order of the statements.
 *
 * Handed to the resolver with the keeps' measures (`KEEP_MEASURES`, `src/keep-measure.ts`), which every
 * entry of the package passes. Read through `src/opening-measure.ts`, so that the playground loads it
 * with that reader and not with its first drawing: until then its errors come without a suggestion.
 *
 * Step meter: one step per thing looked through before each walk (is the name there, what are the
 * names, and what the statement's group or clause list holds), then {@link spelling}'s own price,
 * and the same again to gather a tie. A search stops short of {@link SEARCH_STEPS} spent in the whole resolution, so the searches of a plan full of wrong
 * names never run it out of steps.
 */
import type { DimNode, DoorNode, FurnitureNode, NodeBase, Point, RoofNode, WallsFromRoomsNode } from "./ast.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import {
  chargeSteps,
  currentSteps,
  indelDistance,
  MAX_EVAL_STEPS,
  notOffered,
  numbered,
  onlyLike,
  severalNumbered,
  spelling,
} from "./expr.js";
import { hasClosingSegment, wallHasArc } from "./geometry.js";
import { idSpellingFix } from "./fix-producers.js";
import { refSpanOf } from "./id-spans.js";
import type { ResolvedElement, RFurniture, RRoom, RWall } from "./ir.js";
import type { ResolveCtx } from "./registry.js";
import { openExterior } from "./roof-ring.js";

/** The steps a resolution may have spent, in all, for this search still to run: what the evaluator gives every
 *  other hint (`ADVICE_STEPS`, `src/expr.ts`), so a wrong name leaves the storeys after it their budget. */
export const SEARCH_STEPS = MAX_EVAL_STEPS / 20;

/** In a shorter name every other one is as near, so no search is made ({@link spelling} would allow a case change). */
const LEAST_CHARS = 3;

/** A longer name is echoed by its own error; no search is made for it. */
const NAME_CHARS = 64;

const searched = (name: string): boolean => name.length >= LEAST_CHARS && name.length <= NAME_CHARS;

/** The names given when several are exactly as near. */
const TIES = 3;

/**
 * The names nearest to `name` of those `things` go by, in name order; none past the limit. A dotted name
 * whose start is an instance (`placed`, or one some thing is in) is looked up in that instance alone: the
 * room meant in `flat_a.bath` is not `flat_b`'s. Where none is given and another of the name's series is there
 * (`bath1` for `bath2`), that one is put in `like`, for the hint to say why.
 */
export function nearNames<T>(
  name: string,
  things: Iterable<T> & ({ length: number } | { size: number }),
  namesOf: (t: T) => readonly (string | false | undefined)[],
  placed: ReadonlySet<string> = new Set(),
  like: string[] = [],
): string[] {
  // A third for each pass: the nearest, which names are in the running, and how far each is.
  const steps = (SEARCH_STEPS - currentSteps()) / 3;
  const n = "size" in things ? things.size : things.length;
  if (!searched(name) || steps < n) return [];
  chargeSteps(n);
  const seen = new Map<string, number>();
  for (const t of things) for (const id of new Set(namesOf(t))) if (id) seen.set(id, (seen.get(id) ?? 0) + 1);
  let all = [...seen.keys()].filter((id) => seen.get(id) === 1);
  let own = "";
  // The longest start that is an instance. Each is tried against every name: one more look through them.
  for (let dot = name.lastIndexOf("."); dot > 0 && !own; dot = name.lastIndexOf(".", dot - 1)) {
    if (currentSteps() + all.length > SEARCH_STEPS) return [];
    chargeSteps(all.length);
    const start = name.slice(0, dot + 1);
    if (placed.has(name.slice(0, dot)) || all.some((id) => id.startsWith(start))) own = start;
  }
  if (own) all = all.filter((id) => id.startsWith(own)).map((id) => id.slice(own.length));
  const word = name.slice(own.length);
  if (!searched(word)) return [];
  const near = spelling(word, all, undefined, { steps });
  if (!near) {
    const other = all.find((id) => numbered(word, id));
    if (other !== undefined) like.push(own + other);
    return [];
  }
  // The nearest may be one of several things of a series written without its number: the question names them all.
  const series = (): string[] => {
    if (near.tie === undefined) return [];
    chargeSteps(all.length);
    return severalNumbered(word, all);
  };
  const named = (ids: string[]): string[] => ids.sort().map((id) => own + id);
  if (near.unique) return named([near.word, ...series().filter((id) => id !== near.word)]);
  const far = (id: string): number => {
    chargeSteps((word.length + 1) * (id.length + 1));
    return indelDistance(word.toLowerCase(), id.toLowerCase());
  };
  const least = far(near.word);
  const ties = all.filter((id) => spelling(word, [id]) && far(id) === least);
  return named(ties.length > 1 ? ties : [near.word, ...series().filter((id) => id !== near.word)]);
}

/** The question a did-you-mean asks, or undefined with no name to offer. */
export const didYouMean = (near: readonly string[]): string | undefined =>
  near.length ? `did you mean \`${near.slice(0, TIES).join("` or `")}\`?` : undefined;

/** {@link didYouMean} of {@link nearNames}. */
const nearHint = <T>(
  name: string,
  things: Iterable<T> & ({ length: number } | { size: number }),
  namesOf: (t: T) => readonly (string | false | undefined)[],
): string | undefined => didYouMean(nearNames(name, things, namesOf));

/** What the resolver lends {@link nearFixes}: the lists the refused statement's own lookup read, and the
 *  plan's groups, each instance's name among them. */
type Lent = readonly [
  ctx: Pick<ResolveCtx, "rooms" | "group" | "unplacedWall">,
  walls: readonly RWall[],
  groups: readonly { frame?: { prefix: string } }[],
];

/** Every clause that names an element, over the statements that take one. */
type Refs = { id?: string } & Pick<Partial<DoorNode>, "attach" | "landing" | "swingInto"> &
  Pick<Partial<FurnitureNode>, "against" | "room" | "facing"> &
  Pick<Partial<DimNode>, "curve"> &
  Pick<Partial<RoofNode>, "wall" | "walls" | "status"> &
  Pick<Partial<WallsFromRoomsNode>, "except" | "pairs">;

const instancesOf = ([, , groups]: Lent): ReadonlySet<string> => {
  chargeSteps(groups.length);
  return new Set(groups.map((g) => g.frame?.prefix ?? ""));
};

const axisAligned = (ring: readonly Point[]): boolean => {
  chargeSteps(ring.length);
  return ring.every((p, i) => p.x === ring.at(i - 1)!.x || p.y === ring.at(i - 1)!.y);
};

/** The `id=` the author wrote. An assigned one shifts when a statement is inserted ahead of it. */
const written = (e: ResolvedElement): string | false | undefined =>
  (e as { _idAuthored?: boolean })._idAuthored && e.id;

/**
 * For a report that a reference names nothing: the hint with the nearest name that could be written
 * there, and, where one alone is nearest, the edit that writes it over the reference. Nothing for
 * every other report, and where the name is there and something else is wrong with it. Always
 * `maybe-incorrect`: the name may be of a thing still to be written.
 *
 * The answer is written on `out`, which is `d` as the resolver reports it, ahead of the report's own
 * hint, its edit in the file the statement is in.
 *
 * `node` is the statement that raised `d`, and the reference is read off it, never off the message.
 * `piece` is the placed piece of an `E_FURN_ROOM`, which is raised on the whole plan's elements.
 */
function nearFixes(
  d: Diagnostic,
  out: Diagnostic,
  node: (NodeBase & { kind: string }) | undefined,
  lent: () => Lent,
  piece?: { el: RFurniture; rooms: readonly RRoom[] },
): void {
  const n = node as Refs | undefined;
  if (!n || !CODES.has(d.code) || currentSteps() > SEARCH_STEPS) return;
  // Only now: a plan setting is reported before the resolver has any list to lend.
  const lists = lent();
  const [ctx, walls] = lists;
  /** The reference: its name and where it is written. */
  let ref: { id: string; span?: Span | undefined } | undefined;
  let near: string[] = [];
  const like: string[] = [];
  const among = <T extends ResolvedElement>(
    things: readonly T[],
    names: (t: T) => readonly (string | false | undefined)[],
    isIt = (t: T): boolean => t.id === ref!.id,
  ): void => {
    if (!searched(ref!.id) || currentSteps() + things.length > SEARCH_STEPS) return;
    chargeSteps(things.length);
    if (!things.some(isIt))
      near = nearNames(ref!.id, things, names, ref!.id.includes(".") ? instancesOf(lists) : undefined, like);
  };
  /** What the statement's own group holds, or nothing once the searches have had their share. */
  const group = (): readonly ResolvedElement[] => {
    if (!searched(ref!.id)) return [];
    const own = ctx.group?.() ?? [];
    if (currentSteps() + own.length > SEARCH_STEPS) return [];
    chargeSteps(own.length);
    return own;
  };
  // A roof that comes out may follow walls that do.
  const gone = d.code === "E_ROOF_WALL" && n.status === "demolish";
  const amongWalls = (takes: (w: RWall) => boolean, category = true): void => {
    if (ref && !ctx.unplacedWall?.(ref.id))
      among(
        walls,
        // A wall a plugin gave no points was refused, and is still in the list.
        (w) =>
          (gone || w.status !== "demolish") && !ctx.unplacedWall?.(w.id) && Array.isArray(w.points) && takes(w)
            ? [written(w), category && w.category]
            : [],
        (w) => w.id === ref!.id || (category && w.category === ref!.id),
      );
  };
  const named = (id: string | undefined, span: Span | undefined): void => {
    if (id !== undefined) ref = { id, span };
  };
  if (d.code === "E_ATTACH_WALL_REF") {
    named(n.attach?.wall, n.attach?.wallSpan);
    amongWalls(() => true);
  } else if (d.code === "E_FURN_AGAINST") {
    named(n.against?.wall, n.against?.wallSpan);
    amongWalls(() => true);
  } else if (d.code === "E_ROOF_WALL") {
    const listed = n.walls?.find((w) => w.span === d.span);
    if (listed) {
      ref = listed;
      chargeSteps(n.walls!.length);
      const others = new Set(n.walls!.map((o) => o.id));
      amongWalls((w) => openExterior(w, gone) && !wallHasArc(w) && !others.has(w.id), false);
    } else if (!n.walls) {
      named(n.wall, refSpanOf(n, "wall"));
      amongWalls(hasClosingSegment, false);
    }
  } else if (d.code === "E_DIM_CURVE_REF") {
    named(n.curve?.ref, refSpanOf(n, "curve"));
    if (n.curve?.what === "radius") amongWalls(wallHasArc);
    else if (ref) among(ctx.rooms, (r) => [r.circle && !r._unplaced && written(r)]);
  } else if (d.code === "E_PLACE_REF") {
    named(n.room, refSpanOf(n, "room"));
    if (ref) among(ctx.rooms, (r) => [!r._unplaced && written(r)]);
  } else if (d.code === "W_SWING_ROOM_NOT_ADJACENT") {
    named(n.swingInto, refSpanOf(n, "swingInto"));
    if (ref) among(ctx.rooms, (r) => [!r._unplaced && written(r)]);
  } else if (d.code === "E_FURN_ROOM" && piece) {
    // A placed component's piece and rooms carry its prefix here; the source writes none.
    const own = piece.el._instance === undefined ? "" : `${piece.el._instance}.`;
    named(n.room, refSpanOf(n, "room"));
    if (ref)
      near = nearNames(
        ref.id,
        piece.rooms,
        (r) => [r.id.startsWith(own) && written(r) && r.id.slice(own.length)],
        own ? undefined : instancesOf(lists),
        like,
      );
  } else if (d.code === "E_WALL_BETWEEN_ROOM") {
    const left = new Set(n.except?.map((x) => x.id));
    const clause = n.pairs?.find((p) => p.a.span === d.span || p.b.span === d.span);
    ref = clause ? (clause.a.span === d.span ? clause.a : clause.b) : n.except?.find((x) => x.span === d.span);
    if (ref && searched(ref.id)) chargeSteps((n.except?.length ?? 0) + (n.pairs?.length ?? 0));
    // Never a room the clause would be refused for, nor the other one it names.
    const other = (id: string): boolean => id === clause?.a.id || id === clause?.b.id || left.has(id);
    if (ref)
      among(rooms(group()), (r) => [
        !r._unplaced &&
          !(clause && (r.circle || r.edges || (r.poly && !axisAligned(r.poly)))) &&
          !other(r.id) &&
          written(r),
      ]);
  } else if (d.code === "E_FACING_TARGET") {
    const at = n.facing?.span;
    // The clause ends with the name.
    named(n.facing?.target, at && { ...at, start: at.end - n.facing!.target.length });
    if (ref) among(group(), (e) => [facesIt(e) && e.id !== n.id && written(e)]);
  } else if (d.code === "E_DOOR_LANDING") {
    const on = n.landing;
    const end = on && on.span.end - LANDING.length;
    // With a landing's number after it, how far back the name stands is not known.
    named(on?.stair, on && on.n === undefined ? { start: end! - on.stair.length, end: end! } : undefined);
    if (ref)
      among(group(), (e) => [
        // A stair does not keep whether its id was written: an assigned one reads `stair_<n>`.
        e.kind === "stair" && "landings" in e && e.dir !== "down" && !/^stair_\d+_*$/.test(e.id) && e.id,
      ]);
  }
  const hint = didYouMean(near) ?? (ref && like.length > 0 ? notOffered(ref.id, onlyLike(like[0]!)) : undefined);
  if (!ref || hint === undefined) return;
  out.hints = [hint, ...(out.hints ?? [])];
  const fixes = near.length !== 1 ? null : idSpellingFix(ref.span, { word: near[0]! });
  if (fixes) out.fixes = out.file === undefined ? fixes : fixes.map((f) => ({ ...f, file: out.file! }));
}

/** The codes of a reference that names nothing. */
const CODES: ReadonlySet<string | undefined> = new Set([
  "E_ATTACH_WALL_REF",
  "E_DIM_CURVE_REF",
  "E_DOOR_LANDING",
  "E_FACING_TARGET",
  "E_FURN_AGAINST",
  "E_FURN_ROOM",
  "E_PLACE_REF",
  "E_ROOF_WALL",
  "E_WALL_BETWEEN_ROOM",
  "W_SWING_ROOM_NOT_ADJACENT",
]);
const LANDING = ".landing";
/** Has `e` a rectangle a piece can face (`facingTarget`, `src/elements/furniture.ts`)? */
const facesIt = (e: ResolvedElement): boolean =>
  e.kind === "room"
    ? !e.poly && !e._unplaced
    : e.kind === "door" || e.kind === "window" || e.kind === "opening"
      ? !!e.host && !e.host.arc && (e.host.a.x === e.host.b.x || e.host.a.y === e.host.b.y)
      : e.kind === "furniture";
const rooms = (own: readonly ResolvedElement[]): RRoom[] => own.filter((e): e is RRoom => e.kind === "room");

/**
 * {@link nearFixes} for each `E_FURN_ROOM` of `all`, which the check raises after every group has
 * resolved, one per piece in the order of `elements`. `nodes` are the plan's statements.
 */
function nearRooms(
  all: readonly Diagnostic[],
  elements: readonly ResolvedElement[],
  nodes: Iterable<{ node: NodeBase & { kind: string } }>,
): void {
  // The one check that raises the code, just run: these are its reports, in its order.
  const found = all.filter((d) => d.code === "E_FURN_ROOM");
  if (!found.length || currentSteps() > SEARCH_STEPS) return;
  chargeSteps(3 * elements.length);
  const groups = elements.map((e) => ({ frame: { prefix: e._instance ?? "" } }));
  const placed = rooms(elements);
  const ids = new Set(placed.map((r) => r.id));
  const bySpan = new Map<Span | undefined, NodeBase & { kind: string }>();
  for (const { node } of nodes) if (node.kind === "furniture") bySpan.set(node.span, node);
  let i = 0;
  for (const d of found)
    for (; i < elements.length; i++) {
      const el = elements[i]!;
      if (el.kind !== "furniture" || el.room === undefined || el.span !== d.span || ids.has(el.room)) continue;
      nearFixes(d, d, bySpan.get(d.span), () => [{ rooms: placed }, [], groups], {
        el,
        rooms: placed,
      });
      i++;
      break;
    }
}

/** What the rest of the core reads, behind one call the playground forwards to its lazy reader. */
export const near = (): Near => ({ hint: nearHint, report: nearFixes, rooms: nearRooms });
type Near = { hint: typeof nearHint; report: typeof nearFixes; rooms: typeof nearRooms } | undefined;
