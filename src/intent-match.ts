/**
 * The matching of a brief's `roomsInclude` entries to the drawn rooms by what each room offers (RM9.684b).
 * `room-matching.md` has the reasons.
 *
 * A minimum-cost matching fills the entries' `count.min`, then single moves and swaps improve it. Where that
 * leaves a check to gain, they start once more from the matching by concept alone. Of two
 * assignments the better one fills more of the counts, then meets more checks, then is nearer to the checks
 * it misses, then has more area bands that also hold on the net area. {@link ceiling} bounds what any
 * assignment can meet, so a brief the plan cannot satisfy ends there instead of being searched.
 *
 * No bounded method always finds the best assignment (it can state 3-partition). Work is charged to the step
 * meter (`src/expr.ts`) before it runs, and {@link matchRooms} hands over each complete assignment as it
 * finds it, so a caller whose steps run out keeps the last one.
 */

import type { RoomSummary } from "./describe.js";
import { chargeSteps } from "./expr.js";
import {
  claimByConcept,
  missBy,
  missRooms,
  type Offer,
  type Offers,
  type RoomAsk,
  type RoomNeed,
  tally,
} from "./intent-rooms.js";

/** A room's entry in an {@link Owners}: none, or left out as the surplus hall the room count excuses. */
const NONE = -1;
const SPARE = -2;
/** Per room, the position of its entry. */
type Owners = number[];

export interface MatchEntry {
  need: RoomNeed;
  /** Indices into `rooms`, ascending, and the same rooms in any order. */
  matches: readonly number[];
  every: readonly RoomSummary[];
  /** Its asks with what its matching rooms offer. An ask no room could answer is left out. */
  asks: readonly { ask: RoomAsk; offers: Offers }[];
}

export interface MatchInput {
  rooms: readonly RoomSummary[];
  entries: readonly MatchEntry[];
  /** Entries with equal text ask the same thing. Equal ones are adjacent. */
  text: readonly string[];
  /** Rooms that may be left out, and how many of them. */
  halls: readonly boolean[];
  spares: number;
}

/** What one entry gets from its rooms. `miss` is the distance over all its checks. */
interface Worth {
  filled: number;
  met: number;
  miss: number;
  net: number;
}

const worse = (a: Worth, b: Worth): boolean =>
  (a.filled - b.filled || a.met - b.met || b.miss - a.miss || a.net - b.net) < 0;
const plus = (a: Worth, b: Worth): Worth => ({
  filled: a.filled + b.filled,
  met: a.met + b.met,
  miss: a.miss + b.miss,
  net: a.net + b.net,
});

/** What tallying one room's offer reads. */
const size = (o: Offer | undefined): number =>
  1 + (o?.windows?.length ?? 0) + (o?.doors?.length ?? 0) + (o?.roof?.length ?? 0);

