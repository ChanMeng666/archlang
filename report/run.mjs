// Run from the repository root after npm run build. No network or writes. Resvg is installed by npm ci.
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { Resvg } from "@resvg/resvg-js";
import { compile, describe, lint } from "../dist/index.js";

const cases = new Map();
const sources = new Set();
const plan = (body) => 'plan "P" {\n  units mm\n  ' + body.split("\n").join("\n  ") + "\n}\n";
function add(name, source, read, want, issue, rejected = false) {
  assert(!cases.has(name) && !sources.has(source), "Duplicate " + name);
  sources.add(source);
  cases.set(name, { source, read, want, issue, rejected });
}

const yard = (more) =>
  plan(`wall id=w exterior thickness 200 { (0,0) (4000,0) }
room id=r at (0,-3000) size 4000x3000
door id=d on w at 2000 width 900
outdoor id=a lawn at (0,0) size 4000x3000
outdoor paving at (0,3000) size 4000x1000
${more}`);
const fence = "fence { (0,0) (0,3000) (4000,3000) (4000,0) }";
const split = (n) => "fence { (0,0) (0,3000) (1800,3000) }\nfence { (" + (1800 + n) + ",3000) (4000,3000) (4000,0) }";
const patch = "at (1800,2600) size 500x800";
function access(d, _svg, warnings) {
  const e = d.access.edges[0];
  return [e.exterior, e.closedGround ?? null, d.access.entrances, warnings.includes("W_NO_ENTRANCE")];
}
const open = [true, null, ["d"], false];
const closed = [false, "a", [], true];
add("sealed", yard(fence), access, closed);
for (const y of [1798, 1799, 2400, 2998, 2999, 3000, 3001, 3002]) {
  add(
    "gate-" + y,
    yard(fence + "\nfurniture garden_gate at (1400," + y + ") size 1200x1200"),
    access,
    Math.abs(y - 3000) <= 1 ? open : closed,
    "F1",
  );
}
for (const gap of [500, 599, 600, 601]) add("gap-" + gap, yard(split(gap)), access, gap < 600 ? closed : open);
for (const layers of ["water", "deck", "water deck", "deck water"]) {
  const more = layers
    .split(" ")
    .map((k) => "\noutdoor " + k + " " + patch)
    .join("");
  add(layers.replace(" ", "-"), yard(split(500) + more), access, closed, "F2");
}

const court = (cover) =>
  plan(`schedule outdoor
room polygon (0,0) (5000,0) (5000,1000) (1000,1000) (1000,4000) (5000,4000) (5000,5000) (0,5000)
room at (4000,1000) size 1000x3000
${cover}
walls from rooms exterior 200 partition 100`);
const halfA = "outdoor id=a deck polygon (1000,1000) (4000,1000) (1000,4000)";
const halfB = "outdoor id=b water polygon (1000,4000) (4000,1000) (4000,4000)";
const cover = "outdoor id=a deck at (1000,1000) size 3000x3000";
function tiling(d, svg) {
  if (!d.ok) return d.diagnostics.map((x) => x.code);
  return [
    d.totals.floor_area_m2,
    d.totals.outdoor_area_m2,
    d.schedule_outdoor.map((o) => o.area_m2),
    /TOTAL<\/text>/.test(svg),
  ];
}
add("court", court(cover), tiling, [16, 9, [9], true]);
add("triangles", plan("schedule outdoor\n" + halfA + "\n" + halfB), tiling, [0, 9, [4.5, 4.5], true]);
add("court-split", court(halfA + "\n" + halfB), tiling, [16, 9, [4.5, 4.5], true], "F3", true);
add("court-short", court(cover.replace("3000x", "2999x")), tiling, ["E_ROOMS_NOT_TILING"], null, true);
add("court-overlap", court(cover + "\noutdoor id=b water at (2000,2000) size 1000x1000"), tiling, [
  16,
  10,
  [9, 1],
  true,
]);

