/** Seeded plans and briefs for the room matching of an intent check (RM9.684b), judged a second way. */
import { describe, type Intent, intentScope, validateIntent } from "../../src/index.js";

const source = "brief";
type Entry = NonNullable<Intent["roomsInclude"]>[number];

export const room = (id: string, x: number, width: number, label: string): string =>
  `room id=${id} at (${x},0) size ${width}x4000 label "${label}"`;

/** What each entry of a brief gets, in the brief's order: its checks, then its rooms' net reading. */
export function verdicts(
  src: string,
  roomsInclude: Entry[],
  rooms?: number,
  result = validateIntent(src, { rooms, roomsInclude }),
): string[][] {
  const brief = { ...(rooms === undefined ? {} : { rooms }), roomsInclude };
  const { bases } = intentScope(src, brief, result);
  const out: string[][] = roomsInclude.map(() => []);
  let k = -1;
  for (const a of result.assertions) {
    if (a.predicate.kind === "room-exists") k++;
    if (k >= 0) out[k]!.push(`${a.pass} ${a.detail}`);
  }
  const areas = roomsInclude.flatMap((e, i) => (e.areaM2 ? [i] : []));
  bases.forEach((b, i) => {
    out[areas[i]!]?.push(JSON.stringify([...(b.net ?? [])].sort((x, y) => (x.room < y.room ? -1 : 1))));
  });
  return out;
}

