/**
 * Run with `npx tsx scripts/probe-ring-by-roof.ts`. Replays the attic review, then
 * cuts terraces into the eaves. The oracle floods a 25 mm grid from outside.
 * It takes only resolved walls from the compiler. The generator supplies room
 * rectangles, terrace footprints, and roof positions from rise and pitch.
 * This is a differential check, not a proof for gaps finer than the grid.
 *
 * What it cannot find, because the flood is built on the rule's own figures: an error in the 100 mm by which a
 * wall may stop short of the line, in the half wall and 100 mm the line runs on past the roof's ring and an
 * end may stand off it, in the 0.1 m² a room must have outside to count, and in the eaves line beside a lower
 * wing, which both take as whole wall. Those four have to be judged against the design, not by this run.
 */
import { compile, lint, resolvePlan, makeVirtualWorld } from "../src/index.js";
import { placed } from "../test/tables/ring-by-roof-plans.js";

type Box = [number, number, number, number];
type P = [number, number];
interface Line {
  axis: 0 | 1;
  at: number;
  up: 1 | -1;
  lo: number;
  hi: number;
}
interface Trial {
  src: string;
  W: number;
  H: number;
  rooms: Box[];
  lines: Line[];
  cuts: Box[];
  /** The generated attic exterior walls all have this thickness. */
  thickness: number;
  holes: [P, P][];
  tags: string[];
}

const TAN = Math.tan((37 * Math.PI) / 180),
  RISE = 2570 - 1250;
// The review measured the largest patch outside per room in square metres.
// The 100 mm allowance is the design's distance beyond a drawn cap.
const G = 25;
function random(seed: number) {
  let s = seed;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let z = Math.imul(s ^ (s >>> 15), 1 | s);
    z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
  const ri = (a: number, b: number, q = 100) => a + Math.floor(rnd() * ((b - a) / q + 1)) * q;
  const pick = <X>(xs: X[]): X => xs[Math.floor(rnd() * xs.length)]!;

  return { rnd, ri, pick };
}

type Dice = ReturnType<typeof random>;

