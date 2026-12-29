import { readFileSync } from "node:fs";
import { drawView } from "@chanmeng666/archlang-3d";
import { sheet } from "./svg.mjs";

const source = (name) => readFileSync(new URL(name + ".arch", import.meta.url), "utf8");
function draw(s, side) {
  const result = drawView(s, side ? { kind: "elevation", side } : { kind: "section" });
  if (!result.ok) throw Error(JSON.stringify(result.refusal));
  return sheet(result.svg);
}

const wall = source("joint");
for (const [at, pitch] of [
  [5100, 30],
  [5099, 30],
  [5100, 45],
]) {
  const { scale, ground, paths } = draw(wall.replaceAll("5100", String(at)).replace("pitch 30", "pitch " + pitch));
  const underside = 3100 + (5100 - at) * Math.tan((pitch * Math.PI) / 180) - 150;
  const lines = paths.cut.filter(([, y, , v]) => y === v && Math.abs((ground - y) * scale - underside) < 0.1);
  console.log(
    "joint",
    at,
    pitch,
    "horizontal cut spans in mm",
    lines.map(([x, , u]) => Math.round((u - x) * scale)),
  );
}

// Factorial sweep. The original and 45-degree controls above recur here.
for (const roof of ["ridge x", "edges eave eave eave eave", "rise up", "rise down"]) {
  const failures = [];
  for (let pitch = 10; pitch <= 50; pitch += 5) {
    const { scale, ground, paths } = draw(wall.replace("ridge x", roof).replace("pitch 30", "pitch " + pitch));
    const top = 3100 + (roof === "rise down" ? 5200 * Math.tan((pitch * Math.PI) / 180) : 0);
    const spans = paths.cut.filter(
      ([a, y, b, t]) => y === t && Math.abs((ground - y) * scale - (top - 150)) < 0.15 && (b - a) * scale > 1000,
    );
    if (spans.length) failures.push([pitch, spans.map(([x, , u]) => Math.round((u - x) * scale))]);
  }
  console.log(roof, "extra full-width joints [pitch, lengths]", JSON.stringify(failures));
}

for (const side of [undefined, "west"]) {
  const { scale, ground, paths } = draw(source("passage"), side);
  const widths = side ? [1000] : [200];
  const heads = paths[side ? "edge" : "cut"].filter(
    ([a, y, b, t]) => y === t && y < ground && widths.includes(Math.round((b - a) * scale)),
  );
  console.log(
    "passage",
    side || "section",
    "head heights in mm",
    heads.map(([, y]) => Math.round((ground - y) * scale)),
  );
}

for (const look of ["east", "west"]) {
  for (const x of [2499, 2500, 2501, 3499, 3500, 3501]) {
    const src = source("shaft").replaceAll("2500", String(x)).replace("east", look);
    const { paths } = draw(src);
    const frame = !!paths["cut-secondary"];
    const shaft = paths.lining.length > 2;
    const expected = look === "east" ? 2500 < x && x <= 3500 : 2500 <= x && x < 3500;
    console.log(look, x, { frame, shaft, expected }, frame === expected && shaft === expected ? "ok" : "MISMATCH");
  }
}

// Project the roof window through all four façades of the same small plan.
// The rectangle is measured on the 30° slope. Its lower end is 500 mm down the slope from centre.
for (const side of ["north", "east", "south", "west"]) {
  const { scale, ground, paths } = draw(source("shaft"), side);
  const topPaths = paths.edge.filter(([a, b, c, d]) => a === c && b !== d);
  if (side !== "north") {
    console.log(side, "roof-window uprights", topPaths.length, topPaths.length ? "MISMATCH" : "ok");
    continue;
  }
  const left = Math.min(...paths.outline.flatMap(([a, , c]) => [a, c]));
  // Screen left is x=7400 on this view. The eave datum is at y=-100.
  const expected = [
    [3500, 2500, 500],
    [3460, 2540, 460],
  ];
  for (const [x0, x1, height] of expected) {
    const bottom = 2700 + 1300 * Math.tan(Math.PI / 6) - height / 2;
    const ok = [x0, x1].every((x) =>
      topPaths.some(
        ([a, b, , d]) =>
          Math.abs(7400 - (a - left) * scale - x) < 0.1 &&
          Math.abs((ground - b) * scale - bottom) < 0.1 &&
          Math.abs((b - d) * scale - height) < 0.1,
      ),
    );
    console.log(side, "roof window", x0 - x1, height, ok ? "ok" : "MISMATCH");
  }
}