const labels = (svg) => [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
const areaRead = (d, svg) => {
  const ts = labels(svg);
  return [
    d.outdoor[0].area_m2,
    d.totals.outdoor_area_m2,
    d.schedule_outdoor[0].area_m2,
    ts[ts.indexOf("TOTAL") - 1],
    ts[ts.indexOf("TOTAL") + 1],
    ts.find((t) => t.endsWith(" m²")),
  ];
};
for (const [id, w, h, y] of [
  ["row", 3125, 10256, 0],
  ["stamp", 1000, 19500, 1002],
]) {
  // Quantities in tenths of a mm. No binary fractional product is used for expectations.
  const tenths = w * h;
  const a = Math.floor((tenths + 50000) / 100000) / 100;
  const stamp = Math.floor((tenths + 500000) / 1000000) / 10;
  const want = [a, a, a, a.toFixed(2), a.toFixed(2), stamp.toFixed(1) + " m²"];
  for (const [type, shape] of [
    ["rect", `at (0,${y / 10}) size ${w}x${h / 10}`],
    ["ring", `polygon (0,${y / 10}) (${w},${y / 10}) (${w},${(y + h) / 10}) (0,${(y + h) / 10})`],
  ]) {
    add(id + "-" + type, plan(`schedule outdoor\noutdoor paving ${shape} label "A"`), areaRead, want, "F4");
  }
}

for (const t of [0, 100, 499, 500, 600]) {
  const far = t ? "\nwall partition thickness " + t + " { (9000,0) (10000,0) }" : "";
  add(
    "reach-" + t,
    plan(
      "wall id=w exterior thickness 100 { (0,0) (4000,0) }\ndoor on w at 2000 width 900\noutdoor balcony at (0,500) size 4000x1500" +
        far,
    ),
    (_d, _svg, codes) => codes.filter((x) => x === "W_BALCONY_NO_DOOR"),
    ["W_BALCONY_NO_DOOR"],
    "F5",
  );
}

const surf = (k) => "outdoor " + k + " at (0,0) size 4000x2000";
const distant = (k) => "outdoor " + k + " at (5000,0) size 1000x1000";
const draw = (ks) =>
  plan(
    [
      "wall id=w exterior thickness 200 { (0,0) (4000,0) }",
      "room at (0,-3000) size 4000x3000",
      "door on w at 2000 width 900",
      ...ks,
    ].join("\n"),
  );
const stack = (d, svg, _warnings, c) => {
  const order = [...svg.split("</defs>")[1].matchAll(/fill="url\(#hatch-(\w+)\)"/g)].map((m) => m[1]);
  const scene = c.scene.nodes.filter((n) => n.layer === "floor" && n.prim.t === "hatch").map((n) => n.prim.material);
  return [d.access.edges[0].onto ?? "dry", scene, order];
};
for (const [name, kinds, top, order] of [
  ["wet", [distant("deck"), surf("lawn"), surf("water")], "water", ["deck", "grass", "water"]],
  ["dry", [distant("lawn"), surf("water"), surf("soil")], "dry", ["grass", "water", "soil"]],
  ["wet-control", [surf("lawn"), surf("water")], "water", ["grass", "water"]],
  ["dry-control", [surf("water"), surf("soil")], "dry", ["water", "soil"]],
])
  add(name, draw(kinds), stack, [top, order, order], "F6");

function pixels(svg) {
  return new Resvg(svg, { fitTo: { mode: "width", value: 960 }, font: { loadSystemFonts: false } }).render().pixels;
}
const fenceInk = (d, svg, _warnings, c) => {
  let count = 0;
  const stripped = svg.replace(/<g id="L-SITE"[^>]*>[\s\S]*?<\/g>/, (g) =>
    g.replace(/<line [^>]*\/>/g, () => {
      count++;
      return "";
    }),
  );
  assert.equal(count, c.scene.nodes.filter((n) => n.layer === "furniture").length);
  return [d.fences[0].length_mm, count, !pixels(svg).equals(pixels(stripped))];
};
for (const extra of [true, false]) {
  add(
    extra ? "hidden-fence" : "visible-fence",
    plan(
      (extra ? distant("deck") + "\n" : "") + "outdoor lawn at (0,0) size 3000x2000\nfence { (500,1000) (2500,1000) }",
    ),
    fenceInk,
    [2000, 5, true],
    "F6",
  );
}

// Bearings come from the page normal after mirroring locally, then turning clockwise.
const arrow = (svg) => Number(svg.match(/<polygon [^>]*transform="rotate\(([\d.]+) /)?.[1]);
const outlook = (d, svg, warnings) => [
  arrow(svg),
  d.windows[0]?.facing,
  warnings.includes("W_ROOM_NOT_EQUATOR_FACING"),
];
const topWindow =
  "room at (0,0) size 4000x3000 uses bedroom\nwall id=w exterior thickness 200 { (0,0) (4000,0) }\nwindow on w at 2000 width 900";
for (const deg of [44.99, 44.999, 45, 45.01]) {
  add(
    "north-" + deg,
    plan("north " + deg + "\nsite { hemisphere south }\n" + topWindow),
    outlook,
    [deg, deg < 45 ? "N" : "W", deg >= 45],
    "F7",
  );
}

function textAt(svg, value) {
  const m = [...svg.matchAll(/<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)"[^>]*>([^<]+)<\/text>/g)].find(
    (m) => m[4] === value,
  );
  assert(m, value);
  return m.slice(1, 4).map(Number);
}
add(
  "pole",
  plan('outdoor paving polygon (0,0) (4000,0) (0,3000) label "A"'),
  (d, svg) => {
    const [x, y, f] = textAt(svg, "A");
    return [d.outdoor[0].area_m2, x, y, Number((y + 0.2 * f).toFixed(2))];
  },
  [6, 1000, 986.4, 1000],
  "F8",
);

const directions = ["top", "right", "bottom", "left"];
const letters = "NESW";
const modulo = (k) => (k + 40) % 4;
for (let turn = 0; turn < 4; turn++)
  for (const flip of ["", "x", "y"]) {
    const place = "place A() as a at (0,0) rotate " + turn * 90 + (flip ? " mirror " + flip : "");
    const key = turn * 90 + (flip || "r");
    const side = (i) => directions[modulo(turn + (flip === "x" ? -i : flip === "y" ? 2 - i : i))];
    const page = directions.indexOf(side(0));
    for (const hemi of ["north", "south"])
      for (const deg of [0, 45, 90, 135, 180, 225, 270, 315, 405]) {
        const q = Math.floor((deg + 45) / 90);
        const facing = letters[modulo(page - q)];
        const eq = hemi === "north" ? "S" : "N";
        const settings = "north " + deg + "\nsite { street west hemisphere " + hemi + " }\n";
        const field = (d, svg, codes) => [
          ...outlook(d, svg, codes),
          d.site.street,
          d.site.back,
          d.site.equator_side,
          d.site.sunrise_side,
          d.site.sunset_side,
        ];
        add(
          "sky-" + key + "-" + hemi + "-" + deg,
          plan(settings + "component A() {\n" + topWindow + "\n}\n" + place),
          field,
          [deg, facing, eq !== facing, "W", "E", eq, "E", "W"],
        );
      }
    const pane = topWindow.replace("window on w at 2000 width 900", "door glazed_sliding on w at 2000 width 1800");
    add(
      "glass-" + key,
      plan(
        "site { hemisphere north }\ncomponent A() {\n" +
          pane +
          "\noutdoor water at (0,-2000) size 4000x2000\n}\n" +
          place,
      ),
      (d, _svg, codes) => [
        d.access.edges[0].onto,
        codes.includes("W_BEDROOM_NO_WINDOW"),
        codes.includes("W_ROOM_NOT_EQUATOR_FACING"),
      ],
      ["water", false, page !== 2],
    );
    add(
      "rails-" + key,
      plan(
        "component A() {\noutdoor balcony at (0,0) size 3000x1500 rail top right\noutdoor deck at (5000,0) size 3000x1500 steps down right risers 3 going 300 drop 450\nfence panel { (0,4000) (3000,4000) (3000,8000) close }\n}\n" +
          place,
      ),
      (d, _svg, _codes, c) => {
        const [slab, deck] = d.outdoor;
        const { x, y, w, h } = slab.bbox;
        const lines = c.scene.nodes
          .filter((n) => n.layerName === "A-FLOR-BALC" && n.prim.t === "line")
          .map((n) => n.prim);
        const rails = directions.filter((_, i) =>
          lines.some(({ a, b }) =>
            i % 2
              ? a.x === b.x && a.x === x + (i === 1 ? w : 0) && Math.abs(a.y - b.y) === h
              : a.y === b.y && a.y === y + (i === 2 ? h : 0) && Math.abs(a.x - b.x) === w,
          ),
        );
        return [
          slab.rail.slice().sort(),
          rails.sort(),
          deck.steps.side,
          deck.steps.treads,
          deck.steps.riser,
          deck.steps.bbox.w * deck.steps.bbox.h,
          d.totals.outdoor_area_m2,
          d.fences[0].length_mm,
          d.fences[0].closed,
        ];
      },
      [[side(0), side(1)].sort(), [side(0), side(1)].sort(), side(1), 2, 150, 900000, 9, 12000, true],
    );
    for (const y of [2400, 3000, 3002]) {
      const body = yard(fence + "\nfurniture yard_gate at (1400," + y + ") size 1200x1200")
        .split("  units mm\n")[1]
        .slice(0, -2);
      add(
        "yard-" + key + "-" + y,
        plan("component A() {\n" + body + "}\n" + place),
        access,
        y === 3000 ? [true, null, ["a.d"], false] : [false, "a.a", [], true],
        "F1",
      );
    }
  }

// Fixed LCG for dimensions. All generated polygons have an independent rectangle decomposition.
let state = 26;
function next(n) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state * n) / 4294967296);
}
const materials = {
  lawn: "grass",
  planting: "planting",
  paving: "paving",
  deck: "deck",
  gravel: "gravel",
  water: "water",
  driveway: "tarmac",
  patio: "paving",
  balcony: null,
  sand: "sand",
  soil: "soil",
};
const layerNames = { lawn: "L-PLNT", planting: "L-PLNT", soil: "L-PLNT", balcony: "A-FLOR-BALC" };
const atLabel = (svg, value, contains) => {
  const [x, y] = textAt(svg, value);
  return contains(x, y);
};
const ringArea = (svg) => {
  const pts = svg
    .split("</defs>")[1]
    .match(/<polygon points="([^"]+)"/)[1]
    .split(" ")
    .map((p) => p.split(",").map(Number));
  return (
    Math.abs(
      pts.reduce((s, [x, y], i) => {
        const [u, v] = pts[(i + 1) % pts.length];
        return s + x * v - y * u;
      }, 0),
    ) / 2
  );
};
for (const [kind, material] of Object.entries(materials))
  for (let i = 0; i < 12; i++) {
    const w = 3000 + next(4001),
      h = 3000 + next(4001);
    const a = 1200 + next(900),
      b = 1200 + next(900);
    const notch = kind !== "balcony" && i % 3;
    const verts = [
      [0, 0],
      [w, 0],
      [w, b],
      [a, b],
      [a, h],
      [0, h],
    ];
    const shape = notch
      ? "polygon " + (i % 3 === 1 ? verts : verts.reverse()).map((p) => "(" + p + ")").join(" ")
      : "at (0,0) size " + w + "x" + h;
    const inside = (x, y) => x > 0 && y > 0 && x < w && y < h && (!notch || x < a || y < b);
    const mm = w * h - (notch ? (w - a) * (h - b) : 0);
    const sq = Math.floor((mm + 5000) / 10000) / 100;
    const stamp = (Math.floor((mm + 50000) / 100000) / 10).toFixed(1) + " m²";
    const refs = material ? [material, material] : [];
    add(
      "area-" + kind + "-" + i,
      plan("schedule outdoor\nlegend\noutdoor " + kind + " " + shape + ' label "A"'),
      (d, svg) => {
        const txt = labels(svg);
        const pat = [...svg.matchAll(/fill="url\(#hatch-([a-z]+)\)"/g)].map((m) => m[1]);
        const defs = [...svg.matchAll(/<pattern id="hatch-([a-z]+)"/g)].map((m) => m[1]);
        return [
          ...areaRead(d, svg),
          d.totals.floor_area_m2,
          ringArea(svg),
          atLabel(svg, "A", inside),
          atLabel(svg, stamp, inside),
          txt.includes("LEGEND") ? txt[txt.indexOf("LEGEND") + 1] : null,
          pat,
          defs,
          svg.match(/<g id="([^"]+)"/)[1],
        ];
      },
      [
        sq,
        sq,
        sq,
        sq.toFixed(2),
        sq.toFixed(2),
        stamp,
        0,
        mm,
        true,
        true,
        material,
        refs,
        material ? [material] : [],
        layerNames[kind] ?? "L-SITE",
      ],
    );
  }