// Preserve the review's draw order, including the frame draw after a bare finding.
function attic({ rnd, ri, pick }: Dice): Trial {
  const W = ri(6000, 12000, 500),
    H = ri(6000, 9000, 500),
    t = pick([200, 300, 400]);
  const tags: string[] = [];
  // The lower roof: a gable along either axis, or one slope.
  const shape = pick(["x", "x", "x", "y", "y", "down", "up", "left", "right"]);
  const off = RISE / TAN - t / 2;
  const roof = shape === "x" || shape === "y" ? `ridge ${shape}` : `rise ${shape}`;
  const lines: Line[] = [];
  const add = (axis: 0 | 1, low: boolean) =>
    lines.push({
      axis,
      at: low ? off : (axis ? H : W) - off,
      up: low ? 1 : -1,
      lo: -t / 2,
      hi: (axis ? W : H) + t / 2,
    });
  if (shape === "x") {
    add(1, true);
    add(1, false);
  }
  if (shape === "y") {
    add(0, true);
    add(0, false);
  }
  if (shape === "down") add(1, true);
  if (shape === "up") add(1, false);
  if (shape === "right") add(0, true);
  if (shape === "left") add(0, false);
  const k = lines[0]!.axis; // the axis the gables run along
  const L = k ? W : H,
    M = k ? H : W; // along the line, across it
  const lowLine = lines.find((l) => l.up > 0),
    highLine = lines.find((l) => l.up < 0);
  const p = (u: number, v: number): string => (k ? `(${u},${v})` : `(${v},${u})`); // u along the line, v across
  const a0 = lowLine ? lowLine.at : 0,
    b0 = highLine ? highLine.at : M;
  const tidy = rnd() < 0.7;
  const inEnd = () =>
    tidy
      ? pick([0, 0, 0.3, 48, 90, "full", -200] as (number | "full")[])
      : pick([0, 0, 0, 0.3, 48, 90, 130, 160, 260, 320, 700, 1000, -200, -600, "full"] as (number | "full")[]);
  const lo = () => {
    const d = inEnd();
    return Math.round(d === "full" ? 0 : a0 + d + (d ? 0 : 0.5));
  };
  const hi = () => {
    const d = inEnd();
    return Math.round(d === "full" ? M : b0 - d - (d ? 0 : 0.5));
  };
  const walls: string[] = [];
  const holes: [P, P][] = [];
  const th = pick([100, 200, 400]);
  const posts = [pick([0, 0, 0, 0, -100, 500]), pick([L, L, L, L, L + 100, L - 500, L + 1500])];
  if (rnd() < 0.3) posts.splice(1, 0, Math.round(L / 2));
  const keep = posts.filter(() => rnd() > 0.04);
  if (keep.length < posts.length) tags.push("gable missing");
  if (posts.length > 2) tags.push("cross wall");
  if (posts[posts.length - 1]! > L + t / 2) tags.push("longer than the roof");
  for (const u of keep) {
    const a = lo(),
      b = hi();
    const r = rnd();
    const side = u < L / 2 ? 1 : -1;
    if (r < 0.1 && b - a > 2600) {
      const h = ri(a + 600, b - 1500),
        w = pick([300, 900]);
      walls.push(
        `wall exterior thickness ${th} { ${p(u, a)} ${p(u, h)} }`,
        `wall exterior thickness ${th} { ${p(u, h + w)} ${p(u, b)} }`,
      );
      holes.push(
        k
          ? [
              [u, h],
              [u, h + w],
            ]
          : [
              [h, u],
              [h + w, u],
            ],
      );
      tags.push("hole");
    } else if (r < 0.25) {
      walls.push(
        `wall exterior thickness ${th} { ${p(u + side * 600, a)} ${p(u, a)} ${p(u, b)} ${p(u + side * 600, b)} }`,
      );
      tags.push("returns");
    } else if (r < 0.33) {
      walls.push(`wall exterior thickness ${th} { ${p(u + side * pick([200, 500, 900]), a)} ${p(u, b)} }`);
      tags.push("slanted");
    } else if (r < 0.4) {
      walls.push(`wall exterior thickness ${th} { ${p(u, a)} arc ${p(u, b)} radius ${b - a + ri(500, 4000)} }`);
      tags.push("curved");
    } else if (r < 0.46) {
      walls.push(`wall partition thickness 100 { ${p(u, a)} ${p(u, b)} }`);
      tags.push("partition gable");
    } else walls.push(`wall exterior thickness ${th} { ${p(u, a)} ${p(u, b)} }`);
  }
  if (rnd() < 0.15) {
    const v = Math.round(pick([a0, b0, M, 0]));
    const [x, y]: P = rnd() < 0.5 ? [0, L] : [0, ri(2000, L - 1000)];
    walls.push(`wall exterior thickness ${th} { ${p(x, v)} ${p(y, v)} }`);
    tags.push("eaves wall");
  }
  // Rooms: to the lines, or past them, whole or split, sometimes with an annex.
  const deep = tidy && rnd() < 0.85 ? "cut" : pick(["cut", "cut", "full", "shallow"]);
  if (deep !== "cut") tags.push(deep + " room");
  const ra = deep === "full" ? 0 : Math.ceil(a0) + (deep === "shallow" ? 400 : 0),
    rb = deep === "full" ? M : Math.floor(b0) - (deep === "shallow" ? 400 : 0);
  const [u0, u1] = [
    Math.max(0, posts[0]!),
    posts[posts.length - 1]! > L + t ? posts[posts.length - 1]! : Math.min(L, posts[posts.length - 1]!),
  ];
  const rooms: { id: string; b: Box }[] = [];
  const room = (id: string, x: number, y: number) => rooms.push({ id, b: k ? [x, ra, y, rb] : [ra, x, rb, y] });
  const cut = posts.length > 2 ? posts[1]! : rnd() < 0.15 ? Math.round((u0 + u1) / 2) : undefined;
  if (cut === undefined) room("a", u0, u1);
  else {
    room("a", u0, cut);
    room("b", cut, u1);
  }
  if (rnd() < 0.12) {
    const e = posts[posts.length - 1]!,
      d = 2500;
    rooms.push({ id: "annex", b: k ? [e, ra, e + d, rb] : [ra, e, rb, e + d] });
    walls.push(
      rnd() < 0.5
        ? `wall exterior thickness ${th} { ${p(e, rb)} ${p(e + d, rb)} ${p(e + d, ra)} }`
        : `wall exterior thickness ${th} { ${p(e, rb)} ${p(e + d, rb)} ${p(e + d, ra)} ${p(e, ra)} }`,
    );
    tags.push("annex");
  }
  // Another roof: of the attic's own, or a wing of the storey below against the eaves.
  const own: Box[] = [];
  let ownText = "",
    wing = "";
  if (rnd() < 0.2) {
    const x = ri(0, W - 2500),
      y = pick([-300, 0, Math.round(off), ri(0, H - 2500)]);
    const q: Box = rnd() < 0.15 ? [-300, -300, W + 300, H + 300] : [x, y, x + 2500, y + 2500];
    own.push(q);
    ownText = `    roof polygon (${q[0]},${q[1]}) (${q[2]},${q[1]}) (${q[2]},${q[3]}) (${q[0]},${q[3]})${rnd() < 0.4 ? " rise down pitch 20 eaves 1500" : ""}\n`;
    tags.push("own roof");
  }
  if (rnd() < 0.2 && k) {
    const x = ri(0, W - 3000);
    wing = `    wall id=wing exterior thickness ${t} { (${x},-4000) (${x + 3000},-4000) (${x + 3000},0) (${x},0) close }\n    roof overhang 300 wall wing ridge y pitch 20 eaves 2500\n`;
    tags.push("wing");
  }
  let twin = "";
  if (rnd() < 0.04) {
    twin = `    roof overhang 400 wall main rise up pitch 30 eaves 1250\n`;
    tags.push("two roofs");
  }
  const contents = [
    ...walls,
    ...rooms.map(
      ({ id, b }) => `room id=${id} at (${b[0]},${b[1]}) size ${b[2] - b[0]}x${b[3] - b[1]} label "${id}" uses storage`,
    ),
  ];
  const src = `plan "F" {
  units mm
  level 1 "Lower" height 2570 slab 250 {
    wall id=main exterior thickness ${t} { (0,0) (${W},0) (${W},${H}) (0,${H}) close }
    room id=z at (0,0) size ${W}x${H}
    roof overhang 400 wall main ${roof} pitch 37 eaves 1250
${twin}${wing}  }
  level 2 "Attic" height 2100 {
${contents.map((w) => `    ${w}\n`).join("")}${ownText}  }
}
`;

  return { src, W, H, rooms: rooms.map((r) => r.b), lines: twin ? [] : lines, cuts: own, thickness: th, holes, tags };
}

