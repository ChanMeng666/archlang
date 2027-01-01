/**
 * The corner between a piece's side and its foot (ADR 0029 §4, #2731): `clear corners`.
 *
 * - **Which.** The square where the written `front` meets each written side, and no other, in every frame.
 * - **How much.** The shortest straight move that takes the obstacle out, against a sampled and a brute-force count.
 * - **What is said.** One warning for a piece, and each move it prints, pasted back, clears the corner.
 * - **Every reader**: lint, `describe()`, the door hints, Plan JSON, `fmt`, `impact`, `transform`.
 * - **A plan without the words** keeps every byte it had before them.
 */

import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { copyFurnitureRows, furnitureSummaries } from "../src/describe/furniture.js";
import { clearCorners, measureCorner } from "../src/furniture-corners.js";
import { clearWorldOf } from "../src/furniture-relation.js";
import {
  compile,
  completion,
  describe as describePlan,
  format,
  impact,
  lint,
  planJsonToArch,
  planToJson,
  type RDoor,
  type RFurniture,
  type RWall,
  resolvePlan,
} from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { scaleSource } from "../src/cli/transform.js";
import { storeyAllowance } from "../src/lint/storey-allowance.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { CLEAR_CORNERS_PLANS } from "./tables/clear-corners-plans.js";

const room = (body: string): string => `plan "Bedroom" {
  units mm
  wall id=w exterior thickness 300 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=r at (0,0) size 6000x5000 label "Bedroom"
  door at (0,4000) width 900 wall w hinge left swing out
${body}
}
`;
const ALL = "clear front 750 clear sides 750 clear corners";
const bed = (clear = ALL, at = "(2250,150)"): string =>
  `  furniture double_bed id=bed at ${at} size 1500x2000 in r ${clear}`;
const piece = (id: string, kind: string, x: number, y: number, w = 450, h = 450): string =>
  `  furniture id=${id} ${kind} at (${x},${y}) size ${w}x${h} in r`;
/** A plan with no room, for what the walls would only hide. */
const bare = (body: string): string => `plan "T" {\n  units mm\n${body}\n}\n`;

const errors = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
const clears = (src: string) => {
  expect(errors(src)).toEqual([]);
  return lint(src).filter((d) => d.code?.startsWith("W_FURN_CLEAR_"));
};
const inCorner = (src: string) => clears(src).filter((d) => d.message.includes(" corner between "));
type Corner = { side: number; front: number; short: number };
type Clear = { corners?: { left?: Corner; right?: Corner }; corners_omitted?: unknown };
function facts(src: string, id = "bed"): Clear {
  expect(errors(src)).toEqual([]);
  return describePlan(src)!.furniture.find((f) => f.id === id)!.clear as Clear;
}
const shorts = (src: string, id = "bed") => {
  const { left, right } = facts(src, id).corners!;
  return [left?.short, right?.short];
};

suite("the page's table: what is in the square beside the foot", () => {
  const WHAT: [string, string, [number, number], string[]][] = [
    ["a chair in the square", piece("c", "chair", 3800, 2200), [0, 700], ["the chair is 700 mm inside it"]],
    ["the chair at the foot", piece("c", "chair", 3000, 2200), [0, 0], ["(700 mm short)"]],
    ["the chair beside the bed", piece("c", "chair", 3800, 1000), [0, 0], ["(700 mm short)"]],
    ["the chair touching the square", piece("c", "chair", 4500, 2200), [0, 0], []],
    ["a wardrobe", piece("c", "wardrobe", 4000, 2300, 600, 1200), [0, 500], ["the wardrobe is 500 mm inside it"]],
  ];
  it.each(WHAT)("%s", (_, line, short, said) => {
    const src = room(`${bed()}\n${line}`);
    expect(shorts(src)).toEqual(short);
    const found = clears(src);
    expect(found.map((d) => said.some((s) => d.message.includes(s)))).toEqual(said.map(() => true));
    // Without the words the plan is as quiet, or as loud, as it was.
    const plain = clears(src.replace(" clear corners", ""));
    expect(plain.map((d) => d.message)).toEqual(found.map((d) => d.message).filter((m) => !m.includes("corner")));
  });

  it("a door's swing", () => {
    const src = room(`${bed(ALL, "(3600,150)")}\n  door id=d at (6000,2900) width 900 wall w hinge left swing in`);
    expect(shorts(src)).toEqual([0, 450]);
    expect(clears(src).map((d) => d.message)).toEqual([expect.stringContaining("a door's swing is 450 mm inside it")]);
    expect(clears(src.replace(" clear corners", ""))).toEqual([]);
    // The bed stands against its wall, so no move is offered: only how far in the swing is.
    expect(clears(src)[0]!.hints).toEqual([
      'Free that corner of the swing of door "d", whose shortest way out is 450 mm down the page, or drop `clear corners` on "bed" if that corner may be used.',
    ]);
    expect(inCorner(src.replace("(6000,2900)", "(6000,3350)"))).toEqual([]);
    expect(inCorner(src.replace("(6000,2900)", "(6000,3349)"))).toHaveLength(1);
    // With floor behind it, the bed is what moves.
    const off = src.replace("(3600,150)", "(3600,650)").replace("(6000,2900)", "(6000,3400)");
    expect(clears(off)[0]!.hints![0]).toMatch(/^Move "bed" 450 mm up the page, away from the swing of door "d", or/);
    expect(clears(off.replace("(3600,650)", "(3600,200)"))).toEqual([]);
  });

  it("a bench across the foot goes forward, though less would take its end out sideways", () => {
    const src = room(`${bed()}\n${piece("b", "bench", 2150, 2200, 1700, 400)}`);
    expect(shorts(src)).toEqual([700, 700]);
    // The front names it already.
    expect(clears(src).map((d) => d.code)).toEqual(["W_FURN_CLEAR_FRONT"]);
    // Let in at the foot, it is not let in at the corners.
    const [d, ...rest] = clears(src.replace("front 750", "front 750 allow bench"));
    expect(rest).toEqual([]);
    expect(d!.message).toContain("the bench is 700 mm inside it");
  });

  it("says it in the words of the page", () => {
    expect(clears(room(`${bed()}\n${piece("c", "chair", 3800, 2200)}`))).toEqual([
      expect.objectContaining({
        code: "W_FURN_CLEAR_SIDES",
        severity: "warning",
        message:
          "The double_bed in Bedroom needs the 750 by 750 mm corner between its front and its right clear, but the chair is 700 mm inside it.",
        hints: ['Move "c" 700 mm down the page, or drop `clear corners` on "bed" if that corner may be used.'],
      }),
    ]);
  });
});