add(
  "parking",
  plan(`schedule outdoor
legend
zone z "Bay" fill "#335577" { outdoor id=p paving at (0,0) size 2500x5000 }
zone k "Lane" { outdoor driveway at (2500,0) size 3000x5000 label "B" }
outdoor patio at (0,5000) size 2500x2500 label "C"
outdoor lawn at (0,7500) size 2500x1000`),
  (d, svg) => {
    const a = labels(svg);
    return [
      d.outdoor.map((o) => o.area_m2),
      d.totals.outdoor_area_m2,
      d.totals.floor_area_m2,
      d.schedule_outdoor.map((o) => [o.name, o.area_m2, o.zone ?? null]),
      a.slice(a.indexOf("AREA (m²)") + 1, a.indexOf("N")),
      (svg.match(/fill="#335577"/g) ?? []).length,
    ];
  },
  [
    [12.5, 15, 6.25, 2.5],
    36.25,
    0,
    [
      ["p", 12.5, "z"],
      ["B", 15, "k"],
      ["C", 6.25, null],
    ],
    [
      "Bay",
      "p",
      "paving",
      "12.50",
      "SUBTOTAL",
      "12.50",
      "Lane",
      "B",
      "driveway",
      "15.00",
      "SUBTOTAL",
      "15.00",
      "(no zone)",
      "C",
      "patio",
      "6.25",
      "SUBTOTAL",
      "6.25",
      "TOTAL",
      "33.75",
      "LEGEND",
      "grass",
      "paving",
      "tarmac",
      "Bay",
    ],
    2,
  ],
);

