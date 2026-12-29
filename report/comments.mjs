import { harness, roots, snapshot } from "./io.mjs";
import assert from "node:assert/strict";

const rows = [
  'plan "Test" {',
  "  let i = 0",
  "  while i < 3 {",
  "    column at (i * 500, 0) size 100x100",
  "    i = i + 1",
  "    # Leave clearance",
  "",
  "  }",
  "}",
];
const layouts = { CR: ["\r"], LF: ["\n"], CRLF: ["\r\n"], mixed: ["\r\n", "\n"] };
for (const [version, root] of Object.entries(roots)) {
  const h = await harness(root);
  try {
    for (const [layout, breaks] of Object.entries(layouts)) {
      const source = rows.map((row, i) => row + (i === rows.length - 1 ? "" : breaks[i % breaks.length])).join("");
      const saved = source.slice(source.indexOf("    #"), source.indexOf("  }"));
      const before = snapshot(h.core, source);
      for (const via of ["disk", "mcp"]) {
        const [a, b] = await h[via](source, "fix");
        assert.equal(a.status, 0);
        assert.equal(b.status, 0);
        const after = snapshot(h.core, a.text);
        assert.deepEqual(snapshot(h.core, b.text), after);
        assert.equal(a.text, b.text);
        assert.equal(before.svg, after.svg);
        function omitExpected(s) {
          return {
            ...s.desc,
            diagnostics: s.desc.diagnostics.filter((v) => v.code !== "W_WHILE_DEPRECATED"),
            lint: s.lint.filter(([code]) => code !== "W_WHILE_DEPRECATED"),
          };
        }
        assert.deepEqual(omitExpected(before), omitExpected(after));
        const keys = (r) => [r.json.passes, r.json.wrote, r.json.applied];
        console.log(
          JSON.stringify({
            layout,
            version,
            via,
            failed: !a.text.includes(saved),
            source,
            actual: a.text,
            first: keys(a),
            second: keys(b),
            before: before.codes,
            after: after.codes,
          }),
        );
      }
    }
  } finally {
    await h.close();
  }
}
