import assert from "node:assert/strict";
import { harness, roots, snapshot } from "./io.mjs";
const cases = [];
for (const t of [100, 399, 400, 800, 1000, 1081, 1082, 1100, 1200]) {
  const dx = 6300 - 6000;
  const sample = Math.hypot(dx, 1800 / 4);
  assert.ok(dx > 200);
  for (const window of [false, true]) {
    const lines = [
      'plan "Test" {',
      "wall id=w exterior thickness " + t + " { (0,0) (6000,0) }",
      "room id=a at (6300,0) size 4000x1800 uses living",
    ];
    if (window) lines.push("window id=x on w at 5850 width 300");
    cases.push({ key: "G4-" + t + (window ? "-window" : ""), src: [...lines, "}"].join("\n"), sample });
  }
}
const sampleRows = [
  'plan "Test" {',
  "  units mm",
  "",
  "# Note",
  "  column at (0, 0) size 100x100",
  "  # Note",
  "  column at (500, 0) size 100x100",
  "}",
];
for (const flip of [false, true]) {
  const src = sampleRows.map((s, i) => s + ((i === 3 || i === 5) && i === (flip ? 5 : 3) ? "\r\n" : "\n")).join("");
  cases.push({ key: flip ? "W2-last" : "W2-first", src, expected: src.replace("\n# Note", "\n  # Note") });
}
const results = new Map();
for (const [version, root] of Object.entries(roots)) {
  const h = await harness(root);
  try {
    for (const { key, src, expected, sample } of cases) {
      const result = results.get(key) ?? { key, src, expected, sample };
      if (key.startsWith("G4")) {
        const lint = await h.cli(["lint", "-", "--json"], src);
        const describe = await h.cli(["describe", "-", "--json"], src);
        assert.ok(lint.json.ok && describe.json.ok);
        const hint = lint.json.diagnostics.find((d) => d.code === "W_HABITABLE_NO_WINDOW").hints[0];
        const windows = describe.json.windows;
        if (windows.length) assert.equal(windows[0].room, null);
        const observables = snapshot(h.core, src);
        if (version === "main") result.control = { observables, rawLint: lint.out, rawDescribe: describe.out };
        else {
          if (sample && (key.startsWith("G4-100-") || /^G4-(100|399)(-|$)/.test(key))) {
            assert.deepEqual({ observables, rawLint: lint.out, rawDescribe: describe.out }, result.control);
          }
          delete result.control;
        }
        result[version] = { hint, windows, failed: hint.startsWith("Add") };
      } else {
        result[version] = {};
        const before = snapshot(h.core, src);
        for (const via of ["disk", "mcp"]) {
          const [a, b] = await h[via](src, "fmt", ["--write"]);
          assert.equal(a.status, 0);
          assert.equal(b.json.changed, false);
          assert.equal(a.text, b.text);
          assert.deepEqual(before, snapshot(h.core, a.text));
          assert.deepEqual(before, snapshot(h.core, b.text));
          result[version][via] = {
            text: a.text,
            failed: a.text !== expected,
            changed: [a.json.changed, b.json.changed],
          };
        }
      }
      results.set(key, result);
    }
  } finally {
    await h.close();
  }
}
for (const row of results.values()) console.log(JSON.stringify(row));
