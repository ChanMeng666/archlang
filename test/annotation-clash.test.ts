/**
 * Card RM9.713: dimension numbers, wall-thickness figures and opening tags are not printed over one
 * another. Everything is measured on the boxes the sheet draws, with this file's own boxes and its own
 * separating-axis test, never with the ones `src/annotation-settle.ts` places by.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, lint } from "../src/index.js";

type P = { x: number; y: number };
interface Mark {
  what: "number" | "tag" | "name" | "wall";
  text: string;
  ring: P[];
}

/** The rectangle the glyphs of a text draw in: digits 0.56 em wide and 0.71 em tall, CJK a full em. */
function textRing(p: { at: P; value: string; size: number; rotate?: number }): P[] {
  const w = [...p.value].reduce((n, c) => n + (c > "⺀" ? 1 : c === " " || c === "." ? 0.25 : 0.56), 0) * p.size;
  const a = ((p.rotate ?? 0) * Math.PI) / 180;
  const corner = (u: number, v: number): P => ({
    x: p.at.x + u * Math.cos(a) - v * Math.sin(a),
    y: p.at.y + u * Math.sin(a) + v * Math.cos(a),
  });
  const h = 0.355 * p.size;
  return [corner(-w / 2, -h), corner(w / 2, -h), corner(w / 2, h), corner(-w / 2, h)];
}

/** How deep two convex rings overlap, in mm: the least push that parts them (0 when they are apart). */
function depth(a: P[], b: P[]): number {
  let least = Infinity;
  for (const ring of [a, b])
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]!;
      const q = ring[(i + 1) % ring.length]!;
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      const n = { x: (q.y - p.y) / len, y: (p.x - q.x) / len };
      const on = (r: P[]) => r.map((v) => v.x * n.x + v.y * n.y);
      const [s, t] = [on(a), on(b)];
      least = Math.min(least, Math.min(Math.max(...s), Math.max(...t)) - Math.max(Math.min(...s), Math.min(...t)));
    }
  return Math.max(0, least);
}

/** Axis-parallel wall bodies, read back from the source's own `wall` statements. */
type Wall = [P, P, number];
const wallRing = ([a, b, th]: Wall): P[] => {
  const h = th / 2;
  const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  const [dx, dy] = y0 === y1 ? [0, h] : [h, 0];
  return [
    { x: x0 - dx, y: y0 - dy },
    { x: x1 + dx, y: y0 - dy },
    { x: x1 + dx, y: y1 + dy },
    { x: x0 - dx, y: y1 + dy },
  ];
};

function marks(src: string): Mark[] {
  const { scene, diagnostics } = compile(src);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const out: Mark[] = [];
  const nodes = scene!.nodes;
  nodes.forEach((n, i) => {
    if (n.prim.t !== "text") return;
    const { value } = n.prim;
    if (n.layer === "dims") out.push({ what: "number", text: value, ring: textRing(n.prim) });
    if (n.layer === "labels") out.push({ what: "name", text: value, ring: textRing(n.prim) });
    if (n.layer === "annotations" && /^[DW]\d\d/.test(value)) {
      const f = nodes[i - 1]!.prim;
      if (f.t === "polygon") out.push({ what: "tag", text: value, ring: [...f.pts] });
      if (f.t === "circle") {
        const turn = (k: number) => ({
          x: f.center.x + f.r * Math.cos((k * Math.PI) / 16),
          y: f.center.y + f.r * Math.sin((k * Math.PI) / 16),
        });
        out.push({ what: "tag", text: value, ring: Array.from({ length: 32 }, (_, k) => turn(k)) });
      }
    }
  });
  return out;
}

/** Every pair of this storey printed over each other, and every number on a wall. */
function covered(src: string, walls: Wall[] = []): string[] {
  const all = marks(src);
  const bodies = walls.map((w): Mark => ({ what: "wall", text: "wall", ring: wallRing(w) }));
  const out: string[] = [];
  all.forEach((a, i) => {
    for (const b of [...all.slice(i + 1), ...(a.what === "number" ? bodies : [])])
      if (!(a.what === "name" && b.what === "name") && depth(a.ring, b.ring) > 1) out.push(`${a.text} | ${b.text}`);
  });
  return out;
}

