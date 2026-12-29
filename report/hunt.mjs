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
  seen = new Set(),
  candidates = [];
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
    if (problems.length) {
      stats.discrepant++;
      candidates.push([key, ...new Set(problems.map((p) => p.cause))]);
    }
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

// Two rooms with no interior connection and one shared yard. The yard flood only
// tests exterior connectivity. It never seeds the indoor grid in a closed yard.
function yard(i) {
  const w = size(),
    W = 2 * w,
    h = size(),
    u = size(),
    end = h + u;
  const style = i % 8;
  const walled = style >= 5,
    front = flip(),
    left = doorWidth(),
    right = doorWidth(),
    entry = doorWidth();
  const reverse = flip(),
    rear = [door("p", w / 2, h, left), door("q", w + w / 2, h, right)];
  const lines = [
    ext(W, h),
    `wall partition thickness 200 { (${w},0) (${w},${h}) }`,
    room("a", 0, 0, w, h),
    room("b", w, 0, w, h),
    ...(front ? [door("d", w / 2, 0, entry)] : []),
    ...(reverse ? rear.reverse() : rear),
  ];
  if (!walled) lines.push(box("outdoor id=r " + choose("driveway", "paving", "gravel"), 0, -1500, W, 1400));
  lines.push(box("outdoor id=y lawn", 0, h + 100, W, u - 200));
  const barrier = walled ? "wall exterior thickness 200" : "fence";
  lines.push(`${barrier} { (0,${h}) (0,${end}) (${W},${end}) (${W},${h}) }`);
  const g = raster(W, u + 1000);
  g.rect(0, u - 100, W, 200, 0);
  const split = style === 1 || style === 6;
  if (split) {
    lines.push(`${barrier} { (${w},${h}) (${w},${end}) }`);
    g.rect(w - 100, 0, 200, u, 0);
  }
  if (style >= 2 && style <= 4) {
    const water = box("outdoor id=pond water", w - 600, h, 1200, u);
    const deck = box("outdoor id=bridge deck", w - 1000, h + 1000, 2000, 1000);
    if (style === 4) lines.push(deck);
    lines.push(water);
    g.rect(w - 600, 0, 1200, u, 0);
    if (style === 3) {
      lines.push(deck);
      g.rect(w - 1000, 1000, 2000, 1000, Infinity);
    }
  }
  if (style === 7) {
    lines.push(door("gate", w / 2, end, 1000, "opening"));
    g.rect(w / 2 - 500, u - 100, 1000, 200, Infinity);
  }
  const fromLeft = g.flood([[w / 2, 200]]);
  const together = fromLeft(w + w / 2, 200);
  const open = fromLeft(w / 2, u + 500);
  const name = (id) => (walled ? "@" + id : "y#" + (reverse === (id === "q") ? 1 : 2));
  const p = open ? O : together ? "y" : name("p");
  const q = open ? O : together ? "y" : name("q");
  const links = front ? [["a", O, "d", entry - 60]] : [];
  const access = [...links, ["a", p, "p", left - 60], ["b", q, "q", right - 60]];
  const egress = [
    ...links,
    ["a", walled ? (together ? "y" : "@p") : O, "p", left - 60],
    ["b", walled ? (together ? "y" : "@q") : O, "q", right - 60],
  ];
  if (style === 7) egress.push(["y", O, "gate", 1000]);
  return {
    src: plan(lines),
    test(d, ds, check) {
      const ids = ["a", "b"];
      checkExit(d.egress, egress, ids, check);
      const expected = graph(access, ids);
      for (const [id, n] of [
        ["p", p],
        ["q", q],
      ]) {
        const e = d.access.edges.find((x) => x.doorId === id);
        check("yard " + id, [e.closedGround, e.exterior], [open ? undefined : n, open]);
      }
      for (const r of d.access.rooms) {
        const { width, hops } = expected.get(r.id);
        check(
          "depth across yard " + r.id,
          [r.depthFromEntrance, r.reachable, r.bottleneckClearWidth],
          [hops, hops !== null, width],
        );
      }
      check(
        "yard entries",
        d.access.entrances.slice().sort(),
        access
          .filter((e) => e[1] === O)
          .map((e) => e[2])
          .sort(),
      );
      check("yard no entrance", !!code(ds, "W_NO_ENTRANCE").length, !front && !open);
      check("yard disconnected", code(ds, "W_ROOM_DISCONNECTED").length, 0);
      check("yard unreachable", code(ds, "W_ROOM_UNREACHABLE").length, front && !open && !together ? 1 : 0);
      return { style, open, together, expected: Object.fromEntries(expected) };
    },
  };
}

