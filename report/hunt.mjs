// node report/hunt.mjs [family/index]     (indices start at zero)
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { describe, lint } from "../dist/index.js";
import { checkExit, graph, outside as O, raster } from "./oracle.mjs";

const seed = 0x25c0de;
let state;
function choose(...xs) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return xs[Math.floor((state * xs.length) / 4294967296)];
}
const flip = () => choose(false, true);
const size = () => choose(3400, 3800, 4200, 4600, 5000);
const doorWidth = () => choose(600, 700, 800, 900, 1000, 1100, 1200);
const code = (ds, k) => ds.filter((d) => d.code === k);
const plan = (lines) => 'plan "A" {\n ' + lines.join("\n ") + "\n}";
const ext = (w, h, t = 200) => `wall exterior thickness ${t} { (0,0) (${w},0) (${w},${h}) (0,${h}) close }`;
const room = (id, x, y, w, h) => `room id=${id} at (${x},${y}) size ${w}x${h}`;
const door = (id, x, y, w, k = "door") => `${k} id=${id} at (${x},${y}) width ${w}`;
const box = (type, x, y, w, h) => `${type} at (${x},${y}) size ${w}x${h}`;
const counts = {},
  examples = {},
  seen = new Set();
const one = process.argv[2];

function batch(name, n, base, make) {
  const stats = { plans: 0, discrepant: 0, byCause: {} };
  counts[name] = stats;
  for (let i = 0; i < n; i++) {
    const key = name + "/" + i;
    if (one && one !== key) continue;
    state = (seed + base + Math.imul(0x9e3779b9, i)) >>> 0;
    const { src, test } = make(i);
    assert(!seen.has(src), "duplicate " + key);
    seen.add(src);
    const d = describe(src, { facts: ["egress"] });
    const ds = lint(src);
    if (!d.egress?.rooms || ds.some((x) => x.severity === "error"))
      throw Error(key + "\n" + src + "\n" + JSON.stringify(ds));
    const problems = [];
    const check = (label, got, want, cause = "review") => {
      if (!isDeepStrictEqual(got, want)) problems.push({ cause, label, got, want });
    };
    const evidence = test(d, ds, check);
    if (one) console.log(src, JSON.stringify({ evidence, problems, diagnostics: ds.map((x) => x.code) }, null, 2));
    stats.plans++;
    if (problems.length) stats.discrepant++;
    for (const cause of new Set(problems.map((p) => p.cause))) {
      stats.byCause[cause] = (stats.byCause[cause] ?? 0) + 1;
      examples[name + " " + cause] ??= { key, first: problems.find((p) => p.cause === cause) };
    }
  }
}

function inspectLevel(d, ds, check, edges, ids, grid, shaft = false) {
  const expected = graph(edges, ids);
  const entries = shaft
    ? []
    : edges
        .filter((e) => e.includes(O))
        .map((e) => e[2])
        .sort();
  check("entrances", [d.access.hasEntrance, [...d.access.entrances].sort()], [!!entries.length, entries]);
  const starts = edges.some((e) => e.includes(O));
  check("no entrance", code(ds, "W_NO_ENTRANCE").length, starts ? 0 : 1);
  check(
    "disconnected",
    code(ds, "W_ROOM_DISCONNECTED").length,
    ids.filter((id) => !edges.some(([a, b]) => a === id || b === id)).length,
  );
  check(
    "unreachable",
    code(ds, "W_ROOM_UNREACHABLE").length,
    starts ? ids.filter((id) => expected.get(id).hops === null && edges.some((e) => e.includes(id))).length : 0,
  );
  for (const id of ids) {
    const r = d.access.rooms.find((x) => x.id === id);
    const { width, hops } = expected.get(id);
    check("access " + id, [r.reachable, r.depthFromEntrance, r.bottleneckClearWidth], [hops !== null, hops, width]);
    const walked = d.circulation?.rooms.find((x) => x.roomId === id)?.bottleneckClearWidthMm ?? null;
    check("walk " + id, walked, grid.get(id) ?? null);
  }
  return Object.fromEntries(expected);
}

