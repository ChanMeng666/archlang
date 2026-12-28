// Run from the checkout root after npm ci && npm run build.
// node --import tsx report/hunt.mjs [seed] [per-family limit]
// Only the observations call ArchLang. All expected values below use the generator inputs.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { compile, validateIntent, impact, describe, makeVirtualWorld } from "../dist/index.js";
import { buildReviewSheet } from "../dist/cli/review.js";
import { runCli } from "../src/cli/run.ts";

const seed = Number(process.argv[2] ?? 0x16a11);
const limit = Number(process.argv[3] ?? Infinity);
let state = seed >>> 0;
function int(lo, hi) {
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return lo + ((state >>> 0) % (hi - lo + 1));
}
const pick = (...xs) => xs[int(0, xs.length - 1)];
const eq = (n) => ({ min: n, max: n });
const source = "brief";
const band = (n) => ({ ...eq(n), source });
const plan = (...lines) => ['plan "P" {', ...lines.filter(Boolean), "}"].join("\n");
const room = (id, w, h, x = 0, label = id) => `room id=${id} at (${x},0) size ${w}x${h} label "${label}"`;
const walls = "walls from rooms exterior 200 partition 100";
const dim = (name, w) => ({ roomDimensions: [{ room: name, widthMm: band(w) }] });
const sorted = (a) => [...a].sort().join(",");
const changed = (report) => sorted(report.changed.map((c) => c.id ?? c.kind));
const bools = (result) => result.assertions.map((a) => Number(a.pass)).join("");
const results = new Map();
const unique = new Set();
let family,
  index,
  groups = 0;
const dir = mkdtempSync("report/.run-");
const brief = join(dir, "brief.json");
const entry = join(dir, "main.arch");
const moduleFile = join(dir, "bay.arch");

