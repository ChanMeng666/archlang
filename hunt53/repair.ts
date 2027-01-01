/** Drop the lines a plan's errors point at until it compiles (the generator guesses; the compiler says). */
import { compile } from "../src/index.js";
export function repair(src: string): { src: string; cut: string[] } {
  const cut: string[] = [];
  for (let n = 0; n < 25; n++) {
    const errs = compile(src).diagnostics.filter((d) => d.severity === "error" && d.span);
    if (!errs.length) break;
    const lines = src.split("\n"), bad = new Set(errs.slice(0, 5).map((d) => src.slice(0, d.span!.start).split("\n").length - 1));
    let hit = false;
    const next = lines.filter((l, i) => { if (!bad.has(i) || /^(plan|component|level|\}|for)/.test(l)) return true; hit = true; cut.push(`${errs[0]!.code} ${l}`); return false; });
    if (!hit) break; src = next.join("\n");
  }
  return { src, cut };
}
