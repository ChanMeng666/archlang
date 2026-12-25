/**
 * RM9.553, the plans of the first review: the advice followed as written, on turned and mirrored
 * components, loops, several storeys, under a roof and under other profiles, and read more than once.
 */
import { describe, expect, it } from "vitest";
import { compile, lint } from "../src/index.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { lintWithCoverage } from "../src/lint.js";
import { canShrink } from "../src/lint/shrink-hint.js";

type Options = Parameters<typeof lint>[1];
const all = (src: string, o?: Options): Diagnostic[] => {
  const errors = compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
  expect(errors.map((d) => d.message)).toEqual([]);
  return lint(src, o);
};
const codes = (src: string, o?: Options): string[] => all(src, o).map((d) => d.code!);
const of = (src: string, code: string, o?: Options): Diagnostic[] => all(src, o).filter((d) => d.code === code);
const only = (src: string, code: string, o?: Options): Diagnostic => {
  const hits = of(src, code, o);
  expect(hits).toHaveLength(1);
  return hits[0]!;
};
/** `code` is gone from `pasted`, and nothing there is said oftener than it was. */
const settles = (src: string, pasted: string, code: string, o?: Options): void => {
  expect(pasted).not.toBe(src);
  const before = codes(src, o);
  const after = codes(pasted, o);
  expect(after).not.toContain(code);
  const count = (xs: string[], c: string) => xs.filter((x) => x === c).length;
  expect(after.filter((c) => count(after, c) > count(before, c))).toEqual([]);
};

const RISER = "W_STAIR_RISER_TOO_HIGH";
const STEEP = "W_STAIR_TOO_STEEP";
const PATH = "W_PATH_TOO_NARROW";
const WIDE = "W_LEAF_TOO_WIDE";
const DOORWAY = "W_DOORWAY_BLOCKED";

/** A living room, a hall and a bedroom in a row. */
const LIV_DOOR = "door id=dl between liv and hall at 3200 from start width 900 swing into liv";
const row = (extra: string, door = LIV_DOOR): string => `plan "P" {
  units mm
  room id=liv at (0,0) size 5000x4000 uses living
  room id=hall right-of liv size 1500x4000 uses hall
  room id=bed right-of hall size 3500x4000 uses bedroom
  walls from rooms exterior 200 partition 100
  door id=fd on hall.bottom at center width 900 swing into hall
  ${door}
  door id=db between hall and bed at 700 from start width 900 swing into bed
  window id=w1 on liv.left width 1800
  window id=w2 on bed.right width 1200
  ${extra}
}
`;
const PAIR = `furniture sideboard id=sb against hall.left offset 2000 size 1400x450
  furniture console_table id=ct against hall.right offset 2000 size 1400x400`;

/** A stair with one end short of room on two storeys or more. */
const shaft = (box: string, levels = 2, height = 2800, extra = ""): string => {
  const floor = (n: number): string => `  level ${n} height ${height} {
    room id=r${n} at (0,0) size 6000x6000 uses living
    walls from rooms exterior 300 partition 100
    ${n === 0 ? "door on r0.bottom at 1500 from start width 900 swing into r0" : ""}
    window on r${n}.left width 1800
    ${n > 0 ? `void ${box}` : ""}
    stair id=st ${box} dir ${n < levels - 1 ? "up" : "down"}
    ${extra}
  }`;
  return `plan "S" {\n  units mm\n${Array.from({ length: levels }, (_, n) => floor(n)).join("\n")}\n}\n`;
};

