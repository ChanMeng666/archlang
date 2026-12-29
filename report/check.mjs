import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { compile, lint, takeoffSummary, takeoffCsv } from "../dist/index.js";

const select = process.argv[2];
const mode = process.argv[3];
const seen = new Set(),
  counts = new Map();
let bad = 0,
  unexpected = 0,
  ran = 0;
const seed = 31;
let state = seed;
function next(n) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return state % n;
}
function words(svg) {
  return Array.from(svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g), (m) =>
    m[1]
      .replace(/<[^>]+>/g, "")
      .replaceAll("&amp;", "&")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">"),
  );
}
function run(id, body, inspect) {
  if (select && (mode === "--source" ? id !== select : !id.startsWith(select))) return;
  const src = 'plan "Test" {\n  ' + body.trim().replaceAll("\n", "\n  ") + "\n}\n";
  if (seen.has(src)) throw Error("Duplicate source " + id);
  seen.add(src);
  if (mode === "--source") {
    process.stdout.write(src);
    return;
  }
  const result = compile(src);
  if (result.errors.length || !result.svg) throw Error(id + " " + JSON.stringify(result.diagnostics) + "\n" + src);
  const svg = result.svg;
  const a = words(svg);
  if (mode === "--cli") {
    for (const page of result.pages ?? [{ svg }]) {
      const level = page.level === undefined ? [] : ["--level", String(page.level)];
      const out = execFileSync(process.execPath, ["dist/cli.js", "compile", "-", "-o", "-", ...level], {
        input: src,
        encoding: "utf8",
      });
      if (!isDeepStrictEqual(words(out), words(page.svg))) throw Error("CLI disagrees " + id);
    }
  }
  const failures = new Set();
  function check(key, actual, expected) {
    if (isDeepStrictEqual(actual, expected)) return;
    failures.add(key);
    if (key === "unexpected" || select || mode === "--verbose")
      console.log(id, key, JSON.stringify({ actual, expected }));
  }
  inspect({ a, svg, src, check, result });
  if (select)
    for (const page of result.pages ?? [{ svg }])
      console.log(id, result.diagnostics.map((d) => d.code).join(" "), words(page.svg).join(" | "));
  if (failures.size) bad++;
  if (failures.has("unexpected")) unexpected++;
  ran += result.pages?.length ?? 1;
  for (const key of [id.split("-")[0], ...Array.from(failures, (k) => "failed " + k)])
    counts.set(key, (counts.get(key) ?? 0) + (result.pages?.length ?? 1));
}
const nums = (a) => a.map(String);

// All lengths below are positive. Resolve a half by integer division in micrometres.
const hundredth = (um) => String(Math.floor((um + 5) / 10) / 100);
for (const x of [1000, 3000]) {
  run(
    "D1-" + x,
    `dims auto
wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
window on w at ${x} width 900.055
schedule openings`,
    ({ a, check }) => {
      const w = hundredth(900055);
      check("D1", a.slice(0, 7), nums([4200, 3200, (x * 100 - 35003) / 100, w, (364997 - x * 100) / 100, 4200, 200]));
      check("unexpected", a.slice(7), [
        "W01",
        "DOOR & WINDOW SCHEDULE",
        "TAG",
        "ROOM(S)",
        "WIDTH",
        "TYPE",
        "HAND",
        "W01",
        "-",
        w,
        "window",
        "-",
        "N",
        "0",
        "1 m",
      ]);
    },
  );
}
run(
  "D2",
  `wall id=w exterior thickness 200 { (0,0) (4000,0) }
window on w at center width 1024.215
schedule openings
dim (0,0)->(1024.215,0)`,
  ({ a, check }) => {
    const w = hundredth(1024215);
    check("D2", a, [
      w,
      "W01",
      "DOOR & WINDOW SCHEDULE",
      "TAG",
      "ROOM(S)",
      "WIDTH",
      "TYPE",
      "HAND",
      "W01",
      "-",
      w,
      "window",
      "-",
      "N",
      "0",
      "1 m",
    ]);
  },
);
run(
  "L1",
  `legend
wall exterior thickness 200 material brick scale 1.001 { (0,0) (5000,0) }
wall exterior thickness 200 material brick scale 1.002 { (0,3000) (5000,3000) }`,
  ({ a, check, svg }) => {
    check("unexpected", Array.from(svg.matchAll(/<pattern id="([^"]+)"/g), (m) => m[1]).sort(), [
      "hatch-brick-s1_001-a0",
      "hatch-brick-s1_002-a0",
    ]);
    check("L1", a, ["LEGEND", "brick x1.001", "brick x1.002", "N", "0", "1 m"]);
  },
);

