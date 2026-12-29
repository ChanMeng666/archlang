import { compare, seed } from "./observe.mjs";
import assert from "node:assert/strict";

const widths = [
  100, 150, 200, 250, 300, 350, 390, 399, 400, 401, 410, 450, 500, 600, 700, 720, 800, 900, 1000, 1100, 1200,
];
let state = seed;
function pick() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return (state % 4) + 2;
}
const seen = new Set();
const count = { total: 0, thin: 0, thinChanges: 0, changed: 0, mismatch: 0 };
function check(t, group, body, expected) {
  const src = ['plan "Grid" {', ...body, "schedule openings", "}"].join("\n");
  if (seen.has(src)) return;
  seen.add(src);
  const key = group + "-" + t;
  if (process.argv[2] && !key.startsWith(process.argv[2])) return;
  count.total++;
  if (t < 400) count.thin++;
  const out = compare(src);
  if (out.changed.length) {
    count.changed++;
    if (t < 400) count.thinChanges++;
  }
  const f = out.merged;
  const mismatch = [];
  for (const [k, v] of Object.entries(expected)) {
    const actual =
      k === "ambiguous"
        ? f.edges.map((e) => e.ambiguous)
        : k.startsWith("W_")
          ? f.lint.filter((x) => x === k).length
          : f[k];
    if (JSON.stringify(actual) !== JSON.stringify(v)) mismatch.push(k);
  }
  if (mismatch.length) count.mismatch++;
  if (mismatch.length || process.argv[2] || (t < 400 && out.changed.length))
    console.log(JSON.stringify({ key, src, expected, mismatch, ...out }));
}
const room = (id, x, y, w = 7000, d = 3000) =>
  "room id=" + id + " at (" + x + "," + y + ") size " + w + "x" + d + " uses living";
const door = (x) => "door id=d on w at " + x + " width 900";
const win = (x) => "window id=x on w at " + x + " width 300";
const hole = (x) => "opening id=o on w at " + x + " width 900";

