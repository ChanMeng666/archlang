/**
 * Doors on stair landings in placement hints, columns in a doorway's approach and in `finish`, and the walk
 * measured again with a wider stair (card RM9.491). Every distance is worked out by hand from the source.
 */
import { describe as suite, expect, it } from "vitest";

import type { ElementDef } from "../src/registry.js";
import { registerElement } from "../src/registry-register.js";
import { applyFixes, compile, describe, finish, type FixSuggestion, lint } from "../src/index.js";

const one = (...body: string[]): string => `plan "F" {\n  units mm\n  height 2350\n    ${body.join("\n    ")}\n}\n`;
const ok = (src: string): string => {
  expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return src;
};
const found = (src: string, code: string) => lint(ok(src)).filter((d) => d.code === code);
const moved = (src: string, fixes: FixSuggestion[]): string =>
  applyFixes(src, fixes, { maxApplicability: "maybe-incorrect" }).output;
const blocked = (src: string) => found(src, "W_DOORWAY_BLOCKED");
/** The plan drawn as a part, placed `how`. */
const placed = (how: string, ...body: string[]): string =>
  one(`component c() {\n${body.join("\n")}\n}`, `place c() as u at (20000,20000) ${how}`);
const TURNS = ["", "rotate 90", "rotate 180", "mirror x", "mirror y"];

const SHELL = "wall id=n exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
const FLOOR = "room id=a at (0,0) size 6000x4000";
const door = (at = 3000) => `door id=d on n at ${at} width 900`;
const column = (x: number, y: number, size = "300x300") => `column id=c at (${x},${y}) size ${size}`;

