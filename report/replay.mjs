// Replay every reduced example through the installed archlang3d entry point.
// No files are written. The rows are measurements, so a fix can change them.
import { spawnSync } from "node:child_process";
import { read } from "./svg.mjs";
const runs = {
  "01-jamb": ["section --at A", "section --at B"],
  "01-end": ["elevation --side west", "elevation --side east"],
  "02-slab": ["roof-plan"],
  "03-flue": ["roof-plan"],
  "04-gap": ["roof-plan"],
  "05-stack": ["roof-plan"],
  "06-eaves": ["roof-plan"],
  "07-head": ["elevation --side north"],
  "08-stair": ["elevation --side north"],
  "09-mark": ["section --at A"],
};
for (const [file, views] of Object.entries(runs))
  for (const view of views) {
    const [kind, ...flags] = view.split(" ");
    const args = [kind, `report/${file}.arch`, ...flags, "-o", "-"];
    const r = spawnSync(process.execPath, ["packages/archlang-3d/dist/cli.js", ...args], { encoding: "utf8" });
    if (r.status !== 0) throw Error(r.stderr || String(r.error));
    const roof = kind === "roof-plan";
    const d = read({ svg: r.stdout }, roof);
    const texts = d.texts.filter((t) => /[±+-]\d+\.\d{3}/.test(t));
    const lineLengths = (ls) => ls.map(([x, y, u, v]) => Math.round(Math.hypot(x - u, y - v)));
    const lines = [...d.cut, ...d.outline, ...d.edge, ...d.ls("cut-secondary")];
    const xs = lines.flatMap(([x, , u]) => [x, u]);
    const heights = (ls) => Math.round(Math.max(...ls.flatMap(([, y, , v]) => [y, v])));
    const numbers = roof
      ? { ridgeLengths: lineLengths(d.ls("ridge")), wallTopSegments: d.ls("wall-top").length }
      : {
          highest: heights(lines),
          extent: Math.round(Math.max(...xs) - Math.min(...xs)),
          edges: d.edge.length,
          ...(file === "07-head" ? { windowHead: heights(d.edge) } : {}),
        };
    console.log("archlang3d", args.join(" "), { ...numbers, texts });
    console.log(r.stderr.trim());
  }
