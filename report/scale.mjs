// Run the full command, including impact checks, with in-memory stdin and stdout.
import assert from "node:assert/strict";
import { runCli } from "../src/cli/run.ts";
import { planToJson } from "../dist/index.js";
import { generate } from "./plans.mjs";

const counts = {},
  examples = {};
for (const { index, forms } of generate()) {
  for (const [i, { src, expected }] of forms.entries()) {
    let out = "",
      err = "";
    const code = await runCli(["transform", "-", "--scale", "2", "--dry-run", "--json"], {
      readStdin: () => Buffer.from(src),
      cwd: () => process.cwd(),
      env: {},
      stdout: {
        write(s) {
          out += s;
        },
      },
      stderr: {
        write(s) {
          err += s;
        },
      },
    });
    assert(out, err);
    const r = JSON.parse(out);
    const verdict = (i ? "control " : "polygon ") + (r.ok ? "ok" : r.reason);
    counts[verdict] = (counts[verdict] ?? 0) + 1;
    assert.equal(r.wrote, false);
    if (r.ok) {
      assert.equal(code, 0);
      const docs = planToJson(r.source);
      const doc = docs.pages?.at(-1).json ?? docs.json;
      const rows = doc.furniture.filter((f) => /^(unit\.)?t\d*$/.test(f.id));
      assert.equal(rows.length, expected.length);
      if (!i)
        assert.deepEqual(
          rows[0].polygon.map((p) => [p.x, p.y]),
          expected[0].map(([x, y]) => [2 * x, 2 * y]),
        );
      else
        for (const [j, row] of rows.entries()) {
          const ps = expected[j];
          const span = (k) => Math.max(...ps.map((p) => p[k])) - Math.min(...ps.map((p) => p[k]));
          assert.deepEqual([row.width, row.height], [span(0), span(1)]);
        }
    } else {
      assert.equal(code, 2);
      examples[verdict] ??= { index, error: r.error };
    }
  }
  if (index % 512 === 0) console.error("checked", index);
}
console.log(JSON.stringify({ counts, examples }, null, 2));
