/**
 * RM9.623: a stair whose climb passes a storey that does not draw it, redrawn as the hints of `W_STAIR_TOO_STEEP` and
 * `W_STAIR_RISER_TOO_HIGH` say. The longer climb goes through the floor it passes somewhere else, so the void there is
 * read again: a hint pasted never leaves that floor over the flight.
 */
import { describe, expect, it, vi } from "vitest";
import { compile, lint } from "../src/index.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { MAX_PASSING_WORK } from "../src/lint/work.js";

const NO_VOID = "W_STAIR_NO_VOID";
const HINTED = ["W_STAIR_TOO_STEEP", "W_STAIR_RISER_TOO_HIGH"];

type Box = [x: number, y: number, w: number, h: number];
type Turn = (b: Box) => Box;
const at = ([x, y, w, h]: Box): string => `at (${x},${y}) size ${w}x${h}`;
/** The plan's square is 12000 on a side: four turns, and each mirrored. */
const N = 12000;
const flip: Turn = ([x, y, w, h]) => [N - x - w, y, w, h];
const quarter: Turn = ([x, y, w, h]) => [N - y - h, x, h, w];
const TURNS: Array<[string, Turn]> = [0, 1, 2, 3].flatMap((k): Array<[string, Turn]> => {
  const turn: Turn = (b) => Array.from({ length: k }).reduce<Box>((c) => quarter(c), b);
  return [
    [`turned ${90 * k}`, turn],
    [`mirrored and turned ${90 * k}`, (b) => turn(flip(b))],
  ];
});

interface Case {
  /** The stair, climbed on `n` storeys of `h` mm: drawn on the first and the last. */
  stair?: Box;
  n?: number;
  h?: number;
  /** What each storey passed has, by its number. */
  mid?: (level: number, turn: Turn) => string;
}
const STAIR: Box = [2000, 4000, 900, 3600];
const building = (turn: Turn, { stair = STAIR, n = 3, h = 2700, mid = () => "" }: Case): string =>
  `plan "P" {\n  units mm\n${Array.from({ length: n }, (_, i) => {
    const drawn = turn(stair);
    const own =
      i === 0
        ? `stair id=s ${at(drawn)} dir up`
        : i === n - 1
          ? `stair id=s ${at(drawn)} dir down\n    void id=top ${at(drawn)}`
          : mid(i + 1, turn);
    const door = i === 0 ? "\n    door on r1.right at center width 900" : "";
    return `  level ${i + 1} height ${h} {
    room id=r${i + 1} at (0,0) size ${N}x${N} label "R${i + 1}" uses hall
    walls from rooms exterior 200 partition 100${door}
    ${own}
  }`;
  }).join("\n")}\n}\n`;

const all = (src: string): Diagnostic[] => {
  const errors = compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
  expect(errors.map((d) => d.message)).toEqual([]);
  return lint(src);
};
const count = (src: string, said = all(src)): Map<string, number> => {
  const out = new Map<string, number>();
  for (const d of said) out.set(d.code!, (out.get(d.code!) ?? 0) + 1);
  return out;
};
const hintOf = (src: string): string => {
  const [d, ...more] = all(src).filter((x) => HINTED.includes(x.code!));
  expect(more).toEqual([]);
  return d!.hints!.find((h) => h.includes("`s`") && !h.includes("is not drawn on"))!;
};
/** Everything a hint quotes, written into the plan: the stair on every storey it is drawn on, each void on its own. */
const paste = (src: string, hint: string): string => {
  const quoted = [...hint.matchAll(/from `([^`]+)` to `([^`]+)`/g)].map((m) => ({
    from: m[1]!,
    to: m[2]!,
    level: hint.slice(0, m.index).match(/on level (\d+) $/)?.[1],
  }));
  expect(quoted.length).toBeGreaterThan(0);
  let level = "";
  return src
    .split("\n")
    .map((line) => {
      level = line.match(/^ {2}level (\d+)/)?.[1] ?? level;
      return quoted.reduce(
        (l, q) =>
          l.includes(q.level === undefined ? "stair id=s" : "void id=") && (q.level ?? level) === level
            ? l.replace(q.from, q.to)
            : l,
        line,
      );
    })
    .join("\n");
};
/** The hint pasted settles the stair and raises nothing the plan did not say. */
const settles = (src: string, name: string): string => {
  const hint = hintOf(src);
  const [before, after] = [count(src), count(paste(src, hint))];
  for (const code of HINTED) expect(after.has(code), `${name}: ${code}`).toBe(false);
  for (const [code, n] of after) expect(n, `${name}: ${code}`).toBeLessThanOrEqual(before.get(code) ?? 0);
  return hint;
};
const voidAt =
  (...boxes: Box[]) =>
  (level: number, turn: Turn): string =>
    boxes.map((b, i) => `void id=v${level}_${i} ${at(turn(b))}`).join("\n    ");
