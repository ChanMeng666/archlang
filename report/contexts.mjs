// Additional cases for entries with no Fixed block. Run with node --import tsx.
import * as a from "../dist/index.js";
import { furniture } from "../src/elements/furniture.ts";
const wrap = (s) => 'plan "P" {\n' + s + "\n}";
const codes = (d) => [...new Set(d.map((x) => x.code))];
const out = [];
function check(c, before, after) {
  const x = codes(before),
    y = codes(after);
  const ok = x.includes(c) && !y.includes(c) && !y.some((z) => z.startsWith("E_"));
  if (!ok) process.exitCode = 1;
  out.push(c);
  console.log(
    c,
    ok ? "pass" : "REVIEW",
    x.join(","),
    "->",
    y.join(","),
    "new",
    y.filter((z) => !x.includes(z)).join(","),
  );
}
function test(body, opts = {}) {
  const s = wrap(body);
  const ds = a.compile(s, { noCache: true, ...opts }).diagnostics;
  return ds.some((d) => d.severity === "error") ? ds : [...ds, ...a.lint(s, opts)];
}
const pair = (c, b, f, opts) => check(c, test(b, opts), test(f, opts));
const r = "room id=a at (0,0) size 4000x4000 ";
const w = "wall id=w exterior thickness 200 { (0,0) (4000,0) } ";
const walls = " walls from rooms exterior 200 partition 100 ";
const entry = " door on a.left at center width 900 swing outward ";
const box = r + walls;
const home = box + entry;
const two = r + "room id=b right-of a size 4000x4000 " + walls + entry;
const pass = " opening between a and b at center width 900 ";
const both = two + pass;
const lib = wrap("component p() { " + r + " }");
const add = (c, base, b, f) => pair(c, base + b, base + f);
pair("E_CALL_DEPTH", "let f(x) = f(x+1) let a=f(2) " + r, "let f(x) = if x > 0 { f(x-1) } else { 0 } let a=f(2) " + r);
pair("E_RECURSION", "component p(n) { p(n) } p(1)", "component p(n) { if n > 0 { p(n-1) } else { " + r + " } } p(1)");
pair("E_DOTTED_DECL", r.replace("id=a", "id=b.a"), r);
for (const k of ["door", "window", "opening"])
  add("W_" + k.toUpperCase() + "_OFF_WALL", w, k + " at (2000,500) width 900", k + " at (2000,0) width 900");
add("E_FURN_FLUSH", home, "furniture wc in a centered flush", "furniture wc in a centered");
add("E_ATTACH_POS_RANGE", w, "door on w at 150% width 900", "door on w at center width 900");
check("E_UNKNOWN_PROFILE", a.lint(wrap(home), { profile: "uk-residental-advisory" }), a.lint(wrap(home)));
check(
  "E_RULESET_VALUE",
  a.lint(wrap(home), { ruleset: { doorwayLandingMm: NaN } }),
  a.lint(wrap(home), { ruleset: { doorwayLandingMm: 800 } }),
);
add("W_DIAGNOSTIC_LIMIT", r, 'accTitle "a" '.repeat(601), 'accTitle "a"');
add("W_DIM_INSIDE", home, "dim (0,4000)->(4000,4000) offset -500", "dim (4000,4000)->(0,4000) offset -500");
const large = r.replace("4000x4000", "20000x10000");
pair("W_SCALE_OVERFLOW", "paper A4 scale 1:50 " + large, "paper A4 scale 1:200 " + large);
const outer = "wall exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close } ";
add(
  "W_ROOM_NOT_ENCLOSED",
  outer + r + "uses bath " + "room id=b right-of a size 4000x4000 ",
  "wall partition thickness 100 { (4000,0) (4000,2000) }",
  "wall partition thickness 100 { (4000,0) (4000,4000) }",
);
add(
  "W_ROOM_NOT_EQUATOR_FACING",
  "site { street north } " + r + "uses living " + walls + entry,
  "window on a.top width 1200",
  "window on a.bottom width 1200",
);
pair("W_NO_ENTRANCE", box, home);
const pocket =
  two.replace("walls from", "room id=c right-of b size 4000x4000 walls from") +
  " opening between b and c at center width 900 ";
