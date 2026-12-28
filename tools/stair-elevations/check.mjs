// A worked check of stair st in stair.arch (AF102), using the two published package entries.
// Only this fixture has these hosts and cut stations. The independent sums are in README.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyLetOverride, compile, describe, lintWithCoverage, resolvePlan } from "@chanmeng666/archlang";
import { adaptPlan, buildMesh, drawView } from "@chanmeng666/archlang-3d";

if (process.argv.length !== 2) {
  console.error("Usage: node tools/stair-elevations/check.mjs (fixed examples, no arguments)");
  process.exit(3);
}

const source = readFileSync(new URL("stair.arch", import.meta.url), "utf8");
function change(name, value) {
  const edit = applyLetOverride(source, name, String(value));
  assert.ok(edit.ok, name);
  return edit.source;
}

// Keep both stops and the full climb when there is no L-1.
const start = source.indexOf("  level -1 ");
const end = source.indexOf("  level 0 height");
assert.ok(start > 0 && end > start);
const missing = source.slice(0, start).replace("(rise - middle)", "rise") + source.slice(end);

// Read the labelled storeys, their ticks and the horizontal cut edges on these west-looking sheets.
// Paper y increases down. L0 is the last floor tick, followed only by the assumed roof.
function section(src, at, floors) {
  const view = drawView(src, { kind: "section", at });
  assert.ok(view.ok, view.refusal?.code);
  assert.equal(view.view.look, "left");
  assert.equal(view.sheet.scale, "1:50");
  const labels = [];
  for (const [, text] of view.svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)) {
    const [height, level] = text.split(" Level ");
    if (level !== undefined) labels.push([Number(level), Number(height.split(" ")[0].replaceAll("±", "")) * 1000]);
  }
  assert.deepEqual(labels, floors, at + " labels");

  const ticks = [];
  const horizontal = /M([\d.]+) ([\d.]+)H([\d.]+)/g;
  const marks = view.svg.match(/<path class="levels" d="([^"]+)"/)[1];
  for (const [, x, y, right] of marks.matchAll(horizontal)) {
    if (Math.abs(right - x - 8) < 0.001) ticks.push(Number(y));
  }
  assert.equal(ticks.length, floors.length + 1);
  const z = (y) => Math.round((ticks.at(-2) - y) * 50);
  assert.deepEqual(
    ticks.slice(0, -1).map(z),
    floors.map(([, elevation]) => elevation),
    at + " ticks",
  );

  // Sheet x runs from the outside of the south wall (plan y = 8300) towards the north.
  const cut = view.svg.match(/<path class="cut" d="([^"]+)"/)[1];
  const spans = new Map();
  let left = Infinity;
  for (const [, x] of cut.matchAll(horizontal)) left = Math.min(left, Number(x));
  const station = (x) => Math.round((x - left) * 50);
  for (const [, x, y, right] of cut.matchAll(horizontal)) {
    const key = station(x) + ".." + station(right);
    if (!spans.has(key)) spans.set(key, []);
    spans.get(key).push(z(y));
  }
  return spans;
}

// Mesh positions are [plan x, up, plan y] in micrometres. Sample the landing at its north-west
// corner and the void at its south-west corner. The whole stair's highest point is a different tread.
function meshReadings(scene) {
  const mesh = buildMesh(scene);
  const finish = mesh.assumptions.find((a) => a.field === "finish_mm" && a.kind === "floor");
  assert.deepEqual([finish.provenance, finish.value], ["default", 5]);
  const datum = scene.levels.find((s) => s.level === 0).elevation;
  const nodes = new Map(mesh.nodes.map((n) => [n.key, n]));
  return (key, at) => {
    let low = Infinity;
    let high = -Infinity;
    for (const { positions } of nodes.get(key).shells) {
      for (let i = 0; i < positions.length; i += 3) {
        if (at && (positions[i] !== at[0] * 1000 || positions[i + 2] !== at[1] * 1000)) continue;
        const z = (positions[i + 1] - datum) / 1000;
        low = Math.min(low, z);
        high = Math.max(high, z);
      }
    }
    assert.ok(low <= high, key);
    return [low, high];
  };
}