describe("a source reads the same however often it is linted", () => {
  const hintsOf = (src: string): string => JSON.stringify(lint(src));

  it("the walk's furniture, three times", () => {
    const src = row(PAIR);
    const first = hintsOf(src);
    expect(first).toContain("The walk is narrowest between them");
    expect([hintsOf(src), hintsOf(src), hintsOf(src)]).toEqual([first, first, first]);
  });

  it("a stair with no room at either end, and one with room, 210 times", { timeout: 30_000 }, () => {
    const box = "at (1000,250) size 900x2900";
    const one = `plan "S" { units mm
  level 0 height 2700 { room id=r at (0,0) size 3000x4200 uses hall
    walls from rooms exterior 200 partition 100
    stair id=st ${box} dir up } }`;
    expect(lint(one).find((d) => d.code === RISER)!.hints![0]).toMatch(/^Make room for `st` first/);
    for (const src of [one, shaft("at (4850,1500) size 1000x3300")]) {
      const first = hintsOf(src);
      const seen = new Set(Array.from({ length: 210 }, () => hintsOf(src)));
      expect([...seen]).toEqual([first]);
    }
  });
});

describe("a pair of leaves stands across no doorway and over no stair", () => {
  it("offers none where a leaf would park before the next door", () => {
    const hall = "door id=dl at (5000,700) width 900 swing into hall";
    const src = row("", `door id=wd at (4000,0) width 1300 swing into liv\n  ${hall}`);
    expect(only(src, WIDE).hints![0]).not.toContain("double");
    // Followed anyway, the pair does what the hint now leaves out.
    const pair = src.replace("door id=wd at (4000,0) width 1300", "door double id=wd at (4000,0) width 1520");
    expect(codes(pair)).toContain("W_LEAF_ACROSS_DOORWAY");
    const away = src.replace("at (4000,0)", "at (2000,0)");
    settles(away, away.replace("door id=wd", "door double id=wd").replace("width 1300", "width 1520"), WIDE);
  });

  it("offers none where a leaf would sweep a stair", () => {
    const plan = (x: number): string =>
      row(
        `stair id=s at (${x},560) size 900x3000 dir down`,
        `door id=wd at (2500,0) width 1300 swing into liv\n  ${LIV_DOOR}`,
      );
    const pair = (src: string): string =>
      src.replace("door id=wd", "door double id=wd").replace("width 1300", "width 1520");
    expect(only(plan(950), WIDE).hints![0]).not.toContain("double");
    expect(codes(plan(950))).not.toContain("W_SWING_OVER_STAIR");
    expect(codes(pair(plan(950)))).toContain("W_SWING_OVER_STAIR");
    expect(only(plan(700), WIDE).hints![0]).toContain("double");
    settles(plan(700), pair(plan(700)), WIDE);
  });

  it("holds under accessibility-advisory", () => {
    const o = { profile: "accessibility-advisory" };
    const src = row("", `door id=wd at (2500,0) width 1300 swing into liv\n  ${LIV_DOOR}`);
    const width = /`door double … width (\d+)`/.exec(only(src, WIDE, o).hints![0]!)![1]!;
    settles(src, src.replace("door id=wd", "door double id=wd").replace("width 1300", `width ${width}`), WIDE, o);
  });
});

