/**
 * A window serves the rooms beside it on its own wall, and a glazed door with daylight behind it serves the
 * same ones (cards RM9.705 and RM9.906). The order of the rooms, the way the wall was written and a quarter
 * turn or reflection of the whole plan never change the answer, and `describe()`, `lint()` and the drawn door
 * and window schedule agree on it.
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint, suggestTopology, taste, validateIntent } from "../src/index.js";
import { DEFAULT_TOL } from "../src/analyze.js";
import { buildingLight } from "../src/analyze/storey-light.js";
import { resolvePlan } from "../src/resolve-full.js";

type P = readonly [number, number];
type Room = { id: string; x: number; y: number; w: number; h: number; tail: string };
type Wall = { id: string; kind: string; t: number; a: P; b: P };
type Letter = "N" | "E" | "S" | "W";

/** Quarter turns and reflections of the page, each with where it takes the four directions. */
const FRAMES: Record<string, { at: (p: P) => P; to: Record<Letter, Letter> }> = {
  "as written": { at: (p) => p, to: { N: "N", E: "E", S: "S", W: "W" } },
  "turned 90": { at: ([x, y]) => [-y, x], to: { N: "E", E: "S", S: "W", W: "N" } },
  "turned 180": { at: ([x, y]) => [-x, -y], to: { N: "S", E: "W", S: "N", W: "E" } },
  mirrored: { at: ([x, y]) => [-x, y], to: { N: "N", E: "W", S: "S", W: "E" } },
  transposed: { at: ([x, y]) => [y, x], to: { N: "W", E: "S", S: "E", W: "N" } },
};
type Shape = { rooms: readonly Room[]; walls: readonly Wall[]; opening: string; at: P; width: number };

function write(s: Shape, frame = "as written", reversed = false, head = ""): string {
  const f = FRAMES[frame]!.at;
  const pt = (p: P) => {
    const [x, y] = f(p);
    return `(${x + 20000},${y + 20000})`;
  };
  const rooms = reversed ? [...s.rooms].reverse() : s.rooms;
  const src = `plan "P" {
  units mm
  grid 0
  ${head}
${rooms
  .map((r) => {
    const [a, b] = [f([r.x, r.y]), f([r.x + r.w, r.y + r.h])];
    const [x, y] = [Math.min(a[0], b[0]) + 20000, Math.min(a[1], b[1]) + 20000];
    return `  room id=${r.id} at (${x},${y}) size ${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])} ${r.tail}`;
  })
  .join("\n")}
${s.walls
  .map(
    (w) => `  wall id=${w.id} ${w.kind} thickness ${w.t} { ${(reversed ? [w.b, w.a] : [w.a, w.b]).map(pt).join(" ")} }`,
  )
  .join("\n")}
  ${s.opening} id=pane at ${pt(s.at)} width ${s.width} wall ${s.walls[0]!.id}
}`;
  expect(compile(src).errors, src).toEqual([]);
  return src;
}

const everywhere = (check: (frame: string, reversed: boolean, to: Record<Letter, Letter>) => void) => {
  for (const [name, { to }] of Object.entries(FRAMES)) for (const r of [false, true]) check(name, r, to);
};

const lightOf = (src: string) => buildingLight([resolvePlan(src).ir!], DEFAULT_TOL)[0]!;
/** The rooms a pane lights with the way it looks from each, whichever kind of pane it is. */
const litBy = (src: string): string[] => {
  const { windows, other } = lightOf(src);
  const doors = [...other].flatMap(([room, o]) => o.doors.map((d) => `${room} ${d.facing}`));
  return [...windows.flatMap((w) => w.rooms.map((r) => `${r.room} ${r.facing}`)), ...doors].sort();
};
const dark = (src: string) => lint(src).filter((d) => /^W_(BEDROOM|HABITABLE)_NO_WINDOW$/.test(d.code!)).length;
/** The ROOM(S) cell drawn for the plan's one window. */
function cell(src: string): string {
  const texts = [...compile(src).svg!.matchAll(/>([^<>]*)<\/text>/g)].map((m) => m[1]!);
  const head = texts.indexOf("ROOM(S)");
  expect(head).toBeGreaterThan(-1);
  return texts[texts.indexOf("W01", head) + 1]!;
}

