/** RM9.367. Vary only the two sources of curve call-outs, leaving straight dimensions in place. */
import { readFileSync } from "node:fs";

const circle = `plan "Same circle" {
  units mm
  paper A3 landscape
  scale 1:50
  dims auto overall
  room id=r circle at (4000,4000) radius 3000 label "Pavilion"
  dim diameter r
}`;

export const curveDimCases = [
  { name: "library", labels: ["R8000", "φ16000"] },
  { name: "hexagon-pavilion", labels: ["φ6000"] },
  { name: "circle", labels: ["φ6000"] },
].flatMap(({ name, labels }) => {
  const both = name === "circle" ? circle : readFileSync(`examples/${name}.arch`, "utf8");
  const auto = both.replace(/^[ \t]*dim (?:radius|diameter) .+$/gm, "");
  const withoutAuto = (src: string) => src.replace(/^[ \t]*dims auto .+$/gm, "");
  return [
    { name, labels, mode: "both", src: both, count: 1 },
    { name, labels, mode: "automatic", src: auto, count: 1 },
    { name, labels, mode: "authored", src: withoutAuto(both), count: 1 },
    { name, labels, mode: "neither", src: withoutAuto(auto), count: 0 },
  ];
});
