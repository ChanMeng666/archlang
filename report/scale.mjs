import { count } from "./count.mjs";
import { cli } from "./cli.mjs";
import { compile } from "../dist/index.js";

const column = (grid, x, y = 0) =>
  (grid ? "grid " + grid + " " : "") + "column id=c at (" + x + "," + y + ") size 200x200";
const door = "grid 100 wall id=w exterior thickness 200 { (0,0) (4000,0) } door id=d ";
const witnesses = [
  column(100, 140),
  column(100, -140),
  column(100, "140mm"),
  column(100, "0.14m"),
  column(100, 140, -100),
  door + "at (1140,0) width 800",
  door + "on w at 1140 width 800",
  column(0.5, 101),
  column(2.5, 105),
  column(0, "0.00"),
];
for (const [i, body] of witnesses.entries()) {
  const input = 'plan "P" { ' + body + " }";
  const factor = i === 7 || i === 8 ? "0.5" : "2";
  const { status, json: j } = await cli(["transform", "-", "--scale", factor, "--json", "--dry-run"], input);
  const codes = (s) => compile(s).diagnostics.map((d) => d.code);
  count(input, status !== 0 || (i === 8 && !j.source.includes("(52.5,0)")) || (i === 9 && j.changed));
  console.log(
    JSON.stringify({
      input,
      factor,
      status,
      reason: j.reason,
      error: j.error,
      source: j.source,
      changed: j.changed,
      numbers: j.numbers,
      offGrid: j.geometry?.off_grid_tolerance_mm,
      off: j.geometry?.max_error_mm,
      before: codes(input),
      after: j.source && codes(j.source),
    }),
  );
}

// From snapped x to snapped (2x), absolute difference from 2*snap(x) is
// one full grid for each offset below. Check both signs and four equivalent spellings.
const totals = { tested: 0, refused: 0, wrongResult: 0 };
for (const sign of [1, -1])
  for (const offset of [30, 40])
    for (const base of [100, 500, 1100]) {
      const x = sign * (base + offset);
      for (const literal of [String(x), x + "mm", x / 1000 + "m", x + ".0"]) {
        const input = 'plan "P" { ' + column(100, literal) + " }";
        const { json: j } = await cli(["transform", "-", "--scale", "2", "--json", "--dry-run"], input);
        totals.tested++;
        count(input, !j.ok || j.geometry.max_error_mm !== 100 || j.geometry.off_grid_tolerance_mm !== 150);
        if (!j.ok) {
          if (j.reason !== "not-uniform") throw new Error(j.error);
          totals.refused++;
        } else if (j.geometry.max_error_mm !== 100 || j.geometry.off_grid_tolerance_mm !== 150) totals.wrongResult++;
      }
    }
console.log(totals);