const room = (id: string, x: number, y: number, w: number, h: number, tail: string): Room => ({ id, x, y, w, h, tail });
const A = room("a", 0, 0, 3000, 3000, "uses bedroom");
const B = room("b", 3000, 0, 3000, 3000, "");
const facade = (kind: string, t: number): Wall => ({ id: "n", kind, t, a: [0, 0], b: [6000, 0] });
const partition: Wall = { id: "p", kind: "partition", t: 60, a: [3000, 0], b: [3000, 3000] };
const beside = (x: number, width: number, t = 300, rooms = [A, B]): Shape => ({
  rooms,
  walls: [facade("exterior", t), partition],
  opening: "window",
  at: [x, 0],
  width,
});

describe("a window beside a partition", () => {
  it.each([
    [3180, 220, 300],
    [3080, 100, 300],
    [3199, 300, 100],
    [3100, 140, 400],
    [3250, 300, 533],
  ])("centred at %i, %i mm wide, in a %i mm wall lights its own side only", (x, width, t) => {
    everywhere((frame, reversed, to) => {
      const src = write(beside(x, width, t), frame, reversed, "schedule openings");
      expect(describePlan(src).windows[0]).toMatchObject({ room: "b", facing: to.N });
      expect(litBy(src)).toEqual([`b ${to.N}`]);
      expect(dark(src)).toBe(1);
      expect(cell(src)).toBe("b");
    });
  });

  it("still lights both rooms when the glass runs past the partition", () => {
    for (const [x, main] of [
      [3100, "b"],
      [2900, "a"],
      [3000, "a"],
    ] as const)
      everywhere((frame, reversed, to) => {
        const src = write(beside(x, 1200), frame, reversed, "schedule openings");
        expect(describePlan(src).windows[0]!.room).toBe(main);
        expect(cell(src)).toBe(main);
        expect(litBy(src)).toEqual([`a ${to.N}`, `b ${to.N}`]);
        expect(dark(src)).toBe(0);
      });
  });

  it("names one room in every order where four fall within a millimetre or two of each other", () => {
    // Over the 1100 mm clear span: a 549.2, c 550.8, b and d 550. a is out, and b is the first id of the rest.
    const rooms = [
      "room id=a at (0,0) size 2999.2x3000 uses bedroom",
      "room id=b at (0,-3000) size 3000x3000 uses hall",
      "room id=c at (2999.2,0) size 3000.8x3000 uses living",
      "room id=d at (3000,-3000) size 3000x3000 uses hall",
    ];
    const orders = (xs: string[]): string[][] =>
      xs.length < 2 ? [xs] : xs.flatMap((x) => orders(xs.filter((y) => y !== x)).map((rest) => [x, ...rest]));
    const all = orders(rooms).map((order) => {
      const src = `plan "P" {
units mm
grid 0
schedule openings
${order.join("\n")}
wall id=n partition thickness 100 { (0,0) (6000,0) }
window id=pane at (3000,0) width 1200 wall n
}`;
      // The cell keeps the order the two rooms are written in.
      const named = cell(src).split(" / ").sort().join(" / ");
      return `${describePlan(src).windows[0]!.room}: ${named}`;
    });
    expect(all).toHaveLength(24);
    // c is the longer of the two above the wall.
    expect([...new Set(all)]).toEqual(["b: b / c"]);
  });

  it("the schedule names the room describe() does, and the one across the wall", () => {
    const rooms = (list: Room[]) => [list, [...list].reverse()];
    const court = room("a", 0, 0, 3000, 3000, 'label "天井"');
    const bed = room("b", 3000, 0, 3000, 3000, "uses bedroom");
    for (const [list, x] of [
      [[court, bed], 3000],
      [[court, bed], 2900],
      [[A, B], 3000.5],
    ] as const)
      for (const order of rooms([...list]))
        everywhere((frame, reversed) => {
          const src = write(beside(x, 1200, 300, order), frame, reversed, "schedule openings");
          const named = describePlan(src).windows[0]!.room;
          expect(named).toBe(list[0] === court ? "b" : "a");
          expect(cell(src)).toBe(named);
        });
  });

  it("the schedule names both rooms of a gap the window is centred on, and no other pair on one side", () => {
    const left = room("b", 0, 0, 2950, 3000, "uses living");
    const right = (tail: string) => room("c", 3050, 0, 2950, 3000, tail);
    for (const [other, x, want] of [
      [right("uses living"), 3000, "b / c"],
      [right("uses living"), 3000.5, "b / c"], // within 1 mm of the same length
      [right("uses living"), 2999, "b"],
      [right("uses living"), 3040, "c"],
      [right('label "天井"'), 3000, "b"],
    ] as const)
      everywhere((frame, reversed) => {
        const shape = { ...beside(x, 900, 200, [left, other]), walls: [facade("exterior", 200)] };
        const src = write(shape, frame, reversed, "schedule openings");
        const named = cell(src).split(" / ").sort().join(" / ");
        expect(named).toBe(want);
        expect(named).toContain(describePlan(src).windows[0]!.room);
      });
  });

  it("the schedule keeps the order the rooms are written in", () => {
    const living = room("living", 0, 0, 6000, 3000, 'label "Living"');
    const bath = room("bath", 0, -3000, 6000, 3000, 'label "Bath"');
    const shape: Shape = { ...beside(3000, 1200, 100, [living, bath]), walls: [facade("partition", 100)] };
    everywhere((frame, reversed) => {
      const want = reversed ? "Bath / Living" : "Living / Bath";
      expect(cell(write(shape, frame, reversed, "schedule openings"))).toBe(want);
    });
  });

  it("reads each placing of a component on its own, and an upper storey as the lowest", () => {
    const flat = `component flat() {
  room id=a at (0,0) size 3000x3000 uses bedroom
  room id=b at (3000,0) size 3000x3000 uses living
  wall id=n exterior thickness 300 { (0,0) (6000,0) }
  wall id=p partition thickness 60 { (3000,0) (3000,3000) }
  window id=w at (3180,0) width 220 wall n
}`;
    const placed = (order: string[]) => `plan "P" {\nunits mm\ngrid 0\n${flat}\n${order.join("\n")}\n}`;
    const two = ["place flat() as one at (0,0)", "place flat() as two at (20000,0) mirror x"];
    for (const src of [placed(two), placed([...two].reverse())]) {
      expect(compile(src).errors, src).toEqual([]);
      const rows = describePlan(src).windows.map((w) => `${w.id} ${w.room} ${w.facing}`);
      expect(rows.sort()).toEqual(["one.w one.b N", "two.w two.b N"]);
      expect(litBy(src)).toEqual(["one.b N", "two.b N"]);
      expect(dark(src)).toBe(2);
    }

    const court = (pane: string) => `plan "P" {
units mm
grid 0
level 0 {
  room id=g at (0,-3000) size 6000x6000 uses hall
}
level 1 {
  room id=c at (0,-3000) size 2700x3000 label "天井"
  room id=b at (3000,0) size 3000x3000 uses bedroom
  room id=a at (0,0) size 3000x3000 uses bedroom
  wall id=n partition thickness 100 { (0,0) (6000,0) }
  wall id=p partition thickness 60 { (3000,0) (3000,3000) }
  ${pane} wall n
}
}`;
    const upper = (src: string) => {
      const { levels } = resolvePlan(src);
      const light = buildingLight(
        levels.map((l) => l.ir),
        DEFAULT_TOL,
      )[1]!;
      const doors = [...light.other].flatMap(([id, o]) => o.doors.map(() => id));
      return [...light.windows.flatMap((w) => w.rooms.map((r) => r.room)), ...doors].filter((id) => id !== "c").sort();
    };
    const narrow = court("window id=w at (3180,0) width 220");
    expect(describePlan(narrow).levels![1]!.windows[0]).toMatchObject({ room: "b", facing: "N" });
    expect(upper(narrow)).toEqual(["b"]);
    const found = lint(narrow).filter((d) => d.code === "W_BEDROOM_NO_WINDOW");
    expect(found.map((d) => d.level)).toEqual([1]);
    for (const kind of ["window", "door glazed_sliding"]) {
      const src = court(`${kind} id=w at (3000,0) width 1200`);
      expect(upper(src), kind).toEqual(["a", "b"]);
      expect(dark(src), kind).toBe(0);
    }
  });

  it("lights no room from past the last room's end, and the schedule names none", () => {
    everywhere((frame, reversed) => {
      const src = write(beside(3150, 120, 300, [A]), frame, reversed, "schedule openings");
      expect(describePlan(src).windows[0]!.room).toBeNull();
      expect(litBy(src)).toEqual([]);
      expect(cell(src)).toBe("-");
      expect(dark(src)).toBe(1);
    });
  });

  it("asks a brief's window of the right room", () => {
    const src = write(beside(3180, 220));
    const codes = validateIntent(src, { roomsInclude: [{ concept: "bedroom", windows: { min: 1 } }] }).violations;
    expect(codes.map((v) => v.code)).toContain("E_INTENT_NO_WINDOW");
    expect(taste(src).criteria.find((c) => c.id === "R7")!.measured?.num).toBe(0);
  });

  it("gives a window on a curved wall to its own side of a partition too", () => {
    const src = (order: (r: string[]) => string[]) => `plan "P" {
units mm
grid 0
${order([
  "room id=a polygon (-3000,0) arc (0,-3000) radius 3000 cw (0,0) uses bedroom",
  "room id=b polygon (0,-3000) arc (3000,0) radius 3000 cw (0,0) uses living",
]).join("\n")}
wall id=n exterior thickness 300 { (-3000,0) arc (3000,0) radius 3000 cw }
window id=w at (150,-2996) width 120 wall n
}`;
    for (const order of [(r: string[]) => r, (r: string[]) => [...r].reverse()]) {
      const text = src(order);
      expect(compile(text).errors).toEqual([]);
      expect(litBy(text)).toEqual(["b N"]);
      expect(describePlan(text).windows[0]!.room).toBe("b");
    }
  });

  it("names the indoor room, not the terrace it looks onto", () => {
    const sky = room("aa", 0, -2000, 6000, 2000, 'label "天井"');
    everywhere((frame, reversed, to) => {
      const src = write(beside(3000, 1200, 200, [sky, A, B]), frame, reversed);
      expect(describePlan(src).windows[0]).toMatchObject({ room: "a", facing: to.N });
    });
  });
});

