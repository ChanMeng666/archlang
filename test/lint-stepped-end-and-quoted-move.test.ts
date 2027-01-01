/**
 * RM9.922. Two things `lint` said of plans that were right, or became right by its own hint:
 *  - `W_WALL_END_SHORT` of a wall end that only changes thickness on a measured face: joined, never loose;
 *  - a move, a width or an extension quoted in whole millimetres that still warned once written back.
 * Every hint here is pasted into the source and linted again.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, lint } from "../src/index.js";

type P = readonly [number, number];
type Turn = { name: string; of: (p: P) => P; mirror: boolean };
/** The four quarter turns, and the four with a mirror. */
const TURNS: readonly Turn[] = [false, true].flatMap((mirror) =>
  [0, 1, 2, 3].map((q) => ({
    name: `${mirror ? "mirror " : ""}turn ${q * 90}`,
    mirror,
    of: ([x, y]: P): P => {
      let p: P = mirror ? [-x, y] : [x, y];
      for (let i = 0; i < q; i++) p = [-p[1], p[0]];
      return [p[0] + 0, p[1] + 0];
    },
  })),
);
const codes = (src: string): string[] => lint(src).map((d) => String(d.code));
const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");

interface Step {
  thick: number;
  thin: number;
  turn: Turn;
  /** Write each face wall from its other end, the thin wall first. */
  back?: boolean;
  swapped?: boolean;
  /** Gap between the two written step points. */
  apart?: number;
  drop?: string;
  more?: readonly (readonly [string, P, P])[];
}
/** A closed 8 x 5 m shell whose top wall steps from `thick` to `thin` at x 4000. */
function shell({ thick, thin, turn, back = false, swapped = false, apart = 0, drop, more = [] }: Step): string {
  const at = (p: P): string => `(${turn.of(p).join(",")})`;
  const face = (id: string, t: number, p: P, q: P): string =>
    `wall id=${id} exterior thickness ${t} face ${turn.mirror === back ? "left" : "right"} { ${back ? `${at(q)} ${at(p)}` : `${at(p)} ${at(q)}`} }`;
  const walls: (readonly [string, string])[] = [
    ["a", face("a", thick, [0, 0], [4000, 0])],
    ["b", face("b", thin, [4000 + apart, 0], [8000, 0])],
    ["e", face("e", 200, [8000, 0], [8000, 5000])],
    ["s", face("s", 200, [8000, 5000], [0, 5000])],
    ["w", face("w", 200, [0, 5000], [0, 0])],
  ];
  const lines = walls.filter(([id]) => id !== drop).map(([, line]) => line);
  return [
    'plan "P" {',
    "grid 0",
    ...(swapped ? lines.reverse() : lines),
    ...more.map(([head, p, q]) => `wall ${head} { ${at(p)} ${at(q)} }`),
    "}",
  ].join("\n");
}
const PAIRS = [
  [300, 100],
  [450, 200],
  [720, 300],
] as const;
/** What else can stand at the joint. A wall there keeps the thick wall's square cap: 1.87.0's far band. */
const AT_JOINT: readonly (readonly (readonly [string, P, P])[])[] = [
  [],
  [["id=q partition thickness 100", [4000, -1500], [4000, 0]]],
  [["id=q exterior thickness 200", [4000, -1500], [4000, 4900]]],
];

