import { api } from "./pair.mjs";
import { inputs } from "./inputs.mjs";
function check(lib, src, opts) {
  const plan = lib.planToJson(src, opts);
  if (!plan.json && !plan.pages) return "none";
  const c = lib.compile(src, opts),
    pages = c.pages ?? [c];
  let same = true;
  for (const [n, { json }] of (plan.pages ?? [plan]).entries()) {
    const { source, diagnostics } = lib.planJsonToArch(JSON.parse(JSON.stringify(json)));
    if (!source) return "refused " + diagnostics[0]?.code;
    const back = lib.compile(source);
    if (back.diagnostics.some((d) => d.severity === "error")) return "failed";
    if (back.svg !== pages[n].svg) same = false;
  }
  return (plan.dropped?.length ? "loss " : "plain ") + (same ? "same" : "different");
}
const counts = {};
for (const { id, src, opts } of inputs()) {
  const [a, b] = api.map((lib) => check(lib, src, opts));
  const key = a + " => " + b;
  counts[key] = (counts[key] ?? 0) + 1;
  if (a !== b || b.includes("refused") || b === "failed") console.log(id, key);
}
console.log(counts);