// The blocking edge is a fence when fencing is drawn, a wall otherwise.
// Water and deck in the independent raster obey last paint wins.
function exitSite(i, fence) {
  const w = size() + 1000,
    h = size(),
    u = size(),
    x = w / 2,
    y = u + h;
  const width = doorWidth(),
    gate = choose(800, 1000, 1200),
    gap = choose(200, 400, 600, 800, 1000);
  const lines = [ext(w, h), room("a", 0, 0, w, h), door("d", x, h, width)];
  if (fence)
    lines.push(
      box("outdoor id=r " + choose("gravel", "paving", "driveway"), 0, -1200, w, 1000),
      box("outdoor id=y lawn", 0, h + 100, w, u - 200),
      `fence { (0,${h}) (0,${y}) (${x - gap / 2},${y}) }`,
      `fence { (${x + gap / 2},${y}) (${w},${y}) (${w},${h}) }`,
    );
  else
    lines.push(
      `wall exterior thickness 200 { (0,${h}) (0,${y}) (${w},${y}) (${w},${h}) }`,
      door("g", x, y, gate, choose("opening", "door")),
    );
  const g = raster(w, u + 2000);
  const water = box("outdoor id=p water", x - 1000, y + (fence ? 0 : 100), 2000, 1000);
  const bridge = box("outdoor id=b deck", x - 1200, y - 200, 2400, 1500);
  for (const layer of [[], ["water"], ["water", "deck"], ["deck", "water"]][i % 4]) {
    if (layer === "water") {
      lines.push(water);
      g.rect(x - 1000, u + (fence ? 0 : 100), 2000, 1000, 0);
    } else {
      lines.push(bridge);
      g.rect(x - 1200, u - 200, 2400, 1500, Infinity);
    }
  }
  const pass = fence ? (gap < 600 ? 0 : gap) : gate;
  g.rect(0, u - 100, x - pass / 2, 200, 0);
  g.rect(x + pass / 2, u - 100, x - pass / 2, 200, 0);
  const open = g.flood([[x, 200]])(x, u + 1600);
  return {
    src: plan(lines),
    test(d, ds, check) {
      const e = d.access.edges.find((x) => x.doorId === "d");
      if (fence) {
        check(
          "visible gap",
          [
            e.closedGround,
            e.exterior,
            d.access.hasEntrance,
            d.access.rooms[0].depthFromEntrance,
            !!d.circulation,
            !!code(ds, "W_NO_ENTRANCE").length,
          ],
          [open ? undefined : "y", open, open, open ? 1 : null, open, !open],
          "gap",
        );
        checkExit(d.egress, [[O, "a", "d", width - 60]], ["a"], check);
      } else {
        const edges = [["a", "@d", "d", width - 60]];
        if (open) edges.push(["@d", O, "g", gate]);
        checkExit(d.egress, edges, ["a"], (key, a, b) => check(key, a, b, "gate"));
      }
      return { open, pass, order: i % 4 };
    },
  };
}

