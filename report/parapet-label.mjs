import { drawView } from "./lib.mjs";
// how wide must the roofless terrace be before its parapet's level is written? (wall on each side of the sheet)
for (const side of ["right", "left", "top", "bottom"])
  for (const t of [100, 200, 240, 300]) {
    const r = [];
    for (const L of [3000, 4000, 5000, 6000, 8000]) {
      const V = {
        right: [
          [0, 0, 5000, 6000],
          [
            [5000, 0],
            [5000 + L, 0],
            [5000 + L, 6000],
            [5000, 6000],
          ],
        ],
        left: [
          [0, 0, 5000, 6000],
          [
            [0, 0],
            [-L, 0],
            [-L, 6000],
            [0, 6000],
          ],
        ],
        top: [
          [0, 0, 5000, 6000],
          [
            [0, 0],
            [0, -L],
            [5000, -L],
            [5000, 0],
          ],
        ],
        bottom: [
          [0, 0, 5000, 6000],
          [
            [0, 6000],
            [0, 6000 + L],
            [5000, 6000 + L],
            [5000, 6000],
          ],
        ],
      }[side];
      const src = `plan "P" {\n units mm\n wall id=s exterior thickness 300 { (0,0) (5000,0) (5000,6000) (0,6000) close }\n wall id=par exterior thickness ${t} height 1000 { ${V[1].map((p) => `(${p})`).join(" ")} }\n room id=a at (0,0) size 5000x6000 label "S"\n roof polygon (-400,-400) (5400,-400) (5400,6400) (-400,6400) ridge y pitch 30\n}`;
      const v = drawView(src, { kind: "roof-plan" });
      r.push(
        L +
          ":" +
          (v.ok ? (/par \+1/.test(v.svg) ? "ok" : "OMIT") + "@" + /Roof plan\s+([\d:]+)/.exec(v.svg)[1] : "ref"),
      );
    }
    console.log(side, t, r.join("  "));
  }