for (const kind of ["faces", "clear"])
  for (const extra of [true, false]) {
    const x = kind === "faces" ? -200 : 200,
      end = kind === "faces" ? 5100 : 4900;
    run(
      "D3-" + kind + (extra ? "" : "-control"),
      [
        "wall exterior thickness 400 { (0,0) (0,1000) }",
        ...(extra ? [`wall partition thickness 100 { (${x},1100) (${x},2000) }`] : []),
        "wall exterior thickness 200 { (5000,0) (5000,1000) }",
        `dim ${kind} (${x},960)->(${end},960)`,
      ].join("\n"),
      ({ a, check }) => check("D3", a, nums([end - x, "N", 0, "1 m"])),
    );
  }
run("C1", "dims auto rooms\nroom circle at (0,0) radius 3000", ({ a, check }) => {
  check("C1", a, [(Math.PI * 9).toFixed(1) + " m²", "φ6000", "N", "0", "1 m"]);
});
run(
  "C2",
  "dims auto overall\nwall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 arc (0,0) radius 2500 }",
  ({ a, check }) => {
    check("C2", a, ["R2500", "N", "0", "1 m"]);
  },
);

// Percentages are integer thousandths of a percentage point.
function csv(src, pct) {
  const table = takeoffCsv(takeoffSummary(src, { wastePct: pct }));
  if (mode === "--cli") {
    const out = execFileSync(
      process.execPath,
      ["dist/cli.js", "takeoff", "-", "--format", "csv", "--waste", String(pct)],
      { input: src, encoding: "utf8" },
    );
    if (out.trim() !== table.trim()) throw Error("CLI CSV disagrees");
  }
  return table.trim().split("\n").slice(1);
}
for (const [id, h, rate] of [
  ["T1", 8750, 5320],
  ["T2", 20000, 10004],
  ["Takeoff-control", 4505, 10000],
]) {
  run(id, `room id=r at (0,0) size 10000x${h}`, ({ a, src, check }) => {
    const rows = csv(src, rate / 1000),
      perimeter = 2 * (10000 + h);
    check("unexpected", a, [(Math.floor((h + 5) / 10) / 10).toFixed(1) + " m²", "N", "0", h > 15000 ? "5 m" : "2 m"]);
    check("unexpected", rows.slice(0, 4), [
      ",rooms,r,,perimeter_centreline_mm," + perimeter,
      ",rooms,r,,perimeter_net_mm," + perimeter,
      ",rooms,r,,area_net_m2," + h / 100,
      ",rooms,r,,area_centreline_m2," + h / 100,
    ]);
    const total = Math.floor((h * (100000 + rate) + 50000) / 100000) / 100;
    check(id === "Takeoff-control" ? "unexpected" : id, rows.slice(4), [
      ",floor,storey,,floor_area_net_m2," + h / 100,
      ",floor,storey,,waste_pct," + rate / 1000,
      ",floor,storey,,floor_area_with_waste_m2," + total,
    ]);
  });
}