function balcony(i) {
  // Adjacent indices within a pair share all geometry.
  state = (seed + 900 + Math.imul(0x9e3779b9, i >> 1)) >>> 0;
  const w = size() + 400,
    h = size() + 3000,
    flight = choose(800, 1000, 1200);
  const step = box("stair id=s", 1200, 2000, flight, 3000);
  const passage = doorWidth(),
    front = doorWidth(),
    kind = i % 2 === 0 ? "door" : "opening";
  const lines = [
    'level 1 "L" {',
    ext(2 * w, h),
    room("a", 0, 0, 2 * w, h),
    door("d", 0, h - 1200, front),
    step + " dir up",
    "}",
    'level 2 "U" {',
    ext(2 * w, h),
    `wall partition thickness 200 { (${w},0) (${w},${h}) }`,
    room("b", 0, 0, w, h),
    room("c", w, 0, w, h),
    step + " dir down",
    box("void", 1200, 2000, flight, 3000),
    door("q", w + w / 2, 0, passage, kind),
    box("outdoor id=v balcony", w + w / 2 - 1000, -1600, 2000, 1600),
    "}",
  ];
  const edge = ["c", "v", "q", passage - (kind === "door" ? 60 : 0)];
  const expected = graph([["b", O, "s", flight], edge], ["b", "c"]);
  return {
    src: plan(lines),
    test(d, ds, check) {
      checkExit(d.egress, [["a", O, "d", front - 60], ["a", "b", "s", flight], edge], ["a", "b", "c"], check);
      const upper = d.levels[1];
      for (const r of upper.access.rooms) {
        const { width, hops } = expected.get(r.id);
        check(
          "upper " + r.id,
          [r.reachable, r.depthFromEntrance, r.bottleneckClearWidth],
          [hops !== null, hops, width],
          "balcony",
        );
      }
      check("arrival", upper.circulation?.entranceId, "s", "balcony");
      check("cut off", code(ds, "W_ROOM_UNREACHABLE").length, 1, "balcony");
      return Object.fromEntries(expected);
    },
  };
}

// A return via the other flight can reach a room the ground doors don't reach.
// Removing the upper storey determines which landings actually start a walk.
function transfer(i) {
  const w = size() + 1000,
    h = size() + 3400;
  const a = choose(800, 900, 1000),
    b = choose(800, 900, 1000);
  const f = doorWidth(),
    z = doorWidth(),
    r = doorWidth(),
    t = doorWidth();
  const lower = [[O, "a", "d", f - 60]];
  const upper = [];
  const runs = [box("stair id=s", 1500, 2000, a, 3000), box("stair id=t", w + 1500, 2000, b, 3000)];
  const lines = [];
  for (let k = 0; k < 2; k++) {
    const [left, right] = k ? ["c", "f"] : ["a", "b"];
    lines.push(
      `level ${k + 1} "Floor ${k + 1}" {`,
      ext(2 * w, h),
      `wall partition thickness 200 { (${w},0) (${w},${h}) }`,
      room(left, 0, 0, w, h),
      room(right, w, 0, w, h),
      ...runs.map((s) => s + (k ? " dir down" : " dir up")),
    );
    if (!k) {
      lines.push(door("d", 0, h - 1000, f));
      if (i & 1) {
        lines.push(door("z", 2 * w, h - 1000, z));
        lower.push([O, "b", "z", z - 60]);
      }
      if (i & 2) {
        lines.push(door("r", w, h - 1000, r));
        lower.push(["a", "b", "r", r - 60]);
      }
    } else {
      lines.push(box("void", 1500, 2000, a, 3000), box("void", w + 1500, 2000, b, 3000));
      if (i & 4) {
        lines.push(door("e", w, 1000, t));
        upper.push(["c", "f", "e", t - 60]);
      }
    }
    lines.push("}");
  }
  const full = [...lower, ["a", "c", "s", a], ["b", "f", "t", b], ...upper];
  const ground = graph(lower, ["a", "b"]);
  const starts = [[O, "c", "s", a]];
  if (ground.get("b").hops !== null) starts.push([O, "f", "t", b]);
  const upstairs = graph([...upper, ...starts], ["c", "f"]);
  const all = graph(full, ["a", "b", "c", "f"]);
  return {
    src: plan(lines),
    test(d, ds, check) {
      checkExit(d.egress, full, [...all.keys()], check);
      check("no entrance", code(ds, "W_NO_ENTRANCE").length, 0);
      check("disconnected", code(ds, "W_ROOM_DISCONNECTED").length, 0);
      check(
        "unreachable",
        code(ds, "W_ROOM_UNREACHABLE").length,
        [...all.values()].filter((x) => x.hops === null).length,
      );
      for (const [k, level] of d.levels.entries())
        for (const node of level.access.rooms) {
          const { hops, width } = (k ? upstairs : ground).get(node.id);
          const reachable = all.get(node.id).hops !== null;
          const depth = reachable ? (hops ?? 1) : null;
          check(
            "transfer " + node.id,
            [node.reachable, node.depthFromEntrance, node.bottleneckClearWidth],
            [reachable, depth, width],
          );
          if (!k && reachable && !hops)
            check(
              "return via shaft",
              level.circulation.unmeasured?.find((x) => x.roomId === node.id)?.reason,
              "by_shaft_only",
            );
        }
      return { full: Object.fromEntries(all), starts };
    },
  };
}

