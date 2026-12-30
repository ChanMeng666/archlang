/**
 * Which drawn rooms answer which `roomsInclude` entry of a brief, and what each room offers it.
 *
 * `src/intent.ts` reads an {@link Offer} per room off the plan. The checks count a claim's offers with
 * {@link tally} and judge the count with {@link missBy}, so whatever hands out the rooms is held to the
 * same reading as the verdict. {@link roomOrder} and {@link askOrder} put rooms and entries in an order
 * that neither the source nor the brief can choose. Design: `room-matching.md` (RM9.684).
 *
 * Reading the entries, matching them and sorting are charged to the step meter (`src/expr.ts`) before they
 * run. A tally is charged by whoever read the offers.
 */

import type { RoomSummary } from "./describe.js";
import { chargeSteps } from "./expr.js";
import { roomsMatchingConcept } from "./intent-concepts.js";
import type { Predicate } from "./intent.js";

export type RoomNeed = Extract<Predicate, { kind: "room-exists" }>;
/** A check counted over the rooms credited to one entry. */
export type RoomAsk = Extract<Predicate, { kind: "room-area" | "room-windows" | "room-fixtures" }>;

export const isRoomAsk = (p: Predicate): p is RoomAsk =>
  p.kind === "room-area" || p.kind === "room-windows" || p.kind === "room-fixtures";

/** One `room-exists` predicate, the asks that read its rooms, and the rooms it matches. */
export interface Entry {
  /** The predicate's place in the list, and each ask's. */
  at: number;
  need: RoomNeed;
  asks: { at: number; ask: RoomAsk }[];
  /** Indices into the building's rooms, ascending. */
  matches: number[];
}

/** What one room offers one ask. `n` is 1 for an area inside the band and the number of pieces for
 *  furniture. Openings stay elements, since one can light two rooms of a claim and counts once. */
export interface Offer {
  n: number;
  /** An area ask only: the room's net area is in the band too. */
  net?: boolean;
  windows?: readonly object[];
  doors?: readonly object[];
  roof?: readonly object[];
}
export type Offers = ReadonlyMap<RoomSummary, Offer>;

export interface Tally {
  n: number;
  windows: number;
  /** Glazed doors and roof windows, which count towards a minimum and never against a maximum of 1 or more. */
  doors: number;
  roof: number;
}

/** What `rooms` offer together. The caller has charged for the offers it reads. */
export function tally(rooms: Iterable<RoomSummary>, offers: Offers): Tally {
  let n = 0;
  const seen = { windows: new Set<object>(), doors: new Set<object>(), roof: new Set<object>() };
  for (const r of rooms) {
    const o = offers.get(r);
    if (!o) continue;
    n += o.n;
    for (const k of ["windows", "doors", "roof"] as const) for (const el of o[k] ?? []) seen[k].add(el);
  }
  return { n, windows: seen.windows.size, doors: seen.doors.size, roof: seen.roof.size };
}

const outside = (low: number, min: number, high: number, max: number | undefined): number =>
  (low >= min ? 0 : min - low) + (max === undefined || high <= max ? 0 : high - max);

/** How many rooms, windows or pieces an ask is short of its minimum or over its maximum: 0 exactly when
 *  it holds. `least` is what counts against the maximum when that is not `t` itself. */
export function missBy(p: RoomAsk, t: Tally, least: Tally = t): number {
  if (p.kind === "room-area") return outside(t.n, p.min, 0, undefined);
  if (p.kind === "room-fixtures") return outside(t.n, p.min, least.n, p.max);
  const all = (x: Tally): number => x.windows + x.doors + x.roof;
  return outside(all(t), p.min, p.max === 0 ? all(least) : least.windows, p.max);
}

/** The same for the number of rooms credited. */
export const missRooms = (p: RoomNeed, rooms: number, least = rooms): number => outside(rooms, p.min, least, p.max);

/** Read the entries of a predicate list over the building's rooms. An ask belongs to the nearest
 *  `room-exists` before it that names the same concept. */
