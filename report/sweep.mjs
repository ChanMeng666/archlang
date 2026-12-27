/** Run from the repository root after npm run build. No private imports, test runner or disk IO. */
import { isDeepStrictEqual } from "node:util";
import { compile, describe, lint, makeVirtualWorld } from "../dist/index.js";

const seed = 0x10c0de;
let state = seed;
function pick(n) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 4294967296) * n);
}
const plan = (body) => 'plan "住宅" { units mm\n' + body + "\n}";
const variants = Array.from({ length: 12 }, (_, i) => ({
  turns: i % 4,
  mirror: ["", "x", "y"][Math.floor(i / 4)],
}));
const spell = (v) => " rotate " + 90 * v.turns + (v.mirror ? " mirror " + v.mirror : "");
// Trace the four corners, reflecting first, then walking clockwise one turn at a time.
// The product uses matrix multiplication. No production geometry functions are used here.
function project(x, y, { turns, mirror }, dx, dy) {
  if (mirror === "x") x = -x;
  if (mirror === "y") y = -y;
  for (let j = 0; j < turns; j++) [x, y] = [-y, x];
  return [dx + x, dy + y];
}
function box(x, y, w, h, map) {
  const corners = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ].map(([u, v]) => map(u, v));
  const xs = corners.map((p) => p[0]),
    ys = corners.map((p) => p[1]);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  return { x: left, y: top, w: Math.max(...xs) - left, h: Math.max(...ys) - top };
}
const stats = { geometry: 0, multiStorey: 0, storeys: 0, scope: 0, checks: 0, failingInputs: 0 };
const mismatches = new Map();
const inputs = new Set();
let name, failed, src, files;
function begin(id, source, modules = {}) {
  name = id;
  src = source;
  files = modules;
  failed = false;
  inputs.add(JSON.stringify([source, modules]));
  return { noCache: true, world: makeVirtualWorld(modules) };
}
function check(key, got, expected) {
  stats.checks++;
  if (isDeepStrictEqual(got, expected)) return;
  if (!failed) stats.failingInputs++;
  failed = true;
  if (!mismatches.has(key)) {
    console.log(JSON.stringify({ name, key, got, expected, src, files }));
    mismatches.set(key, 0);
  }
  mismatches.set(key, mismatches.get(key) + 1);
}
const codes = (ds) => ds.map((d) => d.code).sort();
const area = (mm2) => Math.floor((mm2 + 5000) / 10000) / 100;
const unit = [
  "component unit(W,D,H,B) {",
  " wall id=s exterior thickness 200 { (0,0) (W+D,0) (W+D,H) (0,H) close }",
  " wall id=p partition thickness 100 { (W,0) (W,H) }",
  ' room id=a at (0,0) size W x H label "房间"',
  ' room id=b right-of a size D x H label ""',
  " door id=entry at (W/2,0) width 900 wall s",
  " if B > 0 { door id=through on p at 50% width B }",
  "}",
].join("\n");
const derivedUnit = [
  "component unit(W,D,H,B) {",
  ' room id=a at (0,0) size W x H label "房间"',
  ' room id=b right-of a size D x H label ""',
  " walls from rooms exterior 200 partition 100",
  " door id=entry on a.top at center width 900",
  " if B > 0 { door id=through between a and b at center width B }",
  "}",
].join("\n");
function makePair(index) {
  const size = () => 3200 + pick(12) * 100;
  return [0, 1].map((j) => ({
    W: size(),
    D: size(),
    H: 3200 + pick(6) * 200,
    B: [0, 600, 699, 700, 701, 759, 760, 761, 800, 900][(index + 3 * j) % 10],
    id: j ? "east" : "west",
    dx: j ? 10400 : -10400,
    dy: (pick(5) - 2) * 100,
  }));
}
function verifyLevel(level, pair, rotate, nested, derived) {
  stats.storeys++;
  let total = 0,
    net = 0;
  const ids = [],
    edges = [],
    warnings = [];
  for (const [j, p] of pair.entries()) {
    const { W, D, H, B, id, dx, dy } = p,
      v = variants[(rotate + 5 * j) % 12];
    const prefix = nested ? id + ".sub" : id;
    function world(x, y) {
      if (nested) [x, y] = project(x, y, variants[5], 100, -200);
      return project(x, y, v, dx, dy);
    }
    for (const [local, x, w, label] of [
      ["a", 0, W, "房间"],
      ["b", W, D, ""],
    ]) {
      const rid = prefix + "." + local;
      ids.push(rid);
      const room = level.rooms.find((r) => r.id === rid);
      check(
        "room",
        [room?.bbox, room?.label, room?.instance, room?.component],
        [box(x, 0, w, H, world), label, prefix, "unit"],
      );
      // Each room loses 100 mm on the outer side and 50 at the partition.
      const gross = w * H,
        usable = (w - 150) * (H - 200);
      total += gross;
      net += usable;
      check("areas", [room?.area_m2, room?.net_area_m2], [area(gross), area(usable)]);
      const route = level.access.rooms.find((r) => r.id === rid);
      const distance = local === "a" ? 1 : B ? 2 : null;
      const width = local === "a" ? 840 : B ? Math.min(840, B - 60) : null;
      check(
        "path",
        [route?.reachable, route?.depthFromEntrance, route?.bottleneckClearWidth],
        [distance !== null, distance, width],
      );
    }
    edges.push([prefix + ".entry", ["exterior", prefix + ".a"].sort(), prefix + (derived ? ".exterior" : ".s")]);
    if (B) edges.push([prefix + ".through", [prefix + ".a", prefix + ".b"], prefix + (derived ? ".a|b" : ".p")]);
    if (!B) warnings.push("W_ROOM_DISCONNECTED");
    else {
      if (B < 700) warnings.push("W_DOOR_CLEARANCE");
      if (B - 60 < 700) warnings.push("W_PATH_TOO_NARROW");
    }
    const frame = level.instances?.find((f) => f.name === prefix);
    check("origin", frame && [frame.at.x, frame.at.y], world(0, 0));
  }
  check(
    "ids",
    level.rooms.map((r) => r.id),
    ids,
  );
  check(
    "edges",
    level.access.edges.map((e) => [e.doorId, [...e.between].sort(), e.hostWallId]),
    edges,
  );
  check("totals", [level.totals.floor_area_m2, level.totals.net_floor_area_m2], [area(total), area(net)]);
  // Keep composition discrepancies separate from geometry.
  check(
    "instances",
    level.instances?.map((i) => i.name),
    pair.flatMap((p) => (nested ? [p.id, p.id + ".sub"] : [p.id])),
  );
  return warnings.sort();
}

