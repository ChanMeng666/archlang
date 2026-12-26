/**
 * Which element a diagnostic is about (card RM2.3, the locating part of PS4.6). A diagnostic carries
 * a span, not an element id, so it is read back: the elements of the narrowest statement, in its own
 * file, that holds the span, and among several (a component placed more than once, a `for` body)
 * the one the diagnostic can be shown to mean. `impact` and `preview --review` both read it here.
 * Pure. The elements are indexed once per file (n log n in the statements); a diagnostic then climbs
 * the nesting of its statement (log n; every span when a plugin's spans cross). A repeated statement's
 * copies are indexed once, by instance and by id, and a diagnostic of it reads its own text against
 * those indexes: no diagnostic goes through the copies. The one pass over them that a quoted door,
 * window or opening asks for (the nearest room) is made once per pool of copies and connector, so its
 * cost is copies × the connectors quoted, not copies × diagnostics. `among` is that pool itself.
 */

import type { Diagnostic } from "./diagnostics.js";
import { ownerOfSpan } from "./diagnostic-owner.js";
import { distToPolygonEdge, pointInPolygon } from "./geometry/polygon.js";
import { roomRing } from "./geometry/room-ring.js";
import type { RDoor, ROpening, RRoom, RWindow, ResolvedElement } from "./ir.js";

/** What {@link diagnosticLocator} read for one diagnostic. */
export interface DiagnosticPlace {
  /** The first element, in element order, of the statement that holds the span; absent when none does. */
  first?: ResolvedElement;
  /** The one element the diagnostic is about. */
  element?: ResolvedElement;
  /** When the statement made several and nothing tells which: all that it could be. */
  among?: readonly ResolvedElement[];
  /** Every element the statement made, shared by all its diagnostics: its identity on one side. */
  copies?: readonly ResolvedElement[];
}

interface Held {
  e: ResolvedElement;
  copies: ResolvedElement[];
  start: number;
  end: number;
  up?: Held;
  /** Built the first time a diagnostic of a repeated statement asks, once per statement. */
  byInstance?: Map<string, ResolvedElement[]>;
}

const pushTo = <K>(m: Map<K, ResolvedElement[]>, k: K, e: ResolvedElement): void => {
  const list = m.get(k);
  if (list) list.push(e);
  else m.set(k, [e]);
};

/**
 * Reads the statement of one file that contains a span (the narrowest). Statements nest and never
 * cross, so the elements' spans are a forest: each is indexed once under the narrowest that holds it,
 * and a diagnostic climbs from the last span that starts at or before it. A plugin can give its
 * elements any span; when two cross or touch end to start, every span is read for each diagnostic.
 */
function statementReader(elements: readonly ResolvedElement[]): (start: number, end: number) => Held | undefined {
  const first = new Map<string, Held>();
  for (const e of elements) {
    if (!e.span) continue;
    const { start, end } = e.span;
    const key = `${start}:${end}`;
    const held = first.get(key);
    if (held) held.copies.push(e);
    else first.set(key, { e, copies: [e], start, end });
  }
  const spans = [...first.values()].sort((p, q) => p.start - q.start || q.end - p.end);
  let crossed = false;
  let open: Held | undefined;
  for (const h of spans) {
    while (open && open.end < h.start) open = open.up;
    if (open && open.end < h.end) crossed = true;
    h.up = open;
    open = h;
  }
  return (start, end) => {
    if (crossed) {
      let best: Held | undefined;
      for (const h of first.values()) {
        if (h.start > start || h.end < end) continue;
        if (!best || h.end - h.start < best.end - best.start) best = h;
      }
      return best;
    }
    let lo = 0;
    let hi = spans.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (spans[mid]!.start <= start) lo = mid + 1;
      else hi = mid;
    }
    let at: Held | undefined = spans[lo - 1];
    while (at && at.end < end) at = at.up;
    return at;
  };
}

/** The words a text puts between two quotation marks. */
export function* quotedWords(text: string): Generator<string> {
  const words = text.split('"');
  for (let k = 1; k + 1 < words.length; k += 2) yield words[k]!;
}

/**
 * A reader over the elements of one storey. For a diagnostic of a statement that made several
 * elements it names, in this order: the one in the diagnostic's own instance; the one it was raised on
 * (`src/diagnostic-owner.ts`; a diagnostic read back from JSON has no such record); the one whose id a
 * hint quotes, or, for a diagnostic of `compile()` (`quotesIds`), the message (a `lint` message quotes
 * labels, and a label can be spelled like another copy's id); the one tied room nearest the one door,
 * window or opening a hint quotes. Otherwise none: `among` lists what is left. A diagnostic that
 * says an instance is never laid at an element of another.
 */