export function readEntries(preds: readonly Predicate[], rooms: readonly RoomSummary[]): Entry[] {
  const idx = new Map<RoomSummary, number>(rooms.map((r, i) => [r, i]));
  const byConcept = new Map<string, Entry>();
  const entries: Entry[] = [];
  preds.forEach((p, at) => {
    if (isRoomAsk(p)) byConcept.get(p.concept)?.asks.push({ at, ask: p });
    if (p.kind !== "room-exists") return;
    // Matching, indices, preference lists and the eventual claims.
    chargeSteps(9 * rooms.length + 1);
    const matches = roomsMatchingConcept(p.concept, rooms).map((r) => idx.get(r)!);
    const entry: Entry = { at, need: p, asks: [], matches };
    entries.push(entry);
    byConcept.set(p.concept, entry);
  });
  return entries;
}

/** Hand out rooms by concept alone, under rubric §2's one-room-one-concept rule. Returns, per room,
 *  the position in `entries` of the entry that claims it, or -1. Policy B can also ask whether
 *  the minimum counts can still be filled with some circulation rooms set aside.
 *
 *  Two phases, both deterministic:
 *
 *  1. **Feasibility matching.** Each entry needs `min` distinct rooms, so
 *     it contributes `min` slots; a maximum bipartite matching of slots to matching rooms
 *     (Kuhn augmenting paths) credits as many of those needs as the plan can meet at once.
 *     Slots are tried in entry order, so an earlier slot, once matched, stays matched
 *     (it may be moved to another room, never dropped). Each slot ranks its candidates as
 *     the rooms its entry would have claimed on its own — rooms no EARLIER entry
 *     matches — then the rest, each group in room order; it takes the first FREE room
 *     in that ranking, and only when none is free walks an augmenting path.
 *  2. **Leftovers.** Every room the matching did not use goes to the FIRST entry that matches it.
 *
 *  A room's first matching entry is the one the old greedy pass handed it to, so when
 *  greedy already met every `min` the matching only picks rooms greedy gave the same
 *  entry, and phase 2 hands back the rest — the claims are exactly greedy's. They
 *  differ only when greedy would let a concept swallow a room a later concept needs (rooms
 *  `uses storage` and `uses utility` share a room_type, so greedy lets `storage` claim
 *  both, starving `utility`). */