// Random rectangular subdivisions. The graph knows intended neighbours. A second
// calculation only sees the wall bands, cut-outs, start cells and room centres.
function network() {
  const nx = choose(2, 3, 4),
    ny = choose(1, 2, 3),
    w = size(),
    h = size(),
    W = nx * w,
    H = ny * h;
  const lines = [ext(W, H)],
    edges = [],
    targets = [],
    starts = [];
  const g = raster(W, H);
  for (let i = 0; i <= nx; i++) {
    if (i && i < nx) lines.push(`wall partition thickness 200 { (${i * w},0) (${i * w},${H}) }`);
    g.rect(i * w - 100, 0, 200, H, 0);
  }
  for (let j = 0; j <= ny; j++) {
    if (j && j < ny) lines.push(`wall partition thickness 200 { (0,${j * h}) (${W},${j * h}) }`);
    g.rect(0, j * h - 100, W, 200, 0);
  }
  function way(a, b, x, y, vertical) {
    const id = "d" + edges.length;
    const kind = choose("opening", "door", "door");
    const width = doorWidth(),
      clear = width - (kind === "door" ? 60 : 0);
    lines.push(door(id, x, y, width, kind));
    edges.push([a, b, id, clear]);
    if (vertical) g.rect(x - 100, y - width / 2, 200, width, clear);
    else g.rect(x - width / 2, y - 100, width, 200, clear);
    if (b === O) starts.push([Math.min(x, W - 50), Math.min(y, H - 50)]);
  }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = i + j * nx,
        id = "r" + k,
        x = i * w,
        y = j * h;
      lines.push(room(id, x, y, w, h));
      targets.push([id, x + w / 2, y + h / 2]);
      if (i && choose(0, 1, 1, 1)) way(id, "r" + (k - 1), x, y + h / 2, true);
      if (j && choose(0, 1, 1)) way(id, "r" + (k - nx), x + w / 2, y, false);
      if (i === 0 && flip()) way(id, O, x, y + h / 2, true);
      if (i === nx - 1 && flip()) way(id, O, x + w, y + h / 2, true);
      if (!j && choose(0, 0, 1)) way(id, O, x + w / 2, y, false);
      if (j === ny - 1 && choose(0, 0, 1)) way(id, O, x + w / 2, y + h, false);
      if (flip()) {
        const b = choose(400, 500, 600),
          z = choose(300, 400, 500);
        lines.push(box("furniture cabinet", x + 200, y + 200, b, z));
        g.solid(x + 200, y + 200, b, z);
      }
    }
  const ids = targets.map((t) => t[0]);
  const grid = g.widest(
    starts,
    edges.map((e) => e[3]),
    targets,
  );
  return {
    src: plan(lines),
    test(d, ds, check) {
      checkExit(d.egress, edges, ids, check);
      return inspectLevel(d, ds, check, edges, ids, grid);
    },
  };
}