const square = "outdoor deck polygon (0,0) (3000,0) (3000,2000) (0,2000)";
const bow = "polygon (0,0) (3000,0) arc (3000,2000) radius 1000 cw (0,2000)";
for (const [k, body, code] of [
  ["arc", "outdoor paving " + bow, "E_PARSE"],
  ["hole", square + " hole (100,100) (1000,100) (1000,1000) (100,1000)", "E_PARSE"],
  [
    "retraced",
    square + " (0,0) (100,100) (100,1000) (1000,1000) (1000,100) (100,100)",
    "E_OUTDOOR_POLY_SELF_INTERSECT",
  ],
  ["fence-arc", "fence { (0,0) arc (2000,0) radius 1000 cw }", "E_FENCE_CURVED"],
  ["parking", "outdoor parking at (0,0) size 2500x5000", "E_PARSE"],
  ["gate", "fence { (0,0) (4000,0) }\ngate at (1000,0) width 1200", "E_PARSE"],
  ["balcony-ring", square.replace("deck", "balcony"), "E_OUTDOOR_POLY_DEGENERATE"],
])
  add("reject-" + k, plan(body), (d) => d.diagnostics[0].code, code, null, true);

add(
  "bow",
  plan("schedule outdoor\nroom " + bow + "\noutdoor id=a deck at (3000,0) size 1000x2000"),
  (d, svg, codes) => [
    d.totals.floor_area_m2,
    d.totals.outdoor_area_m2,
    d.schedule_outdoor[0].area_m2,
    labels(svg).includes("2.00"),
    svg.includes("A 1000 1000"),
    codes.includes("W_OUTDOOR_OVERLAPS_ROOM"),
  ],
  [Math.round((6 + Math.PI / 2) * 100) / 100, 2, 2, true, true, true],
);