export function claimByConcept(entries: readonly { need: RoomNeed; matches: readonly number[] }[], roomCount: number) {
  // The first entry that matches each room — its greedy owner.
  const firstOwner = new Array<number>(roomCount).fill(-1);
  entries.forEach((e, k) => {
    for (const ri of e.matches) if (firstOwner[ri] === -1) firstOwner[ri] = k;
  });

  // Phase 1 — Kuhn's algorithm. `prefs[k]` lists entry k's candidate rooms in
  // preference order: the rooms it owns, then the rooms an earlier entry owns.
  const prefs = entries.map((e, k) => [
    ...e.matches.filter((ri) => firstOwner[ri] === k),
    ...e.matches.filter((ri) => firstOwner[ri] !== k),
  ]);
  const slotOwner: number[] = []; // slot → position in `entries`
  entries.forEach((e, k) => {
    // Beyond the number of candidates no additional slot can ever match.
    const slots = Math.min(e.need.min, e.matches.length);
    chargeSteps(slots);
    for (let n = 0; n < slots; n++) slotOwner.push(k);
  });
  const roomSlot = new Array<number>(roomCount).fill(-1); // room → matched slot
  const tryAugment = (slot: number, seen: boolean[], slots = roomSlot, spares?: number[]): boolean => {
    const cands = spares ?? prefs[slotOwner[slot]!]!;
    chargeSteps(2 * cands.length);
    // A free room first, so a claim is only moved when no free room will do.
    for (const ri of cands) {
      if (!seen[ri] && slots[ri] === -1) {
        slots[ri] = slot;
        return true;
      }
    }
    for (const ri of cands) {
      if (seen[ri]) continue;
      seen[ri] = true;
      const held = slots[ri]!;
      if (held >= 0 && tryAugment(held, seen, slots)) {
        slots[ri] = slot;
        return true;
      }
    }
    return false;
  };
  for (let slot = 0; slot < slotOwner.length; slot++) {
    chargeSteps(roomCount);
    tryAugment(slot, new Array<boolean>(roomCount).fill(false));
  }

  // Try surplus slots last, before leftovers. An augmenting path may move any earlier
  // claim but cannot drop one. All surplus slots have the same candidates, so a hall
  // already set aside (-2) never needs to move. Keep the actual claims untouched.
  const canSpare = (halls: number[], count: number): boolean => {
    chargeSteps(roomCount);
    const slots = roomSlot.slice();
    for (let i = 0; i < count; i++) {
      chargeSteps(roomCount + 1);
      if (!tryAugment(-2, new Array<boolean>(roomCount).fill(false), slots, halls)) return false;
    }
    return true;
  };

  // Phase 2 — each room's claimant: its matched slot's entry, else its first owner.
  const owners = roomSlot.map((slot, ri) => (slot !== -1 ? slotOwner[slot]! : firstOwner[ri]!));
  return { owners, canSpare };
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** What sorting `n` items by `text` characters in all can compare. It does not depend on their order, so
 *  neither does the point where the steps run out. */
const chargeSort = (n: number, text: number): void => chargeSteps((n + text) * Math.ceil(Math.log2(n + 1)));

/** Indices of `rooms` in an order the source cannot choose: storey, extent, then what the room is. The
 *  extent only orders the rooms, it places nothing. The id comes last, so a rename changes nothing unless
 *  two rooms agree in all the rest. */
export function roomOrder(rooms: readonly { room: RoomSummary; storey: number }[]): number[] {
  chargeSteps(rooms.length);
  const usesText = rooms.map(({ room }) => room.uses.join());
  chargeSort(
    rooms.length,
    rooms.reduce((n, { room: r }, i) => n + (r.label ?? "").length + r.id.length + usesText[i]!.length, 0),
  );
  return rooms
    .map((_, i) => i)
    .sort((i, j) => {
      const { room: a, storey: s } = rooms[i]!;
      const { room: b, storey: t } = rooms[j]!;
      return (
        s - t ||
        a.bbox.x - b.bbox.x ||
        a.bbox.y - b.bbox.y ||
        a.bbox.w - b.bbox.w ||
        a.bbox.h - b.bbox.h ||
        a.area_m2 - b.area_m2 ||
        byText(a.label ?? "", b.label ?? "") ||
        byText(a.room_type, b.room_type) ||
        byText(usesText[i]!, usesText[j]!) ||
        byText(a.id, b.id)
      );
    });
}

/** What an entry asks, as text: equal for two entries exactly when they are interchangeable. */
function askText({ need, asks }: Entry): string {
  const words = asks.reduce(
    (n, { ask }) => n + ("source" in ask ? ask.source.length : 0) + ("category" in ask ? ask.category.length : 0) + 40,
    need.concept.length,
  );
  chargeSteps(words);
  return JSON.stringify([
    need.concept,
    need.min,
    need.max,
    ...asks.map(({ ask: a }) =>
      a.kind === "room-area"
        ? [a.min, a.minM2, a.maxM2, a.source]
        : [a.kind, a.min, a.max, a.kind === "room-windows" ? a.facing : a.category],
    ),
  ]);
}

/** Indices of `entries` in an order the brief cannot choose, and each entry's text. */
export function askOrder(entries: readonly Entry[]): { order: number[]; text: string[] } {
  const text = entries.map(askText);
  chargeSort(
    entries.length,
    text.reduce((n, t) => n + t.length, 0),
  );
  return { order: entries.map((_, i) => i).sort((i, j) => byText(text[i]!, text[j]!)), text };
}
