// Seeded plans that exercise names: scopes, components, placements, storeys, strips, zones, edges, anchors, interpolation.
// export langPlans(count, seed)
import { rng } from "./lib.mjs";
export function langPlans(count, seed) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const r = rng(seed * 7919 + i),
      pick = (l) => l[(r() * l.length) | 0],
      ch = (p) => r() < p,
      n = (a, b) => ((a + r() * (b - a)) | 0) * 100;
    const V = pick([
        ["w", "h"],
        ["x", "y"],
        ["a", "b"],
        ["width1", "d"],
      ]),
      ids = pick([
        ["a", "b", "c"],
        ["r1", "r2", "r3"],
        ["hall", "bed1", "study"],
        ["west", "mid", "east"],
      ]);
    const sw = () => pick(["", " swing in", " swing out", " hinge left swing in", ` swing into ${ids[0]}`]);
    const body = (pre = "", top = false) => {
      const [A, B, C] = ids,
        W = n(30, 50),
        H = n(30, 45),
        L = [];
      const sizeW = ch(0.5) ? `${pre}${V[0]}` : `${W}`,
        form = top ? pick(["rooms", "strip"]) : "rooms";
      if (form === "strip")
        L.push(
          `strip right at (0,0) gap 0 height ${H} { room id=${A} size ${W} uses hall room id=${B} size ${W} uses bedroom room id=${C} size ${W} uses office }`,
        );
      else
        L.push(
          `room id=${A} at (0,0) size ${sizeW} x ${H} uses hall${ch(0.3) ? ` label "A {${pre}${V[0]}/1000}"` : ""}`,
          `room id=${B} right-of ${A} size ${W}x${H} uses bedroom`,
          `room id=${C} ${pick(["right-of", "right-of"])} ${B} size ${W}x${H} uses office`,
        );
      L.push("walls from rooms exterior 200 partition 100");
      const ops = [
        `door between ${A} and ${B} at center width 900${sw()}`,
        `door between ${B} and ${C} at 800 from start width 800${sw()}`,
        `door id=d1 on ${A}.bottom at center width 900${sw()}`,
        `window id=n1 on ${B}.top at center width 900`,
        `window on ${B}.top at 300 from n1.end to jamb width 400`,
        `window on ${C}.top at 900 from start width ${ch(0.5) ? `${pre}${V[1]}/5` : 700}`,
        `opening on ${C}.bottom at 700 from end width 800`,
      ];
      for (const o of ops) if (ch(0.7) && !(o.includes("n1.end") && !L.some((l) => l.includes("id=n1")))) L.push(o);
      const f = [
        `furniture bed in ${B} anchor bottom-left flush size 1400x1900`,
        `furniture desk in ${C} centered size 1200x600`,
        `furniture sofa against ${A}.top size 1800x800`,
        `furniture chair at (${C}.left + 300, ${C}.top + 300) size 400x400 label "{${C}.right - ${C}.left}"`,
        `furniture shelf in ${A} anchor right size 300x800`,
      ];
      for (const o of f) if (ch(0.6)) L.push(o);
      if (ch(0.4)) L.push(`for i in 0..${n(0, 3) / 100 + 1} { column at (i * 700 + 500, ${H} - 500) size 150x150 }`);
      if (ch(0.3))
        L.push(
          `if ${pre}${V[0]} > 100 { column at (${V[0]} / 2, 700) size 150x150 } else { column at (400,400) size 200x200 }`,
        );
      if (ch(0.3)) L.push(`keep ${A} area >= 2`.replace(/^keep.*/, ""));
      if (ch(0.3)) {
        const k = L.length - 1;
        L[k] = `zone z1 "Zone" {\n${L[k]}\n}`;
      }
      return L.filter(Boolean);
    };
    const lets = [
      `let ${V[0]} = ${n(30, 50)}`,
      `let ${V[1]} = ${n(25, 50)}`,
      ...(ch(0.5) ? [`let f(${V[0]}, k) = ${V[0]} + k * ${V[1]}`, `let g = f(1000, 1)`] : []),
    ];
    const kind = pick(["flat", "flat", "level", "place", "bare", "comment"]);
    const join = (L) => L.join(ch(0.15) ? "  " : "\n");
    let s;
    if (kind === "level") s = `${lets.join("\n")}\n${[0, 1].map((k) => `level ${k} {\n${join(body())}\n}`).join("\n")}`;
    else if (kind === "place")
      s = `component c(${V[0]}, ${V[1]}) {\n${join(body())}\n}\nplace c(${n(30, 45)}, 3000) as p1 at (0,0)\nplace c(3500, 3000) as p2 at (0,20000)${ch(0.5) ? " mirror x" : ""}\nfurniture chair in p1.${ids[1]} centered size 400x400\ndoor on p2.${ids[1]}.bottom at 1000 from start width 800`;
    else if (kind === "bare") s = `component c(${V[0]}) {\nlet ${V[1]} = 3000\n${join(body())}\n}\nc(${n(30, 45)})`;
    else
      s = `${lets.join("\n")}\n${join(body("", true)).replace(/\n/, kind === "comment" ? ` # note: ${ids[0]} and "${V[0]}"\n` : "\n")}`;
    out.push({ id: `lang-${kind}-${i}`, src: `plan "P" {\nunits mm\n${s}\n}\n` });
  }
  return out;
}
