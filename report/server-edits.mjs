// Accept every slot completion exactly as the VS Code server sends it, at the start, middle and end of the word and after its dot;
// only names that no longer parse or resolve count. Bundle the handlers first:
//   npx esbuild editors/vscode/src/handlers.ts --bundle --format=cjs --platform=node --outfile=$OUT/handlers.cjs
// node report/server-edits.mjs $OUT/handlers.cjs
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { core, corpus, errorsOf, extra } from "./lib.mjs";
const h = createRequire(import.meta.url)(resolve(process.argv[2])).createHandlers(core);
const NAMES = /PARSE|UNKNOWN|_REF$|AGAINST|DUP/;
const pos = (s, o) => {
    const l = s.slice(0, o).split("\n");
    return { line: l.length - 1, character: l.at(-1).length };
  },
  off = (s, p) => {
    const l = s.split("\n");
    return l.slice(0, p.line).reduce((a, x) => a + x.length + 1, 0) + p.character;
  };
const plans = (await corpus()).filter((p) => p.src.length < 2600),
  t = { plans: plans.length, lists: 0, applied: 0, bad: 0 },
  g = {},
  shapes = new Map(),
  end = Date.now() + 55000;
for (const { id, src } of plans) {
  if (Date.now() > end) {
    console.log("stopped early at", id);
    break;
  }
  const code = src.replace(/"(?:\\.|[^"\\])*"|#[^\n]*/g, (x) => " ".repeat(x.length));
  let base;
  for (const m of code.matchAll(
    /\b(on|in|between|and|against|into|right-of|from|wall|furniture|allow|schedule|facing)\s+([A-Za-z_][\w]*(?:\.\w+)*)/g,
  )) {
    const a = m.index + m[0].length - m[2].length,
      e = m.index + m[0].length,
      dot = m[2].indexOf(".");
    const head = code.slice(code.lastIndexOf("\n", m.index) + 1).split(/\s/)[0],
      k = `${id.replace(/[-\d]+$/, "")}|${head}|${m[1]}|${dot > 0}`;
    const c = shapes.get(k) ?? 0;
    if (c > 12) continue;
    shapes.set(k, c + 1);
    for (const at of new Set([a, a + 1, e, ...(dot > 0 ? [a + dot, a + dot + 1] : [])])) {
      const items = h.completion(src, pos(src, at));
      if (!items.length || items.some((i) => i.label === "units")) continue;
      t.lists++;
      for (const i of items.length > 40 ? items.filter((_, n) => n % 40 === 0) : items) {
        const left = /[\w]*$/.exec(src.slice(0, at))[0].length,
          right = /^[\w]*/.exec(src.slice(at))[0].length;
        const [x, y, n] = i.textEdit
          ? [off(src, i.textEdit.range.start), off(src, i.textEdit.range.end), i.textEdit.newText]
          : [at - left, at + right, i.insertText ?? i.label];
        const out = src.slice(0, x) + n + src.slice(y);
        t.applied++;
        base ??= errorsOf(src).map((d) => d.code);
        const errs = errorsOf(out),
          bad = extra(
            errs.map((d) => d.code),
            base,
          ).filter((q) => NAMES.test(q));
        if (bad.length) {
          t.bad++;
          (g[`${head} ${m[1]} ${bad[0]}`] ??= []).push(
            `${id}: ${m[0]} @${at - a} → ${src.slice(a - m[1].length - 1, x)}${n}${src.slice(y, y + 22).split("\n")[0]} :: ${errs.find((d) => d.code === bad[0]).message.slice(0, 110)}`,
          );
        }
      }
    }
  }
}
console.log(t);
for (const [k, v] of Object.entries(g).sort((a, b) => b[1].length - a[1].length))
  console.log(v.length, k, "\n    " + v.slice(0, 3).join("\n    "));
