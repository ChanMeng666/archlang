import { count } from "./count.mjs";
import { planToJson, planJsonToArch } from "../dist/index.js";
import { cli } from "./cli.mjs";

const w = "wall id=w exterior thickness 100 { (0,0) (3000,0) }";
for (const [body, key, fields] of [
  [w + " opening id=o at (1000,0) width 800", "openings", { hinge: "left", swing: "out" }],
  [w + " window id=v at (1000,0) width 800", "openings", { swing: "in" }],
  ["furniture id=f bed at (0,0)", "furniture", { anchor: "top-left", flush: true }],
  [w, "walls", { material: "poche", material_scale: 2, material_angle: 30 }],
]) {
  const input = 'plan "P" { ' + body + " }";
  const projection = planToJson(input);
  if (!projection.json || projection.dropped) throw new Error(input);
  const doc = JSON.parse(JSON.stringify(projection.json));
  const original = planJsonToArch(doc);
  Object.assign(doc[key][0], fields);
  const after = planJsonToArch(doc);
  const result = await cli(["compile", "-", "--from-json", "-o", "-"], JSON.stringify(doc));
  count(input, after.diagnostics.length === 0 && original.source === after.source);
  console.log(
    JSON.stringify({
      input,
      key,
      fields,
      ...after,
      unchanged: original.source === after.source,
      status: result.status,
      stderr: result.stderr,
    }),
  );
}
