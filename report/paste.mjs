import fs from "fs";
import path from "path";
import { core, drawView, parse } from "./lib.mjs";
import { makeNodeWorld } from "../packages/archlang-3d/dist/node.js";
const files = fs
  .readdirSync("../examples", { recursive: true })
  .filter((f) => f.endsWith(".arch") && !f.startsWith("lib"))
  .map((f) => "../examples/" + f);
const [k, n] = process.argv.slice(2).map(Number);
const c = { sec: 0, roof: 0 };
files.forEach((f, i) => {
  if (i % n !== k) return;
  const src = fs.readFileSync(f, "utf8");
  const world = makeNodeWorld(path.dirname(f));
  const b = path.basename(f);
  const end = src.lastIndexOf("}");
  const ins = (l) => src.slice(0, end) + "\n  " + l + "\n" + src.slice(end);
  for (const nn of [null, "north 45", "north 135", "north left"]) {
    if (nn && /^\s*(north|site)/m.test(src)) continue;
    const s0 = nn ? src.replace(/^(\s*)units mm/m, "$1units mm\n" + nn) : src;
    const v = drawView(s0, { kind: "section" }, { world });
    if (!v.ok && v.refusal.code === "E3D_NO_SECTION") {
      const l = /for example: (.*)$/s.exec(v.refusal.message)[1];
      const e2 = s0.lastIndexOf("}");
      const w = drawView(s0.slice(0, e2) + "\n  " + l + "\n" + s0.slice(e2), { kind: "section" }, { world });
      c.sec++;
      if (!w.ok) console.log(b, nn, "SECTION paste", l, w.refusal);
    }
  }
  const r = drawView(src, { kind: "roof-plan" }, { world });
  if (!r.ok && r.refusal.code === "E3D_NO_ROOF") {
    const m = r.refusal.message;
    const line = /(roof (?:overhang|polygon)[^\n]*)/.exec(m.slice(m.indexOf("brace")))?.[1];
    let out;
    const lv = /level (-?\d+), add/.exec(m);
    if (!line) {
      console.log(b, "no line", m);
      return;
    }
    if (lv) {
      const at = src.search(new RegExp("^\\s*level " + lv[1] + "\\b", "m"));
      let d = 0,
        j = src.indexOf("{", at);
      for (; j < src.length; j++) {
        if (src[j] === "#") {
          j = src.indexOf("\n", j);
          continue;
        }
        if (src[j] === '"') {
          j = src.indexOf('"', j + 1);
          continue;
        }
        if (src[j] === "{") d++;
        if (src[j] === "}" && --d === 0) break;
      }
      out = src.slice(0, j) + "\n  " + line + "\n" + src.slice(j);
    } else out = ins(line);
    c.roof++;
    const w = drawView(out, { kind: "roof-plan" }, { world });
    if (!w.ok)
      console.log(
        b,
        "ROOF paste",
        line,
        w.refusal.code,
        w.refusal.message.slice(0, 200),
        w.refusal.diagnostics?.[0]?.message,
      );
    else
      for (const side of ["top", "left"]) {
        const e = drawView(out, { kind: "elevation", side }, { world });
        if (!e.ok) console.log(b, "elev after", e.refusal.message);
        else {
          const R = parse(w.svg)
            .texts.map((t) => t.t)
            .filter((t) => /^[±+-]\d/.test(t))
            .map(parseFloat);
          const T = parse(e.svg)
            .texts.map((t) => t.t)
            .find((t) => /Top|Highest/.test(t));
          if (Math.abs(Math.max(...R) - parseFloat(T)) > 0.0011)
            console.log(b, side, "top", T, "roof plan max", Math.max(...R), line);
        }
      }
  }
});
console.log(c);
