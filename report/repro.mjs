/** Minimal inputs for REPORT.md. Run all or pass one id, e.g. node report/repro.mjs H01. */
import { compile, describe, planToJson, planJsonToArch, makeVirtualWorld } from "../dist/index.js";
const cases = {
  H01: {
    root: `plan "p" {
  let g(n) = 1000
  let f(n) = if n == 0 { 2000 } else { g(0) }
  component c(t) {
    if t { let g = f }
    room at (0,0) size f(1) x 1000
  }
  place c(false) as a at (0,0)
  place c(true) as b at (6000,0) mirror x
}`,
  },
  H02: {
    root: 'plan "p" { import "m.arch": c place c() as p at (0,0) }',
    module: `plan "m" {
  let W = 1000
  component c() { room at (0,0) size W x 1000 }
  if false { let a = 0 } else { c() }
}`,
  },
  H03: {
    root: `plan "p" {
  import "m.arch" as wing
  place wing() as w at (0,0)
  room id=r at (2000,0) size 1000x1000
}`,
    module: 'plan "m" { let W = 1000 }',
  },
  H04: {
    root: `plan "p" {
  component c() { room id=r at (0,0) size 1000x1000 }
  component w() { place c() as q at (100,0) }
  place w() as p at (0,0) rotate 90
}`,
  },
  H05: {
    root: `plan "p" {
  component c() { room id=r at (0,0) size 1000x1000 }
  place c() as a at (2000,0)
  zone a { room id=b at (0,0) size 1000x1000 }
}`,
  },
  H06: {
    root: 'plan "p" { import "m.arch": c as a.b place a.b() as w at (0,0) }',
    module: 'plan "m" { component c() { room at (0,0) size 1000x1000 } }',
  },
  H07: {
    root: `plan "p" {
  component c(w,w) { room at (0,0) size w x 1000 }
  place c(1000,2000) as a at (0,0)
}`,
  },
  H08: {
    root: 'plan "p" { for Width in [2000] { room at (0,0) size Widt(1) x 1000 } }',
  },
  H09: {
    root: 'plan "p" { import "m.arch": * room at (0,0) size 1000x1000 }',
    module: 'plan "m" { let W = 1000 import "missing.arch": * }',
  },
  H10: {
    root: 'plan "p" { import "m.arch": c let f() = missing place c() as a at (0,0) }',
    module: 'plan "m" { component c() { room at (0,0) size f() x 1000 } }',
  },
  H11: {
    root: 'plan "p" { import "m.arch": c place c() as a at (33553433,0) }',
    module: 'plan "m" { component c() { room id=r at (0,0) size 1000x1000 } }',
  },
};

function run(id, { root, module: mod }) {
  const opts = { noCache: true, world: makeVirtualWorld(mod ? { "m.arch": mod } : {}) };
  const diagnostics = compile(root, opts).diagnostics;
  const d = describe(root, opts);
  const widths = (s) => describe(s, opts).rooms.map((r) => [r.id, r.bbox.w]);
  const codes = (s) => compile(s, opts).diagnostics.map((x) => x.code);
  const read = (d, source) => source.slice(d.span.start, d.span.end);
  const out = { diagnostics };
  switch (id) {
    case "H01":
      out.both = widths(root);
      out.alone = widths(root.replace(/ {2}place c\(true\).*\n/, ""));
      out.renamed = widths(root.replace("let g = f", "let alias = f"));
      break;
    case "H02":
      out.moduleAlone = codes(mod);
      out.importerBindsW = codes(root.replace('import "m.arch": c', 'let W = 1000 import "m.arch": c'));
      break;
    case "H03":
      out.rooms = d.rooms.map((r) => r.id);
      out.letAndLevel = compile(root, {
        world: makeVirtualWorld({ "m.arch": 'plan "m" { let W = 1000 level 1 { room at (0,0) size W x 1000 } }' }),
      }).diagnostics.map((x) => x.code);
      break;
    case "H04":
      out.instances = d.instances;
      out.rooms = d.rooms.map((r) => r.id);
      out.withDirectRoom = describe(
        root.replace("at (100,0) }", "at (100,0) room at (2000,0) size 1000x1000 }"),
      ).instances?.map((x) => x.name);
      break;
    case "H05": {
      const doc = planToJson(root);
      const emitted = doc.json ? planJsonToArch(doc.json) : undefined;
      out.exportDiagnostics = doc.diagnostics;
      out.dropped = doc.dropped ?? null;
      out.emitDiagnostics = emitted?.diagnostics;
      out.before = d.zones;
      out.after = emitted?.source ? describe(emitted.source).zones : null;
      break;
    }
    case "H06":
      out.instances = d.instances;
      out.componentParam = codes(
        'plan "p" { component c(a.b) { room at (0,0) size a.b x 1000 } place c(1000) as w at (0,0) }',
      );
      out.functionParam = codes('plan "p" { let f(a.b) = a.b room at (0,0) size f(1000) x 1000 }');
      break;
    case "H07":
      out.widths = widths(root);
      out.letControl = codes(root.replace("c(w,w) {", "c(w,v) { let w = v"));
      out.functionParam = widths('plan "p" { let f(w,w) = w room at (0,0) size f(1000,2000) x 1000 }');
      break;
    case "H08":
      out.after = compile(root.replace("Widt(1)", "Width(1)")).diagnostics;
      out.numeric = widths(root.replace("Widt(1)", "Width"));
      break;
    case "H09":
    case "H10":
      if (diagnostics[0]?.span) {
        out.rootText = read(diagnostics[0], root);
        out.moduleText = read(diagnostics[0], mod);
      }
      break;
    case "H11":
      out.atLimit = codes(root.replace("33553433", "33553432"));
      break;
  }
  return out;
}
const id = process.argv[2];
if (id && !Object.hasOwn(cases, id)) throw new Error("Use H01 through H11");
for (const [key, input] of Object.entries(cases)) {
  if (id && key !== id) continue;
  console.log(key, JSON.stringify(run(key, input)));
}