// Two wings meet the eaves. The bar connecting them lies well inside.
// Sometimes one cheek is missing. The flood sees the three actual rectangles.
function terrace({ pick, ri }: Dice): Trial {
  const W = ri(8000, 12000),
    H = ri(7000, 9000),
    t = pick([200, 300, 400]);
  const y = RISE / TAN - t / 2,
    a = Math.ceil(y),
    b = H - a;
  const l = ri(1200, 2200),
    r = W - ri(1200, 2200),
    u = l + ri(800, 1200),
    v = r - ri(800, 1200);
  const m = a + ri(1200, 1700),
    n = m + ri(800, 1100);
  const room = pick([true, false]),
    missing = pick([true, false]);
  const outline = `polygon (${l},${a}) (${u},${a}) (${u},${m}) (${v},${m}) (${v},${a}) (${r},${a}) (${r},${n}) (${l},${n})`;
  const src = `plan "Terrace" {
  units mm
  level 1 height 2570 slab 250 {
    wall id=main exterior thickness ${t} { (0,0) (${W},0) (${W},${H}) (0,${H}) close }
    room id=z at (0,0) size ${W}x${H}
    roof overhang 400 wall main ridge x pitch 37 eaves 1250
  }
  level 2 height 2100 {
    wall exterior thickness 200 { (0,${a}) (0,${b}) }
    wall exterior thickness 200 { (${W},${a}) (${W},${b}) }
    wall exterior thickness 200 { (${l},${a}) (${l},${n}) (${r},${n}) (${r},${a}) }
    wall exterior thickness 200 { ${missing ? "" : `(${u},${a}) `}(${u},${m}) (${v},${m}) (${v},${a}) }
    ${room ? `room id=t ${outline} label "Terrace"` : `outdoor deck ${outline}`}
    room id=a at (${u},${a}) size ${v - u}x${m - a} label "A" uses storage
    room id=b polygon (0,${a}) (${l},${a}) (${l},${n}) (${r},${n}) (${r},${a}) (${W},${a}) (${W},${b}) (0,${b}) label "B" uses storage
  }
}
`;
  return {
    src,
    W,
    H,
    rooms: [
      [u, a, v, m],
      [0, a, l, n],
      [r, a, W, n],
      [0, n, W, b],
    ],
    lines: [
      { axis: 1, at: y, up: 1, lo: -t / 2, hi: W + t / 2 },
      { axis: 1, at: H - y, up: -1, lo: -t / 2, hi: W + t / 2 },
    ],
    cuts: [
      [l, a, u, m],
      [v, a, r, m],
      [l, m, r, n],
    ],
    thickness: 200,
    holes: [],
    tags: [room ? "terrace" : "deck", missing ? "missing cheek" : "walled"],
  };
}

