// Hand-made plans for check.py, plus hatch samples for hatches.py. Usage: node report/probes.mjs <out>
import { mkdirSync, writeFileSync } from "node:fs";
import { compile, toDxf, toPdf } from "../dist/index.js";
const out = process.argv[2], index = []; mkdirSync(out + "/hatch", { recursive: true });
const P = (b, h = "") => `plan "T" {\n${h}\n${b}\n}`, A = "walls from rooms exterior 200 partition 100", S = "paper A3\nscale 1:50";
const cases = {
  curve: P(`wall id=w exterior thickness 300 material brick { (0,10000) arc (20000,10000) radius 10000 cw }\nwindow on w at 50% width 2000\ndim radius w`, "paper A2\nscale 1:50"),
  curvebig: P(`wall id=w exterior thickness 300 material concrete { (0,40000) arc (80000,40000) radius 40000 cw }`, "paper A0\nscale 1:100"),
  round: P(`room id=r circle at (5000,5000) radius 4000 floor tile label "Round"\ndims auto all`, "paper A3\nscale 1:50"),
  rgb: P(`room at (0,0) size 4000x3000 label "Hall"\nwalls from rooms exterior 200 partition 100`, `theme { wallStroke: "rgb(200,0,0)" }`),
  named: P(`room at (0,0) size 4000x3000 label "Hall"\nwalls from rooms exterior 200 partition 100`, `theme { wallStroke: "red" annotation: "transparent" }`),
  zw: P(`room at (0,0) size 6000x3000 label "A\u200bB\u00adC\u00a0D"\nroom at (6000,0) size 6000x3000 label "a\u0323\u0302 \u0041\u030a o\u0328\u0304"\nroom at (0,3000) size 6000x3000 label "葛\u{e0100}飾 \u9089 㐀"\nroom at (6000,3000) size 6000x3000 label "x² ≥ ½ ∅ → ℃ №5 m³ ㎡"`, "paper A3\nscale 1:50"),
  turn: P(`component w() { room at (0,0) size 3000x2000 label "W"\n dim (0,0)->(3000,0) offset -300\n dim (0,0)->(1000,2000) offset 200\n wall exterior thickness 200 { (0,0) (3000,0) (3000,2000) (0,2000) close }\n door at (1000,2000) width 900 hinge left\n furniture sofa at (200,200) size 2000x900 }\nplace w() as a at (0,0)\nplace w() as b at (8000,0) rotate 90\nplace w() as c at (0,8000) mirror x\nplace w() as d at (8000,8000) rotate 270 mirror y`, "paper A3\nscale 1:100"),
  slope: P(`wall id=w exterior thickness 250 { (0,0) (5000,2100) (7000,-900) }\ndoor on w at 1500 width 900\nwindow on w at 7000 width 1200\ndim clear (0,0)->(5000,2100) offset 400`, "paper A4\nscale 1:100"),
  far: P(`room at (30000000,30000000) size 4000x3000 label "Far"\nwalls from rooms exterior 200 partition 100\ndim (30000000,30003000)->(30004000,30003000) offset 400`, "paper A4\nscale 1:50"),
  site: P(`room at (0,0) size 4000x3000 label "S"\nwalls from rooms exterior 200 partition 100\ndims auto overall`, "paper A4\nscale 1:2500"),
  fine: P(`room at (0,0) size 40x30 label "S"\ndim (0,30)->(40,30) offset 5`, "paper A4\nscale 1:1"),
  boards: P(`room at (0,0) size 4000x3000 label "S" floor boards 140x1800 joint 4 along 30\nroom at (4000,0) size 4000x3000 floor tile\nroom at (8000,0) size 4000x3000 floor concrete`, "paper A3\nscale 1:50"),
  feet: P(`room at (0,0) size 12ft6in x 10ft label "S"\ndims auto all\nwalls from rooms exterior 6in partition 4in`, "paper A3\nscale 1:50"),
  stair: [P(`room at (0,0) size 6000x5000 label "Hall"\n${A}\nstair at (500,500) size 1000x4000 dir up\nelevator at (2000,500) size 1600x1600\nescalator at (4000,300) size 1000x4200 dir down\nvoid at (2000,2600) size 1500x1500\ncolumn at (4000,4500) size 300x300`, S)],
  ground: [P(`room at (0,0) size 4000x3000 label "Hall"\n${A}\noutdoor lawn at (-2000,-2000) size 9000x1700 label "Lawn 草坪"\noutdoor water at (4500,0) size 2000x3000\nfence { (-2000,4000) (7000,4000) (7000,-2000) }\nsite { street south boundary (-2500,-2500) (7500,-2500) (7500,4500) (-2500,4500) }\nroute ped (1000,4400) (1000,3000)\nsection 1 (-500,1500)->(4500,1500) look north`, S + "\nshow route ped\nschedule outdoor\nlegend all")],
  over: [P(`height 3000\nroom at (0,0) size 4000x3000 label "Attic" uses bedroom\nwall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\ndoor on w at 1000 width 900`, S), { overlays: ["circulation"] }],
  load: [P(`room at (0,0) size 4000x3000 label "H"\nwall exterior thickness 200 load_bearing { (0,0) (4000,0) (4000,3000) (0,3000) close }\nwall partition thickness 100 status new { (2000,0) (2000,3000) }\nwall partition thickness 100 status demolish { (3000,0) (3000,3000) }`, S + "\nlegend")],
  doors: [P(["hinged","sliding","barn","bifold","pocket","garage","double","glazed_sliding"].map((k,i)=>`door ${k} at (${1500+i*3000},0) width ${k==="garage"?2400:1000}`).join("\n") + `\nwall exterior thickness 200 { (0,0) (24000,0) }\nwall partition thickness 120 { (0,5000) (24000,5000) }\n` + ["fixed","casement","tilt","tilt_turn","sliding"].map((k,i)=>`window ${k} at (${1500+i*3000},5000) width 1200${/case|turn/.test(k)?" hinge left":""}`).join("\n"), "paper A1\nscale 1:50\nschedule openings")],
  angled: [P(`wall id=w exterior thickness 240 { (0,0) (6000,3500) }\n` + ["hinged","double","sliding"].map((k,i)=>`door ${k} on w at ${1200+i*1900} width 900`).join("\n"), S)],
  names: [P(`room at (0,0) size 6000x3000 label "W\u00a0\u00a0W  a   b"\nroom at (6000,0) size 6000x3000 label "שלום 12"\nroom at (0,3000) size 6000x3000 label "\\t tab\tq"\nroom at (6000,3000) size 6000x3000 label "👩‍💻 dev"\ndim (0,6000)->(6000,6000) offset 400 text " "\ndim (6000,6000)->(12000,6000) offset 400 text ""`, S)],
  manytext: [P(`room at (0,0) size 9000x6000 label "Long name that wraps over several lines because it is long 很长的名字 需要 换行 显示 完整"\n${A}`, "paper A4\nscale 1:100")],
  tiny: [P(`wall partition thickness 100 { (0,0) (3000,0) }\ndim (0,0)->(0.4,0) offset 300\ndim (0,0)->(0.004,0) offset 500\ndim (0,0)->(1000.995,0) offset 700\ndim (0,0)->(999.999,0) offset 900`, S)],
};
for (const [name, c] of Object.entries(cases)) {
  const [src, options] = Array.isArray(c) ? c : [c], r = compile(src, { noCache: true, ...options }), pdfDiags = [], dxfDiags = [];
  if (!r.scene) throw new Error(name + " refused: " + r.diagnostics.map((d) => d.message).join("; "));
  writeFileSync(`${out}/${name}.arch`, src); writeFileSync(`${out}/${name}.svg`, r.svg);
  writeFileSync(`${out}/${name}.dxf`, toDxf(r.scene, { roomAreas: true, onDiagnostic: (d) => dxfDiags.push(d.code) }));
  writeFileSync(`${out}/${name}.pdf`, await toPdf(r.scene, { onDiagnostic: (d) => pdfDiags.push(d.code) }));
  index.push({ name, pages: [{ stem: name, codes: r.diagnostics.map((d) => d.code), pdfDiags, dxfDiags }] });
}
writeFileSync(out + "/index.probes.0.json", JSON.stringify(index));
const hatch = (n, body) => { const r = compile(P(body, S), { noCache: true }); writeFileSync(`${out}/hatch/${n}.svg`, r.svg); writeFileSync(`${out}/hatch/${n}.dxf`, toDxf(r.scene)); };
for (const m of ["poche", "concrete", "brick", "insulation", "tile"]) for (const [s, a] of [[1, 0], [2, 30], [0.5, 90]]) hatch(`${m}-${s}-${a}`, `wall exterior thickness 400 material ${m} scale ${s} angle ${a} { (0,0) (6000,0) }`);
for (const f of ["tile", "paving", "deck", "concrete", "timber", "carpeting", "stone", "boards 140x1800 joint 4 along 30"]) hatch("floor-" + f.split(" ")[0], `room at (0,0) size 6000x4000 floor ${f}`);
console.log(index.length, "probe plans");
