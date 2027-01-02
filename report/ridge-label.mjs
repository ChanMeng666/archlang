// omitted ridge labels: gable ridge y, one roof window at varying distance from the ridge / y
import { drawView } from "./lib.mjs";
const rows = [];
for (const pap of ["", "paper A1\n scale 1:50\n"])
  for (const y of [-1, 800, 1500, 2200, 2930, 3300, 4200])
    for (const x of [1200, 2000, 2686, 2900]) {
      const src = `plan "P" {\n units mm\n ${pap} wall id=s exterior thickness 230 { (0,0) (9150,0) (9150,6300) (0,6300) close }\n room id=rr at (0,0) size 9150x6300 label "R"\n roof overhang 550 ridge y pitch 29 eaves 2890 right eaves 1730\n ${y < 0 ? "" : `roof_window id=rw at (${x},${y}) width 990 length 900`}\n}`;
      const v = drawView(src, { kind: "roof-plan" });
      if (!v.ok) {
        rows.push([x, y, v.refusal.message.slice(0, 90)]);
        continue;
      }
      rows.push([pap ? "A1" : "auto", x, y, /\+4\.910/.test(v.svg) ? "label" : "OMITTED"]);
    }
for (const r of rows) console.log(r.join(" "));
