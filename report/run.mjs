// node report/run.mjs: every claim file, four processes at a time, then a table by page.
// Exit 0 when exactly the claims marked with a finding fail.
import { readdirSync } from "node:fs";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
const dir = fileURLToPath(new URL(".", import.meta.url));
const names = readdirSync(dir + "claims").filter((f) => f.endsWith(".mjs")).map((f) => f.slice(0, -4)).sort();
const all = [], broken = []; // Files that start the CLI for every claim are split in six.
const q = names.flatMap((n) => (n.startsWith("cli") ? [0, 1, 2, 3, 4, 5].map((i) => [n, `--shard=${i}/6`]) : [[n, "--shard=0/1"]]));
await Promise.all(Array.from({ length: 4 }, async () => { for (let n; (n = q.shift()); ) await new Promise((res) => execFile(process.execPath, [dir + "one.mjs", ...n, "--json"], { maxBuffer: 1 << 28 }, (e, out, err) => { try { all.push(...JSON.parse(out).map((r) => ({ file: n[0], ...r }))); } catch { broken.push(n[0] + ": " + err.slice(0, 500)); } res(); })); }));
const by = {}; const seen = new Set(); let dup = 0;
for (const r of all) { const k = r.page + "|" + r.quote; if (seen.has(k)) dup++; seen.add(k); const b = (by[r.page] ??= { sentences: new Set(), checks: 0, bad: new Set() }); b.sentences.add(r.quote); b.checks++; if (!r.ok) b.bad.add(r.quote); }
console.log("| Page | Sentences | Checks | Wrong |\n|---|---:|---:|---:|");
let s = 0, w = 0; for (const p of Object.keys(by).sort()) { const b = by[p]; s += b.sentences.size; w += b.bad.size; console.log(`| \`${p}\` | ${b.sentences.size} | ${b.checks} | ${b.bad.size} |`); }
console.log(`| Total | ${s} | ${all.length} | ${w} |\n`);
const odd = all.filter((r) => r.ok === !!r.finding);
for (const r of odd) console.log(`UNEXPECTED ${r.file} ${r.page}:${r.line} ${r.finding ?? ""} ${r.quote} -> ${JSON.stringify(r.seen)}`);
for (const b of broken) console.log("BROKEN", b);
const f = {}; for (const r of all) if (r.finding) (f[r.finding] ??= new Set()).add(`${r.page}:${r.line}`);
for (const k of Object.keys(f).sort()) console.log(k, [...f[k]].join(" "));
process.exitCode = odd.length || broken.length ? 1 : 0;