describe("a piece is shrunk only by what its size alone does, or with its new `at`", () => {
  const piece = (category: string, w: number, h: number, rotate = 0) => ({ category, size: { w, h }, rotate });

  it("never a bed", () => {
    const src = `plan "B" {
  units mm
  room id=b at (0,0) size 3500x2350 uses bedroom
  walls from rooms exterior 200 partition 100
  window on b.left width 900
  door at (850,2350) width 900 swing out
  furniture bed id=bd at (100,100) size 1500x2000
}`;
    expect(only(src, DOORWAY).hints!.join(" ")).not.toContain("hrink");
    for (const c of ["bed", "double_bed", "bunk_bed"]) expect(canShrink(piece(c, 1500, 2000), "y", 10)).toBe(false);
  });

  it("a counter along its length, not its depth; a piece already small by a share of what is drawn", () => {
    expect(canShrink(piece("counter", 2400, 600), "x", 900)).toBe(true);
    expect(canShrink(piece("worktop", 600, 2400, 90), "y", 900)).toBe(true);
    expect(canShrink(piece("counter", 2400, 600), "y", 10)).toBe(false);
    expect(canShrink(piece("counter", 600, 600), "x", 200)).toBe(false);
    // A shoe cabinet drawn under nine tenths of the catalogue's depth is still a piece one can cut a little.
    expect(canShrink(piece("shoe_cabinet", 900, 200), "y", 50)).toBe(true);
    expect(canShrink(piece("shoe_cabinet", 900, 200), "y", 51)).toBe(false);
  });

  /** A study between two others, with a door in its top wall or its bottom one; `frame` places it as a turned component. */
  const box = (edge: "top" | "bottom", at: string, size: string, frame = ""): string => {
    const rooms = `room id=n at (0,-3000) size 6000x3000 uses hall
    room id=r at (0,0) size 6000x4000 uses office
    room id=s at (0,4000) size 6000x3000 uses hall
    walls from rooms exterior 200 partition 100
    door id=o1 on n.top at center width 900 swing into n
    door id=o2 on s.bottom at center width 900 swing into s
    door id=d between ${edge === "top" ? "n and r" : "r and s"} at center width 900 swing into ${edge === "top" ? "n" : "s"}
    window on r.left width 1800
    furniture aquarium_wall id=q ${at} size ${size}`;
    return frame === ""
      ? `plan "D" {\n  units mm\n    ${rooms}\n}`
      : `plan "D" {\n  units mm\n  component R() {\n    ${rooms}\n  }\n  place R() as u at (10000,10000) ${frame}\n}`;
  };
  const shrink = (src: string): string | undefined => only(src, DOORWAY).hints!.find((h) => h.includes("shrink"));

  it("gives the new `at` for a piece whose top edge faces the door, and the size alone for the other", () => {
    const low = box("top", "at (2600,200)", "800x900");
    const to = /\(`(at \([^)]*\) size \w+)`\)/.exec(shrink(low)!)![1]!;
    expect(to).toBe("at (2600,350) size 800x750");
    settles(low, low.replace("at (2600,200) size 800x900", to), DOORWAY);

    const high = box("bottom", "at (2600,2900)", "800x900");
    expect(shrink(high)).toContain("Or shrink it by 150 mm on the axis");
    settles(high, high.replace("800x900", "800x750"), DOORWAY);
  });

  it("in a turned or mirrored component, only where the size alone moves that edge", () => {
    for (const turn of ["rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y"]) {
      expect(shrink(box("top", "at (2600,200)", "800x900", turn))).toBeUndefined();
      const high = box("bottom", "at (2600,2900)", "800x900", turn);
      expect(shrink(high)).toContain("Or shrink it by 150 mm on the axis");
      settles(high, high.replace("800x900", "800x750"), DOORWAY);
    }
  });

  it("says the length the plan's grid keeps, not one it would round back", () => {
    for (const [edge, at, to] of [
      ["top", "at (2600,200)", "at (2600,400) size 800x700"],
      ["bottom", "at (2600,2900)", "at (2600,2900) size 800x700"],
    ] as const) {
      const src = box(edge, at, "800x900").replace("units mm\n", "units mm\n  grid 100\n");
      expect(shrink(src)).toContain("Or shrink it by 200 mm");
      expect(shrink(src)).toContain("so it stops at least 300 mm short");
      settles(src, src.replace(`${at} size 800x900`, to), DOORWAY);
    }
  });

  it("quotes no `at` for a piece a loop draws with others, which one `at` would pile up", () => {
    const one = "furniture aquarium_wall id=q at (2600,200) size 800x900";
    const looped = (n: number): string =>
      box("top", "at (2600,200)", "800x900").replace(
        one,
        `for i in 0..${n} { furniture aquarium_wall at (2600 - i * 2000, 200) size 800x900 }`,
      );
    expect(shrink(looped(1))).toContain("at (2600,350) size 800x750");
    expect(shrink(looped(2))).toBeUndefined();
  });

  it("offers none for a piece its placement would not move that edge of, nor at a door from outside", () => {
    expect(shrink(box("top", "in r centered", "800x3500"))).toBeUndefined();
    const front = `plan "F" {
  units mm
  room id=r at (0,0) size 6000x4000 uses living
  walls from rooms exterior 200 partition 100
  door id=d on r.top at center width 900 swing out
  window on r.left width 1800
  furniture aquarium_wall id=q at (2600,250) size 800x900
}`;
    // The floor inside an exit is to be 914 mm deep, so a piece 300 mm off it is the next warning.
    expect(shrink(front)).toBeUndefined();
    const less = front.replace("at (2600,250) size 800x900", "at (2600,400) size 800x750");
    expect(codes(less)).toContain("W_EXIT_APPROACH_BLOCKED");
  });

  it("W_FURN_CLEARANCE: the same", () => {
    const wc = (at: string, size: string): string => `plan "W" {
  units mm
  room id=r at (0,0) size 3000x3000 uses bath
  walls from rooms exterior 200 partition 100
  door id=d on r.right at 1700 from start width 800 swing out
  furniture wc id=t at (1000,100) size 400x700
  furniture aquarium_wall id=q ${at} size ${size}
}`;
    const src = wc("at (900,1100)", "600x900");
    const hint = only(src, "W_FURN_CLEARANCE").hints!.find((h) => h.includes("shrink"))!;
    const to = /\(`(at \([^)]*\) size \w+)`\)/.exec(hint)![1]!;
    settles(src, src.replace("at (900,1100) size 600x900", to), "W_FURN_CLEARANCE");
  });
});

