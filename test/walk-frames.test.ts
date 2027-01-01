/** The walk's verdict is the plan's: the same however its rooms are spelt, turned, mirrored or ordered (RM9.923). */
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
  ])("leaves 291 mm, which no spelling or frame reads as a way in (%s)", (_, bite) => {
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

  it("does not call a room shut whose door is only partly covered", () => {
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

it("a plan that is no whole number of cells reads the same in every frame", () => {
  // The hunt's plan: one frame read 500 mm and no way in, a half turn 700 mm.
  for (const [w, h, x] of [
    [5850, 3400, 2950],
    [5850, 3430, 2900],
    [5810, 3470, 2850],
  ] as const) {
    const plan: Drawn = {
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
    };
    const said = new Set(everyWay(plan).map((v) => v.join("\n")));
    const walked = new Set(FRAMES.map((f) => walk(written(plan, f))));
    expect([said.size, walked.size]).toEqual([1, 1]);
  }
});

group("rooms in a row joined by doors under the minimum", () => {
  const row = (n: number, order: readonly number[], frame: (typeof FRAMES)[number]): string => {
    const at = Array.from({ length: n }, (_, i) => i);
    return written(
      {
        walls: [shell(n * 2000, 2000), ...at.slice(1).map((i) => partition(`w${i}`, i * 2000, 2000))],
        rooms: order.map((i) => ({ id: `r${i}`, label: `Hall ${i}`, uses: "hall", ...box(i * 2000, 0, 2000, 2000) })),
        doors: at.map((i) => ({
          id: `d${i}`,
          wall: i ? `w${i}` : "s",
          at: { x: i * 2000, y: 1000 },
          width: i ? 700 : 1100,
        })),
        pieces: [],
      },
      frame,
    );
  };

  it.each([3, 12])("names each door once from the nearest room on, whatever order %i rooms are written in", (n) => {
    const plain = Array.from({ length: n }, (_, i) => i);
    const r = rng(923);
    for (const order of [plain, [...plain].reverse(), shuffled(n, r), shuffled(n, r)]) {
      for (const f of [FRAMES[0]!, FRAMES[2]!, FRAMES[5]!]) {
        const src = row(n, order, f);
        const found = verdict(src);
        expect(found).toHaveLength(n - 1);
        // Listed where the rooms are written.
        const places = lint(src)
          .filter((d) => d.code === "W_PATH_TOO_NARROW")
          .map((d) => d.span!.start);
        expect(places).toEqual([...places].sort((a, b) => a - b));
      }
    }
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
