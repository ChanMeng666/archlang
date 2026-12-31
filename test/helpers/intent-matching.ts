/** Seeded plans and briefs for the room matching of an intent check (RM9.684b), judged a second way. */
import { describe, type Intent, intentScope, validateIntent } from "../../src/index.js";

const source = "brief";
type Entry = NonNullable<Intent["roomsInclude"]>[number];

/** docs/intent.md: the minimum defaults to 1, or to 0 when the maximum is 0. Written here so the
 *  oracle does not import the product's `minimumRooms`. */
const least = (b?: { min?: number; max?: number }): number => b?.min ?? (b?.max === 0 ? 0 : 1);

/** Stable text for an entry: key order is not part of the ask. */
const canon = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(canon)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.keys(v as object)
            .sort()
            .map((k) => [k, canon((v as Record<string, unknown>)[k])]),
        )
      : v;

export const room = (id: string, x: number, width: number, label: string): string =>
  `room id=${id} at (${x},0) size ${width}x4000 label "${label}"`;

/** What each entry of a brief gets, in the brief's order: its checks, then its rooms' net reading. */
export function verdicts(src: string, roomsInclude: Entry[], rooms?: number): string[][] {
  const brief = { ...(rooms === undefined ? {} : { rooms }), roomsInclude };
  const result = validateIntent(src, brief);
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

/** The pre-RM9.684 assignment, kept for comparison with 1.82.0. The `?? 1` is 1.82.0's default;
 *  do not replace it with the later `{ max: 0 }` rule. */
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
    const min = least(e.count);
    g.filled += Math.min(min, mine.length);
    check(within(mine.length, e.count ?? {}, min));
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
          least(e.windows),
        ),
      );
    for (const f of e.fixtures ?? [])
      check(
        within(
          mine.reduce((n, r) => n + r.beds, 0),
          f,
          0,
        ),
      );
  });
  return g;
}

/** Every assignment of rooms to matching entries, with up to `spares` halls left out: the best grade. */
function best(drawn: Drawn[], entries: Entry[], spares: number) {
  let top: ReturnType<typeof grade> | undefined;
  const owners: number[] = [];
  const go = (r: number, left: number): void => {
    if (r === drawn.length) {
      const g = grade(drawn, entries, owners);
      if (!top || (g.filled - top.filled || g.met - top.met || g.net - top.net) > 0) top = g;
      return;
    }
    const { concepts, label } = drawn[r]!;
    const options = entries.flatMap((e, k) => (concepts.includes(e.concept) ? [k] : []));
    if (options.length === 0) options.push(-1);
    else if (left > 0 && isHall(label) && !entries.some((e) => e.count?.max === 0 && concepts.includes(e.concept)))
      options.push(-2);
    for (const k of options) {
      owners[r] = k;
      go(r + 1, k === -2 ? left - 1 : left);
    }
  };
  go(0, spares);
  return top!;
}

/**
 * Judge `briefs` seeded briefs over small seeded plans three times, with rooms and entries reordered, and
 * compare with every assignment and with the previous one. `wrong` holds the first few briefs that differ.
 * `fewer` counts briefs no assignment passes where a better miss exists: the design's known gap, as no
 * bounded method finds the best miss every time.
 *
 * The original sample is kept, then a second sample of the same size draws `max: 0` on room counts,
 * window counts and fixture counts (RM9.857). A brief whose product check meets more checks than
 * every assignment, whose `ok` differs, that loses a 1.82.0 pass, or whose verdicts change with
 * order, joins `wrong`. A brief that meets fewer checks than the exhaustive miss is counted in
 * `fewer` or `max0.fewer`. `max0` records how often each zero maximum was drawn.
 */
export function compare(seed: number, briefs: number) {
  const seen = {
    passing: 0,
    failing: 0,
    gained: 0,
    fewer: 0,
    wrong: [] as string[],
    max0: { count: 0, windows: 0, fixtures: 0, fewer: 0, passing: 0, failing: 0, countPassing: 0 },
  };
  judgeSample(seed, briefs, false, seen);
  judgeSample(seed ^ 0x9e3779b9, briefs, true, seen);
  return seen;
}

