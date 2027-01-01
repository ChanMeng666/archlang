/**
 * Card RM9.713: dimension numbers, wall-thickness figures and opening tags are not printed over one
 * another. Everything is measured on the boxes the sheet draws, with this file's own boxes and its own
 * separating-axis test, never with the ones `src/annotation-settle.ts` places by.
 */
import { describe, expect, it } from "vitest";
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
          for (const d of found) expect(d.hints![0]!.startsWith(fix), d.hints![0]).toBe(true);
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
});
