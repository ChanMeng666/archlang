import assert from "node:assert/strict";
import { call, cli, mark, totals } from "./check.mjs";
for (const [name, width] of [
  ["cn", 2000],
  ["uk", 2350],
  ["us", 2334],
]) {
  const profile = name + "-residential-advisory";
  const pair = [0, 2200.4].map(
    (x) => `plan "P" {
  room id=a at (${x},0) size ${width}x4500 uses bedroom
  walls from rooms exterior 200 partition 100
  door on a.bottom at center width 900
  window on a.top width 1200
}`,
  );
  const out = pair.map((s, i) => {
    const v = call(s, i * 2, "validate", "--profile", profile, "--strict");
    const t = cli(s, "score", "--taste", profile);
    console.log(
      "W1",
      profile,
      v.ok,
      v.summary,
      v.diagnostics.map((d) => d.message),
      t.score,
      t.advisory,
    );
    if (i) assert.match(v.diagnostics[0].message, /0 mm short/);
    return [v.ok, t.score, t.advisory];
  });
  assert.deepEqual(out, [
    [true, out[0][1], []],
    [false, out[0][1], [{ code: "W_ROOM_TOO_NARROW", warnings: 1 }]],
  ]);
  mark("W1", ...pair);
}
totals();
