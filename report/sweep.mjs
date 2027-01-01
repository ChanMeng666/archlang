// Run with node --import tsx report/sweep.mjs [case number | first last].
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { compile, lint, describe, planToJson, planJsonToArch, repair, toDxf, toPdf } from "../dist/index.js";
import { scaleSource } from "../src/cli/transform.ts";
import { compareScaled } from "../src/cli/transform-check.ts";

import { generate, ring } from "./plans.mjs";

const xy = (p) => [p.x, p.y];
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const edges = (pts) => pts.map((p, i) => [p, pts[(i + 1) % pts.length]].sort().join("|")).sort();
const match = (rings, ps) => rings.some((r) => eq(edges(r), edges(ps)));
const selected = (id) => /^(unit\.)?t\d*$/.test(id);
function jsonRings(json) {
  return json.furniture
    .filter((f) => selected(f.id))
    .map((f) => f.polygon?.map(xy) ?? ring([f.x, f.y, f.width, f.height]));
}

// Read LINEs in world space, expanding the counter symbol's quarter-turned block.
function dxfEdges(scene) {
  const lines = toDxf(scene).split("\n");
  const set = new Set(),
    blocks = new Map();
  let block,
    entity = {};
  const add = (points) => set.add(points.sort().join("|"));
  for (let i = 0; i < lines.length - 1; i += 2) {
    if (lines[i] === "0") {
      const e = entity;
      if (e[0] === "BLOCK") {
        block = [];
        blocks.set(e[2], block);
      } else if (e[0] === "ENDBLK") block = undefined;
      if (e[0] === "LINE" && e[8] === "A-FURN") {
        const pair = [
          [+e[10], -e[20]],
          [+e[11], -e[21]],
        ];
        if (block) block.push(pair);
        else add(pair);
      }
      if (e[0] === "INSERT" && e[8] === "A-FURN") {
        for (const pair of blocks.get(e[2]) ?? []) {
          add(
            pair.map(([x, y]) => {
              for (let deg = 0; deg < Number(e[50] ?? 0); deg += 90) [x, y] = [y, -x];
              return [x + Number(e[10]), y - Number(e[20])];
            }),
          );
        }
      }
      entity = {};
    }
    entity[lines[i]] = lines[i + 1];
  }
  return set;
}
async function pdfPaths(scene) {
  const bytes = Buffer.from(await toPdf(scene)).toString("latin1");
  assert(bytes.startsWith("%PDF-"));
  const paths = [];
  for (const stream of bytes.matchAll(/\bstream\n([\s\S]*?)\nendstream/g)) {
    const content = inflateSync(Buffer.from(stream[1], "latin1")).toString("latin1");
    if (!content.includes(" cm\n")) continue;
    for (const path of content.matchAll(/^([-\d.]+ [-\d.]+ m\n(?:[-\d.]+ [-\d.]+ l\n)+)h$/gm))
      paths.push(
        path[1]
          .trim()
          .split("\n")
          .map((s) => s.split(" ").slice(0, 2).map(Number)),
      );
  }
  return paths;
}
const relevant =
  /^W_(FURNITURE_(OVERLAP|WALL_COLLISION|ON_STAIR|ON_VOID|OVER_WINDOW)|FIXTURE_WRONG_ROOM|FURN_CLEAR_FRONT|SWING_OBSTRUCTED|DOORWAY_BLOCKED|EXIT_APPROACH_BLOCKED|HOB_NO_LANDING|PATH_TOO_NARROW|ROOM_NO_CLEAR_PATH)$/;
const codes = (src) =>
  [
    ...new Set(
      lint(src)
        .map((d) => d.code)
        .filter((code) => relevant.test(code)),
    ),
  ].sort();
