import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { corpusFiles } from "../test/helpers/corpus.ts";
import { main, base, candidate } from "./observe.mjs";
import { makeNodeWorld } from "../src/cli/io.ts";

const counts = { files: 0, unique: 0, clean: 0, changed: 0, thin: 0, thinChanges: 0 };
const seen = new Set();
for (const file of corpusFiles()) {
  counts.files++;
  const path = resolve(main, file);
  const text = readFileSync(path, "utf8");
  if (seen.has(text)) continue;
  seen.add(text);
  counts.unique++;
  const opts = { world: makeNodeWorld(dirname(path), main), noCache: true };
  const control = base.core.resolvePlan(text, opts);
  const walls = (control.levels.length ? control.levels : [control]).flatMap((l) => l.ir?.walls ?? []);
  const thin = walls.length > 0 && walls.every((w) => w.thickness < 400);
  if (thin) counts.thin++;
  function capture({ core }) {
    const compiled = core.compile(text, opts);
    return {
      svg: compiled.svg,
      errors: compiled.errors,
      describe: core.describe(text, opts),
      lint: core.lint(text, opts),
    };
  }
  const a = capture(base),
    b = capture(candidate);
  if (!a.errors.length) counts.clean++;
  const changed = Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if (changed.length) {
    counts.changed++;
    if (thin) counts.thinChanges++;
    console.log({ file, thin, changed });
  }
}
console.log(counts);
