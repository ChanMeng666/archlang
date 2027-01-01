/** stdin: ids; prints lint text pairs that differ after a trip once `id=`-naming is masked. */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { lint, planJsonToArch } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { renderArtifact } from "../src/cli/serialize.js";
import { extractArchBlocks } from "../src/markdown.js";
for (const f0 of readFileSync(0, "utf8").split("\n").filter(Boolean)) {
  const [f, n] = f0.split("#"); let src = readFileSync(f!, "utf8"); if (n !== undefined) src = (extractArchBlocks(src) as any[])[+n].source;
  const world = makeNodeWorld(dirname(f!)), out: any = await renderArtifact(src, "json", { _: [] } as any, dirname(f!), "first");
  const t = (l: any[]) => l.map(({ span, line, col, level, fixes, related, ...x }) => JSON.stringify({ ...x, fixes: fixes?.map((y: any) => [y.title, ...y.edits.map((e: any) => e.newText)]) }));
  const a = t(lint(src, { world })), b = t(lint(planJsonToArch(JSON.parse(out.bytes)).source!));
  a.forEach((x, i) => { if (x !== b[i]) { let k = 0; while (x[k] === b[i]?.[k]) k++; console.log(f0, JSON.parse(x).code, "\n  -", x.slice(Math.max(0, k - 60), k + 90), "\n  +", b[i]?.slice(Math.max(0, k - 60), k + 90)); } });
}
