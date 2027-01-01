/**
 * Card RM9.920: advice that did not work when followed, and two pages the program did not keep to.
 * Each remedy below is written into the plan and checked again: a second `title` block
 * (`W_SETTING_REPEATED`), a `strip` in a plan of levels (`E_LEVEL_MIX`, `E_STRIP_NEST`), two roof
 * linings that never meet (`E_ROOF_CEILING`) and a bar counter with separate stools
 * (`W_SEAT_DRAWN_TWICE`); then a lining's ground figures and the floor wash under `style furniture`.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, format, lint } from "../src/index.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { interiorWalls } from "../src/terrain.js";

const plan = (...lines: string[]): string => `plan "E" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
const run = (src: string) => compile(src, { noCache: true });
const codes = (src: string): string[] => run(src).diagnostics.map((d) => d.code ?? "");
const errors = (src: string): string[] =>
  run(src)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code ?? "");

suite("two `title` blocks merge field by field (L4)", () => {
  const ROOM = "room at (0,0) size 4000x3000";
  const repeats = (src: string) => run(src).diagnostics.filter((d) => d.code === "W_SETTING_REPEATED");

  it.each([
    [
      "no field in common",
      ['title { project "ALPHA" }', 'title { drawn_by "BETA" }'],
      'title { project "ALPHA" drawn_by "BETA" }',
      "`title` is written again, and the earlier `project` still applies",
    ],
    [
      "one overridden, two kept",
      ['title { project "A" date "D" number "1" }', 'title { project "B" }'],
      'title { project "B" date "D" number "1" }',
      "`title` is written again, overriding the earlier `project`, and the earlier `date` and `number` still apply",
    ],
    [
      "every field overridden",
      ['title { project "A" date "D" }', 'title { date "E" project "B" number "2" }'],
      'title { project "B" date "E" number "2" }',
      "`title` is written again, overriding the earlier `project`, `date`",
    ],
    [
      "an empty first block",
      ["title { }", 'title { project "A" }'],
      'title { project "A" }',
      "`title` is written again",
    ],
  ])("%s", (_name, blocks, once, message) => {
    const src = plan(...blocks, ROOM);
    const one = plan(once, ROOM);
    const [d, ...more] = repeats(src);
    expect(more).toEqual([]);
    expect(d!.message).toBe(message);
    expect(run(src).svg).toBe(run(one).svg);
    expect(repeats(one)).toEqual([]);
    // The hint followed: the earlier line may go only when nothing of it still applies.
    const later = plan(blocks[1]!, ROOM);
    const mayGo = d!.hints![0]!.endsWith("delete the earlier one");
    expect(mayGo).toBe(!message.includes("still"));
    expect(run(later).svg === run(src).svg).toBe(mayGo);
    // `fmt` keeps the plan.
    expect(run(format(src)).svg).toBe(run(src).svg);
  });

  it("a third block is read against every field written before it", () => {
    const src = plan('title { project "A" }', 'title { number "1" }', 'title { project "C" }', ROOM);
    expect(repeats(src).map((d) => d.message)).toEqual([
      "`title` is written again, and the earlier `project` still applies",
      "`title` is written again, overriding the earlier `project`, and the earlier `number` still applies",
    ]);
    expect(run(src).svg).toBe(run(plan('title { project "C" number "1" }', ROOM)).svg);
    // It points at both blocks still in force, the one before it first: `project` stands in the first.
    const pointed = repeats(src).map((d) => d.relatedSpans!.map((r) => src.slice(r.span.start, r.span.end)));
    expect(pointed).toEqual([['title { project "A" }'], ['title { number "1" }', 'title { project "A" }']]);
  });
});

suite("a third statement of a setting names every clause still in force", () => {
  it.each([
    [["height 3000 clear 2400", "height 2900", "height 2800"], "`clear 2400` still applies"],
    [["scale 1:50 hidden", "scale 1:100", "scale 1:200"], "`hidden` still applies"],
    [['theme mono { wall: "#111111" }', "theme mono", "theme mono"], "`wall` key still applies"],
  ])("%j", (lines, kept) => {
    const ds = run(plan(...lines, "room at (0,0) size 4000x3000")).diagnostics.filter(
      (d) => d.code === "W_SETTING_REPEATED",
    );
    expect(ds.map((d) => d.message.endsWith(kept))).toEqual([true, true]);
  });
});

suite("a `strip` in a plan of levels is not sent back and forth (L3, L33)", () => {
  const LEVEL = "room at (0,9000) size 3000x3000";
  const word = { right: "right-of", left: "left-of", down: "below", up: "above" } as const;

  it.each(["right", "left", "down", "up"] as const)("strip %s: both codes say the one fix, and it compiles", (dir) => {
    const cross = dir === "right" || dir === "left" ? "height" : "width";
    const strip = `strip ${dir} at (0,0) gap 100 ${cross} 3000 { room id=a size 2000 room id=b size 2500 }`;
    const beside = plan(strip, `level 1 { ${LEVEL} }`);
    const inside = plan(`level 1 { ${strip}\n ${LEVEL} }`);
    const mix = run(beside).diagnostics.find((d) => d.code === "E_LEVEL_MIX")!;
    const nest = run(inside).diagnostics.find((d) => d.code === "E_STRIP_NEST")!;
    expect(mix.message).toBe(nest.message);
    expect(mix.message).toBe('"strip" is only allowed at plan level without `level` blocks: place each room');
    for (const code of ["E_LEVEL_MIX", "E_STRIP_NEST"] as const) {
      expect(ERROR_CATALOG[code]!.fix).toContain("takes no `strip`, beside them or inside one");
      expect(ERROR_CATALOG[code]!.fix).toContain("each with an `id`");
      expect(ERROR_CATALOG[code]!.fix).toContain(`\`${word[dir]}\``);
    }
    // The fix: the first room as the strip puts it, the next one by its relation, with the same gap.
    const boxes = (src: string) =>
      describe(src)
        .rooms.filter((r) => r.id === "a" || r.id === "b")
        .map((r) => [r.id, r.bbox]);
    const alone = plan(strip);
    const [a] = describe(alone).rooms;
    const size = (main: number) => (cross === "height" ? `${main}x3000` : `3000x${main}`);
    const placed = [
      `room id=a at (${a!.bbox.x},${a!.bbox.y}) size ${size(2000)}`,
      `room id=b ${word[dir]} a gap 100 size ${size(2500)}`,
    ];
    const fixed = plan(`level 1 { ${placed.join("\n ")}\n ${LEVEL} }`);
    expect(errors(fixed)).toEqual([]);
    expect(boxes(fixed)).toEqual(boxes(alone));
  });

  it("a strip in a component or another strip still moves to the plan body of a plan without levels", () => {
    expect(ERROR_CATALOG.E_STRIP_NEST!.fix).toMatch(/^Move the `strip` to the plan body/);
    expect(codes(plan("component c() { strip right at (0,0) gap 0 height 3000 { room size 3000 } }", "c()"))).toContain(
      "E_STRIP_NEST",
    );
    expect(errors(plan("strip right at (0,0) gap 0 height 3000 { room size 3000 }"))).toEqual([]);
  });

  it("`datum level` stands beside the levels, and the list names it", () => {
    const src = (extra: string) =>
      plan(
        "datum level 0",
        extra,
        "level 0 { room at (0,0) size 1000x1000 }",
        "level 1 { room at (0,0) size 1000x1000 }",
      );
    expect(errors(src(""))).toEqual([]);
    const mix = run(src("room at (0,0) size 1000x1000")).diagnostics.find((d) => d.code === "E_LEVEL_MIX")!;
    expect(mix.message).toContain("`datum level`");
    expect(ERROR_CATALOG.E_LEVEL_MIX!.fix).toContain("`datum level`");
  });
});

suite("two linings that never meet: closer heights, never a `flat` (L2)", () => {
  // `ridge x` and `ridge y`, each side the high one: the quarter-turns and mirrors of one roof.
  const SIDES = [
    ["x", "up"],
    ["x", "down"],
    ["y", "left"],
    ["y", "right"],
  ] as const;
  const roof = (ridge: string, side: string, common: number, own: number, flat = "") =>
    plan(
      `wall exterior thickness 200 { (0,0) (${ridge === "x" ? "6000,0) (6000,4000) (0,4000" : "4000,0) (4000,6000) (0,6000"}) close }`,
      `roof overhang 500 ridge ${ridge} pitch 45 eaves 4400 ceiling ${common}${flat} ${side} ceiling ${own}`,
    );

  it.each(SIDES)("ridge %s, %s side", (ridge, side) => {
    for (const [common, own] of [
      [4400, 400],
      [400, 4400],
    ] as const) {
      const d = run(roof(ridge, side, common, own)).diagnostics.find((x) => x.code === "E_ROOF_CEILING")!;
      expect(d.message).toContain("bring the two `ceiling` heights closer");
      expect(d.message).not.toContain("flat");
      // No `flat` ever helped.
      for (let flat = 4400; flat <= 12400; flat += 400)
        expect(errors(roof(ridge, side, common, own, ` flat ${flat}`))).toEqual(["E_ROOF_CEILING"]);
    }
    // The inner faces stand 3800 apart at 45°: closer than that the linings meet, at it they do not.
    for (const near of [601, 2000, 4400]) expect(errors(roof(ridge, side, 4400, near))).toEqual([]);
    expect(errors(roof(ridge, side, 4400, 600))).toEqual(["E_ROOF_CEILING"]);
  });

  it("the catalogue does not offer a `flat` either", () => {
    expect(ERROR_CATALOG.E_ROOF_CEILING!.fix).not.toContain("or add a `flat`");
  });
});

suite("a bar counter with separate stools is redrawn as a `table` (L40)", () => {
  const FAMILY = /\bas an? `(\w+)`/;
  const room = (piece: string, rotate: number, at: string, size: string, stool: string, uses = "office", more = "") =>
    plan(
      "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }",
      `room id=r at (0,0) size 6000x6000 uses ${uses}`,
      more,
      `furniture ${piece} at (${at}) size ${size} rotate ${rotate}`,
      `furniture stool at (${stool}) size 400x400`,
    );
  // The bar's front faces down, left, up and right; the last row stands against a wall.
  it.each([
    [0, "2000,3000", "2400x600", "2300,3650"],
    [90, "3000,2000", "600x2400", "2550,2300"],
    [180, "2000,3000", "2400x600", "2300,2550"],
    [270, "3000,2000", "600x2400", "3650,2300"],
    [0, "2000,100", "2400x600", "2300,750"],
  ])("rotate %i at (%s)", (rotate, at, size, stool) => {
    const src = room("bar_counter", rotate, at, size, stool);
    const before = lint(src);
    const d = before.find((x) => x.code === "W_SEAT_DRAWN_TWICE")!;
    const plain = d.hints!.map((h) => FAMILY.exec(h)?.[1]).find(Boolean)!;
    const after = lint(room(plain, rotate, at, size, stool)).map((x) => x.code);
    expect(after).toEqual(before.map((x) => x.code).filter((c) => c !== "W_SEAT_DRAWN_TWICE"));
    // What the hint used to say raises another warning, against a wall too.
    expect(lint(room("counter", rotate, at, size, stool)).length).toBeGreaterThan(after.length);
  });

  const KITCHEN = [
    "furniture kitchen_sink at (5000,100) size 800x600",
    "furniture stove at (100,1500) size 600x600 rotate 270",
    "furniture fridge at (100,3500) size 600x600 rotate 270",
  ].join("\n  ");

  it.each(["office", "kitchen", "dining", "living"])("under a window, and in a room of use %s", (uses) => {
    const WINDOW = "window on w at 3000 width 1200";
    const list = (piece: string, more: string, y: number) =>
      lint(room(piece, 0, `2000,${y}`, "2400x600", `2300,${y + 650}`, uses, more)).map((x) => x.code!);
    for (const [win, y] of [
      [WINDOW, 100],
      [WINDOW, 3000],
      ["", 100],
    ] as const) {
      const added = (piece: string, more: string): string[] => {
        const before = list("bar_counter", more, y);
        expect(before).toContain("W_SEAT_DRAWN_TWICE");
        const after = list(piece, more, y);
        expect(after).not.toContain("W_SEAT_DRAWN_TWICE");
        return after.filter((c) => !before.includes(c));
      };
      expect(added("table", `${win}\n  ${KITCHEN}`)).toEqual([]);
      // A kitchen with no fitting but the bar was already told it lacks its defining ones.
      expect(added("table", win)).toEqual(uses === "kitchen" ? ["W_ROOM_NO_FIXTURE"] : []);
    }
    // A long `island` draws a hob, so under a window it is warned about.
    expect(list("island", WINDOW, 100)).toContain("W_HOB_UNDER_WINDOW");
  });
});

suite("a lining on the shell keeps its ground figures (L8)", () => {
  type P = readonly [number, number];
  /** The eight turns and mirrors of the square, about the origin. */
  const D4: readonly ((p: P) => P)[] = [
    ([x, y]) => [x, y],
    ([x, y]) => [-y, x],
    ([x, y]) => [-x, -y],
    ([x, y]) => [y, -x],
    ([x, y]) => [-x, y],
    ([x, y]) => [x, -y],
    ([x, y]) => [y, x],
    ([x, y]) => [-y, -x],
  ];
  const pts = (ps: readonly P[], g: (p: P) => P): string => ps.map((p) => `(${g(p).join(",")})`).join(" ");
  const box = (x0: number, y0: number, x1: number, y1: number): P[] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  const omitted = (g: (p: P) => P, walls: readonly string[], rooms: readonly P[][]): Record<string, unknown> =>
    Object.fromEntries(
      describe(
        plan(
          "site { terrain { tri (-90000,-90000,500) (190000,-90000,500) (-90000,190000,500) } }",
          `wall id=s exterior thickness 200 { ${pts(box(0, 0, 6000, 4000), g)} close }`,
          ...walls,
          ...rooms.map((r) => `room polygon ${pts(r, g)}`),
        ),
      ).heights!.walls!.map((w) => [w.id, w.ground_omitted ?? w.ground_max]),
    );
  const lining = (g: (p: P) => P, id: string, thickness: number, line: readonly P[]) =>
    `wall id=${id} lining thickness ${thickness} { ${pts(line, g)} }`;
  const WHOLE = [box(0, 0, 6000, 4000)];

  it("in every turn and mirror, written either way, thin or thick, one lining or two", () => {
    for (const g of D4) {
      for (const [thickness, y] of [
        [50, 125],
        [12, 106],
        [200, 200],
        // 25 mm off the shell's face: the line one thickness off still touches the shell.
        [50, 150],
      ] as const) {
        const line: P[] = [
          [100, y],
          [5900, y],
        ];
        for (const way of [line, [...line].reverse()])
          expect(omitted(g, [lining(g, "l", thickness, way)], WHOLE)).toEqual({ s: 500, l: 500 });
      }
      const two = [125, 175].map((y, i) =>
        lining(g, `l${i}`, 50, [
          [100, y],
          [5900, y],
        ]),
      );
      expect(omitted(g, two, WHOLE)).toEqual({ s: 500, l0: 500, l1: 500 });
      // Drawn to the inner face, as before.
      const face = [box(100, 100, 5900, 3900)];
      expect(
        omitted(
          g,
          [
            lining(g, "l", 50, [
              [100, 125],
              [5900, 125],
            ]),
          ],
          face,
        ),
      ).toEqual({ s: 500, l: 500 });
    }
  });

  it("the line moves on three times, and a deeper stack keeps the room's answer", () => {
    for (const g of D4) {
      // Each line stands on its neighbour's middle first, then where two linings touch: five in three moves.
      const stack = [125, 175, 225, 275, 325, 375].map((y, i) =>
        lining(g, `l${i}`, 50, [
          [100, y],
          [5900, y],
        ]),
      );
      expect(omitted(g, stack, WHOLE)).toEqual({
        s: 500,
        l0: 500,
        l1: 500,
        l2: 500,
        l3: 500,
        l4: 500,
        l5: "interior",
      });
    }
  });

  it("a partition's lining stays interior, and so does one with a room beyond the shell", () => {
    for (const g of D4) {
      const split = [box(0, 0, 3000, 4000), box(3000, 0, 6000, 4000)];
      const walls = [
        lining(g, "p", 100, [
          [3000, 0],
          [3000, 4000],
        ]),
        lining(g, "l", 50, [
          [3075, 100],
          [3075, 3900],
        ]),
        lining(g, "m", 50, [
          [2925, 100],
          [2925, 3900],
        ]),
      ];
      expect(omitted(g, walls, split)).toEqual({ s: 500, p: "interior", l: "interior", m: "interior" });
      const on = [
        lining(g, "l", 50, [
          [100, 125],
          [5900, 125],
        ]),
      ];
      const beyond = (x: number) => [...WHOLE, box(0, -3000, x, 0)];
      expect(omitted(g, on, beyond(6000))).toEqual({ s: 500, l: "interior" });
      // A room beyond half the run only.
      expect(omitted(g, on, beyond(3000))).toEqual({ s: 500, l: 500 });
    }
  });

  it("a partition of two walls that touch is one partition", () => {
    for (const g of D4) {
      const leaves = (x: number) => [
        lining(g, "a", 100, [
          [3000, 0],
          [3000, 4000],
        ]),
        lining(g, "b", 100, [
          [x, 0],
          [x, 4000],
        ]),
      ];
      const rooms = (x: number) => [box(0, 0, 3000, 4000), box(x, 0, 6000, 4000)];
      for (const [thickness, x] of [
        [12, 2944],
        [50, 2925],
      ] as const)
        for (const way of [
          [
            [x, 100],
            [x, 3900],
          ],
          [
            [x, 3900],
            [x, 100],
          ],
        ] as const) {
          const walls = [...leaves(3100), lining(g, "l", thickness, way)];
          expect(omitted(g, walls, rooms(3100))).toEqual({ s: 500, a: "interior", b: "interior", l: "interior" });
        }
      // Round an open cavity the two walls keep their figures, and so does a lining on one.
      const open = [
        ...leaves(3200),
        lining(g, "l", 12, [
          [2944, 100],
          [2944, 3900],
        ]),
      ];
      expect(omitted(g, open, rooms(3200))).toEqual({ s: 500, a: 500, b: 500, l: 500 });
      // An outer leaf against the shell leads outside, not to a room.
      const outer = [
        lining(g, "o", 100, [
          [0, -150],
          [6000, -150],
        ]),
        lining(g, "l", 12, [
          [100, 106],
          [5900, 106],
        ]),
      ];
      expect(omitted(g, outer, WHOLE)).toEqual({ s: 500, o: 500, l: 500 });
    }
  });

  it("a curved lining on a round shell, the room drawn to the shell's centreline", () => {
    const round = (beyond: string) =>
      describe(
        plan(
          "site { terrain { tri (-90000,-90000,500) (190000,-90000,500) (-90000,190000,500) } }",
          "wall id=s exterior thickness 300 { (0,4000) arc (8000,4000) radius 4000 arc (0,4000) radius 4000 }",
          "wall id=l lining thickness 100 { (200,4000) arc (7800,4000) radius 3800 }",
          "room circle at (4000,4000) radius 4000",
          beyond,
        ),
      ).heights!.walls!.map((w) => w.ground_omitted);
    expect(round("")).toEqual(["arc", "arc"]);
    // Ground floor all round it: inside the building, as a straight one is.
    expect(round("room at (-2000,-2000) size 12000x12000")).toEqual(["interior", "interior"]);
  });

  it("a room's edge on the probe line, or past it by any of the bodies' depths, is never run past", () => {
    // The room ends `cut` mm outside the shell's centreline, from inside the lining to well past the shell:
    // the lining is interior only where the floor goes on beyond the shell and every line it could ask.
    for (const g of D4)
      for (const [cut, want] of [
        [-50, 500],
        [0, 500],
        [50, 500],
        [100, 500],
        [3000, "interior"],
      ] as const) {
        const line = lining(g, "l", 200, [
          [100, 200],
          [5900, 200],
        ]);
        expect(omitted(g, [line], [box(0, -cut, 6000, 4000)])).toMatchObject({ l: want });
      }
  });

  it("a long row of parallel walls that touch stays a small part of the step budget", () => {
    const room = [{ at: { x: -10000, y: -10000 }, size: { w: 200000, h: 200000 } }];
    const row = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        points: [
          { x: 0, y: i * 50 },
          { x: 90000, y: i * 50 },
        ],
        closed: false,
        thickness: 50,
      }));
    const used = (n: number): number => {
      const r = withStepMeter(0, () => interiorWalls(row(n), room));
      expect("value" in r && r.value.size).toBe(n);
      return r.used;
    };
    expect(used(800)).toBeLessThan(MAX_EVAL_STEPS / 40);
    expect(used(800) / used(400)).toBeLessThan(4.5);
  });
});