// Observations only. The documented curve approximation and visible-area label policy are discussed separately.
for (const x of [8950, 8970, 9000])
  add(
    "chord-" + x,
    plan("schedule outdoor\nroom circle at (0,0) radius 9000\noutdoor id=a deck at (" + x + ",500) size 1000x200"),
    (d, _svg, codes) => [
      d.totals.floor_area_m2,
      d.schedule_outdoor[0].area_m2,
      codes.includes("W_OUTDOOR_OVERLAPS_ROOM"),
    ],
    [Math.round(81 * Math.PI * 100) / 100, 0.2, x * x + 500 * 500 < 9000 * 9000],
    "U1",
  );
add(
  "island",
  plan('outdoor lawn at (0,0) size 5000x5000 label "A"\noutdoor water at (500,500) size 4000x4000 label "B"'),
  (d, svg) => [
    d.totals.outdoor_area_m2,
    ...["A", "B"].map((t) => atLabel(svg, t, (x, y) => x > 500 && x < 4500 && y > 500 && y < 4500)),
  ],
  [41, false, true],
  "U2",
);

// Isolate the actual serialized glyph, undo the declared placement in SVG space, and
// compare with its unturned reference. No product transform or fixture helper is used.
const families = {
  tree: [2400, 2400],
  pine: [1700, 1700],
  shrub: [800, 800],
  plant: [700, 700],
  hedge: [3000, 600],
  bamboo: [2200, 600],
  flower_bed: [1800, 800],
  raised_bed: [2000, 900],
  pool: [3400, 6000],
  car: [1800, 4200],
  bicycle: [600, 1800],
  motorcycle: [850, 2200],
  garden_gate: [1600, 900],
};
const glyphPlan = (cat, w, h, r, mirror) =>
  plan(`legend all
component A() { furniture ${cat} at (0,0) size ${w}x${h} label "Ignore" }
place A() as a at (0,0) rotate ${r}${mirror ? " mirror " + mirror : ""}`);
function canon(svg, w, h, r, flip) {
  const group = svg.match(/<g id="A-FURN"[^>]*>([\s\S]*?)<\/g>/)[1];
  const sx = flip === "x" ? -1 : 1,
    sy = flip === "y" ? -1 : 1;
  const n = Math.max(w, h);
  const input = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 ${n + 100} ${n + 100}"><g transform="scale(${sx} ${sy}) rotate(${-r})">${group}</g></svg>`;
  return new Resvg(input, { fitTo: { mode: "width", value: 320 } }).render().pixels;
}
function delta(a, b) {
  let ink = 0,
    diff = 0;
  for (let i = 0; i < a.length; i++) {
    ink += a[i];
    diff += Math.abs(a[i] - b[i]);
  }
  assert(ink > 0);
  return diff / ink;
}
for (const [cat, [w, h]] of Object.entries(families)) {
  const base = glyphPlan(cat, w, h, 0, "");
  let reference;
  for (const flip of ["", "x", "y"])
    for (const r of [0, 90, 180, 270]) {
      add(
        "glyph-" + cat + "-" + r + (flip || "r"),
        glyphPlan(cat, w, h, r, flip),
        (d, svg) => {
          reference ??= canon(compile(base).svg, w, h, 0, "");
          const error = delta(reference, canon(svg, w, h, r, flip));
          const text = labels(svg);
          return [d.furniture[0].category, text.slice(0, 2), text.includes("Ignore"), error < 0.01 ? true : error];
        },
        [cat, ["LEGEND", cat], false, true],
      );
    }
}

