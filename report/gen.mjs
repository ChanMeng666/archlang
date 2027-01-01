// Seeded random plans. node gen.mjs <count> [seed] > inputs.jsonl
const N = Number(process.argv[2] ?? 200),
  SEED = Number(process.argv[3] ?? 49);
let s = 0;
const rnd = () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (a, b, step = 1) => a + step * Math.floor(rnd() * (Math.floor((b - a) / step) + 1));
const pick = (l) => l[Math.floor(rnd() * l.length)];
const chance = (p) => rnd() < p;
const USES = ["living", "kitchen", "bedroom", "bath", "wc", "hall", "storage", "office"];
const FURN = {
  bedroom: "double_bed",
  bath: "bathtub",
  wc: "wc",
  kitchen: "stove",
  living: "sofa",
  office: "desk",
  hall: "console_table",
  storage: "bookshelf",
};
const sum = (l) => l.reduce((a, b) => a + b, 0);
const split = (n, a, b, st) => Array.from({ length: n }, () => int(a, b, st));
const _F = (x) => (x < 0 ? `(${x})` : `${x}`);

/** Rooms on a grid, walls derived or written, openings by room and by point, furniture. */
function grid(fine) {
  const st = fine ? pick([1, 7, 12.5, 0.5]) : 100,
    cols = int(1, 3),
    rows = int(1, 2);
  const W = split(cols, 1200, 5000, st),
    H = split(rows, 1200, 4500, st);
  const ox = int(-3, 3) * 1000,
    oy = int(-3, 3) * 1000,
    b = [`grid ${fine ? 0 : pick([50, 100])}`],
    ids = [];
  let y = oy;
  for (let j = 0; j < rows; j++) {
    let x = ox;
    for (let i = 0; i < cols; i++) {
      const u = pick(USES);
      ids.push([`r${j}${i}`, x, y, W[i], H[j], u, i, j]);
      b.push(
        `room id=r${j}${i} at (${x},${y}) size ${W[i]}x${H[j]} uses ${u}${chance(0.3) ? ` label "${pick(["Room", "卧室", "Café", "A very long room name that will be shortened"])}"` : ""}`,
      );
      x += W[i];
    }
    y += H[j];
  }
  const ex = pick([150, 200, 300, 450]),
    pt = pick([75, 100, 150]);
  const derived = chance(0.6);
  if (derived) b.push(`walls from rooms exterior ${ex} partition ${pt}`);
  else {
    const X = ox + sum(W),
      Y = oy + sum(H);
    b.push(`wall id=ext exterior thickness ${ex} { (${ox},${oy}) (${X},${oy}) (${X},${Y}) (${ox},${Y}) close }`);
    let x = ox;
    W.slice(0, -1).forEach((w, i) => {
      x += w;
      b.push(
        `wall id=pv${i} partition thickness ${pt}${chance(0.15) ? " status demolish" : ""} { (${x},${oy}) (${x},${chance(0.2) ? oy + H[0] : Y}) }`,
      );
    });
    y = oy;
    H.slice(0, -1).forEach((h, i) => {
      y += h;
      b.push(`wall id=ph${i} partition thickness ${pt} { (${ox},${y}) (${X},${y}) }`);
    });
  }
  for (const [id, x, y, w, h, u, i, j] of ids) {
    const right = ids.find((r) => r[6] === i + 1 && r[7] === j);
    if (right && chance(0.8))
      b.push(
        chance(0.5)
          ? `door between ${id} and ${right[0]} at ${pick(["center", "700 from start", "900 from end"])} width ${pick([700, 800, 900])}`
          : `door at (${x + w},${y + h / 2}) width 800`,
      );
    if (j === 0 && chance(0.6))
      b.push(
        chance(0.6)
          ? `window on ${id}.top width ${pick([600, 900, 1200])}`
          : `window at (${x + int(0, w, 50)},${y}) width ${pick([600, 900])}`,
      );
    if (j === 0 && i === 0) b.push(`door on ${id}.left at center width 900`);
    if (chance(0.5))
      b.push(
        `furniture ${FURN[u]} in ${id} anchor ${pick(["top-left", "bottom-right", "top", "left"])} flush size ${int(500, 1500, 50)}x${int(400, 900, 50)}${chance(0.3) ? ` clear front ${int(500, 1100, 37)}` : ""}`,
      );
  }
  if (chance(0.2)) b.push("schedule rooms openings");
  return b;
}
/** A survey: a ring written by its outer faces, with changes of thickness, partitions, openings. */
function face() {
  const b = ["grid 0"],
    n = int(2, 4),
    D = int(2500, 5000, 50),
    T = [],
    xs = [0];
  const bar = (id, t, p, q) =>
    b.push(
      chance(0.5)
        ? `wall id=${id} exterior thickness ${t} face left { ${p} ${q} }`
        : `wall id=${id} exterior thickness ${t} face right { ${q} ${p} }`,
    );
  for (let i = 0; i < n; i++) {
    T.push(pick([100, 200, 300, 450, 720]));
    xs.push(xs[i] + int(1200, 4000, 10));
    bar(`t${i}`, T[i], `(${xs[i]},0)`, `(${xs[i + 1]},0)`);
  }
  const X = xs[n];
  if (chance(0.85)) {
    bar("e", pick([200, 300, 450]), `(${X},0)`, `(${X},${D})`);
    if (chance(0.3)) {
      const m = Math.round(X / 2);
      bar("s0", pick([200, 450]), `(${X},${D})`, `(${m},${D})`);
      bar("s1", pick([200, 300]), `(${m},${D})`, `(0,${D})`);
    } else bar("s", pick([200, 300]), `(${X},${D})`, `(0,${D})`);
    bar("w", pick([200, 300]), `(0,${D})`, "(0,0)");
  }
  xs.slice(1, -1).forEach((c, i) => {
    if (chance(0.5)) {
      const t = pick([100, 120]),
        at = c + pick([0, 0, t / 2, -t / 2, 200, -200, 400]);
      b.push(
        `wall id=p${i} partition thickness ${t} { (${at},${pick([T[i], T[i + 1], T[i] / 2, T[i + 1] / 2])}) (${at},${D - 100}) }`,
      );
    }
  });
  for (let i = 0; i < n; i++) {
    if (chance(0.4))
      b.push(
        `${pick(["window", "door", "opening"])} on t${i} at ${pick(["center", "600", "30%", "500 from end", "400 from end"])} width ${int(400, 1000, 50)}`,
      );
    if (chance(0.5)) b.push(`room id=f${i} from walls at (${(xs[i] + xs[i + 1]) / 2},${D / 2})`);
  }
  if (chance(0.3))
    b.push(
      `furniture bookshelf against wall t${int(0, n - 1)} offset ${int(-400, 400, 100)} side ${pick(["left", "right"])} size 800x300`,
    );
  return b;
}
/** Rooms with sloped and curved edges, near one another. */
function shapes() {
  const b = ["grid 0"],
    n = int(2, 5);
  const k = pick([1, 1, 1, 10.5]),
    ox = pick([0, 0, 1e5, -12345.5]);
  for (let i = 0; i < n; i++) {
    const x = ox + int(0, 6) * 1000 * k,
      y = int(0, 6) * 1000 * k,
      r = int(1, 3) * 500 * k,
      q = pick(["c", "t", "r", "h", "arc", "l"]);
    const p = {
      c: `circle at (${x},${y}) radius ${r}`,
      t: `polygon (${x},${y}) (${x + 2 * r},${y}) (${x},${y + 2 * r})`,
      r: `at (${x},${y}) size ${2 * r}x${r}`,
      h: `polygon (${x - r},${y}) (${x},${y - r}) (${x + r},${y}) (${x},${y + r})`,
      arc: `polygon (${x},${y}) arc (${x + 2 * r},${y}) radius ${r} cw (${x + 2 * r},${y + r}) (${x},${y + r})`,
      l: `polygon (${x},${y}) (${x + 2 * r},${y}) (${x + 2 * r},${y + r}) (${x + r},${y + r}) (${x + r},${y + 2 * r}) (${x},${y + 2 * r})`,
    }[q];
    b.push(`room id=s${i} ${p}${chance(0.5) ? ` uses ${pick(USES)}` : ""}`);
  }
  if (chance(0.4))
    b.push(
      `wall exterior thickness 200 { (${ox},0) arc (${ox + 2000},0) radius ${int(1000, 3000, 50)} ${pick(["cw", "ccw"])} (${ox + 2000},2000) } `,
      `window at (${ox + int(-300, 2300, 50)},0) width 500`,
    );
  return b;
}
/** Free and joined wall ends with openings about them. */
function ends() {
  const t = pick([100, 200, 300, 450]),
    L = int(1500, 5000, 50),
    b = [`grid ${pick([0, 50])}`],
    deg = pick([0, 0, 0, 90, 30]);
  const c = Math.cos((deg * Math.PI) / 180),
    d = Math.sin((deg * Math.PI) / 180);
  const P = (u, v) => `(${Math.round((u * c - v * d) * 1000) / 1000},${Math.round((u * d + v * c) * 1000) / 1000})`;
  b.push(
    `wall id=w exterior thickness ${t} { ${chance(0.5) ? `${P(0, 0)} ${P(L, 0)}` : `${P(L, 0)} ${P(0, 0)}`}${""} }`,
  );
  if (chance(0.5))
    b.push(
      `wall id=m partition thickness ${pick([100, t])} { ${P(L + pick([0, 0, 50, -50, 200]), pick([0, -1000, t / 2]))} ${P(L + pick([0, 0, 800]), 2500)} }`,
    );
  if (chance(0.3)) b.push(`wall id=g exterior thickness ${pick([t, 100])} { ${P(L, 0)} ${P(L + 2000, 0)} }`);
  const w = int(300, 1200, 50),
    at = L + int(-1000, 900, 25);
  b.push(`${pick(["door", "window", "opening"])} id=o at ${P(at, chance(0.2) ? t / 4 : 0)} width ${w}`);
  if (chance(0.3)) b.push(`window at ${P(int(300, L, 50), 0)} width 500`);
  return b;
}
/** Storeys with stairs, escalators, lifts, voids, heights. */
function storeys() {
  const n = int(2, 4),
    kind = pick(["escalator", "escalator", "stair", "elevator"]),
    W = int(6000, 14000, 500),
    D = int(5000, 9000, 500);
  const portrait = chance(0.5),
    a = pick([1000, 1200, 1500]),
    len = int(3000, 7000, 250);
  const x = int(500, W - (portrait ? a : len) - 200, 100),
    y = int(300, Math.max(300, D - (portrait ? len : a) - 200), 100);
  const sz = portrait ? [a, len] : [len, a],
    heights = chance(0.5),
    L = [];
  const dir = pick(["up", "down"]);
  for (let i = 0; i < n; i++) {
    if (i && i < n - 1 && chance(0.25)) {
      L.push([
        i,
        [`room id=h at (0,0) size ${W}x${D} uses hall`, "walls from rooms exterior 200 partition 100"],
        heights,
      ]);
      continue;
    }
    const b = [`room id=h at (0,0) size ${W}x${D} uses hall`, "walls from rooms exterior 200 partition 100"];
    const d = kind === "stair" ? (i === n - 1 ? "down" : "up") : chance(0.7) ? dir : pick(["up", "down"]);
    b.push(`${kind} id=v at (${x},${y}) size ${sz[0]}x${sz[1]}${kind === "elevator" ? "" : ` dir ${d}`}`);
    if (i && chance(0.5)) {
      const m = pick(["full", "half", "strip", "head"]);
      const r = {
        full: [x, y, ...sz],
        half: [x, y, portrait ? a : len / 2, portrait ? len / 2 : a],
        strip: [x, y, portrait ? a / 2 : len, portrait ? len : a / 2],
        head: [portrait ? x : x + len - 1000, y, portrait ? a : 1000, portrait ? 1000 : a],
      }[m];
      b.push(`void at (${r[0]},${r[1]}) size ${r[2]}x${r[3]}`);
    }
    if (i === 0 || chance(0.2)) b.push("door on h.left at center width 1000");
    L.push([i, b, heights]);
  }
  return L.map(([i, b, h]) => `level ${i}${h ? ` height ${pick([3000, 3600, 4200])}` : ""} {\n${b.join("\n")}\n}`);
}
/** Imperial lengths. */
function imperial() {
  const u = (i) => {
    const f = Math.floor(i / 12),
      r = i % 12;
    return f && r ? `${f}ft${r}in` : f ? `${f}ft` : `${r}in`;
  };
  const w = int(80, 190),
    h = int(90, 170),
    w2 = int(60, 150);
  return [
    "grid 0",
    `room id=a at (0,0) size ${u(w)} x ${u(h)} uses bedroom`,
    `room id=b right-of a size ${u(w2)} x ${u(h)} uses bath`,
    `walls from rooms exterior ${u(pick([6, 8, 12]))} partition ${u(pick([4, 5]))}`,
    `door between a and b at center width ${u(pick([28, 30, 32]))}`,
    `door on a.left at center width 3ft`,
    `window on a.top width ${u(int(24, 48))}`,
    `furniture bed in a anchor bottom-left flush size 5ft x 6ft8in clear right ${u(int(18, 40))}`,
  ];
}
/** Bare calls and placed components; the edit changes a parameter, or deletes or adds a call. */
function components() {
  const q = pick(["bare", "place", "loop"]),
    st = [0, 1, 2].map(() => int(0, 40, 1) * 100);
  const body = `component wing(x, w) {\n room at (x,0) size w x 3000 uses bedroom\n wall exterior thickness 200 { (x,0) (x+w,0) (x+w,3000) (x,3000) close }\n furniture bed at (x+200,200) size 1500x2000\n furniture ${pick(["desk", "nightstand", "bed"])} at (x+w-700,2000) size 600x600\n${chance(0.5) ? " door at (x+w/2,3000) width 800\n" : ""}}`;
  const W = [0, 1, 2].map(() => int(3000, 5000, 100));
  const call = (i, w = W[i], dx = 0) =>
    q === "place"
      ? `place wing(0,${w}) as u${i} at (${6000 * i + st[i] + dx},0)${i === 1 && chance(0.5) ? " mirror x" : ""}`
      : `wing(${6000 * i + dx},${w})`;
  const src = [body],
    ed = [body];
  if (q === "loop") {
    const n = int(1, 3);
    src.push(`for i in 0..${n} { wing(i*6000,${W[0]}) }`);
    ed.push(`for i in 0..${pick([n, n + 1, Math.max(1, n - 1)])} { wing(i*6000,${chance(0.5) ? W[0] + 300 : W[0]}) }`);
  } else {
    const s2 = s;
    const one = [0, 1, 2].map((i) => call(i));
    s = s2;
    const two = [0, 1, 2].map((i) => call(i));
    src.push(...one);
    const d = pick(["del0", "del1", "par", "delpar", "swap", "add"]);
    if (d === "del0") two.shift();
    if (d === "del1") two.splice(1, 1);
    if (d === "par") two[1] = call(1, W[1] + 400);
    if (d === "delpar") {
      two[1] = call(1, W[1] + 400);
      two.shift();
    }
    if (d === "swap") two.reverse();
    if (d === "add") two.unshift(call(0, 3300, -7000).replace("as u0", "as z"));
    ed.push(...two);
  }
  return [src, ed];
}
const KINDS = { grid: () => grid(false), fine: () => grid(true), face, shapes, ends, storeys, imperial, components };
const names = Object.keys(KINDS);
for (let i = 0; i < N; i++) {
  s = SEED * 1000003 + i * 7919;
  const kind = names[i % names.length];
  let b = KINDS[kind](),
    e;
  if (kind === "components") [b, e] = b;
  let src = `plan "P" {\nunits mm\n${b.join("\n")}\n}\n`,
    edit;
  if (e) edit = `plan "P" {\nunits mm\n${e.join("\n")}\n}\n`;
  else if (chance(0.7)) {
    // change one number, or drop one statement
    const num = [...src.matchAll(/(?<=[ (,x])\d{3,4}(?=[ ),x\n])/g)];
    if (num.length && chance(0.8)) {
      const m = pick(num);
      edit = src.slice(0, m.index) + (Number(m[0]) + pick([100, 50, 300])) + src.slice(m.index + m[0].length);
    } else {
      const ls = src.split("\n"),
        j = int(3, ls.length - 3);
      if (/^(door|window|opening|furniture|void|wall|room)/.test(ls[j] ?? "")) {
        ls.splice(j, 1);
        edit = ls.join("\n");
      }
    }
  }
  // Half of the straight one-storey plans are also seen through a placed, turned and mirrored copy.
  if (["face", "ends", "grid"].includes(kind) && chance(0.4)) {
    const settings = b.filter((l) => l.startsWith("grid")),
      inner = b.filter((l) => !/^(grid|schedule|walls from)/.test(l));
    if (!b.some((l) => l.startsWith("walls from"))) {
      src = `plan "P" {\nunits mm\n${settings.join("\n")}\ncomponent c() {\n${inner.join("\n")}\n}\nplace c() as k at (${int(0, 50) * 100},${int(0, 50) * 100}) rotate ${pick([0, 90, 180, 270])}${pick(["", " mirror x", " mirror y"])}\n}\n`;
      edit = undefined;
    }
  }
  const brief = ["grid", "fine", "shapes", "imperial"].includes(kind)
    ? {
        totalAreaM2: { min: int(5, 30), max: int(20, 80), source: "b" },
        roomsInclude: [{ concept: "bedroom", min: 1, minAreaM2: 9, source: "b" }],
      }
    : undefined;
  console.log(
    JSON.stringify({ id: `${kind}-${i}`, group: kind, src, ...(edit ? { edit } : {}), ...(brief ? { brief } : {}) }),
  );
}