for (const t of widths) {
  const h = t / 2,
    reach = Math.max(200, h),
    step = pick();
  const wall = "wall id=w exterior thickness " + t + " { (0,0) (7000,0) }";
  const part = wall.replace("exterior", "partition");
  // The straight aperture centres lie strictly inside each room projection.
  for (const [name, y] of Object.entries({ centre: 0, face: h, in: h - step, out: h + step, beyond: reach + 1 })) {
    const touches = y <= reach;
    const pair = touches ? ["exterior", "a"] : ["exterior"];
    check(t, "straight-" + name, [wall, room("a", 0, y), door(1050), win(3250), hole(5650)], {
      between: [pair, pair],
      ambiguous: [false, false],
      entrances: touches ? ["d", "o"] : [],
      reachable: touches ? ["a"] : [],
      ...(touches ? { windows: [["a", "N"]] } : {}),
      light: [touches ? [["a", "N"]] : []],
      rows: { D01: pair.join(" / "), W01: touches ? "a" : "-" },
      W_NO_ENTRANCE: +!touches,
      W_HABITABLE_NO_WINDOW: +!touches,
      W_ROOM_DISCONNECTED: +!touches,
    });
    const ids = touches ? ["a", "b"] : ["b"];
    // A split convention, one face at y and the other at the centreline.
    check(t, "pair-" + name, [part, room("a", 0, y), room("b", 0, -3000), door(1150), win(3350), hole(5750)], {
      between: [ids, ids],
      ambiguous: [false, false],
      entrances: [],
      reachable: [],
      light: [
        touches
          ? [
              ["a", "N"],
              ["b", "S"],
            ]
          : [["b", "S"]],
      ],
      rows: { D01: ids.join(" / "), W01: ids.join(" / ") },
      W_NO_ENTRANCE: 1,
      W_HABITABLE_NO_WINDOW: +!touches,
      W_ROOM_DISCONNECTED: +!touches,
    });
  }
  // Corner of a return and the top wall. x is 155 inside the room. Even the
  // near jamb of the 300-wide window is 5 beyond the return's inner face.
  const corner = "wall id=r exterior thickness " + t + " { (0,0) (0,4000) }";
  const other = "wall id=s exterior thickness " + t + " { (7000,0) (7000,4000) }";
  check(t, "corner", [wall, corner, other, room("a", h, h, 7000 - t), win(h + 155), door(7000 - h - 460)], {
    between: [["exterior", "a"]],
    ambiguous: [false],
    entrances: ["d"],
    reachable: ["a"],
    windows: [["a", "N"]],
    light: [[["a", "N"]]],
    rows: { D01: "exterior / a", W01: "a" },
    W_HABITABLE_NO_WINDOW: 0,
    W_NO_ENTRANCE: 0,
  });
  // A rectangle's ordinary 200 mm end tolerance is kept. Additional
  // half-thickness reach is along the normal only.
  for (const dx of [-1, 0, 1, 50, 199, 200, 201, 451]) {
    for (const [name, y] of Object.entries({ limit: Math.min(h, 200), flush: h })) {
      const hit = dx <= 0 || (dx <= 200 && y <= 200);
      const pair = hit ? ["exterior", "a"] : ["exterior"];
      const body = [wall, room("a", 0, y, 3200)];
      check(t, "end-" + name + "-" + dx + "-door", [...body, door(3200 + dx)], {
        between: [pair],
        ambiguous: [false],
        entrances: hit ? ["d"] : [],
        reachable: hit ? ["a"] : [],
        rows: { D01: pair.join(" / ") },
        W_ROOM_DISCONNECTED: +!hit,
        W_NO_ENTRANCE: +!hit,
      });
      check(t, "end-" + name + "-" + dx + "-window", [...body, win(3200 + dx)], {
        rows: { W01: hit ? "a" : "-" },
        W_HABITABLE_NO_WINDOW: +!hit,
      });
    }
  }
  // Back face is continuous. Front spans are divided by a 100 mm partition.
  // The low wall is parallel to the host and stops clear of the aperture.
  const p = "wall id=p partition thickness 100 { (3500,0) (3500,3750) }";
  const low = "wall id=q partition thickness 100 height 1050 { (500,1500) (2200,1500) }";
  for (const x of [3200, 3500, 3800]) {
    for (const y of [0, h]) {
      const gap = x === 3500;
      const near = x < 3500 ? "a" : "b";
      const sides = gap ? (t < 400 ? ["a", "b"] : ["c"]) : [near, "c"];
      const layout = [part, p, low, room("a", 0, y, 3450), room("b", 3550, y, 3450), room("c", 0, -3000 - y)];
      for (const kind of ["door", "opening", "window"]) {
        // At a gap a window's area attribution is not specified for a T.
        const spec =
          kind === "window"
            ? gap
              ? {}
              : {
                  windows: [[near, "N"]],
                  light: [
                    [
                      [near, "N"],
                      ["c", "S"],
                    ],
                  ],
                  rows: { W01: near + " / c" },
                  W_HABITABLE_NO_WINDOW: 1,
                }
            : {
                ambiguous: [gap],
                entrances: [],
                reachable: [],
                ...(gap && t < 400 ? {} : { between: [sides] }),
                ...(kind === "door" && (!gap || t >= 400) ? { rows: { D01: sides.join(" / ") } } : {}),
              };
        check(t, "tee-" + x + "-" + y + "-" + kind, [...layout, { door, window: win, opening: hole }[kind](x)], spec);
      }
    }
  }
}
// Fill the gaps between the detailed sections at every integer thickness.
for (let t = 100; t <= 1200; t++) {
  if (widths.includes(t)) continue;
  const h = t / 2;
  const wall = "wall id=w exterior thickness " + t + " { (0,0) (7000,0) }";
  const y = [0, h, h - 3, h + 3][pick() - 2];
  const touches = y <= Math.max(h, 200);
  const pair = touches ? ["exterior", "a"] : ["exterior"];
  check(t, "fill", [wall, room("a", 0, y), door(1050), win(3250), hole(5650)], {
    between: [pair, pair],
    ambiguous: [false, false],
    entrances: touches ? ["d", "o"] : [],
    reachable: touches ? ["a"] : [],
    light: [touches ? [["a", "N"]] : []],
    rows: { D01: pair.join(" / "), W01: touches ? "a" : "-" },
    W_NO_ENTRANCE: +!touches,
    W_HABITABLE_NO_WINDOW: +!touches,
    W_ROOM_DISCONNECTED: +!touches,
  });
}
assert.ok(count.total > 0);
console.log(JSON.stringify({ seed, ...count }));
