/** RM9.684a: the order rooms and requirements are read in, and the counts every room check shares. */
import { describe as suite, expect, it } from "vitest";
import { compileIntent, describe, type Intent } from "../src/index.js";
import {
  askOrder,
  missBy,
  missRooms,
  type Offer,
  readEntries,
  type RoomAsk,
  roomOrder,
  tally,
} from "../src/intent-rooms.js";
import type { RoomSummary, SceneSummary } from "../src/describe.js";

const source = "brief";
/** Every order of a short list. */
const orders = <T>(xs: readonly T[]): T[][] =>
  xs.length < 2
    ? [[...xs]]
    : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((o) => [x, ...o]));

const storeyed = (s: SceneSummary) =>
  (s.levels ?? [s]).flatMap(({ rooms }, storey) => rooms.map((room) => ({ room, storey })));

suite("the order of rooms", () => {
  const read = (rooms: string[], upper: string) => {
    const at = storeyed(describe(`plan "P" {\nlevel 0 {\n${rooms.join("\n")}\n}\nlevel 1 {\n${upper}\n}\n}`));
    return roomOrder(at).map((i) => at[i]!);
  };
  // Two rooms on one outline (told apart by label), a bare label, a Chinese one, and an id used on both storeys.
  const rooms = [
    'room id=a at (0,0) size 3000x4000 label "卧室"',
    'room id=b at (0,0) size 3000x4000 label "Bedroom"',
    'room id=c at (3000,0) size 3000x4000 label ""',
    "room id=d at (0,4000) size 3000x4000",
  ];
  const upper = 'room id=a at (-9000,0) size 3000x4000 label "Study"';

  it("is the same for every order of the source, lowest storey first", () => {
    const all = orders(rooms).map((o) => read(o, upper).map(({ room, storey }) => `${storey}${room.id}`));
    expect(all).toHaveLength(24);
    for (const o of all) expect(o).toEqual(["0b", "0a", "0d", "0c", "1a"]);
  });

  it("does not read the id while anything else tells two rooms apart", () => {
    const renamed = rooms.map((r, i) => r.replace(/id=./, `id=z${9 - i}`));
    expect(read(renamed, upper).map((x) => x.room.label)).toEqual(read(rooms, upper).map((x) => x.room.label));
    const twins = ["q", "p"].map((id) => `room id=${id} at (0,0) size 3000x4000 label "A"`);
    expect(read(twins, upper).map((x) => x.room.id)).toEqual(["p", "q", "a"]);
  });
});

suite("the order of requirements", () => {
  const entries: NonNullable<Intent["roomsInclude"]> = [
    { concept: "bedroom", areaM2: { min: 12, source } },
    { concept: "bedroom", windows: { min: 1, facing: "S" } },
    { concept: "bedroom", windows: { min: 1 } },
    { concept: "bedroom", fixtures: [{ category: "bed", max: 1 }] },
  ];
  const read = (roomsInclude: typeof entries) => {
    const { order, text } = askOrder(readEntries(compileIntent({ roomsInclude }), []));
    return order.map((i) => [text[i], roomsInclude[i]] as const);
  };

  it("is the same for every order of the brief, and tells different requirements apart", () => {
    const first = read(entries);
    expect(new Set(first.map(([text]) => text)).size).toBe(entries.length);
    for (const o of orders(entries)) expect(read(o)).toEqual(first);
  });

  it("gives equal text to equal requirements only", () => {
    const [a, b] = read([entries[0]!, structuredClone(entries[0]!)]);
    expect(a![0]).toBe(b![0]);
  });

  it("gives an ask to the nearest requirement before it that names its concept", () => {
    const list = compileIntent({ roomsInclude: [entries[0]!, { concept: "hall", windows: {} }, entries[2]!] });
    const orphan = list.splice(1, 1)[0]!;
    const read = readEntries([orphan, ...list], []);
    expect(read.map((e) => [e.at, e.asks.map((x) => x.at)])).toEqual([
      [1, []],
      [2, [3]],
      [4, [5]],
    ]);
  });
});

suite("what rooms offer together", () => {
  const [a, b] = ["a", "b"].map((id) => ({ id }) as RoomSummary) as [RoomSummary, RoomSummary];
  const shared = {};
  const offers = new Map<RoomSummary, Offer>([
    [a, { n: 1, windows: [shared, {}], doors: [{}] }],
    [b, { n: 2, windows: [shared], roof: [{}] }],
  ]);

  it("counts a shared window once, and pieces in every room", () => {
    expect(tally([a, b], offers)).toEqual({ n: 3, windows: 2, doors: 1, roof: 1 });
    expect(tally([b], offers)).toEqual({ n: 2, windows: 1, doors: 0, roof: 1 });
    expect(tally([], offers)).toEqual({ n: 0, windows: 0, doors: 0, roof: 0 });
  });

  it("measures the distance to a bound, 0 exactly when the check holds", () => {
    const windows = (min: number, max?: number) =>
      missBy({ kind: "room-windows", concept: "x", min, max, gate: true } as RoomAsk, tally([a, b], offers));
    // Four openings in all. Two of them are windows, and only those count against a maximum above 0.
    expect([windows(4), windows(6), windows(0, 2), windows(0, 1), windows(0, 0)]).toEqual([0, 2, 0, 1, 4]);
    const need = { kind: "room-exists", concept: "x", min: 2, max: 3, gate: true } as const;
    expect([0, 1, 2, 3, 5].map((n) => missRooms(need, n))).toEqual([2, 1, 0, 0, 2]);
    expect(missRooms({ ...need, min: Number.NaN }, 2)).not.toBe(0);
  });
});
