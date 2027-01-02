/** The walk's verdict is the plan's: the same however its rooms are spelt or ordered, and turned or mirrored (RM9.923). */
import { describe as group, expect, it } from "vitest";
import { lint } from "../src/index.js";
import { rng, shuffled } from "./helpers/order-shuffle.js";
import { type Drawn, FRAMES, furnished, type Spelling, verdict, walk, written } from "./helpers/walk-frames-law.js";

const SPELLINGS: Spelling[] = ["rectangle", "polygon", "reversed", "extra vertex"];
const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const shell = (w: number, h: number) => ({
  id: "s",
  thickness: 200,
  close: true,
  points: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
});
const partition = (id: string, x: number, h: number) => ({
  id,
  thickness: 100,
  points: [
    { x, y: 0 },
    { x, y: h },
  ],
});
/** A living room and a bedroom, `piece` beyond the door between them, which spans y 1550 to 2450. */
const beyondDoor = (piece: Drawn["pieces"][number], bite?: Drawn["rooms"][number]["bite"]): Drawn => ({
  walls: [shell(7000, 4000), partition("m", 3000, 4000)],
  rooms: [
    { id: "a", label: "Living", uses: "living", ...box(0, 0, 3000, 4000) },
    { id: "b", label: "Bedroom", uses: "bedroom", ...box(3000, 0, 4000, 4000), ...(bite ? { bite } : {}) },
  ],
  doors: [
    { id: "front", wall: "s", at: { x: 1500, y: 4000 }, width: 900 },
    { id: "inner", wall: "m", at: { x: 3000, y: 2000 }, width: 900 },
  ],
  pieces: [piece],
});
const L = [
  { x: 3000, y: 0 },
  { x: 7000, y: 0 },
  { x: 7000, y: 3000 },
  { x: 6000, y: 3000 },
  { x: 6000, y: 4000 },
  { x: 3000, y: 4000 },
];
const everyWay = (plan: Drawn): string[][] =>
  FRAMES.flatMap((f) => SPELLINGS.map((how) => verdict(written(plan, f, how))));
/** Every frame and every spelling, each frame in one of them: for the many variants of one plan. */
const everyFrame = (plan: Drawn): string[][] =>
  FRAMES.map((f, i) => verdict(written(plan, f, SPELLINGS[(i + (i >> 2)) % SPELLINGS.length]!)));
const codes = (found: string[]): string[] => found.map((m) => m.slice(0, m.indexOf(" ")));

group("a piece at the door of a room written as a rectangle, a polygon or an L", () => {
  it.each([
    ["rectangle", undefined],
    ["L", L],
  ])("leaves 291 mm, which no spelling or frame reads as a way in (%s)", { timeout: 30_000 }, (_, bite) => {
    const bed = (x: number): Drawn => beyondDoor({ name: "bed", ...box(x, 300, 1500, 2000) }, bite);
    for (const found of everyWay(bed(3300))) {
      expect(found).toEqual([expect.stringContaining('to "Bedroom" squeezes to 300 mm and stops there')]);
    }
    // The hint, applied: the bed is moved until 700 mm is left beside it.
    for (const found of everyWay(bed(3750))) expect(found).toEqual([]);
  });

  it.each([
    ["rectangle", undefined],
    ["L", L],
  ])(
    "closes the room where it stands across the whole door (%s)",
    (_, bite) => {
      const shelf = (x: number): Drawn => beyondDoor({ name: "shelf", ...box(x, 1000, 600, 2000) }, bite);
      for (const [x, ways] of [
        [3050, everyWay],
        [3100, everyFrame],
      ] as const) {
        for (const found of ways(shelf(x))) {
          expect(codes(found)).toEqual(["W_ROOM_NO_CLEAR_PATH", "W_PATH_TOO_NARROW"]);
        }
      }
      // The hint, applied: moved away from the door, or cut down to stand beside it.
      for (const found of everyFrame(shelf(3800))) expect(found).toEqual([]);
      const beside = beyondDoor({ name: "shelf", ...box(3050, 2450, 600, 1000) }, bite);
      for (const found of everyFrame(beside)) expect(codes(found)).not.toContain("W_ROOM_NO_CLEAR_PATH");
    },
    30_000,
  );

  it("does not call a room shut whose door is only partly covered", { timeout: 60_000 }, () => {
    // 400 mm of the door is open at either end in turn, its middle covered.
    for (const y of [1000, 1950]) {
      const found = everyWay(beyondDoor({ name: "cabinet", ...box(3050, y, 500, 1050) }));
      for (const f of found) expect(codes(f)).not.toContain("W_ROOM_NO_CLEAR_PATH");
    }
  });

  it("stops at a piece behind a door in a slanted wall", () => {
    const plan = (bed: string): string => `plan "P" {
  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=m partition thickness 100 { (3000,0) (5000,5000) }
  room id=a polygon (0,0) (3000,0) (5000,5000) (0,5000) label "Living" uses living
  room id=b polygon (3000,0) (8000,0) (8000,5000) (5000,5000) label "Bedroom" uses bedroom
  door id=front at (1500,5000) width 900 wall s
  door id=inner at (4000,2500) width 900 wall m
  ${bed}
}`;
    expect(verdict(plan(""))).toEqual([]);
    expect(codes(verdict(plan("furniture bed at (4150,1700) size 2000x1500")))).toContain("W_PATH_TOO_NARROW");
  });
});