const asIs: Turn = (b) => b;

describe("a stair redrawn longer, on the storeys its climb passes", () => {
  // Drawn 3600 long, 14 risers up two storeys: the climb meets level 2's floor at y 5938. Drawn 6580 long at its foot,
  // 25 risers, it meets it at y 7289, and at its head at y 4309.
  it("lengthens the void it passes with it, where the longer flight goes through past its end", () => {
    const short = building(asIs, { mid: voidAt([2000, 4000, 900, 2100]) });
    expect(all(short).filter((d) => d.code === NO_VOID)).toEqual([]);
    expect(hintOf(short)).toContain(
      "Redraw `s` from `size 900x3600` to `size 900x6580`, and the `void` over it on level 2 from " +
        "`at (2000,4000) size 900x2100` to `at (2000,4000) size 900x6580`, and the `void` over it on level 3 from " +
        "`at (2000,4000) size 900x3600` to `at (2000,4000) size 900x6580` on every storey it is drawn on",
    );
    settles(short, "short");
  });

  it("leaves a void that is long enough as it is, and says nothing of a floor that is over the stair today", () => {
    const wide = building(asIs, { mid: voidAt([2000, 4000, 900, 3600]) });
    expect(hintOf(wide)).not.toContain("on level 2");
    settles(wide, "wide");
    const none = building(asIs, {});
    expect(
      all(none)
        .filter((d) => d.code === NO_VOID)
        .map((d) => d.level),
    ).toEqual([2]);
    expect(hintOf(none)).toBe(hintOf(wide));
  });

  it("grows at the other end where a sofa stands in the way of the longer void, or the void is drawn as a polygon", () => {
    const sofa = building(asIs, {
      mid: (n, t) => `${voidAt([2000, 4000, 900, 2100])(n, t)}\n    furniture sofa at (1900,6300) size 1000x3500`,
    });
    const ring = building(asIs, { mid: () => "void id=v polygon (2000,4000) (2900,4000) (2900,6100) (2000,6100)" });
    for (const src of [sofa, ring]) {
      const hint = settles(src, "other end");
      expect(hint).toContain("from `at (2000,4000) size 900x3600` to `at (2000,1020) size 900x6580`");
      expect(hint).not.toContain("on level 2");
    }
  });

  it("quotes no length where the void it passes can grow at neither end", () => {
    // 200 mm of floor open where the climb goes through today, in a polygon: neither longer stair goes through it.
    const tight = building(asIs, { mid: () => "void id=v polygon (2000,5850) (2900,5850) (2900,6050) (2000,6050)" });
    expect(all(tight).filter((d) => d.code === NO_VOID)).toEqual([]);
    const hint = hintOf(tight);
    expect(hint).toContain("Make room for `s` first");
    expect(hint).toContain("extend the `void` above over its new length");
  });

  it.each(TURNS)("settles whichever half of the flight is open on the storey passed, %s", (name, turn) => {
    let grown = 0;
    for (const open of [
      [2000, 4000, 900, 2100],
      [2000, 5500, 900, 2100],
      [2000, 5850, 900, 200],
    ] as Box[]) {
      const src = building(turn, { mid: voidAt(open) });
      // `dir up` is boarded at the page's bottom or left, so a half turn climbs the other way: one half is open or the other.
      if (all(src).some((d) => d.code === NO_VOID)) continue;
      if (settles(src, `${name}, ${open}`).includes("on level 2")) grown++;
    }
    expect(grown).toBeGreaterThan(0);
  });

  // Drawn short of the flight at both ends, a void grown to take in the longer one opens floor at both.
  const INSET: Box = [2000, 4100, 900, 2000];
  /** What stands on the 3000 mm of floor the longer void would open at the far end, and nowhere else. */
  const IN_THE_WAY: Array<[string, (t: Turn) => string]> = [
    ["a sofa", (t) => `furniture sofa ${at(t([1900, 6300, 1000, 3500]))}`],
    ["a sofa over its edge", (t) => `furniture sofa ${at(t([2850, 8000, 1000, 1000]))}`],
    ["a rug", (t) => `furniture rug ${at(t([1900, 9000, 1000, 800]))}`],
    ["a wall", (t) => wall(t, [1000, 9000, 3000, 0])],
    ["a wall in from one side", (t) => wall(t, [1000, 9000, 1400, 0])],
    ["a column", (t) => `column ${at(t([2300, 8000, 300, 300]))}`],
    [
      "a door beside it",
      (t) => {
        const [x, y] = t([1950, 9000, 0, 0]);
        return `${wall(t, [1950, 8000, 0, 2000])}\n    door at (${x},${y}) width 800 wall wall_way`;
      },
    ],
    ["the landing of another stair", (t) => `stair id=other ${at(t([2000, 9500, 900, 2400]))} dir down`],
  ];
  function wall(t: Turn, b: Box): string {
    const [x, y, w, h] = t(b);
    return `wall id=wall_way partition thickness 100 { (${x},${y}) (${x + w},${y + h}) }`;
  }
  /** The void a hint quotes for `level`, as a box. */
  const voidIn = (hint: string, level: number): Box | undefined => {
    const m = hint.match(
      new RegExp(`on level ${level} from \`[^\`]+\` to \`at \\((\\d+),(\\d+)\\) size (\\d+)x(\\d+)\``),
    );
    return m ? (m.slice(1).map(Number) as Box) : undefined;
  };

  it.each(TURNS)("opens no floor something stands on, at either end of the void, %s", (name, turn) => {
    const far = turn([2000, 7300, 900, 3000]);
    const over = ([x, y, w, h]: Box): boolean =>
      x < far[0] + far[2] && x + w > far[0] && y < far[1] + far[3] && y + h > far[1];
    let [free, read] = [0, 0];
    for (const [what, clutter] of [["nothing", () => ""] as (typeof IN_THE_WAY)[number], ...IN_THE_WAY]) {
      const src = building(turn, { mid: (n, t) => `${voidAt(INSET)(n, t)}\n    ${clutter(t)}` });
      const hint = all(src)
        .flatMap((d) => (HINTED.includes(d.code!) ? (d.hints ?? []) : []))
        .find((h) => h.startsWith("Redraw `s`"));
      if (!hint) continue;
      read++;
      const grown = voidIn(hint, 2);
      if (what === "nothing") free += grown && over(grown) ? 1 : 0;
      else expect(grown !== undefined && over(grown), `${name}, ${what}: ${hint}`).toBe(false);
      const [before, after] = [count(src), count(paste(src, hint))];
      for (const [code, n] of after) expect(n, `${name}, ${what}: ${code}`).toBeLessThanOrEqual(before.get(code) ?? 0);
    }
    expect(read).toBeGreaterThan(4);
    // A half turn climbs the other way: its longer void grows at that end, or at none.
    if (name.endsWith("turned 0")) expect(free).toBe(1);
  });

  it.each(TURNS)("reads the void of the storey it arrives on the same way, over all its width, %s", (name, turn) => {
    // The void is twice as wide as the flight, and a sofa on level 1 keeps the longer one from growing at its foot.
    const src = (clutter: string): string =>
      building(turn, { mid: voidAt([2000, 1000, 900, 9000]) })
        .replace(/void id=top .*/, `void id=top ${at(turn([2000, 4000, 1800, 3600]))}\n    ${clutter}`)
        .replace("dir up", `dir up\n    furniture sofa ${at(turn([1900, 8000, 1000, 1500]))}`);
    const grown = turn([2000, 1020, 1800, 6580]);
    // A half turn climbs the other way, from the sofa's end.
    if (!/void/.test(hintOf(src("")) ?? "")) return expect(name).toMatch(/90|180/);
    expect(voidIn(settles(src(""), name), 3)).toEqual(grown);
    for (const x of [3400, 2850]) {
      const plan = src(`furniture sofa ${at(turn([x, 1200, 900, 900]))}`);
      expect(voidIn(hintOf(plan), 3), `${name}, sofa at ${x}`).toBeUndefined();
    }
  });

  /** On the storey the stair arrives on, or the one it passes, a void 1000 mm short of the flight's far end, and what
   *  stands past that end. */
  const PAST_THE_END: Array<[string, (t: Turn) => string]> = [
    ["a wardrobe past it", (t) => `furniture wardrobe ${at(t([2000, 7800, 900, 600]))}`],
    ["a wardrobe against it", (t) => `furniture wardrobe ${at(t([2000, 7600, 900, 600]))}`],
    ["a wall on its line", (t) => wall(t, [1000, 7600, 3000, 0])],
    ["a wall a millimetre short", (t) => wall(t, [1000, 7599, 3000, 0])],
    ["a wall a millimetre past", (t) => wall(t, [1000, 7601, 3000, 0])],
    ["a column at the edge", (t) => `column ${at(t([2000, 7700, 200, 200]))}`],
  ];
  const SHORT: Box = [2000, 4000, 900, 2600];
  const OPEN: Box = [2000, 1000, 900, 9000];
  /** Each position, and the same with the far end of the flight for its near one: the flight stays where it is, and
   *  climbs the other way through what stands round it. */
  const ends = (turn: Turn): Turn[] => [turn, ([x, y, w, h]) => turn([x, 11600 - y - h, w, h])];
  it.each(TURNS)("asks for no way past an end the flight does not grow at, %s", (name, facing) => {
    for (const [turn, [what, clutter]] of ends(facing).flatMap((t) => PAST_THE_END.map((c) => [t, c] as const))) {
      const arriving = building(turn, { mid: voidAt(OPEN) }).replace(
        /void id=top .*/,
        `void id=top ${at(turn(SHORT))}\n    ${clutter(turn)}`,
      );
      // The same with a second stair beside it.
      const two = arriving.replace(/( +stair id=)s (at .*)/g, (line, id, rest) => {
        const [x, y, w, h] = turn([6000, 4000, 900, 3600]);
        return `${line}\n${id}other at (${x},${y}) size ${w}x${h} ${rest.split(" ").slice(-2).join(" ")}`;
      });
      for (const src of what.startsWith("a wall on") ? [arriving, two] : [arriving]) {
        const said = all(src);
        const hint = said
          .flatMap((d) => (HINTED.includes(d.code!) ? (d.hints ?? []) : []))
          .find((h) => h.startsWith("Redraw `s`"));
        expect(hint, `${name}, ${what}`).toBeDefined();
        const [before, after] = [count(src, said), count(paste(src, hint!))];
        for (const [code, n] of after)
          expect(n, `${name}, ${what}: ${code}`).toBeLessThanOrEqual(before.get(code) ?? 0);
      }
    }
  });

  it("grows a void by the floor the flight adds, and leaves it short where it was drawn short", () => {
    const [, wardrobe] = PAST_THE_END[0]!;
    const src = building(asIs, { mid: voidAt(OPEN) }).replace(
      /void id=top .*/,
      `void id=top ${at(SHORT)}\n    ${wardrobe(asIs)}`,
    );
    const hint = settles(src, "arriving");
    expect(hint).toContain("to `at (2000,1020) size 900x6580`");
    expect(voidIn(hint, 3)).toEqual([2000, 1020, 900, 5580]);
    // Passed and short at both ends: 100 mm at the head stay as drawn.
    const passed = settles(building(asIs, { mid: voidAt(INSET) }), "passed");
    expect(voidIn(passed, 2)).toEqual([2000, 4100, 900, 6480]);
  });

  it.each(TURNS)("opens no void under a column, however near its edge, %s", (name, turn) => {
    // At either side of the flight, 200 mm in, and 1 mm in; a way's width beside it a column is in no way.
    const src = (x: number): string =>
      building(turn, {
        mid: (n, t) => `${voidAt(INSET)(n, t)}\n    column ${at(t([x, 8000, 200, 200]))}`,
      });
    const column = turn([2000, 8000, 900, 200]);
    const opens = (x: number): boolean => {
      const hint = hintOf(src(x));
      const b = hint.startsWith("Redraw") ? voidIn(hint, 2) : undefined;
      return (
        b !== undefined &&
        b[0] < column[0] + column[2] &&
        b[0] + b[2] > column[0] &&
        b[1] < column[1] + column[3] &&
        b[1] + b[3] > column[1]
      );
    };
    for (const x of [2000, 2700, 1801, 2899]) expect(opens(x), `${name}, ${x}`).toBe(false);
    // A half turn climbs the other way, and grows at that end.
    if (name.endsWith("turned 0")) for (const x of [1099, 3601]) expect(opens(x), `${name}, ${x}`).toBe(true);
  });

  it.each(TURNS)("keeps the floor at the foot of another stair, %s", (name, facing) => {
    // A sofa where the longer flight would stand at one end, and at the other, 750 mm off its void, a stair boarded
    // from the floor between: enough to walk past, and short of a landing.
    const turned: Turn = ([x, y, w, h]) => facing([x, 13600 - y - h, w, h]);
    let kept = 0;
    for (const turn of [facing, turned]) {
      const src = building(turn, { stair: [2000, 5000, 900, 3600], mid: voidAt(OPEN) })
        .replace(/void id=top .*/, (line) => `${line}\n    stair id=other ${at(turn([2000, 270, 900, 1000]))} dir up`)
        .replace("dir up", `dir up\n    furniture sofa ${at(turn([1900, 9000, 1000, 1500]))}`);
      const hint = all(src)
        .flatMap((d) => (HINTED.includes(d.code!) ? (d.hints ?? []) : []))
        .find((h) => /^(Redraw|Make room for) `s`/.test(h))!;
      if (!hint.startsWith("Redraw")) {
        kept++;
        continue;
      }
      const [before, after] = [count(src), count(paste(src, hint))];
      for (const [code, n] of after) expect(n, `${name}: ${code}`).toBeLessThanOrEqual(before.get(code) ?? 0);
    }
    // Its foot is over that floor one way round, its head the other (`W_STAIR_HEAD_VOID`).
    expect(kept, name).toBeGreaterThan(0);
  });

  it("reads every storey passed: each void grows where its own floor needs it", () => {
    // Three storeys of 2200 to climb, met a third and two thirds of the way up: at y 4493 and 3108, then 7600 and 4800.
    const src = building(asIs, {
      n: 4,
      h: 2200,
      stair: [2000, 2000, 900, 3600],
      mid: (n, t) => voidAt(n === 2 ? [2000, 4000, 900, 700] : [2000, 2000, 900, 3600])(n, t),
    });
    expect(all(src).filter((d) => d.code === NO_VOID)).toEqual([]);
    const hint = settles(src, "four storeys");
    expect(hint).toContain("on level 2");
    expect(hint).not.toContain("on level 3");
  });

  /** A block stair in two flights that write their `risers`, from 3000 and 2700 mm storeys: riser 12 of 22 goes through
   *  level 2 at y 4274, and of the 26 it is redrawn with, riser 14, at y 4659. */
  const block = (dir: string): string =>
    `stair id=s dir ${dir} width 900 {
      flight at (2000,4000) size 900x3300 risers 13
      landing at (2000,3100) size 900x900
      flight at (2900,3100) size 2400x900 risers 9
    }`;
  const turning = (mid: string): string =>
    building(asIs, { mid: () => mid })
      .replace("height 2700", "height 3000")
      .replace(/stair id=s at .* dir up/, block("up"))
      .replace(
        /stair id=s at .* dir down\n.*/,
        `${block("down")}\n    void id=a at (2000,3100) size 3300x900\n    void id=b at (2000,4000) size 900x3300`,
      );

  it("counts the `risers` a flight is redrawn with, where its run stays as it is", () => {
    const src = turning("void id=v at (2000,4000) size 900x300");
    expect(all(src).filter((d) => d.code === NO_VOID)).toEqual([]);
    const hint = hintOf(src);
    expect(hint).toContain("to `flight at (2000,4000) size 900x3300 risers 16`");
    expect(hint).toContain("on level 2 from `at (2000,4000) size 900x300` to `at (2000,4000) size 900x3300`");
    const pasted = [...hint.matchAll(/from `([^`]+)` to `([^`]+)`/g)].reduce((s, m) => s.replaceAll(m[1]!, m[2]!), src);
    expect(count(pasted)).toEqual(new Map([...count(src)].filter(([code]) => !HINTED.includes(code))));
    // Open where both climbs go through: the risers alone, and no void.
    const wide = turning("void id=v at (2000,4000) size 900x900");
    expect(all(wide).filter((d) => d.code === NO_VOID)).toEqual([]);
    expect(hintOf(wide)).not.toContain("`void`");
  });
});

