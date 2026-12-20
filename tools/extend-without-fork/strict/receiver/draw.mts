import { compile } from "@chanmeng666/archlang";
import { deskpad } from "./desk.mjs";

const source = `plan "Workshop" {
  units mm
  grid 50
  room id=shop at (0,0) size 4000x3000 label "Workshop"
  walls from rooms exterior 200 partition 100
  window id=light on shop.top width 1200
  deskpad id=mine at (600,800) wide 1400 deep 700
}`;

const { svg, diagnostics } = compile(source, { plugins: [deskpad] });
const error = diagnostics.find((d) => d.severity === "error");
if (error) throw new Error(error.code + " " + error.message);
const outline = svg.split("\n").find((line) => line.includes("#1565c0"));
if (!outline) throw new Error("Missing desk outline");
console.log(outline);