const transforms = [
  "",
  "rotate 90",
  "rotate 180",
  "rotate 270",
  "mirror x",
  "rotate 90 mirror x",
  "rotate 180 mirror x",
  "rotate 270 mirror x",
];
const fixedArea = (mm2, dp = 2) => (Math.floor((mm2 + 5 * 10 ** (5 - dp)) / 10 ** (6 - dp)) / 10 ** dp).toFixed(dp);
const rh = ["ROOM SCHEDULE", "NO.", "NAME", "AREA (CENTRELINE, m²)", "NET AREA (m²)"];
const oh = ["OUTDOOR SCHEDULE", "NAME", "KIND", "AREA (m²)"];
for (const [i, turn] of transforms.entries()) {
  const swap = i % 2 === 1;
  const piece = (source, at = "0,0") => `component part() {
  ${source}
}
place part() as wing at (${at})${turn ? " " + turn : ""}`;
  for (const room of [false, true]) {
    const name = room ? "room" : "outdoor paving";
    const body = piece(name + ' id=a polygon (0,0) (2000.8,0) (2000.8,6250) (0,6250) label "A"', "10000,0");
    run(
      "O1-" + (room ? "room" : "outdoor") + "-" + i,
      "schedule " + (room ? "rooms" : "outdoor") + "\n" + body,
      ({ a, check }) => {
        const area = (20008 * 6250) / 10,
          n = fixedArea(area);
        const table = room ? [...rh, "01", "A", n, n, "TOTAL", n, n] : [...oh, "A", "paving", n, "TOTAL", n];
        check("O1", a, ["A", fixedArea(area, 1) + " m²", ...table, "N", "0", "1 m"]);
      },
    );
  }
  run(
    "D4-" + i,
    "dims auto rooms\n" + piece("room at (0,0) size 3000x3000\n  room at (3000.4,0) size 4000x3000"),
    ({ a, check }) => {
      const horizontal = [3000, 0.4, 4000];
      if ([2, 3, 4, 5].includes(i)) horizontal.reverse();
      const dims = swap ? [3000, ...horizontal] : [...horizontal, 3000];
      check("D4", a, nums(["9.0 m²", "12.0 m²", ...dims, "N", 0, "2 m"]));
    },
  );
}

