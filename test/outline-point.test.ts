/** An outline's own point, and the room an L-shaped piece belongs to, turn with the plan (RM9.1055). */
import { expect, it } from "vitest";
import { MATRICES } from "../src/algebra/d4.js";
import type { Point } from "../src/ast.js";
import { outlinePoint } from "../src/geometry/outline-point.js";
import { effectiveVertices, pointInPolygon, polygonCentroid, polygonLabelPoint } from "../src/geometry/polygon.js";
import { compile, describe as describePlan, lint } from "../src/index.js";

const TURNS = [
  "",
  "rotate 90",
  "rotate 180",
  "rotate 270",
  "mirror x",
  "mirror y",
  "rotate 90 mirror x",
  "rotate 90 mirror y",
];
const pts = (r: number[][]): Point[] => r.map(([x, y]) => ({ x: x!, y: y! }));
const write = (r: readonly Point[]): string => r.map((p) => `(${p.x},${p.y})`).join(" ");

/** Every way to write the same outline: eight turns, each from two starts and in both directions. */
function* spellings(ring: readonly Point[]): Generator<{ ring: Point[]; back: (p: Point) => Point }> {
  const [ox, oy] = [1234.567, -890.123];
  for (const [a, b, c, d] of MATRICES) {
    const turned = ring.map((p) => ({ x: a * p.x + b * p.y + ox, y: c * p.x + d * p.y + oy }));
    const back = (p: Point) => ({ x: a * (p.x - ox) + c * (p.y - oy), y: b * (p.x - ox) + d * (p.y - oy) });
    const later = [...turned.slice(2), ...turned.slice(0, 2)];
    for (const r of [turned, later, [...turned].reverse(), [...later].reverse()]) yield { ring: r, back };
  }
}

function expectOnePoint(ring: readonly Point[]): Point {
  const at = outlinePoint(ring);
  expect(pointInPolygon(at.x, at.y, ring)).toBe(true);
  for (const s of spellings(ring)) {
    const p = s.back(outlinePoint(s.ring));
    expect(Math.hypot(p.x - at.x, p.y - at.y), write(s.ring)).toBeLessThan(1e-4);
  }
  return at;
}

const L = (w: number, h: number, t: number, u = t): Point[] =>
  pts([
    [0, 0],
    [w, 0],
    [w, t],
    [u, t],
    [u, h],
    [0, h],
  ]);
const U = (w: number, h: number, base: number, left: number, right = left): Point[] =>
  pts([
    [0, 0],
    [left, 0],
    [left, h - base],
    [w - right, h - base],
    [w - right, 0],
    [w, 0],
    [w, h],
    [0, h],
  ]);

it("carries the point through the eight turns, whatever corner the outline starts from", () => {
  let tied = 0;
  let offFloor = 0;
  for (const w of [1500, 2000, 2003])
    for (const h of [1200, 2000, 3100])
      for (const t of [150, 250, 333.3, 600])
        for (const ring of [L(w, h, t), L(w, h, t, t + 70), U(w, h, t, 250), U(w, h, t, 250, 320)]) {
          expectOnePoint(ring);
          const c = polygonCentroid(ring);
          if (pointInPolygon(c.x, c.y, ring)) continue;
          offFloor++;
          const old = polygonLabelPoint(ring);
          // The control: page order really does decide these.
          if (
            [...spellings(ring)].some((s) => {
              const p = s.back(polygonLabelPoint(s.ring));
              return Math.hypot(p.x - old.x, p.y - old.y) > 1;
            })
          )
            tied++;
        }
  expect(offFloor).toBeGreaterThan(60);
  expect(tied).toBeGreaterThan(40);
}, 30_000);

it("takes the mirror line of an outline that neither arm of which the shape can prefer", () => {
  expect(expectOnePoint(L(2000, 2000, 300))).toEqual({ x: 150, y: 150 });
  expect(expectOnePoint(U(2400, 1500, 200, 400))).toEqual({ x: 1200, y: 1400 });
  // A chevron, whose mirror line runs through two corners.
  expect(
    expectOnePoint(
      pts([
        [0, 0],
        [1000, 1600],
        [2000, 0],
        [1000, 2000],
      ]),
    ),
  ).toEqual({ x: 1000, y: 1800 });
});