describe("W_PATH_TOO_NARROW names furniture only where all of it was proved", () => {
  const corridor = (a: string, b: string): string => `plan "C" {
  units mm
  room id=hall at (0,0) size 6000x1500 uses hall
  room id=liv at (6000,0) size 4000x4000 uses living
  room id=bed at (6000,4000) size 4000x4000 uses bedroom
  wall exterior thickness 200 { (0,0) (10000,0) (10000,8000) (6000,8000) (6000,1500) (0,1500) close }
  wall partition thickness 100 { (6000,0) (6000,1500) }
  wall partition thickness 100 { (6000,4000) (10000,4000) }
  door id=f on hall.left at center width 900 swing into hall
  door id=d between hall and liv at center width 900 swing into liv
  door id=e between liv and bed at center width 900 swing into bed
  window on liv.right at center width 1200
  window on bed.right at center width 1200
  ${a}
  ${b}
}`;
  const DEEP = "furniture sideboard id=a at (3000,100) size 450x1100";

  it("says a, b or both where moving the wrong one alone clears nothing", () => {
    const thin = "furniture sideboard id=b at (3000,1300) size 450x100";
    const src = corridor(DEEP, thin);
    for (const d of of(src, PATH)) expect(d.hints![0]).toMatch(/^Move `a`, `b` or both, so 700 mm/);
    expect(codes(corridor(DEEP, ""))).toContain(PATH);
    settles(src, corridor("", ""), PATH);
  });

  it("names none where each room's piece is another", () => {
    const across = "furniture sideboard id=b at (6200,3000) size 3600x400";
    const src = corridor(DEEP, across);
    expect(of(src, PATH).length).toBeGreaterThan(1);
    for (const d of of(src, PATH)) expect(d.hints![0]).toMatch(/^Move the furniture pinching the route/);
  });

  /** Two ways to the bedroom: one of 900 mm doors that a piece closes, one through \`y1\`. */
  const twoWays = (w: number, store = 900): string => `plan "W" {
  units mm
  room id=hall at (0,0) size 6000x1500 uses hall
  room id=x at (0,1500) size 1500x3000 uses hall
  room id=m at (1500,1500) size 3000x3000 uses storage
  room id=y at (4500,1500) size 1500x3000 uses hall
  room id=bed at (0,4500) size 6000x3000 uses bedroom
  walls from rooms exterior 200 partition 100
  door id=f on hall.top at center width 900 swing into hall
  door id=x1 between hall and x at center width 900 swing into x
  door id=x2 between x and bed at center width 900 swing into bed
  door id=y1 between hall and y at center width ${w} swing into y
  door id=y2 between y and bed at center width 900 swing into bed
  door id=md between hall and m at center width ${store} swing into m
  window on bed.bottom at center width 1800
  furniture sideboard id=sb at (100,2700) size 1300x450
}`;
  it("keeps the door line where another way there has a narrow door, and never says it does not help", () => {
    const src = twoWays(600);
    const bed = of(src, PATH).find((d) => d.message.includes("the bedroom"))!;
    expect(bed.hints![0]).toMatch(/^Move the furniture/);
    expect(bed.hints![1]).toMatch(/^Or widen the tightest door\/opening on another way there/);
    expect(JSON.stringify(all(src))).not.toContain("does not help");
    settles(src, twoWays(760), PATH);
  });

  it("leaves it out where the only narrow door leads elsewhere", () => {
    const src = twoWays(900, 600).replace(
      "size 1300x450\n",
      "size 1300x450\n  furniture sideboard id=sd at (4600,2700) size 1300x450\n",
    );
    const bed = of(src, PATH).find((d) => d.message.includes("the bedroom"))!;
    expect(bed.hints!.join(" ")).not.toMatch(/[Ww]iden/);
  });

  it("says so in the coverage report when a plan has more storeys than it may read", () => {
    const body = row(PAIR).split("\n").slice(2, -2).join("\n");
    const floors = [0, 1, 2, 3].map((n) => `  level ${n} height 2800 {\n${body}\n  }`).join("\n");
    const src = `plan "T" {\n  units mm\n${floors}\n}\n`;
    const { diagnostics, coverage } = lintWithCoverage(src);
    const said = diagnostics.filter((d) => d.code === PATH && d.hints![0]!.includes("or both"));
    expect(said).toHaveLength(2);
    expect(JSON.stringify(coverage)).toContain("hint-budget");
  });
});