function check(name, actual, expected) {
  const key = family + " / " + name;
  const row = results.get(key) ?? { checks: 0, miss: 0 };
  row.checks++;
  if (actual !== expected) {
    row.miss++;
    row.first ??= { index, actual, expected };
  }
  results.set(key, row);
}
async function cli(args, src = "") {
  let out = "",
    err = "";
  const status = await runCli(args, {
    cwd: () => process.cwd(),
    env: {},
    readStdin: () => Buffer.from(src),
    stdout: {
      write: (x) => {
        out += x;
      },
    },
    stderr: {
      write: (x) => {
        err += x;
      },
    },
  });
  assert.ok([0, 2].includes(status), args.join(" ") + " " + err + " " + out.slice(0, 300));
  return { status, out };
}
async function audit(before, after, intent, opts = {}) {
  assert.notEqual(before, after);
  const key = JSON.stringify([before, after, intent, opts.lib]);
  assert(!unique.has(key), "duplicate triple");
  unique.add(key);
  groups++;
  writeFileSync(brief, JSON.stringify(intent));
  writeFileSync(entry, after);
  const world = opts.lib ? makeVirtualWorld({ "bay.arch": opts.lib }) : undefined;
  const val = validateIntent(after, intent, { world });
  const { status, out } = await cli(["validate", entry, "--intent", brief, "--json"]);
  const json = JSON.parse(out);
  assert.equal(
    val.diagnostics.some((d) => d.severity === "error"),
    !!opts.invalid,
    JSON.stringify(val.diagnostics),
  );
  assert.equal(status, val.ok ? 0 : 2, out.slice(0, 500));
  assert.equal(json.intent.ok, val.ok);
  assert.equal(json.intent.satisfied, val.satisfied);
  assert.equal(json.intent.total, val.total);
  assert.deepEqual(
    json.intent.violations.map((x) => x.code),
    val.violations.map((x) => x.code),
  );
  assert.deepEqual(json.intent.measures, val.measures);
  const diff = impact(before, after, { world, lock: opts.lock });
  assert.equal(diff.ok, !opts.invalid, before + "\n" + after);
  return { val, diff, scope: json.intent.scope, keeps: json.keeps };
}
async function batch(name, n, generate) {
  family = name;
  const last = groups;
  for (index = 0; index < Math.min(limit, n); index++) {
    try {
      await generate(index);
    } catch (error) {
      console.error({ seed, family, index });
      throw error;
    }
  }
  assert.equal(groups - last, Math.min(limit, n));
  console.log(name, groups - last);
}
function reachable(nodes, links, entries) {
  const seen = new Set(entries);
  const todo = [...seen];
  while (todo.length) {
    const room = todo.pop();
    for (const [a, b] of links) {
      const next = room === a ? b : room === b ? a : null;
      if (next !== null && !seen.has(next)) {
        seen.add(next);
        todo.push(next);
      }
    }
  }
  return nodes.every((n) => seen.has(n));
}
function anchors(svg, src, ids) {
  const tags = svg.match(/<[^>]+data-arch-id="[^"]+"[^>]*>/g) ?? [];
  const primary = tags.filter((t) => t.includes('data-arch-primary=""'));
  const id = (t) => /data-arch-id="([^"]+)"/.exec(t)[1];
  check("primary ids", sorted(primary.map(id)), sorted(ids));
  check(
    "UTF-16 source spans",
    tags.every((t) => {
      const m = /data-span="(\d+):(\d+)"/.exec(t);
      const kind = /data-arch-kind="([^"]+)"/.exec(t)[1];
      if (!m || +m[2] > src.length) return false;
      const line = src.slice(+m[1], +m[2]);
      return line.startsWith(kind + " ") && line.includes("id=" + id(t).split(".").at(-1) + " ");
    }),
    true,
  );
}
console.log("seed", seed);
try {
  await batch("strip", 600, async (i) => {
    const w = int(270, 360) * 10,
      h = int(420, 500) * 10,
      b = int(280, 390) * 10;
    const delta = pick(-1, 1) * int(3, 22) * 10;
    const entryDoor = !!(i & 1),
      link = !!(i & 2),
      win = !!(i & 4);
    const x = w + delta,
      offset = pick(-1, 0, 1);
    const draw = (k) =>
      plan(
        room("a", k, h, 0, "客厅"),
        `room id=b right-of a size ${b}x${h} label "卧室"`,
        walls,
        entryDoor && "door id=e on a.top at center width 900",
        link && "door id=d between a and b at center width 800",
        win && "window id=n on b.top width 900",
        "furniture bed id=f in b centered size 1400x2000",
        "keep fixed b.left at " + w,
        "keep min clear a " + (w - 150),
        "keep align a.right b.left",
      );
    const before = draw(w),
      after = draw(x);
    // Gross area is a printed number. Avoid the excluded display tie at half a cent.
    const gross = (x + b - 200) * (h - 200);
    const grossBand =
      gross % 10000 === 5000
        ? { min: Math.floor(gross / 10000) / 100, max: Math.ceil(gross / 10000) / 100, source }
        : band(Math.round(gross / 10000) / 100);
    const req = {
      rooms: 2,
      roomsInclude: [
        { concept: "卧室", areaM2: band((b * h) / 1e6), windows: eq(+win), fixtures: [{ category: "bed", ...eq(1) }] },
      ],
      totalAreaM2: band(((x + b) * h) / 1e6),
      grossInternalAreaM2: grossBand,
      roomDimensions: [
        {
          room: "客厅",
          widthMm: { min: x + offset, source },
          depthMm: band(h),
          clearSpanMm: band(x - 150),
          sizeMm: { w: h, h: x + 10, tolerance: 10, source },
        },
      ],
      adjacency: { requiredEdges: { 客厅: ["卧室"] }, source },
      reachable: true,
    };
    const { val, diff } = await audit(before, after, req);
    const walk = reachable(["a", "b"], link ? [["a", "b"]] : [], entryDoor ? ["a"] : []);
    check(
      "counts, areas, spans, size, edges and BFS",
      bools(val),
      "1111111" + Number(offset <= 0) + "111" + Number(link) + Number(walk),
    );
    check("gate", val.ok, offset <= 0);
    const ids = ["a", "b", "f", ...(entryDoor ? ["e"] : []), ...(link ? ["d"] : []), ...(win ? ["n"] : [])];
    check("changes incl. derived walls", changed(diff), sorted([...ids, "wall", "wall"]));
    check(
      "fixed, clear and alignment",
      JSON.stringify(describe(after).keeps.map((k) => [k.holds, k.residual_mm])),
      JSON.stringify([
        [false, delta],
        [delta > 0, delta],
        [true, 0],
      ]),
    );
    check("keep transitions", diff.keeps.broke.length, delta < 0 ? 2 : 1);
    const svg = compile(after, { annotate: true }).svg;
    anchors(svg, after, ids);
    const strip = svg.replace(/ data-(?:span|arch-[\w-]+)="[^"]*"/g, "");
    check("additive SVG", strip === compile(after).svg, true);
    if (i % 5 === 0) {
      const sheet = buildReviewSheet(after);
      check("review keep warnings", sheet.marks.filter((m) => m.code === "W_KEEP_VIOLATED").length, delta < 0 ? 2 : 1);
      check("review entrance", sheet.svg.includes(">ENTRANCE<") || sheet.svg.includes(">MAIN ENTRANCE<"), entryDoor);
    }
  });
  await batch("instances", 400, async (i) => {
    const w = int(2700, 3600),
      h = int(4100, 4600),
      x = w + int(50, 320);
    const quarter = i % 4,
      mirror = i % 8 >= 4;
    const frame = (quarter ? " rotate " + quarter * 90 : "") + (mirror ? " mirror x" : "");
    // Right-facing window, local X reflection followed by clockwise page rotation.
    const face = "ESWN"[(quarter + (mirror ? 2 : 0)) % 4];
    const draw = (k) =>
      plan(
        "component bay(w) {",
        `room id=r at (0,0) size w x ${h} label "卧室"`,
        walls,
        "window id=n on r.right width 900",
        "furniture bed id=f in r centered size 1400x2000",
        "keep fixed r.right at " + w,
        "}",
        `place bay(${w}) as west at (0,0)`,
        `place bay(${k}) as east at (13000,0)` + frame,
      );
    const after = draw(x);
    const req = {
      rooms: 2,
      roomsInclude: [
        {
          concept: "卧室",
          count: eq(2),
          windows: { ...eq(face === "E" ? 2 : 1), facing: face },
          fixtures: [{ category: "bed", ...eq(2) }],
        },
      ],
      roomDimensions: [
        {
          room: "east.r",
          widthMm: band(quarter % 2 ? h : x),
          depthMm: band(quarter % 2 ? x : h),
          clearSpanMm: band(x - 200),
        },
        { room: "卧室", widthMm: band(w) },
      ],
    };
    const { val, diff } = await audit(draw(w), after, req);
    check("counts, compass, spans, ambiguity", bools(val), "11111110");
    check("same name", val.measures.at(-1).reason, "room-ambiguous");
    check("only east changed", changed(diff), "east.f,east.n,east.r,wall");
    check(
      "keep instance",
      diff.keeps.broke.map((k) => k.instance + ":" + k.residual_mm.after).join(),
      "east:" + (x - w),
    );
    anchors(compile(after, { annotate: true }).svg, after, [
      "west.r",
      "east.r",
      "west.n",
      "east.n",
      "west.f",
      "east.f",
    ]);
    const sheet = buildReviewSheet(after);
    check(
      "disconnected rings",
      sorted(sheet.marks.filter((m) => m.code === "W_ROOM_DISCONNECTED").flatMap((m) => m.ringed.map((r) => r.id))),
      "east.r,west.r",
    );
    assert(sheet.marks.some((m) => m.code === "W_KEEP_VIOLATED"));
    check("keep warning instance", sheet.diagnostics.find((d) => d.code === "W_KEEP_VIOLATED")?.instance, "east");
  });
  await batch("levels", 360, async (i) => {
    const w = int(3700, 4450),
      h = int(4000, 5000),
      x = w + int(60, 200);
    const entrance = [0, 1, null][i % 3];
    const draw = (k) =>
      plan(
        ...[0, 1].flatMap((l) => [
          "level " + l + " {",
          room("a", l ? k : w, h, 0, l ? "上层" : "下层"),
          walls,
          l === entrance && "door id=d on a.top at center width 900",
          l === 1 && "window id=n on a.right width 900",
          "stair id=s at (500,700) size 900x2600 dir " + (l ? "down" : "up"),
          "}",
        ]),
        "keep stacked a on levels 0 1",
      );
    const after = draw(x);
    const req = {
      rooms: 2,
      roomsInclude: [
        { concept: "下层", windows: eq(0) },
        { concept: "上层", windows: eq(1) },
      ],
      totalAreaM2: band(((x + w) * h) / 1e6),
      roomDimensions: [
        { room: "上层", widthMm: band(x) },
        { room: "a", widthMm: band(w) },
      ],
      reachable: true,
    };
    const { val, diff } = await audit(draw(w), after, req);
    check("two storeys, counts, areas and duplicate id", bools(val).slice(0, -1), "11111110");
    check("ambiguous id", val.measures.at(-1).reason, "room-ambiguous");
    const walk = reachable([0, 1], [[0, 1]], entrance === null ? [] : [entrance]);
    check("BFS, entrance " + entrance, val.assertions.at(-1).pass, walk);
    if (entrance === 0) check("success room count", val.assertions.at(-1).detail, "reachable: all 2 room(s) reachable");
    check("unchanged lower level", changed(diff), "");
    check(
      "upper level",
      changed(diff.other_storeys.find((s) => s.level === 1)),
      entrance === 1 ? "a,d,n,wall" : "a,n,wall",
    );
    check("stacked edge", diff.keeps.broke[0]?.residual_mm.after, x - w);
    if (i % 4 === 0) {
      const sheet = buildReviewSheet(after, { level: 1 });
      check("review upper entrance", />((MAIN )?ENTRANCE)<\/text>/.test(sheet.svg), entrance === 1);
    }
  });
  await batch("pivot", 180, async (i) => {
    const half = int(1400, 4500),
      span = int(750, 1100);
    const kind = i % 2 ? "window" : "door";
    const draw = (ends) =>
      plan("wall id=p partition thickness 100 { " + ends + " }", `${kind} id=d on p at ${half} width ${span}`);
    // Jambs move from (half +/- span/2,0) to (half,+/- span/2).
    const a = draw(`(0,0) (${2 * half},0)`),
      b = draw(`(${half},-${half}) (${half},${half})`);
    const { diff } = await audit(a, b, { totalAreaM2: { max: 1, source } }, { lock: ["d"] });
    check(kind + " and host", changed(diff), "d,p");
    check("lock catches jamb", diff.lock.violations[0]?.id, "d");
  });
  await batch("circulation", 180, async (i) => {
    const w = int(1500, 2800),
      h = int(3200, 4300),
      label = pick("过厅", "门厅", "前厅");
    const hall = room("a", w, h, 0, label) + " uses hall";
    const a = plan(hall),
      b = plan(hall, room("b", int(3000, 4500), h, w, "卧室") + " uses bedroom");
    const concept = i % 3 === 0 ? "hall" : i % 3 === 1 ? "a" : label;
    const { val } = await audit(a, b, { rooms: 1, roomsInclude: [{ concept }] });
    check("extra bedroom, " + ["hall", "id", "label"][i % 3], bools(val), "01");
  });
  await batch("net claims", 160, async () => {
    const w = int(2900, 3400),
      h = int(3800, 4600),
      x = w + int(650, 900);
    const draw = (k) => plan(room("a", k, h, 0, "卧室"), room("b", x, h, k, "卧室"), walls);
    const areaM2 = { min: (w * h) / 1e6, source };
    const { val, scope } = await audit(draw(x), draw(w), {
      roomsInclude: [0, 1].map(() => ({ concept: "卧室", areaM2 })),
    });
    const nets = [w, x].map((u) => ((u - 150) * (h - 200)) / 1e6);
    assert(nets[0] < areaM2.min - 0.01 && nets[1] > areaM2.min + 0.01);
    check("centreline", val.ok, true);
    check(
      "two distinct net passes",
      scope.holds,
      nets.every((n) => n >= areaM2.min),
    );
  });
  await batch("net boundary", 160, async () => {
    const w = int(240, 500) * 10,
      h = 4200;
    const min = ((w - 200) * 4 - 5) / 1000;
    const { scope } = await audit(plan(room("a", w + int(10, 800), h), walls), plan(room("a", w, h), walls), {
      roomsInclude: [{ concept: "a", areaM2: { min, source } }],
    });
    check("0.005 from printed minimum", scope.bases[0].net[0].verdict, "undetermined");
    check("cannot certify", scope.holds, false);
  });
  await batch("overlap", 160, async () => {
    const w = int(2800, 3900),
      h = int(3200, 4500),
      x = int(1000, w - 500);
    const draw = (k) => plan(room("a", w, h, 0, "Bedroom"), room("b", w, h, k, "Bedroom"));
    const { val } = await audit(draw(w), draw(x), {
      roomsInclude: [{ concept: "bedroom", count: { min: 2 }, areaM2: { min: (w * h) / 1e6, source } }],
      totalAreaM2: { max: ((x + w) * h) / 1e6, source },
    });
    check("union and both areas", bools(val), "111");
    check("no false impossibility proof", val.violations.map((v) => v.code).join(), "");
    const marks = buildReviewSheet(draw(x)).marks.filter((m) => m.code === "W_ROOM_OVERLAP");
    check("review rings both", sorted(marks.flatMap((m) => m.ringed.map((r) => r.id))), "a,b");
  });
  await batch("unresolved", 140, async () => {
    const w = int(3000, 4100),
      h = int(3600, 4700);
    const draw = (k) => plan(room("a", w, h), `room id=b at (5000,0) size ${k} x 3000`);
    const { val, scope } = await audit(
      draw(3000),
      draw("missing"),
      { totalAreaM2: { max: 1, source } },
      { invalid: true },
    );
    check("overall rejection", val.ok, false);
    check("no credit for unread area", val.satisfied, 0);
    check("no net verdict within", scope.bases[0].net_total.verdict === "within", false);
  });
  await batch("dimensions", 240, async () => {
    const w = int(2500, 4800),
      h = int(5000, 5900),
      x = w - int(1, 4) / 1000;
    const { val } = await audit(plan(room("a", w, h)), plan(room("a", x, h)), {
      roomDimensions: [
        { room: "a", widthMm: { min: w, source }, sizeMm: { w, h, source } },
        { room: "a", widthMm: band(x) },
      ],
    });
    check("short width", val.assertions[0].pass, false);
    check("short exact size", val.assertions[1].pass, false);
    check("exact width", val.assertions[2].pass, true);
  });
  await batch("area ties", 240, async () => {
    const um = int(1500, 6000) * 1000 + 2 * int(0, 490) + 1,
      h = pick(2500, 3500, 4500);
    const exact = Math.floor((um * h + 500) / 1000) / 1e6;
    const { val } = await audit(plan(room("a", Math.floor(um / 1000), h)), plan(room("a", um / 1000, h)), {
      roomsInclude: [{ concept: "a", areaM2: band(exact) }],
      totalAreaM2: band(exact),
    });
    check("per-room at half mm²", val.assertions[1].pass, true);
    check("total at half mm²", val.assertions[2].pass, true);
  });
  await batch("keep ties", 240, async () => {
    const w = int(800, 6000),
      h = int(2500, 4900),
      x = w + 0.0005;
    const draw = (k) => plan(room("a", k, h), "keep fixed a.right at " + w);
    const { diff, keeps } = await audit(draw(w), draw(x), { rooms: 1 });
    check("half micrometre rounds away", keeps[0].residual_mm, 0.001);
    check("impact breaks fixed", diff.keeps.broke.length, 1);
  });
  await batch("keep residuals", 120, async () => {
    const w = int(2800, 4000),
      h = int(3500, 4500),
      delta = int(100, 400);
    const draw = (k) =>
      plan(room("a", w, h), room("b", w + delta, h, 5000), room("c", k, h, 10000), "keep equal width a b c");
    const edit = int(30, delta - 1),
      after = draw(w + edit);
    const { diff } = await audit(draw(w), after, { rooms: 3 });
    // The published scalar stays at the first (largest) residual.
    check(
      "component residuals",
      describe(after)
        .keeps[0].residuals.map((r) => r.residual_mm)
        .join(),
      [delta, edit].join(),
    );
    check("changed target", changed(diff), "c");
  });
  await batch("grade", 120, async () => {
    const w = int(2800, 4000),
      h = int(3400, 4500);
    const draw = (grade) => plan(room("a", w, h), "keep fixed a.left at 0" + grade);
    const { diff } = await audit(draw(""), draw(" soft"), dim("a", w));
    check("hard to soft reported", diff.keeps.unchanged_count, 0);
  });
  await batch("combined", 100, async (i) => {
    const w = int(2800, 4800),
      h = int(3400, 4600);
    const label = i % 2 ? "url(#卧室)" : "卧室";
    const draw = (k) => plan("level 0 {", room("a", w, h, 0, label), "}", "level 1 {", room("a", k, h, 0, label), "}");
    const after = draw(w + 100);
    await audit(draw(w), after, { rooms: 2 });
    const { out } = await cli(["compile", "-", "--combine-levels", "--annotate", "-o", "-"], after);
    const labels = [...out.matchAll(/data-arch-label="([^"]+)"/g)].map((m) => m[1]);
    assert(labels.length >= 2);
    check(
      label + " labels",
      labels.every((s) => s === label),
      true,
    );
  });
  await batch("imports", 100, async () => {
    const x = int(1100, 9000),
      w = int(2800, 4500),
      h = int(3100, 4700);
    const draw = (k) => plan('import "bay.arch" as bay', `place bay() as u at (${k},0)`);
    const after = draw(x),
      intent = dim("u.r", w);
    const lib = plan(" ".repeat(80) + room("r", w, h));
    writeFileSync(moduleFile, lib);
    const { val, diff } = await audit(draw(0), after, intent, { lib });
    check("imported dimension", val.ok, true);
    check("moved instance", changed(diff), "u.r");
    const { out } = await cli(["compile", entry, "--annotate", "-o", "-"]);
    const tag = out.match(/<[^>]+data-arch-id="u\.r"[^>]+data-arch-primary=""[^>]*>/)?.[0];
    assert(tag);
    const span = /data-span="(\d+):(\d+)"/.exec(tag);
    assert(span);
    // CompileOptions.annotate explicitly specifies offsets in the originating module.
    check("module-relative span", lib.slice(+span[1], +span[2]), room("r", w, h));
  });
  await batch("exterior node", 240, async (i) => {
    const id = i % 2 ? "a" : "exterior",
      w = int(2700, 4100),
      h = int(3400, 4900);
    const draw = (open) =>
      plan(
        room(id, w, h, 0, "甲"),
        room("b", 3000, h, w, "乙"),
        walls,
        open && `door id=d between ${id} and b at center width 800`,
      );
    const { val, scope } = await audit(draw(false), draw(true), { reachable: true });
    const route = reachable([id, "b"], [[id, "b"]], []);
    check(id + " reachability", val.assertions[0].pass, route);
    check(id + " scope", scope.holds, route);
    const edges = validateIntent(draw(true), { adjacency: { requiredEdges: { 甲: ["乙"] }, source } });
    check(id + " internal edge", edges.assertions[0].pass, true);
    check(id + " review entrance", />((MAIN )?ENTRANCE)<\/text>/.test(buildReviewSheet(draw(true)).svg), false);
  });
  await batch("exterior wall", 200, async (i) => {
    const id = i % 2 ? "a" : "exterior",
      w = int(3000, 4200),
      h = int(4500, 4900),
      t = int(30, 45) * 10;
    const draw = (k) => plan(room(id, w, h), walls.replace("200", String(k)));
    const { val, diff } = await audit(draw(200), draw(t), { roomDimensions: [{ room: id, clearSpanMm: band(w - t) }] });
    check(id + " wall faces", val.ok, true);
    check(id + " shell", changed(diff), "wall");
  });
  await batch("arcs", 120, async (i) => {
    const unit = int(5, 40) * 100;
    const draw = (t) =>
      plan(
        "grid 100",
        `wall id=p exterior thickness ${t} { (0,0) arc (${8 * unit},0) radius ${5 * unit}${i % 2 ? " cw" : ""} }`,
      );
    const b = draw(int(201, 249));
    const { diff } = await audit(draw(200), b, { totalAreaM2: { max: int(1, 100), source } });
    check("unchanged snapped wall", changed(diff), "");
    const mark = buildReviewSheet(b).marks.find((m) => m.code === "W_GRID_SNAPPED");
    assert.equal(mark.ringed[0].id, "p");
    const { y, h } = mark.ringed[0].box;
    // Half-chord 4u, radius 5u, centre distance 3u. The sagitta is 2u.
    const apex = (i % 2 ? -2 : 2) * unit;
    check("ring covers wall midpoint", y <= apex && apex <= y + h, true);
  });
  await batch("unmeasured spans", 120, async (i) => {
    const w = int(3000, 4500),
      h = int(4600, 5100);
    const a = room("a", w, h);
    const shape = i % 2 ? `room id=a polygon (0,0) (${w},0) (${w},${h}) (0,${h})` : a;
    const b = plan(
      shape,
      `wall exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h})${i % 2 ? " close" : ""} }`,
    );
    const { val, scope } = await audit(plan(a, walls), b, {
      roomDimensions: [{ room: "a", widthMm: band(w), clearSpanMm: { min: 1, source } }],
    });
    check("width read, clear refused", bools(val), "10");
    check("explicitly unmeasured", scope.unmeasured.join(), "/roomDimensions/0/clearSpanMm");
  });
  console.log("distinct triples", groups);
  for (const [key, r] of results)
    console.log(key, r.miss + "/" + r.checks, r.first ? JSON.stringify(r.first).slice(0, 180) : "");
} finally {
  cleanUp();
}
function cleanUp() {
  for (const path of [brief, entry, moduleFile]) {
    try {
      unlinkSync(path);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  rmdirSync(dir);
}