pair("W_ROOM_UNREACHABLE", pocket, pocket + pass);
const three =
  r +
  "uses hall room id=b right-of a size 4000x4000 uses bedroom room id=c below b size 4000x4000 uses bath " +
  walls +
  entry +
  pass +
  " opening between b and c at center width 900 ";
pair("W_BATH_VIA_BEDROOM", three, three.replace("below b", "below a").replace("between b and c", "between a and c"));
add(
  "W_FURNITURE_WALL_COLLISION",
  home,
  "furniture sofa at (800,3300) size 1800x800",
  "furniture sofa at (800,3100) size 1800x800",
);
add(
  "W_FIXTURE_WRONG_ROOM",
  both,
  "furniture wc at (1000,100) size 400x700 in b",
  "furniture wc at (1000,100) size 400x700 in a",
);
add(
  "W_FIXTURE_BACK_TO_ROOM",
  home,
  "furniture wc at (1500,3200) size 400x700",
  "furniture wc at (1500,3200) size 400x700 rotate 180",
);
const block = "furniture sofa at (4150,1500) size 1200x1000";
add("W_DOORWAY_BLOCKED", both, block, block.replace("1500", "2900"));
add(
  "W_ROOM_NO_CLEAR_PATH",
  both,
  "furniture cabinet at (4200,0) size 1000x4000",
  "furniture shower at (6900,100) size 1000x1000",
);
pair("W_PATH_TOO_NARROW", two + pass.replace("900", "600"), both);
const swing = two + "door between a and b at center width 900 swing into b ";
add(
  "W_SWING_OBSTRUCTED",
  swing,
  "hinge left furniture cabinet at (4650,1590) size 200x200",
  "hinge right furniture cabinet at (4650,1590) size 200x200",
);
const around =
  "room id=a at (0,0) size 2000x9000 room id=b right-of a size 2000x9000 " +
  walls +
  "door on a.top at 1450 from start width 800 swing outward opening between a and b at 8000 from start width 900 ";