function stairs() {
  const w = size() + 1000,
    h = size() + 3000,
    flight = choose(500, 600, 800, 1000, 1200);
  const x = choose(1400, 1600, 1800),
    y = choose(1400, 1600, 1800);
  const depth = choose(3000, 3200, 3400),
    front = doorWidth(),
    pass = doorWidth(),
    split = flip(),
    linked = split && flip();
  const run = box("stair id=s", x, y, flight, depth);
  const lines = [
    'level 1 "L" {',
    ext(w, h),
    room("a", 0, 0, w, h),
    door("d", 0, h - 1200, front),
    run + " dir up",
    "}",
    'level 2 "U" {',
    ext(split ? 2 * w : w, h),
    room("b", 0, 0, w, h),
    run + " dir down",
    box("void", x, y, flight, depth),
  ];
  const upper = [["b", O, "s", flight]],
    lower = [["a", O, "d", front - 60]],
    ids = ["b"];
  const g = raster(split ? 2 * w : w, h);
  g.rect(x, y, flight, depth, 0);
  if (split) {
    lines.push(`wall partition thickness 200 { (${w},0) (${w},${h}) }`, room("c", w, 0, w, h));
    ids.push("c");
    g.rect(w - 100, 0, 200, h, 0);
    if (linked) {
      lines.push(door("e", w, h - 1200, pass));
      upper.push(["b", "c", "e", pass - 60]);
      g.rect(w - 100, h - 1200 - pass / 2, 200, pass, pass - 60);
    }
  }
  lines.push("}");
  const full = [...lower, ["a", "b", "s", flight], ...upper.slice(1)];
  const grid = g.widest(
    [[x + flight / 2, y - 50, flight]],
    [flight, pass - 60],
    [
      ["b", x + flight / 2, y - 50],
      ["c", w + 500, h - 1200],
    ],
  );
  return {
    src: plan(lines),
    test(d, ds, check) {
      checkExit(d.egress, full, ["a", ...ids], check);
      const [lo, hi] = d.levels;
      check("reachable levels", d.vertical.reachable_levels, [1, 2]);
      inspectLevel(
        lo,
        ds.filter((x) => x.level === 1),
        check,
        lower,
        ["a"],
        new Map([["a", front - 60]]),
      );
      check("stair seed", hi.circulation?.entranceId, "s");
      check(
        "narrow upstairs",
        ds.some((x) => x.code === "W_PATH_TOO_NARROW" && x.level === 2),
        flight < 700 || (linked && pass - 60 < 700),
      );
      return inspectLevel(
        hi,
        ds.filter((x) => x.level === 2),
        check,
        upper,
        ids,
        grid,
        true,
      );
    },
  };
}

function threshold(i) {
  const w = size(),
    h = size(),
    x = w / 2,
    width = choose(800, 900, 1000, 1100, 1200);
  const b = choose(1800, 2000, 2200),
    depth = choose(400, 500, 600, 700, 800, 900);
  const sealed = i % 3 !== 0;
  const lines = [ext(w, h), room("a", 0, 0, w, h), door("d", x, h, width) + " swing out"];
  const g = raster(w, h);
  const top = sealed ? h - 100 - depth : 100;
  g.solid(x - b / 2, top, b, depth);
  lines.push(box("furniture id=f cabinet", x - b / 2, top, b, depth));
  const starts = [];
  for (let u = x - width / 2 + 50; u < x + width / 2; u += 100) starts.push([u, h - 150]);
  const open = g.flood(starts)(x, h / 2);
  assert.equal(open, !sealed);
  return {
    src: plan(lines),
    test(d, ds, check) {
      checkExit(d.egress, [[O, "a", "d", width - 60]], ["a"], check);
      check("door graph", d.access.rooms[0].bottleneckClearWidth, width - 60);
      check("walk", d.circulation.rooms[0]?.bottleneckClearWidthMm ?? 0, open ? width - 60 : 0, "cabinet");
      check("blocked", d.circulation.blocked?.[0].widestWayInMm, open ? undefined : 0, "cabinet");
      check("warning", !!code(ds, "W_PATH_TOO_NARROW").length, !open, "cabinet");
      return { open, pinch: open ? "d" : "f", width: open ? width - 60 : 0 };
    },
  };
}

function thick(i) {
  const w = size(),
    h = size(),
    t = choose(200, 400, 410, 500, 600, 720, 800);
  const z = i % 3 === 0 ? 0 : t / 2;
  const width = doorWidth(),
    a = w / 2;
  return {
    src: plan([ext(w, h, t), room("a", z, z, w - 2 * z, h - 2 * z), door("d", a, 0, width)]),
    test(d, ds, check) {
      const r = d.access.rooms[0];
      check(
        "host",
        [
          r.depthFromEntrance,
          r.bottleneckClearWidth,
          d.egress.rooms[0].hops,
          d.circulation?.rooms[0]?.bottleneckClearWidthMm,
          code(ds, "W_NO_ENTRANCE").length,
          code(ds, "W_ROOM_DISCONNECTED").length,
        ],
        [1, width - 60, 1, width - 60, 0, 0],
        "RM9.691",
      );
      return { inset: z, thickness: t, pinch: "d", width: width - 60 };
    },
  };
}