group("a cabinet beside the wall, in a plan that is no whole number of cells", () => {
  const cabinetAt = (w: number, h: number, x: number): Drawn => ({
    walls: [shell(w, h), partition("m", 2500, h)],
    rooms: [
      { id: "a", label: "Living", uses: "living", ...box(0, 0, 2500, h) },
      { id: "b", label: "Store", uses: "storage", ...box(2500, 0, w - 2500, h) },
    ],
    doors: [
      { id: "front", wall: "s", at: { x: 0, y: 1000 }, width: 900 },
      { id: "inner", wall: "m", at: { x: 2500, y: 1750 }, width: 900 },
    ],
    pieces: [{ name: "cabinet", ...box(x, 1100, 1500, 2000) }],
  });
  // The wall's face is at 2550. What the grid reads is a cell or so wide of the gap, never past the 700 mm needed.
  it.each([
    [5850, 3400, 2950, 500],
    [5850, 3430, 2900, 400],
    [5810, 3470, 2850, 300],
  ])("is no way in at %i x %i with the cabinet at %i: %i mm, in every frame and spelling", (w, h, x, read) => {
    const plan = cabinetAt(w, h, x);
    for (const found of everyWay(plan))
      expect(found).toEqual([expect.stringContaining(`to "Store" squeezes to ${read} mm and stops there`)]);
    for (const f of FRAMES) expect(walk(written(plan, f))).toContain(`{"roomId":"b","widestWayInMm":${read}}`);
  });

  it.each([3250, 3290, 3350])("is walked past with 700 mm or more beside it (%i)", (x) => {
    for (const found of everyWay(cabinetAt(5850, 3400, x))) expect(found).toEqual([]);
  });
});

