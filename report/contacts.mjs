import { compare } from "./observe.mjs";
import assert from "node:assert/strict";

// One horizontal host at y=0. Intersect normals analytically with the nearest rectangles.
// Measure the projected span separately from the centre-to-end contact tolerance.
export function cases() {
  const cases = [];
  for (const t of [1000, 400, 800, 1200]) {
    const h = t / 2;
    for (const kind of ["door", "window", "opening"]) {
      const add = (id, cat, rooms, x, target) => {
        const src = [
          'plan "Test" {',
          "wall id=w " + cat + " thickness " + t + " { (0,0) (6000,0) }",
          ...rooms.map(
            ([name, left, top, width, depth]) =>
              "room id=" + name + " at (" + left + "," + top + ") size " + width + "x" + depth + " uses living",
          ),
          kind + " id=d on w at " + x + " width 900",
          "schedule openings",
          "}",
        ].join("\n");
        const key = [id, t, kind].join("-");
        cases.push({ key, src, target, kind });
      };
      // G1. The front room ends 100 mm before the full-thickness probe.
      if (kind !== "window" && t >= 800) {
        assert.ok(2950 < 3000 && 3000 < 3050 && t - 100 > h);
        add(
          "G1",
          "exterior",
          [
            ["a", 0, 0, 6000, t - 100],
            ["b", 0, t - 100, 2950, 3000],
            ["c", 3050, t - 100, 2950, 3000],
          ],
          3000,
          ["exterior", "a"],
        );
      }
      // G2. There are two floors flush with opposite faces. No exterior end.
      if (t >= 800) {
        assert.ok(h < t - 100 && h + 3000 > t);
        add(
          "G2",
          "exterior",
          [
            ["a", 0, h, 6000, h - 100],
            ["b", 0, -h - 3000, 6000, 3000],
          ],
          3000,
          ["a", "b"],
        );
      }
      // G3. Existing edge contact 100 mm beyond the end. At 400 both rooms are flush.
      const y = Math.min(h, 200);
      const x = 3100;
      assert.ok(x - 3000 <= 200 && 3000 - (x - 450) === 350 && y <= 200);
      add(
        "G3",
        "partition",
        [
          ["a", 0, y, 3000, 3000],
          ["b", 0, -y - 3000, 6000, 3000],
        ],
        x,
        ["a", "b"],
      );
    }
  }
  return cases;
}
export function fails({ kind, target }, f) {
  if (kind === "window") return f.rows.W01 !== target.join(" / ");
  return (
    f.edges[0].ambiguous ||
    f.entrances.length !== Number(target.includes("exterior")) ||
    JSON.stringify(f.between[0]) !== JSON.stringify(target) ||
    (kind === "door" && f.rows.D01 !== target.join(" / "))
  );
}
if (process.argv[1]?.endsWith("/contacts.mjs")) {
  const filter = process.argv[2] ?? "";
  const selected = cases().filter((c) => c.key.startsWith(filter));
  assert.ok(selected.length);
  let bad = 0;
  for (const c of selected) {
    if (process.argv.includes("--source")) {
      console.log(c.src);
      continue;
    }
    const result = compare(c.src);
    const failed = fails(c, result.merged);
    bad += Number(failed);
    console.log(JSON.stringify({ case: c.key, expected: c.target, failed, ...result }));
  }
  if (!process.argv.includes("--source")) console.log({ plans: selected.length, failed: bad });
}