pair("W_CIRCUITOUS_PATH", around, around + pass, { ruleset: { maxDetourRatio: 2 } });
const pts = "component p() { marker (0,0) } place p() as q at (500,0)";
const marker = {
  kind: "marker",
  keyword: "marker",
  parse(ctx) {
    ctx.eatKeyword("marker");
    return { kind: "marker", at: ctx.parsePoint() };
  },
  idPrefix: () => "marker",
  resolve: (n, ctx) => ({ kind: n.kind, id: ctx.id, at: ctx.evalPt(n.at) }),
  bounds: (e) => [e.at],
  render: () => [],
  drawCost: () => 1,
};
const plugin = (s, p) => a.compile(wrap(s), { plugins: [a.registerElement(p)], noCache: true }).diagnostics;
check(
  "E_INSTANCE_NO_TRANSFORM",
  plugin(pts, marker),
  plugin(pts, { ...marker, transform: (e, t) => ({ ...e, id: t.id, at: t.point(e.at) }) }),
);
const furn = "furniture bed at (0,0) size 1800x2000";
check(
  "E_PLUGIN_SHAPE",
  plugin(furn, { ...furniture, resolve: (n, ctx) => ({ kind: n.kind, id: ctx.id, span: n.span }) }),
  plugin(furn, { ...furniture }),
);
const letSrc = wrap("let x = 4000 " + r.replace("4000x4000", "x x 4000"));
const set = (name) => {
  const o = a.applyLetOverride(letSrc, name, "4100");
  return o.ok ? a.compile(o.source).diagnostics : o.diagnostics;
};
check("E_SET_OVERRIDE", set("missing"), set("x"));
const json = (s) => a.planToJson(wrap(s)).diagnostics;
check("E_JSON_DERIVED_IN_INSTANCE", json(a.ERROR_CATALOG.E_JSON_DERIVED_IN_INSTANCE.example), json(box));
const lock = (b, f, id) => {
  const m = a.impact(wrap(b), wrap(f), { lock: [id] });
  return [...(m.lock?.violations ?? []), ...(m.lock?.refused ?? [])];
};
check("E_LOCKED_ELEMENT_CHANGED", lock(r, r.replace("4000x", "4100x"), "a"), lock(r, r, "a"));
const auto = r.replace("id=a ", "");
check("E_LOCK_UNNAMED", lock(auto, auto, "room_1"), lock(r, r, "a"));
function mod(src, library = lib) {
  return a.compile(wrap(src), { world: a.makeVirtualWorld({ "lib.arch": library }), noCache: true }).diagnostics;
}
const use = 'import "lib.arch": p p()';
check("E_IMPORT_NOT_FOUND", mod(use.replace("lib.", "bad.")), mod(use));
check("E_IMPORT_NOT_EXPORTED", mod(use.replace(": p", ": z")), mod(use));
check("E_IMPORT_PARSE", mod(use, 'plan "L" { room }'), mod(use));
check("E_IMPORT_CYCLE", mod(use, wrap('import "lib.arch": p')), mod(use));
check("E_IMPORT_CONFLICT", mod("component p() {} " + use), mod('component p() {} import "lib.arch": p as q q()'));
check("W_IMPORT_EMPTY_FILE", mod('import "lib.arch" as l l()'), mod(use));
const floor = { id: "g", level: 0, walls: [{ id: "w", start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, thickness: 10 }] };
function foreign(floors) {
  const o = a.openPlan3dToArch({ id: "p", floors });
  return [...o.diagnostics, ...(o.source ? a.compile(o.source).diagnostics : [])];
}
check("E_IMPORT_FORMAT", foreign([{ ...floor, walls: 3 }]), foreign([floor]));
const many = Array.from({ length: 201 }, (_, level) => ({ ...floor, level, id: "f" + level }));
check("E_IMPORT_LIMIT", foreign(many), [...foreign(many.slice(0, 100)), ...foreign(many.slice(100))]);
check(
  "W_IMPORT_DROPPED",
  foreign([{ ...floor, textAnnotations: [{ id: "note", text: "X", x: 0, y: 0 }] }]),
  foreign([floor]),
);
const min = (min) => ({ min, source: "brief" });
const have = (concept, extra) => ({ roomsInclude: [{ concept, ...extra }] });
const ha = r + "uses hall ";
const hb = ha + "room id=b right-of a size 4000x4000 uses bath " + walls + entry;
function brief(name, b, f, intent, fixed = intent) {
  const run = (s, i) => [...a.compile(wrap(s)).diagnostics, ...a.validateIntent(wrap(s), i).violations];
  check("E_INTENT_" + name, run(b, intent), run(f, fixed));
}
brief("NO_DOOR", box, home, { reachable: true });
brief("UNREACHABLE", hb, hb + pass, { reachable: true });
brief("NOT_ADJACENT", hb, hb + pass, { adjacency: { requiredEdges: { hall: ["bathroom"] }, source: "hall to bath" } });
brief(
  "FIXTURE_COUNT",
  hb,
  hb + "furniture wc in b anchor top flush",
  have("bathroom", { fixtures: [{ category: "wc", min: 1 }] }),
);
brief("GROSS_AREA", box, box.replace("4000x", "5000x"), { grossInternalAreaM2: min(16) });
brief("TOTAL_AREA", r, r.replace("4000x", "5000x"), { totalAreaM2: min(17) });
brief("ROOM_COUNT", r, both, { rooms: 2 });
brief("ROOM_DIMENSION", r, r.replace("4000x", "5000x"), { roomDimensions: [{ room: "a", widthMm: min(4500) }] });
brief("UNMEASURED", r, box, { roomDimensions: [{ room: "a", clearSpanMm: min(3500) }] });
brief("ROOM_MISSING", ha, hb, have("bathroom", {}));
const living = r + "uses living ";
brief("ROOM_AREA", living, living.replace("4000x", "5000x"), have("living-room", { areaM2: min(17) }));
const light = living + walls + "window on a.bottom width 1200";
brief("NO_WINDOW", living + walls, light, have("living-room", { windows: { min: 1 } }));
brief(
  "NO_SITE",
  light,
  "site { street south } " + light,
  have("living-room", { windows: { min: 1, facing: "equator_side" } }),
);
const infeasible = (max) => ({ ...have("living-room", { areaM2: min(15) }), totalAreaM2: { max, source: "brief" } });
brief("INFEASIBLE", living, living, infeasible(12), infeasible(17));
console.log(
  "Checked",
  out.length,
  "remaining",
  a.ERROR_CODES.filter((k) => !a.ERROR_CATALOG[k].fixed && !out.includes(k)),
);
