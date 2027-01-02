/**
 * RM9.922. Two things `lint` said of plans that were right, or became right by its own hint:
 *  - `W_WALL_END_SHORT` of a wall end that only changes thickness on a measured face: joined, never loose;
 *  - a move, a width or an extension quoted in whole millimetres that still warned once written back.
 * Every hint here is pasted into the source and linted again.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { pairReads } from "../src/lint/pair-steps.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";
import { clearMove, type Keepout, onRun } from "../src/lint/rules/openings.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { storeyAllowance } from "../src/lint/storey-allowance.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { resolvePlan } from "../src/resolve-full.js";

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
              // `on w at` counts from the wall's start: the hint says to add the length there.
              const counted = on && end === 0;
              expect(/`on` (distance|position)/.test(hint), hint).toBe(
                counted || (on && word === "window" && end === 1),
              );
              const moved = counted ? `on w at ${r4(299.7 + by)}` : place;
              clean(end ? plan(moved, undefined, 0, 3000 + by) : plan(moved, undefined, -by), hint);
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

  it("keeps the two leaves of a double door together, along the wall and across it", () => {
    let pasted = 0;
    for (const deg of [0, 20, 45, 90, 155, 180, 250, 315]) {
      for (const grid of [0, 0.5]) {
        for (const narrow of [400, 401, 700.3]) {
          const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
          // Leaves only a ten-thousandth apart are no longer one door, so the points are written finer here.
          const fine = (v: number): number => Number(v.toFixed(9));
          const at = (k: number): string => `at (${fine(c * k)}, ${fine(s * k)})`;
          const src = (one: string, two: string): string => `plan "P" {
  grid ${grid}
  wall exterior thickness 200 { (0,0) (${fine(c * 6000)},${fine(s * 6000)}) }
  door id=a ${one} width 900 hinge left
  door id=b ${two} width ${narrow} hinge right
}`;
          const plan = src(at(350), at(800 + narrow / 2));
          const hints = lint(plan).flatMap((d) => (d.code === PAST ? d.hints! : []));
          const move = hints.map((h) => /`(at [^`]+)` for "a" and `(at [^`]+)` for "b"/.exec(h)).find((m) => m);
          if (!move) continue;
          const fixed = src(move[1]!, move[2]!);
          expect(codes(plan), plan).not.toContain("W_OPENING_OVERLAP");
          expect(codes(fixed), `${hints[0]}\n${plan}`).not.toContain(PAST);
          expect(codes(fixed), `${hints[0]}\n${plan}`).not.toContain("W_OPENING_OVERLAP");
          pasted++;
        }
      }
    }
    expect(pasted).toBeGreaterThan(20);
  });

  it("measures an extension from the end as it is written", () => {
    const src = (to: number): string => `plan "P" {
  grid 0
  wall exterior thickness 200 { (0,0) (${to},0) }
  window at (2900.3,0) width 800
}`;
    const hint = lint(src(3000.4))
      .find((d) => d.code === PAST)!
      .hints!.join();
    const [, by, from] = /at least ([\d.]+) mm past x ([\d.]+)/.exec(hint)!;
    expect(from).toBe("3000.4");
    expect(codes(src(Number(from) + Number(by)))).not.toContain(PAST);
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

/** RM9.911 moves what is measured from the opening too; both must clear at the place as it is written. */
suite("a quoted move of an opening another is measured from", () => {
  const OPENING = /^W_OPENING_/;
  const quoted = (src: string): { clause: string; hint: string } | undefined => {
    for (const d of lint(src).filter((d) => OPENING.test(d.code!)))
      for (const hint of d.hints!) {
        const clause = /^Move .*`((?:at|on) [^`]+)`\. This also moves window "next"/.exec(hint)?.[1];
        if (clause) return { clause, hint };
      }
    return undefined;
  };
  const place = (src: string, id: string): P => {
    const e = resolvePlan(src).ir!.elements.find((e) => e.id === id) as { at: { x: number; y: number } };
    return [e.at.x, e.at.y];
  };
  const clears = (src: string, lead: string): string => {
    const found = quoted(src);
    expect(found, src).toBeDefined();
    const fixed = src.replace(lead, found!.clause);
    expect(fixed).not.toBe(src);
    expect(errors(fixed), fixed).toEqual([]);
    expect(
      codes(fixed).filter((c) => OPENING.test(c)),
      `${found!.hint}\n${src}`,
    ).toEqual([]);
    const by = (id: string): P => {
      const [a, b] = [place(src, id), place(fixed, id)];
      return [r4(b[0] - a[0]), r4(b[1] - a[1])];
    };
    expect(by("next")).toEqual(by("sky"));
    expect(by("sky")).not.toEqual([0, 0]);
    return found!.clause;
  };
  const LINES: readonly { name: string; of: (k: number, off: number) => string }[] = [
    { name: "east", of: (k, off) => `(${r4(k)},${off})` },
    { name: "west", of: (k, off) => `(${r4(-k)},${off})` },
    { name: "south", of: (k, off) => `(${off},${r4(k)})` },
    { name: "north", of: (k, off) => `(${off},${r4(-k)})` },
  ];

  it.each(LINES)("$name: between two walls off whole millimetres, down to a slot that fits exactly", ({ of }) => {
    let whole = 0;
    let full = 0;
    for (const reverse of [false, true])
      for (const on of [false, true])
        for (const from of [500.6, 500.3, 500])
          for (const spare of [0, 0.2, 0.5, 0.8, 1.3, 40]) {
            // A nib of 100 mm each side: sky 800 wide, 400 of wall, next 800 wide, from the face at 250.3.
            const near = 200.3;
            const far = from + Math.ceil(350.3 - (from - 400)) + 400 + 400 + 800 + 100 + 50 + spare;
            const lead = on ? `on w at ${reverse ? r4(9000 - from) : from}` : `at ${of(from, 0)}`;
            const src = `plan "P" {
  grid 0
  wall id=w exterior thickness 200 { ${reverse ? `${of(9000, 0)} ${of(0, 0)}` : `${of(0, 0)} ${of(9000, 0)}`} }
  wall id=p partition thickness 100 { ${of(near, 0)} ${of(near, 3000)} }
  wall id=q partition thickness 100 { ${of(far, 0)} ${of(far, 3000)} }
  window id=sky ${lead} width 800
  window id=next on w at 400 from sky.${reverse ? "start" : "end"} to jamb width 800
}`;
            const clause = clears(src, lead);
            if (/\.\d/.test(clause)) full++;
            else whole++;
          }
    expect(whole).toBeGreaterThan(20);
    expect(full).toBeGreaterThan(10);
  });

  it("over the end of a wall that the measured run goes on past", () => {
    for (const to of [3000, 3000.4, 3000.7])
      for (const at of [2500, 2500.3, 2600.6])
        for (const side of ["at", "on w at"]) {
          const lead = side === "at" ? `at (${at},0)` : `on w at ${at}`;
          clears(
            `plan "P" {
  grid 0
  room id=a at (0,0) size 9000x3600
  wall id=w exterior thickness 200 { (0,0) (${to},0) }
  window id=sky ${lead} width 1400
  window id=next on a.top at 300 from sky.start to jamb width 600
}`,
            lead,
          );
        }
  });

  it("quotes the place in full where a whole millimetre takes the other window off its run", () => {
    // The room's edge ends exactly where "next" does once "sky" has moved.
    for (const near of [200.3, 200.6]) {
      const to = r4(near + 550);
      const lead = `at (${r4(near + 300)},0)`;
      const clause = clears(
        `plan "P" {
  grid 0
  room id=a at (0,0) size ${r4(to + 1600)}x3600
  wall id=w exterior thickness 200 { (0,0) (9000,0) }
  wall id=p partition thickness 100 { (${near},0) (${near},-3000) }
  window id=sky ${lead} width 800
  window id=next on a.top at 400 from sky.end to jamb width 800
}`,
        lead,
      );
      expect(clause).toBe(`at (${to}, 0)`);
    }
  });

  it("has no slanted case: a slanted run has no jamb to measure from", () => {
    const src = `plan "P" {
  grid 0
  wall id=w exterior thickness 300 { (700,-300) (5896.1524,2700) }
  door id=sky on w at 300 width 900
  window id=next on w at 400 from sky.end to jamb width 600
}`;
    expect(errors(src).map((d) => d.code)).toEqual(["E_OPENING_DATUM"]);
    // Measured from the wall's start, the other window keeps its place and both are clear.
    const apart = src.replace("400 from sky.end to jamb", "2000");
    const hint = lint(apart)
      .find((d) => d.code === PAST)!
      .hints!.find((h) => h.startsWith("Move "))!;
    const fixed = apart.replace("on w at 300", /`(on w at [^`]+)`/.exec(hint)![1]!);
    expect(codes(fixed).filter((c) => OPENING.test(c))).toEqual([]);
  });
});

