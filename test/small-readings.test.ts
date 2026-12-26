/**
 * Small wrong readings of lint, `describe`, `fmt` and the drawing (card RM9.594), one `suite` a reading. Each plan is
 * the smallest that shows it, and every distance is worked out by hand from the source.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, format, lint, repair, resolve, type Scene } from "../src/index.js";
import { isCoreBand } from "../src/export/core-band.js";
import { parse } from "../src/parser.js";
import { legendRowCount, planLegend, planTableRows } from "../src/sheet-tables.js";
import { drawnView } from "../src/ir/sheet.js";
import type { RFurniture, RRoom } from "../src/ir.js";
import { makeVirtualWorld } from "../src/world.js";
import { paints } from "./helpers/prim-inside.js";
import { placed } from "./tables/ring-by-roof-plans.js";

const plan = (...lines: string[]): string => `plan "P" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
const out = (src: string) => compile(src, { noCache: true });
const errors = (src: string): string[] =>
  out(src).diagnostics.flatMap((d) => (d.severity === "error" ? [d.code ?? ""] : []));
const ok = (src: string): string => {
  expect(errors(src)).toEqual([]);
  return src;
};
const of = (src: string, code: string) => lint(ok(src)).filter((d) => d.code === code);
const FRAMES = ([0, 90, 180, 270] as const).flatMap((r) => [false, true].map((m) => [r, m] as const));

suite("a piece behind a shallow closet's back wall is not in its doorway", () => {
  /** A closet `deep` mm deep between centrelines, its door off the hall; a bedroom behind it, its bookcase at `y`. */
  const cupboard = (deep: number, y = 3050 + deep, extra = ""): string =>
    plan(
      'room id=hall at (0,0) size 6000x3000 label "Hall"',
      `room id=cup at (1000,3000) size 2000x${deep} label "Closet" uses storage`,
      `room id=bed at (0,${3000 + deep}) size 6000x4000 label "Bedroom"`,
      `wall exterior thickness 200 { (0,0) (6000,0) (6000,${7000 + deep}) (0,${7000 + deep}) close }`,
      "wall id=m partition thickness 100 { (0,3000) (6000,3000) }",
      `wall partition thickness 100 { (0,${3000 + deep}) (6000,${3000 + deep}) }`,
      `wall partition thickness 100 { (1000,3000) (1000,${3000 + deep}) }`,
      `wall partition thickness 100 { (3000,3000) (3000,${3000 + deep}) }`,
      "door id=d1 on m at 2000 width 700 swing into hall",
      "door id=front on hall.top at center width 900",
      `furniture id=w bookcase at (1500,${y}) size 1000x250 label "Bookcase"`,
      extra,
    );
  // The approach is 300 deep from the face at y 3050. With the closet 250 deep, the bedroom's face is at y 3300.
  it("no warning, whatever the closet's depth, and `repair` leaves the piece where it is", () => {
    for (const deep of [200, 250, 299, 300, 349, 400]) {
      const src = cupboard(deep);
      expect(of(src, "W_DOORWAY_BLOCKED"), `${deep}`).toEqual([]);
      expect(repair(src).source, `${deep}`).toContain(`bookcase at (1500,${3050 + deep})`);
    }
  }, 30_000);

  it("in every frame", () => {
    for (const [r, m] of FRAMES) {
      const { src, modules } = placed(cupboard(250), r, m);
      const found = lint(src, { world: makeVirtualWorld(modules) }).filter((d) => d.code === "W_DOORWAY_BLOCKED");
      expect(found, `${r} ${m}`).toEqual([]);
    }
  }, 30_000);

  it("nor is a column in the room behind; one in the closet itself is", () => {
    const column = (y: number) => `column id=k at (1850,${y}) size 300x300`;
    for (const [r, m] of FRAMES) {
      const { src, modules } = placed(cupboard(200, 5000, column(3300)), r, m);
      const found = lint(src, { world: makeVirtualWorld(modules) }).filter((d) => d.code === "W_DOORWAY_BLOCKED");
      expect(found, `${r} ${m}`).toEqual([]);
    }
    expect(of(cupboard(600, 5000, column(3150)), "W_DOORWAY_BLOCKED")).toHaveLength(1);
  }, 30_000);

  it("a piece on the hall's side still blocks", () => {
    const chair = 'furniture id=c chair at (1800,2500) size 400x400 label "Chair"';
    expect(of(cupboard(250, 3300, chair), "W_DOORWAY_BLOCKED")).toHaveLength(1);
  });
});