// Aligned through-corridor with an unavoidable cross section between two cabinets.
// A point must still be able to cross when the smallest positive diameter tested
// by the product fails. For normal walks choose gaps with an exact centre cell.
function pinch(i) {
  const w = size() + 2000,
    h = choose(4400, 4800, 5200, 5600),
    v = size(),
    x = choose(2000, 2200, 2400, 2600);
  const gap = [200, 600, 900, 1100, 0, 1300][i % 6];
  const middle = h / 2 - (gap % 200) / 2;
  const width = gap === 600 ? 200 : choose(600, 800, 1000, 1200),
    front = choose(1000, 1100, 1200);
  const a = middle - gap / 2,
    b = middle + gap / 2;
  const lines = [
    ext(w + v, h),
    `wall partition thickness 200 { (${w},0) (${w},${h}) }`,
    room("a", 0, 0, w, h),
    room("b", w, 0, v, h),
    door("d", 0, h / 2, front),
    door("e", w, h / 2, width, "opening"),
    box("furniture id=f cabinet", x, 100, 1200, a - 100),
    box("furniture id=j cabinet", x, b, 1200, h - 100 - b),
  ];
  const links = [
    [O, "a", "d", front - 60],
    ["a", "b", "e", width],
  ];
  const g = raster(w + v, h);
  g.rect(0, 0, w + v, 100, 0);
  g.rect(0, h - 100, w + v, 100, 0);
  g.rect(w - 100, 0, 200, h, 0);
  g.rect(w - 100, h / 2 - width / 2, 200, width, width);
  g.solid(x, 100, 1200, a - 100);
  g.solid(x, b, 1200, h - 100 - b);
  const start = [[150, h / 2, front - 60]];
  const point = g.flood(start)(w + 500, h / 2);
  const witnessed = g.widest(start, [gap, front - 60, width, 100], [["b", w + 500, h / 2]]).get("b") ?? 0;
  const best = Math.min(gap, front - 60, width);
  assert.equal(witnessed, gap === 200 ? 100 : best);
  const where = [
    ...(best === gap ? ["f", "j"] : []),
    ...(best === front - 60 ? ["d"] : []),
    ...(best === width ? ["e"] : []),
  ];
  return {
    src: plan(lines),
    test(d, ds, check) {
      checkExit(d.egress, links, ["a", "b"], check);
      check("graph", d.access.rooms[1].bottleneckClearWidth, Math.min(width, front - 60));
      const walk = d.circulation.rooms.find((x) => x.roomId === "b")?.bottleneckClearWidthMm;
      const blocked = d.circulation.blocked?.find((x) => x.roomId === "b")?.widestWayInMm;
      if (gap === 200) check("no gap", blocked === 0, !point, "zero");
      else if (gap === 600) check("width exceeds opening", (blocked ?? walk) > width, false, "cap");
      else check("pinch", walk ?? blocked, best);
      const warnings = code(ds, "W_PATH_TOO_NARROW");
      check("narrow", !!warnings.length, best < 700);
      if (best > 0 && best < 700 && gap > 600)
        check(
          "door named",
          warnings.some((d) => d.hints.some((h) => h.includes('"e"'))),
          true,
        );
      return {
        gap,
        point,
        best,
        witnessed,
        where,
        section: [x, x + 1200, a, b],
        walk,
        blocked,
        warning: warnings[0]?.message,
      };
    },
  };
}
batch("network", 160, 100, network);
batch("stairs", 96, 200, stairs);
batch("threshold", 72, 300, threshold);
batch("thick", 84, 400, thick);
batch("pinch", 96, 500, pinch);
if (one && !seen.size) throw Error("unknown plan " + one);
if (!one)
  console.log(
    JSON.stringify(
      {
        seed,
        counts,
        total: seen.size,
        discrepant: Object.values(counts).reduce((s, x) => s + x.discrepant, 0),
        examples,
      },
      null,
      2,
    ),
  );
