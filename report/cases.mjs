// Every finding of REPORT.md, smallest input first. node report/cases.mjs   (after `npm run build`)
import { apply, codes, core, errorsOf } from "./lib.mjs";
const H = 'plan "P" {\nunits mm\n',
  BASE = `${H}wall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\nroom id=a at (0,0) size 6000x4000\n`;
const at = (s) => [s.replace("|", ""), s.indexOf("|")];
const list = (s) => core.completion(...at(s));
const show = (name, l) =>
  console.log(
    `  ${name}: ${l.length} items, ${l
      .slice(0, 4)
      .map((i) => i.label)
      .join(", ")}${l.length > 4 ? ", …" : ""}`,
  );
const hov = (s) =>
  core
    .hover(...at(s))
    ?.contents.replace(/\s+/g, " ")
    .slice(0, 90) ?? null;
const same = (s) => {
  const [t] = at(s);
  return `errors ${JSON.stringify(codes(t))}`;
};

for (const c of ["", " height 2100"])
  console.log(
    `F1 storey heights with "${c}" on the door:`,
    JSON.stringify(core.describe(`${BASE}door on w1 at 2000 from start width 900${c}\n}`).heights ?? "none"),
  );

console.log("F2 a line that ends in `swing in`");
for (const end of ["swing out", "swing in"]) {
  const d = `${BASE}door on w1 at 2000 from start width 900 ${end}\n`;
  show(`${end} / door on |w1`, list(`${d}window on |w1 at 9000 from start width 900\n}`));
  show(`${end} / furniture … in |a`, list(`${d}furniture bed in |a centered\n}`));
  show(`${end} / room … right-of |a`, list(`${d}room id=b right-of |a size 2000x2000\n}`));
  show(`${end} / same line, window on |w1`, list(`${d.trimEnd()}  window on |w1 at 9000 from start width 900\n}`));
  show(
    `${end} / component below, furniture in |`,
    list(`${d}component c() { room id=inner at (0,0) size 1000x1000 }\nfurniture bed in |a centered\n}`),
  );
}
console.log(
  "  all compile:",
  same(`${BASE}door on w1 at 2000 from start width 900 swing in\nwindow on |w1 at 9000 from start width 900\n}`),
  "| accept `inner`:",
  codes(`${BASE}component c() { room id=inner at (0,0) size 1000x1000 }\nfurniture bed in inner centered\n}`),
);

console.log("F3 parameters while the body of a function is typed");
const names = (s) =>
  list(s)
    .filter((i) => /^(let|parameter)/.test(i.detail ?? ""))
    .map((i) => i.label);
for (const b of ["|", "w|", "w * |", "w * h|"]) console.log(`  let f(w, h) = ${b}`, names(`${H}let f(w, h) = ${b}\n}`));
console.log("  component c(w) { room at (0,0) size |", names(`${H}component c(w) { room at (0,0) size | }\n}`));

console.log("F1 preferred spelling fix that cannot help");
for (const l of [
  "window casement on w1 at 2000 from start width 900 panels 2",
  "room id=b at (9000,0) size 3000x3000 bedrooms",
  "door on w1 at 2000 from start width 900 heights 2100",
]) {
  const s = `${BASE}${l}\n}`,
    e = errorsOf(s)[0],
    a = core.codeActions(s, { start: 0, end: s.length })[0];
  console.log(
    `  ${l}\n    ${e.message} | fix "${a?.title}" preferred=${a?.isPreferred} | after: ${a && errorsOf(apply(s, a.edits))[0]?.message}`,
  );
}

console.log("F4 the second room of a list");
for (const l of [
  "wall exterior thickness 200 around [|a b]",
  "wall exterior thickness 200 around [a |b]",
  "walls from rooms exterior 200 partition 100 { except |a b }",
  "walls from rooms exterior 200 partition 100 { except a |b }",
])
  show(
    l,
    list(
      `${H}room id=a at (0,0) size 3000x3000\nroom id=b at (3000,0) size 3000x3000\nroom id=c at (6000,0) size 3000x3000\n${l}\n}`,
    ),
  );
console.log(
  "  errors:",
  codes(
    `${H}room id=a at (0,0) size 3000x3000\nroom id=b at (3000,0) size 3000x3000\nroom id=c at (6000,0) size 3000x3000\nwalls from rooms exterior 200 partition 100 { except a b }\n}`,
  ),
);