// A wall between two rooms has a gap that starts under a deck at the eaves. The deck has walls round it, walls on
// one side, or none. Every closed case the rule still warns about is counted, not refused: it reads a gap that
// a deck lies over as one that may lead outside.
function deckOverGap({ pick, ri }: Dice): Trial {
  const W = ri(8000, 12000),
    H = ri(7000, 9000),
    t = pick([200, 300, 400]);
  const y = RISE / TAN - t / 2,
    a = Math.ceil(y),
    b = H - a;
  const c = Math.round(W / 2),
    l = c - ri(700, 1500),
    r = c + ri(700, 1500);
  const m = a + ri(1000, 1500),
    from = a + ri(300, 800),
    to = m + ri(200, 900);
  const cheeks = pick(["walled", "one side", "none"]);
  const outline = `polygon (${l},${a}) (${r},${a}) (${r},${m}) (${l},${m})`;
  const src = `plan "Deck over a gap" {
  units mm
  level 1 height 2570 slab 250 {
    wall id=main exterior thickness ${t} { (0,0) (${W},0) (${W},${H}) (0,${H}) close }
    room id=z at (0,0) size ${W}x${H}
    roof overhang 400 wall main ridge x pitch 37 eaves 1250
  }
  level 2 height 2100 {
    wall exterior thickness 200 { (0,${a}) (0,${b}) }
    wall exterior thickness 200 { (${W},${a}) (${W},${b}) }
    wall exterior thickness 200 { (${c},${a}) (${c},${from}) }
    wall exterior thickness 200 { (${c},${to}) (${c},${b}) }
${cheeks === "none" ? "" : `    wall exterior thickness 200 { (${l},${a}) (${l},${m}) (${r},${m})${cheeks === "walled" ? ` (${r},${a})` : ""} }\n`}    outdoor deck ${outline}
    room id=a polygon (0,${a}) (${l},${a}) (${l},${m}) (${c},${m}) (${c},${b}) (0,${b}) label "A" uses storage
    room id=b polygon (${W},${a}) (${W},${b}) (${c},${b}) (${c},${m}) (${r},${m}) (${r},${a}) label "B" uses storage
  }
}
`;
  return {
    src,
    W,
    H,
    rooms: [
      [0, a, l, m],
      [0, m, c, b],
      [r, a, W, m],
      [c, m, W, b],
    ],
    lines: [
      { axis: 1, at: y, up: 1, lo: -t / 2, hi: W + t / 2 },
      { axis: 1, at: H - y, up: -1, lo: -t / 2, hi: W + t / 2 },
    ],
    cuts: [[l, a, r, m]],
    thickness: 200,
    holes: [
      [
        [c, from],
        [c, to],
      ],
    ],
    tags: ["deck over a gap", cheeks],
  };
}