function check(name, src, { bottom, middle, riser, landing, head }) {
  const between = middle !== undefined;
  const floors = [[-2, bottom]];
  if (between) floors.push([-1, middle]);
  floors.push([0, 0]);
  const plan = compile(src);
  assert.deepEqual(plan.errors, []);
  const resolved = resolvePlan(src);
  const facts = describe(src, { facts: ["stairs", "provenance"] });
  assert.ok(facts.ok);
  const { diagnostics, coverage } = lintWithCoverage(src);
  assert.deepEqual(
    coverage.families.find((f) => f.family === "stairs"),
    { family: "stairs", status: "ran" },
  );
  assert.deepEqual(
    diagnostics.map((d) => [d.level, d.code]).sort(),
    between
      ? [
          [-1, "W_NO_ENTRANCE"],
          [-1, "W_ROOM_DISCONNECTED"],
        ]
      : [],
  );
  const adapted = adaptPlan(src);
  assert.ok(adapted.ok, adapted.refusal?.code);
  const { scene } = adapted;
  const mesh = meshReadings(scene);
  const a = section(src, "A", floors);
  const b = section(src, "B", floors);
  assert.equal(resolved.plan.datum.level, 0);
  const written = resolved.plan.body.filter((s) => s.kind === "level");
  assert.equal(written[0].body.find((e) => e.kind === "door").head, undefined);
  const windows = [];
  const edges = [];

  console.log(`\n${name} (mm, datum L0) | local -> absolute | derived unless marked`);
  assert.deepEqual(
    facts.levels.map((l) => [l.level, l.heights.elevation]),
    floors,
  );
  assert.deepEqual(
    facts.vertical.connections.map((s) => [s.id, s.levels]),
    [["st", [-2, 0]]],
  );
  for (const [i, [level, z]] of floors.entries()) {
    const prefix = "L" + level + "/";
    const { ir } = resolved.levels[i];
    const storey = scene.levels[i];
    const {
      heights,
      windows: [w],
      voids,
    } = facts.levels[i];
    const base = heights.elevation;
    const window = written[i].body.find((e) => e.kind === "window");
    assert.deepEqual([window.sill?.value, window.head?.value], level === -2 ? [800, 2200] : [undefined, undefined]);
    const top = floors[i + 1]?.[1] ?? 2800;
    const local = level === -2 ? [800, 2200] : [900, 2100];
    const absolute = [z + local[0], z + local[1]];
    windows.push(...absolute);

    assert.deepEqual(
      [ir.level, ir.elevation, storey.level, storey.elevation / 1000],
      [level, z - bottom, level, z - bottom],
    );
    assert.deepEqual(
      [heights.slab, heights.storey_height, heights.walls[0].id, heights.walls[0].height],
      [200, top - z, "n", top - z],
    );
    assert.deepEqual([w.id, w.sill, w.head, w.sill_default], ["w", ...local, level === -2 ? undefined : true]);
    const floor = mesh(prefix + "floor:r");
    assert.deepEqual(floor, [z, z + 5]);
    assert.deepEqual(mesh(prefix + "window:w:glass"), absolute);
    const wall = ir.walls[0];
    assert.deepEqual([wall.id, wall.height, storey.walls[0].height / 1000], ["n", top - z, top - z]);
    // Join by owner within this level. An opening on a landing is still hosted on the departure level.
    const hosts = facts.levels[i].provenance.elements.filter((e) => e.hostWallId !== undefined);
    assert.deepEqual(
      hosts.map((e) => e.id),
      level === -2 ? ["front", "pass", "w"] : ["w"],
    );
    for (const entry of hosts) assert.equal(entry.hostWallId, wall.id, entry.id);
    const cuts = wall.openings.map((o) => [o.ownerId, o.sill, o.head]);
    const openings = storey.openings.map((o) => [o.id, o.host, o.sill / 1000, o.head / 1000]);
    const expected =
      level === -2
        ? [
            ["front", landing - z, head - z],
            ["w", ...local],
            ["pass", 0, 2300],
          ]
        : [["w", ...local]];
    assert.deepEqual(cuts, expected);
    const sceneCuts = expected.map(([id, sill, lintel]) => [id, "n", sill, lintel]);
    if (level === -1) {
      // The upper cut belongs to the same door. It starts at this floor, even when the sill is below it.
      const above = storey.openings.find((o) => o.id === "front#above");
      assert.deepEqual([above.kind, above.source.kind, above.source.id], ["opening", "door", "front"]);
      sceneCuts.push(["front#above", "n", 0, head - z]);
      console.log(`${prefix}front#above on n  0..${above.head / 1000} -> ${base}..${base + above.head / 1000}`);
    }
    assert.deepEqual(openings, sceneCuts);
    const page = plan.pages[i];
    assert.equal(page.level, level);
    assert.deepEqual(
      page.scene.walls[0].openings,
      wall.openings.map(({ at, width }) => ({ at, width })),
    );

    // The wall node also contains the strips below and above openings. Read the two
    // south corners away from those strips, with the 200 mm slab above each lower floor.
    const wallHeight = heights.walls[0].height;
    const wallSpan = [z, level === 0 ? top : top - 200];
    const west = mesh(prefix + "wall:n", [6700, 8300]);
    const east = mesh(prefix + "wall:n", [12300, 8300]);
    assert.deepEqual(west, wallSpan, prefix + "n south-west corner");
    assert.deepEqual(east, wallSpan, prefix + "n south-east corner");
    console.log(
      `${prefix}r  base/finish 0 -> ${base}  from lowest ${ir.elevation}  mesh finish ${floor[1]} (default +5)`,
    );
    console.log(`${prefix}n  wall top ${wallHeight} -> ${base + wallHeight}  mesh wall top at corners ${west[1]}`);
    const origin = w.sill_default ? "default" : "explicit";
    console.log(`${prefix}w on n  ${w.sill}..${w.head} (${origin}) -> ${base + w.sill}..${base + w.head}`);
    if (level !== -2) {
      assert.deepEqual([voids[0].id, voids[0].room, voids[0].at.y + voids[0].size.h], ["v", "r", 5600]);
      const rim = mesh(prefix + "slab:slab", [8300, 5600]);
      assert.deepEqual(rim, [z - 200, z]);
      edges.push(z - 200, z);
      console.log(`${prefix}v in slab under r  -${heights.slab}..0 -> ${rim.join("..")} (explicit depth)`);
    }
  }

  assert.deepEqual(a.get("0..300"), windows, "A window sills and heads");
  assert.deepEqual(b.get("300..2700"), edges, "B slab edges at the voids");
  checkStair(facts, a, b, mesh, { bottom, riser, landing, head, between });
  return plan.pages;
}

