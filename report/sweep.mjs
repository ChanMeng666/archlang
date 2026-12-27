// Run from the checkout with node report/sweep.mjs after npm run build.
// No temp files. --examples logs one input per signal for triage.
import { spawnSync } from "node:child_process";
import { strict as assert } from "node:assert";
import {
  applyFixes,
  compile,
  finish,
  lint,
  proveWhileFixes,
  LINT_CODE_LAYERS,
  repair,
  resolvePlan,
} from "../dist/index.js";

const seed = 0x114da53;
let state = seed;
function int(lo, hi) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return lo + Math.floor((state / 2 ** 32) * (hi - lo + 1));
}
const pick = (list) => list[int(0, list.length - 1)];
const counts = {},
  offers = {},
  signals = {};
function count(obj, k) {
  obj[k] = (obj[k] ?? 0) + 1;
}
function signal(k, s, detail) {
  if (!signals[k] && process.argv.includes("--examples")) console.log(k, s, detail);
  count(signals, k);
}

const diags = (s) => [...compile(s, { noCache: true }).diagnostics, ...lint(s)];
const errors = (ds) => ds.filter((d) => d.severity === "error").map((d) => d.code);
const name = (d) => [d.level ?? "-", d.code].join("/");
function excess(before, after) {
  const remaining = before.map(name);
  return after.filter((d) => {
    const at = remaining.indexOf(name(d));
    if (at < 0) return true;
    remaining.splice(at, 1);
    return false;
  });
}
// Independent replacement by descending original offsets (UTF-16 per diagnostics.ts).
function splice(s, edits) {
  let limit = s.length;
  for (const {
    span: { start, end },
    newText,
  } of [...edits].sort((a, b) => b.span.start - a.span.start)) {
    assert(0 <= start && start <= end && end <= limit);
    s = s.slice(0, start) + newText + s.slice(end);
    limit = start;
  }
  return s;
}
const mas = "machine-applicable";
const review = "maybe-incorrect";
const pieces = (s) => {
  const { ir, levels } = resolvePlan(s);
  return (levels.length ? levels : [{ ir }]).flatMap(({ ir, level }) =>
    ir.elements.filter((e) => e.kind === "furniture").map((e) => ({ level, ...e })),
  );
};
const stamp = "# 旁注 🏠";
const seen = new Set(),
  cliSamples = new Map();
