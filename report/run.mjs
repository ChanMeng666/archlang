// HUNT-51 replay. Needs a built checkout (npm ci && npm run build). Run from anywhere:
//   node report/run.mjs [ID ...]
// Every check is a fixed input, no randomness. A row says MISMATCH when the page and the program still
// disagree, AGREE when they no longer do. `control` rows must hold, or the check itself is broken.
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const A = await import(pathToFileURL(join(ROOT, "dist/index.js")));
const tmp = mkdtempSync(join(tmpdir(), "hunt51-"));
const only = new Set(process.argv.slice(2));
let inputs = 0;
let controls = 0;
let brokenControls = 0;
const rows = [];

const plan = (b) => (/^\s*plan\b/.test(b) ? b : `plan "E" {\n  units mm\n${b}\n}\n`);
const compile = (b, o) => (inputs++, A.compile(plan(b), o));
const lint = (b, o) => (inputs++, A.lint(plan(b), o));
const describe = (b, o) => (inputs++, A.describe(plan(b), o));
const errs = (b) => compile(b).diagnostics.filter((d) => d.severity === "error").map((d) => d.code);
const has = (ds, code) => ds.find((d) => d.code === code);
const texts = (svg) => [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/gs)].map((m) => m[1].replace(/<[^>]+>/g, "|"));
const cli = (args, input = "", cwd = tmp) => {
  inputs++;
  const r = spawnSync(process.execPath, [join(ROOT, "dist/cli.js"), ...args], { cwd, input, encoding: "utf8", timeout: 60000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const file = (name, b) => (mkdirSync(dirname(join(tmp, name)), { recursive: true }), writeFileSync(join(tmp, name), plan(b)), name);
const doc = (p) => readFileSync(join(ROOT, p), "utf8");

function check(id, fn) {
  if (only.size && !only.has(id)) return;
  const say = [];
  const control = (name, ok) => {
    controls++;
    if (!ok) brokenControls++;
    say.push(`    control ${ok ? "holds " : "BROKEN"} ${name}`);
  };
  const { mismatch, actual, expected } = fn(control);
  rows.push({ id, mismatch });
  console.log(`${mismatch ? "MISMATCH" : "AGREE   "} ${id}\n    actual   ${actual}\n    expected ${expected}`);
  for (const s of say) console.log(s);
}
const J = JSON.stringify;
const BOX = (w, h, t = 200) => `wall id=s exterior thickness ${t} { (0,0) (${w},0) (${w},${h}) (0,${h}) close }\n`;

check("L1", (control) => {
  const P = (at) => `room id=a at (0,0) size 4000x4000\nroom id=b at (4000,0) size 4000x4000\nwalls from rooms exterior 200 partition 100\ndoor id=k between a and b ${at} width 900`;
  const run = (x, y) => cli(["impact", file("new.arch", P(y)), "--against", file("old.arch", P(x)), "--lock", "k"]);
  const swaps = [["at center", "at 2000 from start"], ["at 2000 from start", "at 2000 from end"], ["at center", "at 2000 from end"]];
  const codes = swaps.map(([x, y]) => run(x, y).code);
  const d = A.diffPlans(plan(P("at center")), plan(P("at 2000 from start")));
  inputs++;
  control("moving the door 100 mm trips the lock (exit 2)", run("at center", "at 2100 from start").code === 2);
  const grow = (at) => describe(P(at).replaceAll("x4000", "x5000")).doors[0].centreline_at;
  const c = grow("at center"), s = grow("at 2000 from start");
  control(`the two rules differ once the rooms grow (${J(c)} against ${J(s)})`, J(c) !== J(s));
  return { mismatch: codes.every((x) => x === 0) && d.openings.length === 0, actual: `exit ${codes}; diffPlans().openings ${J(d.openings)}`, expected: "exit 2,2,2 and one `changed` row" };
});

check("L2", (control) => {
  const P = (ceil) => `wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\nroof overhang 500 ridge x pitch 45 eaves 4400 ceiling 4400 ${ceil}`;
  const before = has(compile(P("up ceiling 400")).diagnostics, "E_ROOF_CEILING");
  let cleared = 0, tried = 0;
  for (let f = 4400; f <= 12400; f += 50) (tried++, errs(P(`flat ${f} up ceiling 400`)).length === 0 && cleared++);
  control("the other remedy, closer heights, works (up ceiling 601)", errs(P("up ceiling 601")).length === 0);
  return { mismatch: Boolean(before) && cleared === 0, actual: `"${before?.message}"; \`flat\` clears ${cleared}/${tried}`, expected: "some `flat` clears it, or the advice is not given" };
});

check("L3", (control) => {
  const S = "strip right at (0,0) gap 0 height 3000 { room size 3000 }";
  const a = compile(`${S}\nlevel 1 { room at (0,4000) size 3000x3000 }`).diagnostics[0];
  const b = compile(`level 1 { ${S} }`).diagnostics[0];
  const fix = (c) => A.ERROR_CATALOG[c].fix;
  control("a strip in a plan with no level compiles", errs(S).length === 0);
  return { mismatch: a?.code === "E_LEVEL_MIX" && b?.code === "E_STRIP_NEST", actual: `beside a level ${a?.code} ("${fix("E_LEVEL_MIX").slice(0, 70)}"); inside it ${b?.code} ("${fix("E_STRIP_NEST").slice(0, 70)}")`, expected: "one of the two places is accepted, or both entries say a storey cannot hold a strip" };
});

check("L4", (control) => {
  const r = "room at (0,0) size 4000x3000";
  const two = compile(`title { project "ALPHA" }\ntitle { drawn_by "BETA" }\n${r}`);
  const t = texts(two.svg).join(" ");
  const w = has(two.diagnostics, "W_SETTING_REPEATED");
  const one = texts(compile(`title { project "ALPHA" drawn_by "BETA" }\n${r}`).svg).join(" ");
  control("one block draws both fields", one.includes("ALPHA") && one.includes("BETA"));
  const scale = compile(`paper A3\nscale 1:50 hidden\nscale 1:100\n${r}`).diagnostics;
  control("the rule does hold for `scale … hidden`", (has(scale, "W_SETTING_REPEATED")?.message ?? "").includes("hidden"));
  return { mismatch: !t.includes("ALPHA"), actual: `ALPHA drawn: ${t.includes("ALPHA")}, BETA drawn: ${t.includes("BETA")}; "${w?.message}" hint ${J(w?.hints)}`, expected: "ALPHA still applies and the warning names it" };
});

check("L5", (control) => {
  const P = (x) => `${BOX(8000, 5000)}wall partition thickness 100 { (4000,0) (4000,5000) }\nroom id=a at (0,0) size 4000x5000\nroom id=b at (4000,0) size 4000x5000\ndoor on s at ${x} width 900`;
  const fires = (x) => Boolean(has(lint(P(x)), "W_CONNECTOR_AMBIGUOUS"));
  let last = 0;
  for (let x = 4200; x <= 4310; x++) if (fires(x)) last = x;
  control("no warning at 4301, where the cover is 99 mm", !fires(4301));
  return { mismatch: last < 4300, actual: `last position that warns: ${last} (cover of room a ${3950 - (last - 450)} mm)`, expected: "4300 (cover 3950 − (4300 − 450) = 100 mm)" };
});

check("L6", (control) => {
  const P = (y, end = 3050, t = 200) => `room id=a at (0,0) size 4000x4000 uses bedroom\nroom id=b at (4000,0) size 4000x4000 uses storage\n${BOX(8000, 4000, t)}wall partition thickness 100 { (4000,0) (4000,${end}) }`;
  const m = has(lint(P(0)), "W_BOUNDARY_NO_WALL");
  const m4 = has(lint(P(0, 3050, 400)), "W_BOUNDARY_NO_WALL");
  control("a partition that stops at 3100 is quiet", !has(lint(P(0, 3100)), "W_BOUNDARY_NO_WALL"));
  return { mismatch: Boolean(m), actual: `"${m?.message}"; with a 400 mm shell (750 mm of gap) warns: ${Boolean(m4)}`, expected: "quiet: the shell's body covers y 3900–4100, so 3900 − 3050 = 850 mm is open" };
});

check("L7", (control) => {
  const P = (k) => `outdoor paving at (0,0) size 6000x6000\nfurniture ${k} at (1000,1000) size 3000x3000\nfurniture table at (2000,2000) size 1000x1000`;
  const bad = ["pergola", "gazebo", "umbrella", "greenhouse"].filter((k) => has(lint(P(k)), "W_FURNITURE_OVERLAP"));
  control("a hood over a hob is quiet", !has(lint("room id=r at (0,0) size 4000x4000\nwalls from rooms exterior 200 partition 100\nfurniture stove against r.top\nfurniture range_hood against r.top"), "W_FURNITURE_OVERLAP"));
  return { mismatch: bad.length > 0, actual: `W_FURNITURE_OVERLAP for a table under: ${bad}`, expected: "quiet for an overhead piece and what stands under it" };
});

check("L8", (control) => {
  const P = (x0) => `site { terrain { tri (-9000,-9000,500) (90000,-9000,500) (-9000,90000,500) } }\n${BOX(6000, 4000)}room at (${x0},${x0}) size ${6000 - 2 * x0}x${4000 - 2 * x0}\nwall id=l lining thickness 50 { (100,125) (5900,125) }`;
  const row = (x0) => describe(P(x0)).heights.walls.find((w) => w.id === "l");
  const r = row(0);
  control("with the room drawn to the shell's inner face the lining keeps its figures", row(100).ground_max === 500);
  return { mismatch: r.ground_max === undefined, actual: J(r), expected: "ground_max 500, as for the shell" };
});

check("L9", (control) => {
  const P = (x) => `wall id=w exterior thickness 200 retaining right { (0,0) (20000,0) ${x} }`;
  // the band patches carry the soil hatch; the outer (largest y) crossing at x is the band's outer edge
  const at = (x) => {
    let y = -Infinity;
    for (const m of compile(P(x)).svg.matchAll(/<path d="(M [^"]*Z)" fill="url\(#hatch-soil\)"/g)) {
      const p = [...m[1].matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((q) => [+q[1], +q[2]]);
      p.forEach(([ax, ay], i) => {
        const [bx, by] = p[(i + 1) % p.length];
        if (ax !== bx && Math.min(ax, bx) <= 10000 && 10000 <= Math.max(ax, bx)) y = Math.max(y, ay + ((by - ay) * (10000 - ax)) / (bx - ax));
      });
    }
    return y;
  };
  const y = at("arc (18500,400) radius 3000 cw");
  control("the same corner with a straight return keeps 300 at x 10000", Math.abs(at("(18500,400)") - 300) < 1);
  return { mismatch: Math.abs(y - 300) > 1, actual: `outer edge at x 10000 is y ${y.toFixed(1)}: ${(y - 100).toFixed(0)} mm of band`, expected: "y 300: 200 mm, one wall thickness" };
});

check("L10", () => {
  const f = {
    stair: "stair id=x at (500,500) size 1000x3000 dir up", elevator: "elevator id=x at (500,500) size 1500x1500", escalator: "escalator id=x at (500,500) size 1000x3000 dir up",
    void: "void id=x at (500,500) size 1000x1000", axes: "axes { x at 0, 6000 }", notes: 'notes "N"', section: "section A (-500,2000)->(6500,2000) look north",
    retaining: "wall id=q partition thickness 300 retaining left { (0,6000) (3000,6000) }", "site boundary": "site { boundary (-1000,-1000) (8000,-1000) (8000,8000) (-1000,8000) }", "label at": 'room id=c at (0,6000) size 3000x3000 label "C" at (500,6500)',
  };
  const differs = Object.entries(f).filter(([, b]) => {
    const s = plan(`${BOX(6000, 4000)}room id=a at (0,0) size 6000x4000\n${b}`);
    inputs++;
    const back = A.planFromJson(A.planToJson(s).json);
    return A.compile(back.source ?? back.arch ?? back).svg !== A.compile(s).svg;
  });
  const said = doc("packages/mcp/src/tools.ts").match(/compiles to the same drawing, unless the plan uses what Plan JSON does not carry \(([^)]*)\)/)?.[1];
  return { mismatch: differs.length > 0 && !/stair/.test(said ?? ""), actual: `the drawing changes for: ${differs.map(([k]) => k).join(", ")}`, expected: `only for "${said}"` };
});

check("L11", (control) => {
  const P = (t, f) => compile(`theme rendered${t}\nroom id=r at (0,0) size 6000x4000 floor ${f}\nfurniture sofa at (500,500) size 2000x900`).svg.match(/<polygon points="0,0 6000,0[^>]*fill="(#\w+)"/)?.[1];
  const r = ["timber", "carpeting", "stone"].map((f) => [f, P("", f), P(' { furniture: "#eeeeee" }', f), P('\nstyle furniture { fill: "#eeeeee" }', f)]);
  control("the `theme` form drops the wash", r.every((x) => x[1] !== x[2]));
  return { mismatch: r.every((x) => x[3] === x[1]), actual: r.map((x) => `${x[0]}: plain ${x[1]}, theme ${x[2]}, style ${x[3]}`).join("; "), expected: "the style column equals the theme column" };
});

check("L12", (control) => {
  const src = doc("docs/analysis.md").match(/```arch\n(plan "Store" \{[\s\S]*?\n\})\n```/)[1];
  const d = lint(src), bare = lint(src.replace(/^ *expect.*\n/m, ""));
  control("an office of the same size warns", Boolean(has(lint(src.replace(/^ *expect.*\n/m, "").replace("size 1500x2000", "size 1500x2000 uses office")), "W_ROOM_TOO_SMALL")));
  return { mismatch: !has(d, "W_ROOM_TOO_SMALL") && !has(bare, "W_ROOM_TOO_SMALL"), actual: `with the prefix ${J(d.map((x) => x.code))}, without it ${J(bare.map((x) => x.code))}`, expected: '"this store is smaller than the default minimum": W_ROOM_TOO_SMALL in both' };
});

check("L13", () => {
  const r = compile(`room id=a at (0,0) size 600x3000 label "Bathroom"\nroom id=b at (600,0) size 5000x4000 label "Hall"\nwalls from rooms exterior 200 partition 100`);
  const label = r.svg.match(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>(?:<tspan[^>]*>)?Bathroom/);
  const line = r.svg.match(/<line [^>]*x2="300"[^>]*y2="1500"[^>]*>/)?.[0];
  return { mismatch: Boolean(line), actual: `label at x ${label?.[1]} (room a ends at 600); ${line}`, expected: '"No leader line is drawn."' };
});

check("L14", (control) => {
  const P = (w, h) => plan(`room id=r at (0,0) size ${w}x${h} label "R"`);
  const n = (w, h1, h2) => (inputs++, A.diffPlans(P(w, h1), P(w, h2)).rooms.length);
  const under = n(4500, 5000, 5010), over = n(7200, 5000, 4993);
  let a = 0, b = 0, t = 0;
  for (let w = 3000; w <= 9000; w += 100) for (const d of [-10, -7, 7, 10]) {
    const real = (w * Math.abs(d)) / 1e6, got = n(w, 5000, 5000 + d) > 0;
    t++;
    if (real <= 0.05 && got) a++;
    if (real > 0.05 && !got) b++;
  }
  control("a 0.18 m² change is reported", n(9000, 5000, 5020) === 1);
  return { mismatch: under === 1 && over === 0, actual: `4500 × 10 mm = 0.045 m² reported: ${under === 1}; 7200 × 7 mm = 0.0504 m² reported: ${over === 1}; sweep of ${t}: ${a} reported at or under 0.05, ${b} missed over it`, expected: "false; true; 0 and 0" };
});

check("L15", (control) => {
  const P = (k) => `room id=r at (0,0) size 6000x6000\nfurniture ${k}`;
  const kinds = { console_table: "350x1200", towel_rail: "120x500", whiteboard: "100x1800", wall_ac: "250x900", wall_art: "50x900", hospital_bed: "2200x1000", slide: "3000x800" };
  const hit = Object.entries(kinds).filter(([k, s]) => has(lint(P(`${k} at (500,500) size ${s}`)), "W_FOOTPRINT_TRANSPOSED")).map(([k]) => k);
  const para = doc("docs/furniture.md").match(/a piece of a family that comes in one shape \(([^)]*)\)/)?.[1].replace(/\s+/g, " ");
  control("a bed, which the page lists, warns", Boolean(has(lint(P("bed at (500,500) size 2000x1500")), "W_FOOTPRINT_TRANSPOSED")));
  return { mismatch: hit.length > 0, actual: `also warns for ${hit}`, expected: `only "${para}"` };
});

check("L16", (control) => {
  const P = (y, k = "stove") => `wall id=w exterior thickness 200 { (0,0) (4000,0) }\nwindow at (2000,0) width 1200 wall w\nfurniture ${k} at (1700,${y}) size 600x600`;
  let last = 0, tall = 0;
  for (let y = 100; y <= 310; y++) {
    if (has(lint(P(y)), "W_HOB_UNDER_WINDOW")) last = y;
    if (has(lint(P(y, "fridge")), "W_FURNITURE_OVER_WINDOW")) tall = y;
  }
  control(`the tall unit's band does reach 299 (last ${tall})`, tall === 299);
  return { mismatch: last < 299, actual: `last y that warns for a hob: ${last}`, expected: "299, the same 300 mm band" };
});

check("L17", (control) => {
  const P = (o) => `${BOX(6000, 4000)}room at (0,0) size 6000x4000\ndim (0,2000)->(6000,2000) offset ${o}`;
  const w = (o) => Boolean(has(lint(P(o)), "W_DIM_INSIDE"));
  control("offsets 1 and 1950 warn, 2200 (outside) does not", w(1) && w(1950) && !w(2200));
  return { mismatch: !w(0) || !w(2050), actual: `offset 0 (the line crosses the room) warns: ${w(0)}; offset 2050 (y −50, in the wall's body −100…100) warns: ${w(2050)}`, expected: "true; true" };
});

check("L18", (control) => {
  const P = (y) => `wall id=p partition thickness 100 { (0,0) (5000,0) }\ndoor on p at 2000 width 900 swing in\nfurniture sofa at (500,${y}) size 3000x900`;
  const m = has(lint(P(900)), "W_SWING_OBSTRUCTED");
  control("901 is quiet, 899 warns", !has(lint(P(901)), "W_SWING_OBSTRUCTED") && Boolean(has(lint(P(899)), "W_SWING_OBSTRUCTED")));
  return { mismatch: Boolean(m), actual: `"${m?.message}"`, expected: 'quiet: "A gap equal to the requirement is enough", and the requirement is 0' };
});

check("L19", (control) => {
  const P = (w) => `${BOX(6000, 5000)}room id=r at (0,0) size 6000x5000 label "Accessible WC" uses wc\nfurniture wc at (2000,100) size ${w}x700 in r`;
  const w = (x) => Boolean(has(lint(P(x)), "W_ACCESSIBLE_WC_SIDE_WALL"));
  control("999 is judged and warns, 1001 is skipped", w(999) && !w(1001));
  return { mismatch: !w(1000), actual: `a 1000 mm pan (exactly 2 × 500) is judged: ${w(1000)}`, expected: 'judged: only "more than twice the figure" is left out' };
});

check("L20", (control) => {
  const e = (r) => errs(`outdoor balcony at (0,0) size 1200x1500 rail ${r}`);
  control("the same code on a lawn is raised", errs("outdoor lawn at (0,0) size 1200x1500 rail top").includes("E_OUTDOOR_RAIL"));
  return { mismatch: !e("sideways").includes("E_OUTDOOR_RAIL"), actual: `rail sideways: ${e("sideways")}; rail west: ${e("west")}`, expected: "E_OUTDOOR_RAIL" };
});

check("L21", (control) => {
  const abs = join(tmp, "proj/lib/x.arch").replaceAll("\\", "/");
  file("proj/lib/x.arch", 'plan "X" { component a() { room id=m at (0,0) size 3000x3000 } }');
  file("proj/plans/abs.arch", `import "${abs}": a\na()`);
  file("proj/plans/rel.arch", 'import "../lib/x.arch": a\na()');
  const r = (n) => JSON.parse(cli(["compile", `plans/${n}.arch`, "--json=brief"], "", join(tmp, "proj")).out);
  const a = r("abs");
  control("`../lib/x.arch` from the same file works", r("rel").ok);
  return { mismatch: !a.ok, actual: a.diagnostics[0]?.message.replace(tmp.replaceAll("\\", "/").slice(1), "<tmp>"), expected: "resolves: the file is under the working directory" };
});

check("L22", (control) => {
  const e = errs("outdoor balcony at (0,0) size 3000x1200 steps down bottom risers 3 going 280 drop 450");
  control("a deck takes the same clause", errs("outdoor deck at (0,0) size 3000x1200 steps down bottom risers 3 going 280 drop 450").length === 0);
  return { mismatch: e.includes("E_OUTDOOR_STEPS"), actual: `a balcony that writes \`steps\`: ${e}`, expected: "a legal balcony, as the egress section describes" };
});

check("L23", (control) => {
  const P = (ring, door) => describe(`room id=r polygon ${ring} uses hall\nwall exterior thickness 200 { ${ring} close }\ndoor at ${door} width 1000`);
  const d = P("(0,0) (60000,0) (60000,10000) (10000,10000) (10000,60000) (0,60000)", "(5000,60000)");
  const q = P("(0,0) (50000,0) (50000,50000) (0,50000)", "(5000,50000)");
  control("a 2500 m² square reads 100", q.circulation.cellSizeMm === 100);
  return { mismatch: d.circulation.cellSizeMm !== 100, actual: `${d.totals.floor_area_m2} m² of floor: cellSizeMm ${d.circulation.cellSizeMm}`, expected: '100: "Every plan up to 2500 m²" (the program uses the 3600 m² box: ceil(sqrt(3.6e9 / 250000)) = 120)' };
});

check("L24", (control) => {
  const P = (t, g) => describe(`room id=a at (0,0) size 2000x2000\nroom id=b at (${2000 + g},0) size 2000x2000\nwall partition thickness ${t} { (${2000 + g / 2},0) (${2000 + g / 2},2000) }`).rooms[0].adjacent;
  const a = P(100, 150), b = P(400, 400);
  control("200 mm is adjacent and 202 is not", P(100, 200).length === 1 && P(100, 202).length === 0);
  return { mismatch: a.length === 1 && b.length === 0, actual: `100 mm partition, 150 mm gap: ${J(a)}; 400 mm partition, 400 mm gap: ${J(b)}`, expected: '[] and ["b"], if the tolerance were "one partition thickness"' };
});

check("L25", (control) => {
  const P = (c) => describe(`wall id=w exterior thickness 200 { (0,0) (4000,0) }\ndoor at (2000,0) width 900${c}`, { facts: ["walls"] }).walls[0];
  control("with no vertical clause the key is absent", !("height" in P("")));
  return { mismatch: "height" in P(" head 2000"), actual: `a plan that writes only a door's \`head\`: height ${P(" head 2000").height}`, expected: '"Absent when no `height` is written on the plan, a storey or a wall"' };
});

check("L26", (control) => {
  const P = (b) => describe(`room id=a at (0,0) size 6000x6000\n${b}`, { facts: ["symmetry"] }).symmetry.layers.full;
  const e = P("elevator id=x at (2200,2200) size 1600x1600"), c = P("column id=x at (2200,2200) size 1600x1600");
  const g = (x) => x.group ?? x;
  control(`a column of the same square keeps ${J(g(c))}`, J(g(c)).includes("D4"));
  return { mismatch: !J(g(e)).includes("D4"), actual: `a centred square lift: ${J(g(e))}`, expected: "D4 from the table, which names only its footprint; or the table names the entry side" };
});

check("L27", (control) => {
  const block = doc("docs/language-reference.md").split("The block below is a German starting point")[1].match(/```arch[^\n]*\n([\s\S]*?)```/)[1];
  const t = texts(compile(block).svg).filter((x) => /\b(area|room|walls|outline|net of)\b/i.test(x));
  const fixed = texts(compile(block.replace(/sheet text \{/, 'sheet text { area_basis "GRUNDLAGE"')).svg);
  control("adding `area_basis` removes the English line", fixed.some((x) => x.includes("GRUNDLAGE")) && !fixed.some((x) => x.includes("Room areas")));
  return { mismatch: t.length > 0, actual: `English left on the sheet: ${J(t)}`, expected: '"It covers the fixed words of a plain sheet."' };
});

check("L28", () => {
  const keys = [...doc("docs/language-reference.md").split("### Sheet text")[1].split("## Keep")[0].matchAll(/^\| `([a-z_]+)`/gm)].map((m) => m[1]);
  const r = compile(`height 2600\nsheet text { total "SUMME" name "RAUM" }\n${BOX(8000, 5000)}room id=a at (0,0) size 8000x5000 label "A"\nroof overhang 500 ridge x pitch 40 eaves 1500 ceiling 1300`, { overlays: ["woflv"] });
  const t = texts(r.svg).filter((x) => /^\(\w\)/.test(x));
  const src = doc("src/sheet-text.ts");
  return { mismatch: t.length > 0 && !src.includes("total withheld"), actual: `${J(t)} (no \`sheet text\` key holds them)`, expected: '"Every fixed word on a sheet is English … `sheet text` replaces them", or a line under "What it never reaches"' };
});

check("L29", (control) => {
  const P = `${BOX(4000, 3000)}room id=r at (0,0) size 4000x3000\ndoor on s at 2000 width 900`;
  const base = compile(P).svg;
  const o = { width: { width: 500 }, theme: { theme: { wallStroke: "#123456" } }, view: { view: "iso" } };
  const ch = Object.keys(o).filter((k) => compile(P, o[k]).svg !== base);
  control("noCache changes nothing", compile(P, { noCache: true }).svg === base);
  return { mismatch: ch.length > 0, actual: `also change the SVG: ${ch}`, expected: "only annotate, overlays, accessible, drawingOnly and onError" };
});

check("L30", () => {
  const P = "outdoor lawn at (0,6000) size 2000x2000\nfence { (0,9000) (2000,9000) }\nstair at (0,0) size 1000x3000 dir up\nelevator at (2000,0) size 1500x1500\nescalator at (4000,0) size 1000x3000 dir up\nvoid at (6000,0) size 1000x1000\nroof polygon (0,0) (8000,0) (8000,4000) (0,4000)\nroom id=r at (0,0) size 8000x4000";
  const k = [...new Set([...compile(P, { annotate: true }).svg.matchAll(/data-arch-kind="(\w+)"/g)].map((m) => m[1]))];
  const list = doc("docs/language-reference.md").match(/the value is currently one of ([\s\S]*?)\. /)?.[1].replace(/\s+/g, " ") ?? "";
  const extra = k.filter((x) => !list.includes(`\`${x}\``));
  return { mismatch: extra.length > 0, actual: `also stamped: ${extra}`, expected: `one of ${list}` };
});

check("L31", () => {
  const src = doc("src/lint/coverage.ts");
  const type = src.slice(src.indexOf("export type LintSkipReason"), src.indexOf("Readonly<Record<LintSkipReason") );
  const reasons = [...new Set([...type.matchAll(/^\s*\| "([a-z-]+)"/gm)].map((m) => m[1]))];
  const page = doc("docs/analysis.md");
  const missing = reasons.filter((r) => !page.includes(`\`${r}\``));
  const wc = JSON.parse(cli(["lint", file("pan.arch", `room id=a at (0,0) size 4000x3000 uses wc label "Accessible WC"\n${BOX(4000, 3000)}door on a.bottom at center width 900\nfurniture wc at (500,100) size 1100x700`), "--json"]).out);
  return { mismatch: missing.length > 0 && J(wc.coverage).includes("wide-wc-pan"), actual: `${missing.length} of ${reasons.length} reasons are nowhere on the page: ${missing}; \`lint\` prints wide-wc-pan: ${J(wc.coverage).includes("wide-wc-pan")}`, expected: '"The reasons:" lists each' };
});

check("L32", () => {
  inputs++;
  const m = [...A.compile(doc("examples/museum.arch"), { annotate: true }).svg.matchAll(/data-arch-id="([^"]+)" data-arch-kind="column"/g)].map((x) => x[1]);
  const n = readdirSync(join(ROOT, "examples")).filter((f) => f.endsWith(".arch")).length;
  const base = doc("test/iso-byte-identity.test.ts").match(/toBe\((\d\d)\)|toHaveLength\((\d\d)\)/);
  return { mismatch: new Set(m).size !== 11 || n !== 30, actual: `museum.arch draws ${new Set(m).size} columns; ${n} shipped examples (${base?.[0]} in the test)`, expected: "eleven; thirty" };
});

check("L33", () => {
  const P = plan('datum level 0\nlevel 0 { room at (0,0) size 1000x1000 }\nlevel 1 { room at (0,0) size 1000x1000 }');
  const fix = A.ERROR_CATALOG.E_LEVEL_MIX.fix;
  return { mismatch: errs(P).length === 0 && !fix.includes("datum"), actual: "`datum level` at plan level beside `level` blocks: no error", expected: `in the closed list: "${fix.slice(fix.indexOf("Only"), fix.indexOf("Only") + 190)}…"` };
});

check("L34", () => {
  const m = has(lint("room at (0,0) size 600x6000 uses hall", { profile: "uk-residential-advisory" }), "W_ROOM_TOO_NARROW");
  const c = A.ERROR_CATALOG.W_ROOM_TOO_NARROW.cause;
  return { mismatch: /900 mm/.test(m?.message ?? "") && !/hall[^;)]*900[^;)]*`uk`/.test(c), actual: `"${m?.message}"`, expected: `the entry's list of figures names it: "${c.match(/a bedroom 1800[^.;)]*/)?.[0]}"` };
});

check("L35", (control) => {
  const r = lint('room id=r at (0,0) size 3000x3000 label "Family Laundry"\nwalls from rooms exterior 200 partition 100\ndoor on r.bottom at center width 900');
  control('"Laundry" alone is quiet', lint('room id=r at (0,0) size 3000x3000 label "Laundry"\nwalls from rooms exterior 200 partition 100\ndoor on r.bottom at center width 900').length === 0);
  return { mismatch: Boolean(has(r, "W_HABITABLE_NO_WINDOW")), actual: J(r.map((d) => d.code)), expected: '[]: "that alias yields to any other kind the label names, except dining"' };
});

check("L36", () => {
  const src = doc("src/stages.ts");
  const map = [...src.slice(src.indexOf("export const ELEMENT_KIND_STAGES")).split("});")[0].matchAll(/(\w+): "(\w+)"/g)].map((m) => [m[1], m[2]]);
  const table = doc("docs/language-reference.md").split("The stage of each element kind")[1].split("Inside a stage")[0];
  const row = (st) => table.split("\n").find((l) => l.startsWith(`| \`${st}\``)).split("|")[3];
  const miss = map.filter(([k, st]) => !row(st).includes(`\`${k}\``));
  const held = (b) => A.stageDiagnostics ? "" : JSON.parse(cli(["validate", file("st.arch", b), "--stage", "walls", "--json"]).out).at_stage;
  held("room id=a at (0,0) size 4000x3000");
  return { mismatch: miss.length > 0, actual: `not in the table: ${miss.map(([k, st]) => `${k} (${st})`).join(", ")}`, expected: "every kind: \"The stage of each element kind is fixed by the compiler\"" };
});

check("L37", (control) => {
  const f = file("h.arch", "room id=a at (0,0) size 4000x3000\nwalls from rooms exterior 200 partition 100");
  const v = (c) => "source_hash" in JSON.parse(cli([...c.split(" "), f, "--json"]).out);
  const without = ["validate", "lint", "describe", "compile", "takeoff"].filter((c) => !v(c));
  control("fix, repair, finish and fmt print it", ["fix", "repair", "finish", "fmt"].every((c) => v(c)));
  return { mismatch: without.length > 0, actual: `no source_hash from: ${without}`, expected: '"the hash is the `source_hash` of a `--json` run"' };
});

check("L38", () => {
  const files = readdirSync(join(ROOT, "examples")).filter((f) => f.endsWith(".arch") && f !== "imports.arch");
  let n = 0;
  const hit = {};
  for (const f of files) {
    const s = doc(`examples/${f}`);
    for (const [, name, v] of s.matchAll(/^ {0,2}let (\w+) = (-?[\d.]+)\s*(?:#.*)?$/gm)) {
      n++;
      inputs++;
      const r = JSON.stringify(A.impact(s, A.impact ? s.replace(new RegExp(`^( {0,2}let ${name} = )-?[\\d.]+`, "m"), (_, a) => a + (+v + 100)) : s));
      if (/no recorded dependency|unexplained":(true|\[[^\]])/.test(r)) hit[f] = (hit[f] ?? 0) + 1;
    }
  }
  const cliRow = cli(["impact", join(ROOT, "examples/two-storey.arch"), "--set", "W=8100"]).out.match(/.*\n.*no recorded dependency.*/)?.[0].trim().replace(/\s+/g, " ");
  return { mismatch: /no recorded/.test(cliRow ?? ""), actual: `${n} plain-number lets, \`unexplained\` by file ${J(hit)}; two-storey.arch W=8100: "${cliRow}"`, expected: '"6 of the 26 single-number overrides … all in `townhouse.arch`"' };
});

check("L39", (control) => {
  const a = "room id=a at (0,0) size 4000x3000\n";
  const lock = (x, y, id) => (inputs++, A.impact(plan(a + x), plan(a + y), { lock: [id] }).lock);
  const r = lock("room id=b at (4000,0) size 3000x3000", "room id=b right-of a size 3000x3000", "b");
  control("the room really moved by 1 mm trips it", lock("room id=b at (4000,0) size 3000x3000", "room id=b at (4001,0) size 3000x3000", "b").ok === false);
  return { mismatch: r.ok === true, actual: `room b, \`at (4000,0)\` to \`right-of a\`: lock.ok ${r.ok}`, expected: 'not ok: "changed its placement rule"' };
});

check("L40", (control) => {
  const P = (k) => `room id=r at (0,0) size 6000x6000 uses office\nfurniture ${k} at (2000,3000) size 2400x600\nfurniture stool at (2300,3650) size 400x400 rotate 180`;
  const c = (k) => lint(P(k)).map((d) => d.code).filter((x) => /SEAT_DRAWN|FIXTURE_FLOATING/.test(x));
  control("the remedy is offered for a bar counter that warns", J(c("bar_counter")) === '["W_SEAT_DRAWN_TWICE"]');
  return { mismatch: c("counter").includes("W_FIXTURE_FLOATING"), actual: `bar_counter ${J(c("bar_counter"))}, counter ${J(c("counter"))}`, expected: "no warning once the fix is followed" };
});

check("L41", (control) => {
  const f = file("gate.arch", `${BOX(5000, 4000)}room id=a at (0,0) size 5000x4000 label "Bathroom" uses bath\ndoor on s at 2500 width 900\nfurniture wc at (500,150) size 400x700`);
  const go = (o) => {
    writeFileSync(join(tmp, "brief.json"), J(o));
    const r = cli(["validate", f, "--intent", "brief.json", "--json"]);
    return [r.code, ...(JSON.parse(r.out).intent?.violations ?? []).filter((v) => v.gate).map((v) => v.code)];
  };
  const size = go({ roomDimensions: [{ room: "a", widthMm: { min: 9000, source: "nine metres" } }] });
  const fix = go({ roomsInclude: [{ concept: "bathroom", fixtures: [{ category: "wc", min: 2 }] }] });
  const help = cli(["validate", "--help"]).out.replace(/\s+/g, " ").match(/a failing gating assertion \(([^)]*)\)/)?.[1];
  control("a brief the plan meets exits 0", go({ rooms: 1 })[0] === 0);
  return { mismatch: [size, fix].some((x) => x[0] === 2 && x.length > 1), actual: `a room size: ${J(size)}; a fixture count: ${J(fix)}`, expected: `\`--help\` lists only "${help}"` };
});

check("L42", () => {
  // steps = how much less loop padding fits before E_STEP_LIMIT than in a blank plan (single storey)
  const pad = (s, n) => s.replace("{", `{\n for qa in 0..${Math.floor(n / 1000)} { for qb in 0..1000 { } }\n for qc in 0..${n % 1000} { }\n`);
  const fits = (s, n) => (inputs++, !A.compile(pad(s, n), { noCache: true }).diagnostics.some((d) => d.code === "E_STEP_LIMIT"));
  const room = (s) => { let lo = 0, hi = 5000000; while (hi - lo > 50) { const m = (lo + hi) >> 1; fits(s, m) ? (lo = m) : (hi = m); } return lo; };
  const blank = room(plan("room at (0,0) size 1000x1000"));
  const used = Math.round(((blank - room(doc("examples/courtyard-family.arch"))) * 5000000) / blank);
  const para = doc("docs/language-reference.md").match(/The largest shipped\s+example spends under ([\d,]+) steps/)?.[1];
  return { mismatch: used > Number(para?.replace(",", "")), actual: `examples/courtyard-family.arch spends about ${used} steps`, expected: `the largest shipped example spends under ${para}` };
});

const wrong = rows.filter((r) => r.mismatch).length;
console.log(`\n${rows.length} checks, ${inputs} inputs run: ${wrong} mismatches; ${controls} controls, ${brokenControls} broken`);
process.exitCode = brokenControls ? 1 : 0;
