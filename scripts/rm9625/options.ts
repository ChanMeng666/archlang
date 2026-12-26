// RM9.625: the two answers that leave ADR 0018 alone, one picture each. `npx tsx scripts/rm9625/options.ts <dir>`
import { createRequire } from "node:module"; import { measure, set, compile, f1 } from "./lib.ts";
const { chromium } = createRequire(import.meta.url)("playwright"); const P = (b: string) => `plan "Bow" {\n  units mm\n${b}\n}`;
const wall = `  wall id=c exterior thickness 300 { (-2320,-1740) arc (2320,-1740) radius 2900 cw }`;
const crop = (src: string) => { set("now"); const r: any = compile(src, { noCache: true } as any); const e = r.diagnostics.filter((d: any) => d.severity === "error"); if (e.length) throw Error(JSON.stringify(e)); return r.svg.replace(/<svg([^>]*)>/, (_: string, a: string) => `<svg${a.replace(/\s(width|height|viewBox)="[^"]*"/g, "")} width="720" height="400" viewBox="-1800 -3250 3600 2000">`); };
const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const two = P(`${wall}\n  door id=old at (-900,-2757) width 900 wall c hinge left swing in\n  door id=new at (900,-2757) width 900 wall c hinge left swing in jambs parallel`);
const one = P(`${wall}\n  door id=d at (0,-2900) width 900 wall c hinge left swing in`); const q: any = measure(one, "d", "now"); const a: any = measure(two, "old", "now"), b: any = measure(two, "new", "now");
const need = 2 * 2900 * Math.asin(450 / 2750);
console.log("old", f1(a.narrow), "new", f1(b.narrow), "need", need); const chk: any = measure(one.replace("width 900", `width ${Math.ceil(need)}`), "d", "now"); console.log("pasted back, width", Math.ceil(need), "narrow", f1(chk.narrow));
const pages: Array<[string, string, string, string]> = [["10-option-clause", "Option: a clause on the door (plans already written do not move)", two, `left door, as today: ${f1(a.narrow)} at the narrow face. Right door, with <code>jambs parallel</code>: ${f1(b.narrow)}.`],
 ["11-option-warning", "Option: the drawing stays, and lint says so", one, `<code>W_DOOR_CURVED_JAMBS</code> (draft): Door "d" is ${Math.round(q.narrow)} mm wide at the inside of its curve, 50 mm less than its width of 900 mm: its jambs are radial, so a straight 900 mm frame does not fit.<br>Hint (draft): write <code>width ${Math.ceil(need)}</code> for 900 mm clear there. The schedule then prints ${Math.ceil(need)}.`]];
const br = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }); const pg = await br.newPage({ viewport: { width: 760, height: 700 }, deviceScaleFactor: 2 });
for (const [f, t, s, x] of pages) { await pg.setContent(`<style>body{font:15px sans-serif;margin:16px;background:#fff}h3{margin:0 0 8px}pre{background:#f4f4f4;padding:8px;font-size:12.5px;white-space:pre-wrap}</style><h3>${t}</h3><pre>${esc(s)}</pre>${crop(s)}<p>${x}</p>`); await pg.screenshot({ path: `${process.argv[2]}/${f}.png`, fullPage: true }); }
await br.close();