function run(group, body, opts = {}) {
  const n = seen.size;
  const s = `plan "图${n}" {\n${stamp}\n${body}\n}\n`.replaceAll("\n", n % 3 ? "\n" : "\r\n");
  assert(!seen.has(s));
  seen.add(s);
  count(counts, group);
  const before = diags(s);
  if (group === "while")
    for (const p of proveWhileFixes(s)) {
      const d = before.find((d) => d.code === "W_WHILE_DEPRECATED" && d.span.start === p.span.start);
      assert(d);
      before[before.indexOf(d)] = { ...d, fixes: [p.fix] };
    }
  if (group !== "spelling" && before.some((d) => d.code === "E_PARSE")) signal(group + " unexpected parse", s, before);
  for (const d of before)
    for (const f of d.fixes ?? []) {
      assert(!f.file);
      const sampleKey = d.code + " " + f.applicability;
      count(offers, sampleKey);
      if (!cliSamples.has(sampleKey)) cliSamples.set(sampleKey, s);
      const auto = applyFixes(s, [f]);
      if (f.applicability !== mas) assert.equal(auto.output, s);
      if (![mas, review].includes(f.applicability)) {
        assert.equal(applyFixes(s, [f], { maxApplicability: review }).output, s);
        continue;
      }
      const t = splice(s, f.edits);
      assert.equal(applyFixes(s, [f], { maxApplicability: review }).output, t);
      assert(t.includes(stamp));
      const after = diags(t);
      const key = group + " " + d.code;
      if (after.filter((x) => name(x) === name(d)).length >= before.filter((x) => name(x) === name(d)).length)
        signal(key + " count did not drop", s, t);
      for (const x of excess(before, after)) {
        if (x.severity === "error" || !errors(before).length) signal(key + " gained " + x.code, s, [t, x.message]);
      }
      if (opts.oracle) opts.oracle(d, t, s);
    }
  for (const op of opts.ops ?? []) {
    count(counts, op + " inputs");
    const transform = op === "repair" ? repair : (x) => finish(x, opts.finish);
    const r = transform(s);
    assert.equal(r.changed, r.source !== s);
    assert(r.source.includes(stamp));
    if (errors(before).length) assert.equal(r.source, s);
    const t = r.source;
    if (transform(t).source !== t) signal(group + " not settled", s, t);
    if (!r.changed) continue;
    count(counts, op + " changed");
    const after = diags(t);
    if (errors(after).length) signal(group + " " + op + " broken", s, t);
    if (op === "repair") {
      const drawn = pieces(t);
      for (const c of r.changes) {
        const p = drawn.find((x) => x.id === c.id && x.level === c.level);
        if (
          !p ||
          p.at.x !== c.to.x ||
          p.at.y !== c.to.y ||
          (c.toRotate !== undefined && (p.rotate ?? 0) !== c.toRotate)
        )
          signal(group + " change log", s, [c, p?.at, p?.rotate]);
      }
      opts.moved?.(drawn, r, s);
    } else {
      for (const profile of ["default", "accessibility-advisory"]) {
        const prior = profile === "default" ? before : lint(s, { profile });
        const now = profile === "default" ? after : lint(t, { profile });
        for (const x of excess(prior, now)) {
          if (LINT_CODE_LAYERS[x.code] === "drafting") continue;
          if (x.code === "W_HOB_NO_LANDING" && r.unresolved.some((a) => a.codes?.includes(x.code))) continue;
          signal(group + " " + profile + " gained " + x.code, s, t);
        }
      }
      if (s.includes("# 保留") && !t.includes("# 保留")) signal(group + " lost comment", s, t);
      for (const c of r.changes) if (c.kind === "replaced") assert.equal(s.slice(c.span.start, c.span.end), c.from);
      opts.finished?.(t, r, s);
    }
  }
}
const wall = (length, other = "") => `wall id=w exterior thickness 200${other} { (0,0) (${length},0) }`;
const kinds = ["door", "window", "opening"];
const one = (s, k) => resolvePlan(s).ir.elements.find((e) => e.kind === k);
const ops = ["repair", "finish"];

for (let i = 0; i < 320; i++) {
  const len = int(3000, 9000),
    k = pick(kinds),
    w = 2 * int(300, 600),
    x = pick([0, w / 2 - 1, w / 2, len - w / 2, len - 1, int(w, len - w)]);
  run("straight", `${wall(len)}\n${k} at (${x},${int(500, 1300)}) width ${w}`, {
    oracle(d, t, s) {
      if (!d.code.endsWith("_OFF_WALL")) return;
      const pos = one(t, k).at;
      if (Math.abs(pos.x - x) > len * 0.000005 + 1e-6 || pos.y !== 0) signal("straight projection", s, pos);
      if (pos.x < w / 2 - 1 || pos.x > len - w / 2 + 1) signal("straight jamb outside by >1", s, t);
    },
  });
  const at = pick(["-1", "0", "100%", "101%", String(len), String(len + 1)]);
  run("attach", `${wall(len)}\n${k} on w at ${at} width ${w}`, {
    oracle(d, t, s) {
      if (d.code === "E_ATTACH_POS_RANGE") {
        const pos = one(t, k).at;
        if (pos.x < w / 2 - 1e-6 || pos.x > len - w / 2 + 1e-6) signal("attach jamb outside", s, t);
      }
    },
  });
}
for (let i = 0; i < 160; i++) {
  // Upper semicircle. Points on its NW/NE bisector, well inside its radius.
  const r = int(2000, 5000),
    a = int(400, 1000),
    right = i % 2,
    k = pick(kinds);
  run(
    "arc",
    `wall id=w exterior thickness 100 { (0,0) arc (${2 * r},0) radius ${r} cw }\n${k} at (${r + (right ? a : -a)},${-a}) width 800`,
    {
      oracle(d, t, s) {
        if (!d.code.endsWith("_OFF_WALL")) return;
        const { x, y } = one(t, k).at;
        const err = Math.hypot(x - (r + ((right ? 1 : -1) * r) / Math.SQRT2), y + r / Math.SQRT2);
        if (err > 0.001) signal("arc projection >0.001 mm", s, [t, err]);
      },
    },
  );
}
for (let i = 0; i < 320; i++) {
  const h = pick([800, 899, 900, 901, 1800, 2100, 2500, 3000, 100000]);
  const sill = pick([undefined, 0, 900, h, h - 1, h + 1, 2100]);
  const head = pick([0, 900, h, h + 1, h + 200, 2100, 100001]);
  run(
    "heights",
    `${wall(int(4000, 7000), " height " + h)}\nwindow on w at 50% width 800${sill == null ? "" : " sill " + sill} head ${head}`,
    { ops: i % 16 ? [] : ops },
  );
}
for (let i = 0; i < 160; i++) {
  const dir = pick(["right-of", "left-of", "above", "below"]),
    word = pick(["lef", "righ", "top", "botom", "middel", "right", "bottom"]);
  run("align", `room id=a at (0,0) size 4000x3000\nroom ${dir} a align ${word} size ${int(2000, 4000)}x3000`);
}
for (let i = 0; i < 120; i++) {
  const w = 2 * int(300, 550),
    pos = pick([w, w / 2, w * 1.5 + 49, w * 1.5 + 50]);
  run("pocket", `${wall(6000)}\ndoor pocket on w at ${pos} width ${w} slide left`);
  run("dim", `dim (0,0)->(${int(2000, 8000)},0) offset 500 text "1.5 m"\ndim (0,0)->(4000,0) offset ${int(450, 550)}`);
}

