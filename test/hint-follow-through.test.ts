/**
 * Advice that used to leave its problem standing (RM9.832, RM9.840): each case writes the mistake,
 * does what the message, hint or `fix` says, and compiles the result.
 */
import { readFileSync } from "node:fs";
import { describe as group, expect, it } from "vitest";
import { applyFixes, compile, describe, diagnosticToJson, lint } from "../src/index.js";
import { ERROR_CATALOG } from "../src/error-catalog.js";
import { runArch } from "./helpers/cli.js";

const plan = (...lines: string[]) => `plan "P" {\n${lines.map((l) => `  ${l}`).join("\n")}\n}`;
const failures = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
const errors = (src: string) => failures(src).map((d) => `${d.code}: ${d.message}`);
const codes = (src: string) => failures(src).map((d) => d.code);
const hintsOf = (src: string, code: string) => failures(src).find((d) => d.code === code)?.hints ?? [];

async function cli(argv: string[], input: string): Promise<{ code: number | null; out: string; err: string }> {
  const r = await runArch(argv, { input });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

type Pt = readonly [number, number];
const TURNS: [string, (p: Pt) => Pt][] = [
  ["as drawn", ([x, y]) => [x, y]],
  ["turned 90", ([x, y]) => [12000 - y, x]],
  ["turned 180", ([x, y]) => [12000 - x, 12000 - y]],
  ["mirrored", ([x, y]) => [12000 - x, y]],
];
const ring = (ps: readonly Pt[], f: (p: Pt) => Pt, back: boolean) =>
  (back ? [...ps].reverse() : ps).map((p) => `(${f(p).join(",")})`).join(" ");

group("a use the language does not have", () => {
  const rest = [
    "room id=b at (4000,0) size 2000x4000",
    "walls from rooms exterior 200 partition 100",
    "door on a.bottom at center width 900",
    "door between a and b at center width 900",
    "window on a.top width 900",
  ];
  const room = (uses: string) => `room id=a at (0,0) size 4000x4000 ${uses}`;

  it.each([
    ["one word", "uses shop"],
    ["several words", "uses shop prep_area"],
    ["a comma", "uses shop, prep"],
    ["a quoted word", 'uses "shop"'],
    ["nothing at all", "uses"],
    ["an outdoor word", "uses terrace"],
    ["a clause after it", 'uses shop label "Shop" floor tile'],
  ])("is the only error, and the room is still there: %s", (_name, uses) => {
    const src = plan(room(uses), ...rest);
    expect(errors(src)).toEqual([expect.stringContaining("E_PARSE: Expected one or more room uses")]);
    // The message's way out: a listed use, or none and a label.
    expect(errors(plan(room("uses office"), ...rest))).toEqual([]);
    expect(errors(plan(room('label "Shop"'), ...rest))).toEqual([]);
  });

  it("takes a wrong word on the next line as one error too, but not that line's own statement", () => {
    for (const word of ["shop", "shop prep"])
      expect(codes(plan(room(`uses\n  ${word}`), ...rest))).toEqual(["E_PARSE"]);
    expect(codes(plan("let w = 800", room("uses\n  w = 900"), "door on a.top at center width w"))).not.toContain(
      "E_UNKNOWN_REF",
    );
    expect(codes(plan(room("uses"), "walls from rooms exterior 200 partition 100"))).toEqual(["E_PARSE"]);
  });

  it("keeps the next statement on one line, and a strip's other rooms", () => {
    const line =
      'plan "P" { room id=a at (0,0) size 4000x4000 uses shop room id=b right-of a size 2000x4000 uses hall ';
    const tail = "walls from rooms exterior 200 partition 100 door between a and b at center width 900 }";
    expect(codes(line + tail)).toEqual(["E_PARSE"]);
    const strip = plan(
      "strip right at (0,0) gap 0 height 4000 { room id=a size 4000 uses shop room id=b size 2000 uses hall }",
      "walls from rooms exterior 200 partition 100",
      "door between a and b at center width 900",
    );
    expect(codes(strip)).toEqual(["E_PARSE"]);
    expect(errors(strip.replace(" uses shop", ""))).toEqual([]);
  });

  it("does not swallow a statement or hide a second mistake", () => {
    // `uses` with its word missing: the window is a statement, not a use.
    const src = 'plan "P" { room id=a at (0,0) size 4000x4000 uses window on zz.top width 900 }';
    expect(codes(src)).toEqual(["E_PARSE", "E_UNKNOWN_REF"]);
    expect(codes(plan(room("uses shop ("), "room id=b at (4000,0) size 2000x4000"))).toEqual(["E_PARSE"]);
    expect(codes(plan(room("uses shop"), "door on zz.top at center width 900"))).toEqual(["E_PARSE", "E_UNKNOWN_REF"]);
  });

  it("offers the near spelling as before", () => {
    const src = plan(room("uses bedrom"), ...rest);
    const d = failures(src);
    expect(d.map((x) => x.code)).toEqual(["E_PARSE"]);
    expect(errors(applyFixes(src, d[0]!.fixes!).output)).toEqual([]);
  });

  it("where a room is dropped by another mistake, says to fix that room first", () => {
    // No way to keep a room whose place cannot be read.
    const src = plan(
      "room id=a at 0,0 size 4000x4000",
      "walls from rooms exterior 200 partition 100",
      "door on a.top at center width 900",
    );
    for (const code of ["E_UNKNOWN_REF", "E_WALLS_FROM_NO_ROOMS"]) {
      const d = failures(src).find((x) => x.code === code)!;
      expect(diagnosticToJson(src, d).fix).toContain("An error on a room's line can leave it missing.");
    }
    expect(errors(src.replace("0,0", "(0,0)"))).toEqual([]);
  });
});

group("a room or zone on another storey", () => {
  const src =
    'plan "P" { level 0 { zone west { room id=office at (0,0) size 4000x4000 } } level 1 { zone east { room id=sleep at (0,0) size 4000x4000 } } level 2 { room id=sleep at (0,0) size 4000x4000 } }';
  it.each([
    ["--room", "sleep"],
    ["--zone", "east"],
  ])("%s names the storey, and the flag it gives works", async (flag, id) => {
    const r = await cli(["describe", "-", flag, id, "--json"], src);
    expect(r.code).toBe(3);
    expect(r.err).not.toContain("did you mean");
    const given = /`(--level) (-?\d+)`/.exec(r.err)!;
    const again = await cli(["describe", "-", flag, id, given[1]!, given[2]!, "--json"], src);
    expect(again.code).toBe(0);
    expect(JSON.parse(again.out).rooms.map((x: { id: string }) => x.id)).toEqual(["sleep"]);
  });
  const two = (west1: string) =>
    plan(
      "level 0 { zone west { room id=office at (0,0) size 4000x4000 } room id=lobby at (4000,0) size 4000x4000 }",
      `level 1 { zone ${west1} { room id=sleep at (0,0) size 4000x4000 } }`,
    );
  const ask = async (src: string, ...args: string[]) => cli(["describe", "-", ...args, "--json"], src);

  it("advises only a storey that has everything asked for", async () => {
    for (const args of [
      ["--zone", "west", "--room", "sleep"],
      ["--room", "office,sleep"],
      ["--zone", "west,east"],
    ]) {
      for (const level of [[], ["--level", "1"]]) {
        const r = await ask(two("east"), ...args, ...level);
        expect(r.code).toBe(3);
        expect(r.err).toContain("no level has all you asked for");
        expect(r.err).not.toContain("--level");
      }
    }
    const both = ["--zone", "west", "--room", "sleep"];
    expect((await ask(two("west"), ...both)).err).toContain("`--level 1`");
    expect((await ask(two("west"), ...both, "--level", "1")).code).toBe(0);
  });
  it("does not call a room unknown that stands outside the zone", async () => {
    const r = await ask(two("east"), "--zone", "west", "--room", "lobby");
    expect(r.code).toBe(3);
    expect(r.err).toContain('room "lobby" on level 0 is not in zone west (1 there: office)');
    const flat = plan("zone west { room id=a at (0,0) size 3000x3000 }", "room id=b at (3000,0) size 3000x3000");
    expect((await ask(flat, "--zone", "west", "--room", "b")).err).toContain('room "b" is not in zone west');
  });
  it("still guesses at a misspelling, and points down as well as up", async () => {
    expect((await cli(["describe", "-", "--room", "ofice"], src)).err).toContain('did you mean "office"?');
    expect((await cli(["describe", "-", "--room", "office", "--level", "2"], src)).err).toContain("`--level 0`");
    const flat = 'plan "P" { room id=a at (0,0) size 4000x4000 }';
    expect((await cli(["describe", "-", "--room", "b"], flat)).err).toContain(
      'unknown room "b" (did you mean "a"?) (plan has 1: a)',
    );
  });
});

group("`walls from rooms` beside a room it cannot wall", () => {
  const tri: Pt[] = [
    [4000, 0],
    [8000, 0],
    [4000, 4000],
  ];
  const rect: Pt[] = [
    [0, 0],
    [4000, 0],
    [4000, 4000],
    [0, 4000],
  ];
  const derive = "walls from rooms exterior 200 partition 100";
  for (const [name, f] of TURNS)
    for (const back of [false, true])
      it(`${name}${back ? ", outline reversed" : ""}`, () => {
        const room = `room id=t polygon ${ring(tri, f, back)}`;
        const wall = `wall exterior thickness 200 { ${ring(tri, f, back)} close }`;
        // Alone: `except` would empty the set, so the hint must not offer it.
        const [alone] = hintsOf(plan(room, derive), "E_ROOM_NOT_RECTANGLE");
        expect(alone).toMatch(/^Draw its walls by hand in place of this statement/);
        expect(alone).not.toContain("except");
        expect(errors(plan(room, wall))).toEqual([]);
        // Beside a rectangle it works, as written in the hint.
        const other = `room id=r polygon ${ring(rect, f, back)}`;
        const [beside] = hintsOf(plan(room, other, derive), "E_ROOM_NOT_RECTANGLE");
        expect(beside).not.toContain("in place of");
        const body = `{ ${/`(except .*?)`/.exec(beside!)![1]} }`;
        expect(errors(plan(room, other, `${derive} ${body}`, wall))).toEqual([]);
      });

  it("counts every room it refuses, and only the rooms the statement still holds", () => {
    const t = "room id=t polygon (0,0) (4000,0) (0,4000)";
    const c = "room id=c circle at (9000,0) radius 1000";
    expect(hintsOf(plan(t, c, derive), "E_ROOM_NOT_RECTANGLE")[0]).toBe(
      "Draw its walls by hand in place of this statement.",
    );
    const r = "room id=r at (20000,0) size 3000x3000";
    expect(hintsOf(plan(t, r, `${derive} { except r }`), "E_ROOM_NOT_RECTANGLE")[0]).toMatch(
      /in place of this statement/,
    );
    expect(hintsOf(plan(t, c, r, derive), "E_ROOM_NOT_RECTANGLE")[0]).toContain(
      "`except t c` and draw its walls by hand.",
    );
  });
});

group("a courtyard covered only to its wall faces", () => {
  const u: Pt[] = [
    [0, 0],
    [9000, 0],
    [9000, 6000],
    [6000, 6000],
    [6000, 3000],
    [3000, 3000],
    [3000, 6000],
    [0, 6000],
  ];
  const s: Pt[] = [
    [0, 6000],
    [9000, 6000],
    [9000, 9000],
    [0, 9000],
  ];
  const short: Pt[] = [
    [3100, 3100],
    [5900, 3100],
    [5900, 5900],
    [3100, 5900],
  ];
  for (const [name, f] of TURNS)
    for (const back of [false, true])
      it(`${name}${back ? ", outlines reversed" : ""}`, () => {
        const rooms = [
          `room id=u polygon ${ring(u, f, back)}`,
          `room id=s polygon ${ring(s, f, back)}`,
          "walls from rooms exterior 200 partition 100",
        ];
        const src = plan(...rooms, `outdoor paving polygon ${ring(short, f, back)}`);
        const d = failures(src);
        expect(d.map((x) => x.code)).toEqual(["E_ROOMS_NOT_TILING"]);
        expect(d[0]!.message).toContain("`outdoor` surfaces to the wall centrelines");
        const [, x0, x1, y0, y1] = /x (\d+)–(\d+), y (\d+)–(\d+)/.exec(d[0]!.message)!.map(Number);
        const whole = `outdoor paving at (${x0},${y0}) size ${x1! - x0!}x${y1! - y0!}`;
        expect(errors(plan(...rooms, whole))).toEqual([]);
      });
  it("is not offered for a gap between rooms, which no outdoor surface mends", () => {
    const src = plan(
      "room id=a at (0,0) size 3000x3000",
      "room id=b at (5000,0) size 3000x3000",
      "walls from rooms exterior 200 partition 100",
    );
    expect(codes(src)).toEqual(["E_ROOMS_NOT_TILING"]);
    expect(errors(src).join()).not.toContain("courtyard");
  });
});

it("E_PLACE_POLY's fix leads with what every polygon takes", () => {
  const room = "room id=r polygon (0,0) (4500,0) (4500,4000) (1000,4000)";
  for (const where of ["in r anchor right", "in r anchor top-right"])
    expect(codes(plan(room, `furniture bed ${where}`))).toEqual(["E_PLACE_POLY"]);
  expect(ERROR_CATALOG.E_PLACE_POLY!.fix).toMatch(/^Give the room or the fixture explicit `at \(x,y\)`/);
  expect(errors(plan(room, "furniture bed at (2900,1000) rotate 90"))).toEqual([]);
});

it("the reference's column example centres a column on its axes", async () => {
  const page = readFileSync(new URL("../docs/language-reference.md", import.meta.url), "utf8");
  const clause = `${/300x300 column on two axes, take half its size off each:\n`(at .*?)`/.exec(page)![1]!} size 300x300`;
  const src = (at: string) =>
    plan("axes { x at 1200, 4000 y at 1200, 4800 }", `column id=c ${at}`, "keep on axis 1 c", "keep on axis A c");
  expect((await cli(["validate", "-", "--strict"], src("at (axis.1, axis.A) size 300x300"))).code).toBe(2);
  expect((await cli(["validate", "-", "--strict"], src(clause))).code).toBe(0);
});

group("W_HABITABLE_NO_WINDOW beside a curved bay (RM9.840)", () => {
  const first = (src: string) => lint(src).find((d) => d.code === "W_HABITABLE_NO_WINDOW")?.hints?.[0];
  interface Bay {
    thickness: number;
    radius: number;
    major?: boolean;
    floor?: readonly Pt[];
    extra?: string;
  }
  // Its sampled points stay clear of the bay's two ends, which touch its edge.
  const rect: Pt[] = [
    [0, -1000],
    [6000, -1000],
    [6000, 4000],
    [0, 4000],
  ];
  const draw = (b: Bay, f: (p: Pt) => Pt, mirrored: boolean, back: boolean, window = "") => {
    const ends: Pt[] = [
      [6000, 1000],
      [6000, 3000],
    ];
    const [p, q] = (back ? [...ends].reverse() : ends).map((e) => `(${f(e).join(",")})`);
    const turn = mirrored !== back ? "ccw" : "cw";
    const shell: Pt[] = [
      [6000, 1000],
      [6000, 0],
      [0, 0],
      [0, 4000],
      [6000, 4000],
      [6000, 3000],
    ];
    return plan(
      `room id=l polygon ${ring(b.floor ?? rect, f, back)} uses living`,
      `wall partition id=w thickness 200 { ${ring(shell, f, back)} }`,
      `wall exterior id=bay thickness ${b.thickness} { ${p} arc ${q} radius ${b.radius} ${turn}${b.major ? " major" : ""} }`,
      b.extra ?? "",
      window,
    );
  };
  const BAYS: [string, Bay][] = [
    ["thin and shallow", { thickness: 200, radius: 1500 }],
    ["thin, a half circle", { thickness: 200, radius: 1000 }],
    ["thin, deeper than a half circle", { thickness: 100, radius: 1100, major: true }],
    ["thick and deep", { thickness: 900, radius: 1100, major: true }],
    ["at the thick-wall threshold", { thickness: 400, radius: 1000 }],
    [
      "an extra corner in the mouth",
      {
        thickness: 200,
        radius: 1000,
        floor: [
          [0, 0],
          [6000, 0],
          [6000, 2000],
          [6000, 2600],
          [6000, 4000],
          [0, 4000],
        ],
      },
    ],
  ];
  for (const [name, bay] of BAYS)
    it(name, () => {
      for (const [turn, f] of TURNS)
        for (const back of [false, true]) {
          const src = (w = "") => draw(bay, f, turn === "mirrored", back, w);
          expect(first(src()), `${turn} ${back}`).toContain("Add a `window` on wall `bay`");
          const fixed = src("window on bay at 50% width 600");
          expect(errors(fixed)).toEqual([]);
          expect(describe(fixed).windows[0]!.room).toBe("l");
          expect(first(fixed)).toBeUndefined();
        }
    });

  it("is not named when a wall closes its mouth or another room lies behind it, and is past a room in it", () => {
    const id = TURNS[0]![1];
    const closed = "wall partition id=m thickness 100 { (6000,1000) (6000,3000) }";
    const taken = "room id=q at (6000,1400) size 200x1200";
    const wing = "room id=q at (6700,0) size 3000x4000";
    const open = { thickness: 200, radius: 1100 };
    expect(first(draw(open, id, false, false))).toContain("`bay`, which");
    const past = { ...open, extra: taken };
    expect(first(draw(past, id, false, false))).toContain("`bay`, which");
    const lit = draw({ ...past, extra: `${taken}\n  window on bay at 50% width 900` }, id, false, false);
    expect(describe(lit).windows[0]!.room).toBe("l");
    expect(first(lit)).toBeUndefined();
    const wide = "room id=q at (6400,0) size 3000x4000";
    for (const extra of [closed, wide])
      expect(first(draw({ ...open, extra }, id, false, false)), extra).toMatch(/^No `exterior` wall/);
    // The wing touches the curve's middle alone.
    expect(first(draw({ ...open, extra: wing }, id, false, false))).toContain("`bay` (`at 25%`");
    const beside = draw({ ...open, extra: `${wing}\n  window on bay at 25% width 600` }, id, false, false);
    expect(describe(beside).windows[0]!.room).toBe("l");
    expect(first(beside)).toBeUndefined();
  });

  it("says where on the bay, when its middle lights the room next door", () => {
    const l: Pt[] = [
      [0, -3000],
      [6000, -3000],
      [6000, 1700],
      [0, 1700],
    ];
    const next: Pt[] = [
      [0, 1700],
      [6000, 1700],
      [6000, 4000],
      [0, 4000],
    ];
    for (const [turn, f] of TURNS)
      for (const back of [false, true])
        for (const whole of [false, true]) {
          // The bay as a wall of its own, and as the one run of a longer wall that `l` can use.
          const run: Pt[] = [
            [9000, 1000],
            [6000, 1000],
            [6000, 3000],
            [6000, 4000],
          ];
          const pts = (back ? [...run].reverse() : run).map((p) => `(${f(p).join(",")})`);
          const arc = `${pts[1]} arc ${pts[2]} radius 1500 ${(turn === "mirrored") !== back ? "ccw" : "cw"}`;
          const src = (w = "") =>
            plan(
              `room id=l polygon ${ring(l, f, back)} uses living`,
              `room id=n polygon ${ring(next, f, back)} uses storage`,
              whole
                ? `wall exterior id=bay thickness 200 { ${pts[0]} ${arc} ${pts[3]} }`
                : `wall exterior id=bay thickness 200 { ${arc} }`,
              w,
            );
          const at = /`bay` \(`(at [\d.]+%)`[,)]/.exec(first(src())!)?.[1];
          expect(at, `${turn} ${back} ${whole}`).toBeDefined();
          expect(describe(src(`window on bay ${at} width 300`)).windows[0]!.room).toBe("l");
          if (whole) continue;
          expect(at).toBe(back ? "at 75%" : "at 25%");
          expect(describe(src("window on bay at 50% width 300")).windows[0]!.room).toBe("n");
        }
  });

  it("is found beside a neighbour that hides the middle of the edge", () => {
    const src = plan(
      "room id=l at (0,0) size 6000x9000 uses living",
      "room id=n at (6000,3500) size 3000x5500",
      "wall partition id=w thickness 200 { (6000,1000) (6000,0) (0,0) (0,9000) (6000,9000) (6000,3000) }",
      "wall exterior id=bay thickness 200 { (6000,1000) arc (6000,3000) radius 1000 cw }",
    );
    expect(first(src)).toContain("Add a `window` on wall `bay`");
    expect(first(src.replace(/\n\}$/, "\n  window on bay at 50% width 600\n}"))).toBeUndefined();
  });

  /**
   * Plans on which two earlier readings of a bay disagreed. `describe()` settles each. `at`: the place the hint
   * gives, `""` for the bay with no place, `null` for no wall. `wide`: the widest window the hint says fits there.
   * `lit`: the room `describe()` gives a window at each place.
   */
  group("one reading where two disagreed", () => {
    const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    interface Case {
      name: string;
      radius?: number;
      thickness?: number;
      floor?: Pt[];
      room?: Pt[];
      wall?: Pt[];
      at: number | "" | null;
      wide?: number;
      /** The same place from either end: the plan is symmetric and the hint takes the first. */
      even?: true;
      lit: { 50: string | null; [k: number]: string | null };
    }
    const whole = box(0, 500, 5000, 5600);
    const split = [...whole.slice(0, 2), [5000, 3300] as Pt, ...whole.slice(2)];
    const CASES: Case[] = [
      { name: "a floor drawn to the wall's inner face", floor: box(0, 500, 4900, 5600), at: "", lit: { 50: "l" } },
      { name: "a floor narrower than the mouth", floor: box(0, 2400, 5000, 3600), at: "", lit: { 50: "l" } },
      {
        name: "the middle of the mouth in the next room",
        floor: box(0, 500, 5000, 2900),
        room: box(0, 2900, 5000, 5600),
        at: 40,
        lit: { 50: "o", 40: "l" },
      },
      {
        name: "half the mouth walled up",
        wall: [
          [5000, 2000],
          [5000, 3050],
        ],
        at: 60,
        lit: { 50: null, 60: "l" },
      },
      {
        name: "a wall standing in the middle of the bay",
        wall: [
          [5200, 2100],
          [5200, 3300],
        ],
        at: 75,
        wide: 1100,
        lit: { 50: null, 75: "l" },
      },
      { name: "a house 300 mm past the wall", room: box(5869, 0, 8000, 5900), at: "", lit: { 50: "l" } },
      {
        name: "the mouth walled up, and a corner of the floor in it",
        radius: 1000,
        floor: split,
        wall: [
          [5000, 2000],
          [5000, 4000],
        ],
        at: null,
        lit: { 50: null, 25: null, 75: null },
      },
      {
        name: "a room standing in the bay",
        radius: 1000,
        room: box(5500, 2850, 5800, 3150),
        even: true,
        at: 40,
        lit: { 50: "o", 40: "l" },
      },
      {
        name: "a house against the wall",
        radius: 1000,
        room: box(6150, 0, 8000, 5900),
        even: true,
        at: 25,
        lit: { 50: "o", 25: "l" },
      },
      {
        name: "a closet in the middle of the mouth",
        room: box(5000, 2900, 5150, 3150),
        at: 40,
        lit: { 50: "l", 40: "l" },
      },
      {
        name: "a house wider than the bay behind it",
        radius: 1000,
        room: box(5900, 0, 8000, 5900),
        at: null,
        lit: { 50: "o" },
      },
    ];
    it.each(CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
      const t = c.thickness ?? 200;
      for (const [turn, f] of TURNS)
        for (const back of [false, true]) {
          const ends = [
            [5000, 2000],
            [5000, 4000],
          ].map((e) => `(${f(e as unknown as Pt).join(",")})`);
          if (back) ends.reverse();
          const src = (w = "") =>
            plan(
              "grid 0",
              `room id=l polygon ${ring(c.floor ?? whole, f, back)} uses living`,
              c.room ? `room id=o polygon ${ring(c.room, f, back)} uses storage` : "",
              c.wall ? `wall partition id=p thickness 100 { ${ring(c.wall, f, back)} }` : "",
              `wall exterior id=bay thickness ${t} { ${ends[0]} arc ${ends[1]} radius ${c.radius ?? 1300} ${(turn === "mirrored") !== back ? "ccw" : "cw"} }`,
              w,
            );
          const way = `${turn} ${back}`;
          const along = (k: number) => (back && !c.even ? 100 - k : k);
          for (const [k, room] of Object.entries(c.lit)) {
            const pasted = src(`window on bay at ${along(Number(k))}% width 200`);
            expect(errors(pasted), way).toEqual([]);
            expect(describe(pasted).windows[0]!.room, `${way} at ${k}%`).toBe(room);
          }
          const said = first(src())!;
          if (c.at === null) expect(said, way).toMatch(/^No `exterior` wall/);
          else {
            const words = [
              ...(c.at === "" ? [] : [`\`at ${along(c.at)}%\``]),
              ...(c.wide ? [`up to ${c.wide} mm wide`] : []),
            ];
            const place = words.length > 0 ? ` (${words.join(", ")})` : "";
            expect(said, way).toContain(`Add a \`window\` on wall \`bay\`${place}, which`);
            for (const width of [300, 600, 900, 1200].filter((w) => w <= (c.wide ?? 1200))) {
              const fixed = src(`window on bay at ${c.at === "" ? 50 : along(c.at)}% width ${width}`);
              expect(describe(fixed).windows[0]!.room, `${way} ${width}`).toBe("l");
              expect(
                lint(fixed).filter((d) => /^W_(HABITABLE_NO_WINDOW|OPENING_)/.test(d.code!)),
                `${way} ${width}`,
              ).toEqual([]);
            }
          }
        }
    });
  });

  it("is named where a small room stands in the middle of its mouth", () => {
    const src = (w = "") =>
      plan(
        "grid 0",
        "room id=l at (0,0) size 4900x8000 uses living",
        "room id=o at (5000,3800) size 150x400 uses storage",
        "wall exterior id=bay thickness 200 { (5000,2000) arc (5000,6000) radius 2500 cw }",
        w,
      );
    expect(first(src())).toContain("Add a `window` on wall `bay` (`at 40%`), which");
    for (const k of [25, 40])
      for (const width of [300, 900, 1200]) {
        const fixed = src(`window on bay at ${k}% width ${width}`);
        expect(describe(fixed).windows[0]!.room).toBe("l");
        expect(first(fixed)).toBeUndefined();
      }
  });

  it("gives a place that still lights the room after the grid has moved the window", () => {
    const src = (w = "") =>
      plan(
        "grid 500",
        "room id=l at (0,500) size 5000x5000 uses living",
        "wall partition thickness 100 { (5000,2000) (5000,3000) }",
        "wall exterior id=bay thickness 200 { (5000,2000) arc (5000,4000) radius 1300 cw }",
        w,
      );
    // 60% is clear of the partition as written, and behind it once on the grid.
    expect(describe(src("window on bay at 60% width 500")).windows[0]!.room).toBeNull();
    expect(first(src())).toContain("Add a `window` on wall `bay` (`at 75%`, up to 1000 mm wide), which");
    const fixed = src("window on bay at 75% width 1000");
    expect(describe(fixed).windows[0]!.room).toBe("l");
    expect(lint(fixed).filter((d) => /^W_(HABITABLE_NO_WINDOW|OPENING_)/.test(d.code!))).toEqual([]);
  });

  it("gives the place as a share of the whole wall when the bay is one run of it", () => {
    const src = (w = "") =>
      plan(
        "grid 0",
        "room id=l at (0,0) size 6000x3100 uses living",
        "wall exterior id=bay thickness 200 { (9000,1000) (6000,1000) arc (6000,3000) radius 1500 cw (6000,4000) }",
        w,
      );
    const at = /`bay` \(`at ([\d.]+)%`\), which/.exec(first(src())!)?.[1];
    expect(at).toBe("66.16");
    const fixed = src(`window on bay at ${at}% width 1200`);
    expect(describe(fixed).windows[0]!.room).toBe("l");
    expect(first(fixed)).toBeUndefined();
  });

  it("says when a wall leaves no clear width for a window on the bay", () => {
    const src = (w = "") =>
      plan(
        "grid 0",
        "room id=l at (0,0) size 5000x6000 uses living",
        "wall partition thickness 400 { (5000,0) (5000,2700) }",
        "wall partition thickness 400 { (5000,3300) (5000,6000) }",
        "wall exterior id=bay thickness 400 { (5000,2700) arc (5000,3300) radius 300 cw }",
        w,
      );
    expect(first(src())).toContain("on wall `bay` (up to ");
  });
});