suite("W_WALL_END_SHORT: a change of thickness on a measured face is no loose end", () => {
  it.each(TURNS)("$name: no partition beside the step makes it one, near or far", (turn) => {
    let plans = 0;
    for (const [i, [thick, thin]] of PAIRS.entries()) {
      for (const [j, joint] of AT_JOINT.entries()) {
        for (let d = 60 + 5 * i; d <= 520; d += 50) {
          const wall = ["id=p partition thickness 100", [4000 + d, thin], [4000 + d, 4850]] as const;
          const src = shell({ thick, thin, turn, back: j === 1, swapped: i === 1, more: [...joint, wall] });
          expect(errors(src), src).toEqual([]);
          expect(codes(src), src).not.toContain("W_WALL_END_SHORT");
          expect(codes(src), src).not.toContain("W_EXTERIOR_RING_OPEN");
          plans++;
        }
      }
    }
    expect(plans).toBe(90);
  });

  it.each(TURNS)("$name: a real slit beside the step is still reported, with its own width", (turn) => {
    for (const [thick, thin] of PAIRS) {
      for (const swapped of [false, true]) {
        // The partition's cap stands 50 mm past its end, so the slit is what is left.
        const wall = ["id=p partition thickness 100", [4400, thin + 50 + 30], [4400, 4850]] as const;
        const src = shell({ thick, thin, turn, back: swapped, swapped, more: [wall] });
        const found = lint(src).filter((d) => d.code === "W_WALL_END_SHORT");
        expect(found, src).toHaveLength(1);
        expect(found[0]!.message).toContain("A partition");
        expect(found[0]!.message).toContain("ends 30 mm short of an exterior wall");
      }
    }
  });

  it.each(TURNS)("$name: two face walls that do not share the point are not a step", (turn) => {
    // Their caps are 225 and 100 mm long: 400 mm apart leaves 75 mm, seen from either end.
    for (const swapped of [false, true]) {
      const src = shell({ thick: 200, thin: 200, turn, apart: 275, swapped });
      const found = lint(src).filter((d) => d.code === "W_WALL_END_SHORT");
      expect(found.map((d) => d.message).join(), src).toContain("ends 75 mm short");
    }
  });

  it.each(TURNS)("$name: a shell left open beside a step is still open", (turn) => {
    const [x, y] = [turn.of([100, 100]), turn.of([7900, 4900])];
    const room = `room id=r at (${Math.min(x[0], y[0])},${Math.min(x[1], y[1])}) size ${Math.abs(x[0] - y[0])}x${Math.abs(x[1] - y[1])} uses living`;
    const src = (drop?: string): string => shell({ thick: 450, thin: 200, turn, drop }).replace(/\}$/, `${room}\n}`);
    expect(codes(src())).not.toContain("W_EXTERIOR_RING_OPEN");
    expect(codes(src("e"))).toContain("W_EXTERIOR_RING_OPEN");
  });

  it("holds in a component placed turned and mirrored", () => {
    for (const place of ["", " rotate 90", " rotate 180", " mirror x", " mirror y", " rotate 270 mirror x"]) {
      const src = `plan "P" {
  grid 0
  component c() {
    wall exterior thickness 450 face left { (0,0) (4000,0) }
    wall exterior thickness 200 face left { (4000,0) (8000,0) }
    wall exterior thickness 200 face left { (8000,0) (8000,5000) }
    wall exterior thickness 200 face left { (8000,5000) (0,5000) }
    wall exterior thickness 200 face left { (0,5000) (0,0) }
    wall partition thickness 100 { (4120,200) (4120,4800) }
  }
  place c() as i at (20000,20000)${place}
}`;
      expect(errors(src), src).toEqual([]);
      expect(codes(src), src).not.toContain("W_WALL_END_SHORT");
    }
  });
});

const PAST = "W_OPENING_PAST_WALL_END";
const r4 = (v: number): number => Number(v.toFixed(4));
/** A 3 m wall on a slant, written either way round, and an opening over one end of it. */
function slanted(o: { deg: number; grid: number; word: string; on: boolean; width: number; end: 0 | 1 }) {
  const [c, s] = [Math.cos((o.deg * Math.PI) / 180), Math.sin((o.deg * Math.PI) / 180)];
  const at = (k: number, step = 0): string => {
    const [x, y] = [700 + c * k, -300 + s * k];
    return step ? `(${Math.round(x / step) * step},${Math.round(y / step) * step})` : `(${r4(x)},${r4(y)})`;
  };
  const k = o.end ? 2700.3 : 299.7;
  const opening = (place: string, width: number): string => `${o.word} id=o ${place} width ${width}`;
  const plan = (place: string, width = o.width, from = 0, to = 3000): string => `plan "P" {
  grid ${o.grid}
  wall id=w exterior thickness 300 { ${at(from, o.grid)} ${at(to, o.grid)} }
  ${opening(place, width)}
}`;
  return { plan, place: o.on ? `on w at ${k}` : `at ${at(k)}` };
}