suite("a column in a doorway's approach (RM9.491)", () => {
  // The wall's inside face is at y 100 and the approach is 300 deep, so it ends at y 400.
  it("blocks the doorway as a piece does, up to the depth it needs", () => {
    const [w] = blocked(one(SHELL, FLOOR, door(), column(2900, 300)));
    expect(w!.message).toBe(
      "Doorway is blocked — the approach needs 300 mm clear on each side but a column leaves 200 mm (100 mm short).",
    );
    expect(w!.hints!.join(" ")).toContain('Column "c"');
    expect(w!.hints!.join(" ")).toContain("whether a column can move is not in the plan");
    expect(w!.hints!.join(" ")).not.toContain("repair");
    expect(blocked(one(SHELL, FLOOR, door(), column(2900, 400)))).toEqual([]);
    expect(blocked(one(SHELL, FLOOR, door(), column(2900, 398)))).toHaveLength(1);
    // Beside the jamb (x 3450), and built into the wall there.
    expect(blocked(one(SHELL, FLOOR, door(), column(3450, 100)))).toEqual([]);
    expect(blocked(one(SHELL, FLOOR, door(), column(3450, -100, "200x200")))).toEqual([]);
  });

  it("the fix clears it, and moves the door past the other columns too", () => {
    const src = one(SHELL, FLOOR, door(), column(2900, 300), column(2100, 150).replace("id=c", "id=k"));
    const [w] = blocked(src);
    expect(w!.fixes).toHaveLength(1);
    // Right of the column at x 3200: the centre at 3200 + 450.
    expect(w!.fixes![0]!.edits).toMatchObject([{ newText: "at 3650" }]);
    expect(blocked(moved(src, w!.fixes!))).toEqual([]);
  });

  it("a piece's own fix moves the opening past a column as well", () => {
    // The piece ends at x 2800, so the nearest place is 2800 to 3700, but the column starts at 3600. Past the
    // column, which ends at 3900, the centre is at 4350; left of the piece it is at 1550, farther off.
    const src = one(
      SHELL,
      FLOOR,
      "opening id=d on n at 3000 width 900",
      "furniture sofa at (2000,200) size 800x900",
      column(3600, 150),
    );
    const [w] = blocked(src);
    expect(w!.message).toContain('"sofa"');
    expect(w!.fixes!.map((f) => f.edits[0]!.newText)).toEqual(["at 4350"]);
    expect(blocked(moved(src, w!.fixes!))).toEqual([]);
  });

  it("is named before a piece, which could move and leave the doorway blocked", () => {
    const [w] = blocked(one(SHELL, FLOOR, door(), column(2900, 300), "furniture sofa at (2000,200) size 800x900"));
    expect(w!.message).toContain("a column leaves 200 mm");
    expect(w!.hints!.at(-1)).toBe('"sofa" stands in the approach too.');
  });

  it.each(TURNS)("turned and mirrored, %s", (how) => {
    const [w] = blocked(placed(how, SHELL, FLOOR, door(), column(2900, 300)));
    expect(w!.message).toContain("a column leaves 200 mm (100 mm short)");
    expect(blocked(placed(how, SHELL, FLOOR, door(), column(2900, 400)))).toEqual([]);
  });

  it("on an upper storey alone, and in a room whose walls do not close", () => {
    const open = SHELL.replaceAll(" (0,4000) close", "");
    const storey = (n: number, more: string) => `level ${n} { ${open}\n ${FLOOR}\n ${door()}\n ${more} }`;
    const src = `plan "P" {\n units mm\n ${storey(1, "")}\n ${storey(2, column(2900, 300))}\n}\n`;
    expect(blocked(src)).toHaveLength(1);
  });

  it("closes a cased opening: a narrow one alone, a wide one when no 1200 mm of it stays clear", () => {
    const opening = (w: number) => `opening id=o on n at 3000 width ${w}`;
    expect(blocked(one(SHELL, FLOOR, opening(1000), column(2900, 300)))[0]!.message).toContain(
      "but a column leaves 200 mm (100 mm short)",
    );
    // 2400 wide from x 1800: 1100 clear before the column at 2900, 1000 after it.
    const [w] = blocked(one(SHELL, FLOOR, opening(2400), column(2900, 300)));
    expect(w!.message).toContain("a column in its 300 mm approach leaves 1100 mm of its 2400 mm clear");
    expect(blocked(one(SHELL, FLOOR, opening(2600), column(2900, 300)))).toEqual([]);
    // From x 1700 to 4300, a column at 2400 to 2700 leaves 1600 clear and a table at 3700 to 4100 leaves 2000.
    // Together they leave 1000.
    const table = "furniture table at (3700,200) size 400x400";
    expect(blocked(one(SHELL, FLOOR, opening(2600), column(2400, 300)))).toEqual([]);
    expect(blocked(one(SHELL, FLOOR, opening(2600), table))).toEqual([]);
    expect(blocked(one(SHELL, FLOOR, opening(2600), column(2400, 300), table))[0]!.message).toContain(
      "leave 1000 mm of its 2600 mm clear",
    );
  });

  it("`describe --facts clearances` names it", () => {
    const facts = (src: string) => describe(ok(src), { facts: ["clearances"] }).clearances!.doorways;
    expect(facts(one(SHELL, FLOOR, door(), column(2900, 300)))[0]!.approach).toEqual({
      need_mm: 300,
      blocked_by: { id: "c", clear_mm: 200, kind: "column" },
    });
    const wide = one(SHELL, FLOOR, "opening id=o on n at 3000 width 2400", column(2900, 300));
    expect(facts(wide)[0]!.stretch).toEqual({ clear_mm: 1100, need_mm: 1200, pieces: [], columns: ["c"] });
  });
});

suite("a column that could not be read (RM9.491)", () => {
  it("is said of every doorway in the facts, a landing door too, never read as none", () => {
    // A plugin's column that gives no size: what it blocks is not known.
    const round = registerElement({
      kind: "column",
      keyword: "column",
      idPrefix: () => "column",
      parse(ctx: any) {
        const kw = ctx.eatKeyword("column");
        ctx.eatKeyword("at");
        return { kind: "column", id: "", at: ctx.parsePoint(), line: kw.line };
      },
      resolve: (n: any, ctx: any) => ({ kind: "column", id: ctx.id, at: ctx.evalPt(n.at), r: 200 }),
      bounds: (e: any) => [e.at],
      render: () => [],
    } as unknown as ElementDef);
    const src = one(WALLS, HALL, stair(), front(9430), "door id=side on w at 3000 width 900", "column at (6000,6000)");
    const { doorways } = describe(src, { facts: ["clearances"], plugins: [round] }).clearances!;
    const unread = { need_mm: 300, blocked_by: null, columns_unread: true };
    expect(doorways.map((d) => [d.id, d.approach, d.unmeasured])).toEqual([
      ["front", unread, undefined],
      ["side", unread, undefined],
    ]);
  });
});

const WALLS = `wall id=n exterior thickness 300 { (3850,150) (11000,150) }
    wall id=o exterior thickness 300 { (11000,0) (11000,8000) }
    wall id=s exterior thickness 300 { (11150,8000) (3850,8000) }
    wall id=w exterior thickness 300 { (4000,8000) (4000,0) }`;