function flood({ src, W, H, rooms, lines, cuts, thickness }: Trial, patches: [P, P][] = []): number {
  // The grid. Walls as drawn: the body, and a square cap of half the thickness past each segment's end.
  const ir = resolvePlan(src).levels[1]!.ir;
  const X0 = -2500,
    Y0 = -2500,
    NX = Math.ceil((W + 8000) / G),
    NY = Math.ceil((H + 8000) / G);
  const g = new Uint8Array(NX * NY);
  const band = (a: P, b: P, h: number, cap: number) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(len > 0)) return;
    const ux = (b[0] - a[0]) / len,
      uy = (b[1] - a[1]) / len,
      m = h + cap + G;
    for (
      let iy = Math.max(0, Math.floor((Math.min(a[1], b[1]) - m - Y0) / G));
      iy < Math.min(NY, (Math.max(a[1], b[1]) + m - Y0) / G);
      iy++
    )
      for (
        let ix = Math.max(0, Math.floor((Math.min(a[0], b[0]) - m - X0) / G));
        ix < Math.min(NX, (Math.max(a[0], b[0]) + m - X0) / G);
        ix++
      ) {
        const x = X0 + (ix + 0.5) * G - a[0],
          y = Y0 + (iy + 0.5) * G - a[1],
          d = x * ux + y * uy;
        if (d >= -cap && d <= len + cap && Math.abs(x * uy - y * ux) <= h) g[iy * NX + ix] = 1;
      }
  };
  const ends: { at: P; h: number }[] = [];
  for (const w of ir.walls) {
    if (w.category !== "exterior") continue;
    const h = w.thickness / 2;
    const ps = w.points;
    for (let j = 0; j + 1 < ps.length; j++) {
      const arc = w.arcs?.[j];
      if (!arc) band([ps[j]!.x, ps[j]!.y], [ps[j + 1]!.x, ps[j + 1]!.y], h, h);
      else {
        let q = arc.a;
        for (let f = 1; f <= 64; f++) {
          const angle = arc.start + (arc.sweep * f) / 64;
          const v =
            f === 64 ? arc.b : { x: arc.center.x + arc.r * Math.cos(angle), y: arc.center.y + arc.r * Math.sin(angle) };
          band([q.x, q.y], [v.x, v.y], h, 5);
          q = v;
        }
      }
    }
    if (!w.closed) ends.push({ at: [ps[0]!.x, ps[0]!.y], h }, { at: [ps[ps.length - 1]!.x, ps[ps.length - 1]!.y], h });
  }
  for (const [a, b] of patches) band(a, b, thickness / 2, thickness / 2);
  // Block the roof line except where it meets a terrace or a roof of the attic itself.
  for (const l of lines) {
    const o = (1 - l.axis) as 0 | 1;
    for (let u = l.lo; u < l.hi; u += G) {
      const q: P = l.axis ? [u + G / 2, l.at] : [l.at, u + G / 2];
      if (cuts.some((r) => q[o] >= r[o]! && q[o] <= r[o + 2]! && cutsLine(r, l))) continue;
      band(l.axis ? [u, l.at] : [l.at, u], l.axis ? [u + G, l.at] : [l.at, u + G], G * 0.51, 0);
    }
    for (const e of ends) {
      const d = l.up * (e.at[l.axis]! - l.at);
      if (d > 0 && d <= e.h + 100 && e.at[o]! >= l.lo && e.at[o]! <= l.hi)
        band(e.at, l.axis ? [e.at[0], l.at] : [l.at, e.at[1]], e.h, 0);
    }
  }

  // Flood a horizontal run at once. Each cell joins the queue at most once.
  const queue = new Int32Array(g.length);
  let head = 0,
    tail = 0;
  function fill(c: number) {
    while (c % NX && !g[c - 1]) c--;
    do {
      g[c] = 2;
      queue[tail++] = c++;
    } while (c % NX && !g[c]);
  }
  fill(0);
  while (head < tail) {
    const c = queue[head++]!;
    if (g[c - NX] === 0) fill(c - NX);
    if (g[c + NX] === 0) fill(c + NX);
  }
  let worst = 0;
  for (const b of rooms) {
    let m = 0;
    for (let iy = Math.ceil((b[1] - Y0) / G - 0.5); Y0 + (iy + 0.5) * G < b[3]; iy++)
      for (let ix = Math.ceil((b[0] - X0) / G - 0.5); X0 + (ix + 0.5) * G < b[2]; ix++) if (g[iy * NX + ix] === 2) m++;
    worst = Math.max(worst, (m * G * G) / 1e6);
  }

  return worst;
}

/** Exact centreline ends in the three forms of the warning. A wording change needs a new reading. */
function reported(message: string): P[] {
  const axis = /apart on the line ([xy]) (-?\d+), [xy] (-?\d+)–(-?\d+),/.exec(message);
  if (axis)
    return [axis[3], axis[4]].map(
      (v): P => (axis[1] === "x" ? [Number(axis[2]), Number(v)] : [Number(v), Number(axis[2])]),
    );
  const pair = /apart from \((-?\d+), (-?\d+)\) to \((-?\d+), (-?\d+)\)/.exec(message);
  if (pair)
    return [
      [Number(pair[1]), Number(pair[2])],
      [Number(pair[3]), Number(pair[4])],
    ];
  const end = /a run stops at \((-?\d+), (-?\d+)\)/.exec(message);
  if (end) return [[Number(end[1]), Number(end[2])]];
  throw Error(`unreadable gap: ${message}`);
}

/** Both caps of a missing pair must reach one unbroken interval. A solitary end the
 * original floor allows to go must still meet a line at that point. */