for (const [name, points, expected] of [
  ["two", "(0,0) (3000,4000) close", [true, 10000]],
  ["split", "(0,0) (1500,2000) (3000,4000) close", [true, 10000]],
  ["open", "(0,0) (3000,4000)", [false, 5000]],
])
  add(
    "length-" + name,
    plan("fence { " + points + " }"),
    (d) => [d.fences[0].closed, d.fences[0].length_mm],
    expected,
    "F9",
  );

for (const style of ["picket", "panel", "post"]) {
  add(
    "corner-" + style,
    plan("fence " + style + " { (0,0) (2000,0) (2000,3000) }"),
    (d, _svg, _warnings, c) => {
      const lines = c.scene.nodes.map((n) => n.prim).filter((p) => p.t === "line");
      const joints = lines.filter(({ a, b }) => a.x + b.x === 4000 && a.y + b.y === 0);
      const bisects = joints.every(({ a, b }) => Math.abs(a.x - b.x + a.y - b.y) < 1e-6);
      return [d.fences[0].length_mm, joints.length, bisects];
    },
    [5000, 1, true],
  );
}
for (const r of [0, 90, 180, 270])
  for (const flip of ["", "x", "y"]) {
    const body = `component A() {
  fence { (0,0) (1200,0) }
  fence { (2800,0) (4000,0) }
  furniture garden_gate at (1200,0) size 1600x900
}
place A() as a at (0,0) rotate ${r}${flip ? " mirror " + flip : ""}`;
    add(
      "join-" + r + (flip || "r"),
      plan(body),
      (d, svg, _codes, c) => {
        const lines = c.scene.nodes.filter((n) => n.layerName === "L-SITE").map((n) => n.prim);
        const runs = lines.filter(({ a, b }) => Math.hypot(a.x - b.x, a.y - b.y) === 1200);
        const pts = svg
          .match(/<g id="A-FURN"[^>]*>\s*<polygon points="([^"]+)"/)[1]
          .split(" ")
          .map((p) => p.split(",").map(Number));
        return [
          d.fences.map((f) => f.length_mm),
          runs.length,
          pts.slice(0, 2).every(([x, y]) => runs.some(({ a, b }) => [a, b].some((q) => q.x === x && q.y === y))),
        ];
      },
      [[1200, 1200], 2, true],
    );
  }
