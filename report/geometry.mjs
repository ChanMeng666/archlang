import assert from "node:assert/strict";
import { describe, resolvePlan } from "../dist/index.js";
import { sample, random, expose } from "./probe.mjs";
const d3 = "packages/archlang-3d/src/";
expose({
  "src/wall-ref.ts": "hasSegment",
  "src/describe/fabric.ts": "sameSegment",
  "src/lint/clearance-measure.ts": "distToRect,stripBox",
  "src/furniture-relation.ts": "stripRect",
  "src/elements/door.ts": "leafSlab",
  "src/wall-lowering.ts": "boxesOverlap",
  "src/geometry/arc-band.ts": "inBox",
  "src/lint/in-line-run.ts": "unitOf",
  "src/lint/rules/openings.ts": "unitOf",
  "src/opening-junctions.ts": "unitOf",
  "src/analyze/carried-roof.ts": "boxOf",
  "src/lint/rules/room-past-roof.ts": "boxOf,touch",
  [d3 + "scene3d/dormers.ts"]: "boxOf,meets",
  [d3 + "mesh/roof.ts"]: "area2",
  [d3 + "mesh/extrude.ts"]: "area2",
});
const g = await import("../src/geometry.ts");
const rooms = await import("../src/analyze/rooms.ts");
const rings = await import("../src/geometry/room-ring.ts");
const { boxOf: carried } = await import("../src/analyze/carried-roof.ts");
const { boxOf: roofBox, touch } = await import("../src/lint/rules/room-past-roof.ts");
const { boxOf: dormerBox, meets } = await import("../packages/archlang-3d/src/scene3d/dormers.ts");
const { boxOf: terrainBox, meet } = await import("../packages/archlang-3d/src/scene3d/terrain.ts");
const { boxOf: planBox, boxesMeet: planMeet } = await import("../packages/archlang-3d/src/roofplan/geometry.ts");
const { roomClearShortSideMm, garageClearDepth } = await import("../src/lint/rules/per-room.ts");
const { innerFaceOfRoomEdge } = await import("../src/fixture-orientation.ts");
const { storeyClearSpans } = await import("../src/clear-spans.ts");
const { wallOf, hasSegment } = await import("../src/wall-ref.ts");
const { hostWallOf } = await import("../src/ir/groups.ts");
const { sameSegment, diffFabricOf } = await import("../src/describe/fabric.ts");
const { describeRooms } = await import("../src/describe/select-rooms.ts");
const { roomCardFacts } = await import("../playground/src/room-facts.ts");
const { isOnSomeWall, hostSegmentForWalls } = await import("../src/geometry/host-wall.ts");
const { isOnHost } = await import("../src/analyze/connectors.ts");
const { leavesOf, connectorClearWidth } = await import("../src/analyze/access-graph.ts");
const { activeLeafWidth, unitOf } = await import("../src/opening-junctions.ts");
const { unitOf: lineUnit } = await import("../src/lint/in-line-run.ts");
const { unitOf: runUnit } = await import("../src/lint/rules/openings.ts");
const { sectorIntersectsRect, swingGap } = await import("../src/geometry/swing-overlap.ts");
const { leafSlab } = await import("../src/elements/door.ts");
const { openLeaf } = await import("../packages/archlang-3d/src/mesh/build.ts");
const { umPoint } = await import("../packages/archlang-3d/src/units.ts");
const { distToRect, stripBox } = await import("../src/lint/clearance-measure.ts");
const { distPointToRect } = await import("../src/lint/measure.ts");
const { stripRect } = await import("../src/furniture-relation.ts");
const { boxesOverlap } = await import("../src/wall-lowering.ts");
const { boxesMeet } = await import("../src/geometry/grid-index.ts");
const { inBox } = await import("../src/geometry/arc-band.ts");
const { pointInRect } = await import("../src/geometry/rect.ts");
const { polygonSignedArea2 } = await import("../src/geometry/polygon.ts");
const { ringArea2 } = await import("../src/geometry/slab-area.ts");
const { signedArea } = await import("../packages/archlang-3d/src/walls/ownership.ts");
const { area2: mesh } = await import("../packages/archlang-3d/src/mesh/extrude.ts");
const { area2: roof } = await import("../packages/archlang-3d/src/mesh/roof.ts");
const { signedArea2 } = await import("../packages/archlang-3d/src/roofplan/geometry.ts");
const { arcFromChord } = await import("../src/geometry/arc.ts");
const rng = random(4506),
  seen = new Set();
