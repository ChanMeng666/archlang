// node hunt53/make-cases.mjs <out dir>: writes the OpenPlan3D and Plan JSON inputs of the report.
import { writeFileSync } from "node:fs";
const dir = process.argv[2], put = (n, j) => writeFileSync(`${dir}/${n}.json`, JSON.stringify(j));
const wall = (id, a, b, c, d, x = {}) => ({ id, start: { x: a, y: b }, end: { x: c, y: d }, thickness: 20, height: 270, ...x });
const ring = (x = {}) => [wall("n", 0, 0, 800, 0, x), wall("e", 800, 0, 800, 500, x), wall("s", 800, 500, 0, 500, x), wall("w", 0, 500, 0, 0, x)];
const proj = (f) => ({ id: "p", name: "Plan", floors: [{ id: "f", name: "Ground", level: 0, elevation: 0, ...f }] });
const room = (x = {}) => ({ id: "r", name: "Room", walls: ["n", "e", "s", "w"], ...x });
// A door with no `height` is 210 cm for OpenPlan3D; the walls are 200 cm.
put("o3d-low-wall", proj({ walls: ring({ height: 200 }), doors: [{ id: "d", wallId: "s", position: 0.5, width: 90 }], rooms: [room()] }));
const ids = ring(); ids[0].id = "exterior";
put("o3d-wall-id", proj({ walls: ids, doors: [{ id: "d", wallId: "exterior", position: 0.5, width: 90 }] }));
put("o3d-thin", proj({ walls: ring({ thickness: 0.00004 }) }));
put("o3d-two-heights", proj({ walls: ring({ height: 300, startHeight: 250, endHeight: 250 }), rooms: [room({ details: { roomType: 7 } })] }));