it("keeps the centroid where the outline holds it", () => {
  const ring = pts([
    [0, 0],
    [3000, 0],
    [3000, 1500],
    [1200, 1500],
    [1200, 1800],
    [0, 1800],
  ]);
  const c = polygonCentroid(ring);
  const at = expectOnePoint(ring);
  expect(Math.hypot(at.x - c.x, at.y - c.y)).toBeLessThan(1e-5);
});

const plan = (piece: string, turn: string, more = ""): string => `plan "L" {
  component c() {
    room id=a at (0,0) size 4000x4000 uses kitchen label "A"
    room id=b at (4000,0) size 4000x4000 uses dining label "B"
    furniture counter id=f polygon ${piece} ${more}
  }
  place c() as k at (0,0) ${turn}
}`;
/** Which rooms lint says lack what defines them: the exit that reads the piece's room. */
const lacking = (src: string): string[] => {
  expect(compile(src).errors).toEqual([]);
  return lint(src)
    .filter((d) => d.code === "W_ROOM_MISSING_DEFINING" || d.code === "W_ROOM_NO_FIXTURE")
    .map((d) => `${d.code} ${/"([^"]*)"/.exec(d.message)?.[1]}`)
    .sort();
};

it("counts an L-shaped counter across a room line in one room in all eight positions", () => {
  const hunt = pts([
    [3800, 1000],
    [5800, 1000],
    [5800, 1250],
    [4050, 1250],
    [4050, 2200],
    [3800, 2200],
  ]);
  const shapes = [
    hunt,
    // One more point on a straight side, and the other direction.
    [hunt[0]!, { x: 4700, y: 1000 }, ...hunt.slice(1)].reverse(),
    // Mirror-symmetric, its mirror line beside, on and across the room line.
    ...[2900, 3000, 3100].map((x) => U(2000, 1200, 250, 250).map((p) => ({ x: p.x + x, y: p.y + 1500 }))),
    L(1500, 1500, 250).map((p) => ({ x: p.x + 3900, y: p.y + 1500 })),
    // Its centroid on the floor and exactly on the room line.
    pts([
      [3000, 1000],
      [5000, 1000],
      [5000, 2000],
      [4500, 2000],
      [4500, 1900],
      [3500, 1900],
      [3500, 2000],
      [3000, 2000],
    ]),
  ];
  for (const s of shapes) {
    const upright = lacking(plan(write(s), ""));
    for (const t of TURNS) expect(lacking(plan(write(s), t)), `${write(s)} ${t}`).toEqual(upright);
  }
}, 30_000);

it("draws the label at the same point, and never loses one that fits elsewhere on the piece", () => {
  const textAt = (src: string, label: string) => {
    const m = new RegExp(`<text x="([-\\d.]+)" y="([-\\d.]+)"[^>]*>${label}</text>`).exec(compile(src).svg);
    return m && { x: Number(m[1]), y: Number(m[2]) };
  };
  const ring = (r: readonly Point[], label: string) =>
    `plan "P" {\n furniture island polygon ${write(r)} label "${label}"\n}`;
  const even = effectiveVertices(L(3000, 3000, 900));
  expect(textAt(ring(even, "Bar"), "Bar")).toEqual({ x: 450, y: 450 });
  // The base of this U is too thin for the text, so it stands in an arm as before.
  const thin = U(4000, 2000, 60, 1200);
  const arm = textAt(ring(thin, "Bar"), "Bar");
  expect(arm).toEqual(polygonLabelPoint(thin));
});

it("does not move where a room's own label stands", () => {
  const ring = U(6000, 5000, 1200, 1200);
  const src = `plan "R" {\n room id=r polygon ${write(ring)} label "Gallery"\n}`;
  const p = polygonLabelPoint(ring);
  expect(compile(src).svg).toContain(`x="${p.x}"`);
  expect(describePlan(src).ok).toBe(true);
});
