/**
 * The did-you-mean for a wall, room or other id a statement names and the plan does not have
 * (card RM9.793). The distance and its limit are {@link spelling}'s, as for a keyword or a
 * relational reference; this adds what an id of the author's own needs: a name two things share
 * is never offered (writing it would be refused as ambiguous), and names exactly as near are all
 * given, in name order, so the answer never depends on the order of the statements.
 *
 * Handed to the resolver with the keeps' measures (`KEEP_MEASURES`, `src/keep-measure.ts`), which every
 * entry of the package and the playground's own page pass: an embed that only draws does without.
 *
 * Step meter: one step per thing looked through before each walk (is the name there, what are the
 * names, and what the statement's group or clause list holds), then {@link spelling}'s own price, and the same again to gather a tie. A search stops short of
 * {@link SEARCH_STEPS} spent in the whole resolution, so the searches of a plan full of wrong
 * names never run it out of steps.
 */
import type { DimNode, DoorNode, FurnitureNode, NodeBase, Point, RoofNode, WallsFromRoomsNode } from "./ast.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { chargeSteps, currentSteps, indelDistance, spelling } from "./expr.js";
import { hasClosingSegment, wallHasArc } from "./geometry.js";
import { refSpanOf } from "./id-spans.js";
import type { ResolvedElement, RFurniture, RRoom, RWall } from "./ir.js";
import type { ResolveCtx } from "./registry.js";
import { isBlockStair } from "./vertical.js";
import { openExterior } from "./roof-ring.js";

/** The steps a resolution may have spent, in all, for this search still to run: `src/layout.ts`'s own share. */
export const SEARCH_STEPS = 1_000_000;

/** In a shorter name every other one is as near, so no search is made ({@link spelling} would allow a case change). */
const LEAST_CHARS = 3;

/** A longer name is echoed by its own error; no search is made for it. */
const NAME_CHARS = 64;

const searched = (name: string): boolean => name.length >= LEAST_CHARS && name.length <= NAME_CHARS;

/** The names given when several are exactly as near. */
const TIES = 3;

/** The names nearest to `name` of those `things` go by, in name order; none past the limit. */
export function nearNames<T>(
  name: string,
  things: Iterable<T> & ({ length: number } | { size: number }),
  namesOf: (t: T) => readonly (string | false | undefined)[],
): string[] {
  // A third for each pass: the nearest, which names are in the running, and how far each is.
  const steps = (SEARCH_STEPS - currentSteps()) / 3;
  const n = "size" in things ? things.size : things.length;
  if (!searched(name) || steps < n) return [];
  chargeSteps(n);
  const seen = new Map<string, number>();
  for (const t of things) for (const id of new Set(namesOf(t))) if (id) seen.set(id, (seen.get(id) ?? 0) + 1);
  const ids = [...seen.keys()].filter((id) => seen.get(id) === 1);
  const near = spelling(name, ids, undefined, { steps });
  if (!near) return [];
  if (near.unique) return [near.word];
  const far = (id: string): number => {
    chargeSteps((name.length + 1) * (id.length + 1));
    return indelDistance(name.toLowerCase(), id.toLowerCase());
  };
  const least = far(near.word);
  return ids.filter((id) => spelling(name, [id]) && far(id) === least).sort();
}

/** The question a did-you-mean asks, or undefined with no name to offer. */
export const didYouMean = (near: readonly string[]): string | undefined =>
  near.length ? `did you mean \`${near.slice(0, TIES).join("` or `")}\`?` : undefined;

/** What the resolver lends {@link nearFixes}: the lists the refused statement's own lookup read. */
type Lent = { walls: readonly RWall[]; ctx: Pick<ResolveCtx, "rooms" | "group" | "unplacedWall"> };

/** Every clause that names an element, over the statements that take one. */
type Refs = { id?: string } & Pick<Partial<DoorNode>, "attach" | "landing"> &
  Pick<Partial<FurnitureNode>, "against" | "room" | "facing"> &
  Pick<Partial<DimNode>, "curve"> &
  Pick<Partial<RoofNode>, "wall" | "walls"> &
  Pick<Partial<WallsFromRoomsNode>, "except" | "pairs">;

const axisAligned = (ring: readonly Point[]): boolean => {
  chargeSteps(ring.length);
  return ring.every((p, i) => p.x === ring.at(i - 1)!.x || p.y === ring.at(i - 1)!.y);
};

/** The `id=` the author wrote. An assigned one shifts when a statement is inserted ahead of it. */
const written = (e: ResolvedElement): string | false | undefined =>
  (e as { _idAuthored?: boolean })._idAuthored && e.id;

/**
 * For an error that says a reference names nothing: the hint with the nearest name that could be written
 * there, and, where one alone is nearest, the edit that writes it over the reference. Nothing for
 * every other error, and where the name is there and something else is wrong with it. Always
 * `maybe-incorrect`: the name may be of a thing still to be written.
 *
 * The answer is written on `out`, which is `d` as the resolver reports it, ahead of the report's own
 * hint, its edit in the file the statement is in.
 *
 * `node` is the statement that raised `d`, and the reference is read off it, never off the message.
 * `piece` is the placed piece of an `E_FURN_ROOM`, which is raised on the whole plan's elements.
 */