suite("an escalator's stops are read at its ends", () => {
  /** 5000 long, boarded at its right end (x 8000) going up and left at its left end (x 3000). The upper storey's rooms
   *  part at x 4000, the lower one's at `cut`. Its middle, x 5500, is over neither end's room upstairs. */
  const two = (down: string, up: string, cut = 7000, kind = "escalator"): string =>
    plan(
      "level 1 {",
      "walls from rooms exterior 200 partition 100",
      `room id=a at (0,0) size ${cut}x4000`,
      `room id=b right-of a size ${10000 - cut}x4000`,
      "door on a.bottom at center width 900",
      "door between a and b at center width 900",
      `${kind} id=e at (3000,1000) size 5000x1000 ${down}`,
      "}",
      "level 2 {",
      "walls from rooms exterior 200 partition 100",
      "room id=c at (0,0) size 4000x4000",
      "room id=d right-of c size 6000x4000",
      "door between c and d at center width 900",
      `${kind} id=e at (3000,1000) size 5000x1000 ${up}`,
      "}",
    );
  const stops = (src: string) =>
    describe(ok(src)).vertical!.connections[0]!.stops.map((s) => [s.room, s.steps_off] as const);

  it.each([
    ["one that climbs", "dir up", "dir up"],
    ["one that comes down", "dir down", "dir down"],
    ["one that does not say", "dir up", "dir down"],
  ])("%s joins the rooms at its two ends, not those under its middle", (_name, down, up) => {
    expect(stops(two(down, up))).toEqual([
      ["b", undefined],
      ["c", undefined],
    ]);
  });

  it("a lift is still read at its centre", () => {
    expect(stops(two("", "", 7000, "elevator"))).toEqual([
      ["a", undefined],
      ["d", undefined],
    ]);
  });

  it("the way on from it starts in the room it is stepped off in", () => {
    // With no door between them, only the room at the head is reached.
    const shut = two("dir up", "dir up").replace("door between c and d at center width 900", "");
    const cut = of(shut, "W_ROOM_UNREACHABLE").concat(of(shut, "W_ROOM_DISCONNECTED"));
    expect(cut.map((d) => d.message.includes("on the right of the plan"))).toEqual([true]);
  });
});

suite("an escalator over three storeys carries people the way it runs", () => {
  /** The same run on every storey, its ends 5000 apart in two rooms on levels 2 and 3 (`c`, `d`), joined by a door. */
  const three = (dir: string, ground: string[], second: string[] = []): string => {
    const run = `escalator id=e at (3000,1000) size 5000x1000 dir ${dir}`;
    const storey = (n: number, more: string[]) => [
      `level ${n} {`,
      "walls from rooms exterior 200 partition 100",
      ...more,
      run,
      "}",
    ];
    const upper = [
      "room id=c at (0,0) size 4000x4000",
      "room id=d right-of c size 6000x4000",
      "door between c and d at center width 900",
    ];
    return plan(...storey(1, ground), ...storey(2, [...upper, ...second]), ...storey(3, upper));
  };
  const everyFrame = (src: string, read: (d: ReturnType<typeof describe>, codes: string[]) => void): void => {
    ok(src);
    for (const [r, m] of FRAMES) {
      const at = placed(src, r, m);
      const world = makeVirtualWorld(at.modules);
      read(
        describe(at.src, { world }),
        lint(at.src, { world }).map((d) => d.code ?? ""),
      );
    }
  };

  it("one that comes down takes nobody up", () => {
    const src = three("down", ["room id=a at (0,0) size 10000x4000", "door on a.bottom at center width 900"]);
    everyFrame(src, (d) => expect(d.vertical!.reachable_levels).toEqual([1]));
  }, 30_000);

  it("one that climbs takes everybody up", () => {
    const src = three("up", ["room id=a at (0,0) size 10000x4000", "door on a.bottom at center width 900"]);
    everyFrame(src, (d) => expect(d.vertical!.reachable_levels).toEqual([1, 2, 3]));
  }, 30_000);

  it("one that climbs brings nobody down into the sealed room at its foot", () => {
    const src = three(
      "up",
      [
        "room id=a at (0,0) size 7000x4000",
        "room id=b right-of a size 3000x4000",
        "door on a.bottom at center width 900",
      ],
      ["door on c.bottom at center width 900"],
    );
    everyFrame(src, (_d, codes) => expect(codes.filter((c) => c === "W_ROOM_UNREACHABLE")).toHaveLength(1));
  }, 30_000);

  it("a middle stop names only the room people step off in", () => {
    const src = three("up", ["room id=a at (0,0) size 10000x4000", "door on a.bottom at center width 900"]);
    expect(describe(ok(src)).vertical!.connections[0]!.stops.map((s) => [s.room, s.steps_off])).toEqual([
      ["a", undefined],
      ["d", { below: "c" }],
      ["c", undefined],
    ]);
  });
});

