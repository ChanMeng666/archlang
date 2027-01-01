// node report/one.mjs <name>: run one claim file and print its failures. --json prints every row.
import { report } from "./lib.mjs";
const name = process.argv[2]; await import(`./claims/${name}.mjs`);
const [i, n] = (process.argv.find((a) => a.startsWith("--shard="))?.slice(8) ?? "0/1").split("/").map(Number);
const rows = await report(i, n);
if (process.argv.includes("--json")) console.log(JSON.stringify(rows));
else { for (const r of rows) if (!r.ok) console.log(`${r.page}:${r.line} ${r.finding ? "[" + r.finding + "]" : "[NEW]"} ${r.quote}\n    -> ${JSON.stringify(r.seen)?.slice(0, 900)}`); console.log(`${rows.length} claims, ${rows.filter((r) => !r.ok).length} do not hold`); }