/** The rooms are asked of the place as it is written, and the full figure is the way out there too. */
suite("a quoted move stays in its room", () => {
  const BAD = /^W_OPENING_|^W_CONNECTOR_AMBIGUOUS$/;
  /** Pastes the move of `o`, written at `lead`, and says whether whole millimetres did. */
  const settled = (src: string, lead: string): boolean => {
    expect(errors(src), src).toEqual([]);
    const hints = lint(src).flatMap((d) => (BAD.test(d.code!) ? d.hints! : []));
    const clause = hints.map((h) => /^Move .*`((?:at|on) [^`]+)`/.exec(h)?.[1]).find((c) => c);
    expect(clause, `${hints.join("\n")}\n${src}`).toBeDefined();
    const fixed = src.replace(lead, clause!);
    expect(errors(fixed), fixed).toEqual([]);
    const serves = (text: string) => describe(text).openings!.find((w) => w.id === "o")!.between;
    expect([...serves(fixed)].sort(), fixed).toEqual(["a", "exterior"]);
    expect(
      codes(fixed).filter((c) => BAD.test(c)),
      `${clause}\n${src}`,
    ).toEqual([]);
    return !/\.\d/.test(clause!);
  };

  it.each(TURNS)("between a wall and the next room, $name", (turn) => {
    const at = (x: number, y: number): string => `(${turn.of([x, y]).map(r4).join(",")})`;
    // A nib of 100 mm from the face at 250.3, and a jamb read 50 mm in: the opening fits at 750.6, and at
    // 751 only where the next room starts from 1101 on.
    for (const back of [false, true])
      for (const on of [false, true])
        for (const edge of [1100.8, 1100.9, 1101.1, 1140]) {
          const lead = on ? `on w at ${back ? 8499.4 : 500.6}` : `at ${at(500.6, 0)}`;
          const src = `plan "P" {
  grid 0
  room id=a polygon ${at(0, 0)} ${at(edge, 0)} ${at(edge, 3000)} ${at(0, 3000)}
  room id=b polygon ${at(edge, 0)} ${at(4000, 0)} ${at(4000, 3000)} ${at(edge, 3000)}
  wall id=w exterior thickness 200 { ${back ? `${at(9000, 0)} ${at(0, 0)}` : `${at(0, 0)} ${at(9000, 0)}`} }
  wall id=p partition thickness 100 { ${at(200.3, 0)} ${at(200.3, -3000)} }
  opening id=o ${lead} width 800
}`;
          expect(settled(src, lead), src).toBe(edge > 1101);
        }
  });

  it.each([0, 1, 2, 3])("on a curved wall, either way round, quarter %s", (quarter) => {
    for (const back of [false, true])
      for (const on of [false, true])
        for (const edge of [757.8, 757.9, 758.1, 758.6, 790]) {
          const at = (s: number): string => {
            const t = ((back ? -1 : 1) * s) / 6000 + (quarter * Math.PI) / 2;
            return `(${Number((6000 * Math.cos(t)).toFixed(6))},${Number((6000 * Math.sin(t)).toFixed(6))})`;
          };
          const arc = (from: number, to: number): string =>
            `${at(from)} arc ${at(to)} radius 6000 ${back ? "ccw" : "cw"}`;
          // Its straight jambs need 407.7 along the wall, and at 408 it reaches past a room that ends short of 758.
          // Written as a point, it goes back a fraction and keeps its room.
          const lead = on ? "on w at 299.7" : `at ${at(299.7)}`;
          const src = `plan "P" {
  grid 0
  room id=a polygon (0,0) ${arc(0, edge)}
  room id=b polygon (0,0) ${arc(edge, 9000)}
  wall id=w exterior thickness 200 { ${arc(0, 9000)} }
  opening id=o ${lead} width 800
}`;
          expect(settled(src, lead), src).toBe(!on || edge > 758);
        }
  });

  it.each(TURNS)("one leaf of a double door measured from the other, $name", (turn) => {
    const at = (x: number, y: number): string => `(${turn.of([x, y]).map(r4).join(",")})`;
    for (const back of [false, true])
      for (const on of [false, true])
        for (const other of [false, true])
          for (const from of [500, 500.3, 500.6]) {
            // `other`: the warning is on the leaf that is measured, not on the one it is measured from.
            const root = other ? from + 800 : from;
            const lead = on ? `on w at ${r4(back ? 9000 - root : root)}` : `at ${at(root, 0)}`;
            const near = back === other ? "end" : "start";
            const src = `plan "P" {
  grid 0
  wall id=w exterior thickness 200 { ${back ? `${at(9000, 0)} ${at(0, 0)}` : `${at(0, 0)} ${at(9000, 0)}`} }
  wall id=p partition thickness 100 { ${at(200.3, 0)} ${at(200.3, 3000)} }
  door id=o ${lead} width 800 hinge ${back === other ? "left" : "right"}
  door id=n on w at 0 from o.${near} to jamb width 800 hinge ${back === other ? "right" : "left"}
}`;
            expect(errors(src), src).toEqual([]);
            const hints = lint(src).flatMap((d) => (BAD.test(d.code!) ? d.hints! : []));
            const hint = hints.find((h) => h.startsWith("Move "))!;
            expect(hint, src).toContain("(one double door)");
            expect(hint).toContain('This also moves door "n"');
            const clause = /`((?:at|on) [^`]+)` for "o"/.exec(hint)![1]!;
            expect(clause, src).not.toMatch(/\.\d/);
            const fixed = src.replace(lead, clause);
            expect(errors(fixed), fixed).toEqual([]);
            expect(
              codes(fixed).filter((c) => BAD.test(c)),
              `${hint}\n${src}`,
            ).toEqual([]);
          }
  });
});

