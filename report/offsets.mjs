import assert from "node:assert/strict";
import { cliProject, inspect, project } from "./common.mjs";

const keep = "keep stacked r on levels 1 2";
const floors = [1, 2]
  .map((n) => "\nlevel " + n + " { room id=r at (0,0) size 3000x2000\nplace c() as u at (4500,0) }")
  .join("");
const broken = "room at (0,0) size bad x 3000";
const shell = keep + '\nimport "a.arch" as c' + floors;
const fridge = "furniture id=x fridge at (0,0) size 500x500";
const box = "furniture id=y box at (0,1000) size 500x800";
const both = 'import "a.arch" as aa\nimport "b.arch" as bb\naa()\nbb()';
const setups = {
  levels: [
    project(keep + "\ncomponent c() {\n" + broken + "\n}" + floors),
    project(shell, { "a.arch": broken }),
    project(shell, { "a.arch": "# padding\n" + broken }),
  ],
  clearance: [
    project(fridge + "\n" + box),
    project(both, { "a.arch": fridge, "b.arch": box }),
    project(both, { "a.arch": fridge, "b.arch": "\n" + box }),
  ],
};
let bad = 0;
for (const [key, variants] of Object.entries(setups)) {
  const levels = key === "levels";
  const baseline = inspect(variants[0]);
  const results = variants.map((files) => {
    const x = inspect(files);
    if (!levels) {
      assert.ok(x.c.svg);
      assert.equal(x.c.svg, baseline.c.svg);
      assert.equal(JSON.stringify(x.desc), JSON.stringify(baseline.desc));
    }
    return cliProject(files, (run) => {
      const { out, exit } = run(levels ? "describe" : "lint", "main.arch", "--json");
      assert.equal(exit, levels ? 2 : 0);
      const rows = out.diagnostics.filter((d) => d.code === (levels ? "E_UNKNOWN_REF" : "W_FURN_CLEARANCE"));
      assert.equal(rows.length, levels ? 2 : 1);
      console.log(key, JSON.stringify(rows.map(({ file, span, level, hints }) => ({ file, span, level, hints }))));
      if (levels) {
        for (const d of rows) assert.equal(files[d.file ?? "main.arch"].slice(...d.span), "bad");
        return rows.map((d) => d.level);
      }
      return rows[0].hints;
    });
  });
  bad += Number(new Set(results.map((x) => JSON.stringify(x))).size > 1);
}
console.log("offsets:", bad, "affected of 2");
