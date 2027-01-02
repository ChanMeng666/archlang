// HAND column: same door drawn directly and through every mirror/rotate; the hinge seen from the side the door opens toward
import { core } from "./lib.mjs";
let n = 0,
  bad = 0;
for (const hinge of ["left", "right"])
  for (const sw of ["in", "out"])
    for (const m of ["", "mirror x", "mirror y"])
      for (const r of ["", "rotate 90", "rotate 180", "rotate 270"])
        for (const dir of [0, 1]) {
          const w = dir ? "(0,0) (4000,0) (4000,3000) (0,3000) close" : "(0,0) (0,3000) (4000,3000) (4000,0) close";
          const src = `plan "h" {\n schedule openings\n component c() {\n wall id=s exterior thickness 200 { ${w} }\n room id=a at (0,0) size 4000x3000\n door id=d at (1500,0) width 900 wall s hinge ${hinge} swing ${sw}\n }\n place c() as u at (0,0) ${r} ${m}\n}`;
          const c = core.compile(src);
          const e = c.diagnostics.filter((d) => d.severity === "error");
          if (e.length) {
            console.log(e[0].message, r, m);
            continue;
          }
          const t = [...c.svg.matchAll(/<text[^>]*>([^<]*)/g)].map((x) => x[1]);
          const i = t.indexOf("D01");
          const row = t.slice(t.lastIndexOf("D01"));
          const h = row.find((x) => /^(left|right)/.test(x));
          const arc = c.svg.match(/<path[^>]*d="M\s*([-\d.]+)[ ,]([-\d.]+)\s*(?:L[^"]*?)?A[^"]*"[^>]*>/);
          n++;
          const o = c.svg;
          const g = o.match(/<g[^>]*data-id="u\.d"[^>]*>[\s\S]*?<\/g>/);
          console.log([hinge, sw, m || "-", r || "-", dir].join(" "), "=>", h, (g?.[0] ?? "").slice(0, 20));
        }