const HALL = "room id=kg at (4150,300) size 6700x7550";
/** The landing: x 8300 to 10560 along the wall, y 300 to 2000. The foot of the stair is at y 3300. */
const stair = (w = 1000) => `stair id=st6 dir up width ${w} {
      flight at (8300,2000) size ${w}x1300
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1560
    }`;
/** A door centred at `x` on the landing. */
const front = (x: number, w = 900) => `door id=front on n at ${x - 3850} width ${w} on st6.landing`;

suite("a door on a stair landing in the hints (RM9.491)", () => {
  it("keeps to the landing's edge when it moves off a column", () => {
    const src = one(WALLS, HALL, stair(), front(9000), column(9100, 450, "200x200"));
    const [w] = blocked(src);
    expect(w!.message).toContain("a column leaves 150 mm");
    // Left of the column the doorway would need x 8200 to 9100, past the landing's end at 8300. Right of it, 9300.
    expect(w!.fixes!.map((f) => f.edits[0]!.newText)).toEqual(["at 5900"]);
    expect(blocked(moved(src, w!.fixes!))).toEqual([]);
    // The landing holds the doorway to the millimetre, and a millimetre more than it does not.
    expect(blocked(one(WALLS, HALL, stair(), front(8900, 1200), column(9200, 450, "160x200")))[0]!.fixes).toHaveLength(
      1,
    );
    const none = blocked(one(WALLS, HALL, stair(), front(8900, 1200), column(9200, 450, "161x200")))[0]!;
    expect(none.fixes).toBeUndefined();
    expect(none.hints!.join(" ")).not.toMatch(/move the door \d/);
  });

  it.each(TURNS)("the column is seen however the part is turned, %s", (how) => {
    expect(blocked(placed(how, WALLS, HALL, stair(), front(9000), column(9100, 450, "200x200")))).toHaveLength(1);
    expect(blocked(placed(how, WALLS, HALL, stair(), front(9000), column(9100, 700, "200x200")))).toEqual([]);
  });

  const shelf = (at: number, size = "900x300") =>
    `furniture shelf id=sh against wall n offset ${at} size ${size} in kg`;
  /** A wall the shelf runs into, at `x`. */
  const stub = (x: number) => `wall id=p partition thickness 100 { (${x},300) (${x},1200) }`;
  const hint = (src: string) =>
    found(src, "W_FURNITURE_WALL_COLLISION")[0]!
      .hints!.join(" ")
      .match(/`offset (\d+)` clears it/)?.[1];

  it("a piece may stand below the door where the landing is high enough", () => {
    // At 4700 mm to the storey above, the landing is over head height: the nearest place is past the stub,
    // under the door.
    const high = one(WALLS, HALL, stair(), front(9430), stub(8550), shelf(5000)).replace("height 2350", "height 4700");
    expect(hint(high)).toBe("5200");
    const after = high.replace("offset 5000", "offset 5200");
    for (const code of ["W_FURNITURE_WALL_COLLISION", "W_FURNITURE_ON_STAIR", "W_DOORWAY_BLOCKED"])
      expect(found(after, code)).toEqual([]);
  });

  it("but not on the far side of the wall, where the next room is entered at floor level", () => {
    // Behind the wall the door takes 5130 to 6030 along it, and its leaf sweeps from there: the nearest place
    // is on the other side of the stub, 750 mm off.
    const far = one(
      WALLS,
      HALL,
      "room id=nb at (4150,-4000) size 6700x4000",
      stair(),
      front(9430),
      "wall id=p partition thickness 100 { (8550,0) (8550,-900) }",
      "furniture shelf id=sh against wall n offset 5000 size 900x300 in nb",
    ).replace("height 2350", "height 4700");
    expect(hint(far)).toBe("4200");
  });

  it("and gets no position when the storey has too many stairs to read", { timeout: 30_000 }, () => {
    // 2200 more stairs and 2200 openings off to the side pass the stair rules' work budget.
    const far = `for i in 0..2200 { stair at (40000+i*2000,40000) size 1000x3000 dir up }
      for i in 0..2200 { opening at (40000+i*2000,90000) width 900 }`;
    const wide = one(WALLS, HALL, stair(), front(9430), stub(8550), shelf(5000), far);
    const said = found(wide, "W_FURNITURE_WALL_COLLISION")[0]!.hints!.join(" ");
    expect(said).not.toMatch(/`offset \d+`|no position/);
  });

  it("and is sent clear of the stair where it is not", () => {
    const low = one(WALLS, HALL, stair(), front(9430), stub(8550), shelf(5000));
    // The landing starts at 8300, 4450 along the wall: the 900 mm shelf ends there.
    expect(hint(low)).toBe("4000");
    const after = low.replace("offset 5000", "offset 4000");
    for (const code of ["W_FURNITURE_WALL_COLLISION", "W_FURNITURE_ON_STAIR"]) expect(found(after, code)).toEqual([]);
  });
});