function spanned(trial: Trial, [a, other]: P[]): boolean {
  if (!a) return false;
  const b = other ?? a;
  return trial.lines.some((l) => {
    const o = l.axis === 1 ? 0 : 1;
    const from = Math.min(a[o], b[o]);
    const to = Math.max(a[o], b[o]);
    return (
      (!other || from < to) &&
      from >= l.lo &&
      to <= l.hi &&
      [a, b].every((p) => l.up * (p[l.axis] - l.at) <= trial.thickness / 2 + 100) &&
      !trial.cuts.some((r) => r[o]! <= to && r[o + 2]! >= from && cutsLine(r, l))
    );
  });
}

function cutsLine(r: Box, l: Line): boolean {
  return r[l.axis]! <= l.at + (l.up > 0 ? 100 : 0) && r[l.axis + 2]! >= l.at - (l.up > 0 ? 0 : 100);
}

/** Below the old floor, require evidence for each missing pair and each generated hole. */
function checkHoles(trial: Trial, bare: P[][], kept: P[][], fail: (why: string) => never) {
  const same = (p: P[], q: P[]) => p.length === q.length && p.every(([x, y]) => q.some(([u, v]) => x === u && y === v));
  if (!trial.holes.length) fail("no hole to bridge");
  for (const hole of trial.holes) {
    if (!kept.some((p) => same(hole, p))) fail(`missing hole ${hole}`);
  }
  const missing = [...bare];
  for (const pair of kept) {
    const i = missing.findIndex((p) => same(p, pair));
    if (i < 0) fail(`changed endpoints ${pair}`);
    missing.splice(i, 1);
  }
  for (const pair of missing) {
    if (!spanned(trial, pair)) fail(`missing gap off the uninterrupted eaves ${pair}`);
  }
  const left = flood(trial, trial.holes);
  if (!(left < 0.1)) fail(`${left} m² outside after filling only the generated holes`);
}

function run(generate: (dice: Dice) => Trial, seed: number, count: number) {
  const dice = random(seed);
  const bridged: number[] = [];
  const stats = { seed, count, bareQuiet: 0, closedQuiet: 0, openWarns: 0, staysThoughClosed: 0, frames: 0 };
  const code = "W_EXTERIOR_RING_OPEN";
  for (let i = 0; i < count; i++) {
    const trial = generate(dice);
    const { src, tags } = trial;
    const fail = (why: string) => {
      throw Error(`${seed}/${i} ${tags.join(", ")} ${why}\n${src}`);
    };
    if (compile(src, { noCache: true }).errors.length) fail("did not compile");
    const bareSaid = lint(src.replace("height 2570 slab", "slab")).filter((d) => d.code === code);
    const bare = bareSaid.length;
    const said = lint(src).filter((d) => d.code === code);
    const got = said.length;
    // An end that stands at a gap alone on the eaves, with nothing but eaves to the wall it faces: the roof closes
    // that stretch whatever else is open (card RM9.615). Below that floor, prove each exception separately.
    const onEaves = bareSaid.filter((d) => {
      const at = /a run stops at \((-?\d+), (-?\d+)\)/.exec(d.message);
      return at && trial.lines.some((l) => l.up * (Number(at[1 + l.axis]) - l.at) <= 300);
    }).length;
    const outside = flood(trial);
    const open = outside >= 0.1;
    if (generate === terrace && (!bare || open !== tags.includes("missing cheek") || got > 0 !== open))
      fail("terrace differs from flood");
    if (got > bare) fail("more warnings under the roof");
    if (!bare) {
      stats.bareQuiet++;
      continue;
    }
    if (dice.rnd() < 0.25) {
      const frame = placed(src, dice.pick<0 | 90 | 180 | 270>([90, 180, 270, 0]), dice.rnd() < 0.5);
      const moved = lint(frame.src, { world: makeVirtualWorld(frame.modules) }).filter((d) => d.code === code);
      stats.frames++;
      if (moved.length !== got) fail("frame difference");
    }
    if (open) {
      if (got === 0) fail(`lost warning with ${outside} m² outside`);
      if (got < bare - onEaves) {
        checkHoles(
          trial,
          bareSaid.map((d) => reported(d.message)),
          said.map((d) => reported(d.message)),
          fail,
        );
        bridged.push(i);
      }
      stats.openWarns++;
    } else if (got) stats.staysThoughClosed++;
    else stats.closedQuiet++;
  }
  console.log({ ...stats, bridged });
}
for (const seed of [10007, 20007, 30007]) run(attic, seed, 1500);
run(terrace, 40007, 300);
run(deckOverGap, 50007, 300);