describe("a flight redrawn longer", () => {
  it("never goes through a wall, whatever its void does", () => {
    // Both ends 300 mm from an exterior wall's line, in a room as deep as the flight and that.
    const src = `plan "P" {
  units mm
${[1, 2]
  .map(
    (n) => `  level ${n} height 2700 {
    room id=r${n} at (0,0) size 4000x3000 uses hall
    walls from rooms exterior 200 partition 100
    stair id=s at (1500,300) size 900x2400 dir ${n === 1 ? "up" : "down"}
    ${n === 1 ? "door on r1.right at center width 900" : "void id=top at (1500,300) size 900x2400"}
  }`,
  )
  .join("\n")}
}
`;
    expect(hintOf(src)).toContain("Make room for `s` first");
  });
});

describe("what reading the storeys passed costs", () => {
  it("is bounded by the count the rule itself has: past it the room is said to be unchecked", async () => {
    vi.resetModules();
    vi.doMock("../src/lint/work.js", async (real) => ({ ...(await real<object>()), MAX_PASSING_WORK: 5 }));
    const poor = await import("../src/lint.js");
    const src = building(asIs, { mid: voidAt([2000, 4000, 900, 2100]) });
    const said = poor.lint(src).filter((d) => HINTED.includes(d.code!));
    vi.doUnmock("../src/lint/work.js");
    vi.resetModules();
    expect(said).toHaveLength(1);
    expect(said[0]!.hints!.join(" ")).toContain("was not checked");
    expect(MAX_PASSING_WORK).toBe(2_000_000);
  });
});
