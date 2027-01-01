/** tsx hunt53/corpus.ts <shard> <of> : every .arch file and every ```arch fence of the tracked tree. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { extractArchBlocks } from "../src/markdown.js";
import { roundTrip } from "./rt.js";
const [s, n] = process.argv.slice(2).map(Number) as [number, number];
const ls = (g: string) => execFileSync("git", ["ls-files", "-z", g], { maxBuffer: 1 << 28 }).toString().split("\0").filter(Boolean);
const inputs: [string, string, string][] = ls("*.arch").map((f) => [f, readFileSync(f, "utf8"), dirname(f)]);
for (const f of ls("*.md")) { if (f.startsWith("hunt53/") || f === "REPORT.md") continue; (extractArchBlocks(readFileSync(f, "utf8")) as any[]).forEach((b, i) => inputs.push([`${f}#${i}`, b.source ?? b.code ?? b.text, dirname(f)])); }
for (const [i, [id, src, dir]] of inputs.entries()) if (i % n === s && typeof src === "string") {
  const t = Date.now();
  let r: any; try { r = await roundTrip(id, src, dir); } catch (e: any) { r = [{ id, state: "THROW", dropped: [], parts: [], note: String(e.stack).slice(0, 400) }]; }
  for (const x of r) console.log(JSON.stringify({ ...x, ms: Date.now() - t }));
}
