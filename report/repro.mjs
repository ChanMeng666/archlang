// Compact reproductions of the observations in REPORT.md. Run from the repository root.
// The batch probe is opt-in. Its temporary output is confined to a unique report/ subdirectory.
import { readFileSync, mkdtempSync, mkdirSync, readdirSync, unlinkSync, rmdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { compile, describe, resolvePlan, lint, makeVirtualWorld, validateIntent, planToJson } from "../dist/index.js";
const read = (f) => readFileSync(f, "utf8");
function cli(...args) {
  const r = spawnSync(process.execPath, ["dist/cli.js", ...args], { encoding: "utf8", timeout: 15000 });
  if (r.error) throw r.error;
  return { exit: r.status, err: r.stderr.trim(), out: r.stdout.trim() };
}
function batch() {
  const temp = mkdtempSync("report/audit-");
  const dir = temp + "/drawings.dxf";
  mkdirSync(dir);
  try {
    for (const args of [[], ["-f", "dxf"]]) {
      const r = cli("batch", "examples/one-room.arch", "-o", dir, "--json", ...args);
      const files = readdirSync(dir);
      console.log("batch", r.exit, files, JSON.parse(r.out).results[0].format);
      for (const f of files) unlinkSync(dir + "/" + f);
    }
  } finally {
    for (const f of readdirSync(dir)) unlinkSync(dir + "/" + f);
    rmdirSync(dir);
    rmdirSync(temp);
  }
}
if (process.argv.includes("--batch")) batch();
const show = (k, v) => console.log(k, JSON.stringify(v));
const cases = {
  grid() {
    for (const x of [651.299, 651.3, 651.301, -651.3]) {
      const s = `plan "X" {grid 100.2 room at (${x},0) size 3006x3006}`;
      const d = describe(s);
      show(x, [d.rooms[0].bbox.x, d.diagnostics]);
      if (x === 651.3) show("Plan JSON x", planToJson(s).json.rooms[0].x);
    }
  },
  instance() {
    const d = describe(`plan "X" {
      component c() {
        wall id=w exterior thickness 200 { (0,0) (4000,0) }
        window id=v on w at 1000 width 900
        opening id=o on w at 3000 width 900
      }
      place c() as a at (0,0)
    }`);
    show("summary", [d.windows, d.openings, d.diagnostics]);
    show(
      "freedom",
      d.freedom.elements.filter((e) => ["window", "opening"].includes(e.kind)),
    );
  },
  levels() {
    for (const body of ["room at (0,0) size 3000x4000", 'level 2 "Upper" {room at (0,0) size 3000x4000}']) {
      const s = `plan "X" {${body}}`,
        d = describe(s);
      show("levels", [
        d.levels?.map((l) => l.level) ?? null,
        d.totals.floor_area_all_levels_m2 ?? null,
        compile(s).pages?.length ?? null,
      ]);
    }
  },
  fragments() {
    const lines = read("docs/language-reference.md").split("\n");
    for (const n of [2230, 2288, 3068]) {
      const fragment = lines.slice(n, lines.indexOf("```", n)).join("\n");
      const fixed =
        n === 2230
          ? "room at (0,0) size 6000x4000\n" + fragment
          : n === 2288
            ? fragment.replace("swing inward", "swing in")
            : fragment.split("\n");
      for (const body of [fragment, ...[fixed].flat()]) {
        const s = `plan "X" {\n${body}\n}`;
        const d = describe(s, { facts: ["stairs"] });
        show(n, [compile(s).diagnostics.map((w) => [w.code, w.message]), d.doors[0]?.sill, d.verticals?.[0]?.rail]);
      }
    }
  },
  catalog() {
    for (const [example, revised] of [
      [
        "site { street north\n boundary (0,0) (10000,0) }",
        "site { street north\n boundary (0,0) (10000,0) (20000,0) }",
      ],
      ["strip right at (0,0) gap 100 { room size }", "strip right at (0,0) gap 100 { room size 1000 }"],
      ["let f(n) = f(n + 1)", "let f(n) = f(n + 1)\nlet z = f(0)"],
      ["component r(n) { r(n) }", "component r(n) { r(n) }\nr(1)"],
    ])
      for (const b of [example, revised])
        show(
          b,
          compile(`plan "X" {\n${b}\n}`).diagnostics.map((w) => w.code),
        );
  },
  preview() {
    show("preview", cli("preview", "examples/one-room.arch", "-f", "png", "--json"));
  },
  guide() {
    const plan = read("examples/one-room.arch");
    for (const s of [plan, plan.replace("5000x4000", "4500x4000"), plan.replaceAll("5000", "4500")]) {
      const r = compile(s),
        d = describe(s);
      const labels = Array.from(r.svg.matchAll(/<text [^>]*>(\d+)<\/text>/g), (m) => m[1]).filter(
        (x) => x.length === 4,
      );
      show("one-room", [d.rooms[0].bbox.w, d.bbox_outer.w, labels, r.diagnostics.map((d) => d.code)]);
    }
  },
  gallery() {
    const pages = new Set(
      Array.from(read("docs-site/examples.md").matchAll(/<ArchLive[^>]*page="([^"]+)"/g), (m) => m[1]),
    );
    const files = readdirSync("examples").filter((f) => f.endsWith(".arch"));
    for (const f of files.filter((f) => !pages.has(f.slice(0, -5)))) {
      const d = JSON.parse(cli("describe", "examples/" + f, "--select", "totals", "--json").out);
      show(f, [d.ok, d.totals.rooms, d.totals.floor_area_m2]);
    }
    let validated = 0;
    for (const page of pages) {
      if (files.includes(page + ".arch")) continue;
      const r = cli("validate", "docs-site/.vitepress/dist/examples/" + page + ".arch", "--strict", "--json");
      if (r.exit === 0 && JSON.parse(r.out).diagnostics?.length === 0) validated++;
      else show(page, [r.exit, r.err, JSON.parse(r.out).diagnostics?.map((d) => d.code)]);
    }
    show("live pages and clean additional examples", [pages.size, validated]);
  },
  elevation() {
    const room = "room at (0,0) size 3000x3000";
    for (const body of [
      `height 3000 level 1 {${room}} level 2 {${room}}`,
      `height 3000 level -1 {${room}} level 2 {${room}}`,
      `datum level 0 level -1 height 2350 {${room}} level 0 {${room}}`,
      `datum level 2 level 2 height 3000 {${room}}`,
    ]) {
      const d = describe(`plan "X" {${body}}`);
      show("elevation", [
        d.diagnostics,
        Array.isArray(d.heights),
        d.heights?.elevation,
        d.levels?.map((l) => [l.level, l.heights?.elevation]),
      ]);
    }
  },
  villa() {
    const d = JSON.parse(cli("describe", "examples/hillside-villa.arch", "--level", "2", "--json").out);
    show("villa", [d.totals.rooms, d.totals.floor_area_m2, d.rooms.map((r) => r.id)]);
  },
  zones() {
    for (const s of [
      'plan "Z" {schedule rooms zone west "West" { room id=a at (0,0) size 3000x4000 }}',
      ...["courtyard-house", "transit-hall"].map((name) => read("examples/" + name + ".arch")),
    ]) {
      const plain = s.replace(/zone \w+ "[^"]+" \{([^{}]*)}/g, "$1");
      for (const src of [s, plain]) {
        const c = compile(src);
        show("zone", [
          c.errors,
          c.svg.length,
          (c.svg.match(/>SUBTOTAL</g) || []).length,
          describe(src).totals.floor_area_m2,
        ]);
      }
    }
  },
  mirror() {
    const s = `plan "X" {component c() {furniture sofa_l at (0,0)}
      place c() as a at (0,0)
      place c() as b at (6000,0) mirror x}`;
    const paths = Array.from(compile(s).svg.matchAll(/<path d="(M [^"]+)"/g), (m) => m[1]);
    show(
      "sofa inside corners",
      paths.flatMap((p) => p.match(/L \d+,896 L \d+,1537\.28/g) ?? []),
    );
  },
  areas() {
    const d = describe('plan "X" {room id=a at (0,0) size 3000x4000 room id=b at (1000,0) size 3000x4000}');
    show("areas", [
      d.rooms.map((r) => [r.area_m2, r.net_area_m2]),
      d.totals.floor_area_m2,
      d.totals.net_floor_area_m2,
      d.diagnostics.map((d) => d.code),
    ]);
  },
  roof() {
    const s = 'plan "X" {roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge y pitch 45}';
    const r = resolvePlan(s);
    show("roof", [r.diagnostics, r.ir.elements[0].surfaces.map((f) => f.z)]);
    const d = describe(
      'plan "X" {height 3000 wall id=w exterior thickness 200 { (0,0) (6000,0) } window on w at 4000 width 1500}',
    );
    show("height", [d.heights, d.windows[0]]);
  },
  intent() {
    const lines = read("docs/error-codes.md").split("\n");
    for (const [kind, n] of [
      ["bath", 1494],
      ["store", 1617],
    ]) {
      const brief =
        kind === "bath"
          ? { adjacency: { requiredEdges: { hall: ["bathroom"] }, source: "hall door to bathroom" } }
          : { reachable: true };
      const supplied = lines[n - 1];
      for (const door of ["", supplied, supplied.replace(" width", " at 50% width")]) {
        const s = `plan "X" {
          room id=hall at (0,0) size 3000x4000 label "Hall" uses hall
          room id=${kind} at (3000,0) size 3000x4000 ${kind === "bath" ? 'label "Bathroom" uses bath' : 'label "Store" uses storage'}
          wall id=front exterior thickness 200 { (0,0) (3000,0) }
          door on front at 50% width 900
          wall id=wall_hall_${kind} partition thickness 100 { (3000,0) (3000,4000) }
          ${door}
        }`;
        const c = compile(s);
        show(kind, [
          door,
          c.diagnostics.map((d) => [d.code, d.message]),
          c.errors.length ? null : validateIntent(s, brief).violations.map((d) => d.code),
        ]);
      }
    }
  },
  imports() {
    const world = makeVirtualWorld({
      "@local/name/1.0.0/index.arch": 'plan "L" {component a() {room at (0,0) size 3000x3000}}',
    });
    for (const spec of ["???", "@bad", "@scope/name:1.0.0", "@local/name:1.0.0"]) {
      const s = 'plan "X" {import "' + spec + '" : a\n}';
      const r = compile(s, { world });
      show(
        spec,
        r.diagnostics.filter((d) => d.severity === "error").map((d) => [d.code, d.message]),
      );
    }
    const corrected = 'plan "X" {\nimport "@local/name:1.0.0" : a\na()\n}';
    show("import and call", [compile(corrected, { world }).diagnostics, describe(corrected, { world }).totals.rooms]);
  },
  diagnostics() {
    const s = 'plan "屋🏠" {room id=r at (0,0) size 4000x4000}';
    const pick = (ds) => ds.find((d) => d.code === "W_NO_ENTRANCE");
    show("JS", pick(lint(s)));
    const r = spawnSync(process.execPath, ["dist/cli.js", "lint", "-", "--json"], {
      input: s,
      encoding: "utf8",
      timeout: 15000,
    });
    if (r.error) throw r.error;
    show("CLI", pick(JSON.parse(r.stdout).diagnostics));
  },
  angled() {
    const probe = `
      import { registerHooks, isBuiltin } from 'node:module'
      const external=[]
      registerHooks({resolve(spec,ctx,next){
        if(!isBuiltin(spec)&&!spec.startsWith('.')&&!spec.startsWith('file:')&&!spec.startsWith('/')){
          external.push(spec)
          throw Error('External dependency '+spec)
        }
        return next(spec,ctx)
      }})
      const {compile}=await import('./dist/index.js')
      const c=compile('plan "X" {wall exterior thickness 200 { (0,0) (3000,0) (4000,2000) }}')
      console.log(JSON.stringify([external,c.diagnostics,c.svg.match(/<path d="(M [^"]+)"/)?.[1]]))
    `;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", probe], { encoding: "utf8", timeout: 15000 });
    if (r.status !== 0) throw r.error || Error(r.stderr);
    show("angled", JSON.parse(r.stdout));
  },
  limits() {
    for (const n of [4999, 5000, 5001, 9999, 10000, 10001]) {
      const s =
        n < 6000
          ? `plan "X" {for i in 0..${n} {column at (i*500,0) size 100x100}}`
          : `plan "X" {let i=0 while i < ${n} { i = i + 1 } room at (0,0) size 1000x1000}`;
      show(
        n,
        compile(s, { noCache: true }).diagnostics.map((d) => d.code),
      );
    }
    for (const [size, long] of [
      ["A4", 297],
      ["A3", 420],
      ["A2", 594],
      ["A1", 841],
      ["A0", 1189],
    ]) {
      const max = Math.floor(33554432 / long);
      for (const n of [max, max + 1]) {
        const s = `plan "X" {paper ${size} scale 1:${n} room at (0,0) size 4000x3000}`;
        show(
          [size, n],
          compile(s).diagnostics.map((d) => d.code),
        );
      }
    }
    for (const n of [499, 500, 501]) {
      const s = 'plan "X" {room at (0,0) size 3000x3000\n' + "grid 50\n".repeat(n + 1) + "}";
      const list = compile(s).diagnostics;
      show(n, [list.length, list.at(-1).code]);
    }
  },
};
const requested = process.argv.slice(2);
if (!requested.length) for (const f of Object.values(cases)) f();
else for (const k of requested) if (k !== "--batch") cases[k]();