for (let i = 0; i < 288; i++) {
  const multi = i % 4 === 0,
    nested = i % 6 === 1,
    imported = i % 3 === 2;
  // Align the shells so an upper exit never opens onto a lower roof.
  // Vary the doors across storeys. H is a multiple of 200 so every area is exact at 2 dp.
  const lower = makePair(i);
  const pairs = multi ? [lower, lower.map((p, j) => ({ ...p, B: j ? 699 : 800 }))] : [lower];
  const wrapper = "component outer(W,D,H,B) { place unit(W,D,H,B) as sub at (100,-200) rotate 90 mirror x }";
  const derived = i >= 192,
    definition = derived ? derivedUnit : unit;
  const decl = (imported ? 'import "翼.arch": unit' : definition) + (nested ? "\n" + wrapper : "");
  for (let k = 0; k < 12; k++) {
    const bodies = pairs.map((pair) =>
      pair
        .map(
          ({ W, D, H, B, id, dx, dy }, j) =>
            "place " +
            (nested ? "outer" : "unit") +
            "(" +
            [W, D, H, B] +
            ") as " +
            id +
            " at (" +
            [dx, dy] +
            ")" +
            spell(variants[(k + 5 * j) % 12]),
        )
        .join("\n"),
    );
    const s = plan(
      decl +
        "\n" +
        (multi ? 'level 1 "二层" {\n' + bodies[1] + '\n}\nlevel -1 "地下室" {\n' + bodies[0] + "\n}" : bodies[0]),
    );
    const opts = begin("geometry/" + i + "/" + k, s, imported ? { "翼.arch": plan(definition) } : {});
    stats.geometry++;
    if (multi) stats.multiStorey++;
    const c = compile(src, opts),
      d = describe(src, opts),
      l = lint(src, opts);
    check("compile", codes(c.diagnostics), []);
    check("describe", d.ok, true);
    if (!d.ok) continue;
    if (multi)
      check(
        "level order",
        d.levels?.map((t) => t.level),
        [-1, 1],
      );
    const all = [];
    for (const [idx, pair] of pairs.entries()) {
      const page = multi ? d.levels[idx] : d;
      const want = verifyLevel(page, pair, k, nested, derived);
      all.push(...want);
      check("warnings per floor", codes(l.filter((x) => x.level === page.level)), want);
    }
    check("warnings", codes(l), all.sort());
  }
}

// No transform baseline is taken from the compiler. All values below follow from literal bindings.
for (let n = 0; n < 512; n++) {
  const a = 2000 + pick(900),
    b = 3000 + pick(900),
    moduleHeight = 2400 + pick(200);
  const rootHeight = n % 2 ? 2700 + pick(200) : undefined;
  const h = rootHeight ?? moduleHeight,
    v = variants[n % 12],
    count = 2 + pick(3);
  const lib = plan(
    [
      "let H = " + moduleHeight,
      "let base = 100",
      "let plus(i) = i * base",
      "component cells(N,W) {",
      " for i in 0..N {",
      "  let W = W + plus(i)",
      "  if true { let H = H + i * 10",
      '   room at (i*5000,0) size W x H label "第{i}间" }',
      " }",
      ' room at (0,4000) size W x H label ""',
      "}",
    ].join("\n"),
  );
  const wrapper = [
    'import "lib.arch": cells as row',
    "let base = 999",
    ...(rootHeight ? ["let H = " + rootHeight] : []),
    "component pair(X,Y) {",
    " let H = 800",
    " for i in [0] {",
    "  let K = " + count,
    "  place row(K,X) as a at (0,0)",
    "  place row(K,Y) as b at (0,30000)" + spell(v),
    " }",
    "}",
    "pair(" + a + "," + b + ")",
  ];
  const opts = begin("scope/" + n, plan(wrapper.join("\n")), { "lib.arch": lib });
  stats.scope++;
  const d = describe(src, opts);
  check("scope diagnostics", codes(d.diagnostics), []);
  if (!d.ok) {
    check("scope ok", d.ok, true);
    continue;
  }
  const expected = [];
  for (const [id, w] of [
    ["a", a],
    ["b", b],
  ]) {
    for (let i = 0; i <= count; i++) {
      const last = i === count,
        j = last ? 0 : i;
      const map = id === "a" ? (x, y) => [x, y] : (x, y) => project(x, y, v, 0, 30000);
      expected.push([
        id + ".room_" + (i + 1),
        last ? "" : "第" + i + "间",
        box(j * 5000, last ? 4000 : 0, w + 100 * j, h + 10 * j, map),
      ]);
    }
  }
  check(
    "scope values",
    d.rooms.map((r) => [r.id, r.label, r.bbox]),
    expected,
  );
}
console.log({ seed, unique: inputs.size, ...stats, mismatches: Object.fromEntries(mismatches) });
if (mismatches.size) process.exitCode = 1;