describe("the advice after the warning", () => {
  it("each suggested window, at its own width and a narrower one, lights the bedroom", () => {
    let pasted = 0;
    everywhere((frame, reversed) => {
      const src = write(beside(3180, 220), frame, reversed);
      const found = suggestTopology(src).filter((s) => s.code === "W_BEDROOM_NO_WINDOW");
      expect(found).toHaveLength(1);
      for (const { insertText } of found[0]!.candidates)
        for (const text of [insertText, insertText.replace(/width \d+/, "width 600")]) {
          const fixed = src.replace(/\}$/, `${text}\n}`);
          expect(compile(fixed).errors, text).toEqual([]);
          expect(dark(fixed), text).toBe(0);
          pasted++;
        }
    });
    expect(pasted).toBeGreaterThanOrEqual(20);
  });

  it("a window on the wall W_HABITABLE_NO_WINDOW names clears it", () => {
    const src = write(beside(3180, 220, 300, [{ ...A, tail: "uses living" }, B]));
    const hint = lint(src).find((d) => d.code === "W_HABITABLE_NO_WINDOW")!.hints![0]!;
    const wall = /on wall `(\w+)`/.exec(hint)![1]!;
    const start = hint.includes("`a`") ? 1500 : Number.NaN;
    for (const width of [600, 1200])
      expect(dark(src.replace(/\}$/, `window on ${wall} at ${start} width ${width}\n}`))).toBe(0);
  });
});

