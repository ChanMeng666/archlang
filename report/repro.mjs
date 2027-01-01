// Run node report/repro.mjs for observations or node report/repro.mjs 1 [control] for source.
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { compile, describe, lint, planJsonToArch, planToJson, repair, toDxf, toPdf } from "../dist/index.js";

const plan = (body) => `plan "Kitchen" {\n${body}\n}\n`;
const place = (body, i) =>
  plan(
    `component kit() {\n${body}\n}\nplace kit() as u at (5000,5000) rotate ${90 * (i % 4)}${i >= 4 ? " mirror x" : ""}`,
  );
const overlap = "W_FURNITURE_OVERLAP";
const sides = "W_FURN_CLEAR_SIDES";
const seat = "W_SEAT_FACING_AWAY";
const typo = "W_UNKNOWN_FURNITURE";
const warnings = (src, code) => lint(src).filter((d) => d.code === code);
const has = (src, code) => warnings(src, code).length > 0;
const diagnoses = (src, code) => compile(src).diagnostics.some((d) => d.code === code);
const notes = (src) => repair(src).unresolved.map((u) => u.id);
const clear = (src, index = 0) => describe(src).furniture[index].clear;
const low = (src) => describe(src, { facts: ["clearances"] }).clearances.low_units ?? [];
const L = "furniture island id=i polygon (0,0) (2000,0) (2000,400) (400,400) (400,2000) (0,2000)";
const pieces = "furniture island id=i at (0,0) size 400x2000\nfurniture island id=j at (400,0) size 1600x400";
const box = "furniture island id=i polygon (0,0) (1000,0) (1000,600) (0,600)";
const tile = "furniture island id=i at (0,0) size 1000x600";
const chair = "\nfurniture chair at (500,900) size 400x400 facing i";
const arm = "furniture island id=a polygon (0,0) (1800,0) (1800,600) (600,600) (600,1200) (0,1200)\n";
const side = "furniture bench id=b at (0,0) size 1000x1800 clear right 700 allow island within 500\n";
const corner =
  "furniture bench id=a at (0,0) size 1000x1000 clear front 800 clear right 800 clear corners\nfurniture bench id=b at (1500,2500) size 300x400 rotate 180 clear front 700\n";