console.log("F5 hover by spelling");
for (const s of [
  `${BASE}door on w1 at 2000 from start width 900 swing |in\n}`,
  `${H}wall exterior thickness 300 material brick |scale 2 { (0,0) (4000,0) }\n}`,
  `${BASE}section A (1000,1000)->(4000,1000) look |north\n}`,
  `${H}room id=|stair at (0,0) size 3000x3000\n}`,
  `${H}room id=|scale at (0,0) size 3000x3000\n}`,
  `${H}room id=stair at (0,0) size 3000x3000\nfurniture bed in |stair centered\n}`,
])
  console.log("  ", at(s)[0].split("\n").at(-2), "@", s.slice(s.indexOf("|") + 1).split(/\W/)[0], "→", hov(s), same(s));

console.log("F9 hover facts that are false");
const door = core
  .hover(...at(`${BASE}|door on w1 at 2000 from start width 900\n}`))
  .contents.split("\n")
  .filter((l) => /`at`|`open`/.test(l));
console.log("  ", door.join("\n   "));
for (const o of ["", " open 0.5"])
  console.log(
    `   hinged door${o}:`,
    errorsOf(`${BASE}door on w1 at 2000 from start width 900${o}\n}`).map((d) => `${d.code} ${d.message}`),
  );
const f = core.hover(...at(`${BASE}|furniture bed at (1000,1000)\n}`)).contents.split("\n")[1];
console.log(
  "  ",
  f,
  "|",
  same(`${BASE}|furniture bed at (1000,1000)\n}`),
  "|",
  same(`${BASE}|furniture bed in a centered\n}`),
);

console.log("F8 a dimension cut after its x");
const d6 = `${H}component c(x) {\nroom at (x,0) size 1500|x\n}\nc(0)\n}`;
{
  const [s, o] = at(d6);
  for (const k of [o, o + 1]) {
    const d = core.definition(s, k);
    console.log(
      `  offset ${k}: definition`,
      d && `[${d.start},${d.end}) ${s.slice(d.start, d.end)}`,
      "hover",
      core.hover(s, k)?.contents.replace(/\s+/g, " "),
    );
  }
  const w = s.replace("1500x", "1500x2000");
  console.log("  finished:", codes(w), "definition", core.definition(w, o));
}

console.log("F6 plan-only statements offered in a body");
const ST = {
  units: "units mm",
  grid: "grid 50",
  scale: "scale 1:50",
  north: "north up",
  title: 'title { project "x" }',
  dims: "dims auto all",
  axes: "axes { x at 0 }",
  accTitle: 'accTitle "x"',
  accDescr: 'accDescr "x"',
  schedule: "schedule rooms",
  sheet: 'sheet text { total "S" }',
  theme: "theme blueprint",
  style: 'style room { fill "#ffffff" }',
  component: "component d() { }",
  height: "height 2800",
  level: "level 1 { }",
  strip: "strip right at (9000,0) gap 0 height 3000 { room size 3000 }",
};
for (const [n, a, b] of [
  ["component", "component c() {\n", "\n}\nc()"],
  ["for", "for i in 0..1 {\n", "\n}"],
  ["level", "level 0 {\n", "\n}"],
  ["strip", "strip right at (0,0) gap 0 height 3000 {\n", "\nroom size 3000 }"],
]) {
  const l = new Set(core.completion(`${H}${a}${b}\n}`, H.length + a.length).map((i) => i.label));
  const no = Object.keys(ST).filter(
    (k) =>
      l.has(k) &&
      codes(`${H}${ST[k]}\nroom at (0,0) size 3000x3000\n}`).filter((c) => c !== "E_LEVEL_MIX").length === 0 &&
      codes(`${H}${a}${ST[k]}${b}\n}`).length,
  );
  console.log(`  ${n}: ${l.size} offered, refused there: ${no.join(" ")}`);
}

console.log("F7 statements with neither completion nor hover");
const top = new Set(core.completion(`${H}\n}`, H.length).map((i) => i.label));
for (const [k, l] of Object.entries({
  paper: "paper A4 landscape",
  legend: "legend",
  site: "site { street north }",
  notes: 'notes "x"',
  keep: "room id=p at (0,0) size 1000x1000\nroom id=q at (5000,0) size 1000x1000\nkeep align p.top q.top",
  expect: 'expect W_ROOM_TOO_SMALL reason "x" room at (0,0) size 1000x1000',
})) {
  const s = `${H}${l}\n}`;
  console.log(
    `  ${k}: offered ${top.has(k)}, hover ${JSON.stringify(core.hover(s, s.lastIndexOf("\n", s.length - 3) + 2)?.contents.slice(0, 60) ?? null)}, parse errors ${errorsOf(s).filter((d) => d.code === "E_PARSE").length}`,
  );
}