describe("the way a window faces", () => {
  it.each([100, 200, 300, 400])("follows its own %i mm wall beside a corner", (t) => {
    const inner = room("a", 150, t / 2, 4850, 2800, "uses bedroom");
    everywhere((frame, reversed, to) => {
      const src = write(
        {
          rooms: [inner],
          walls: [facade("exterior", t), { id: "w", kind: "exterior", t: 300, a: [0, 0], b: [0, 3000] }],
          opening: "window",
          at: [150 + t / 4, 0],
          width: 120,
        },
        frame,
        reversed,
        "site { hemisphere north }",
      );
      expect(describePlan(src).windows[0]).toMatchObject({ room: "a", facing: to.N });
      expect(lint(src).some((d) => d.code === "W_ROOM_NOT_EQUATOR_FACING")).toBe(to.N !== "S");
    });
  });

  it("reads a room with an extra vertex on its edge as the rectangle it is", () => {
    const src = (shape: string) => `plan "P" {
units mm
grid 0
room id=a ${shape} uses bedroom
room id=c at (0,-2000) size 6000x2000 label "天井"
wall id=n partition thickness 100 { (0,0) (6000,0) }
window on n at 3000 width 1200
}`;
    for (const shape of ["at (0,0) size 6000x3000", "polygon (0,0) (2500,0) (6000,0) (6000,3000) (0,3000)"])
      expect(describePlan(src(shape)).windows[0]).toMatchObject({ room: "a", facing: "N" });
  });
});