group("doors under the minimum, in rooms written in any order", () => {
  const room = (id: string, x: number, y: number, w = 2000) => ({ id, label: id, uses: "hall", ...box(x, y, w, 2000) });
  /** `n` rooms one behind the other, or `n` pairs of them off one hall. Each door is narrow where `tight` says so. */
  const rowOf = (n: number, tight: (i: number) => boolean): Drawn => ({
    walls: [
      shell(n * 2000, 2000),
      ...Array.from({ length: n - 1 }, (_, i) => partition(`w${i + 1}`, i * 2000 + 2000, 2000)),
    ],
    rooms: Array.from({ length: n }, (_, i) => room(`r${i}`, i * 2000, 0)),
    doors: Array.from({ length: n }, (_, i) => ({
      id: `d${i}`,
      wall: i ? `w${i}` : "s",
      at: { x: i * 2000, y: 1000 },
      width: tight(i) ? 700 : 1100,
    })),
    pieces: [],
  });
  const combOf = (n: number, tight: (i: number) => boolean): Drawn => {
    const level = (id: string, y: number) => ({
      id,
      thickness: 100,
      points: [
        { x: 0, y },
        { x: n * 2000, y },
      ],
    });
    const columns = Array.from({ length: n }, (_, i) => i);
    return {
      walls: [
        shell(n * 2000, 6000),
        level("m0", 2000),
        level("m1", 4000),
        ...columns.slice(1).map((i) => ({
          id: `c${i}`,
          thickness: 100,
          points: [
            { x: i * 2000, y: 2000 },
            { x: i * 2000, y: 6000 },
          ],
        })),
      ],
      rooms: [
        room("r", 0, 0, n * 2000),
        ...columns.flatMap((i) => [0, 1].map((k) => room(`r${i}${k}`, i * 2000, 2000 + k * 2000))),
      ],
      doors: [
        { id: "front", wall: "s", at: { x: 0, y: 1000 }, width: 1100 },
        ...columns.flatMap((i) =>
          [0, 1].map((k) => ({
            id: `d${2 * i + k}`,
            wall: `m${k}`,
            at: { x: i * 2000 + 1000, y: 2000 + k * 2000 },
            width: tight(2 * i + k) ? 700 : 1100,
          })),
        ),
      ],
      pieces: [],
    };
  };
  const found = (src: string) => lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");
  const named = (src: string): string[] =>
    found(src).flatMap((d) => [...d.hints!.join(" ").matchAll(/Widen door "(\w+)"/g)].map((m) => m[1]!));

  it.each([1, 2, 3, 4, 5, 6])("name every narrow door, and give each one finding of its own (%i)", (seed) => {
    const r = rng(923 + seed);
    for (const make of [rowOf, combOf]) {
      const n = 3 + Math.floor(r() * 3);
      const flags = Array.from({ length: 2 * n }, () => r() < 0.5);
      const plan = make(n, (i) => flags[i]!);
      const narrow = plan.doors.filter((d) => d.width === 700).map((d) => d.id);
      const ways =
        make === rowOf
          ? [narrow]
          : flags.flatMap((_, i) => (i % 2 ? [] : [narrow.filter((id) => [`d${i}`, `d${i + 1}`].includes(id))]));
      const first = verdict(written(plan, FRAMES[0]!)).sort();
      for (let k = 0; k < 6; k++) {
        const order = k === 0 ? plan.rooms.map((_, i) => i).reverse() : shuffled(plan.rooms.length, r);
        const src = written({ ...plan, rooms: order.map((i) => plan.rooms[i]!) }, FRAMES[k]!);
        // Each finding is the nearest room's past one more door (RM9.1003): no room repeats one that has no other
        // to add, and one further in names the doors before it too.
        expect([...new Set(named(src))].sort(), src).toEqual([...narrow].sort());
        expect(found(src), src).toHaveLength(ways.flat().length);
        expect(verdict(src).sort()).toEqual(first);
        // Listed where the rooms are written.
        const places = found(src).map((d) => d.span!.start);
        expect(places).toEqual([...places].sort((a, b) => a - b));
      }
    }
  });

  it("says of a plan shuffled what it says of the plan", () => {
    const at = (order: readonly number[]): string => {
      const plan = rowOf(30, () => true);
      return written({ ...plan, rooms: order.map((i) => plan.rooms[i]!) }, FRAMES[0]!);
    };
    const r = rng(30);
    const said = verdict(at(Array.from({ length: 30 }, (_, i) => i)));
    expect(said.length).toBeGreaterThan(0);
    for (const src of [at(shuffled(30, r)), at(shuffled(30, r))]) expect(verdict(src).sort()).toEqual([...said].sort());
  });
});

group("300 furnished plans, both spellings in all eight frames", () => {
  const SHARDS = 15;
  const EACH = 20;
  it.each(Array.from({ length: SHARDS }, (_, i) => i))(
    "say one thing of the walk (%i)",
    (shard) => {
      let warned = 0;
      for (let i = 0; i < EACH; i++) {
        // Plans on and off the 100 mm grid alike.
        const plan = furnished(1000 + shard * EACH + i, i % 3 ? 10 : 50);
        const first = verdict(written(plan, FRAMES[0]!));
        if (first.length > 0) warned++;
        for (const f of FRAMES)
          for (const how of ["rectangle", "polygon"] as const)
            expect(verdict(written(plan, f, how)), written(plan, f, how)).toEqual(first);
        if (i % 5 === 0) {
          const numbers = walk(written(plan, FRAMES[0]!));
          for (const f of FRAMES) expect(walk(written(plan, f, "polygon"))).toBe(numbers);
        }
      }
      // Both kinds of plan are drawn: tight ones and clear ones.
      expect(warned).toBeGreaterThan(3);
      expect(warned).toBeLessThan(EACH);
    },
    30_000,
  );
});

it("an L says of its door what the rectangle says, its corner cut off far from any piece", () => {
  let compared = 0;
  let warned = 0;
  for (let i = 0; i < 60; i++) {
    const plan = furnished(5000 + i, 10);
    const [a, b] = plan.rooms as [Drawn["rooms"][number], Drawn["rooms"][number]];
    const [x, y] = [b.x + b.w, b.h];
    if (plan.pieces.some((f) => f.x + f.w > x - 1000 && f.y + f.h > y - 1000)) continue;
    const bite = [
      { x: b.x, y: 0 },
      { x, y: 0 },
      { x, y: y - 200 },
      { x: x - 200, y: y - 200 },
      { x: x - 200, y },
      { x: b.x, y },
    ];
    const frame = FRAMES[i % FRAMES.length]!;
    const said = verdict(written(plan, frame));
    expect(verdict(written({ ...plan, rooms: [a, { ...b, bite }] }, frame))).toEqual(said);
    compared++;
    if (said.length > 0) warned++;
  }
  expect(compared).toBeGreaterThan(25);
  expect(warned).toBeGreaterThan(8);
}, 30_000);