suite("W_OPENING_PAST_WALL_END: every hint clears once it is written back", () => {
  it("the reported door", () => {
    const src = (at: string): string => `plan "P" {
  grid 0
  wall id=w exterior thickness 300 { (700,-300) (3298.0762,1200) }
  door id=o at ${at} width 1650
}`;
    const [found] = lint(src("(1046.4102,-100)")).filter((d) => d.code === PAST);
    expect(found!.hints![0]).toContain("Move the door 426 mm");
    expect(found!.hints![0]).toContain("`at (1415, 113)`");
    expect(codes(src("(1415, 113)"))).not.toContain(PAST);
    // The place quoted before is 0.16 mm past the end: still a warning, and not of 0 mm.
    const [left] = lint(src("(1414, 113)")).filter((d) => d.code === PAST);
    expect(left!.message).toContain("runs less than 1 mm past the free end");
    expect(left!.hints!.join()).toContain("at least 1 mm past");
  });

  it.each([0, 0.5, 50])("grid %s: moves, widths and extensions, at any angle", (grid) => {
    const tried = { move: 0, width: 0, extend: 0 };
    for (let deg = 0; deg < 360; deg += 15) {
      for (const [n, word] of ["door", "window", "opening"].entries()) {
        for (const end of [0, 1] as const) {
          const on = (deg / 15 + n + end) % 2 === 0;
          const { plan, place } = slanted({ deg, grid, word, on, width: n ? 901 : 1650, end });
          const src = plan(place);
          const found = lint(src).filter((d) => d.code === PAST);
          expect(found, src).toHaveLength(1);
          const clean = (fixed: string, hint: string): void => {
            expect(fixed, hint).not.toBe(src);
            expect(errors(fixed), `${hint}\n${src}`).toEqual([]);
            expect(codes(fixed), `${hint}\n${src}`).not.toContain(PAST);
          };
          for (const hint of found[0]!.hints!) {
            const move = /^Move .*`((?:at|on) [^`]+)`/.exec(hint);
            const width = /^Or use width ([\d.]+),/.exec(hint);
            const extend = /^Or extend the wall at least ([\d.]+) mm/.exec(hint);
            if (move) clean(plan(move[1]!), hint);
            else if (width) clean(plan(place, Number(width[1])), hint);
            else if (extend) {
              const by = Number(extend[1]);
              // `on w at` counts from the wall's start, so only the far end moves without it.
              if (on && end === 0) continue;
              clean(end ? plan(place, undefined, 0, 3000 + by) : plan(place, undefined, -by), hint);
            } else continue;
            tried[move ? "move" : width ? "width" : "extend"]++;
          }
        }
      }
    }
    // On a coarse grid most slanted places snap off the wall, and no move is quoted.
    expect(tried.move).toBe(grid === 50 ? 48 : 144);
    expect(tried.width).toBeGreaterThan(100);
    expect(tried.extend).toBeGreaterThan(90);
  });

  it("quotes the place in full where no whole millimetre leaves room", () => {
    // The wall is as long as the door is wide, so one place alone fits.
    const src = (at: string): string => `plan "P" {
  grid 0
  wall id=w exterior thickness 300 { (700,-300) (2128.941916,525) }
  door id=o at ${at} width 1649.999
}`;
    const [found] = lint(src("(1327.868418,62.5)")).filter((d) => d.code === PAST);
    const place = /`at (\([^`]+\))`/.exec(found!.hints![0]!)![1]!;
    expect(place).toMatch(/\.\d/);
    expect(codes(src(place))).not.toContain(PAST);
  });

  it("leaves a hint that already cleared as it was", () => {
    const src = `plan "P" {
  grid 50
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  door id=o at (300,0) width 900
}`;
    const [found] = lint(src).filter((d) => d.code === PAST);
    expect(found!.message).toContain("runs 150 mm past the free end of its wall at x 0");
    expect(found!.hints!.join()).toContain("Move the door 150 mm along the wall");
    expect(found!.hints!.join()).toContain("`at (450, 0)`");
    expect(found!.hints!.join()).toContain("at least 150 mm past x 0");
  });
});
