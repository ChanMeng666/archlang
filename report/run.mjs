import { totals } from "./common.mjs";

// Keep modules in one process so the counter can reject cross-campaign duplicates.
for (const name of ["proof", "geometry", "keeps", "expect", "brief", "follow"]) {
  console.log("\n---", name, "---");
  await import("./" + name + ".mjs");
}
console.log("Distinct generated inputs", totals());