export function matchRooms(input: MatchInput, found: (owners: Owners) => void): void {
  const { rooms, halls, text } = input;
  const R = rooms.length;
  const E = input.entries.length;
  // One more than the plan holds is as far out of reach as any larger request, and keeps distances small.
  const cap = (min: number, held: number): number => Math.min(min, held + 1);
  const entries = input.entries.map((e) => {
    chargeSteps(e.asks.length + 1);
    return { matches: e.matches, need: { ...e.need, min: cap(e.need.min, e.matches.length) } };
  });
  const asks = input.entries.map(({ every, asks: list }) =>
    list.map(({ ask, offers }) => {
      chargeSteps(every.reduce((n, r) => n + size(offers.get(r)), 0));
      const t = tally(every, offers);
      const held = ask.kind === "room-area" ? every.length : t.n + t.windows + t.doors + t.roof;
      return { ask: { ...ask, min: cap(ask.min, held) }, offers };
    }),
  );

  /** Hand an assignment over. Entries that ask the same get their sets in room order, so which of them has
   *  which set is settled too. */
  const report = (owners: readonly number[]): void => {
    chargeSteps(2 * R + E);
    const rank = new Map<number, number>();
    const next = new Map<string, number>();
    const start = new Map<string, number>();
    text.forEach((t, k) => {
      if (!start.has(t)) start.set(t, k);
    });
    found(
      owners.map((k) => {
        if (k < 0) return k;
        const t = text[k]!;
        if (!rank.has(k)) {
          rank.set(k, start.get(t)! + (next.get(t) ?? 0));
          next.set(t, (next.get(t) ?? 0) + 1);
        }
        return rank.get(k)!;
      }),
    );
  };
  const { owners: plain } = claimByConcept(entries, R);
  report(plain);

  // `can[k][r]`: entry k matches room r. `weight`: what tallying the room for the entry reads.
  chargeSteps(3 * R * E);
  const can = entries.map((e) => {
    const row = new Array<boolean>(R).fill(false);
    for (const r of e.matches) row[r] = true;
    return row;
  });
  const weight = entries.map((e, k) => {
    const row = new Array<number>(R).fill(0);
    chargeSteps(e.matches.length * asks[k]!.length);
    for (const r of e.matches) row[r] = asks[k]!.reduce((n, { offers }) => n + size(offers.get(rooms[r]!)), 1);
    return row;
  });

  const worth = (k: number, set: readonly number[]): Worth => {
    const { need } = entries[k]!;
    chargeSteps(set.reduce((n, r) => n + weight[k]![r]!, 1 + asks[k]!.length));
    const held = set.map((r) => rooms[r]!);
    let miss = missRooms(need, set.length);
    let met = miss === 0 ? 1 : 0;
    let net = 0;
    for (const { ask, offers } of asks[k]!) {
      const by = missBy(ask, tally(held, offers));
      miss += by;
      if (by === 0) met++;
      if (ask.kind === "room-area" && held.filter((r) => offers.get(r)?.net).length >= ask.min) net++;
    }
    return { filled: Math.min(set.length, need.min), met, miss, net };
  };

  // Seed: each entry's `count.min`, by the cheapest augmenting path over entries.
  const alone = entries.map((e, k) => {
    chargeSteps(e.matches.reduce((n, r) => n + weight[k]![r]!, 0));
    // A room outside the net band costs less than any missed check, however long the path.
    const cost = new Array<number>(R).fill(0);
    for (const r of e.matches)
      for (const { ask, offers } of asks[k]!) {
        const o = offers.get(rooms[r]!);
        // Where the entry has more rooms to come, a minimum only asks this one to add something.
        const need = entries[k]!.need.min > 1 ? ({ ...ask, min: Math.min(ask.min, 1) } as RoomAsk) : ask;
        cost[r]! += (missBy(need, tally([rooms[r]!], offers)) > 0 ? R + 1 : 0) + (o?.net === false ? 1 : 0);
      }
    return cost;
  });
  const spare = (r: number): boolean => input.spares > 0 && halls[r]!;
  // How many entries match each room, and one more where it may be left out. Of two rooms that cost the same,
  // a seat takes the less contested one.
  const rivals = rooms.map((_, r) => can.reduce((n, row) => n + (row[r] ? 1 : 0), spare(r) ? 1 : 0));
  const owner: Owners = new Array<number>(R).fill(NONE);
  const seat = (start: number): boolean => {
    chargeSteps(2 * E + R);
    const dist = new Array<number>(E).fill(Number.POSITIVE_INFINITY);
    /** The room entry k gives up on the path, and the entry that takes it. */
    const via: { room: number; to: number }[] = [];
    dist[start] = 0;
    for (let moved = true, pass = 0; moved && pass < E; pass++) {
      moved = false;
      for (let k = 0; k < E; k++) {
        if (dist[k] === Number.POSITIVE_INFINITY) continue;
        chargeSteps(entries[k]!.matches.length);
        for (const r of entries[k]!.matches) {
          const o = owner[r]!;
          if (o === k || o === NONE) continue;
          const cost = dist[k]! + alone[k]![r]! - alone[o]![r]!;
          if (cost < dist[o]!) {
            dist[o] = cost;
            via[o] = { room: r, to: k };
            moved = true;
          }
        }
      }
    }
    // The free room the path ends at.
    let end = { cost: Number.POSITIVE_INFINITY, room: NONE, to: NONE };
    for (let k = 0; k < E; k++) {
      if (dist[k] === Number.POSITIVE_INFINITY) continue;
      chargeSteps(entries[k]!.matches.length);
      for (const r of entries[k]!.matches) {
        if (owner[r] !== NONE) continue;
        const cost = dist[k]! + alone[k]![r]!;
        if (cost < end.cost || (cost === end.cost && rivals[r]! < rivals[end.room]!)) end = { cost, room: r, to: k };
      }
    }
    if (end.room === NONE) return false;
    let { room, to } = end;
    while (to !== start) {
      owner[room] = to;
      ({ room, to } = via[to]!);
    }
    owner[room] = start;
    return true;
  };
  entries.forEach((e, k) => {
    // A slot that finds no room now never will, nor will the entry's next one.
    for (let n = 0; n < Math.min(e.need.min, e.matches.length) && seat(k); n++);
  });

  // Every other room goes to the entry it helps most.
  const held = entries.map((_, k) => owner.flatMap((o, r) => (o === k ? [r] : [])));
  const now = held.map((set, k) => worth(k, set));
  for (let r = 0; r < R; r++) {
    if (owner[r] !== NONE) continue;
    let best: { k: number; gain: Worth; worth: Worth } | undefined;
    for (let k = 0; k < E; k++) {
      if (!can[k]![r]) continue;
      const w = worth(k, [...held[k]!, r]);
      const n = now[k]!;
      const gain = { filled: w.filled - n.filled, met: w.met - n.met, miss: w.miss - n.miss, net: w.net - n.net };
      if (!best || worse(best.gain, gain)) best = { k, gain, worth: w };
    }
    if (!best) continue;
    owner[r] = best.k;
    held[best.k]!.push(r);
    now[best.k] = best.worth;
  }

  const top = ceiling();
  const done = (): boolean => {
    const met = now.reduce((n, w) => n + w.met, 0);
    return met >= top.met && (met < top.checks || now.reduce((n, w) => n + w.net, 0) >= top.net);
  };
  const settled = (k: number): boolean =>
    now[k]!.miss === 0 && now[k]!.net === asks[k]!.filter((a) => a.ask.kind === "room-area").length;
  let left = 0;
  const none: Worth = { filled: 0, met: 0, miss: 0, net: 0 };
  let best: Worth = { ...none, filled: -1 };
  const note = (): void => {
    chargeSteps(E);
    const all = now.reduce(plus, none);
    if (!worse(best, all)) return;
    best = all;
    report(owner);
  };
  /** Give each room to an entry, all at once. Kept only when it is better. */
  const move = (...to: readonly [room: number, k: number][]): boolean => {
    const touched = [...new Set(to.flatMap(([r, k]) => [owner[r]!, k]))].filter((k) => k !== SPARE);
    if (touched.every(settled)) return false;
    chargeSteps(touched.reduce((n, k) => n + held[k]!.length + to.length, 0));
    const sets = touched.map((k) => [
      ...held[k]!.filter((x) => !to.some(([r]) => r === x)),
      ...to.flatMap(([r, t]) => (t === k ? [r] : [])),
    ]);
    const next = sets.map((set, i) => worth(touched[i]!, set));
    if (!worse(touched.map((k) => now[k]!).reduce(plus, none), next.reduce(plus, none))) return false;
    touched.forEach((k, i) => {
      held[k] = sets[i]!;
      now[k] = next[i]!;
    });
    for (const [r, k] of to) {
      left += (k === SPARE ? 1 : 0) - (owner[r] === SPARE ? 1 : 0);
      owner[r] = k;
    }
    note();
    return true;
  };
  const fits = (k: number, r: number): boolean => (k === SPARE ? halls[r]! : can[k]![r]!);
  /** Moves and swaps, until the ceiling or until none helps. */
  const improve = (): void => {
    note();
    for (let moved = true; moved && !done(); ) {
      moved = false;
      for (let r = 0; r < R; r++) {
        if (owner[r] === NONE) continue;
        chargeSteps(E + 1 + R);
        for (let k = SPARE; k < E; k++) {
          if (k === NONE || k === owner[r] || !fits(k, r)) continue;
          const room = k !== SPARE || left < input.spares;
          if (room && move([r, k])) moved = true;
          // A hall that is left out, or no longer is, makes room for another one behind it.
          else if (k === SPARE ? room : owner[r] === SPARE) {
            const from = owner[r]!;
            chargeSteps(R);
            for (let q = 0; q < R && owner[r] === from; q++) {
              if (owner[q] === from || owner[q] === NONE || !fits(from, q)) continue;
              if (move([r, k], [q, from])) moved = true;
            }
          }
        }
        for (let q = r + 1; q < R; q++) {
          const [a, b] = [owner[r]!, owner[q]!];
          if (a === b || a === NONE || b === NONE || !fits(b, r) || !fits(a, q)) continue;
          if (move([r, b], [q, a])) moved = true;
        }
        if (done()) return;
      }
    }
  };
  improve();
  if (done()) return;
  // Single trades can stop short of an assignment that needs three at once. The other start often reaches it.
  chargeSteps(R * (E + 1));
  plain.forEach((k, r) => {
    owner[r] = k;
  });
  for (let k = 0; k < E; k++) {
    held[k] = owner.flatMap((o, r) => (o === k ? [r] : []));
    now[k] = worth(k, held[k]!);
  }
  left = 0;
  improve();

  /** The most checks any assignment can meet: each kind of check alone, over distinct rooms. */
  function ceiling(): { met: number; net: number; checks: number } {
    let met = 0;
    let net = 0;
    let checks = 0;
    /** Per kind of check, the entries that need a room of some sort and the rooms that are of it. */
    const kinds = new Map<string, { k: number; fit: number[] }[]>();
    const need = (kind: string, k: number, fit: number[]): void => {
      const list = kinds.get(kind) ?? [];
      list.push({ k, fit });
      kinds.set(kind, list);
    };
    entries.forEach((e, k) => {
      const every = e.matches.map((r) => rooms[r]!);
      // Rooms no other entry matches and nothing excuses are the entry's in every assignment.
      const own = e.matches.filter((r) => rivals[r] === 1).map((r) => rooms[r]!);
      chargeSteps(3 * e.matches.reduce((n, r) => n + weight[k]![r]!, 1));
      checks += 1 + asks[k]!.length;
      if (missRooms(e.need, every.length, own.length) === 0) {
        if (e.need.min > 0) need("rooms", k, [...e.matches]);
        else met++;
      }
      for (const { ask, offers } of asks[k]!) {
        if (missBy(ask, tally(every, offers), tally(own, offers)) === 0) {
          const gives = (r: number): boolean => size(offers.get(rooms[r]!)) + (offers.get(rooms[r]!)?.n ?? 0) > 1;
          if (ask.min > 0)
            need(ask.kind + (ask.kind === "room-fixtures" ? ask.category : ""), k, e.matches.filter(gives));
          else met++;
        }
        if (ask.kind !== "room-area") continue;
        const fit = e.matches.filter((r) => offers.get(rooms[r]!)?.net);
        if (fit.length < ask.min) continue;
        if (ask.min > 0) need("net", k, fit);
        else net++;
      }
    });
    for (const [kind, list] of kinds) {
      const taken = new Array<number>(R).fill(NONE);
      const place = (i: number, seen: Set<number>): boolean => {
        chargeSteps(1 + list[i]!.fit.length);
        for (const r of list[i]!.fit) {
          if (seen.has(r)) continue;
          seen.add(r);
          if (taken[r] !== NONE && !place(taken[r]!, seen)) continue;
          taken[r] = i;
          return true;
        }
        return false;
      };
      chargeSteps(R);
      // Two asks of one kind in one entry can share a room, so only the first of them needs its own.
      const placed = list.filter(({ k }, i) => (i > 0 && list[i - 1]!.k === k) || place(i, new Set())).length;
      if (kind === "net") net += placed;
      else met += placed;
    }
    return { met, net, checks };
  }
}
