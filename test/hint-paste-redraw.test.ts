/**
 * RM9.553: the advice of the stair, doorway, clearance, door-leaf and walk rules, followed and checked again. The
 * finding must be gone and nothing new raised; advice that cannot do that is not given.
 */
import { describe, expect, it } from "vitest";
import { compile, lint } from "../src/index.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { canShrink } from "../src/lint/shrink-hint.js";

const all = (src: string): Diagnostic[] => {
  const c = compile(src, { noCache: true });
  const errors = c.diagnostics.filter((d) => d.severity === "error");
  expect(errors.map((d) => d.message)).toEqual([]);
  return lint(src);
};
const codes = (src: string): string[] => all(src).map((d) => d.code!);
const only = (src: string, code: string): Diagnostic => {
  const hits = all(src).filter((d) => d.code === code);
  expect(hits).toHaveLength(1);
  return hits[0]!;
};
const settles = (src: string, pasted: string, code: string): void => {
  const before = codes(src);
  const after = codes(pasted);
  expect(after).not.toContain(code);
  expect(after.filter((c) => !before.includes(c))).toEqual([]);
};

type Box = [x: number, y: number, w: number, h: number];
const at = ([x, y, w, h]: Box): string => `at (${x},${y}) size ${w}x${h}`;

describe("a stair redrawn longer grows at an end that has room", () => {
  const S = "W_STAIR_RISER_TOO_HIGH";
  /** The plan turned: as it is, down for up, right for left, and on its side. */
  const TURNS = {
    asIs: (b: Box): Box => b,
    upsideDown: ([x, y, w, h]: Box): Box => [x, 6000 - y - h, w, h],
    onItsSide: ([x, y, w, h]: Box): Box => [y, x, h, w],
    onItsOtherSide: ([x, y, w, h]: Box): Box => [6000 - y - h, x, h, w],
  };
  const plan = (turn: (b: Box) => Box, stair: Box): string => {
    const side = (b: Box): string => {
      const [x, y] = turn(b);
      return x < 0 ? "left" : y < 0 ? "top" : x >= 6000 ? "right" : "bottom";
    };
    const door = side([1000, 6000, 1, 1]);
    const window = side([-1, 1000, 1, 1]);
    const drawn = turn(stair);
    return `plan "P" {
  units mm
  level 0 "G" height 3000 {
    room id=liv at (0,0) size 6000x6000 uses living
    walls from rooms exterior 300 partition 100
    door on liv.${door} at 1500 from start width 900 swing into liv
    window on liv.${window} width 1800
    stair id=st ${at(drawn)} dir up
  }
  level 1 "F" height 2800 {
    room id=loft at (0,0) size 6000x6000 uses living
    walls from rooms exterior 300 partition 100
    window on loft.${window} width 1800
    void ${at(drawn)}
    stair id=st ${at(drawn)} dir down
  }
}
`;
  };
  /** The hint's own replacements, made everywhere the quoted text stands: the stair's, then the void's. */
  const paste = (src: string): string => {
    const hint = only(src, S).hints![0]!;
    const steps = [...hint.matchAll(/from `([^`]+)` to `([^`]+)`/g)];
    expect(steps.length).toBeGreaterThan(0);
    let out = src.replaceAll(`stair id=st ${steps[0]![1]}`, `stair id=st ${steps[0]![2]}`);
    if (steps[0]![1]!.startsWith("size"))
      out = out.replace(new RegExp(`(stair id=st at \\([^)]*\\) )${steps[0]![1]}`, "g"), `$1${steps[0]![2]}`);
    if (steps[1]) out = out.replace(`void ${steps[1][1]}`, `void ${steps[1][2]}`);
    return out;
  };

  it.each(Object.entries(TURNS))("%s: with one end short of room, or neither, or both", (_name, turn) => {
    for (const y of [1050, 1200, 1500, 1650]) {
      const src = plan(turn, [4850, y, 1000, 3300]);
      const hint = only(src, S).hints![0]!;
      if (hint.startsWith("Make room")) continue;
      settles(src, paste(src), S);
    }
  });

  it("the reported plan: the other end, with the void above", () => {
    const src = plan(TURNS.asIs, [4850, 1500, 1000, 3300]);
    const hint = only(src, S).hints![0]!;
    expect(hint).toContain("from `at (4850,1500) size 1000x3300` to `at (4850,1300) size 1000x3500`");
    expect(hint).toContain(
      "the `void` over it on level 1 from `at (4850,1500) size 1000x3300` to `at (4850,1300) size 1000x3500`",
    );
    settles(src, paste(src), S);
    // What it said before takes the landing at the foot.
    const old = src.replaceAll("size 1000x3300", "size 1000x3500");
    expect(codes(old)).toContain("W_STAIR_NO_LANDING");
  });

  it("keeps the shorter answer, its `size` alone, where that end has room", () => {
    const src = plan(TURNS.asIs, [4850, 1200, 1000, 3300]);
    expect(only(src, S).hints![0]).toContain("Redraw `st` from `size 1000x3300` to `size 1000x3500` on every storey");
    settles(src, paste(src), S);
  });

  it("names no redrawing where neither end has room", () => {
    // A wall 1050 mm past the head leaves its landing on neither storey once longer.
    const src = plan(TURNS.asIs, [4850, 1500, 1000, 3300]).replaceAll(
      "walls from rooms exterior 300 partition 100",
      "walls from rooms exterior 300 partition 100\n    wall partition thickness 100 { (4500,400) (6000,400) }",
    );
    const hint = only(src, S).hints![0]!;
    expect(hint).toMatch(/^Make room for `st` first: it needs a 3500 mm run/);
    expect(hint).not.toContain("Redraw");
  });

  it("tells a stair in a component which end grows, without page coordinates", () => {
    const src = `plan "P" {
  units mm
  component G() {
    room id=liv at (0,0) size 6000x6000 uses living
    walls from rooms exterior 300 partition 100
    door on liv.bottom at 1500 from start width 900 swing into liv
    window on liv.left width 1800
    stair id=st at (4850,1500) size 1000x3300 dir up
  }
  component F() {
    room id=loft at (0,0) size 6000x6000 uses living
    walls from rooms exterior 300 partition 100
    window on loft.left width 1800
    void at (4850,1500) size 1000x3300
    stair id=st at (4850,1500) size 1000x3300 dir down
  }
  level 0 "G" height 3000 { place G() as h at (0,0) }
  level 1 "F" height 2800 { place F() as h at (0,0) }
}
`;
    const hint = only(src, S).hints![0]!;
    expect(hint).toContain("at its end toward the top of the page");
    expect(hint).toContain("the `void` over it on level 1 to cover its new length");
    expect(hint).not.toMatch(/at \(\d/);
    settles(src, src.replaceAll("(4850,1500) size 1000x3300", "(4850,1300) size 1000x3500"), S);
  });

  it("does the same for a stair that is too steep", () => {
    const src = plan(TURNS.asIs, [4850, 2500, 1000, 2300]);
    const hint = only(src, "W_STAIR_TOO_STEEP").hints![0]!;
    const m = /from `(at [^`]+)` to `(at [^`]+)`, and the `void`/.exec(hint)!;
    settles(src, src.replaceAll(m[1]!, m[2]!), "W_STAIR_TOO_STEEP");
    expect(codes(src.replaceAll(m[1]!, m[2]!))).not.toContain(S);
  });
});

/** A living room, a hall and a bedroom in a row. */
const row = (extra: string, doors = ["900", "900"]): string => `plan "P" {
  units mm
  room id=liv at (0,0) size 5000x4000 uses living
  room id=hall right-of liv size 1500x4000 uses hall
  room id=bed right-of hall size 3500x4000 uses bedroom
  walls from rooms exterior 200 partition 100
  door id=fd on hall.bottom at center width 900 swing into hall
  door id=dl between liv and hall at 3200 from start width ${doors[0]} swing into liv
  door id=db between hall and bed at 700 from start width ${doors[1]} swing into bed
  window id=w1 on liv.left width 1800
  window id=w2 on bed.right width 1200
  ${extra}
}
`;

describe("a hint says to shrink a piece only to a size it is still made in", () => {
  it("not by the whole depth of a cabinet, nor a fixture its maker sizes", () => {
    const piece = (category: string, w: number, h: number, rotate = 0) => ({ category, size: { w, h }, rotate });
    expect(canShrink(piece("shoe_cabinet", 300, 900, 90), "x", 300)).toBe(false);
    expect(canShrink(piece("shoe_cabinet", 300, 900, 90), "x", 10)).toBe(true);
    expect(canShrink(piece("wc", 400, 700), "y", 10)).toBe(false);
    expect(canShrink(piece("counter", 600, 600), "y", 1)).toBe(false);
    // One with no catalogue size: no more than a quarter of it.
    expect(canShrink(piece("aquarium_wall", 400, 1000), "x", 100)).toBe(true);
    expect(canShrink(piece("aquarium_wall", 400, 1000), "x", 101)).toBe(false);
    // The catalogue's axis turns with the piece: a sofa is 850 to 950 deep and much longer.
    expect(canShrink(piece("sofa", 3000, 900), "x", 500)).toBe(canShrink(piece("sofa", 900, 3000, 90), "y", 500));
    expect(canShrink(piece("sofa", 3000, 900), "y", 500)).toBe(false);
  });

  it("W_DOORWAY_BLOCKED by a 300 mm cabinet offers to move it or the door", () => {
    const d = only(row("furniture shoe_cabinet id=sh against hall.right offset 600 size 900x300"), "W_DOORWAY_BLOCKED");
    expect(d.hints!.join(" ")).not.toContain("hrink");
    expect(d.hints![0]).toContain('Move "shoe_cabinet" 300 mm');
  });
});

describe("W_LEAF_TOO_WIDE: a pair of leaves a person can pass", () => {
  const L = "W_LEAF_TOO_WIDE";
  const wide = (w: number, extra = "", pos = "2500"): string =>
    row(`door id=wd on liv.top at ${pos} from start width ${w} swing into liv\n  ${extra}`);
  it.each([1220, 1300, 1399, 1519, 1520, 1600])("%i mm wide", (w) => {
    const src = wide(w);
    const width = /`door double … width (\d+)`/.exec(only(src, L).hints![0]!)![1]!;
    expect(Number(width)).toBe(Math.max(w, 1520));
    settles(
      src,
      src.replace("door id=wd on", "door double id=wd on").replace(`width ${w} swing`, `width ${width} swing`),
      L,
    );
  });

  it("offers none where the wider pair does not fit beside another opening, or a leaf would sweep a piece", () => {
    const beside = "window id=near on liv.top at 3550 from start width 600";
    expect(only(wide(1300, beside), L).hints![0]).toMatch(/^Narrow door "wd" to 1219 mm or less/);
    const cupboard = "furniture bookshelf id=bs at (3120,660) size 250x250";
    expect(only(wide(1300, cupboard), L).hints![0]).not.toContain("double");
  });

  it("on two storeys: a pair where both have room for it, none where the upper one has not", () => {
    const two = (upper: string, door = "door on w at 3000 width 1300 hinge left"): string => `plan "T" {
  units mm
  component flat() {
    wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r at (0,0) size 6000x4000
    ${door} swing in
  }
  level 0 { flat() }
  level 1 { flat()
    ${upper} }
}`;
    const wides = (src: string) => all(src).filter((d) => d.code === L);
    const src = two("");
    expect(wides(src)).toHaveLength(2);
    for (const d of wides(src)) expect(d.hints![0]).toMatch(/`door double … width 1520` \(.*\) with no `hinge`/);
    settles(src, two("", "door double on w at 3000 width 1520"), L);
    for (const upper of ["window on w at 4150 width 800", "furniture box at (3500,700) size 100x100"]) {
      expect(wides(two(upper))).toHaveLength(2);
      for (const d of wides(two(upper))) expect(d.hints![0]).not.toContain("double");
    }
  });
});

describe("W_PATH_TOO_NARROW: furniture first, and no wider door where the doors are wide enough", () => {
  const P = "W_PATH_TOO_NARROW";
  const PAIR = `furniture sideboard id=sb against hall.left offset 2000 size 1400x450
  furniture console_table id=ct against hall.right offset 2000 size 1400x400`;

  it("names the two pieces the walk is narrowest between", () => {
    const src = row(PAIR);
    const d = only(src, P);
    expect(d.hints![0]).toMatch(
      /^Move `sb`, `ct` or both, so 700 mm of clear width survives\. The walk is narrowest between them, near/,
    );
    expect(d.hints!.join(" ")).not.toContain("Widen");
    for (const id of ["sb", "ct"]) settles(src, src.replace(new RegExp(`\\n  furniture \\w+ id=${id} .*`), ""), P);
    // The door line it gave before changes nothing.
    expect(codes(row(PAIR, ["1000", "1000"]))).toContain(P);
  });

  it("still names a door that is too narrow, or offers one where no way there is wide enough", () => {
    expect(only(row("", ["900", "600"]), P).hints![0]).toContain('Widen door "db"');
    const both = all(row(PAIR, ["900", "600"])).filter((d) => d.code === P);
    expect(both.map((d) => d.hints![0])).toEqual(["Widen the tightest door/opening on the way to at least 700 mm."]);
  });

  it("names the piece that closes a doorway", () => {
    const src = row("furniture shoe_cabinet id=sh against hall.right offset 600 size 900x300");
    expect(only(src, P).hints![0]).toContain("Move `sh` clear of the doorway it closes");
    settles(src, src.replace(/\n {2}furniture .*/, ""), P);
  });
});

describe("a redraw moves the landing with its risers (RM9.645)", () => {
  const code = "W_STAIR_RISER_TOO_HIGH";
  const run = (dir: string) => `stair id=s dir ${dir} width 1000 {
    flight at (0,1000) size 1000x500
    landing at (0,0) size 1000x1000
    flight at (1000,0) size 2400x1000
  }`;
  const door = (height: number, wall: number, extra = "") => `plan "Door" {
  height ${height}
  wall id=m exterior thickness 200 height ${wall} { (-500,-100) (1500,-100) }
  ${extra}
  ${run("up")}
  door at (500,-100) width 800 wall m on s.landing
}`;
  const edit = (src: string, flight: number): [string, string] => {
    const hint = only(src, code).hints!.join(" ");
    expect(hint).toContain(`Redraw flight ${flight} `);
    const match = /from `([^`]+)` to `([^`]+)`/.exec(hint)!;
    expect(src).toContain(match[1]!);
    return [match[1]!, match[2]!];
  };

  // Extending flight 1 raises the sill from 3/13 to 4/14 of the climb.
  // At 3010 that puts the head at exactly 2100 + 860 mm.
  it.each([
    [3000, 2850, 2],
    [3010, 2959.999, 2],
    [3010, 2960, 1],
    [3010, 2960.001, 1],
  ] as const)("checks the door at rise %s and wall %s", (height, wall, flight) => {
    const src = door(height, wall);
    const old = src.replace("1000x500", "1000x700");
    expect(compile(old).diagnostics.map((d) => d.code)).toEqual(flight === 2 ? ["E_OPENING_ABOVE_WALL"] : []);
    const [from, to] = edit(src, flight);
    expect(to).toContain(flight === 2 ? "2660x1000" : "1000x700");
    settles(src, src.replace(from, to), code);
  });

  it("uses the written door height and the whole climb past a storey", () => {
    // 1500 + 4/14 of 2500 would fit, but the climb is 3000. Moving the second flight
    // puts the head at 1500 + 3/14 of 3000 instead, below the 2250 mm wall.
    const src = `plan "Split" {
  level 0 height 2500 {
    wall id=m exterior thickness 200 height 2250 { (-500,-100) (1500,-100) }
    ${run("up")}
    door at (500,-100) width 800 wall m head 1500 on s.landing
  }
  level 1 height 500 { wall interior thickness 100 { (10000,0) (11000,0) } }
  level 2 { ${run("down")} }
}`;
    const [from, to] = edit(src, 2);
    settles(src, src.replaceAll(from, to), code);
  });

  it("checks the second door too and withholds a size when the other end is blocked", () => {
    const src = door(
      3000,
      2850,
      `wall id=n exterior thickness 200 { (-100,0) (-100,1000) }
  door at (-100,500) width 800 wall n on s.landing`,
    );
    const [from, to] = edit(src, 2);
    settles(src, src.replace(from, to), code);
    const blocked = door(3000, 2850, "wall interior thickness 100 { (3500,0) (3500,1000) }");
    const hint = only(blocked, code).hints![0]!;
    expect(hint).toContain("landing door");
    expect(hint).not.toMatch(/Redraw|700 mm|2660 mm|size/);
  });

  const block = `stair id=s dir up width 1000 {
    flight at (0,1000) size 1000x1320 risers 7
    landing at (0,0) size 1000x1000
    flight at (1000,0) size 1600x1000 risers 6
  }`;
  const barrier = (h: number) => `wall id=w interior thickness 100 height ${h} { (0,500) (1000,500) }`;
  it.each([1500, 1550])("tries the new count at both stops with a %i mm wall", (h) => {
    const src = `plan "Wall" {
  level 0 height 3000 {
    ${barrier(h)}
    ${block}
  }
  level 1 {
    ${block.replace("dir up", "dir down")}
  }
}`;
    // 7/14 of 3000 just clears 1500. The higher wall needs 8/14 instead.
    expect(codes(src.replaceAll("risers 6", "risers 7")).includes("W_STAIR_NO_LANDING")).toBe(h > 1500);
    const [from, to] = edit(src, h === 1500 ? 2 : 1);
    expect(to).toContain(h === 1500 ? "1600x1000 risers 7" : "1000x1540 risers 8");
    settles(src, src.replaceAll(from, to), code);
  });

  it("leaves the count of the next climb alone", () => {
    // 2800 × 7/13 clears 1450. Applying the same count change upstairs would lower it to 1400.
    const src = `plan "Three" {
  level 0 height 3000 { ${block} }
  level 1 height 2800 {
    ${barrier(1450)}
    ${block}
  }
  level 2 { ${block.replace("dir up", "dir down")} }
}`;
    const [from, to] = edit(src, 2);
    expect(only(src, code).hints![0]).toContain("the `risers` only on level 0");
    expect(to).toContain("1600x1000 risers 7");
    settles(src, src.replace(from, to), code);
    expect(codes(src.replaceAll(from, to))).toContain("W_STAIR_NO_LANDING");
  });
});