describe("a stair lengthened in a turned or mirrored component", () => {
  const TURNS = ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y"];
  const unit = (at: string, turn: string, uses = "hall"): string => `plan "U" {
  units mm
  component U() {
    room id=r at (0,0) size 3000x5500 uses ${uses}
    walls from rooms exterior 200 partition 100
    stair id=s ${at} dir up
  }
  level 0 height 2700 { place U() as u at (10000,10000) ${turn} }
}`;
  // Written so that its top, then its bottom, is the only end with room.
  it.each(TURNS)("%s: the end named is the end that has room", (turn) => {
    const src = unit("at (1000,1500) size 900x2900", turn);
    const hint = only(src, RISER).hints![0]!;
    expect(hint).toContain("at its end toward the ");
    settles(src, unit("at (1000,1180) size 900x3220", turn), RISER);
    expect(codes(unit("at (1000,1500) size 900x3220", turn))).toContain("W_STAIR_NO_LANDING");

    const other = unit("at (1000,1100) size 900x2900", turn);
    const plain = only(other, RISER).hints![0]!;
    expect(plain).toContain("(its `size`, in the component placed as `u`)");
    expect(plain).not.toContain("at its end toward");
    settles(other, unit("at (1000,1100) size 900x3220", turn), RISER);
  });

  it("names the page's side as the turn carries it", () => {
    const side = (turn: string): string =>
      /toward the (\w+) of the page/.exec(only(unit("at (1000,1500) size 900x2900", turn), RISER).hints![0]!)![1]!;
    expect(TURNS.map(side)).toEqual(["top", "right", "bottom", "left", "top", "bottom"]);
  });

  it("two drawn by one loop: the one report stands for both, and its lengths settle both", () => {
    const plan = (y: number, len: number): string => `plan "L" {
  units mm
  level 0 height 2700 {
    room id=r at (0,0) size 6000x5500 uses hall
    walls from rooms exterior 200 partition 100
    for i in 0..1 { stair at (1000 + i * 2500,${y}) size 900x${len} dir up }
  }
}`;
    const src = plan(1500, 2900);
    const hits = of(src, RISER);
    expect(hits.map((d) => /to `(at [^`]+)`/.exec(d.hints![0]!)?.[1])).toEqual(["at (1000,1180) size 900x3220"]);
    settles(src, plan(1180, 3220), RISER);
  });
});

describe("a stair through more than two storeys, or by the least length", () => {
  it("grows on every storey, with every void", () => {
    const box = "at (4850,1500) size 1000x3300";
    const to = "at (4850,1300) size 1000x3500";
    const src = shaft(box, 3, 3000);
    const hits = of(src, RISER);
    expect(hits).toHaveLength(2);
    for (const d of hits) {
      expect(d.hints![0]).toContain(`from \`${box}\` to \`${to}\``);
      for (const n of [1, 2]) expect(d.hints![0]).toContain(`the \`void\` over it on level ${n} from`);
    }
    settles(src, src.replaceAll(box, to), RISER);
  });

  it("points at a void no statement gives as a rectangle", () => {
    const src = shaft("at (4850,1500) size 1000x3300", 2, 3000).replace(
      "void at (4850,1500) size 1000x3300",
      "void polygon (4850,1500) (5850,1500) (5850,4800) (4350,4800) (4350,4300) (4850,4300)",
    );
    const hint = only(src, RISER).hints![0]!;
    expect(hint).toMatch(/^Make room for `st` first/);
    expect(hint).toContain("or extend the `void` above over its new length");
  });

  it("asks W_STAIR_TOO_STEEP's own length where a whole tread more has no room", () => {
    const o = { profile: "us-residential-advisory" };
    const plan = (len: number, grid = ""): string => `plan "S" {
  units mm
  ${grid}
  level 0 height 2700 {
    room id=r at (0,0) size 3000x5320 uses hall
    walls from rooms exterior 200 partition 100
    stair id=st at (1000,900) size 1000x${len} dir up
  }
}`;
    const hint = only(plan(3220), STEEP, o).hints![0]!;
    expect(hint).toContain("Lengthen `st` along its flight to at least 3302 mm");
    settles(plan(3220), plan(3302), STEEP, o);
    // On a grid the length that fits is the next line's.
    const grid = "grid 20";
    expect(only(plan(3220, grid), STEEP, o).hints![0]).toContain("to at least 3302 mm");
    settles(plan(3220, grid), plan(3320, grid), STEEP, o);
  });
});

