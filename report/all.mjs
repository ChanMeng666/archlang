// node --import tsx report/all.mjs
import { totals } from "./count.mjs";
for (const script of [
  "fmt",
  "diagnostics",
  "precision",
  "reroll",
  "json-fields",
  "scale",
  "frames",
  "writes",
  "sweep",
]) {
  await import("./" + script + ".mjs");
  console.log("Cumulative after", script, JSON.stringify(totals()));
}
