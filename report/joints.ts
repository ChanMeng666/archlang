/** node --import tsx report/joints.ts : the same straight wall as one run, with a collinear vertex, and as two statements,
 *  with an opening slid past the joint. */
import { facts, multiDiff, mapDiff } from "./facts.js";
const tally: Record<string, number> = {}, ex: Record<string, string> = {}; let pairs = 0;
const kinds: [string, string][] = [["door", "hinge left swing into a"], ["door sliding", ""], ["door pocket", "slide left"], ["door pocket", "slide right"], ["door barn", "slide left swing into a"], ["door bifold", "swing into a"], ["door double", "swing into a"], ["opening", ""], ["window", ""]];
for (const host of ["m", "s"]) for (const [k, rest] of kinds) for (let y = 600; y <= 4400; y += 100) {
  const mk = (how: 0 | 1 | 2) => {
    const J = 2500, pt = (v: number) => (host === "m" ? `(4000,${v})` : `(8000,${v})`);
    const name = host === "m" ? "m" : "e", cat = host === "m" ? "partition thickness 100" : "exterior thickness 200";
    const at = pt(y), onB = y > J;
    const run = how === 0 ? `wall id=${name} ${cat} { ${pt(0)} ${pt(5000)} }` : how === 1 ? `wall id=${name} ${cat} { ${pt(0)} ${pt(J)} ${pt(5000)} }` : `wall id=${name} ${cat} { ${pt(0)} ${pt(J)} }\n  wall id=${name}2 ${cat} { ${pt(J)} ${pt(5000)} }`;
    const other = host === "m" ? "wall id=e exterior thickness 200 { (8000,0) (8000,5000) }" : "wall id=m partition thickness 100 { (4000,0) (4000,5000) }\n  door id=q at (4000,1200) width 900 wall m hinge left swing into a";
    const [kw, kind = ""] = k.split(" ");
    return `plan "P" {\n  wall id=s exterior thickness 200 { (8000,5000) (0,5000) (0,0) (8000,0) }\n  ${run}\n  ${other}\n  room id=a at (0,0) size 4000x5000 label "Living" uses living\n  room id=b at (4000,0) size 4000x5000 label "Store" uses storage\n  door id=front at (0,2500) width 900 wall s hinge left swing into a\n  window id=v at (2000,0) width 1600 wall s\n  ${kw} id=x ${kind} at ${at} width ${k === "door double" ? 1400 : 900} wall ${name}${how === 2 && onB ? 2 : ""} ${host === "s" ? rest.replace("into a", "into b") : rest}\n}\n`;
  };
  const a = facts(mk(0)); if (a.errors.length) { tally[`error ${k} ${a.errors[0]}`] = 1; continue; }
  for (const h of [1, 2] as const) { const s = mk(h), b = facts(s); pairs++;
    for (const c of [...(b.errors.length ? [`error ${b.errors[0]}`] : multiDiff(a.codes, b.codes)), ...mapDiff(a.score, b.score).map((x) => "score " + x.split(":")[0]), ...mapDiff(a.desc, b.desc).map((x) => "desc " + x.split(":")[0]!.replace(/\[.*?\]/g, "[]"))]) { const key = `${host === "m" ? "partition" : "exterior"} ${h === 1 ? "vertex" : "two statements"} ${c}`; tally[key] = (tally[key] ?? 0) + 1; ex[key] ??= `${k} ${rest} y=${y}`; } }
}
console.log("pairs", pairs); for (const k of Object.keys(tally).sort()) console.log(tally[k], k, "first at", ex[k]);