const overlaps = (src: string) => lint(src).filter((d) => d.code === "W_ANNOTATION_OVERLAP");

/** A point map: the frames a figure is drawn in. */
type Frame = (x: number, y: number) => [number, number];
const FRAMES: Record<string, Frame> = {
  "as written": (x, y) => [x, y],
  moved: (x, y) => [x + 12_345, y - 6_789],
  "mirrored in x": (x, y) => [-x, y],
  "mirrored in y": (x, y) => [x, -y],
  "turned a quarter": (x, y) => [-y, x],
  "turned and mirrored": (x, y) => [y, x],
};
const pt = ([x, y]: [number, number]) => `(${x},${y})`;

interface Figure {
  head: string;
  /** Points, thickness and category of each wall. */
  walls: [[number, number][], number, string, string][];
  rest: (f: Frame) => string[];
}

const plan = (fig: Figure, f: Frame, backwards = false, rest = fig.rest(f)): string =>
  [
    'plan "A" {',
    `  ${fig.head}`,
    ...fig.walls.map(([pts, th, category, id]) => {
      const p = pts.map(([x, y]) => pt(f(x, y)));
      return `  wall id=${id} ${category} thickness ${th} { ${(backwards ? p.reverse() : p).join(" ")} }`;
    }),
    ...rest.map((l) => `  ${l}`),
    "}",
  ].join("\n");

const bodies = (fig: Figure, f: Frame): Wall[] =>
  fig.walls.flatMap(([pts, th]) =>
    pts.slice(1).map((q, i): Wall => {
      const [a, b] = [f(...pts[i]!), f(...q)];
      return [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }, th];
    }),
  );

const WINDOWS = [600, 1000, 1400, 1800, 2200];
const windowAt = (f: Frame, x: number) => `window at ${pt(f(x, 0))} width 200 wall w`;
const row: [[number, number][], number, string, string][] = [
  [
    [
      [0, 0],
      [3000, 0],
    ],
    200,
    "exterior",
    "w",
  ],
];
const box = (w: number, h: number): [[number, number][], number, string, string][] => [
  [
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
      [0, 0],
    ],
    200,
    "exterior",
    "w",
  ],
];

