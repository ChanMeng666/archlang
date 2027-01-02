/**
 * Limits the documentation states for eleven checks, each read on both sides (card RM9.919), and
 * `W_ACCESSIBLE_WC_SIDE_WALL` on a pan of exactly twice the figure, in every turn and mirrored.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, describe as facts, ERROR_CATALOG, impact, lint, lintWithCoverage } from "../src/index.js";
import { classifyLabelUses } from "../src/vocabulary.js";

const plan = (body: string): string => `plan "E" {\n  units mm\n${body}\n}\n`;
const of = (code: string, body: string, opts: Parameters<typeof lint>[1] = {}) => {
  expect(compile(plan(body)).errors, body).toEqual([]);
  return lint(plan(body), opts).filter((d) => d.code === code);
};
const box = (w: number, h: number, t = 200): string =>
  `wall id=s exterior thickness ${t} { (0,0) (${w},0) (${w},${h}) (0,${h}) close }\n`;

describe("W_ACCESSIBLE_WC_SIDE_WALL: a pan of exactly twice the figure", () => {
  const CODE = "W_ACCESSIBLE_WC_SIDE_WALL";
  const SIZE = 6000;
  /** A pan `wide` mm wide backed onto one face of a 6 m square room, its left end `off` mm from the corner face. */
  const pan = (turn: number, wide: number, off: number): string => {
    const lo = 100 + off;
    const end = SIZE - 100 - 700;
    const size = turn % 180 === 0 ? `${wide}x700` : `700x${wide}`;
    const at = { 0: `(${lo},100)`, 90: `(${end},${lo})`, 180: `(${lo},${end})`, 270: `(100,${lo})` }[turn]!;
    return `furniture id=p wc at ${at} size ${size} rotate ${turn}`;
  };
  const room = (piece: string, place = ""): string => {
    const inside = `${box(SIZE, SIZE)}room id=r at (0,0) size ${SIZE}x${SIZE} label "Accessible WC" uses wc\n${piece}`;
    return place ? `component Bath() {\n${inside}\n}\nplace Bath() as b ${place}` : inside;
  };
  const wide = (body: string): boolean =>
    (lintWithCoverage(plan(body)).coverage?.families ?? []).some((f) =>
      (f.skipped ?? []).some((x) => x.reason === "wide-wc-pan"),
    );

  for (const place of ["", "at (0,0) mirror x", "at (0,0) mirror y", "at (0,0) rotate 90"])
    for (const turn of [0, 90, 180, 270])
      it(`turned ${turn}${place && `, placed ${place}`}`, () => {
        // 1000 mm: judged as 999 is. 1001 is more than twice 500 mm, and is left out.
        expect(of(CODE, room(pan(turn, 999, 2000), place))).toHaveLength(1);
        expect(of(CODE, room(pan(turn, 1000, 2000), place))).toHaveLength(1);
        expect(wide(room(pan(turn, 1000, 2000), place))).toBe(false);
        expect(of(CODE, room(pan(turn, 1001, 2000), place))).toEqual([]);
        expect(wide(room(pan(turn, 1001, 2000), place))).toBe(true);
        // Flush with the side wall, the centreline is at the figure; 1 mm off, it is past it.
        expect(of(CODE, room(pan(turn, 1000, 0), place))).toEqual([]);
        expect(of(CODE, room(pan(turn, 1000, 1), place))).toHaveLength(1);
      });

  it("the quoted slide, followed, clears the warning", () => {
    for (const turn of [0, 90, 180, 270])
      for (const off of [1, 350, 2000]) {
        const [d] = of(CODE, room(pan(turn, 1000, off)));
        expect(d!.message).toContain(`centreline ${500 + off} mm from the nearer side wall`);
        const by = Number(/slide it at least (\d+) mm/.exec(d!.hints!.join("\n"))![1]);
        expect(by).toBe(off);
        expect(of(CODE, room(pan(turn, 1000, off - by)))).toEqual([]);
      }
  });

  it("with no side wall in reach, a wall drawn flush with the pan clears it", () => {
    const open = (extra: string): string =>
      `wall exterior thickness 200 { (0,0) (30000,0) }\nroom id=r at (0,0) size 30000x4000 label "Accessible WC" uses wc\n` +
      `furniture wc at (14000,100) size 1000x700\n${extra}`;
    const [d] = of(CODE, open(""));
    expect(d!.hints!.join("\n")).toContain("its centreline 500 mm or less from the side wall");
    expect(of(CODE, open("wall partition thickness 100 { (13950,0) (13950,2000) }"))).toEqual([]);
  });
});

