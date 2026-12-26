/**
 * Random open shells whose gaps are known from how they are built, never from the compiler
 * (`test/lint-ring-gaps.test.ts`, card RM9.615). Rooms fill some cells of a small grid; every cell edge is three units
 * long, and each unit of an edge with floor on it is walled or not. A gap of the outline is then a run of unwalled
 * units followed round the outline, and one inside the building a run of unwalled units between two rooms.
 */

export const CELL = 3600;
const UNIT = CELL / 3;
type P = [number, number];
/** One unit of an edge, floor on its left as drawn (y down: clockwise), by its two ends. */
interface Unit {
  a: P;
  b: P;
  inside: boolean;
  wall: boolean;
}
export interface OpenShellPlan {
  src: string;
  /** Each gap of the outline: its unwalled units' points, in order. */
  outer: P[][];
  /** Each run of unwalled units between two rooms. */
  inner: P[][];
  /** The places a wall ends with nothing there to meet, `x,y`. */
  free: Set<string>;
  /** The walls written. */
  walls: [P, P][];
}

export const key = ([x, y]: P): string => `${x},${y}`;

function dice(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let z = Math.imul(s ^ (s >>> 15), 1 | s);
    z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A plan with one outline that touches itself nowhere, or `undefined` for a draw that is none. With `spare`, one cell
 * of the floor is written as no room, and no wall stands between it and the rooms beside it: a gap in front of it is
 * followed round the outline like any other, though the rooms may touch nowhere.
 */
export function openShellPlan(seed: number, spare = false): OpenShellPlan | undefined {
  const rnd = dice(seed);
  const [nx, ny] = [1 + Math.floor(rnd() * 3), 1 + Math.floor(rnd() * 2)];
  const cells = new Set<string>();
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) if (rnd() < 0.85) cells.add(`${x},${y}`);
  if (cells.size === 0) return;
  const bare = spare ? [...cells][Math.floor(rnd() * cells.size)] : undefined;
  if (spare && cells.size < 3) return;
  // One wall or none per edge, but for the edges a hole or a missing end is cut from.
  const units: Unit[] = [];
  const [solid, whole] = [0.35 + 0.45 * rnd(), 0.3 + 0.4 * rnd()];
  const edge = (a: P, d: P, inside: boolean, open = false): void => {
    const r = rnd();
    const kept =
      r < solid ? [1, 1, 1] : r < solid + (1 - solid) * whole ? [0, 0, 0] : [0, 0, 0].map(() => +(rnd() < 0.5));
    kept
      .map((k) => (open ? 0 : k))
      .forEach((wall, i) => {
        const at = (k: number): P => [a[0] + d[0] * UNIT * k, a[1] + d[1] * UNIT * k];
        units.push({ a: at(i), b: at(i + 1), inside, wall: wall === 1 });
      });
  };
  for (const c of cells) {
    const [x, y] = c.split(",").map(Number) as P;
    const [l, t, r, b] = [x * CELL, y * CELL, (x + 1) * CELL, (y + 1) * CELL];
    const has = (i: number, j: number): boolean => cells.has(`${x + i},${y + j}`);
    if (!has(0, -1)) edge([l, t], [1, 0], false);
    if (!has(0, 1)) edge([r, b], [-1, 0], false);
    if (!has(-1, 0)) edge([l, b], [0, -1], false);
    const toBare = (i: number, j: number): boolean => has(i, j) && [c, `${x + i},${y + j}`].includes(bare ?? "");
    edge([r, t], [0, 1], has(1, 0), toBare(1, 0));
    if (has(0, 1)) edge([r, b], [-1, 0], true, toBare(0, 1));
  }
  // Follow the outline round.
  const rim = units.filter((u) => !u.inside);
  const from = new Map(rim.map((u) => [key(u.a), u]));
  if (from.size !== rim.length) return;
  const ring: Unit[] = [rim[0]!];
  for (let u = from.get(key(rim[0]!.b)); u && u !== rim[0]; u = from.get(key(u.b))) ring.push(u);
  if (ring.length !== rim.length) return;
  const start = ring.findIndex((u) => u.wall);
  if (start < 0) return;
  const outer: P[][] = [];
  for (let i = 1; i <= ring.length; i++) {
    const [u, before] = [ring[(start + i) % ring.length]!, ring[(start + i - 1) % ring.length]!];
    if (u.wall) continue;
    if (before.wall) outer.push([u.a]);
    outer.at(-1)!.push(u.b);
  }
  const inner: P[][] = [];
  for (const u of units.filter((u) => u.inside && !u.wall)) {
    const last = inner.at(-1);
    const flat = last && (last[0]![0] === u.b[0] || last[0]![1] === u.b[1]);
    if (last && flat && key(last.at(-1)!) === key(u.a)) last.push(u.b);
    else inner.push([u.a, u.b]);
  }
  // Units on one line that touch are one wall.
  const walls: [P, P][] = [];
  const lines = new Map<string, Unit[]>();
  for (const u of units.filter((u) => u.wall)) {
    const line = u.a[0] === u.b[0] ? `x${u.a[0]}` : `y${u.a[1]}`;
    lines.set(line, [...(lines.get(line) ?? []), u]);
  }
  for (const [line, on] of lines) {
    const k = line[0] === "x" ? 1 : 0;
    const spans = on.map((u) => [Math.min(u.a[k]!, u.b[k]!), Math.max(u.a[k]!, u.b[k]!)] as P);
    spans.sort((p, q) => p[0] - q[0]);
    const at = Number(line.slice(1));
    const runs: P[] = [];
    for (const [lo, hi] of spans) {
      const last = runs.at(-1);
      if (last && last[1] === lo) last[1] = hi;
      else runs.push([lo, hi]);
    }
    for (const [lo, hi] of runs)
      walls.push(
        k
          ? [
              [at, lo],
              [at, hi],
            ]
          : [
              [lo, at],
              [hi, at],
            ],
      );
  }
  const on = (p: P, [a, b]: [P, P]): boolean =>
    p[0] >= Math.min(a[0], b[0]) &&
    p[0] <= Math.max(a[0], b[0]) &&
    p[1] >= Math.min(a[1], b[1]) &&
    p[1] <= Math.max(a[1], b[1]);
  const free = new Set(walls.flatMap((w) => w.filter((p) => !walls.some((o) => o !== w && on(p, o)))).map(key));
  const src = `plan "Open" {
  units mm
${walls.map(([a, b]) => `  wall exterior thickness 200 { (${key(a)}) (${key(b)}) }`).join("\n")}
${[...cells]
  .filter((c) => c !== bare)
  .map(
    (c, i) =>
      `  room id=r${i} at (${c.split(",").map((n) => Number(n) * CELL)}) size ${CELL}x${CELL} label "R${i}" uses storage`,
  )
  .join("\n")}
}
`;
  return { src, outer, inner, free, walls };
}