const FIGURES: Record<string, Figure> = {
  "a door's tag over a chain number (F01)": {
    head: "paper A4 scale 1:100\n  schedule openings sizes\n  dims auto all",
    walls: box(3200, 4100),
    rest: (f) => [`door at ${pt(f(1600, 0))} width 900 wall w`],
  },
  "a window's tag over a room's name (F01)": {
    head: "paper A4 scale 1:200\n  schedule openings sizes",
    walls: box(5000, 3300),
    rest: (f) => {
      const [a, b] = [f(0, 0), f(5000, 3300)];
      const [x, y] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
      const size = `${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
      return [
        `room id=r at ${pt([x, y])} size ${size} label "休息室"`,
        `door at ${pt(f(2500, 0))} width 900 wall w`,
        `window at ${pt(f(5000, 1650))} width 1200 wall w`,
      ];
    },
  },
  "tags over one another (F01)": {
    head: "paper A4 scale 1:200\n  schedule openings sizes",
    walls: row,
    rest: (f) => WINDOWS.map((x) => windowAt(f, x)),
  },
  "chain numbers two apart (F02)": {
    head: "paper A4 scale 1:200\n  dims auto all",
    walls: row,
    rest: (f) => [windowAt(f, 600), windowAt(f, 1000)],
  },
  "a thickness figure on the next wall (F03)": {
    head: "paper A4 scale 1:100\n  dims auto all",
    walls: [
      [
        [
          [0, 0],
          [4000, 0],
        ],
        200,
        "exterior",
        "w",
      ],
      [
        [
          [0, 300],
          [4000, 300],
        ],
        100,
        "partition",
        "q",
      ],
    ],
    rest: () => [],
  },
};

/** The three figures of the report as it wrote them. */
const REPORTED: Record<string, [string, Wall[]]> = {
  F01a: [
    `plan "A" {\n paper A4 scale 1:100\n schedule openings sizes\n dims auto all\n room id=r at (0,0) size 3200x4100\n walls from rooms exterior 200 partition 100\n door on r.top at center width 900\n}`,
    [],
  ],
  F01b: [
    `plan "A" {\n paper A4 scale 1:200\n schedule openings sizes\n room id=r at (0,0) size 5000x3300 label "休息室"\n walls from rooms exterior 200 partition 100\n door on r.top at center width 900\n window on r.right at center width 1200\n}`,
    [],
  ],
  F01c: [
    `plan "A" {\n paper A4 scale 1:200\n schedule openings sizes\n wall id=w exterior thickness 200 { (0,0) (3000,0) }\n${WINDOWS.map((x) => ` window on w at ${x} width 200`).join("\n")}\n}`,
    [],
  ],
  F02: [
    `plan "A" {\n paper A4 scale 1:200\n dims auto all\n wall id=w exterior thickness 200 { (0,0) (3000,0) }\n window on w at 600 width 200\n window on w at 1000 width 200\n}`,
    [],
  ],
  F03: [
    `plan "A" {\n paper A4 scale 1:100\n dims auto all\n wall exterior thickness 200 { (0,0) (4000,0) }\n wall partition thickness 100 { (0,300) (4000,300) }\n}`,
    [
      [{ x: 0, y: 0 }, { x: 4000, y: 0 }, 200],
      [{ x: 0, y: 300 }, { x: 4000, y: 300 }, 100],
    ],
  ],
};

describe("numbers and tags are not printed over one another (RM9.713)", () => {
  it.each(Object.entries(REPORTED))(
    "the report's figure %s is drawn clear, and nothing is reported",
    (_, [src, walls]) => {
      expect(covered(src, walls)).toEqual([]);
      expect(overlaps(src)).toEqual([]);
    },
  );

  describe.each(Object.entries(FIGURES))("%s", (_, fig) => {
    it.each(Object.entries(FRAMES))("is clear %s, whichever way its walls are written", (_, f) => {
      for (const backwards of [false, true]) {
        const src = plan(fig, f, backwards);
        expect(covered(src, bodies(fig, f)), src).toEqual([]);
        expect(overlaps(src), src).toEqual([]);
      }
    });
  });

  it("sets the tags out alike whatever order the windows are written in", () => {
    const fig = FIGURES["tags over one another (F01)"]!;
    const f = FRAMES["as written"]!;
    const lines = fig.rest(f);
    const inOrder = (order: number[]) =>
      plan(
        fig,
        f,
        false,
        order.map((i) => lines[i]!),
      );
    const orders = ["01234", "43210", "20413", "13042"].map((o) => [...o].map(Number));
    const seen = orders.map((order) => {
      const all = marks(inOrder(order)).filter((m) => m.what === "tag");
      return all
        .map((m) => m.ring.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" "))
        .sort()
        .join("\n");
    });
    expect(new Set(seen).size).toBe(1);
    expect(covered(inOrder(orders[0]!))).toEqual([]);
    // In this order the first places already clear one another, so nothing moves and nothing is over.
    expect(covered(inOrder([3, 4, 0, 1, 2]))).toEqual([]);
  });

  it("a moved plan is the same drawing, moved", () => {
    const [dx, dy] = FRAMES.moved!(0, 0);
    for (const fig of Object.values(FIGURES)) {
      const at = (f: Frame, x: number, y: number) =>
        marks(plan(fig, f)).map((m) => [
          m.text,
          ...m.ring.map((p) => `${(p.x - x).toFixed(1)},${(p.y - y).toFixed(1)}`),
        ]);
      expect(at(FRAMES.moved!, dx, dy)).toEqual(at(FRAMES["as written"]!, 0, 0));
    }
  });

  /** Walls too short for what must be written along them. */
  const bays = (n: number, pitch: number, head: string): Figure => ({
    head: `paper A4 scale 1:500\n  ${head}`,
    walls: [
      [
        [
          [0, 0],
          [(n + 1) * pitch, 0],
        ],
        200,
        "exterior",
        "w",
      ],
    ],
    rest: (f) =>
      Array.from({ length: n }, (_, i) => `window at ${pt(f((i + 1) * pitch, 0))} width ${pitch / 2} wall w`),
  });
  const short = (th: number, y: number, id: string): Figure["walls"][number] => [
    [
      [0, y],
      [1500, y],
    ],
    th,
    y === 0 ? "exterior" : "partition",
    id,
  ];
  const FULL: Record<string, { fig: Figure; says: RegExp; fix: string; to: [string, string] }> = {
    "chain numbers": {
      fig: bays(14, 300, "dims auto all"),
      says: /^The dimension figures .* \(mm\) are printed over one another: /,
      fix: "Write `dims auto overall`",
      to: ["dims auto all", "dims auto overall"],
    },
    "a thickness figure": {
      fig: {
        head: "paper A4 scale 1:500\n  dims auto all",
        walls: [short(200, 0, "w"), short(100, 300, "q"), short(120, -300, "s")],
        rest: () => [],
      },
      says: /^The wall-thickness figure 1[02]0 mm is printed over the wall-thickness figure /,
      fix: "Write `dims auto rooms`",
      to: ["dims auto all", "dims auto rooms"],
    },
    "opening tags": {
      fig: bays(34, 150, "schedule openings sizes"),
      says: /^The tags W\d\d 7\.5, .* and \d+ more are printed over one another: /,
      fix: "Leave `schedule openings` out",
      to: ["schedule openings sizes", ""],
    },
  };
  describe.each(Object.entries(FULL))("with no clear place, %s", (_, { fig, says, fix, to }) => {
    it("are reported, and the fix the hint offers clears the report, in every frame", { timeout: 60_000 }, () => {
      for (const f of [FRAMES["as written"]!, FRAMES["turned a quarter"]!, FRAMES["mirrored in x"]!])
        for (const backwards of [false, true]) {
          const src = plan(fig, f, backwards);
          expect(covered(src, bodies(fig, f)).length).toBeGreaterThan(0);
          const found = overlaps(src).filter((d) => says.test(d.message));
          expect(found.length, src).toBeGreaterThan(0);
          for (const d of found) {
            expect(d.hints![0]!.startsWith(fix), d.hints![0]).toBe(true);
            // The search is bounded, so the report never claims that no clear place exists.
            expect(d.message).toContain("search ended without a clear place for");
          }
          expect(overlaps(src.replace(...to)), src.replace(...to)).toEqual([]);
        }
    });
  });

  it("over a written `dim`, the hint names that `dim`, and both ways it offers clear the report", () => {
    const walls = " wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }";
    const crossing = " dim (3250,-1900)->(300,700) offset 2800\n dim (-1400,3850)->(-2200,3400) offset 850";
    const more =
      " dim (6300,350)->(5400,3600) offset -1150\n dim (-1450,250)->(-350,3150) offset 1450\n" +
      " dim (4800,4050)->(5000,2550) offset -2450\n dim (6500,5800)->(-1350,-2500) offset -1600";
    const src = `plan "A" {\n paper A3 scale 1:200\n dims auto walls\n${walls}\n${crossing}\n${more}\n}`;
    const figures = (text: string) => overlaps(text).filter((d) => d.message.startsWith("The dimension figures"));
    expect(figures(src).length).toBeGreaterThan(0);
    for (const d of figures(src))
      expect(d.hints![0]).toMatch(/^Leave `dims auto` out, or move the `dim` written there/);
    expect(figures(src.replace(" dims auto walls\n", ""))).toEqual([]);
    expect(figures(src.replace(crossing, "").replace(more, ""))).toEqual([]);
  });

  it("a chain number never leaves its own line for the far side of a wall", () => {
    // The written `dim`s take the chain's own row, and inside the shell there is clear floor.
    const src = `plan "A" {
  dims auto all
  wall id=shell exterior thickness 200 { (0,0) (7000,0) (7000,6000) (0,6000) close }
  window at (2000,0) width 1500 wall shell
  window at (5500,0) width 1200 wall shell
  dim (4000,-100)->(0,-100) offset 250 text "4500"
  dim (7000,-100)->(4000,-100) offset 250 text "3000"
}`;
    const spans = marks(src).filter((m) => m.text === "1500" || m.text === "1200");
    expect(spans.length).toBeGreaterThan(0);
    const inside = spans.filter((m) => m.ring.every((p) => p.y > 0 && p.y < 6000 && p.x > 0 && p.x < 7000));
    expect(inside).toEqual([]);
  });

  /** The dimensions a storey draws: each one's number, where it is written, and the line it belongs to. */
  const dimensions = (src: string) => {
    const nodes = compile(src).scene!.nodes;
    return nodes.flatMap((n, i) => {
      if (n.layer !== "dims" || n.prim.t !== "text") return [];
      const line = nodes[i - 3]!.prim;
      return line.t === "line" ? [{ text: n.prim.value, at: n.prim.at, line, ring: textRing(n.prim) }] : [];
    });
  };
  const toSegment = (p: P, a: P, b: P): number => {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  };

  const roomed: Figure = {
    ...FIGURES["chain numbers two apart (F02)"]!,
    rest: (f) => {
      const [a, b] = [f(0, 0), f(3000, 3000)];
      const at = pt([Math.min(a[0], b[0]), Math.min(a[1], b[1])]);
      return [`room id=r at ${at} size 3000x3000`, windowAt(f, 600), windowAt(f, 1000)];
    },
  };

  it.each([
    ["F02", FIGURES["chain numbers two apart (F02)"]!],
    ["F02 with a room, which draws a second chain", roomed],
    ["a chain with no room for its numbers", bays(14, 300, "dims auto all")],
  ])("a chain number stands nearer its own line than any other along it: %s", (_, fig) => {
    for (const f of Object.values(FRAMES))
      for (const backwards of [false, true]) {
        const src = plan(fig, f, backwards);
        const all = dimensions(src);
        for (const { text, at, line } of all) {
          // A thickness figure stands past the end of its line, not beside it.
          const own = toSegment(at, line.a, line.b);
          const level = Math.abs(line.a.x - line.b.x) > Math.abs(line.a.y - line.b.y);
          const across = (p: P) => (level ? p.y : p.x);
          if (Math.abs(across(at) - across(line.a)) < 1) continue;
          for (const o of all) {
            if (Math.abs(across(o.line.a) - across(o.line.b)) > 1) continue;
            if (Math.abs(across(o.line.a) - across(line.a)) < 1) continue;
            expect(toSegment(at, o.line.a, o.line.b), `${text} in ${src}`).toBeGreaterThan(own);
          }
        }
      }
  });

  it("a thickness figure does not move along a facade chain's line: the chain's number under it moves", () => {
    // A 100 mm lining 300 mm inside the shell takes the floor side, and every facade carries a chain.
    const src = `plan "A" {
  paper A3 scale 1:100
  dims auto all
  wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  wall id=q partition thickness 100 { (300,300) (4700,300) (4700,3700) (300,3700) close }
  window at (2500,0) width 900 wall w
  window at (2500,4000) width 900 wall w
  window at (0,2000) width 900 wall w
  window at (5000,2000) width 900 wall w
}`;
    const all = dimensions(src);
    // Where the drawing first writes it, over the 2150 of the chain.
    expect(all.find((d) => d.text === "200")!.at).toEqual({ x: 1200, y: -457.5 });
    const under = all.find((d) => d.text === "2150" && d.line.a.y < 0 && d.line.a.y === d.line.b.y && d.at.x < 2500)!;
    expect(under.at).not.toEqual({ x: 1025, y: -575 });
    expect(covered(src)).toEqual([]);
  });

  it("a thickness figure goes to the nearest wall of its thickness, whichever way they run or are written", () => {
    type Run = Figure["walls"][number];
    const run = (x0: number, x1: number, y: number, th: number, id: string): Run => [
      [
        [x0, y],
        [x1, y],
      ],
      th,
      "partition",
      id,
    ];
    const shell: Run = [box(18_000, 10_000)[0]![0], 300, "exterior", "w"];
    // The longest 200 mm wall, `c`, is lined on both sides; `b` is the next along, and `a` the one after.
    const [a, b, c] = [
      run(1000, 4000, 5000, 200, "a"),
      run(5000, 8000, 5000, 200, "b"),
      run(9000, 16_000, 5000, 200, "c"),
    ];
    const lining = [run(9000, 16_000, 5300, 100, "l"), run(9000, 16_000, 4700, 100, "m")];
    for (const f of Object.values(FRAMES))
      for (const order of [
        [a, b, c],
        [c, b, a],
        [b, a, c],
      ])
        for (const backwards of [false, true]) {
          const fig: Figure = {
            head: "paper A1 scale 1:100\n  dims auto all",
            walls: [shell, ...order, ...lining],
            rest: () => [],
          };
          const src = plan(fig, f, backwards);
          const at = dimensions(src).find((d) => d.text === "200")!.at;
          const gap = (w: Run) => {
            const [p, q] = [f(...w[0][0]!), f(...w[0][1]!)];
            return toSegment(at, { x: p[0], y: p[1] }, { x: q[0], y: q[1] });
          };
          expect(gap(b), src).toBeLessThan(600);
          expect(covered(src, bodies(fig, f)), src).toEqual([]);
        }
  });

  /** A line with a pen's width, 10 mm: one with none has no depth to measure. */
  const strip = (a: P, b: P): P[] => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const [x, y] = [(-5 * (b.y - a.y)) / len, (5 * (b.x - a.x)) / len];
    return [
      { x: a.x + x, y: a.y + y },
      { x: b.x + x, y: b.y + y },
      { x: b.x - x, y: b.y - y },
      { x: a.x - x, y: a.y - y },
    ];
  };
  /** Every number and tag that stands on a line of the dimension that prints `of`, but its own. */
  const struck = (src: string, of: string): string[] => {
    const nodes = compile(src).scene!.nodes;
    const printed = (i: number): string | undefined => {
      const { layer, prim } = nodes[i]!;
      return layer === "dims" && prim.t === "text" ? prim.value : undefined;
    };
    const lines = nodes.flatMap((n, i) => {
      if (n.layer !== "dims" || n.prim.t !== "line") return [];
      let text = i;
      while (nodes[text]!.prim.t === "line") text++;
      return printed(text) === of ? [{ text, ring: strip(n.prim.a, n.prim.b) }] : [];
    });
    expect(lines.length).toBeGreaterThan(0);
    return nodes.flatMap((n, i) => {
      if (n.prim.t !== "text") return [];
      const frame = nodes[i - 1]?.prim;
      const tag = n.layer === "annotations" && frame?.t === "polygon" ? [...frame.pts] : undefined;
      const ring = tag ?? (n.layer === "dims" ? textRing(n.prim) : undefined);
      const { value } = n.prim;
      return ring && lines.some((l) => l.text !== i && depth(ring, l.ring) > 1) ? [value] : [];
    });
  };

  it("a chain number does not move onto the line of a written `dim` that crosses its row", () => {
    // The overall 4000 and the span's 2200 meet on the one row; slid along it, the 2200 met the upright line.
    const src = `plan "A" {
  paper A4 scale 1:200
  dims auto all
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  dim (600,-1200)->(600,-200) offset 0 text "77"
  window at (2400,0) width 400 wall w
}`;
    expect(dimensions(src).map((d) => d.text)).toContain("2200");
    expect(struck(src, "77")).toEqual([]);
    expect(covered(src)).toEqual([]);
  });

  it("what moves after a thickness figure keeps off the line and ticks where they now are", () => {
    // The 100 moves along its wall, off W01's first place; W01 is set down after it.
    const src = `plan "A" {
  paper A3 scale 1:50
  dims auto all
  schedule openings sizes
  wall id=w exterior thickness 200 { (0,0) (2600,0) }
  wall id=q partition thickness 100 { (400,400) (2100,400) }
  window at (900,0) width 700 wall w
  door at (1400,0) width 800 wall w
}`;
    expect(struck(src, "100")).toEqual([]);
    expect(covered(src)).toEqual([]);
  });

  it.each(["100 / 3", "1000 / 3", "2000 / 7"])("a figure finds its wall when its thickness has no end: %s", (th) => {
    // The written number stands where the figure is first written; only along its own wall is there another place.
    for (const f of Object.values(FRAMES)) {
      const at = (x: number, y: number) => pt(f(x, y));
      const src = `plan "A" {
  paper A3 scale 1:100
  dims auto all
  wall id=w exterior thickness ${th} { ${at(0, 0)} ${at(6000, 0)} }
  dim ${at(2000, -900)}->${at(4000, -900)} offset 0 text "88"
  dim ${at(2000, 900)}->${at(4000, 900)} offset 0 text "88"
}`;
      expect(covered(src), src).toEqual([]);
      expect(overlaps(src), src).toEqual([]);
      expect(struck(src, "88"), src).toEqual([]);
    }
  });

  it("a moved tag stands nearest its own opening", () => {
    const width = 200;
    // Along x the tags are wider than the windows are apart, so every set is laid out again.
    const along = ["as written", "moved", "mirrored in x", "mirrored in y"].map((k) => FRAMES[k]!);
    for (const xs of [WINDOWS, [600, 900, 1200, 1500], [400, 700, 1300, 1600, 1900, 2400]])
      for (const f of along) {
        const fig: Figure = { ...FIGURES["tags over one another (F01)"]!, rest: (g) => xs.map((x) => windowAt(g, x)) };
        const src = plan(fig, f);
        const tags = marks(src).filter((m) => m.what === "tag");
        expect(tags.length).toBe(xs.length);
        const jambs = xs.map((x) => [f(x - width / 2, 0), f(x + width / 2, 0)].map(([x, y]) => ({ x, y })) as [P, P]);
        tags.forEach((t, i) => {
          const mid = { x: (t.ring[0]!.x + t.ring[2]!.x) / 2, y: (t.ring[0]!.y + t.ring[2]!.y) / 2 };
          const far = jambs.map(([p, q]) => toSegment(mid, p, q));
          expect(far[i]!, `${t.text} in ${src}`).toBeLessThanOrEqual(Math.min(...far) + 0.01);
        });
      }
  });

  it("a tag with nowhere else to go stands by a door, never nearer another window", () => {
    // The window's tag is over the 1600 of the chain, and a wide door stands on either side.
    const world = makeNodeWorld("examples/showcase");
    const src = readFileSync("examples/showcase/drafting-sheets.arch", "utf8");
    const end = src.lastIndexOf("}");
    const sized = `${src.slice(0, end)}\n  schedule openings sizes\n${src.slice(end)}`;
    expect(lint(sized, { world }).filter((d) => d.code === "W_ANNOTATION_OVERLAP")).toEqual([]);
    const tag = compile(sized, { world }).scene!.nodes.find((n) => n.prim.t === "text" && n.prim.value === "W09 160")!;
    const { at } = tag.prim as { at: P };
    // Its own window and the two nearest it, read off the walls they stand in.
    const own = toSegment(at, { x: 9500, y: 7800 }, { x: 11_100, y: 7800 });
    expect(toSegment(at, { x: 6900, y: 7800 }, { x: 8100, y: 7800 })).toBeGreaterThan(own);
    expect(toSegment(at, { x: 14_200, y: 6450 }, { x: 14_200, y: 7350 })).toBeGreaterThan(own);
  });

  it("a written `dim` in a chain number's very place stays, and the chain number moves", () => {
    const auto = `plan "A" {
  paper A4 scale 1:100
  dims auto all
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  window id=v on w at 2000 width 1000
}`;
    for (const d of dimensions(auto).filter((d) => d.text === "1000")) {
      const below = d.at.y > 0;
      const offset = Math.abs(d.line.a.y) - 100;
      const written = below
        ? `dim (1500,100)->(2500,100) offset ${offset}`
        : `dim (2500,-100)->(1500,-100) offset ${offset}`;
      const both = auto.replace(/\}$/, `  ${written}\n}`);
      const alone = dimensions(both.replace("  dims auto all\n", ""));
      expect(alone.map((a) => a.at)).toEqual([d.at]);
      const all = dimensions(both);
      // The author's is drawn first.
      expect(all[0]!.at).toEqual(d.at);
      expect(all.filter((o) => o.text === "1000" && Math.hypot(o.at.x - d.at.x, o.at.y - d.at.y) < 1)).toHaveLength(1);
      expect(covered(both)).toEqual([]);
    }
  });
});