const small = (y) => `furniture island id=i polygon (1500,${y}) (1800,${y}) (1800,${y + 300}) (1500,${y + 300})`;
const rooms = "room id=a at (0,0) size 4000x3000 uses dining\nroom id=b at (0,3000) size 4000x3000 uses storage\n";
const opening = "wall id=w interior thickness 100 { (0,0) (4000,0) }\nopening on w at 2000 width 2600\n";
const stretch = (src) => describe(src, { facts: ["clearances"] }).clearances.doorways[0].stretch.clear_mm;
const glass = "wall id=w exterior thickness 200 { (0,0) (4000,0) }\nwindow on w at 2500 width 1000 sill 0\n";
const tv = "\nfurniture tv at (100,100) size 600x300";
const c1 = "\ncolumn id=c at (999,100) size 300x300";
const post = "\ncolumn at (399.5,800) size 500x500";
const tangent = "\nfurniture chair at (-200,700) size 400x400 rotate 180";
const hob = "furniture hob at (0,0) size 600x600\nfurniture range_hood ";
// Each pair uses the outline first. A frame is counted when the observation recurs.
const cases = [
  [
    arm + "furniture island id=b polygon (600,0) (1800,0) (1800,600) (1200,600) (1200,1200) (600,1200)",
    arm + "furniture island id=b at (600,0) size 1200x600\nfurniture island id=c at (600,600) size 600x600",
    (a, b) => !has(a, overlap) && !notes(a).length && has(b, overlap),
    (a, b) => ({ lint: [has(a, overlap), has(b, overlap)], unresolved: notes(a) }),
  ],
  [
    L + chair,
    pieces + chair,
    (a, b) => diagnoses(a, "E_FACING_TIE") && !compile(b).errors.length,
    (a, b) => ({ errors: compile(a).errors, control: describe(b).furniture.at(-1) }),
  ],
  [
    side + "furniture island id=i polygon (1100,0) (2300,0) (2300,1500) (1800,1500) (1800,400) (1100,400)",
    side + "furniture island id=i at (1100,0) size 1200x400\nfurniture island id=j at (1800,400) size 500x1100",
    (a, b) => has(a, sides) && !has(b, sides),
    (a, b) => ({ right: [clear(a).right, clear(b).right], hint: warnings(a, sides)[0]?.hints }),
  ],
  [
    corner + small(1500),
    corner + "furniture island id=i at (1500,1500) size 300x300",
    (a, b) =>
      warnings(a, sides)[0]?.hints?.[0]?.startsWith('Move "u.i"') &&
      !warnings(b, sides)[0]?.hints?.[0]?.startsWith('Move "u.i"'),
    (a, b) => {
      const moved = plan(corner + small(1800));
      return {
        hints: [a, b].map((t) => warnings(t, sides)[0]?.hints),
        after: lint(moved).map((d) => d.code),
        front: [clear(a, 1), clear(moved, 1)],
      };
    },
  ],
  [
    rooms + "furniture island polygon (100,2400) (3900,2400) (3900,3000) (700,3000) (700,3600) (100,3600)",
    rooms + "furniture island at (100,2400) size 600x1200\nfurniture island at (700,2400) size 3200x600",
    (a, b) => !has(a, "W_BOUNDARY_NO_WALL") && has(b, "W_BOUNDARY_NO_WALL"),
    (a, b) => ({ boundary: [a, b, plan(rooms)].map((t) => has(t, "W_BOUNDARY_NO_WALL")) }),
  ],
  [
    opening + "furniture island id=i polygon (800,100) (1400,100) (1400,349) (3100,349) (3100,900) (800,900)",
    opening + "furniture island id=i at (800,100) size 600x800\nfurniture island id=j at (1400,349) size 1700x551",
    (a, b) => has(a, "W_DOORWAY_BLOCKED") && !has(b, "W_DOORWAY_BLOCKED") && stretch(a) === 200 && stretch(b) === 1900,
    (a, b) => ({
      clear: [stretch(a), stretch(b)],
      unresolved: notes(a),
      shifted: [348, 350].map((y) =>
        [a, b].map((t) => stretch(t.replaceAll(",349)", "," + y + ")").replace("1700x551", "1700x" + (900 - y)))),
      ),
    }),
  ],
  [
    glass + "furniture island polygon (0,100) (500,100) (500,250) (3500,250) (3500,800) (0,800)",
    glass + "furniture island at (0,100) size 500x700\nfurniture island at (500,250) size 3000x550",
    (a, b) => has(a, "W_FURNITURE_OVER_WINDOW") && !has(b, "W_FURNITURE_OVER_WINDOW"),
    (a, b) => ({ low_units: [low(a), low(b)] }),
  ],
  [
    box.replace("island", "tv_unit") + tv,
    tile.replace("island", "tv_unit") + tv,
    (a, b) => [a, b].every((t) => warnings(t, overlap)[0]?.hints?.[0]?.includes("already draws")),
    (a, b) => ({
      hint: warnings(a, overlap)[0]?.hints,
      hostPrimitives: [a, b].map((t) => compile(t.replace(tv, "")).scene.nodes.map((n) => n.prim.t)),
    }),
  ],
  [
    L + post,
    pieces + post,
    (a, b) => has(a, overlap) && !has(b, overlap),
    (a, b) => ({
      column: [a, b].map((s) => warnings(s, overlap).map((d) => d.message)),
      bench: [a, b].map((s) => has(s.replace("column at (399.5", "furniture bench at (399"), overlap)),
    }),
  ],
  [
    box + c1,
    tile + c1,
    (a, b) => [a, b].every((s) => has(s, overlap)) && notes(a).includes("plan") && notes(b).includes("u.i"),
    (a, b) => ({ ids: [notes(a), notes(b)], deeper: notes(a.replace("(999,", "(998,")) }),
  ],
  [
    box.replace("island", "table") + tangent,
    tile.replace("island", "table") + tangent,
    (a, b) => !has(a, seat) && has(b, seat),
    (a, b) => ({
      tangent: [a, b].map((s) => has(s, seat)),
      atReach: [a, b].map((s) => has(s.replace(tangent, "\nfurniture chair at (300,1200) size 400x400"), seat)),
    }),
  ],
  [
    box.replace("island", "islnd"),
    tile.replace("island", "islnd"),
    (a, b) => !diagnoses(a, typo) && diagnoses(b, typo),
    (a, b) =>
      Object.fromEntries(
        ["islnd", "conter", "fridg", "WC"].map((word) => [
          word,
          [a, b].map((s) => diagnoses(s.replace("islnd", word), typo)),
        ]),
      ),
  ],
  [box, tile, null, jsonTypes],
  [
    hob + "polygon (0,0) (600,0) (600,600) (0,600)",
    hob + "at (0,0) size 600x600",
    null,
    async (a, b) => ({ hood: await Promise.all([a, b].map(paint)) }),
  ],
];

function jsonTypes(a, b) {
  return ["x", "y", "width", "height"].map((key) => [
    key,
    ...[a, b].map((s) => {
      const doc = planToJson(s).json;
      assert.deepEqual(planJsonToArch(doc).diagnostics, []);
      const row = doc.furniture[0];
      if (row.polygon) for (const k of ["x", "y", "width", "height"]) delete row[k];
      row[key] = "bad";
      const result = planJsonToArch(doc);
      return { accepted: !!result.source, codes: result.diagnostics.map((d) => d.code) };
    }),
  ]);
}
async function paint(src) {
  const { scene } = compile(src);
  const pdf = Buffer.from(await toPdf(scene)).toString("latin1");
  const paths = [];
  for (const m of pdf.matchAll(/\bstream\n([\s\S]*?)\nendstream/g)) {
    const text = inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
    if (!text.includes(" cm\n")) continue;
    for (const path of text.matchAll(/^0 0 m\n600 0 l\n600 600 l\n0 600 l\nh\n[\s\S]*?\n([BS])\n/gm))
      paths.push(path[1]);
  }
  return { pdfPaint: paths, dashedDXF: toDxf(scene).includes("\n6\nDASHED\n"), overlap: has(src, overlap) };
}
if (process.argv[2]) {
  const row = cases[Number(process.argv[2]) - 1];
  assert(row, "Use the finding number in REPORT.md");
  process.stdout.write(plan(row[process.argv[3] === "control" ? 1 : 0]));
} else {
  for (const [i, [left, right, test, details]] of cases.entries()) {
    const a = plan(left),
      b = plan(right);
    assert.deepEqual(compile(b).errors, []);
    if (i !== 1) assert.deepEqual(compile(a).errors, []);
    const hits = [];
    if (test)
      for (let frame = 0; frame < 8; frame++) {
        const first = place(left, frame),
          second = place(right, frame);
        assert.deepEqual(compile(second).errors, []);
        if (i !== 1) assert.deepEqual(compile(first).errors, []);
        if (test(first, second)) hits.push(frame);
      }
    console.log(JSON.stringify({ finding: i + 1, ...(test ? { frames: hits } : {}), observed: await details(a, b) }));
  }
}