suite("which corners", () => {
  it.each([
    ["clear front 750 clear sides 600 clear corners", { left: [600, 750], right: [600, 750] }],
    ["clear front 750 clear right 600 clear corners", { right: [600, 750] }],
    ["clear front 500 clear left 600 clear right 900 clear corners", { left: [600, 500], right: [900, 500] }],
    // The words in any order.
    ["clear corners clear right 600 clear front 750", { right: [600, 750] }],
  ] as [string, Record<string, [number, number]>][])("%s", (clear, want) => {
    const got = Object.fromEntries(Object.entries(want).map(([k, [side, front]]) => [k, { side, front, short: 0 }]));
    expect(facts(room(bed(clear))).corners).toEqual(got);
  });

  it.each([
    "clear front 750 clear corners",
    "clear sides 750 clear corners",
    "clear left 750 clear corners",
    "clear corners",
  ])("%s is refused", (clear) => {
    const src = room(bed(clear));
    const [d, ...rest] = errors(src);
    expect(rest).toEqual([]);
    expect(d!.code).toBe("E_FURN_CLEAR");
    expect(d!.message).toContain("needs `clear front` and a side");
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("clear corners");
  });

  it("a depth that is refused is the one error", () => {
    expect(errors(room(bed("clear front 0 clear sides 750 clear corners"))).map((d) => d.message)).toEqual([
      expect.stringContaining("`clear front` needs a positive depth"),
    ]);
  });

  it.each([" 750", " (750)", " 750x750", " -1"])("takes no depth of its own: `clear corners%s`", (depth) => {
    const [d] = errors(room(bed(`clear front 700 clear sides 600 clear corners${depth}`)));
    expect(d!.code).toBe("E_PARSE");
    expect(d!.message).toContain("`clear corners` takes no depth");
    const write = /Write `([^`]+)`/.exec(d!.message)![1]!.replace("<mm>", "700").replace("<mm>", "600");
    expect(errors(room(bed(write)))).toEqual([]);
  });

  it("written twice is refused, and `fmt` keeps what was written", () => {
    const src = room(bed(`${ALL} clear corners`));
    expect(errors(src).map((d) => [d.code, src.slice(d.span!.start, d.span!.end)])).toEqual([
      ["E_FURN_CLEAR", "clear corners"],
    ]);
    expect(format(src)).toContain("clear corners clear corners");
  });

  it("another word after `clear` is told of it", () => {
    expect(errors(room(bed("clear corner")))[0]!.message).toContain("`right` or `corners` after `clear`");
  });
});

/** The unit square's four turns, and what each `place … mirror` does after them. */
const TURNS = [0, 90, 180, 270] as const;

/** A hint's words, as the change they make to `at`. */
const WAYS = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] } as const;

suite("in 96 arrangements", () => {
  it("a chair in the right-hand square is found there, with the left one clear, and its move clears it", () => {
    let seen = 0;
    for (const rotate of TURNS)
      for (const own of ["", " mirror"])
        for (const turn of TURNS)
          for (const flip of ["", " mirror x", " mirror y"]) {
            // Built at `rotate 0` about the origin: the bed's back up, its own right on the page's right.
            const spin = (x: number, y: number): [number, number] => {
              const a = own ? -x : x;
              return rotate === 0 ? [a, y] : rotate === 90 ? [-y, a] : rotate === 180 ? [-a, -y] : [y, -a];
            };
            const box = (x0: number, y0: number, x1: number, y1: number): string => {
              const [[ax, ay], [bx, by]] = [spin(x0, y0), spin(x1, y1)];
              const at = `(${Math.min(ax, bx)},${Math.min(ay, by)})`;
              return `at ${at} size ${Math.abs(ax - bx)}x${Math.abs(ay - by)}`;
            };
            const src = (by: [number, number]): string => `plan "T" {
  units mm
  component c(dx, dy) {
    furniture id=b bed ${box(-450, -1000, 450, 1000)} rotate ${rotate}${own} clear front 500 clear sides 700 clear corners
    furniture id=c chair ${box(750, 1100, 1150, 1500).replace(/\(([-\d]+),([-\d]+)\)/, "($1 + dx,$2 + dy)")}
  }
  place c(${by.join(",")}) as p at (20000,20000)${turn ? ` rotate ${turn}` : ""}${flip}
}
`;
            const where = `${rotate}${own} / ${turn}${flip}`;
            const corner = (short: number) => ({ side: 700, front: 500, short });
            expect(facts(src([0, 0]), "p.b").corners, where).toEqual({ left: corner(0), right: corner(400) });
            const [d] = inCorner(src([0, 0]));
            expect(d!.message, where).toContain("700 by 500 mm corner between its front and its right");
            const [, by, way] = /^Move "p\.c" (\d+) mm (right|left|up|down)(?: the page| in component "c")?, or/.exec(
              d!.hints![0]!,
            )!;
            // The words are the component's own, so its own coordinates take them as they are.
            expect(d!.hints![0]!.includes('in component "c"'), where).toBe(turn !== 0 || flip !== "");
            const own1 = WAYS[way as keyof typeof WAYS];
            const moved = (n: number) => src([own1[0]! * n, own1[1]! * n]);
            expect(clears(moved(Number(by))), where).toEqual([]);
            expect(inCorner(moved(Number(by) - 1)), where).toHaveLength(1);
            seen++;
          }
    expect(seen).toBe(96);
  }, 30_000);
});

// ---- the measure, against other ways of finding it ------------------------------------------

/** A small deterministic generator: a test may not depend on the clock or on `Math.random`. */
function rng(seed: number): (lo: number, hi: number) => number {
  let s = seed;
  return (lo, hi) => {
    s = (s * 48271) % 2147483647;
    return lo + Math.floor((s / 2147483647) * (hi - lo + 1));
  };
}
const world = (src: string) => {
  const els = resolvePlan(src).ir!.elements;
  const of = <T>(kind: string): T[] => els.filter((e) => e.kind === kind) as T[];
  const furniture = of<RFurniture>("furniture");
  return { self: furniture[0]!, w: clearWorldOf(furniture, of<RWall>("wall"), of<RDoor>("door"), of("column")) };
};

suite("the shortest move that clears it", () => {
  it("for boxes: that move always clears the square, and 1 mm less never does, either way", () => {
    const next = rng(7);
    let inside = 0;
    for (let i = 0; i < 1500; i++) {
      // The bed's foot corner is at the origin, its square 700 across and 500 down.
      const [x, y, w, h] = [next(-900, 800), next(-900, 600), next(1, 1200), next(1, 1200)];
      const chair = { at: { x, y }, size: { w, h } } as RFurniture;
      const self = {
        at: { x: -900, y: -2000 },
        size: { w: 900, h: 2000 },
        _clear: { front: 500, right: 700, corners: true },
      };
      const [corner] = clearCorners(self as RFurniture);
      const empty = { furniture: [chair], segments: [], swings: [], columns: [] };
      const { short, way } = measureCorner(corner!, self as RFurniture, empty, storeyAllowance(undefined))!;
      const meets = (dx: number, dy: number) => x + dx < 700 && x + dx + w > 0 && y + dy < 500 && y + dy + h > 0;
      expect(short > 0, `${x},${y} ${w}x${h}`).toBe(meets(0, 0));
      if (short === 0) continue;
      inside++;
      expect(meets(way!.x * short, way!.y * short)).toBe(false);
      expect([meets(short - 1, 0), meets(0, short - 1)], `${x},${y} ${w}x${h}`).toEqual([true, true]);
    }
    expect(inside).toBeGreaterThan(600);
  });

  /** Sampled: of the points of a shape within the other depth, how far the last has to go. */
  const sampled = (contains: (x: number, y: number) => boolean): number => {
    const STEP = 4;
    let [aside, on] = [0, 0];
    let met = false;
    for (let x = -1400; x < 700; x += STEP)
      for (let y = -1400; y < 500; y += STEP) {
        if (!contains(x, y)) continue;
        if (y > 0) aside = Math.max(aside, 700 - x);
        if (x > 0) on = Math.max(on, 500 - y);
        met ||= x > 0 && y > 0;
      }
    return met ? Math.min(aside, on) : 0;
  };
  const AT = bare;
  const CORNER = "  furniture id=b bed at (-900,-2000) size 900x2000 clear front 500 clear right 700 clear corners";

  it("for sloping walls, against points sampled in the wall", () => {
    const next = rng(11);
    let inside = 0;
    for (let i = 0; i < 60; i++) {
      const [ax, ay, bx, by, t] = [next(-300, 900), next(-300, 700), next(-300, 900), next(-300, 700), next(40, 200)];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 100) continue;
      const src = AT(`${CORNER}\n  wall partition thickness ${t} { (${ax},${ay}) (${bx},${by}) }`);
      const { self, w } = world(src);
      const { short } = measureCorner(clearCorners(self)[0]!, self, w, storeyAllowance(undefined))!;
      const want = sampled((x, y) => {
        const along = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len;
        const off = Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / len;
        return along > 0 && along < len && off < t / 2;
      });
      if (want > 0) inside++;
      // A sample can stand 4 mm short of the edge, further where the wall runs nearly along it.
      expect(Math.abs(short - want), src).toBeLessThan(40);
      expect(short, src).toBeGreaterThanOrEqual(want);
    }
    expect(inside).toBeGreaterThan(30);
  });

  it("for a door's swing, against points sampled in the quarter disc", () => {
    const next = rng(5);
    let inside = 0;
    for (let i = 0; i < 40; i++) {
      const x = next(300, 1100);
      const y = next(-300, 900);
      const [hinge, swing] = [next(0, 1) ? "left" : "right", next(0, 1) ? "in" : "out"];
      const src = AT(
        `${CORNER}\n  wall id=w partition thickness 100 { (${x},-3000) (${x},3000) }\n  door on w at ${y + 3000} width 800 hinge ${hinge} swing ${swing}`,
      );
      const { self, w } = world(src);
      const only = { ...w, segments: [] };
      const { short } = measureCorner(clearCorners(self)[0]!, self, only, storeyAllowance(undefined))!;
      const { hinge: h, leafEnd, farJamb, radius } = w.swings[0]!.swing;
      const dot = (px: number, py: number, e: { x: number; y: number }) =>
        (px - h.x) * (e.x - h.x) + (py - h.y) * (e.y - h.y);
      const want = sampled(
        (px, py) => Math.hypot(px - h.x, py - h.y) < radius && dot(px, py, leafEnd) > 0 && dot(px, py, farJamb) > 0,
      );
      if (want > 0) inside++;
      expect(Math.abs(short - want), src).toBeLessThan(60);
      expect(short, src).toBeGreaterThanOrEqual(want);
    }
    expect(inside).toBeGreaterThan(10);
  });

  it("two stools, each 50 mm inside one way, are 50 mm and not 700", () => {
    const src = room(
      `${bed()}\n${piece("s1", "stool", 4450, 2200, 400, 400)}\n${piece("s2", "stool", 3800, 2850, 400, 400)}`,
    );
    expect(shorts(src)).toEqual([0, 50]);
    expect(clears(src).map((d) => d.hints![0])).toEqual([expect.stringMatching(/^Move "s1" 50 mm right,/)]);
  });

  it("the square is not a quarter circle", () => {
    expect(shorts(room(`${bed()}\n${piece("c", "chair", 4350, 2750)}`))).toEqual([0, 150]);
  });
});

suite("what stands there", () => {
  it.each([
    ["a wall", "  wall id=p partition thickness 100 { (4150,2300) (4150,3500) }", 400, "a partition wall", "left"],
    [
      "a wall across",
      "  wall id=p partition thickness 100 { (3900,2600) (5500,2600) }",
      350,
      "a partition wall",
      "up the page",
    ],
    ["a column", "  column id=p at (4200,2250) size 200x200", 300, "a column", "left"],
  ])("%s: only the bed is moved, and only where it fits", (_, line, short, prose, way) => {
    const src = room(`${bed()}\n${line}`);
    expect(shorts(src)).toEqual([0, short]);
    const [d, ...rest] = clears(src);
    expect(rest).toEqual([]);
    expect(d!.message).toContain(`${prose} is ${short} mm inside it`);
    const out = way === "left" ? "right" : "down the page";
    const it = line.includes("column") ? 'column "p"' : 'wall "p"';
    // Up the page is the wall behind the bed.
    expect(d!.hints![0]).toContain(
      way === "left"
        ? `Move "bed" ${short} mm left, away from ${it}, or drop`
        : `Free that corner of ${it}, whose shortest way out is ${short} mm ${out}, or drop`,
    );
    const [dx, dy] = way === "left" ? [1, 0] : [0, 1];
    const shifted = (by: number) =>
      line.replace(/\((\d+),(\d+)\)/g, (_, x, y) => `(${Number(x) + dx * by},${Number(y) + dy * by})`);
    for (const at of [
      (n: number) => src.replace("(2250,150)", `(${2250 - dx * n},${150 - dy * n})`),
      (n: number) => src.replace(line, shifted(n)),
    ]) {
      expect(inCorner(at(short))).toEqual([]);
      expect(inCorner(at(short - 1))).toHaveLength(1);
    }
  });

  it("a sloping wall: the move is rounded up, and clears it", () => {
    const src = (n: number) =>
      bare(`  furniture id=bed bed at (${-n},0) size 900x2000 ${ALL}
  wall id=p partition thickness 100 { (1420,2060) (1500,3500) }`);
    const [d] = clears(src(0));
    const by = Number(/^Move "bed" (\d+) mm left, away from wall "p", or/.exec(d!.hints![0]!)![1]);
    expect(by - facts(src(0)).corners!.right!.short).toBeGreaterThanOrEqual(0);
    expect(by - facts(src(0)).corners!.right!.short).toBeLessThan(1);
    expect(inCorner(src(by))).toEqual([]);
    expect(inCorner(src(by - 1))).toHaveLength(1);
  });

  it.each([
    ["into a wall", "", piece("c", "chair", 3800, 2200), "size 6000x5000", "size 6000x3200"],
    ["into another piece", piece("t", "table", 3700, 3000, 800, 800), piece("c", "chair", 3800, 2200), "", ""],
    [
      "through a wall",
      "  wall id=p partition thickness 50 { (0,2775) (6000,2775) }\n  room id=r2 at (0,2775) size 6000x2225",
      piece("c", "chair", 3800, 2300).replace(" in r", ""),
      "size 6000x5000",
      "size 6000x2775",
    ],
    [
      "into a zone another piece keeps clear",
      "  furniture id=sofa sofa at (3300,3950) size 2200x800 rotate 180 in r clear front 700",
      piece("c", "chair", 3800, 2200),
      "",
      "",
    ],
    [
      "where a `facing` looks at it",
      "  furniture id=tv tv_unit at (3400,4500) size 1200x300 facing c",
      piece("c", "chair", 3800, 2200),
      "",
      "",
    ],
    [
      "by hand, when `against` placed it",
      "  wall id=p partition thickness 50 { (3700,2100) (4600,2100) }",
      "  furniture id=c chair against wall p offset 400 side left size 450x450",
      "",
      "",
    ],
  ])("does not say to move the piece %s", (_, other, chair, from, to) => {
    const src = room(`${bed()}\n${other}\n${chair}`)
      .replace(from, to)
      .replace(to.includes("3200") ? "6000,5000) (0,5000" : "", to.includes("3200") ? "6000,3200) (0,3200" : "")
      .replace(to.includes("3200") ? "(0,4000)" : "", to.includes("3200") ? "(0,2600)" : "");
    const hint = clears(src).find((d) => d.message.includes("chair is"))!.hints![0]!;
    expect(hint).not.toContain('Move "c"');
    expect(hint).toMatch(/^Free that corner of "c", whose shortest way out is \d+ mm [a-z ]+, or drop/);
  });

  it("a move it offers, pasted back, clears the corner and warns of nothing new", { timeout: 60_000 }, () => {
    const next = rng(23);
    const loud = (src: string) =>
      lint(src)
        .filter((d) => /^W_(FURN|FURNITURE|SWING|WINDOW|DOOR)/.test(d.code!))
        .map((d) => `${d.code} ${d.message}`);
    const seen = { c: 0, bed: 0, free: 0 };
    for (let i = 0; i < 120; i++) {
      const turn = next(0, 3) * 90;
      const [w, h] = turn % 180 ? [2000, 1500] : [1500, 2000];
      const [bx, by] = [next(9, 30) * 100, next(9, 22) * 100];
      // About the bed, where its corners are.
      const near = (from: number, size: number) =>
        next(0, 1) ? from + size + next(0, 7) * 100 : Math.max(200, from - next(1, 10) * 100);
      const [x, y, px, py] = [near(bx, w!), near(by, h!), near(bx, w!), near(by, h!)];
      const at = (bedAt: string, c: string) =>
        room(
          `  furniture double_bed id=bed at ${bedAt} size ${w}x${h} rotate ${turn} in r ${ALL}\n  furniture id=c chair at ${c} size 450x450 in r\n  column id=p at (${px},${py}) size 200x200`,
        );
      const src = at(`(${bx},${by})`, `(${x},${y})`);
      const [d] = lint(src).filter((q) => q.message.includes(" corner between "));
      if (!d) continue;
      const m = /^Move "(c|bed)" (\d+) mm (left|right|up|down)/.exec(d.hints![0]!);
      if (!m) {
        seen.free++;
        continue;
      }
      const n = Number(m[2]);
      const [dx, dy] = { left: [-n, 0], right: [n, 0], up: [0, -n], down: [0, n] }[m[3]!]!;
      const after =
        m[1] === "c" ? at(`(${bx},${by})`, `(${x + dx!},${y + dy!})`) : at(`(${bx + dx!},${by + dy!})`, `(${x},${y})`);
      seen[m[1] as "c" | "bed"]++;
      const was = new Set(loud(src));
      expect(loud(after), after).not.toContain(`${d.code} ${d.message}`);
      // What stood second in the corner may now be named; nothing else may.
      expect(
        loud(after).filter((q) => !was.has(q) && !q.includes(" corner between ")),
        `${src}\n${d.hints![0]}`,
      ).toEqual([]);
    }
    expect(Math.min(seen.c, seen.bed, seen.free), JSON.stringify(seen)).toBeGreaterThan(3);
  });

  // A component of its own: the bed, a chair in its corner and a name for the chair's place.
  const PART = (x: number, y: number, more = "") => `  component k() {
    furniture id=bed bed at (0,0) size 900x2000 ${ALL}
    furniture id=c chair at (${x},${y}) size 400x400${more}
  }
`;
  const offered = (src: string) => inCorner(src).map((d) => d.hints![0]!);
  const NO_MOVE = /^Free that corner of "[\w.]+", whose shortest way out is \d+ mm [a-z ]+, or drop/;

  it("a placed piece is moved by the component's own directions, nested too", () => {
    let turned = 0;
    for (const turn of [0, 90, 180, 270])
      for (const flip of ["", " mirror x", " mirror y"]) {
        const place = (x: number, y: number) =>
          bare(`${PART(x, y)}  component out() {\n    place k() as in1 at (100,0) rotate 90\n  }
  place out() as s at (9000,9000)${turn ? ` rotate ${turn}` : ""}${flip}`);
        const [hint] = offered(place(1000, 2050));
        const m = /^Move "s\.in1\.c" (\d+) mm (right|left|up|down)(.*), or drop/.exec(hint!)!;
        if (m[3] === ' in component "k"') turned++;
        const [dx, dy] = WAYS[m[2] as keyof typeof WAYS];
        expect(clears(place(1000 + dx * Number(m[1]), 2050 + dy * Number(m[1]))), hint).toEqual([]);
      }
    expect(turned).toBe(11);
  });

  it.each([
    ["placed twice", "  place k() as a at (0,0)\n  place k() as b at (9000,0) rotate 90", 2],
    ["placed twice, one mirrored", "  place k() as a at (0,0)\n  place k() as b at (9000,0) mirror x", 2],
    ["called twice", "  k()\n  place k() as b at (9000,0)", 2],
  ])("one statement, several pieces: %s", (_, places, n) => {
    const hints = offered(bare(PART(1000, 2050) + places));
    expect(hints).toHaveLength(n);
    for (const h of hints) expect(h).toMatch(NO_MOVE);
  });

  it("one statement, several pieces: in a loop, and on two storeys", () => {
    const loop = bare(
      `  furniture id=bed bed at (0,0) size 900x2000 ${ALL}\n  for i in 0..2 { furniture chair at (1000 + i*4000,2050) size 400x400 }`,
    );
    expect(offered(loop)).toEqual([expect.stringMatching(/^Move "bed" 650 mm left, away from "chair_2", or/)]);
    const storeys = (second: string) =>
      bare(`${PART(1000, 2050)}  level 0 {\n    place k() as a at (0,0)\n  }\n  level 1 {\n    ${second}\n  }`);
    expect(offered(storeys("place k() as a at (0,0)"))).toEqual([
      expect.stringMatching(NO_MOVE),
      expect.stringMatching(NO_MOVE),
    ]);
    expect(offered(storeys("furniture sofa at (0,0) size 2000x900"))[0]).toMatch(/^Move "a\.c" 650 mm right, or/);
  });

  it("a piece a `keep` measures stays where it is", () => {
    const src = (keep: string) => room(`${bed()}\n${piece("c", "chair", 3800, 2200)}\n${keep}`);
    const held = src("  keep offset c from r.top 2425");
    expect(errors(held)).toEqual([]);
    expect(offered(held)[0]).toMatch(/^Free that corner of "c", whose shortest way out is 700 mm down the page,/);
    // The move it used to offer breaks the keep.
    const broken = compile(held.replace("(3800,2200)", "(3800,2900)"), { noCache: true }).diagnostics;
    expect(broken.map((d) => d.code)).toContain("W_KEEP_VIOLATED");
    expect(compile(held, { noCache: true }).diagnostics.map((d) => d.code)).not.toContain("W_KEEP_VIOLATED");
    // A keep that measures another piece, or none, holds nothing here.
    expect(offered(src("  keep offset bed from r.top 1150"))[0]).toMatch(/^Move "c" 700 mm/);
    expect(offered(src("  keep min clear r 1000"))[0]).toMatch(/^Move "c" 700 mm/);
    // In a component's body the names are the body's own.
    const inside = (keep: string) =>
      bare(
        `${PART(1000, 2050, `\n    wall id=p partition thickness 100 { (-3000,0) (-3000,3000) }\n    keep offset ${keep}`)}  place k() as s at (0,0) rotate 90`,
      );
    expect(offered(inside("c from p 4200"))[0]).toMatch(/^Move "s.bed" 650 mm left in component "k", away from "s.c",/);
    expect(offered(inside("bed from p 3450"))[0]).toMatch(/^Move "s.c" 650 mm right in component "k", or/);
    for (const keep of ["c from p 4200", "bed from p 3450"])
      expect(compile(inside(keep), { noCache: true }).diagnostics, keep).toEqual([]);
  });

  it("the whole piece stays in its room, where no wall stands between it and the next", () => {
    const open = (at: string, x: number, into = "") =>
      bare(`  room id=a at (0,0) size 4300x3200\n  room id=b at (4300,0) size 3000x3200
  furniture id=bed double_bed at ${at} size 1500x2000 ${ALL}
  furniture id=c chair at (${x},2550) size 400x400${into}`);
    // Its centre would stay in "a"; 50 mm of it would not.
    for (const into of ["", " in a"]) {
      const [hint] = offered(open("(1700,500)", 3900, into));
      expect(hint, into).toMatch(/^Move "bed" 50 mm left, away from "c", or/);
    }
    // With room for all of it, it moves.
    expect(offered(open("(1600,500)", 3800))[0]).toMatch(/^Move "c" 50 mm right, or/);
  });

  it("rounds a fraction up, and up again to the plan's grid", () => {
    const at = (x: number, grid = "") =>
      bare(
        `${grid}  furniture id=bed bed at (0,0) size 900x2000 ${ALL}\n  furniture id=c chair at (${x},2050) size 400x400`,
      );
    const [d] = clears(at(1619.5));
    expect(d!.message).toContain("is 31 mm inside it");
    expect(d!.hints![0]).toMatch(/^Move "c" 31 mm right,/);
    expect(clears(at(1619.5 + 31))).toEqual([]);
    const [g] = clears(at(1600, "  grid 12.5\n"));
    expect(g!.hints![0]).toMatch(/^Move "c" 50 mm right,/);
    const [h] = clears(at(1612.5, "  grid 12.5\n"));
    expect(h!.message).toContain("is 38 mm inside it");
    expect(h!.hints![0]).toMatch(/^Move "c" 50 mm right,/);
    expect(clears(at(1662.5, "  grid 12.5\n"))).toEqual([]);
  });

  it("dropping the clause quiets it", () => {
    const src = room(`${bed()}\n${piece("c", "chair", 3800, 2200)}`);
    expect(clears(src.replace(" clear corners", ""))).toEqual([]);
  });

  it("a wardrobe's own front may share the floor", () => {
    const src = room(
      `${bed()}\n  furniture id=robe wardrobe at (4500,2150) size 600x1200 rotate 90 in r clear front 600`,
    );
    expect(clears(src)).toEqual([]);
    expect(shorts(src)).toEqual([0, 0]);
  });

  it("a rug is walked over", () => {
    expect(shorts(room(`${bed()}\n${piece("c", "rug", 3800, 2200)}`))).toEqual([0, 0]);
  });
});

suite("a thing the piece already names is not named again", () => {
  const single = (clear: string, at = "(150,150)") =>
    room(`  furniture id=bed bed at ${at} size 900x1900 in r ${clear}`);
  it("a single bed in the corner of the room", () => {
    expect(facts(single("clear front 750 clear right 750 clear corners")).corners).toEqual({
      right: { side: 750, front: 750, short: 0 },
    });
    expect(clears(single("clear front 750 clear right 750 clear corners"))).toEqual([]);
    const both = single(ALL);
    expect(shorts(both)).toEqual([750, 0]);
    expect(clears(both).map((d) => d.message)).toEqual([expect.stringContaining("clear at each side")]);
    // Its foot to a wall: the front says it.
    const foot = single("clear front 750 clear right 750 clear corners", "(3000,2950)");
    expect(shorts(foot)).toEqual([undefined, 750]);
    expect(clears(foot).map((d) => d.code)).toEqual(["W_FURN_CLEAR_FRONT"]);
  });

  it("does not hide what stands in the other corner, or in the same one", () => {
    const src = `${single(ALL).slice(0, -2)}${piece("c", "chair", 1100, 2100)}\n}\n`;
    expect(clears(src).map((d) => d.message)).toEqual([
      expect.stringContaining("clear at each side"),
      expect.stringContaining("the chair is 700 mm inside it"),
    ]);
    const same = room(`${bed()}\n${piece("t", "wardrobe", 3800, 300, 600, 2500)}\n${piece("c", "chair", 3800, 2850)}`);
    expect(clears(same).map((d) => d.message)).toEqual([
      expect.stringContaining("the wardrobe leaves 50 mm"),
      expect.stringContaining("the chair is 50 mm inside it"),
    ]);
  });

  it("one warning for a piece, for the worst corner", () => {
    const src = room(`${bed()}\n${piece("a", "chair", 1500, 2700)}\n${piece("c", "stool", 3800, 2300, 300, 300)}`);
    expect(shorts(src)).toEqual([200, 600]);
    expect(clears(src).map((d) => d.message)).toEqual([
      expect.stringContaining("its right clear, but the stool is 600"),
    ]);
  });
});

suite("the readers", () => {
  const TWO = room(`${bed()}\n${piece("c", "chair", 3800, 2200)}`);

  it("the drawing does not learn of it", () => {
    expect(compile(TWO, { noCache: true }).svg).toBe(compile(TWO.replace(" clear corners", ""), { noCache: true }).svg);
  });

  it("a hint for a door never offers a hanging that closes a clear corner", () => {
    // The box blocks the leaf as hung. On the other jamb the leaf stands in the bed's right-hand corner.
    const src = (corners: string) =>
      bare(`  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000
  door id=d on w at 3000 width 900 hinge left swing in
  furniture box at (2590,780) size 40x40
  furniture id=bed bed at (3900,1450) size 900x2000 rotate 180 clear front 700 clear left 600 clear right 600 ${corners}`);
    const hint = (s: string) => lint(s).find((d) => d.code === "W_SWING_OBSTRUCTED")!.hints![0]!;
    const turned = src("clear corners").replace("hinge left", "hinge right");
    expect(hint(src(""))).toContain("hinge right");
    expect(shorts(turned).some((n) => n! > 0)).toBe(true);
    expect(hint(src("clear corners"))).not.toContain("hinge right");
    // One that is short already takes nothing from the hint.
    const short = src("clear corners")
      .replace("}\n}", "}")
      .replace(/\}\n$/, "  furniture box at (3500,1000) size 200x200\n}\n");
    expect(hint(short)).toContain("hinge right");
  });

  it("the copy of the lowest storey's rows is its own", () => {
    const rows = describePlan(TWO)!.furniture;
    const copy = copyFurnitureRows(rows);
    expect(copy).toEqual(rows);
    (copy[0]!.clear as Clear).corners!.right!.short = 1;
    expect((rows[0]!.clear as Clear).corners!.right!.short).toBe(700);
  });

  it("a corner that was not reached says so, and is never given as clear", () => {
    const { ir } = resolvePlan(`plan "P" { for i in 0..400 { furniture bed at (i*3000,0) size 900x1900 ${ALL} } }`);
    const pieces = ir!.elements.filter((e) => e.kind === "furniture") as RFurniture[];
    const rows = furnitureSummaries(pieces, [], [], [], { left: 0 });
    const last = rows.at(-1)!.clear as Clear;
    expect(last.corners).toBeUndefined();
    expect(last.corners_omitted).toEqual({ reason: "plan-budget" });
    expect(copyFurnitureRows(rows).at(-1)!.clear).toEqual(last);
  });

  it("Plan JSON, both ways", () => {
    const { json } = planToJson(TWO);
    expect(json!.furniture[0]).toMatchObject({ clear_front: 750, clear_sides: 750, clear_corners: true });
    expect(json!.furniture[1]).not.toHaveProperty("clear_corners");
    const back = planJsonToArch(json);
    expect(back.diagnostics).toEqual([]);
    expect(planToJson(back.source!).json).toEqual(json);
    expect(clears(back.source!).map((d) => d.message)).toEqual(clears(TWO).map((d) => d.message));
  });

  it.each([
    [{ clear_corners: 750 }, "expected a boolean"],
    [{ clear_corners: true, clear_sides: undefined }, "needs `clear_front` and"],
    [{ clear_corners: true, clear_front: undefined }, "needs `clear_front` and"],
  ])("Plan JSON refuses %j", (change, says) => {
    const json = structuredClone(planToJson(TWO).json!);
    Object.assign(json.furniture[0]!, change);
    const [d] = planJsonToArch(JSON.parse(JSON.stringify(json))).diagnostics;
    expect(d!.message).toContain(says);
  });

  it("`fmt` prints it after the depths, once and for all", () => {
    const src = room(bed("clear corners clear sides 750 clear front 750"));
    expect(format(src)).toContain("clear front 750 clear sides 750 clear corners in r");
    expect(format(format(src))).toBe(format(src));
  });

  it("`impact` sees it come and go", () => {
    const without = TWO.replace(" clear corners", "");
    const details = (a: string, b: string) => impact(a, b).changed.map((c) => c.detail);
    expect(details(without, TWO)).toEqual(["clear corners none → yes"]);
    expect(details(TWO, without)).toEqual(["clear corners yes → none"]);
  });

  it("`transform --scale` keeps it, a name `corners` beside it too", () => {
    const src = bare(
      "  let corners = 1000\n  room id=r at (0,0) size 6000x5000\n  furniture id=bed bed at (corners,2000) size 900x1900 clear front 700 clear sides 600 clear corners in r",
    );
    const out = scaleSource(src, "0.5") as { ok: boolean; source?: string };
    expect(out).toMatchObject({ ok: true });
    expect(out.source).toContain("let corners = 500");
    expect(out.source).toContain("(corners,1000) size 900x1900 clear front 700 clear sides 600 clear corners in r");
  });

  it("may be the last words of the source", () => {
    const src = `plan "P" {\n  furniture bed at (0,0) size 900x2000 clear front 700 clear left 600 clear corners`;
    const said = compile(src, { noCache: true }).diagnostics.map((d) => d.message);
    expect(said.filter((m) => m.includes("takes no depth"))).toEqual([]);
    expect(said).not.toEqual([]); // the brace is missing still
    const typing = src.replace("corners", "");
    expect(completion(typing, typing.length).map((i) => i.label)).toEqual(["right", "corners"]);
  });

  it("the editor offers the word", () => {
    const labels = (clear: string, after = clear) => {
      const src = room(bed(clear));
      return completion(src, src.indexOf(after) + after.length).map((i) => i.label);
    };
    expect(labels("clear front 750 clear ")).toEqual(["sides", "left", "right", "corners"]);
    expect(labels("clear front 750 clear co")).toEqual(["sides", "left", "right", "corners"]);
    expect(labels("clear front 750 clear left 600 clear ")).toEqual(["right", "corners"]);
    expect(labels("clear corners clear sides 750 clear ")).toEqual(["front"]);
    expect(labels("clear front 750", "clear ")).toEqual(["front", "sides", "left", "right", "corners"]);
    // A room's `clear` and a binding are other things.
    for (const line of ["  room id=q at (0,6000) clear ", "  let clear "]) {
      const src = room(line);
      expect(completion(src, src.indexOf(line) + line.length).map((i) => i.label)).not.toContain("corners");
    }
  });

  it("keeps the word a name everywhere else", () => {
    const own = `  let corners = 400\n  component corner_of(corners) { furniture chair at (corners,corners) size 400x400 }
  furniture id=corners chair at (corners,3000) size corners x corners in r\n  place corner_of(corners) as c at (0,0)`;
    expect(errors(room(own))).toEqual([]);
    const called =
      "  component corners() { furniture chair at (300,300) size 400x400 }\n  furniture id=b bed at (900,900) size 900x1900\n  corners()";
    expect(errors(room(called))).toEqual([]);
    // On the next line it is a statement, and no part of the clause.
    for (const next of ["corners = 5", "corners()"]) {
      const head =
        next === "corners()"
          ? "  component corners() { furniture chair at (300,300) size 400x400 }"
          : "  let corners = 1";
      expect(errors(room(`${head}\n${bed()}\n  ${next}`))).toEqual([]);
    }
  });
});

suite("`clear corners allow <kind>`", () => {
  const BENCH = piece("b", "bench", 2150, 2200, 1700, 400);
  const withAllow = (allow: string, body: string, front = "") =>
    room(`${bed(`clear front 750${front} clear sides 750 clear corners${allow}`)}\n${body}`);
  const allowedIn = (src: string) => {
    const c = facts(src).corners as Record<"left" | "right", { allowed?: string[]; allowed_omitted?: number }>;
    return [c.left.allowed, c.right.allowed];
  };

  it("the bench across the foot is quiet with it at both, and named by the one that does not have it", () => {
    const both = withAllow(" allow bench", BENCH, " allow bench");
    expect(clears(both)).toEqual([]);
    expect(shorts(both)).toEqual([0, 0]);
    expect(allowedIn(both)).toEqual([["b"], ["b"]]);
    expect(inCorner(withAllow("", BENCH, " allow bench"))).toHaveLength(1);
    expect(clears(withAllow(" allow bench", BENCH)).map((d) => d.code)).toEqual(["W_FURN_CLEAR_FRONT"]);
  });

  it("the sides' own `allow` does not reach into a corner, nor the reverse", () => {
    const chair = piece("c", "chair", 3800, 2200);
    const beside = piece("c", "chair", 3800, 1000);
    expect(
      inCorner(room(`${bed("clear front 750 clear sides 750 allow chair clear corners")}\n${chair}`)),
    ).toHaveLength(1);
    expect(clears(withAllow(" allow chair", chair))).toEqual([]);
    expect(clears(withAllow(" allow chair", beside))).toHaveLength(1);
  });

  it("counts by family, a kind of the author's own too", () => {
    for (const [word, kind] of [
      ["bedside_table", "nightstand"],
      ["nightstand", "bedside_table"],
      ["my_box", "my_box"],
    ]) {
      const src = withAllow(` allow ${word}`, piece("n", kind!, 3800, 2200));
      expect(clears(src), word).toEqual([]);
      expect(allowedIn(src)).toEqual([undefined, ["n"]]);
    }
  });

  it("a wall, a column and a door still count, and so does a wardrobe behind the bench", () => {
    for (const line of [
      "  wall id=p partition thickness 100 { (4000,2400) (4000,3500) }",
      "  column id=p at (3900,2300) size 300x300",
      "  furniture id=robe wardrobe at (3900,2650) size 600x600 in r",
    ])
      expect(inCorner(withAllow(" allow bench", `${BENCH}\n${line}`, " allow bench")), line).toHaveLength(1);
    const swung = room(
      `${bed(`${ALL} allow chair`, "(3600,150)")}\n  door id=d at (6000,2900) width 900 wall w hinge left swing in`,
    );
    expect(inCorner(swung)).toHaveLength(1);
  });

  it.each([
    [" allow bench within 300", "`within` on `clear corners`"],
    [" allow wall", "cannot `allow wall`"],
    [" allow column", "cannot `allow column`"],
    [" allow door", "cannot `allow door`"],
    [" allow any", "cannot `allow any`"],
    [" allow bench allow bench", 'allows "bench" twice in `clear corners`'],
    [" allow nightstand allow bedside_table", "are the same kind"],
  ])("refuses%s", (allow, said) => {
    const src = withAllow(allow, BENCH);
    const found = errors(src);
    expect(found.map((d) => d.code)).toEqual(["E_FURN_CLEAR"]);
    expect(found[0]!.message).toContain(said);
    expect(src.slice(found[0]!.span!.start, found[0]!.span!.end)).toMatch(/^allow /);
  });

  it("lists what it let in in source order, 50 at most, and the rest by number", () => {
    const chairs = Array.from({ length: 60 }, (_, i) => piece(`c${60 - i}`, "chair", 3800 + i, 2850 - i));
    const src = withAllow(" allow chair", chairs.join("\n"));
    const { right } = facts(src).corners as unknown as { right: { allowed: string[]; allowed_omitted: number } };
    expect(right.allowed).toEqual(Array.from({ length: 50 }, (_, i) => `c${60 - i}`));
    expect(right.allowed_omitted).toBe(10);
  });

  it("every reader keeps it: `fmt`, Plan JSON, `impact`, the editor, `transform --scale`", () => {
    const src = withAllow(" allow bench allow chair", BENCH, " allow bench");
    expect(format(src)).toContain("clear corners allow bench allow chair in r");
    expect(format(format(src))).toBe(format(src));
    const { json } = planToJson(src);
    expect(json!.furniture[0]!.clear_allow).toEqual({
      front: [{ kind: "bench" }],
      corners: [{ kind: "bench" }, { kind: "chair" }],
    });
    const back = planJsonToArch(json);
    expect(back.diagnostics).toEqual([]);
    expect(compile(back.source!).svg).toBe(compile(src).svg);
    expect(planToJson(back.source!).json).toEqual(json);
    for (const [change, at] of [
      [{ clear_corners: undefined }, "corners: needs `clear_corners`"],
      [{ clear_corners: false }, "corners: needs `clear_corners`"],
      [{ clear_allow: { corners: [{ kind: "bench", within: 300 }] } }, "within: does not belong to `corners`"],
      [{ clear_allow: { corners: [{ kind: "wall" }] } }, "expected a furniture kind"],
      [{ clear_allow: { corners: "bench" } }, "expected an array"],
    ] as const) {
      const row = { ...json!.furniture[0]!, ...change };
      const { diagnostics } = planJsonToArch({ ...json!, furniture: [row, ...json!.furniture.slice(1)] } as never);
      expect(diagnostics.map((d) => d.code)).toEqual(["E_JSON_SCHEMA"]);
      expect(diagnostics[0]!.message).toContain(at);
    }
    const said = (a: string, b: string) => JSON.stringify(impact(withAllow(a, BENCH), withAllow(b, BENCH)));
    expect(said("", " allow bench")).toContain("clear corners yes → yes allow bench");
    expect(said(" allow nightstand", " allow bedside_table")).not.toContain("clear corners");
    const at = src.indexOf("allow chair") + "allow ".length;
    const offered = completion(src, at).map((i) => i.label);
    expect(offered).toContain("nightstand");
    expect(offered).not.toContain("bench");
    expect(scaleSource(src, "0.5")).toMatchObject({
      source: expect.stringContaining("clear corners allow bench allow chair"),
    });
  });
});

suite("bounded work", () => {
  it("pays for a copied `allow` list, and for each name it lists", () => {
    const { self, w } = world(bare(`  furniture id=bed bed at (0,0) size 900x2000 ${ALL} allow chair`));
    const copy = { ...self, _clear: { ...self._clear!, cornersAllow: [...self._clear!.cornersAllow!] } };
    const broke = { ...storeyAllowance(undefined), take: (n: number) => n !== 1 };
    expect(measureCorner(clearCorners(copy)[0]!, copy, { ...w, furniture: [] }, broke)).toBeNull();
  });

  it("charges before it reads, more for each thing that meets the square", () => {
    const spent = (src: string): number => {
      const { self, w } = world(src);
      let steps = 0;
      const all = storeyAllowance(undefined);
      const pairs = {
        ...all,
        take(n: number) {
          steps += n;
          return all.take(n);
        },
      };
      for (const c of clearCorners(self)) measureCorner(c, self, w, pairs);
      return steps;
    };
    const alone = `  furniture id=bed bed at (0,0) size 900x2000 ${ALL}`;
    const many = (n: number) =>
      bare(`${alone}\n  for i in 0..${n - 1} { furniture chair at (950 + i,2050) size 400x400 }`);
    const slopes = (n: number) =>
      bare(
        `${alone}\n${Array.from({ length: n }, (_, i) => `  wall partition thickness 50 { (1000,${2050 + i}) (1500,${2400 + i}) }`).join("\n")}`,
      );
    expect(spent(many(400))).toBeGreaterThan(8 * spent(many(40)));
    expect(spent(many(400))).toBeLessThanOrEqual(2 * Math.ceil((2 * 401) / 14));
    // 12 steps for a wall that slopes through the square, besides the reading.
    expect(spent(slopes(40)) - spent(slopes(20))).toBeGreaterThanOrEqual(20 * 12);
  });

  it("nothing is known once the steps are gone", () => {
    const { self, w } = world(bare(`  furniture id=bed bed at (0,0) size 900x2000 ${ALL}`));
    const gone = storeyAllowance({ left: 0 });
    gone.take(1);
    expect(measureCorner(clearCorners(self)[0]!, self, w, gone)).toBeNull();
  });
});

/**
 * Measured with this digest body and these rows against the `src/` before the words (7cfe4ae5, by `git archive`). A digest
 * that moves is a finding to explain before it is one to measure again.
 */
const BASELINE: [digest: string, row: string][] = WHOLE.digestFirst([
  "examples/accessible.arch",
  "examples/furnished-flat.arch",
  "examples/two-bed.arch",
  "test/fixtures/wall-closure/annex-garage.arch",
  ["a chair in the square, which nothing asks for", "8699220d2a16e30fd81c3cd61a2290d699ebb8c677873d89c9407cea17508092"],
  ["each zone short, with what it allows", "bd1726d4c138aeacb115304e90221b9c546171feb873716648ac647208428520"],
  ["a door hint that minds a zone", "e09ca43781be3f3108faa6412df77fd9b4647f03b293e4cdf9b875d49b780f94"],
  ["a binding, an id and a parameter", "161700afacc4837def654b4a9588b3c0eb650213262748e377c295fc59f5dea4"],
  ["a component called on the next line", "35bc0b8ac0ca65e60475ab4268eecd977b5395be57908ce3e95892b9b952abac"],
]);

suite("a plan without the words: the byte-identity law", () => {
  it.each(BASELINE)(
    "%s %s",
    (digest, row) => {
      const inline = CLEAR_CORNERS_PLANS[row];
      const src = inline ?? readFileSync(row, "utf8");
      expect(src).not.toContain("clear corners");
      const world = inline === undefined ? { world: makeNodeWorld(dirname(row)) } : {};
      expect(allStoreysDigestWithDiagnostics({ compile, describe: describePlan, lint }, src, world)).toBe(digest);
    },
    30_000,
  );

  it("pins every inline row, and each compiles", () => {
    const rows = new Set(BASELINE.map(([, row]) => row));
    for (const [name, src] of Object.entries(CLEAR_CORNERS_PLANS)) {
      expect(rows.has(name), name).toBe(true);
      expect(errors(src), name).toEqual([]);
    }
  });
});