function facts(src) {
  const desc = describe(src, { facts: ["clearances"] });
  const level = desc.levels?.at(-1) ?? desc;
  return {
    outline: level.furniture.filter((f) => selected(f.id) && f.polygon).map((f) => f.polygon.map(xy)),
    clear: level.furniture.find((f) => f.id === "f")?.clear?.front?.measured,
    approach: level.clearances.doorways.map((d) => [!!d.approach?.blocked_by, d.stretch?.clear_mm]),
    walk: level.circulation?.rooms,
  };
}
async function inspect({ src, expected }, polygon) {
  const built = compile(src);
  assert.deepEqual(built.errors, [], src + JSON.stringify(built.errors));
  const scene = built.pages?.at(-1).scene ?? built.scene;
  const checks = [];
  let scale = "ok";
  const check = (pass, key) => {
    if (!pass) checks.push(key);
  };
  const report = codes(src),
    { outline, ...measure } = facts(src);
  check(eq(outline, polygon ? expected : []), "describe points");
  const docs = planToJson(src);
  const doc = docs.pages?.at(-1).json ?? docs.json;
  check(eq(jsonRings(doc).map(edges), expected.map(edges)), "Plan JSON points");
  const back = planJsonToArch(JSON.parse(JSON.stringify(doc)));
  if (!back.source || compile(back.source).errors.length) checks.push("JSON refused");
  else {
    const replay = planToJson(back.source).json;
    check(eq(jsonRings(replay), jsonRings(doc)), "JSON replay");
    check(eq(codes(back.source), report), "JSON lint");
    check(eq(facts(back.source), { outline, ...measure }), "JSON facts");
  }
  const repaired = repair(src);
  const after = planToJson(repaired.source);
  if (polygon) check(eq(jsonRings(after.pages?.at(-1).json ?? after.json), expected), "outline moved");
  const draft = scaleSource(src, "2");
  if (!draft.source) checks.push("scale draft");
  else {
    const proof = compareScaled(src, draft.source, 2);
    if (!proof.ok) scale = proof.reason;
    const scaled = planToJson(draft.source);
    if (scaled.json) {
      const result = jsonRings(scaled.pages?.at(-1).json ?? scaled.json);
      if (polygon)
        check(
          eq(
            result,
            expected.map((ps) => ps.map(([x, y]) => [2 * x, 2 * y])),
          ),
          "scale points",
        );
      else
        check(
          result.every((ps, i) =>
            eq(
              edges(ps.map(([x, y]) => [x - ps[0][0], y - ps[0][1]])),
              edges(jsonRings(doc)[i].map(([x, y]) => [x - jsonRings(doc)[i][0][0], y - jsonRings(doc)[i][0][1]])),
            ),
          ),
          "fixed size",
        );
    } else checks.push("scaled invalid");
  }
  const lines = dxfEdges(scene),
    paths = await pdfPaths(scene);
  check(
    expected.every((ps) => edges(ps).every((e) => lines.has(e))),
    "DXF",
  );
  check(
    expected.every((ps) => match(paths, ps)),
    "PDF",
  );
  return {
    report,
    measure,
    checks,
    scale,
    remaining: repaired.source === src ? report : codes(repaired.source),
    notes: repaired.unresolved.filter((u) => selected(u.id)).map((u) => u.reason),
  };
}

const start = Number(process.argv[2] ?? 1),
  end = Number(process.argv[3] ?? process.argv[2] ?? Infinity);
const counts = {},
  scale = {},
  diff = {},
  seen = new Set();
let total = 0,
  controls = 0;
function record(k, i) {
  diff[k] ??= { n: 0, examples: [] };
  const row = diff[k];
  row.n++;
  if (row.examples.length < 4) row.examples.push(i);
}
for (const { index, shape, scene, forms } of generate()) {
  if (index < start || index > end) continue;
  assert(!seen.has(forms[0].src), "duplicate " + index);
  seen.add(forms[0].src);
  const results = [];
  for (const f of forms) {
    if (start === end) console.log(f.src);
    const r = await inspect(f, results.length === 0);
    if (start === end) console.log(JSON.stringify(r));
    for (const name of r.checks) record((results.length ? "control " : "polygon ") + name, index);
    const verdict = (results.length ? "control " : "polygon ") + r.scale;
    scale[verdict] = (scale[verdict] ?? 0) + 1;
    results.push(r);
  }
  const [a, ...refs] = results;
  for (const code of new Set(results.flatMap((r) => r.report))) {
    const has = (r) => r.report.includes(code);
    if (refs.every((r) => has(r) !== has(a))) record(scene + " " + code + (has(a) ? " extra" : " missing"), index);
  }
  for (const field of ["clear", "approach", "walk"]) {
    if (
      refs.every((r) => eq(r.measure[field], refs[0].measure[field])) &&
      !eq(a.measure[field], refs[0].measure[field])
    )
      record(scene + " " + field, index);
  }
  for (const code of [
    "W_FURNITURE_OVERLAP",
    "W_FURNITURE_WALL_COLLISION",
    "W_SWING_OBSTRUCTED",
    "W_DOORWAY_BLOCKED",
    "W_FURNITURE_ON_STAIR",
    "W_FIXTURE_WRONG_ROOM",
  ]) {
    if (
      a.remaining.includes(code) !==
      a.notes.some((s) => s.includes(code) || (code === "W_FURNITURE_OVERLAP" && s.includes("overlaps column")))
    )
      record(scene + " repair " + code, index);
  }
  if (refs.every((r) => eq(r.remaining, refs[0].remaining)) && !eq(a.remaining, refs[0].remaining))
    record(scene + " post-repair differences", index);
  counts[shape] = (counts[shape] ?? 0) + 1;
  total++;
  controls += refs.length;
  if (total % 256 === 0) console.error("checked", total);
}
assert(total > 0);
console.log(JSON.stringify({ total, controls, counts, scale, diff }, null, 2));
