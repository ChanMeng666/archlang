/** tsx hunt53/o3d-cases.ts : hand-written OpenPlan3D projects, one oddity each. */
import { compile, describe as d, lint, openPlan3dToArch } from "../src/index.js";
const wall = (id: string, a: number, b: number, c: number, e: number, x = {}) => ({ id, start: { x: a, y: b }, end: { x: c, y: e }, thickness: 20, height: 270, ...x });
const ring = (ids = ["n", "e", "s", "w"], x = {}) => [wall(ids[0]!, 0, 0, 800, 0, x), wall(ids[1]!, 800, 0, 800, 500, x), wall(ids[2]!, 800, 500, 0, 500, x), wall(ids[3]!, 0, 500, 0, 0, x)];
const proj = (f: any, more = {}) => ({ id: "p", name: "P", floors: [{ id: "f", name: "G", level: 0, elevation: 0, doors: [], windows: [], rooms: [], ...f }], ...more });
const door = (wallId: string, position: number, x = {}) => ({ id: "d", wallId, position, width: 90, height: 210, type: "single", swingDirection: "left", flipSide: false, ...x });
const C: Record<string, any> = {
  "wall named exterior, door on it": proj({ walls: ring(["exterior", "e", "s", "w"]), doors: [door("exterior", 0.25)] }),
  "wall named exterior is the partition": proj({ walls: [...ring(), wall("exterior", 400, 0, 400, 500)], doors: [door("exterior", 0.25)] }),
  "wall named partition, two partitions": proj({ walls: [...ring(), wall("partition", 400, 0, 400, 500), wall("q", 400, 250, 800, 250)], doors: [door("partition", 0.25), door("q", 0.5, { id: "d2" })] }),
  "door at position 0": proj({ walls: ring(), doors: [door("n", 0)] }),
  "door wider than its wall": proj({ walls: ring(), doors: [door("w", 0.5, { width: 600 })] }),
  "door on a curved wall": proj({ walls: [{ ...wall("n", 0, 0, 800, 0), curvePoint: { x: 400, y: -200 } }, ...ring().slice(1)], doors: [door("n", 0.5)] }),
  "window on a curved wall": proj({ walls: [{ ...wall("n", 0, 0, 800, 0), curvePoint: { x: 400, y: -200 } }, ...ring().slice(1)], windows: [{ id: "v", wallId: "n", position: 0.3, width: 200, height: 120, sillHeight: 90, type: "standard" }] }),
  "wall 0.00004 cm thick": proj({ walls: ring(undefined, { thickness: 0.00004 }) }),
  "door 0.00004 cm wide": proj({ walls: ring(), doors: [door("n", 0.5, { width: 0.00004 })] }),
  "wall 200 cm, door default height": proj({ walls: ring(undefined, { height: 200 }), doors: [{ id: "d", wallId: "s", position: 0.5, width: 90 }] }),
  "half wall 100 cm, default window": proj({ walls: [...ring(), wall("half", 400, 0, 400, 500, { height: 100 })], windows: [{ id: "v", wallId: "half", position: 0.5, width: 90 }] }),
  "floor opening, one floor": proj({ walls: ring(), rooms: [{ id: "r", name: "Hole", walls: ["n", "e", "s", "w"], floorOpening: true }] }),
  "room name with line break and tab": proj({ walls: ring(), rooms: [{ id: "r", name: "Living\nroom\tA\u2028B", walls: ["n", "e", "s", "w"] }] }),
  "two doors with Chinese ids": proj({ walls: ring(), doors: [door("n", 0.2, { id: "门一" }), door("n", 0.7, { id: "门二" })] }),
  "legacy height beside end heights": proj({ walls: ring(undefined, { height: 300, startHeight: 250, endHeight: 250 }) }),
  "room type not text": proj({ walls: ring(), rooms: [{ id: "r", name: "", walls: ["n", "e", "s", "w"], details: { roomType: 7 } }] }),
  "furniture turned 90.5": proj({ walls: ring(), furniture: [{ id: "a", catalogId: "sofa", position: { x: 400, y: 250 }, rotation: 90.5, scale: { x: 1, y: 1, z: 1 } }] }),
  "stairs named like the flip component": proj({ walls: ring(), stairs: [{ id: "stair_flip_1", position: { x: 300, y: 250 }, rotation: 180, width: 90, depth: 260, riserCount: 14 }] }),
  "two flipped stairs, one id s": proj({ walls: ring(), stairs: [{ id: "s2", position: { x: 300, y: 250 }, rotation: 180, width: 90, depth: 260, riserCount: 14 }, { id: "t", position: { x: 600, y: 250 }, rotation: 90, width: 90, depth: 260, riserCount: 14 }] }),
  "floor heights 0 apart": { id: "p", name: "P", floors: [0, 1].map((i) => ({ id: `f${i}`, name: `F${i}`, level: i, elevation: 0, walls: ring() })) },
  "no floors key": { id: "p", name: "P" }, "empty object": {}, "array": [], "a Plan JSON": { version: 1, plan: "x", rooms: [] },
  "negative level": { id: "p", name: "P", floors: [-1, 0].map((i, k) => ({ id: `f${k}`, name: `F${k}`, level: i, walls: ring() })) },
  "levels 0 and 5": { id: "p", name: "P", floors: [0, 5].map((i, k) => ({ id: `f${k}`, name: `F${k}`, level: i, walls: ring() })) },
  "wall end 4 cm short": proj({ walls: [wall("n", 0, 0, 796, 0), ...ring().slice(1)], rooms: [{ id: "r", name: "A", walls: ["n", "e", "s", "w"] }] }),
  "room name only spaces": proj({ walls: ring(), rooms: [{ id: "r", name: "  ", walls: ["n", "e", "s", "w"] }] }),
  "opening id equal to a room id of the wall loop": proj({ walls: ring(["room_1", "e", "s", "w"]) }),
};
for (const [k, p] of Object.entries(C)) {
  const r = openPlan3dToArch(p);
  console.log(`\n## ${k}: ok=${r.ok}`); for (const x of r.diagnostics) console.log("  import:", x.code, x.message);
  if (!r.source) continue;
  const errs = compile(r.source).diagnostics; for (const x of errs) console.log("  compile:", x.severity, x.code, x.message);
  const f: any = d(r.source); console.log("  ", JSON.stringify({ rooms: f.rooms?.map((q: any) => [q.id, q.label, q.area_m2, q.net_area_m2]), doors: f.doors?.map((q: any) => [q.id, q.between, q.at, q.width]), ids: r.report!.ids.map((i) => `${i.from}->${i.to}`) }));
  console.log(r.source.split("\n").filter((l) => /door|window|stair|void|place/.test(l)).join("\n"));
}