suite("the quoted place is paid for", () => {
  /** Steps the rule takes off the plan's total for 20 slanted walls with a door past the end of each. */
  const DOORS = 20;
  const spent = (place: (i: number) => string, others: number): number => {
    const doors = Array.from(
      { length: DOORS },
      (_, i) => `wall id=w${i} exterior thickness 300 { (${700 + i * 9000},-300) (${3298.0762 + i * 9000},1200) }
    door id=o${i} ${place(i)} width 1650`,
    );
    const { ir, levels } = resolvePlan(`plan "P" {
  grid 0
  level 0 {
    ${doors.join("\n    ")}
    for i in 0..${others} { wall partition thickness 100 { (0,i*1000+20000) (5000,i*1000+20000) } }
  }
  level 1 { room at (0,0) size 3000x4000 }
}`);
    const s = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
    const total = s.building!.planSteps!;
    total.left = MAX_LINT_PLAN_STEPS;
    const ctx = buildLintContext(s.ir, DEFAULT_RULESET, [], s.building, () => {});
    const found = LINT_RULES.find((r) => r.name === "opening-past-wall-end")!.check(ctx);
    expect(found).toHaveLength(DOORS);
    return MAX_LINT_PLAN_STEPS - total.left;
  };

  it("a distance along the wall pays for finding the wall, once an opening", () => {
    const others = 300;
    const byPoint = spent((i) => `at (${1046.6701 + i * 9000},-99.8499)`, others);
    const byDistance = spent((i) => `on w${i} at 400.3`, others);
    const walls = others + DOORS;
    // Every wall and every segment, to find the host and where it starts; every segment, for the extension.
    const each = pairReads(2 * walls) + pairReads(walls);
    expect(byPoint).toBeGreaterThan(0);
    expect(byDistance - byPoint).toBe(DOORS * each);
  });

  it("the search beside the checked place stops at its bound, not at the end of the run", () => {
    const { ir } = resolvePlan(
      'plan "P" {\ngrid 0\nwall exterior thickness 200 { (0,0) (900000,0) }\ndoor at (400,0) width 900\n}',
    );
    const ctx = buildLintContext(ir!, DEFAULT_RULESET, []);
    const o = onRun(ctx.doors[0]!, 0)!;
    // Slots of 900.5 mm: the door fits each, and a landing put 0.7 mm off fits none.
    const ks: Keepout[] = [{ lo: -Infinity, hi: 0 }];
    for (let i = 1; i <= 500; i++) ks.push({ lo: i * 1000.5 - 100, hi: i * 1000.5 });
    const unit = { leaves: [o], lo: o.lo, hi: o.hi };
    const search = (within?: number) => {
      let landings = 0;
      let steps = 0;
      const allowance = storeyAllowance(undefined);
      const work = {
        refused: allowance.refused,
        stop: undefined,
        take: (n: number): boolean => {
          steps += n;
          return true;
        },
      };
      const land = <T extends { s: number }>(to: T): T => {
        landings++;
        return { ...to, s: to.s + 0.7 };
      };
      const found = clearMove(ctx, unit, ks, 1, work, land, within);
      return { found, landings, steps };
    };
    const whole = search();
    const near = search(52);
    expect(whole.landings).toBeGreaterThan(400);
    expect(near.found).toBeNull();
    expect(near.landings).toBeLessThanOrEqual(3);
    // Each landing tried is paid for, over what the walk itself costs.
    expect(whole.steps - near.steps).toBe((whole.landings - near.landings) * (3 + ks.length));
  });
});