describe("a glazed door lights what a window in its place does", () => {
  const bed = room("a", 0, 0, 6000, 3000, "uses bedroom");
  const two = [A, { ...B, tail: "uses bedroom" }];
  const sky = (id: string, x: number, w: number) => room(id, x, -3000, w, 3000, 'label "天井"');
  const hall = (id: string, x: number, w: number) => room(id, x, -3000, w, 3000, "uses hall");

  it.each<[string, string, Room[], string[]]>([
    ["the boundary of two courts", "partition", [bed, sky("c", 0, 3000), sky("d", 3000, 3000)], ["a"]],
    ["a court beside part of the glass", "partition", [bed, sky("c", 0, 2700)], ["a"]],
    ["half a court and half a hall", "partition", [...two, sky("c", 0, 3000), hall("h", 3000, 3000)], ["a", "b"]],
    ["half a gap and half a hall", "partition", [...two, hall("h", 3000, 3000)], ["a", "b"]],
    ["a court drawn across two bedrooms", "exterior", [...two, sky("c", 0, 6000)], ["a", "b"]],
    ["the open air across two bedrooms", "exterior", two, ["a", "b"]],
  ])("facing %s", (_name, kind, rooms, lit) => {
    everywhere((frame, reversed, to) => {
      const shape = { rooms, walls: [facade(kind, 100)], at: [3000, 0] as P, width: 1200 };
      const [pane, door] = ["window", "door glazed_sliding"].map((opening) =>
        write({ ...shape, opening }, frame, reversed),
      );
      const indoors = (src: string) => litBy(src!).filter((x) => /^[ab] /.test(x));
      expect(indoors(door!)).toEqual(lit.map((id) => `${id} ${to.N}`));
      expect(indoors(pane!)).toEqual(indoors(door!));
      expect([dark(pane!), dark(door!)]).toEqual([0, 0]);
      const aspects = [pane, door].map((src) => taste(src!).criteria.find((c) => c.id === "R12")!);
      expect(aspects[0]!.measured).toEqual(aspects[1]!.measured);
      // A solid sliding door in the same place lets none in.
      expect(dark(write({ ...shape, opening: "door sliding" }, frame, reversed))).toBe(lit.length);
    });
  });

  it("stays dark between indoor rooms, across the gap a partition leaves between them too", () => {
    for (const rooms of [
      [bed, hall("h", 0, 6000)],
      [bed, hall("h", 0, 2950), hall("i", 3050, 2950)],
      [bed, hall("h", 0, 2900), hall("i", 3100, 2900)],
    ])
      everywhere((frame, reversed) => {
        const src = write(
          { rooms, walls: [facade("partition", 100)], opening: "door glazed_sliding", at: [3000, 0], width: 1200 },
          frame,
          reversed,
        );
        expect(litBy(src)).toEqual([]);
        expect(dark(src)).toBe(1);
      });
  });

  it.each([
    ["未封闭阳台", true], // the words say it is open
    ["未封闭 南阳台", true],
    ["未封阳台", true],
    ["没封阳台", true],
    ["不封露台", true],
    ["封闭阳台", false],
    ["已封阳台", false],
    ["封露台", false],
    ["热带庭院", true], // here 带 is part of the word
    ["温带庭院", true],
    ["绿化带庭院", true],
    ["次卧带露台", false],
    ["客厅带庭院", false],
    ["主卧带阳台", false], // the bedroom, with a balcony
    ["主卧 带阳台", false],
    ["庭院带阳台", true],
    ["Glazed court", false], // glass closes it, as on a winter garden
    ["Glazed courtyard 2", false],
    ["Glazed balcony", false],
    ["Glazed terrace", false],
    ["Glazed veranda", false],
    ["Glazed verandah", false],
    ["Enclosed verandah", false],
    ["Glazed loggia", false],
    ["Glazed deck", false],
    ["Court", true],
    ["中庭", false], // an atrium usually has a roof
  ])("across from a room called %s: daylight is %s", (name, lit) => {
    const c = room("c", 0, -3000, 6000, 3000, `label "${name}"`);
    const shape = { rooms: [bed, c], walls: [facade("partition", 100)], at: [3000, 0] as P, width: 1200 };
    expect(dark(write({ ...shape, opening: "door glazed_sliding" }))).toBe(lit ? 0 : 1);
    const aspect = taste(write({ ...shape, opening: "window" })).criteria.find((x) => x.id === "R12")!;
    expect(aspect.measured!.num).toBe(lit ? 1 : 0);
  });
});