/**
 * A random house round a court (card RM9.615, review round 2): a front building with a hall in no room between two
 * rooms, a gap in its wall somewhere before the hall, and across the court another building of the same shell, a
 * porch deck with or without a wall behind it, or both. Its gaps, by their two ends, follow from the numbers drawn.
 */
export function courtPlan(seed: number): { src: string; gaps: [P, P][]; kind: string } {
  const rnd = dice(seed);
  const ri = (lo: number, hi: number): number => 100 * Math.round((lo + rnd() * (hi - lo)) / 100);
  const [W, H, far] = [ri(8000, 14000), ri(3000, 6000), ri(2500, 6000)];
  const [h0, hall] = [ri(2500, W - 5500), ri(800, 2600)];
  const h1 = h0 + hall;
  // The gap reaches the hall, and may run on before the rooms beside it.
  const wide = ri(700, 2000);
  const g0 = Math.max(500, Math.min(W - 3000 - wide, ri(h0 - wide + 300, h1 - 300)));
  const g1 = g0 + wide;
  const wing = rnd() < 0.6;
  const deck = rnd() < 0.4;
  const behind = hall >= 1600 && rnd() < 0.6;
  const [y1, y2] = [H + far, H + far + 3000];
  const pt = (x: number, y: number): string => `(${x},${y})`;
  const wall = (...ps: string[]): string => `  wall exterior thickness 200 { ${ps.join(" ")} }`;
  const room = (id: string, x: number, y: number, w: number, d: number): string =>
    `  room id=${id} at (${x},${y}) size ${w}x${d} uses storage`;
  const lines: string[] = [];
  const gaps: [P, P][] = [
    [
      [g0, H],
      [g1, H],
    ],
  ];
  // Rooms at the hall's sides, and one at its end that looks down it and out, clear of the two.
  lines.push(room("l", 0, 0, h0, H), room("r", h1, 0, W - h1, H));
  if (behind) lines.push(room("m", h0 + 500, 0, hall - 1000, 1200));
  if (wing) {
    const e = W - 2000;
    // The building across the court may have a gap of its own, looking back.
    const own = rnd() < 0.4 ? ri(600, e - 1600) : undefined;
    const front = [pt(0, H), pt(g0, H)];
    if (own === undefined)
      lines.push(wall(pt(g1, H), pt(e, H), pt(e, y1), pt(0, y1), pt(0, y2), pt(W, y2), pt(W, 0), pt(0, 0), ...front));
    else {
      lines.push(wall(pt(g1, H), pt(e, H), pt(e, y1), pt(own + 900, y1)));
      lines.push(wall(pt(own, y1), pt(0, y1), pt(0, y2), pt(W, y2), pt(W, 0), pt(0, 0), ...front));
      gaps.push([
        [own, y1],
        [own + 900, y1],
      ]);
    }
    lines.push(room("e", e, H, 2000, far), room("s", 0, y1, W, 3000));
  } else {
    lines.push(wall(pt(g1, H), pt(W, H), pt(W, 0), pt(0, 0), pt(0, H), pt(g0, H)));
    if (rnd() < 0.6) lines.push(wall(pt(0, y1), pt(W, y1)));
  }
  if (deck) lines.push(`  outdoor deck at (${Math.max(0, g0 - 500)},${H + 100}) size ${wide + 1000}x1500`);
  const kind = [
    wing ? (gaps.length > 1 ? "wing, gap" : "wing") : "house",
    deck ? "deck" : "",
    behind ? "end room" : "",
  ];
  return { src: `plan "Court" {\n  units mm\n${lines.join("\n")}\n}\n`, gaps, kind: kind.filter(Boolean).join(", ") };
}
