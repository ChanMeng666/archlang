/** Base plans: every tracked `.arch` file plus every complete literal plan written inside a test. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
const root = join(import.meta.dirname, "..");
export interface Base { name: string; src: string; files: Record<string, string> }
export function corpus(): Base[] {
  const ls = (p: string) => execFileSync("git", ["ls-files", p], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").filter(Boolean);
  const out: Base[] = [];
  const seen = new Set<string>();
  const add = (name: string, src: string, files: Record<string, string> = {}) => { if (src.length > 30000 || seen.has(src)) return; seen.add(src); out.push({ name, src, files }); };
  const arch = ls("*.arch").filter((f) => !f.startsWith("report/"));
  const text = new Map(arch.map((f) => [f, readFileSync(join(root, f), "utf8")]));
  for (const f of arch) {
    const src = text.get(f)!;
    const files: Record<string, string> = {};
    if (/^\s*import /m.test(src)) for (const g of arch) { const r = relative(dirname(f), g); if (!r.startsWith("../../")) files[r] = text.get(g)!; }
    add(f, src, files);
  }
  for (const f of ls("test/*.ts")) {
    const s = readFileSync(join(root, f), "utf8");
    let i = 0;
    for (const m of s.matchAll(/`([^`]*?\bplan "[^`]*)`/g)) if (!m[1]!.includes("${")) add(`${f}#${i++}`, m[1]!.replace(/\\\\/g, "\\"));
  }
  return out;
}