function judgeSample(
  seed: number,
  briefs: number,
  zero: boolean,
  seen: {
    passing: number;
    failing: number;
    gained: number;
    fewer: number;
    wrong: string[];
    max0: {
      count: number;
      windows: number;
      fixtures: number;
      fewer: number;
      passing: number;
      failing: number;
      countPassing: number;
    };
  },
) {
  const pick = seeded(seed);
  const shuffled = <T>(xs: T[]): T[] =>
    xs
      .map((x) => [pick(1 << 20), x] as const)
      .sort((a, b) => a[0] - b[0])
      .map((x) => x[1]);
  for (let i = 0; i < briefs; i++) {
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
    const summary = describe(draw(lines));
    for (const r of summary.rooms) drawn.find((d) => d.id === r.id)!.net = r.net_area_m2!;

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
        if (zero) {
          const z = pick(5);
          if (z === 0) e.count = { max: 0 };
          if (z === 1) e.windows = { max: 0 };
          if (z === 2) e.fixtures = [{ category: "bed", max: 0 }];
          if (z === 3) {
            e.count = { max: 0 };
            e.windows = { max: 0 };
          }
        }
        return e;
      });
    let countMax0 = false;
    for (const e of entries) {
      if (e.count?.max === 0) {
        seen.max0.count++;
        countMax0 = true;
      }
      if (e.windows?.max === 0) seen.max0.windows++;
      if (e.fixtures?.some((f) => f.max === 0)) seen.max0.fixtures++;
    }
    const rooms = pick(2) ? drawn.length - pick(2) : undefined;

    // Policy B: one hall more than the brief names is excused, and a hall no entry matches is that hall.
    const named = entries.reduce((n, e) => n + (e.concept === "hall" ? least(e.count) : 0), 0);
    const halls = drawn.filter((r) => isHall(r.label));
    const counted = rooms === undefined || rooms === drawn.length || halls.length > named;
    const free = halls.some((r) => !entries.some((e) => r.concepts.includes(e.concept)));
    const spares = rooms !== undefined && rooms < drawn.length && counted && !free ? 1 : 0;

    const top = best(drawn, entries, spares);
    const was = grade(drawn, entries, previousOwners(drawn, entries));
    const got = verdicts(draw(lines), entries, rooms);
    const met = got.flat().filter((l) => l.startsWith("true")).length;
    const say = (what: string) =>
      seen.wrong.length < 3 && seen.wrong.push(`${what}\n${draw(lines)}\n${JSON.stringify({ rooms, entries })}`);
    if (met > top.met) say(`${met} checks met, ${top.met} possible of ${top.asked}`);
    if (met < top.met) {
      if (zero) seen.max0.fewer++;
      else seen.fewer++;
    }
    if (validateIntent(draw(lines), { rooms, roomsInclude: entries }).ok !== (counted && top.met === top.asked))
      say("ok differs");
    if (was.met === was.asked && met < top.asked) say("lost");
    if (!zero && was.met < was.asked && met === top.asked) seen.gained++;
    if (met === top.asked) {
      if (zero) seen.max0.passing++;
      else seen.passing++;
      if (countMax0) seen.max0.countPassing++;
    } else if (zero) seen.max0.failing++;
    else seen.failing++;

    // Entries that ask the same are interchangeable: the first of them in the brief gets the first rooms.
    // Key order is not part of the ask: `{ windows, count }` and `{ count, windows }` are the same.
    const text = entries.map((e) => JSON.stringify(canon(e)));
    const drawnOrder = shuffled(entries.map((_, k) => k));
    const order = drawnOrder.map((k, at) => {
      const nth = drawnOrder.slice(0, at).filter((j) => text[j] === text[k]).length;
      return text.flatMap((t, j) => (t === text[k] ? [j] : []))[nth]!;
    });
    const again = verdicts(
      draw(shuffled(lines)),
      order.map((k) => entries[k]!),
      rooms,
    );
    if (order.some((k, at) => again[at]!.join() !== got[k]!.join())) say("the order changed it");
  }
}
