// Use the playground's Vite version, config and production chunk walk. No product files written.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chunkWalk } from "../playground/scripts/chunk-walk.mjs";
const local = createRequire(resolve("playground/package.json"));
const { build } = await import(pathToFileURL(local.resolve("vite")).href);
const { embedPathBudget } = JSON.parse(readFileSync("playground/e2e/startup-chunks.baseline.json", "utf8"));

async function sample(inject) {
  const result = await build({
    configFile: resolve("playground/vite.config.js"),
    logLevel: "error",
    build: { write: false },
    plugins: inject
      ? [
          {
            name: "measure-lazy-checks",
            transform(code, id) {
              if (id.endsWith("/playground/src/lint-core.ts"))
                return (
                  code + '\nimport {measure} from "../../report/checks.mjs"; globalThis.__measureRoomChecks = measure;'
                );
            },
          },
        ]
      : [],
  });
  const files = new Map(
    [result]
      .flat()
      .flatMap((r) => r.output)
      .map((x) => [x.fileName, Buffer.from(x.type === "chunk" ? x.code : x.source)]),
  );
  const walk = chunkWalk(
    (file) => files.get(file),
    (file) => files.has(file),
  );
  const path = walk.embedPath();
  for (const marker of ["Walls enclose furniture here", "but has no bath or wc use"]) {
    const owners = [...files].filter(([, bytes]) => bytes.includes(marker)).map(([file]) => file);
    assert.equal(owners.length, inject ? 1 : 0);
    for (const file of owners) {
      assert(!path.includes(file));
      console.log("Retained off embed", file, marker);
    }
  }
  const lint = [...files.keys()].find((f) => /^assets\/lint-[\w-]+\.js$/.test(f));
  return {
    embed: walk.size(path),
    lint: walk.gz(lint),
    chunks: path.map((f) => [f, walk.gz(f)]),
    headroom: embedPathBudget - walk.size(path),
  };
}
const before = await sample(false),
  after = await sample(true);
assert.deepEqual(await sample(false), before);
console.log(JSON.stringify({ before, after, delta: after.embed - before.embed }, null, 2));