const frame = (i) => ` rotate ${(i % 4) * 90}${i % 8 >= 4 ? " mirror x" : ""}`;
const box = (w, h, use, label) => `wall id=w exterior thickness 300 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }
room id=q at (0,0) size ${w}x${h} label "${label}"${use ? " uses " + use : ""}`;
for (let i = 0; i < 320; i++) {
  const x = pick([0, 50, 100, 148, 150, 151]),
    y = int(300, 2200);
  const bed = i % 3 !== 0,
    label = pick(["卧室", "", "Powder", "客房 🛏"]);
  const body =
    box(5000, 4000, bed ? "bedroom" : "", label) +
    "\n" +
    (bed
      ? `furniture id=b bed at (${x},${y}) size 2000x1500 label "" rotate 270`
      : `furniture id=b bathtub at (4150,${y}) size 700x1700 rotate 270`);
  const mode = Math.floor(i / 8) % 4;
  const use = `place c() as u at (${int(-9000, 9000)},5000)${frame(i)}`;
  const other = `place c() as v at (22000,5000)${frame(i + 1)}`;
  const calls = [
    use,
    use + "\n" + other,
    `level 0 { ${use} }\nlevel 1 { ${other} }`,
    `level -1 { ${other} }\nlevel 0 { ${use} }`,
  ][mode];
  run("placed", `component c() {\n${body}\n}\n${calls}`, {
    ops: i % 5 ? ["repair"] : ops,
    moved(drawn, r, s) {
      if (mode === 1 && bed) signal("shared bed moved", s, r);
      if (bed && x < 149 && mode !== 1 && !r.source.includes(`at (150, ${y})`)) signal("local wall face", s, r);
    },
  });
}
for (let i = 0; i < 160; i++) {
  const left = int(1150, 1400),
    right = int(1600, 1850),
    dy = int(250, 900);
  const body = `room polygon (0,0) (4000,0) (4000,4000) (${right},4000) (${right},2000) (${left},2000) (${left},4000) (0,4000)
furniture id=a table at (1000,${dy}) size 2000x1000
furniture id=b table at (1000,1000) size 2000x1000`;
  run("notch", body, {
    ops: ["repair"],
    moved(drawn, r, s) {
      const p = drawn[1];
      // Intersection of the footprint, inset 100 on every side, with the rectangular gap.
      const width = Math.min(p.at.x + p.size.w - 100, right) - Math.max(p.at.x + 100, left);
      const depth = p.at.y + p.size.h - 100 - 2000;
      if (width > 0 && depth > 0) signal("repair lost floor", s, [width, depth]);
    },
  });
}
for (let i = 0; i < 160; i++) {
  const length = int(18000, 50000);
  const setting = i % 2 ? "scale 1: # 保留\n 10" : "paper A4 # 保留\n landscape\nscale 1:50";
  run("reissue", wall(length) + "\n" + setting, { ops: ["finish"], finish: { only: "sheet", reissue: true } });
}
for (let i = 0; i < 152; i++) {
  const w = pick([2699, 2700, 2701, 4000, 10000, 10001]),
    h = pick([3000, 4000, 10000]);
  const use = pick(["office", "bedroom", "bath", "wc", "dining", "living", "hall", "kitchen"]);
  const level = box(w, h, use, pick(["", "书房", "睡房"]));
  const occupied = i % 4 === 0;
  const body = level + (occupied ? "\nfurniture table at (1000,1000) size 700x700" : "");
  run("fill", i % 3 ? body : `level 0 "底层" {\n${body}\n}\nlevel 1 "顶层" {\n${body}\n}`, {
    ops: ["finish"],
    finish: i % 5 ? {} : { only: "furnish" },
    finished(t, r, s) {
      if ((occupied || w * h > 100e6 || use === "hall") && r.changes.some((c) => c.stage === "furnish"))
        signal("unexpected furnishing", s, r);
      if (w <= 4000 && h <= 4000 && t.includes("scale 1:50")) {
        const expected = Math.min(w, h) + 300 < 3000 ? "overall" : "all";
        if (t.includes("dims auto") && !t.includes("dims auto " + expected)) signal("60mm mode", s, r);
      }
    },
  });
}