/** mulberry32: a whole number below `n`. */
export function seeded(seed: number): (n: number) => number {
  let s = seed;
  return (n) => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

/** The labels drawn, with the concepts each answers. */
const NAMES: [label: string, concepts: string[]][] = [
  ["Bedroom", ["bedroom", "master-bedroom"]],
  ["Master Bedroom", ["bedroom", "master-bedroom"]],
  ["Living Room", ["living-room"]],
  ["Living Hall", ["living-room", "hall"]],
  ["Hall", ["hall"]],
  ["WC", ["wc", "bathroom"]],
];
const isHall = (label: string): boolean => label.includes("Hall");

interface Drawn {
  id: string;
  width: number;
  label: string;
  concepts: string[];
  windows: number;
  beds: number;
  net: number;
}

/** The pre-RM9.684 assignment, kept for comparison with 1.82.0. */
export function previousOwners(drawn: Pick<Drawn, "concepts">[], entries: Entry[]): number[] {
  const matches = entries.map((e) => drawn.flatMap((r, i) => (r.concepts.includes(e.concept) ? [i] : [])));
  const first = drawn.map((_, r) => matches.findIndex((m) => m.includes(r)));
  const prefs = matches.map((m, k) => [...m.filter((r) => first[r] === k), ...m.filter((r) => first[r] !== k)]);
  const slots = entries.flatMap((e, k) =>
    Array.from({ length: Math.min(e.count?.min ?? 1, matches[k]!.length) }, () => k),
  );
  const held = drawn.map(() => -1);
  const seat = (slot: number, seen: Set<number>): boolean => {
    const mine = prefs[slots[slot]!]!;
    const free = mine.find((r) => !seen.has(r) && held[r] === -1);
    if (free !== undefined) {
      held[free] = slot;
      return true;
    }
    for (const r of mine) {
      if (seen.has(r)) continue;
      seen.add(r);
      if (seat(held[r]!, seen)) {
        held[r] = slot;
        return true;
      }
    }
    return false;
  };
  for (let slot = 0; slot < slots.length; slot++) seat(slot, new Set());
  return held.map((slot, r) => (slot === -1 ? first[r]! : slots[slot]!));
}

/** Counts filled, checks met and checks asked, for one assignment, from the drawn facts alone. */
function grade(
  drawn: Drawn[],
  entries: Entry[],
  owners: number[],
): { filled: number; met: number; net: number; asked: number } {
  const g = { filled: 0, met: 0, net: 0, asked: 0 };
  const check = (ok: boolean) => {
    g.asked++;
    if (ok) g.met++;
  };
  const within = (n: number, b: { min?: number; max?: number }, least: number) =>
    n >= (b.min ?? least) && n <= (b.max ?? Number.POSITIVE_INFINITY);
  entries.forEach((e, k) => {
    const mine = drawn.filter((_, r) => owners[r] === k);
    const min = e.count?.min ?? 1;
    g.filled += Math.min(min, mine.length);
    check(within(mine.length, e.count ?? {}, 1));
    if (e.areaM2) {
      const band = e.areaM2;
      check(mine.filter((r) => within(r.width / 250, band, 0)).length >= min);
      if (mine.filter((r) => within(r.net, band, 0)).length >= min) g.net++;
    }
    if (e.windows)
      check(
        within(
          mine.reduce((n, r) => n + r.windows, 0),
          e.windows,
          1,
        ),
      );
    for (const f of e.fixtures ?? [])
      check(
        within(
          mine.reduce((n, r) => n + r.beds, 0),
          f,
          1,
        ),
      );
  });
  return g;
}

/** Every assignment of rooms to matching entries, with up to `spares` halls left out: the best grade. */
function best(drawn: Drawn[], entries: Entry[], spares: number) {
  let top: ReturnType<typeof grade> | undefined;
  let filledWithSpare = -1;
  const owners: number[] = [];
  const go = (r: number, left: number): void => {
    if (r === drawn.length) {
      const g = grade(drawn, entries, owners);
      if (left === 0) filledWithSpare = Math.max(filledWithSpare, g.filled);
      if (!top || (g.filled - top.filled || g.met - top.met || g.net - top.net) > 0) top = g;
      return;
    }
    const { concepts, label } = drawn[r]!;
    const options = entries.flatMap((e, k) => (concepts.includes(e.concept) ? [k] : []));
    if (options.length === 0) options.push(-1);
    else if (left > 0 && isHall(label)) options.push(-2);
    for (const k of options) {
      owners[r] = k;
      go(r + 1, k === -2 ? left - 1 : left);
    }
  };
  go(0, spares);
  return { ...top!, canSpare: filledWithSpare === top!.filled };
}

/**
 * Judge `briefs` seeded briefs starting at `from`, with rooms and entries reordered, and
 * compare with every assignment and with the previous one. `wrong` holds the first few briefs that differ.
 * `fewer` counts briefs no assignment passes where a better miss exists: the design's known gap, as no
 * bounded method finds the best miss every time.
 */
export function compare(seed: number, briefs: number, from = 0) {
  const pick = seeded(seed);
  const shuffled = <T>(xs: T[]): T[] =>
    xs
      .map((x) => [pick(1 << 20), x] as const)
      .sort((a, b) => a[0] - b[0])
      .map((x) => x[1]);
  const seen = { passing: 0, failing: 0, gained: 0, fewer: 0, wrong: [] as string[] };
  for (let i = 0; i < from + briefs; i++) {
    let x = 0;
    const lines: string[] = [];
    const items: string[] = [];
    const drawn: Drawn[] = Array.from({ length: 2 + pick(5) }, (_, r) => {
      const [label, concepts] = NAMES[pick(NAMES.length)]!;
      const d = {
        id: `r${r}`,
        width: 2500 + 500 * pick(4),
        label,
        concepts,
        windows: pick(3),
        beds: pick(3) >> 1,
        net: 0,
      };
      lines.push(room(d.id, x, d.width, label));
      for (let w = 0; w < d.windows; w++) items.push(`window on ${d.id}.top at ${600 + 1000 * w} from start width 600`);
      if (d.beds) items.push(`furniture bed at (${x + 300},1000) size 1200x2000 in ${d.id}`);
      x += d.width;
      return d;
    });
    const draw = (order: string[]) =>
      `plan "P" {\n${[...order, "walls from rooms exterior 200 partition 100", ...items].join("\n")}\n}`;
    // Reproduce the seed up to this batch without measuring the previous batches.
    // No random draw depends on the geometry or the measured areas.
    const src = draw(lines);
    if (i >= from) {
      const summary = describe(src);
      if (!summary.ok) throw new Error(src);
      for (const r of summary.rooms) drawn.find((d) => d.id === r.id)!.net = r.net_area_m2!;
    }

    const entries = shuffled(drawn)
      .slice(0, 1 + pick(drawn.length))
      .map((r): Entry => {
        const e: Entry = { concept: r.concepts[pick(r.concepts.length)]! };
        const [count, area, windows] = [pick(6), pick(5), pick(5)];
        if (count < 2) e.count = count ? { min: 2 } : { max: 1 + pick(2) };
        if (area === 0) e.areaM2 = { min: Math.floor(r.net), source };
        if (area === 1) e.areaM2 = { max: r.width / 250, source };
        if (windows < 2 && r.windows) e.windows = { min: windows ? 1 : r.windows };
        if (windows === 2) e.windows = { min: 0, max: r.windows };
        if (r.beds && pick(2)) e.fixtures = [{ category: "bed", min: 1 }];
        return e;
      });
    const rooms = pick(2) ? drawn.length - pick(2) : undefined;
    const drawnOrder = shuffled(entries.map((_, k) => k));
    const reordered = draw(shuffled(lines));
    if (i < from) continue;

    // Enumerate the choices with and without a spare. Setting one hall aside must
    // leave just as many requested slots filled. An unmatched hall is already spare.
    const free = drawn.some((r) => isHall(r.label) && !entries.some((e) => r.concepts.includes(e.concept)));
    const spares = rooms !== undefined && rooms < drawn.length && !free ? 1 : 0;
    const possible = best(drawn, entries, spares);
    const counted = possible.canSpare;
    const top = counted ? possible : best(drawn, entries, 0);
    const was = grade(drawn, entries, previousOwners(drawn, entries));
    const result = validateIntent(src, { rooms, roomsInclude: entries });
    const got = verdicts(src, entries, rooms, result);
    const met = got.flat().filter((l) => l.startsWith("true")).length;
    const say = (what: string) =>
      seen.wrong.length < 3 && seen.wrong.push(`${what}\n${draw(lines)}\n${JSON.stringify({ rooms, entries })}`);
    if (met > top.met) say(`${met} checks met, ${top.met} possible of ${top.asked}`);
    if (met < top.met) seen.fewer++;
    if (result.ok !== (counted && top.met === top.asked)) say("ok differs");
    if (was.met === was.asked && met < top.asked) say("lost");
    if (was.met < was.asked && met === top.asked) seen.gained++;
    if (met === top.asked) seen.passing++;
    else seen.failing++;

    // Entries that ask the same are interchangeable: the first of them in the brief gets the first rooms.
    const text = entries.map((e) => JSON.stringify(e));
    const order = drawnOrder.map((k, at) => {
      const nth = drawnOrder.slice(0, at).filter((j) => text[j] === text[k]).length;
      return text.flatMap((t, j) => (t === text[k] ? [j] : []))[nth]!;
    });
    const again = verdicts(
      reordered,
      order.map((k) => entries[k]!),
      rooms,
    );
    if (order.some((k, at) => again[at]!.join() !== got[k]!.join())) say("the order changed it");
  }
  return seen;
}