describe("against a second reading", () => {
  /** March straight out of the wall from many points of the glass and take the first floor met each way. */
  function marched(s: Shape, t: number): string[] {
    const half = s.width / 2 - Math.min(50, s.width / 4);
    const reach = t >= 400 ? t / 2 : 200;
    const inside = (r: Room, x: number, y: number) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
    const hits = new Map<string, number>();
    const n = 120;
    for (let i = 0; i < n; i++)
      for (const side of [1, -1])
        for (let d = 0.5; d <= reach; d += 2.5) {
          const r = s.rooms.find((q) => inside(q, s.at[0] - half + (2 * half * (i + 0.5)) / n, d * side));
          if (!r) continue;
          hits.set(r.id, (hits.get(r.id) ?? 0) + 1);
          break;
        }
    return s.rooms
      .filter((r) => {
        const past = Math.max(r.x - s.at[0], s.at[0] - r.x - r.w, 0);
        return hits.has(r.id) && (past === 0 || (past <= 200 && Math.min(Math.abs(r.y), Math.abs(r.y + r.h)) <= 200));
      })
      .map((r) => r.id)
      .sort();
  }

  it("finds the same rooms on a spread of walls, gaps and window positions", () => {
    let lit = 0;
    let none = 0;
    for (const t of [100, 200, 300, 410])
      for (const gap of [0, 100])
        for (const [at, width] of [
          [2795, 1000],
          [2805, 1000],
          [2950, 130],
          [3060, 110],
          [3190, 130],
          [3205, 500],
          [3350, 700],
          [6130, 130],
        ] as const) {
          const d = gap / 2;
          const rooms = [
            room("a", 0, d, 3000 - d, 2500, "uses bedroom"),
            room("b", 3000 + d, d, 3000 - d, 2500, "uses living"),
            room("c", 0, -2000 - d, 3100, 2000, "uses hall"),
          ];
          const walls = [{ ...facade("partition", t), b: [6500, 0] as P }];
          const shape = { rooms, walls, opening: "window", at: [at, 0] as P, width };
          const want = marched(shape, t);
          if (want.length > 0) lit++;
          else none++;
          const src = write(shape, "as written", at % 2 === 0);
          expect(
            litBy(src).map((x) => x.split(" ")[0]),
            `${t} ${gap} ${at}`,
          ).toEqual(want);
        }
    expect(lit).toBeGreaterThan(40);
    expect(none).toBeGreaterThan(3);
  });
});
