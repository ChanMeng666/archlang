import fs from "fs";
import path from "path";
import { core, drawView, parse } from "./lib.mjs";
import { makeNodeWorld } from "../packages/archlang-3d/dist/node.js";
const files = fs
  .readdirSync("../examples", { recursive: true })
  .filter((f) => f.endsWith(".arch") && !f.startsWith("lib"))
  .map((f) => "../examples/" + f);
const [k, n] = process.argv.slice(2).map(Number);
const wide = (t, s) => [...t].reduce((a, c) => a + (c.codePointAt(0) > 0x2e80 ? 1 : 0.5), 0) * s;
files.forEach((f, i) => {
  if (i % n !== k) return;
  const src = fs.readFileSync(f, "utf8");
  const world = makeNodeWorld(path.dirname(f));
  const b = path.basename(f);
  let d;
  try {
    d = core.describe(src, { world });
  } catch (e) {
    console.log(b, "desc", e.message);
    return;
  }
  const asks = [
    ...["top", "right", "bottom", "left"].map((side) => ({ kind: "elevation", side })),
    ...(d.sections ?? []).map((s) => ({ kind: "section", at: s.id })),
    { kind: "roof-plan" },
  ];
  const levs = d.levels ?? [d];
  const R = {};
  for (const a of asks) {
    const t = Date.now();
    const v = drawView(src, a, { world });
    const nm = b + " " + (a.side ?? a.at ?? "roof");
    if (!v.ok) {
      console.log(nm, v.refusal.code, v.refusal.message.slice(0, 160));
      continue;
    }
    const P = parse(v.svg);
    const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(v.svg).slice(1).map(Number);
    const T = [
      ...v.svg.matchAll(
        /<text x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)"( text-anchor="(\w+)")?[^>]*?( transform)?[^>]*>([^<]*)</g,
      ),
    ].map((m) => {
      const w = wide(m[7], +m[3]);
      const x = +m[1] - (m[5] === "middle" ? w / 2 : m[5] === "end" ? w : 0);
      return {
        x,
        y: +m[2],
        w,
        h: +m[3],
        t: m[7],
        r: v.svg
          .slice(m.index, m.index + 200)
          .split(">")[0]
          .includes("rotate"),
      };
    });
    for (const t of T)
      if (!t.r && (t.x < 0 || t.x + t.w > box[0] || t.y > box[1] || t.y - t.h < 0)) console.log(nm, "OUT", t.t);
    for (let i = 0; i < T.length; i++)
      for (let j = i + 1; j < T.length; j++) {
        const p = T[i],
          q = T[j];
        if (p.r || q.r) continue;
        const ox = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x),
          oy = Math.min(p.y, q.y) - Math.max(p.y - p.h * 0.7, q.y - q.h * 0.7);
        if (ox > 0.5 && oy > 0.4) console.log(nm, "OVER", p.t, "|", q.t);
      }
    R[a.side ?? a.at ?? "roof"] = P.texts.map((t) => t.t).filter((t) => /^[±+-]\d/.test(t));
    const c = P.circles.map((c) => c.t);
    if (new Set(c).size !== c.length) console.log(nm, "dup axes", c);
    if (P.segs.some((s) => s.a[0] < 0 || s.b[0] > box[0] || s.a[1] < 0 || s.b[1] > box[1])) console.log(nm, "SEG out");
  }
  const tops = Object.entries(R)
    .filter(([k]) => k !== "roof")
    .map(([k, v]) => k + ":" + (v.find((t) => /Top|Highest/.test(t)) ?? ""))
    .join(" ");
  if (R.roof) console.log(b, "ROOF", R.roof.join(), "|", tops);
});