describe("limits the pages state", () => {
  const cause = (code: keyof typeof ERROR_CATALOG): string => ERROR_CATALOG[code]!.cause;

  it("W_CONNECTOR_AMBIGUOUS measures each room's cover from 50 mm inside the jamb", () => {
    const door = (x: number): string =>
      `${box(8000, 5000)}wall partition thickness 100 { (4000,0) (4000,5000) }\n` +
      `room id=a at (0,0) size 4000x5000\nroom id=b at (4000,0) size 4000x5000\ndoor on s at ${x} width 900`;
    // Jamb at x − 450, the partition's face at 3950: 3950 − (x − 450 + 50) is 100 at 4250.
    expect(of("W_CONNECTOR_AMBIGUOUS", door(4250))).toHaveLength(1);
    expect(of("W_CONNECTOR_AMBIGUOUS", door(4251))).toEqual([]);
    expect(cause("W_CONNECTOR_AMBIGUOUS")).toContain("from 50 mm inside each jamb");
  });

  it("W_BOUNDARY_NO_WALL measures to the face of the wall that ends the run", () => {
    const stub = (y: number, t: number): string =>
      `${box(8000, 4000, t)}wall partition thickness 100 { (4000,0) (4000,${y}) }\n` +
      "room id=a at (0,0) size 4000x4000 uses bedroom\nroom id=b at (4000,0) size 4000x4000 uses storage";
    for (const t of [200, 400]) {
      expect(of("W_BOUNDARY_NO_WALL", stub(3100, t))).toEqual([]);
      expect(of("W_BOUNDARY_NO_WALL", stub(3099, t))).toEqual([]);
      const face = 4000 - t / 2;
      expect(of("W_BOUNDARY_NO_WALL", stub(face - 900, t))).toEqual([]);
      expect(of("W_BOUNDARY_NO_WALL", stub(face - 901, t))).toHaveLength(1);
    }
    expect(of("W_BOUNDARY_NO_WALL", stub(3050, 200))).toEqual([]);
    expect(of("W_BOUNDARY_NO_WALL", stub(2950, 200))[0]!.message).toContain("open for 950 mm");
    expect(cause("W_BOUNDARY_NO_WALL")).toContain("850 mm short of a 200 mm shell's inner face leaves 850 mm open");
  });

  it("W_HOB_UNDER_WINDOW reads a hob within 30 mm of the wall's face", () => {
    const hob = (y: number, t: number): string =>
      `wall id=w exterior thickness ${t} { (0,0) (4000,0) }\nwindow at (2000,0) width 1200 wall w\n` +
      `furniture stove at (1700,${y}) size 600x600`;
    for (const t of [200, 300]) {
      expect(of("W_HOB_UNDER_WINDOW", hob(t / 2 + 30, t))).toHaveLength(1);
      expect(of("W_HOB_UNDER_WINDOW", hob(t / 2 + 31, t))).toEqual([]);
    }
    expect(cause("W_HOB_UNDER_WINDOW")).toContain("no more than 30 mm off the wall's face");
  });

  it("W_DIM_INSIDE leaves out `offset 0` and a line on or past the box round the rooms", () => {
    const dim = (offset: number): string =>
      `${box(6000, 4000)}room at (0,0) size 6000x4000\ndim (0,2000)->(6000,2000) offset ${offset}`;
    for (const off of [1, 1950, 1998]) expect(of("W_DIM_INSIDE", dim(off)), `${off}`).toHaveLength(1);
    for (const off of [0, 2000, 2050]) expect(of("W_DIM_INSIDE", dim(off)), `${off}`).toEqual([]);
  });

  it("W_SWING_OBSTRUCTED counts furniture that touches the sweep, and not a column", () => {
    const at = (piece: string): string =>
      `wall id=p partition thickness 100 { (0,0) (5000,0) }\ndoor on p at 2000 width 900 swing in\n${piece}`;
    const sofa = (y: number): string => at(`furniture sofa at (500,${y}) size 3000x900`);
    expect(of("W_SWING_OBSTRUCTED", sofa(900))[0]!.message).toContain("(0 mm short)");
    expect(of("W_SWING_OBSTRUCTED", sofa(901))).toEqual([]);
    // The open leaf runs from the hinge (1550,0) to y 900: a column there touches its tip, and 1 mm in is hit.
    const column = (y: number): string => at(`column at (1400,${y}) size 300x300`);
    const edges = [899, 900].map((y) => of("W_SWING_OBSTRUCTED", column(y)).length);
    expect(edges).toEqual([1, 0]);
  });

  it("an unknown `rail` edge is a parse error, on a balcony as on a deck", () => {
    const codes = (kind: string, edge: string): string[] =>
      compile(plan(`outdoor ${kind} at (0,0) size 1200x1500 rail ${edge}`))
        .diagnostics.filter((d) => d.severity === "error")
        .map((d) => d.code ?? "");
    for (const kind of ["balcony", "deck"])
      for (const edge of ["sideways", "west"]) expect(codes(kind, edge)).toEqual(["E_PARSE"]);
    expect(codes("deck", "top")).toContain("E_OUTDOOR_RAIL");
    expect(codes("balcony", "top")).toEqual([]);
    expect(ERROR_CATALOG.E_OUTDOOR_RAIL!.message).not.toContain("unknown");
  });

  it("rooms are adjacent across up to 200 mm, whatever stands between them", () => {
    const adjacent = (gap: number, t: number): number =>
      facts(
        plan(
          `room id=a at (0,0) size 2000x2000\nroom id=b at (${2000 + gap},0) size 2000x2000\n` +
            `wall partition thickness ${t} { (${2000 + gap / 2},0) (${2000 + gap / 2},2000) }`,
        ),
      ).rooms[0]!.adjacent.length;
    for (const t of [100, 400]) expect([adjacent(200, t), adjacent(201, t)]).toEqual([1, 0]);
  });

  it("W_ROOM_TOO_NARROW asks 900 mm of a hall, circulation or entry space under `uk` and 914 under `us`", () => {
    for (const [profile, least] of [
      ["uk-residential-advisory", 900],
      ["us-residential-advisory", 914],
    ] as const)
      for (const use of ["hall", "circulation", "entry"]) {
        const room = (w: number): string => `room at (0,0) size ${w}x6000 uses ${use}`;
        expect(of("W_ROOM_TOO_NARROW", room(least), { profile })).toEqual([]);
        expect(of("W_ROOM_TOO_NARROW", room(least - 1), { profile })).toHaveLength(1);
      }
    expect(cause("W_ROOM_TOO_NARROW")).toContain("900 mm under `uk` or 914 mm under `us`");
  });

  it("`family` yields to the first list's kinds and not to the second's", () => {
    for (const [label, use] of [
      ["Family Bedroom", "bedroom"],
      ["Family Bathroom", "bath"],
      ["Family WC", "wc"],
      ["Family Kitchen", "kitchen"],
      ["Family Foyer", "entry"],
      ["Family Hall", "hall"],
      ["Family Garage", "garage"],
      ["Family Laundry", "living"],
      ["Family Store", "living"],
      ["Family Office", "living"],
    ])
      expect(classifyLabelUses(label!).uses, label).toEqual([use]);
  });

  it("a thicker wall moves `flush` pieces of both named examples with no recorded dependency", () => {
    for (const [name, was, now] of [
      ["two-storey", 200, 300],
      ["townhouse", 300, 400],
    ] as const) {
      const src = readFileSync(`examples/${name}.arch`, "utf8");
      const edited = src.replace(`let T = ${was} `, `let T = ${now} `);
      expect(edited).not.toBe(src);
      expect(JSON.stringify(impact(src, edited)), name).toContain(`"why":[],"root":"unexplained"`);
    }
  });
});