for (let i = 0; i < 96; i++) {
  const depth = int(900, 1290);
  const width = 2 * depth + pick([-2, 0, 2, 200]);
  run(
    "crossing",
    `wall id=w partition thickness 100 { (0,0) (5000,0) (5000,${depth}) (0,${depth}) }
opening on w at ${7500 + depth} width ${width}
furniture id=a table at (1000,-1050) size 3000x1000
furniture id=b table at (2000,-500) size 1000x400`,
    {
      ops: ["repair"],
      moved(drawn, r, s) {
        // Only the third segment has an opening. The first is unbroken across x=2500.
        if (drawn[1].at.y + 200 > 0) signal("crossed solid wall", s, r);
      },
    },
  );
}
for (let i = 0; i < 72; i++) {
  const h = int(1500, 2200);
  run(
    "named",
    `${wall(5000)}
wall id=p partition thickness 100 height ${h} { (0,1000) (5000,1000) }
door at (${int(1200, 3600)},800) width 800 wall w`,
    {
      oracle(d, t, s) {
        if (d.code === "W_DOOR_OFF_WALL" && t.includes("door on p ")) signal("named host changed", s, t);
      },
    },
  );
  const len = 2 * int(1000, 4500);
  for (const shape of ["wall", "room"]) {
    const edge = "arc (L,0) radius 1 cw";
    const decl =
      shape === "wall"
        ? `wall exterior thickness 200 { (0,0) ${edge} }`
        : `room polygon (0,0) ${edge} (L,4000) (0,4000)`;
    run("parameter", `let L = ${len}\n${decl}`, {
      oracle(d, t, s) {
        if (d.code.endsWith("ARC_RADIUS")) {
          assert(t.includes("radius " + len / 2 + " cw"));
          if (!t.includes("arc (L,")) signal("lost " + shape + " parameter", s, t);
        }
      },
    });
  }
}
const hall = `wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
room id=r at (0,0) size 6000x4000 label ""\n`;
for (let i = 0; i < 32; i++) {
  const at = int(2600, 3200),
    w = 2 * int(350, 500);
  for (const stmt of [
    `door at (${at},4000) width 1000 wall w hinge left swing in\nfurniture box at (${at + 400},2900) size 600x500 label "柜"`,
    `door on w at ${at} width ${w}\nfurniture wc at (${at - 200},150) size 400x700`,
    `door sliding on w at ${at} width ${w} open ${pick([-0.01, 0, 1, 1.01])}`,
    `door pocket on w at ${at} width ${w} hinge left`,
    `window fixed on w at ${at} width ${w} hinge left`,
    `${pick(kinds)} on w at ${at} width 0`,
    `dim (0,0)->(6000,0) offset ${w}`,
    `furniture bed at (${at},1000) size 2000x1500`,
    `furniture Sofa at (${at},1000) size 1800x800`,
    `furniture dining_table at (${at},1000) size 1600x1600\nfurniture chair at (${at + 600},1000) size 450x450`,
  ])
    run("clauses", hall + stmt);
  run("spelling", `room id a at (0,0) size 3000x${at}`);
  run("reference", `room id=roomA at (0,0) size 3000x3000\nroom right-of roomB size 3000x${at}`);
  const pair = `room id=a at (0,0) size 4000x3000
room id=b at (4000,0) size 3000x3000
walls from rooms exterior 200 partition 100\n`;
  for (const stmt of [
    `door between a and b at ${int(30, 450)} from start width ${w}`,
    `door between a and b at ${int(900, 1600)} from a.left width ${w}`,
    `door on a.right at ${int(900, 1600)} from start width ${w}`,
    `window on a.right width ${w}`,
  ])
    run("relations", pair + stmt);
  run(
    "roof",
    `level 0 height 2570 {
wall id=g exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
roof overhang 400 wall g ridge x pitch ${int(33, 45)} eaves 1250
}
level 1 {
wall id=a exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
room id=r at (0,0) size 9000x7000 uses storage
}`,
  );
  run(
    "while",
    `let i = 0
while i < ${int(1, 15)} {
  column at (i * ${at}, 0) size 100x100
  i = i + 1
}`,
  );
}

