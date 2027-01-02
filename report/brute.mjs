// node report/brute.mjs <from> <to> : is there a clean opening `suggest` did not offer? Tries every 100 mm of every wall.
import { model, render } from "./gen.mjs";
import { compile, lint, suggestTopology } from "./.lib.mjs";
const all = (s) => [...compile(s).diagnostics, ...lint(s)];
const key = (s, d) => `${d.code}@${d.span ? s.slice(0, d.span.start).split("\n").length : 0}`;
const tally = (s) => { const o = new Map(); for (const d of all(s)) { const k = key(s, d); o.set(k, (o.get(k) ?? 0) + 1); } return o; };
const gains = (a, b) => [...b].filter(([k, n]) => n > (a.get(k) ?? 0)).map(([k]) => k.split("@")[0]);
const paste = (src, t) => { const at = src.lastIndexOf("}"); return src.slice(0, at) + "  " + t + "\n" + src.slice(at); };
const EXPOSED = ["W_ROOM_UNREACHABLE", "W_BATH_VIA_BEDROOM", "W_ROOM_VIA_PRIVATE"];
const res = {}; const end = Date.now() + 52000; let s = +process.argv[2];
for (; s < +process.argv[3] && Date.now() < end; s++) {
  const m = model(s, "suggest"), { src } = render(m);
  if (compile(src).errors.length) continue;
  const before = tally(src), L = src.split("\n");
  const noEntry = [...before.keys()].some((k) => k.startsWith("W_NO_ENTRANCE"));
  const want = [...before.keys()].filter((k) => /^W_(ROOM_UNREACHABLE|ROOM_DISCONNECTED|BEDROOM_NO_WINDOW|NO_ENTRANCE|BATH_VIA_BEDROOM)@/.test(k)).filter((k) => !noEntry || !/ROOM_(UNR|DISC)|VIA/.test(k));
  const sug = suggestTopology(src);
  for (const k of want) {
    const [code, line] = k.split("@"), room = L[line - 1]?.match(/room id=(\w+)/)?.[1];
    const c2 = code.replace("DISCONNECTED", "UNREACHABLE"), entry = code === "W_NO_ENTRANCE";
    const mine = sug.find((x) => x.code === c2 && (entry || x.roomId === room));
    const real = (g) => (entry ? g.filter((c) => !EXPOSED.includes(c)) : g);
    const own = mine?.candidates.map((c) => real(gains(before, tally(paste(src, c.insertText)))));
    if (own?.some((g) => !g.length)) { res["a clean choice offered"] = (res["a clean choice offered"] ?? 0) + 1; if (own[0].length) console.log(s, code, room, "first warns, later clean", own.map(String)); continue; }
    let found;
    const win = code === "W_BEDROOM_NO_WINDOW", w = win ? 1200 : 900;
    const q = m.rooms.find((r) => r.id === room);
    search: for (const wall of m.walls) { const P = wall.close ? [...wall.pts, wall.pts[0]] : wall.pts; if ((win || entry) && wall.cat !== "exterior") continue;
      for (let i = 1; i < P.length; i++) { const [a, b] = [P[i - 1], P[i]], n = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let t = w / 2 + 200; t <= n - w / 2 - 200; t += 100) { const p = [0, 1].map((j) => a[j] + ((b[j] - a[j]) * t) / n);
          if (q && (p[0] < q.x - 1 || p[0] > q.x + q.w + 1 || p[1] < q.y - 1 || p[1] > q.y + q.h + 1)) continue;
          const text = `${win ? "window" : "door"} at (${p}) width ${w} wall ${wall.cat}`, ed = paste(src, text);
          if (compile(ed).errors.length) continue;
          const after = tally(ed);
          if ([...after.keys()].some((x) => x === k || x === `${c2}@${line}`)) continue;
          if (!real(gains(before, after)).length) { found = text; break search; } } } }
    const r = (mine ? "every choice warns" : "nothing offered") + (found ? ", a clean one exists" : ", none clean");
    res[r] = (res[r] ?? 0) + 1;
    if (found) console.log(s, code, room, r, own?.map(String) ?? "", "|", mine?.candidates[0].insertText, "| clean:", found);
  }
}
console.log("up to", s, res);