suite("the walk measured again with a wider stair (RM9.491)", () => {
  const rooms = `room id=a at (6000,300) size 4850x7550
    room id=b at (4150,300) size 1850x7550
    wall id=p partition thickness 100 { (6000,300) (6000,7850) }
    door id=dd at (6000,1000) width 1000 wall p`;
  /** A shelf beside the flight, `gap` mm from its side, with the way to the other room between them. */
  const beside = (gap: number) => `furniture shelf at (6050,2300) size ${8300 - gap - 6050}x600`;
  const narrow = (gap: number, st = stair(800)) =>
    lint(ok(one(WALLS, rooms, st, "door id=front at (9430,150) width 1010 wall n on st6.landing", beside(gap))), {
      ruleset: { minPathClearWidthMm: 900 },
    }).filter((d) => d.code === "W_PATH_TOO_NARROW");
  const PROMISE = "With it widened the walk clears the 900 mm minimum.";

  it("the wider flight takes floor from the way beside it", () => {
    // Widened to 900 toward the shelf, the flight leaves 900 of 1000 mm, which the 100 mm cells read as 700.
    const toward = stair(900)
      .replace("(8300,2000)", "(8200,2000)")
      .replace("(8300,300) size 2260", "(8200,300) size 2360");
    expect(narrow(1000, toward)).toHaveLength(1);
    const warned = narrow(1000);
    expect(warned).toHaveLength(2);
    expect(warned.filter((d) => d.hints!.includes(PROMISE))).toHaveLength(1);
    // With room enough either way the promise covers both rooms, and holds.
    expect(narrow(1100)).toHaveLength(1);
    expect(narrow(1100)[0]!.hints).toContain(PROMISE);
    expect(narrow(1100, toward)).toEqual([]);
    expect(narrow(1100, stair(900))).toEqual([]);
  });

  it("nothing is promised for a stair whose second flight runs across the first", () => {
    // Widened, the second flight pushes the landing and the foot 100 mm out, toward the shelf at y 3000.
    const plan = (...more: string[]) =>
      lint(
        ok(
          one(
            WALLS,
            rooms,
            `stair id=st6 dir up width 800 {
              flight at (8300,1100) size 800x1300
              landing at (8300,300) size 1200x800
              flight at (9500,300) size 1300x800
            }`,
            "door id=front at (8900,150) width 1010 wall n on st6.landing",
            ...more,
            "furniture shelf at (6050,3000) size 4800x600",
          ),
        ),
        { ruleset: { minPathClearWidthMm: 900 } },
      ).filter((d) => d.code === "W_PATH_TOO_NARROW");
    // Nor together with another door: only that one was measured wider.
    for (const found of [plan(), plan("door id=side on w at 3000 width 860")]) {
      expect(found.length).toBeGreaterThan(0);
      expect(found.flatMap((d) => d.hints!).join("\n")).not.toMatch(/widened the walk clears|widened together/);
    }
  });

  it.each(["", "rotate 90", "mirror x"])("no route crosses the flight, %s", (how) => {
    // The foot of the stair stands on the hall's edge, against a wall, so nobody steps off there. The hall is
    // cut in two by the stair, and the bath is on the far side of it from the way in.
    const plan = (y: number) =>
      placed(
        how,
        `wall id=n exterior thickness 300 { (3850,150) (11000,150) }
         wall id=o exterior thickness 300 { (11000,0) (11000,${y + 300}) }
         wall id=s exterior thickness 300 { (150,${y + 150}) (14300,${y + 150}) }
         wall id=w partition thickness 300 { (4000,${y + 300}) (4000,0) }
         wall id=l exterior thickness 300 { (3850,150) (150,150) (150,${y + 150}) }
         wall id=q exterior thickness 300 { (11000,150) (14300,150) (14300,${y + 150}) }`,
        `room id=kg at (4150,300) size 6700x${y - 300} label "Hall"`,
        `room id=bed at (300,300) size 3550x${y - 300} label "Bedroom"`,
        `room id=bath at (11150,300) size 3000x${y - 300} label "Bathroom"`,
        "door id=main at (150,2500) width 1000 wall l",
        "door id=side at (4000,2500) width 1000 wall w",
        "door id=r at (11000,2700) width 900 wall o",
        stair().replace("1000x1560", "1000x300"),
        "door id=front at (9430,150) width 1010 wall n on st6.landing",
      );
    const reached = (y: number) => describe(ok(plan(y))).circulation!.rooms.map((r) => r.roomId);
    expect(reached(3300)).toEqual(["u.kg", "u.bed"]);
    expect(describe(plan(3300)).circulation!.routes).toEqual([]);
    // 100 mm of floor past the foot, and the walk goes round it.
    expect(reached(3400)).toEqual(["u.kg", "u.bed", "u.bath"]);
  });

  it("the floor behind the stair is not reached through it", () => {
    // Between the walls the stair and a sofa past its foot leave a pocket at the foot.
    const well = (y: number, piece: string) =>
      one(
        WALLS,
        `room id=kg at (8150,300) size 2700x${y}`,
        "wall id=w2 exterior thickness 100 { (8100,300) (8100,8000) }",
        stair(),
        "door id=front at (9430,150) width 1010 wall n on st6.landing",
        piece,
      );
    const shut = (y: number, piece = "") => found(well(y, piece), "W_ROOM_NO_CLEAR_PATH");
    expect(shut(4500, "furniture sofa at (8150,3400) size 1400x700")).toHaveLength(1);
    expect(shut(4500)).toEqual([]);
    // A sofa over the whole foot leaves nobody a place to step off, and little floor besides.
    const small = one(
      WALLS,
      "room id=kg at (8300,300) size 2260x4000",
      stair(),
      "door id=front at (9430,150) width 1010 wall n on st6.landing",
      "furniture sofa at (8300,3350) size 2260x900",
    );
    expect(found(small, "W_ROOM_NO_CLEAR_PATH")).toHaveLength(1);
    expect(
      found(small.replace("(8300,3350) size 2260x900", "(8300,3700) size 2260x600"), "W_ROOM_NO_CLEAR_PATH"),
    ).toEqual([]);
    // A stairwell drawn round the stair has little floor of its own: no piece is to blame.
    expect(shut(3100)).toEqual([]);
  });
});