export function nearFixes(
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
  const { ctx } = lists;
  /** The reference: its name and where it is written. */
  let ref: { id: string; span?: Span | undefined } | undefined;
  let near: string[] = [];
  const among = <T extends ResolvedElement>(
    things: readonly T[],
    names: (t: T) => readonly (string | false | undefined)[],
    isIt = (t: T): boolean => t.id === ref!.id,
  ): void => {
    if (!searched(ref!.id) || currentSteps() + things.length > SEARCH_STEPS) return;
    chargeSteps(things.length);
    if (!things.some(isIt)) near = nearNames(ref!.id, things, names);
  };
  /** What the statement's own group holds, or nothing once the searches have had their share. */
  const group = (): readonly ResolvedElement[] => {
    if (!searched(ref!.id)) return [];
    const own = ctx.group?.() ?? [];
    if (currentSteps() + own.length > SEARCH_STEPS) return [];
    chargeSteps(own.length);
    return own;
  };
  const walls = (takes: (w: RWall) => boolean, category = true): void => {
    if (ref && !ctx.unplacedWall?.(ref.id))
      among(
        lists.walls,
        // A wall a plugin gave no points was refused, and is still in the list.
        (w) =>
          w.status !== "demolish" && !ctx.unplacedWall?.(w.id) && Array.isArray(w.points) && takes(w)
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
    walls(() => true);
  } else if (d.code === "E_FURN_AGAINST") {
    named(n.against?.wall, n.against?.wallSpan);
    walls(() => true);
  } else if (d.code === "E_ROOF_WALL") {
    const listed = n.walls?.find((w) => w.span === d.span);
    if (listed) {
      ref = listed;
      chargeSteps(n.walls!.length);
      const others = new Set(n.walls!.map((o) => o.id));
      walls((w) => openExterior(w) && !wallHasArc(w) && !others.has(w.id), false);
    } else if (!n.walls) {
      named(n.wall, refSpanOf(n, "wall"));
      walls(hasClosingSegment, false);
    }
  } else if (d.code === "E_DIM_CURVE_REF") {
    named(n.curve?.ref, refSpanOf(n, "curve"));
    if (n.curve?.what === "radius") walls(wallHasArc);
    else if (ref) among(ctx.rooms, (r) => [r.circle && !r._unplaced && written(r)]);
  } else if (d.code === "E_PLACE_REF") {
    named(n.room, refSpanOf(n, "room"));
    if (ref) among(ctx.rooms, (r) => [!r._unplaced && written(r)]);
  } else if (d.code === "E_FURN_ROOM" && piece) {
    // A placed component's piece and rooms carry its prefix here; the source writes none.
    const own = piece.el._instance === undefined ? "" : `${piece.el._instance}.`;
    named(n.room, refSpanOf(n, "room"));
    if (ref)
      near = nearNames(ref.id, piece.rooms, (r) => [r.id.startsWith(own) && written(r) && r.id.slice(own.length)]);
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
    if (ref)
      among(group(), (e) => [
        (e.kind === "room" ? !e.poly && !e._unplaced : FACED.has(e.kind)) && e.id !== n.id && written(e),
      ]);
  } else if (d.code === "E_DOOR_LANDING") {
    const on = n.landing;
    const end = on && on.span.end - LANDING.length;
    // With a landing's number after it, how far back the name stands is not known.
    named(on?.stair, on && on.n === undefined ? { start: end! - on.stair.length, end: end! } : undefined);
    if (ref)
      among(group(), (e) => [
        // A stair does not keep whether its id was written: an assigned one reads `stair_<n>`.
        e.kind === "stair" && isBlockStair(e) && e.dir !== "down" && !/^stair_\d+_*$/.test(e.id) && e.id,
      ]);
  }
  const hint = didYouMean(near);
  if (!ref || hint === undefined) return;
  out.hints = [hint, ...(out.hints ?? [])];
  const { span } = ref;
  const [word] = near;
  if (!span || near.length > 1) return;
  out.fixes = [
    {
      title: `write \`${word}\``,
      applicability: "maybe-incorrect",
      fixId: "spelling",
      edits: [{ span, newText: word! }],
      ...(out.file === undefined ? {} : { file: out.file }),
    },
  ];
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
]);
const LANDING = ".landing";
const FACED: ReadonlySet<string> = new Set(["furniture", "door", "window", "opening"]);
const rooms = (own: readonly ResolvedElement[]): RRoom[] => own.filter((e): e is RRoom => e.kind === "room");

/**
 * {@link nearFixes} for each `E_FURN_ROOM` of `all` after the first `from`, which the check raises after every group has
 * resolved, one per piece in the order of `elements`. `nodes` are the plan's statements.
 */
export function nearRooms(
  all: readonly Diagnostic[],
  from: number,
  elements: readonly ResolvedElement[],
  nodes: Iterable<{ node: NodeBase & { kind: string } }>,
): void {
  if (all.length === from || currentSteps() > SEARCH_STEPS) return;
  chargeSteps(2 * elements.length);
  const placed = rooms(elements);
  const ids = new Set(placed.map((r) => r.id));
  const bySpan = new Map<Span | undefined, NodeBase & { kind: string }>();
  for (const { node } of nodes) if (node.kind === "furniture") bySpan.set(node.span, node);
  let i = 0;
  for (const d of all.slice(from))
    for (; i < elements.length; i++) {
      const el = elements[i]!;
      if (el.kind !== "furniture" || el.room === undefined || el.span !== d.span || ids.has(el.room)) continue;
      nearFixes(d, d, bySpan.get(d.span), () => ({ walls: [], ctx: { rooms: placed } }), { el, rooms: placed });
      i++;
      break;
    }
}