const [arg, id] = process.argv.slice(2);
if (arg === "--arch") {
  assert(cases.has(id), "No such plan " + id);
  process.stdout.write(cases.get(id).source);
} else {
  const selected = arg ? [[arg, cases.get(arg)]] : [...cases];
  const failures = {},
    observations = {};
  let rendered = 0;
  for (const [name, entry] of selected) {
    assert(entry, "No such plan " + name);
    const { source, read, want, issue, rejected } = entry;
    const d = describe(source);
    const c = compile(source);
    if (c.svg) rendered++;
    if (issue !== "F3") assert.equal(d.ok, !rejected, name + " " + JSON.stringify(d.diagnostics));
    assert.equal(Boolean(c.svg), d.ok, name + " " + JSON.stringify(c.diagnostics));
    const warnings = lint(source).map((x) => x.code);
    const got = read(d, c.svg, warnings, c);
    const mismatch = !isDeepStrictEqual(got, want);
    if (arg || mismatch)
      console.log(name, JSON.stringify(got), issue?.startsWith("U") ? "hypothesis" : "expected", JSON.stringify(want));
    if (mismatch) {
      assert(issue, "Unexpected control failure " + name);
      const log = issue.startsWith("U") ? observations : failures;
      log[issue] = (log[issue] ?? 0) + 1;
    }
  }
  const count = Object.values(failures).reduce((a, b) => a + b, 0);
  console.log(JSON.stringify({ plans: selected.length, rendered, affected: count, failures, observations }));
}
