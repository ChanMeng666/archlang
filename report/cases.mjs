import { readFileSync } from "node:fs";
import { drawView } from "@chanmeng666/archlang-3d";
import { sheet } from "./svg.mjs";

const source = name => readFileSync(new URL(name + ".arch", import.meta.url), "utf8");
function draw(s, side) {
  const result = drawView(s, side ? {kind:"elevation",side} : {kind:"section"});
  if (!result.ok) throw Error(JSON.stringify(result.refusal));
  return sheet(result.svg);
}

const wall = source("joint");
for (const [at,pitch] of [[5100,30],[5099,30],[5100,45]]) {
  const {scale,ground,paths} = draw(wall.replaceAll("5100",String(at)).replace("pitch 30","pitch "+pitch));
  const underside = 3100 + (5100-at)*Math.tan(pitch*Math.PI/180) - 150;
  const lines = paths.cut.filter(([x,y,u,v]) => y === v && Math.abs((ground-y)*scale-underside) < 0.1);
  console.log("joint",at,pitch,"horizontal cut spans in mm",lines.map(([x,,u]) => Math.round((u-x)*scale)));
}