// Read both the model spans in the viewBox and the physical root, plus the
// painted bar halves and both endpoint labels. ISO dimensions are short × long.
const paperSizes = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189] };
const wordsForBar = new Map([
  [12.5, 500],
  [25, 500],
  [50, 1000],
  [100, 2000],
  [200, 5000],
  [500, 10000],
]);
const mark = (v, comma) => (comma ? String(v).replaceAll(/(\d)\.(?=\d)/g, "$1,") : String(v));
const scaleWords = (d, comma = false) => [
  "0",
  mark(wordsForBar.get(d) / 1000, comma) + " m",
  "SCALE",
  "1:" + mark(d, comma),
];
function sheet({ svg, check }, paper, d, portrait = false, bar = true) {
  const [s, l] = paperSizes[paper],
    [w, h] = portrait ? [s, l] : [l, s];
  const root = svg.match(/<svg [^>]*width="([\d.]+)mm" height="([\d.]+)mm" viewBox="[^ ]+ [^ ]+ ([\d.]+) ([\d.]+)"/);
  check("unexpected", root?.slice(1).map(Number), [w, h, w * d, h * d]);
  const rect = svg.match(
    /<g><rect x="([^"]+)" y="[^"]+" width="([^"]+)" [^>]*\/><rect x="([^"]+)" y="[^"]+" width="([^"]+)" [^>]*\/><text x="([^"]+)" [^>]*>0<\/text><text x="([^"]+)" /,
  );
  if (!bar) {
    check("unexpected", !!rect, false);
    return;
  }
  if (!rect) {
    check("unexpected", "missing bar", "two painted halves");
    return;
  }
  const [x, u, y, v, z, e] = rect.slice(1).map(Number),
    len = wordsForBar.get(d);
  check(
    "unexpected",
    [u, v, Math.round((y - x) * 100), Math.round((e - z) * 100), z === x],
    [len / 2, len / 2, len * 50, len * 100, true],
  );
}
for (const size of Object.keys(paperSizes))
  for (const portrait of [false, true])
    for (const d of wordsForBar.keys()) {
      const comma = portrait,
        ratio = d === 12.5 ? "2:25" : "1:" + d;
      const body = `paper ${size} ${portrait ? "portrait" : "landscape"}
scale ${ratio}
sheet text { decimal "${comma ? "," : "."}" }
title { project "P.1" drawn_by "A" date "2026" number "03" revision "R.2" }
dim (0,0)->(1000.25,0)`;
      run(`Paper-${size}-${portrait ? "P" : "L"}-${d}`, body, (o) => {
        const [zero, bar, ...stamp] = scaleWords(d, comma);
        sheet(o, size, d, portrait);
        o.check("unexpected", o.a, [
          mark(1000.25, comma),
          "N",
          zero,
          bar,
          "PROJECT",
          "P.1",
          "DRAWN BY",
          "A",
          "DATE",
          "2026",
          "DRAWING NO.",
          "03",
          "REVISION",
          "R.2",
          ...stamp,
        ]);
      });
    }
for (const [w, d] of [
  [9500, 50],
  [18000, 100],
  [30000, 200],
  [60000, 500],
]) {
  run("Fit-" + d, `paper A4\nroom at (0,0) size ${w}x3000`, (o) => {
    sheet(o, "A4", d);
    o.check("unexpected", o.a, [fixedArea(w * 3000, 1) + " m²", "N", ...scaleWords(d)]);
  });
}
for (let bits = 0; bits < 8; bits++) {
  const hidden = (flag) => (bits & flag ? " hidden" : "");
  run(
    "Hidden-" + bits,
    `paper A3\nscale 1:50${hidden(1)}\nnorth up${hidden(2)}\n${bits & 4 ? "title hidden\n" : ""}dim (0,0)->(1000,0)`,
    (o) => {
      sheet(o, "A3", 50, false, !(bits & 1));
      o.check("unexpected", o.a, [
        "1000",
        ...(bits & 2 ? [] : ["N"]),
        ...(bits & 1 ? [] : ["0", "1 m"]),
        ...(bits & 4 ? [] : ["SCALE", "1:50"]),
      ]);
    },
  );
}
run("Loose", "scale 1:50\ndim (0,0)->(1000,0)", ({ a, check }) =>
  check("unexpected", a, ["1000", "N", "0", "0.5 m", "SCALE", "NOT TO SCALE"]),
);

// Feet and inches are thousandths in the generator. Convert combined once,
// using 127/5 mm per inch. Individual literals in sums round before adding.
const inchesMm = (ft, inch) => Math.floor(((12 * ft + inch) * 127 + 2500) / 5000);
for (let i = 0; i < 64; i++) {
  const ft = 1000 + next(19000),
    inch = i === 0 ? 2500 : 100 + next(11900),
    d = i % 2 ? 50 : 100;
  const a = ft / 1000 + "ft",
    b = inch / 1000 + "in",
    single = inchesMm(ft, inch),
    sum = inchesMm(ft, 0) + inchesMm(0, inch);
  run(
    "Units-" + i,
    `units mm
paper A2
scale 1:${d}
grid 100
dim (0,0)->(${a}${b},0)
dim (0,800)->(-${a}${b},800)
dim (0,1600)->(${a} + ${b},1600)
dim (0,2400)->(3 * 1in,2400)
dim (0,3200)->(12ft6in,3200)
dim (0,4000)->(2.5in,4000)
dim (0,4800)->(0.5in,4800)`,
    (o) => {
      sheet(o, "A2", d);
      o.check("unexpected", o.a, nums([single, single, sum, 75, 3810, 64, 13, "N", ...scaleWords(d)]));
    },
  );
}
const clause = (comma) => (comma ? 'sheet text { decimal "," }' : 'sheet text { decimal "." }');
const basis = "Room areas net of walls (* room outline)";
const openingHeader = ["DOOR & WINDOW SCHEDULE", "TAG", "ROOM(S)", "WIDTH", "TYPE", "HAND"];
const reverseIf = (values, rev) => (rev ? [...values].reverse() : values);
const centSum = (...areas) => (areas.reduce((s, v) => s + Math.floor((v + 5000) / 10000), 0) / 100).toFixed(2);
for (let j = 0; j < 6; j++) {
  const left = 3000 + next(500),
    right = 3200 + next(650),
    width = left + right,
    h = 4500 + next(900);
  const t = 200 + 2 * next(20),
    p = 100 + 2 * next(15),
    half = t / 2;
  const clearL = left - half - p / 2,
    clearR = right - half - p / 2,
    depth = h - t;
  const A = left * h,
    B = right * h,
    na = clearL * depth,
    nb = clearR * depth;
  const comma = j % 2 === 1;
  const windowAt = left + 1500,
    ww = [1000, 1001.25, 1201.5][j % 3];
  for (const [i, turn] of transforms.entries())
    for (const d of [50, 100, 200])
      for (const scope of ["overall", "rooms", "rooms clear", "walls", "all"]) {
        const body = `units mm
paper A1
scale 1:${d}
${clause(comma)}
dims auto ${scope}
schedule rooms
schedule openings sizes
schedule openings
legend
component part() {
  wall id=w exterior thickness ${t} { (0,0) (${width},0) (${width},${h}) (0,${h}) close }
  wall partition thickness ${p} { (${left},0) (${left},${h}) }
  room id=a at (0,0) size ${left}x${h} label "A"
  room id=b at (${left},0) size ${right}x${h} label "B"
  door on w at 1500 width 3ft hinge left swing in
  window on w at ${windowAt} width ${ww}
  dim clear (0,2000)->(${left},2000)
  dim faces (0,3000)->(${width},3000)
}
place part() as wing at (0,0)${turn ? " " + turn : ""}`;
        run(`Pair-${j}-${i}-${d}-${scope.replace(" ", "_")}`, body, (o) => {
          const { check, a } = o;
          sheet(o, "A1", d);
          const swap = i % 2 === 1,
            revX = [2, 3, 4, 5].includes(i),
            revY = [1, 2, 5, 6].includes(i);
          const stamp = (area, c) =>
            fixedArea(area, 1) +
            " m²" +
            (scope === "rooms clear" ? " " + reverseIf([c, depth], swap).join(" × ") + " mm" : "");
          const start = ["A", stamp(na, clearL), "B", stamp(nb, clearR), clearL, width + t];
          const mx = (xs) => xs.map((x) => mark(x, comma));
          check("unexpected", a.slice(0, 6), mx(start));
          const tail = [
            "D01 91.4",
            "W01 " + Math.floor((ww * 100 + 5) / 10) / 100,
            ...rh,
            "01",
            "A",
            fixedArea(A),
            fixedArea(na),
            "02",
            "B",
            fixedArea(B),
            fixedArea(nb),
            "TOTAL",
            centSum(A, B),
            centSum(na, nb),
            ...openingHeader,
            "D01",
            "exterior / A",
            914,
            "hinged",
            i >= 4 ? "right" : "left",
            "W01",
            "B",
            ww,
            "window",
            "-",
            "LEGEND",
            "poche",
            "N",
            ...scaleWords(d),
            basis,
          ];
          check("unexpected", a.slice(-tail.length), mx(tail));
          const mid = a.slice(6, -tail.length);
          const long = reverseIf([left, right], revX);
          let hd = long,
            vd = [h];
          if (scope === "walls") {
            hd = reverseIf([t, clearL, p, clearR, t], revX);
            vd = reverseIf([t, depth, t], revY);
          } else if (scope === "overall") {
            hd = [width + t];
            vd = [h + t];
          } else if (scope === "all") {
            hd = [...long, width + t];
            vd = [h, h + t];
          }
          const normal = swap ? [...vd, ...hd] : [...hd, ...vd];
          let expected = scope === "walls" ? [...normal, ...normal] : normal;
          if (scope === "all") {
            const pier = (n) => Math.floor((n * 1000 + 5) / 10) / 100;
            const cut = reverseIf(
              [1500 - 457 + half, 914, pier(windowAt - ww / 2 - 1957), ww, pier(width + half - windowAt - ww / 2)],
              revX,
            );
            expected = i % 4 < 2 ? [...normal, ...cut, ...hd] : swap ? [...vd, ...cut, ...hd] : [...cut, ...hd, ...vd];
            // A thickness note may wrap or be replaced with individual call-outs.
            // The exterior call-out can also survive beside a complete note (reference 3040).
            const info = mid.slice(expected.length).join(" ").replaceAll(" · ", " ");
            const note = `Wall thickness: exterior ${t} interior ${p}`;
            if (
              info === String(t) &&
              lint(o.src).some((w) => w.code === "W_DIM_THICKNESS_UNPLACED" && w.message.includes(p + " mm"))
            ) {
              counts.set("explained omissions", (counts.get("explained omissions") ?? 0) + 1);
            } else if (![note, `${t} ${note}`, `${p} ${t}`, `${t} ${p}`].includes(info))
              check("unexpected", info, note);
          }
          check("unexpected", scope === "all" ? mid.slice(0, expected.length) : mid, mx(expected));
        });
      }
}

for (let j = 0; j < 12; j++) {
  const comma = j % 2 === 1;
  const [x, y, z, q] = Array.from({ length: 4 }, () => 2010 + 20 * next(45));
  const [A, B, C, Q] = [x, y, z, q].map((n) => n * 500);
  const pair = (val) => [val, val];
  for (const d of [50, 100, 200]) {
    run(
      `Groups-${j}-${d}`,
      `paper A1
scale 1:${d}
${clause(comma)}
schedule rooms schedule rooms schedule outdoor schedule outdoor
zone outer "Outer" {
  room id=a at (0,0) size ${x}x500
  room id=b at (3000,0) size ${y}x500
  outdoor paving id=p at (0,2000) size ${x}x500
  outdoor lawn id=g at (3000,2000) size ${y}x500
  zone sub "Inner" { outdoor deck id=q at (0,3500) size ${q}x500 }
}
outdoor patio id=c at (6000,2000) size ${z}x500
room id=f at (6000,0) size ${z}x500
outdoor lawn at (0,4500) size 1000x1000
legend`,
      (o) => {
        sheet(o, "A1", d);
        const data = [
          ...[A, B, C].map((v) => fixedArea(v, 1) + " m²"),
          ...rh,
          "Outer",
          "01",
          "a",
          ...pair(fixedArea(A)),
          "02",
          "b",
          ...pair(fixedArea(B)),
          "SUBTOTAL",
          ...pair(centSum(A, B)),
          "(no zone)",
          "03",
          "f",
          ...pair(fixedArea(C)),
          "SUBTOTAL",
          ...pair(fixedArea(C)),
          "TOTAL",
          ...pair(centSum(A, B, C)),
          ...oh,
          "Outer",
          "p",
          "paving",
          fixedArea(A),
          "g",
          "lawn",
          fixedArea(B),
          "SUBTOTAL",
          centSum(A, B),
          "Inner",
          "q",
          "deck",
          fixedArea(Q),
          "SUBTOTAL",
          fixedArea(Q),
          "(no zone)",
          "c",
          "patio",
          fixedArea(C),
          "SUBTOTAL",
          fixedArea(C),
          "TOTAL",
          centSum(A, B, C, Q),
          "LEGEND",
          "deck",
          "grass",
          "paving",
          "N",
          ...scaleWords(d),
        ];
        o.check(
          "unexpected",
          o.a,
          data.map((v) => mark(v, comma)),
        );
      },
    );
  }
}
for (const [i, turn] of transforms.entries())
  for (const d of [50, 100, 200]) {
    const comma = d === 100;
    run(
      `Boards-${i}-${d}`,
      `paper A2
scale 1:${d}
${clause(comma)}
component part() { room at (0,0) size 5000x4000 floor boards 140x2400 joint 2.5 along 30 }
place part() as wing at (0,0) ${turn}
legend`,
      (o) => {
        sheet(o, "A2", d);
        const angle = ((i < 4 ? 30 : 150) + (i % 4) * 90) % 180;
        o.check(
          "unexpected",
          o.a,
          ["20.0 m²", "LEGEND", `boards 140x2400, joint 2.5, along ${angle}°`, "N", ...scaleWords(d)].map((v) =>
            mark(v, comma),
          ),
        );
      },
    );
    const t = 200,
      r = 220,
      b = 240,
      l = 260,
      p = 120;
    run(
      `Unequal-${i}-${d}`,
      `paper A2
scale 1:${d}
dims auto walls
component part() {
  wall exterior thickness ${t} { (0,0) (6400,0) }
  wall exterior thickness ${r} { (6400,0) (6400,4800) }
  wall exterior thickness ${b} { (6400,4800) (0,4800) }
  wall exterior thickness ${l} { (0,4800) (0,0) }
  wall partition thickness ${p} { (3000,0) (3000,4800) }
}
place part() as wing at (0,0) ${turn}`,
      (o) => {
        sheet(o, "A2", d);
        const x = reverseIf([l, 3000 - (l + p) / 2, p, 3400 - (p + r) / 2, r], [2, 3, 4, 5].includes(i));
        const y = reverseIf([t, 4800 - (t + b) / 2, b], [1, 2, 5, 6].includes(i));
        const sides = i % 2 ? [...y, ...x] : [...x, ...y];
        o.check("unexpected", o.a, nums([...sides, ...sides, "N", ...scaleWords(d)]));
      },
    );
  }
for (const [i, suffix] of ["", "dim radius w", "dim radius w offset 100", 'dim radius w text "Custom 1.5"'].entries()) {
  run(
    "Radius-" + i,
    `paper A1 scale 1:50 dims auto rooms
sheet text { decimal "," }
wall id=w exterior thickness 200 { (0,0) arc (5000,0) radius 2500.5 }
${suffix}`,
    ({ a, check }) => {
      check("unexpected", a, [
        ...(i === 2 ? ["R2500,5"] : i === 3 ? ["Custom 1.5"] : []),
        "R2500,5",
        "N",
        ...scaleWords(50),
      ]);
    },
  );
}
run("Diameter", "room id=r circle at (0,0) radius 2100.25\ndim diameter r", ({ a, check }) => {
  check("unexpected", a, [(Math.PI * 2.10025 ** 2).toFixed(1) + " m²", "φ4200.5", "N", "0", "1 m"]);
});
run(
  "OpenWalls",
  `paper A2 scale 1:50 dims auto walls
room id=a at (0,0) size 3000x3000
room id=b right-of a size 3000x3000
walls from rooms exterior 200 partition 120 { open between a and b }`,
  ({ a, check }) => {
    const sides = [200, 5800, 200, 200, 2800, 200];
    check("unexpected", a, nums(["8.0 m²", "8.0 m²", ...sides, ...sides, "N", ...scaleWords(50), basis]));
  },
);
run(
  "ImperialSize",
  `paper A2 scale 1:50 dims auto rooms clear
walls from rooms exterior 8in partition 4in
room at (0,0) size 12ft6inx10ft`,
  ({ a, check }) => {
    const x = 3810 - 203,
      y = 3048 - 203;
    check("unexpected", a, [fixedArea(x * y, 1) + " m² 3607 × 2845 mm", "3810", "3048", "N", ...scaleWords(50), basis]);
  },
);
run(
  "Union",
  `schedule rooms
room id=a at (0,0) size 3000x4000
room id=b at (2000,0) size 3000x4000`,
  ({ a, check }) => {
    check("unexpected", a, [
      "12.0 m²",
      "12.0 m²",
      ...rh,
      "01",
      "a",
      "12.00",
      "12.00",
      "02",
      "b",
      "12.00",
      "12.00",
      "TOTAL",
      "20.00",
      "20.00",
      "N",
      "0",
      "1 m",
    ]);
  },
);
run(
  "Fixture",
  `paper A2 scale 1:50 schedule fixtures
room id=a at (0,0) size 4000x4000 label "A"
furniture wc at (100,100) in a
furniture toilet at (1500,100) in a
furniture basin at (2500,100) in a
furniture floor_lamp at (3400,100) in a
legend all`,
  ({ a, check }) => {
    check("unexpected", a, [
      "A",
      "16.0 m²",
      "FIXTURE SCHEDULE",
      "ROOM",
      "FAMILY",
      "LABEL",
      "COUNT",
      "A",
      "wc",
      "-",
      "2",
      "A",
      "basin",
      "-",
      "1",
      "TOTAL",
      "3",
      "LEGEND",
      "wc",
      "toilet",
      "basin",
      "floor_lamp",
      "N",
      ...scaleWords(50),
    ]);
  },
);
run(
  "Quantities",
  `paper A3 scale 1:50 height 3000
wall id=w exterior thickness 200 material brick { (0,0) (5000,0) (5000,4000) (0,4000) close }
room id=a at (0,0) size 5000x4000
door on w at 1500 width 3ft
window on w at 3500 width 1250
legend`,
  ({ a, src, check }) => {
    check("unexpected", a, ["18.2 m²", "LEGEND", "brick", "N", ...scaleWords(50), basis]);
    check("unexpected", csv(src, 10), [
      ",walls,exterior,,count,1",
      ",walls,exterior,,length_centreline_mm,18000",
      ",walls,exterior,,length_face_mm,36000",
      ",walls,exterior,,face_area_before_openings_m2,108",
      ",rooms,a,,perimeter_centreline_mm,18000",
      ",rooms,a,,perimeter_net_mm,17200",
      ",rooms,a,,area_net_m2,18.24",
      ",rooms,a,,area_centreline_m2,20",
      ",floor,storey,,floor_area_net_m2,18.24",
      ",floor,storey,,waste_pct,10",
      ",floor,storey,,floor_area_with_waste_m2,20.06",
      ",doors,hinged,914,count,1",
      ",windows,window,1250,count,1",
    ]);
  },
);
run(
  "Levels",
  `paper A3 schedule openings sizes
title { project "P" number "P.1" }
level 2 "High" { wall id=w exterior thickness 200 { (0,0) (20000,0) } window on w at 4000 width 1200 }
level -1 "Low" { wall id=w exterior thickness 200 { (0,0) (4000,0) } window on w at 2000 width 900 }`,
  ({ result, check }) => {
    check(
      "unexpected",
      result.pages?.map((p) => p.level),
      [-1, 2],
    );
    for (const [i, page] of result.pages.entries()) {
      sheet({ svg: page.svg, check }, "A3", 100);
      const w = i ? 1200 : 900;
      check("unexpected", words(page.svg), [
        "W01 " + w / 10,
        ...openingHeader,
        "W01",
        "-",
        String(w),
        "window",
        "-",
        "N",
        "0",
        "2 m",
        "PROJECT",
        "P",
        "DRAWING NO.",
        "P.1",
        "SCALE",
        "1:100",
        "LEVEL",
        i ? "2 — High" : "-1 — Low",
      ]);
    }
  },
);
if (!select) {
  const negatives = [
    ...["units ft", "units in", "units imperial", 'callout "One" on r', "schedule materials"].map((b) => [
      b,
      "E_PARSE",
    ]),
    ...["1/2in", "6in12ft", "12ft6", `12'6"`, "1ft1/2in"].map((x) => [`dim (0,0)->(${x},0)`, "E_IMPERIAL_FORM"]),
    ...["1:0", "0:1"].map((s) => ["paper A4 scale " + s, "E_NON_FINITE"]),
  ];
  for (const [b, code] of negatives) {
    const result = compile(`plan "Test" { ${b} room id=r at (0,0) size 4000x3000 }`);
    if (result.svg || !result.diagnostics.some((d) => d.code === code))
      throw Error("Unexpected acceptance or diagnostic: " + b);
  }
  console.log("Rejections checked (no drawing)", negatives.length);
}
for (const kind of ["door", "window"])
  for (const n of [1, 9, 10, 99, 100]) {
    run(
      `Tags-${kind}-${n}`,
      `paper A0 scale 1:200
schedule openings sizes
wall id=w exterior thickness 200 { (0,0) (${n * 1600},0) }
for i in 0..${n} { ${kind} on w at (800 + 1600 * i) width (900 + i) }`,
      (o) => {
        sheet(o, "A0", 200);
        const door = kind === "door";
        const ids = Array.from(
          { length: n },
          (_, i) => (door ? "D" : "W") + String(i + 1).padStart(n < 100 ? 2 : 3, "0"),
        );
        const tags = ids.map((id, i) => id + " " + (900 + i) / 10);
        const rows = ids.flatMap((id, i) => [
          id,
          door ? "exterior" : "-",
          String(900 + i),
          door ? "hinged" : "window",
          door ? "left" : "-",
        ]);
        o.check("unexpected", o.a, [...tags, ...openingHeader, ...rows, "N", ...scaleWords(200)]);
      },
    );
  }
// These probes record current behavior separately. A change needs review of
// the contract before it can be called a regression or a fix.
run(
  "U-axes",
  `dims auto rooms
axes { x at -500, 4500 }
room at (0,0) size 4000x3000`,
  ({ a, check }) => check("unexpected", a, ["1", "2", "12.0 m²", "3000", "N", "0", "1 m"]),
);
run(
  "U-arc",
  `dims auto walls
wall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 }`,
  ({ a, check }) => check("unexpected", a, ["N", "0", "1 m"]),
);
run(
  "U-open",
  `schedule openings
room id=a at (0,0) size 3000x3000
room id=b right-of a size 3000x3000
walls from rooms exterior 200 partition 120 { open between a and b }
dim clear (0,1500)->(3000,1500)`,
  ({ a, check }) => check("unexpected", a, ["8.0 m²", "8.0 m²", "2840", ...openingHeader, "N", "0", "1 m", basis]),
);

if (!seen.size) throw Error("No such case");
if (mode !== "--source") console.log({ seed, ran, bad, unexpected, counts: Object.fromEntries(counts) });
if (unexpected) process.exitCode = 1;