function doorstep(i) {
  const w = size(),
    h = size(),
    width = doorWidth(),
    kind = choose("door", "opening");
  const water = box("outdoor id=p water", 0, h, w, 2000);
  const deck = box("outdoor id=b deck", w / 2 - 800, h, 1600, 2000);
  const paints = [[water], [water, deck], [deck, water]][i % 3];
  const lines = [ext(w, h), room("a", 0, 0, w, h), door("d", w / 2, h, width, kind), ...paints];
  const g = raster(w, 2400);
  for (const paint of paints) {
    if (paint === water) g.rect(0, 0, w, 2000, 0);
    else g.rect(w / 2 - 800, 0, 1600, 2000, Infinity);
  }
  const open = g.flood([[w / 2, 200]])(w / 2, 2200);
  const clear = width - (kind === "door" ? 60 : 0);
  const link = open ? [[O, "a", "d", clear]] : [];
  return {
    src: plan(lines),
    test(d, ds, check) {
      checkExit(d.egress, link, ["a"], check);
      const e = d.access.edges[0];
      check(
        "at water",
        [
          e.onto,
          e.exterior,
          e.closedGround,
          d.access.rooms[0].depthFromEntrance,
          d.circulation?.rooms[0]?.bottleneckClearWidthMm,
        ],
        [open ? undefined : "water", open, undefined, open ? 1 : null, open ? clear : undefined],
      );
      check("no entrance", code(ds, "W_NO_ENTRANCE").length, open ? 0 : 1);
      check("disconnected", code(ds, "W_ROOM_DISCONNECTED").length, 0);
      return { open, clear: open ? clear : 0 };
    },
  };
}
batch("network", 160, 100, network);
batch("stairs", 96, 200, stairs);
batch("threshold", 72, 300, threshold);
batch("thick", 84, 400, thick);
batch("pinch", 96, 500, pinch);
batch("yard", 128, 600, yard);
batch("fence", 96, 700, (i) => exitSite(i, true));
batch("gate", 80, 800, (i) => exitSite(i, false));
batch("balcony", 64, 900, balcony);
batch("transfer", 64, 1000, transfer);
batch("doorstep", 60, 1100, doorstep);
if (one && !seen.size) throw Error("unknown plan " + one);
if (!one) {
  const reviewOnly = candidates.filter(([, ...issues]) => issues.every((x) => x === "review")).map(([id]) => id);
  const known = candidates.filter(([, ...issues]) => issues.includes("RM9.691")).length;
  console.log(
    JSON.stringify(
      {
        seed,
        counts,
        total: seen.size,
        discrepant: candidates.length,
        confirmed: candidates.length - reviewOnly.length,
        known,
        reviewOnly,
        examples,
      },
      null,
      2,
    ),
  );
}