suite("`finish` stands no piece against a column (RM9.491)", () => {
  const furnished = (x: number, y: number, size: string) => {
    const src = one(
      "wall id=n exterior thickness 200 { (0,0) (2450,0) (2450,2850) (0,2850) close }",
      'room id=a at (0,0) size 2450x2850 label "Bedroom" uses bedroom',
      "door id=d on n at 7850 width 700 swing out",
      column(x, y, size),
    );
    const out = finish(src).source;
    expect(found(out, "W_FURNITURE_OVERLAP")).toEqual([]);
    return out.match(/furniture (\w+)[^\n]*/g) ?? [];
  };
  it("and keeps off a landing door on the far side of its wall, where the floor is its own", () => {
    const src = one(
      WALLS,
      HALL,
      stair(),
      front(9430),
      `room id=nb at (8000,-3300) size 2850x3300 label "Bedroom" uses bedroom`,
      "wall id=e exterior thickness 300 { (11000,0) (11000,-3450) }",
      "wall id=g exterior thickness 300 { (11000,-3450) (7850,-3450) }",
      "wall id=e2 exterior thickness 300 { (7850,-3450) (7850,0) }",
      "door id=side on e2 at 600 width 800 swing out",
    );
    const pieces = (plan: string) => finish(ok(plan)).source.match(/furniture [^\n]* in nb[^\n]*/g);
    // As if the door stood on the floor on both sides: a wardrobe in front of it is not offered.
    expect(pieces(src)).toHaveLength(1);
    expect(pieces(src)).toEqual(pieces(src.replace(" on st6.landing", "")));
  });

  it("and finds the bed the place that is left", () => {
    // Every first corner for the 1500 x 2000 bed holds the column but the right one.
    expect(furnished(300, 900, "150x250")).toEqual([
      "furniture bed in a anchor top-right flush size 1500x2000 rotate 0",
    ]);
  });
});