suite("past the element budget a `clear` room is not reported too", () => {
  const rooms = ["room id=a at (0,0) clear 3000x3000", "room id=b right-of a clear 3000x3000"];
  const many = "for i in 0..6000 { column at (i*10,9000) size 100x100 }";
  const walls = "walls from rooms exterior 200 partition 100";

  it("one `E_ELEMENT_LIMIT`, wherever the statement the rooms wait for stands", () => {
    expect(errors(plan(...rooms, many, walls))).toEqual(["E_ELEMENT_LIMIT"]);
    expect(errors(plan(walls, ...rooms, many))).toEqual(["E_ELEMENT_LIMIT"]);
  }, 30_000);

  it("within it, a plan with no such statement is still told", () => {
    expect(errors(plan(...rooms))).toEqual(["E_ROOM_CLEAR", "E_ROOM_CLEAR"]);
  });
});

suite("`W_DOORWAY_BLOCKED` names every piece in the approach", () => {
  // The wall's inside face is at y 100, so the approach ends at y 400.
  const door = (...pieces: string[]): string =>
    plan(
      "wall id=n exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
      "room id=a at (0,0) size 6000x4000",
      "door id=d on n at 3000 width 900",
      ...pieces,
    );
  const table = 'furniture id=t table at (2600,350) size 400x800 label "Table"';
  const chair = 'furniture id=c chair at (3050,200) size 350x400 label "Chair"';
  const hints = (src: string): string[] => of(src, "W_DOORWAY_BLOCKED")[0]!.hints!;

  it("two pieces: each with its own distance, and the plan is clear once both are done", () => {
    const got = hints(door(table, chair));
    expect(got.slice(0, 2)).toEqual([
      'Move "Table" 50 mm clear of the opening — `archlang repair` computes the smallest clearing shift.',
      'Move "c" 200 mm clear of the opening too: it stands in the same approach.',
    ]);
    expect(got.at(-1)).toContain("so its landing misses every piece.");
    const first = door(table.replace("350)", "400)"), chair);
    expect(of(first, "W_DOORWAY_BLOCKED")).toHaveLength(1);
    const both = door(table.replace("350)", "400)"), chair.replace("200)", "400)"));
    expect(of(both, "W_DOORWAY_BLOCKED")).toEqual([]);
  });

  it('a piece with `label ""` goes by its category, beside another piece and beside a column', () => {
    const bare = 'furniture chair at (3050,200) size 350x400 label ""';
    expect(hints(door(table, bare))[1]).toBe(
      'Move "chair" 200 mm clear of the opening too: it stands in the same approach.',
    );
    const column = "column id=k at (2600,150) size 200x200";
    expect(hints(door(bare, column)).filter((h) => h.includes("approach too"))).toEqual([
      '"chair" stands in the approach too.',
    ]);
    for (const h of [...hints(door(table, bare)), ...hints(door(bare, column))]) expect(h).not.toContain('""');
  });

  it("one piece: the hints it had", () => {
    expect(hints(door(table)).join(" ")).not.toContain("same approach");
    expect(hints(door(table)).at(-1)).toContain('misses "Table"');
  });

  it("many pieces: three by name and the rest as a count", () => {
    const stools = Array.from(
      { length: 7 },
      (_, i) => `furniture id=s${i} stool at (${2560 + i * 125},300) size 120x120`,
    );
    expect(hints(door(...stools))[1]).toBe(
      'Move "s1" 100 mm, "s2" 100 mm, "s3" 100 mm and 3 other pieces clear of the opening too: they stand in the same approach.',
    );
  });
});

suite("`fmt` keeps the parentheses a size is written with", () => {
  const LETS = ["let a = 1000", "let b = 500"];
  it.each([
    ["(a + b) x (a * 3)"],
    ["(a + b) x a"],
    ["a x (b / 2)"],
    ["((a + b) * 2) x 3000", "((a + b) * 2) x 3000"],
    // Written without them, or round a part only: as it was.
    ["a + b x a * 3"],
    ["(a + b) * 2 x 3000"],
    ["a * (b + a) x 3000"],
    ["3000x2000"],
    // Round a name or a number they say nothing.
    ["(a) x (2000)", "a x 2000"],
  ])("size %s", (size, want = size) => {
    const src = ok(plan(...LETS, `room id=r at (0, 0) size ${size}`));
    const once = format(src);
    expect(once).toContain(`size ${want}\n`);
    expect(format(once)).toBe(once);
    expect(out(once).svg).toBe(out(src).svg);
  });

  it("nothing else learns of them: the tree is the same with and without", () => {
    const tree = (size: string) =>
      JSON.stringify(parse(plan(...LETS, `room at (0, 0) size ${size}`)).plan, (k, v) =>
        k === "start" || k === "end" ? undefined : v,
      );
    expect(tree("(a + b) x 3000")).toBe(tree("a + b x 3000"));
  });
});