const n = {};
function equal(name, ...values) {
  for (let i = 1; i < values.length; i++)
    for (let j = 0; j < i; j++) {
      assert.deepEqual(values[i], values[j], name + " " + i + " vs " + j);
      n[name] = (n[name] ?? 0) + 1;
    }
}
function plan(source) {
  assert.ok(!seen.has(source));
  seen.add(source);
  sample(source);
  const q = resolvePlan(source);
  assert.ok(q.ir && !q.diagnostics.some((d) => d.severity === "error"), source);
  return q.ir;
}
const kinds = ["hinged", "double", "sliding", "glazed_sliding", "pocket", "barn", "bifold", "garage", "opening"];
for (let i = 0; i < 144; i++) {
  const t = 2 * (50 + rng(101)),
    w = 3400 + 2 * rng(601),
    h = 5200 + 2 * rng(601);
  const v = kinds[i % kinds.length],
    width = 800 + 2 * rng(501);
  const id = i % 2 ? "exterior" : "a",
    key = "d" + i;
  const kind = v === "opening" ? "opening" : "door";
  const stmt = kind === "opening" ? "opening id=" + key : "door id=" + key + " " + v;
  const src = `plan "P" {grid 0 room id=${id} at (0,0) clear ${w}x${h} walls from rooms exterior ${t} partition 100 ${stmt} on ${id}.top at center width ${width}}`;
  const ir = plan(src),
    s = describe(src),
    r = ir.elements.find((e) => e.kind === "room");
  const door = ir.elements.find((e) => e.kind === kind),
    b = rooms.roomBox(r),
    wallSegs = ir.walls.flatMap(g.segmentsOfWall);
  const ctx = { ir, roomRects: new Map([[id, b]]), rules: { fixtureWallTolMm: 100 }, wallSegs };
  const span = storeyClearSpans(ir)(r);
  const short = roomClearShortSideMm(ctx, r);
  equal("room clear width", span.raw, short, w);
  if (v === "garage")
    equal("garage depth", garageClearDepth({ ...ctx, doors: [door], rules: { ...ctx.rules, tolMm: 200 } }, r).mm, h);
  equal("ring", rooms.roomRing(b), rings.roomRing(r));
  const fixed = { x: 0, y: b.h / 2 };
  const face = innerFaceOfRoomEdge(b, "left", ir.walls, 100);
  const dim = g.projectToWallFace(ir.walls, fixed, { x: -1, y: 0 }, "clear").at.x;
  const outer = g.projectToWallFace(ir.walls, fixed, { x: -1, y: 0 }, "faces").at.x;
  equal("face", face, dim, t / 2);
  equal("outer", outer, -t / 2);
  const leaf = activeLeafWidth(door);
  equal("leaf width", leaf, width / leavesOf(door));
  const a = kind === "opening" ? 0 : 60;
  equal(
    "passage",
    s.access.edges[0].estimatedClearWidth,
    connectorClearWidth(kind, width, a, leavesOf(door)),
    leaf - a,
  );
  const card = roomCardFacts(s.rooms[0], s),
    only = describeRooms(s, [id]);
  equal(
    "room ids",
    [card.doors, card.openings],
    [only.doors.length, only.openings.length],
    kind === "door" ? [1, 0] : [0, 1],
  );
  equal(
    "host id",
    wallOf(ir.walls, door.host).id,
    hostWallOf(door.host, ir.walls).id,
    diffFabricOf(ir).hosts.get(key).wall,
  );
  const sign = rng(2) ? 1 : -1;
  const ys = (sign * t) / 2;
  const body = `wall exterior thickness ${t} face ${sign === 1 ? "right" : "left"} {(0,${ys}) (${w},${ys})}`;
  const shape = plan(`plan "P" {grid 0 ${body}}`).walls[0];
  equal("survey centreline", shape.points, [
    { x: 0, y: 0 },
    { x: w, y: 0 },
  ]);
}
let tip = 0;
for (let i = 0; i < 512; i++) {
  const x = rng(40001) - 20000,
    y = rng(40001) - 20000,
    w = 1 + rng(5000),
    h = 1 + rng(5000);
  const p = { x: x + rng(9000) - 1500, y: y + rng(9000) - 1500 };
  const box = { x, y, w, h };
  const corners = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
  const ring = corners.slice(0, 3 + (i % 2));
  if (rng(2)) ring.reverse();
  const arr = ring.map(umPoint);
  equal(
    "twice signed area",
    polygonSignedArea2(ring),
    ringArea2(ring),
    2 * signedArea(ring),
    mesh(arr) / 1e6,
    roof(arr) / 1e6,
    signedArea2(arr) / 1e6,
  );
  const a = corners[0],
    b = corners[1],
    c = corners[2];
  const shape = { id: "w", category: "exterior", points: corners, thickness: 100, closed: !!rng(2) };
  const q = rng(2) ? p : corners[rng(4)];
  equal("membership", hasSegment(shape, a, q), sameSegment(shape, a, q));
  const walls = [
    shape,
    {
      ...shape,
      points: [c, b],
      id: "v",
      thickness: 200,
      category: "partition",
      closed: false,
      ...(i % 2 ? { arcs: [arcFromChord(c, b, h, "cw", false)] } : {}),
    },
  ];
  const ref = [undefined, "w", "partition", "missing"][i % 4],
    host = g.hostInfoForWalls(walls, p, ref);
  equal("nearest wall", host, new g.WallGrid(walls).hostInfo(p, ref), {
    host: hostSegmentForWalls(walls, p, ref),
    onWall: isOnSomeWall(walls, p, ref),
  });
  equal("on host", host.onWall, isOnHost({ host: host.host, at: p }));
  equal("point rectangle", inBox(q, box), pointInRect(q.x, q.y, box));
  equal("distance", distToRect(p, box), distPointToRect(p, box));
  const bb = { minX: x, minY: y, maxX: x + w, maxY: y + h };
  const other = { minX: p.x, minY: p.y, maxX: p.x + 800, maxY: p.y + 1200 };
  const tup = ring.map((p) => [p.x, p.y]);
  const bx = [x, y, x + w, y + h],
    by = [p.x, p.y, p.x + 800, p.y + 1200];
  equal("extents", carried(ring), roofBox(ring), terrainBox(tup), dormerBox(tup), planBox([tup]), bx);
  equal(
    "bounds",
    boxesMeet(bb, other),
    boxesOverlap(bb, other),
    touch(bx, by),
    meet(bx, by),
    meets(bx, by),
    planMeet(bx, by),
  );
  const u = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 0, y: -1 },
  ][i % 4];
  const strip = { face: x, lo: y, hi: y + h, depth: w, u };
  equal("strip", stripRect(strip), stripBox(strip));
  const vec = i % 3 ? { x: w, y: -h } : { x: 0, y: 0 };
  equal("unit", unitOf(vec), lineUnit(vec), runUnit(vec));
  const d = {
    at: { x, y },
    host: { ...g.segmentsOfWall(shape)[0], b: { x: x + u.x * 2000, y: y + u.y * 2000 } },
    width: 700 + 2 * rng(601),
    hinge: rng(2) ? "left" : "right",
    swing: rng(2) ? "in" : "out",
    doorKind: rng(2) ? "hinged" : "double",
  };
  const leaves = g.doorLeaves(d);
  equal("sweeps", leaves, g.tangentDoorLeaves(d));
  for (const s of leaves) {
    const a = leafSlab(s, 40).map(umPoint);
    const b = openLeaf(umPoint(s.hinge), umPoint(s.farJamb), umPoint(s.leafEnd), 40000).outer;
    for (let j = 0; j < 4; j++) {
      const dt = Math.hypot(a[j][0] - b[j][0], a[j][1] - b[j][1]);
      tip = Math.max(tip, dt);
      assert.ok(dt <= (j === 2 ? 1 : 0));
    }
    const rect = { x: x + rng(2600) - 1300, y: y + rng(2600) - 1300, w: 20 + rng(400), h: 20 + rng(400) };
    const gap = swingGap(s, rect);
    equal("sector", sectorIntersectsRect(s, rect, 0), gap === 0);
    equal("clearance", sectorIntersectsRect(s, rect, 50), gap + 1e-6 < 50);
  }
}
console.log("plans", seen.size, "affected 0", "max tip delta (um)", tip, n);