describe("a stair redrawn under the roof of the storey below", () => {
  /** A stair whose foot has just its landing before a wall, so that only its head can grow, toward the eaves. */
  const roofed = (y: number): string => {
    const box = `at (4000,${y}) size 1000x3300`;
    const wall = `wall partition thickness 100 { (3000,${y + 4400}) (6000,${y + 4400}) }`;
    return `plan "R" {
  units mm
  level 0 height 3000 {
    room id=g at (0,0) size 9000x8000 uses living
    walls from rooms exterior 300 partition 100
    ${wall}
    door on g.right at 1500 from start width 900 swing into g
    window on g.left width 1800
    stair id=st ${box} dir up
    roof overhang 300 ridge x pitch 45 eaves 3000
  }
  level 1 height 2400 {
    room id=f at (0,0) size 9000x8000 uses living
    walls from rooms exterior 300 partition 100
    ${wall}
    window on f.left width 1800
    void ${box}
    stair id=st ${box} dir down
  }
}`;
  };
  it("never says to grow it to where the roof is too low", () => {
    const said = [1950, 2000, 2050, 2100, 2150, 2200, 2250, 2300, 2400].map((y) => {
      const src = roofed(y);
      const before = codes(src);
      const hint = of(src, RISER)[0]!.hints![0]!;
      if (hint.startsWith("Make room")) return "none";
      const m = /from `([^`]+)` to `([^`]+)`/.exec(hint)!;
      const after = codes(src.replaceAll(m[1]!, m[2]!));
      expect(after.filter((c) => !before.includes(c))).toEqual([]);
      return "redraw";
    });
    expect(said).toContain("none");
    expect(said).toContain("redraw");
  });
});