function checkStair(facts, a, b, mesh, { bottom, riser, landing, head, between }) {
  const low = facts.levels[0];
  const [st] = low.stairs;
  const [door] = low.doors;
  const [turn] = st.landings;
  assert.deepEqual([st.id, st.dir, st.risers, st.riser_mm, turn.after_riser], ["st", "up", 28, riser, 14]);
  // Compare all three readings with the hand sum, even where the stair omits its own level.
  const verifyLanding = ({ sum, threshold, reported }) => {
    assert.equal(sum, landing, "floor plus local sill");
    assert.equal(threshold, landing, "door threshold");
    assert.equal(reported, between ? undefined : landing, "landing level");
  };
  const readings = { sum: low.heights.elevation + door.sill, threshold: door.level, reported: turn.level_mm };
  verifyLanding(readings);
  assert.equal(turn.level_omitted, between ? "skips-storey" : undefined);
  if (!between) {
    // All three readings are present here. Corrupt each alone by adding the base twice or never.
    for (const wrong of [-8400, 2800]) {
      const failure = { code: "ERR_ASSERTION", actual: wrong, expected: -2800 };
      for (const field of ["sum", "threshold", "reported"]) {
        assert.throws(() => verifyLanding({ ...readings, [field]: wrong }), failure);
      }
    }
  }
  assert.equal(facts.levels.at(-1).stairs[0].landings[0].level_omitted, "dir-down");
  assert.deepEqual(
    [door.id, door.on, door.sill, bottom + door.head, door.head - door.sill],
    ["front", { stair: "st", landing: 1 }, landing - bottom, head, 2100],
  );
  assert.deepEqual([low.openings[0].id, low.openings[0].head], ["pass", 2300]);

  assert.deepEqual(a.get("6300..7400"), [landing], "A landing");
  assert.deepEqual(b.get("0..7400"), [bottom], "B cased opening bottom");
  assert.deepEqual(b.get("0..300"), [bottom + 2300], "B cased opening head");
  assert.deepEqual(b.get("6300..7700"), [landing], "B landing through the threshold");
  assert.deepEqual(b.get("7400..7700"), [head], "B door head");
  assert.deepEqual(mesh("L-2/opening:pass:lining"), [bottom, bottom + 2300]);
  assert.deepEqual(mesh("L-2/door:front"), [landing, head]);
  const landingTop = mesh("L-2/stair:st", [8300, 900])[1];
  assert.equal(landingTop, landing + 5);
  const base = low.heights.elevation;
  const pass = low.openings[0];
  console.log(`L-2/pass on n  0..${pass.head} (explicit head) -> ${base}..${base + pass.head}`);
  console.log(`L-2/front on n  ${door.sill}..${door.head} (default +2100) -> ${door.level}..${base + door.head}`);
  const status = turn.level_mm ?? `unknown (${turn.level_omitted})`;
  console.log(`st.landing  ${turn.after_riser} x ${st.riser_mm} -> ${door.level} via front  level_mm ${status}`);
  console.log(
    `section A landing ${a.get("6300..7400")[0]}  B head ${b.get("7400..7700")[0]}  mesh landing ${landingTop}`,
  );
}

// Hand calculations from the two stops. The presence of an intermediate floor is independent.
const climb = { bottom: -5600, riser: 200, landing: -2800, head: -700 };
const negative = check("negative", source, { ...climb, middle: -2800 });
const split = check("split", change("middle", 2520), { ...climb, middle: -2520 });
const lower = check("lower", change("rise", 5880), {
  bottom: -5880,
  middle: -2800,
  riser: 210,
  landing: -2940,
  head: -840,
});
check("missing", missing, climb);
for (const { level, svg } of negative) {
  assert.ok(
    [split, lower].every((pages) => pages.find((p) => p.level === level).svg === svg),
    "plan L" + level,
  );
}

// More bands in the westward projection, away from the stair. Keep an actual budget refusal
// separate from a landing whose level is unknown. Never fill in a refused view from the mesh.
const crowded = source.replace(
  "    wall id=n",
  `    for i in 0..800 {
      wall partition thickness 100 height (1000 + i * 5) { (5000 - i * 300,i * 7) (5000 - i * 300,3000 + i * 7) }
    }
    wall id=n`,
);
const refused = drawView(crowded, { kind: "section", at: "A" });
assert.equal(refused.ok, false);
assert.equal(refused.refusal.code, "E3D_VIEW_TOO_LARGE");
assert.equal(refused.svg, undefined);
console.log("\ncrowded  section A budget-omitted (" + refused.refusal.code + ")");
