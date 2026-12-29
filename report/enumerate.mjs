// Finite, independent anchor oracle. For these rectangles without doors or
// windows: try all face/slot/size combinations. Optional items are unnecessary.
import assert from "node:assert/strict";
import { finish, compile, resolvePlan, lint, LINT_CODE_LAYERS } from "../dist/index.js";
import { box, overlap, geometry } from "./geometry.mjs";
const rows = {
  office: [
    ["desk", 1400, 700],
    ["desk", 1200, 600],
  ],
  living: [
    ["sofa", 2000, 900],
    ["sofa", 1600, 900],
  ],
  bedroom: [
    ["bed", 1500, 2000],
    ["bed", 900, 2000],
  ],
  dining: [
    ["dining_table", 1800, 1500],
    ["dining_table", 1400, 1300],
  ],
  wc: [["wc", 400, 700]],
};
const slots = [
  ["top-left", "top", "top-right"],
  ["top-right", "right", "bottom-right"],
  ["bottom-left", "bottom", "bottom-right"],
  ["top-left", "left", "bottom-left"],
];

function* choices([piece, a, d], W, H) {
  const table = piece === "dining_table";
  const inset = table ? 600 : 0;
  const strip = ["wc", "basin"].includes(piece) ? 450 : 0;
  for (let t = 0; t < 4; t++) {
    const [w, h] = t % 2 ? [d, a] : [a, d];
    function at(x, y, anchor) {
      return {
        text: "furniture " + piece + " in r anchor " + anchor + " size " + w + "x" + h + " rotate " + t * 90,
        rect: [x, y, x + w, y + h],
        reserved: [
          x - (t === 1 ? strip : 0),
          y - (t === 2 ? strip : 0),
          x + w + (t === 3 ? strip : 0),
          y + h + (t === 0 ? strip : 0),
        ],
      };
    }
    if (table && t < 2) yield at((W - w) / 2, (H - h) / 2, "center");
    for (const [i, name] of slots[t].entries()) {
      if (table && i !== 1) continue;
      const along = t % 2 ? H : W;
      const start = [100, (along - a) / 2, along - 100 - a][i];
      const [x, y] = [
        [start, 100 + inset],
        [W - 100 - d - inset, start],
        [start, H - 100 - d - inset],
        [100 + inset, start],
      ][t];
      yield at(x, y, name + " flush" + (inset ? " inset " + inset : ""));
    }
  }
}

function counts(s) {
  const c = compile(s);
  assert.equal(c.errors.length, 0, s);
  return [[...c.diagnostics, ...lint(s)], lint(s, { profile: "accessibility-advisory" })].map((ds) => {
    const m = {};
    for (const { code } of ds) if (LINT_CODE_LAYERS[code] !== "drafting") m[code] = (m[code] ?? 0) + 1;
    return m;
  });
}
let tuples = 0,
  measured = 0,
  baseline,
  lastNote;
function compare(use, W, H, mode) {
  const grid = mode === "grid";
  const x = W / 2 - 100,
    y = H / 2 - 100;
  const column = mode === "column" ? [x, y, x + 200, y + 200] : null;
  const s = [
    'plan "P" {',
    ...(grid ? ["grid 200"] : []),
    "room id=r at (0,0) size " + W + "x" + H + " uses " + use,
    "walls from rooms exterior 200 partition " + (grid ? 200 : 100),
    ...(column ? ["column at (" + x + "," + y + ") size 200x200"] : []),
    "}",
  ].join("\n");
  const before = counts(s);
  const suitable = (p) =>
    p.reserved[0] >= 100 &&
    p.reserved[1] >= 100 &&
    p.reserved[2] <= W - 100 &&
    p.reserved[3] <= H - 100 &&
    (!column || !overlap(column, p.reserved));
  let pass = 0,
    witness;
  for (const spec of rows[use])
    for (const a of choices(spec, W, H)) {
      for (const b of use === "wc" ? choices(["basin", 600, 450], W, H) : [null]) {
        tuples++;
        if (!suitable(a) || (b && (!suitable(b) || overlap(a.reserved, b.rect) || overlap(a.rect, b.reserved))))
          continue;
        const list = b ? [a, b] : [a];
        const text = list.map((p) => p.text).join("\n");
        const candidate = s.replace("}", text + "\n}");
        measured++;
        if (counts(candidate).some((row, i) => Object.entries(row).some(([key, n]) => n > (before[i][key] ?? 0))))
          continue;
        const ir = resolvePlan(candidate).ir;
        assert.deepEqual(
          ir.elements.filter((e) => e.kind === "furniture").map(box),
          list.map((p) => p.rect),
          text,
        );
        assert.deepEqual(geometry(ir), [], text);
        witness ??= text;
        pass++;
      }
    }
  const a = finish(s, { only: "furnish" }),
    b = finish(s);
  assert.equal(
    a.changed,
    b.changes.some((c) => c.stage === "furnish"),
  );
  for (const [result, opts] of [
    [a, { only: "furnish" }],
    [b, {}],
  ]) {
    assert.deepEqual(geometry(resolvePlan(result.source).ir), []);
    assert.equal(finish(result.source, opts).source, result.source);
  }
  const state = a.changed ? (pass ? "bothFit" : "stageOnly") : pass ? "miss" : "bothEmpty";
  if (state === "miss" || state === "stageOnly" || process.argv[2] === [use, W, H, mode].join("-"))
    console.log(JSON.stringify({ s, state, pass, witness, notes: a.unresolved.map((n) => n.reason) }));
  lastNote = a.unresolved.map((n) => n.reason).join(" ");
  return state;
}
const result = {},
  unnamedColumn = [];
let total = 0;
for (const use of Object.keys(rows)) {
  const stats = {};
  result[use] = stats;
  for (const W of [1200, 1600, 2000, 2400])
    for (const H of [1400, 1800, 2200]) {
      for (const mode of use === "office" ? ["plain", "column", "grid"] : ["plain", "column"]) {
        const state = compare(use, W, H, mode);
        if (mode === "plain") baseline = state;
        // A single required item, and a clean witness in the matching
        // uncolumned room. Check whether the new reason names the blocker.
        if (
          mode === "column" &&
          use !== "wc" &&
          state === "bothEmpty" &&
          baseline === "bothFit" &&
          lastNote.includes("no position") &&
          !lastNote.includes("column")
        )
          unnamedColumn.push([use, W, H]);
        stats[state] = (stats[state] ?? 0) + 1;
        total++;
      }
    }
}
console.log(JSON.stringify({ total, tuples, measured, result, unnamedColumn }));