for (let i = 0; i < 32; i++) {
  const w = 2 * int(350, 500);
  run(
    "ambiguous",
    `room id=a at (0,0) size 4000x3000
room id=b at (4000,0) size 3000x1500
walls from rooms exterior 200 partition 100
window on a.right at center width ${w}`,
  );
  run(
    "spelling",
    `room id=a at (0,0) size 3000x${3 * w}
room id=b right-of a size 3000x${3 * w}
walls from rooms exterior 200 partition 100 { open betwen a and b }`,
  );
  run(
    "while",
    `component c() {
  let i = 0
  while i < ${int(1, 10)} {
    column at (i * ${w}, 0) size 100x100
    i = i + 1
  }
}
c()`,
  );
  const kind = kinds[i % 3];
  const x = int(1400, 2200);
  run(
    "two walls",
    `${wall(5000)}
wall id=v partition thickness 100 { (0,2000) (5000,2000) }
${kind} at (${x},1000) width ${w}`,
  );
  run(
    "same wall tie",
    `wall id=w exterior thickness 100 { (0,0) (5000,0) (5000,2000) (0,2000) }
${kind} at (${x},1000) width ${w}`,
    {
      oracle(d, t, s) {
        if (d.fixes.some((f) => f.applicability === mas)) signal("unreviewed tie", s, t);
      },
    },
  );
  run(
    "limit",
    `${wall(33554432 - i * 100)}
door at (${w / 2},800) width ${w}`,
  );
  run(
    "occupied host",
    `${wall(5000)}
window on w at ${x} width 800
door at (${x},800) width ${w}`,
  );
}
const totals = {};
for (const [key, n] of Object.entries(offers)) {
  const tier = key.split(" ")[1];
  totals[tier] = (totals[tier] ?? 0) + n;
}
console.log(
  JSON.stringify(
    {
      seed,
      inputs: seen.size,
      counts,
      codeCount: new Set(Object.keys(offers).map((k) => k.split(" ")[0])).size,
      totals,
      offers,
      signals,
    },
    null,
    2,
  ),
);

// One complete two-run CLI replay per observed code and tier. Read stdin and stdout only.
// Capture the actual output bytes even when the command exits 2 with a source error.
if (process.argv.includes("--cli")) {
  let changed = 0,
    secondChanges = 0;
  for (const [key, s] of cliSamples) {
    const args = ["dist/cli.js", "fix", "-", "-o", "-", "--quiet"];
    if (key.endsWith(review)) args.push("--unsafe");
    function fixed(input) {
      const r = spawnSync(process.execPath, args, { input, encoding: "utf8", timeout: 10000 });
      if (r.error) throw r.error;
      assert([0, 2].includes(r.status), r.stderr);
      assert(r.stdout.includes(stamp));
      return r.stdout;
    }
    const t = fixed(s),
      u = fixed(t);
    if (t !== s) changed++;
    if (u !== t) {
      secondChanges++;
      console.log("second CLI change", key, s, t, u);
    }
    const old = diags(s);
    const more = excess(old, diags(t)).filter((d) => d.severity === "error" || !errors(old).length);
    if (more.length)
      console.log(
        "CLI gained",
        key,
        more.map((d) => d.code),
      );
  }
  console.log({ cliSamples: cliSamples.size, changed, secondChanges });
}
