// node report/quiet.mjs <seed>… : shrinks a plan whose output rewrites a furniture line that `changes` does not name.
import { model, render } from "./gen.mjs";
import { compile, repair } from "./.lib.mjs";
const quiet = (s) => { if (compile(s).errors.length) return; const r = repair(s), b = r.source.split("\n"), ids = new Set(r.changes.map((c) => c.id)); const i = s.split("\n").findIndex((l, k) => /furniture/.test(l) && l !== b[k] && !ids.has(l.match(/id=(\w+)/)[1])); return i < 0 ? undefined : { r, was: s.split("\n")[i], now: b[i] }; };
for (const seed of process.argv.slice(2)) {
  let s = render(model(+seed, "repair")).src;
  for (let again = true; again; ) { again = false; const l = s.split("\n"); for (let i = 1; i < l.length - 2; i++) { const t = [...l.slice(0, i), ...l.slice(i + 1)].join("\n"); if (quiet(t)) { s = t; again = true; break; } } }
  const q = quiet(s); console.log(`--- ${seed}\n${s}- ${q.was}\n+ ${q.now}`); for (const c of q.r.changes) console.log("  change", c.id, c.reason); for (const u of q.r.unresolved) console.log("  note", u.id, u.reason);
}
