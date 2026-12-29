import assert from "node:assert/strict";
import { runCli } from "../src/cli/run.ts";
import { counter, random, plan, cli } from "./common.mjs";
const rand = random(2304),
  counts = counter();
const overlap = "W_FURNITURE_OVERLAP",
  stale = "W_EXPECT_UNFULFILLED";
const prefix = "expect " + overlap + ' reason "Deliberate overlap"\n';
let calls = 0,
  matches = 0,
  misses = 0,
  unexpected = 0;
async function invoke(s, cmd) {
  let out = "",
    err = "";
  const exit = await runCli([...cmd.split(" "), "--json", "--strict", "--quiet"], {
    stdout: {
      write: (x) => {
        out += x;
      },
    },
    stderr: {
      write: (x) => {
        err += x;
      },
    },
    readStdin: () => Buffer.from(s),
    cwd: () => process.cwd(),
    env: {},
  });
  calls++;
  assert([0, 2].includes(exit) && out, cmd + " " + err);
  return { exit, ...JSON.parse(out) };
}
async function test(s, units, i) {
  // Every pair sharing strictly positive area reports on the later box.
  // Coordinates are multiples of 100 mm, well away from tolerance.
  let expected = 0,
    extra = 0,
    unfulfilled = 0;
  units.forEach(({ x, y, marked }, j) => {
    const earlier = units.slice(0, j).filter((b) => Math.abs(b.x - x) < 500 && Math.abs(b.y - y) < 500).length;
    const match = Number(marked && earlier > 0);
    expected += match;
    extra += earlier - match;
    unfulfilled += Number(marked && !earlier);
  });
  matches += expected;
  misses += unfulfilled;
  unexpected += extra;
  const commands = [
    "validate -",
    "lint -",
    "compile -",
    [
      "validate - --stage walls",
      "validate - --stage fixtures",
      "validate - --code " + overlap,
      "lint - --severity error",
      "validate - --profile uk-residential-advisory",
      "lint - --code " + stale,
    ][i % 6],
  ];
  for (const cmd of commands) {
    const base = await invoke(s, cmd),
      hidden = await invoke(s, cmd + " --hide-expected");
    const early = cmd.endsWith("walls"),
      staged = cmd.includes("--stage");
    const filter = cmd.includes("--severity") || cmd.endsWith(stale);
    const seePairs = !early && !filter;
    const seeStale = !staged && !cmd.includes("--severity") && !cmd.endsWith(overlap);
    const ok = (early || !extra) && (staged || !unfulfilled);
    const label = s + "\n" + cmd + "\n" + JSON.stringify(base.diagnostics);
    assert.equal(base.exit, ok ? 0 : 2, label);
    assert.equal(base.ok, ok, label);
    assert.equal(base.hidden_expected, undefined);
    assert.equal(hidden.exit, base.exit, label);
    assert.equal(hidden.ok, base.ok, label);
    assert.deepEqual(hidden.summary, base.summary, label);
    assert.deepEqual(hidden.next, base.next, label);
    assert.equal(hidden.hidden_expected, seePairs ? expected : 0, label);
    assert.deepEqual(
      hidden.diagnostics,
      base.diagnostics.filter((d) => !d.expectation),
      label,
    );
    assert.equal(hidden.diagnostics.filter((d) => d.code === overlap).length, seePairs ? extra : 0, label);
    assert.equal(hidden.diagnostics.filter((d) => d.code === stale).length, seeStale ? unfulfilled : 0, label);
    assert.equal(base.diagnostics.length, (seePairs ? expected + extra : 0) + (seeStale ? unfulfilled : 0), label);
  }
  counts.add(s);
}
for (let i = 0; i < 96; i++) {
  const units = Array.from({ length: 2 + rand(5) }, () => ({
    x: 100 * rand(9),
    y: i + 100 * rand(7),
    marked: !!rand(2),
  }));
  const text = units.map(
    ({ x, y, marked }, j) =>
      (marked ? prefix : "") + "furniture id=f" + j + " box at (" + x + "," + y + ") size 500x500",
  );
  await test(plan(text.join("\n")), units, i);
}
for (let i = 0; i < 24; i++) {
  const y = 2000 + i,
    n = 2 + rand(4),
    dx = 100 * (1 + rand(6));
  const units = Array.from({ length: n }, (_, j) => ({ x: j * dx, y, marked: true }));
  const statement = prefix + "furniture box at (i*" + dx + "," + y + ") size 500x500";
  await test(plan("for i in 0.." + n + " {\n" + statement + "\n}"), units, i);
  const lines = ["component piece() {\n" + prefix + "furniture id=b box at (0,0) size 500x500\n}"];
  for (const [j, u] of units.entries()) lines.push("place piece() as p" + j + " at (" + u.x + "," + u.y + ")");
  await test(plan(lines.join("\n")), units, i);
}
console.log(counts.result(), { matches, misses, unexpected, calls });
for (const f of ["", " --hide-expected"]) {
  const r = cli("validate report/expected.arch --strict" + f);
  console.log(
    r.summary,
    r.hidden_expected,
    r.diagnostics.map((d) => [d.code, !!d.expectation]),
    r.next?.code,
  );
}