suite("`style furniture { fill }` drops the floor's wash as the theme form does (L11)", () => {
  const body = (floor: string) => [
    `room at (0,0) size 6000x4000 floor ${floor}`,
    "furniture sofa at (500,500) size 2000x900",
    "legend all",
  ];
  it.each(["timber", "carpeting", "stone"])("%s", (floor) => {
    const styled = run(plan("theme rendered", 'style furniture { fill: "#eeeeee" }', ...body(floor))).svg;
    expect(styled).toBe(run(plan('theme rendered { furniture: "#eeeeee" }', ...body(floor))).svg);
    // Only the fill does: a stroke of its own, or another kind's fill, keeps the wash.
    const washed = /fill="(#[0-9a-f]{6})"/g;
    const fills = (src: string) => new Set([...run(src).svg.matchAll(washed)].map((m) => m[1]));
    const wash = [...fills(plan("theme rendered", ...body(floor)))].filter(
      (f) => !fills(plan('theme rendered { furniture: "#eeeeee" }', ...body(floor))).has(f),
    );
    expect(wash.length).toBeGreaterThan(0);
    for (const other of ['style furniture { stroke: "#111111" }', 'style stair { fill: "#eeeeee" }'])
      for (const f of wash) expect(fills(plan("theme rendered", other, ...body(floor))).has(f!)).toBe(true);
  });

  it.each(["", "theme mono", "theme rendered"])(
    "a legend's furniture swatch is drawn as the furniture is: %s",
    (theme) => {
      const swatch = (...lines: string[]) =>
        run(plan(theme, ...lines, ...body("timber")))
          .scene!.nodes.filter((n) => n.layer === "annotations")
          .map((n) => n.paint);
      const styled = JSON.stringify(swatch('style furniture { fill: "#123456" stroke: "#654321" }'));
      expect(styled).toContain("#123456");
      expect(styled).toContain("#654321");
      expect(JSON.stringify(swatch())).not.toContain("#123456");
    },
  );
});
