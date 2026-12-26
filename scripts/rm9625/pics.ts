import { readFileSync, writeFileSync } from "node:fs"; import { dirname, resolve } from "node:path"; import { createRequire } from "node:module";
import { measure, set, compile, f1, MODES } from "./lib.ts"; import { makeNodeWorld } from "../../src/cli/io.ts";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = process.cwd(); const P = (b: string) => `plan "t" {\n units mm\n${b}\n}`;
type C = { f: string; title: string; src: string; ids: string[]; w: number; half: number; file?: string; lv?: number; labels?: string[] };
const ex = (f: string) => readFileSync(resolve(root, f), "utf8");
const cases: C[] = [
 { f: "1-r2900-t300", title: "door width 900, radius 2900, wall 300", src: P(` wall id=c exterior thickness 300 { (-2320,-1740) arc (2320,-1740) radius 2900 cw }\n door id=d at (0,-2900) width 900 wall exterior hinge left swing in`), ids: ["d"], w: 900, half: 800 },
 { f: "2-r5000-t100", title: "door width 900, radius 5000, wall 100", src: P(` wall id=c exterior thickness 100 { (-3000,-4000) arc (3000,-4000) radius 5000 cw }\n door id=d at (0,-5000) width 900 wall exterior hinge left swing in`), ids: ["d"], w: 900, half: 700 },
 { f: "3-courtyard-home", title: "examples/showcase/courtyard-home.arch, d_terrace: double door 1400, radius 2100, wall 300", src: ex("examples/showcase/courtyard-home.arch"), file: "examples/showcase/courtyard-home.arch", ids: ["d_terrace"], w: 1400, half: 1200 },
 { f: "4-near-arc-end", title: "door width 900, centre 500 mm from the arc's end where it meets a straight wall, radius 2900, wall 300", src: P(` wall id=c exterior thickness 300 { (-2320,1500) (-2320,-1740) arc (2320,-1740) radius 2900 cw }\n door id=d on c at 3740 width 900 swing in`), ids: ["d"], w: 900, half: 900 },
 { f: "5-cased-hexagon", title: "examples/hexagon-pavilion.arch, p_s: cased opening 1400, radius 3000, wall 1200", src: ex("examples/hexagon-pavilion.arch"), file: "examples/hexagon-pavilion.arch", ids: ["p_s"], w: 1400, half: 1400 },
 { f: "6-cased-r4500", title: "examples/showcase/library-pavilion.arch, o_carrels: cased opening 1500, radius 4500, wall 300", src: ex("examples/showcase/library-pavilion.arch"), file: "examples/showcase/library-pavilion.arch", ids: ["o_carrels"], w: 1500, half: 1100 },
 { f: "7-neighbours-930", title: "two 900 doors, centres 930 mm apart along the arc, radius 2900, wall 300", src: P(` wall id=c exterior thickness 300 { (-2900,0) arc (2900,0) radius 2900 cw }\n door id=a on c at 4090 width 900 swing in\n door id=b on c at 5020 width 900 swing in`), ids: ["a", "b"], w: 900, half: 1150 },
 { f: "8-two-arcs", title: "door width 900 where two arcs meet (radius 2900 then 6000), wall 300", src: P(` wall id=c exterior thickness 300 { (-2900,0) arc (0,-2900) radius 2900 cw arc (6000,3100) radius 6000 cw }\n door id=d at (0,-2900) width 900 wall c swing in`), ids: ["d"], w: 900, half: 800 },
 { f: "9-near-limit", title: "double door 1700, radius 1000, wall 200 (straight sides reach the inner face only under 1800)", src: P(` wall id=c exterior thickness 200 { (-1000,0) arc (1000,0) radius 1000 cw }\n door double id=d on c at 50% width 1700 swing out`), ids: ["d"], w: 1700, half: 1500 },
];
const T: any = { now: "today: radial, arc length on the centreline", parallel: "parallel jambs, width apart", clear: "radial, width at the narrow face" };
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }); const pg = await b.newPage({ viewport: { width: 1500, height: 640 }, deviceScaleFactor: 1.3 });
for (const c of cases) { const world = c.file ? makeNodeWorld(dirname(resolve(root, c.file)), root) : undefined; let h = "";
  for (const m of Object.keys(MODES)) { const q = c.ids.map((i) => measure(c.src, i, m, world) as any); set(m); const r: any = compile(c.src, { world, noCache: true } as any); let svg = r.svg as string;
    const cx = q.reduce((s, x) => s + x.at.x, 0) / q.length, cy = q.reduce((s, x) => s + x.at.y, 0) / q.length;
    let o = ""; for (const x of q) { const c0 = x.arc.center; const ang = Math.atan2(x.at.y - c0.y, x.at.x - c0.x) * 180 / Math.PI + 90; const sag = x.t;
      o += `<g transform="translate(${x.at.x} ${x.at.y}) rotate(${ang})"><rect x="${-c.w / 2}" y="${-sag / 2}" width="${c.w}" height="${sag}" fill="#0a6cff22" stroke="#0a6cff" stroke-width="${c.half / 160}" stroke-dasharray="${c.half / 40}"/></g>`; }
    const vb = `${cx - c.half} ${cy - c.half} ${2 * c.half} ${2 * c.half}`;
    svg = svg.replace(/<svg([^>]*)>/, (_, a) => `<svg${a.replace(/\s(width|height|viewBox)="[^"]*"/g, "")} width="480" height="480" viewBox="${vb}">`).replace(/<\/svg>\s*$/, o + "</svg>");
    if (m === "now" ) console.log(c.f, r.svg.match(/viewBox="[^"]*"/)[0]);
    const txt = q.map((x) => x.cut ? `narrow face ${f1(x.narrow)}, wide face ${f1(x.wide)}${x.leaves.length ? `, leaf ${x.leaves.map(f1).join(" + ")}` : ""}` : "no cut").filter((v, i, a) => a.indexOf(v) === i).join("<br>"); console.log("  ", m, txt);
    h += `<div><b>${T[m]}</b><br><span>${txt}</span><div class=s>${svg}</div></div>`; }
  await pg.setContent(`<style>body{font:15px sans-serif;margin:12px;background:#fff}h3{margin:0 0 8px;font-size:17px}.r{display:flex;gap:12px}.s{border:1px solid #bbb;width:480px;height:480px;overflow:hidden;margin-top:4px}p{margin:8px 0 0;color:#0a6cff}</style><h3>${c.title}</h3><div class=r>${h}</div><p>Blue dashes: a straight ${c.w} mm frame as deep as the wall. All sizes in mm.</p>`);
  await pg.screenshot({ path: `${process.argv[2]}/${c.f}.png`, fullPage: true }); }
await b.close();