export function diagnosticLocator(
  elements: readonly ResolvedElement[],
): (d: Diagnostic, quotesIds: boolean) => DiagnosticPlace {
  const byFile = new Map<string | undefined, ResolvedElement[]>();
  for (const e of elements) pushTo(byFile, e._file, e);
  const readers = new Map<string | undefined, ReturnType<typeof statementReader>>();
  let connectors: Map<string, ResolvedElement[]> | undefined;
  const connectorsNamed = (id: string): readonly ResolvedElement[] => {
    if (!connectors) {
      connectors = new Map();
      for (const e of elements)
        if (e.kind === "door" || e.kind === "opening" || e.kind === "window") pushTo(connectors, e.id, e);
    }
    return connectors.get(id) ?? [];
  };
  // Per pool of copies, read once however many diagnostics the statement has: whether all are rooms,
  // and the room nearest each connector a hint quotes (`null`: none, or a tie).
  const idsOf = new Map<readonly ResolvedElement[], Map<string, ResolvedElement[]>>();
  const allRooms = new Map<readonly ResolvedElement[], boolean>();
  const nearest = new Map<readonly ResolvedElement[], Map<ResolvedElement, ResolvedElement | null>>();
  const nearestRoom = (pool: readonly ResolvedElement[], connector: ResolvedElement): ResolvedElement | null => {
    let known = nearest.get(pool);
    if (!known) {
      known = new Map();
      nearest.set(pool, known);
    }
    let found = known.get(connector);
    if (found === undefined) {
      const at = (connector as RDoor | ROpening | RWindow).at;
      let near: ResolvedElement | undefined;
      let nearD = Infinity;
      let tie = false;
      for (const e of pool) {
        const ring = roomRing(e as RRoom);
        const dist = pointInPolygon(at.x, at.y, ring) ? 0 : distToPolygonEdge(at, ring);
        if (dist < nearD) {
          near = e;
          nearD = dist;
          tie = false;
        } else if (dist === nearD) tie = true;
      }
      found = near && !tie ? near : null;
      known.set(connector, found);
    }
    return found;
  };
  return (d, quotesIds) => {
    if (!d.span) return {};
    let read = readers.get(d.file);
    if (!read) {
      read = statementReader(byFile.get(d.file) ?? []);
      readers.set(d.file, read);
    }
    const held = read(d.span.start, d.span.end);
    if (!held) return {};
    const whole = { first: held.e, copies: held.copies };
    if (held.copies.length === 1) {
      const own = d.instance === undefined || held.e._instance === d.instance;
      return own ? { ...whole, element: held.e } : whole;
    }
    if (!held.byInstance) {
      held.byInstance = new Map();
      for (const e of held.copies) if (e._instance !== undefined) pushTo(held.byInstance, e._instance, e);
    }
    const inside = d.instance === undefined ? undefined : held.byInstance.get(d.instance);
    if (d.instance !== undefined && !inside) return whole;
    const pool = inside ?? held.copies;
    if (pool.length === 1) return { ...whole, element: pool[0] };
    let ids = idsOf.get(pool);
    if (!ids) {
      ids = new Map();
      for (const e of pool) pushTo(ids, e.id, e);
      idsOf.set(pool, ids);
    }
    // The element it was raised on, where that was recorded and is one of these.
    const owner = ownerOfSpan(d.span)?.id;
    const raisedOn = owner === undefined ? undefined : ids.get(owner);
    if (raisedOn?.length === 1) return { ...whole, element: raisedOn[0] };
    const hints = (d.hints ?? []).join("\n");
    for (const text of quotesIds ? [hints, d.message] : [hints]) {
      const named = new Set<ResolvedElement>();
      for (const word of quotedWords(text)) {
        // Two of one id cannot be told apart by it: the first two are enough to know.
        for (const e of (ids.get(word) ?? []).slice(0, 2)) named.add(e);
        if (named.size > 1) break;
      }
      if (named.size === 1) return { ...whole, element: [...named][0] };
    }
    // A hint that quotes a door or opening (the bottleneck of a walk, say) places the diagnostic:
    // the one tied room whose floor that connector stands on (nearest its outline).
    let rooms = allRooms.get(pool);
    if (rooms === undefined) {
      rooms = pool.every((e) => e.kind === "room");
      allRooms.set(pool, rooms);
    }
    if (rooms) {
      const quoted = new Set<ResolvedElement>();
      for (const word of quotedWords(hints)) {
        for (const e of connectorsNamed(word).slice(0, 2)) quoted.add(e);
        if (quoted.size > 1) break;
      }
      if (quoted.size === 1) {
        const near = nearestRoom(pool, [...quoted][0]!);
        if (near) return { ...whole, element: near };
      }
    }
    return { ...whole, among: pool };
  };
}