suite("a load-bearing mark runs on where a new wall meets an existing one", () => {
  const wall = (id: string, words: string, ends: string): string =>
    `wall id=${id} partition thickness 200 ${words} { ${ends} }`;
  const band = (scene: Scene) => scene.nodes.filter(isCoreBand).map((n) => n.prim);
  const JOINTS: Array<[string, string, string]> = [
    ["in line", "(0,0) (2000,0)", "(2000,0) (4000,0)"],
    ["a square T", "(0,0) (4000,0)", "(2000,0) (2000,3000)"],
  ];
  it.each(JOINTS)("%s: the band two walls of one status draw, whichever of them is new", (_name, a, b) => {
    const same = band(out(ok(plan(wall("a", "load_bearing", a), wall("b", "load_bearing", b)))).scene!);
    for (const [s, t] of [
      ["status new ", ""],
      ["", "status new "],
    ]) {
      const src = ok(plan(wall("a", `${s}load_bearing`, a), wall("b", `${t}load_bearing`, b)));
      expect(band(out(src).scene!)).toEqual(same);
    }
    expect(same).toHaveLength(2);
  });

  it("on a line with a marked and an unmarked piece the band ends with its own wall", () => {
    // The new wall meets both at x 2000: its fill ends at their near face, y 100.
    const src = ok(
      plan(
        wall("a", "load_bearing", "(0,0) (2000,0)"),
        wall("c", "", "(2000,0) (4000,0)"),
        wall("b", "status new load_bearing", "(2000,0) (2000,3000)"),
      ),
    );
    const core = band(out(src).scene!);
    expect(core.some((p) => paints(p, { x: 2000, y: 1000 }))).toBe(true);
    expect(core.some((p) => paints(p, { x: 2020, y: 80 }))).toBe(false);
  });

  it("beside a wall without the mark the band still ends with its own wall", () => {
    // The new wall's fill ends at the existing one's near face, y 100.
    const src = ok(plan(wall("a", "", "(0,0) (4000,0)"), wall("b", "status new load_bearing", "(2000,0) (2000,3000)")));
    const core = band(out(src).scene!);
    expect(core.some((p) => paints(p, { x: 2000, y: 1000 }))).toBe(true);
    expect(core.some((p) => paints(p, { x: 2000, y: 50 }))).toBe(false);
  });
});

suite("the rows reserved for a legend are the rows drawn", () => {
  const row = "load-bearing (annotation only)";
  const read = (...lines: string[]) => {
    const src = ok(plan(...lines, "legend"));
    const ir = drawnView(resolve(parse(src).plan!).ir);
    const input = {
      legend: true,
      rooms: ir.elements.filter((e): e is RRoom => e.kind === "room"),
      walls: ir.walls,
      furniture: ir.elements.filter((e): e is RFurniture => e.kind === "furniture"),
      elements: ir.elements,
    };
    const drawn = out(src).scene!.nodes.some((n) => n.prim.t === "text" && n.prim.value === row);
    const counted = planLegend(input)!;
    expect(planTableRows(input)).toBe(legendRowCount(counted.length));
    return [drawn, counted.some((e) => e.kind === "load_bearing")];
  };
  const long = "wall id=a partition thickness 200 { (0,0) (8000,0) }";
  const short = (from: number, to: number, words = "") =>
    `wall id=b partition thickness 200 ${words} load_bearing { (${from},0) (${to},0) }`;
  const opening = "opening at (4000,0) width 1200 wall a";

  it("none for a marked wall an opening takes away whole", () => {
    expect(read(long, short(3800, 4200), opening)).toEqual([false, false]);
  });

  it.each([
    ["one that reaches past the opening", [long, short(3300, 4200), opening]],
    ["one beside the opening", [long, short(5000, 5400), opening]],
    ["one of two", [long, short(3800, 4200), short(6000, 6400).replace("id=b", "id=c"), opening]],
    ["a demolished one, which that opening does not cut", [long, short(3800, 4200, "status demolish"), opening]],
    [
      "one whose tip at an oblique corner with a thicker wall clears its opening",
      [
        "wall id=a partition thickness 100 load_bearing { (0,0) (1000,0) }",
        "wall id=b partition thickness 400 { (0,0) (2000,2000) }",
        "opening at (500,0) width 1250 wall a",
      ],
    ],
    ["one with no opening near", [short(0, 3000)]],
  ])("a row for %s", (_name, lines) => {
    expect(read(...lines)).toEqual([true, true]);
  });
});
