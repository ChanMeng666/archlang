import * as core from "../dist/index.js";
import { withServer, fixture, describeRange, apply } from "./wire.mjs";

const log = (id, obj) => console.log(id, JSON.stringify(obj));
const errors = (s, options) =>
  core
    .compile(s, options)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);
const areas = (s) => {
  const d = core.describe(s);
  return (d.levels ?? [d]).flatMap((l) => l.rooms.map((r) => r.area_m2));
};
const run = process.argv[2];
await withServer(async ({ ask, open, close, init, diagnostics }) => {
  for (const [id, key, name] of [
    ["levels", "n x", "v"],
    ["capture", "f(x)", "abs"],
  ]) {
    if (run && run !== id) continue;
    const d = fixture(id);
    await open(d);
    const s = d.getText();
    const position = d.positionAt(s.indexOf(key));
    const def = await ask(d, "definition", { position });
    const edits = (await ask(d, "rename", { position, newName: name })).changes[d.uri];
    const t = apply(d, edits);
    const before = core.compile(s),
      after = core.compile(t);
    log(id, {
      definition: describeRange(d, def?.range),
      edits: edits.map((e) => describeRange(d, e.range)),
      errors: [errors(s), errors(t)],
      areas: [areas(s), areas(t)],
      equalSVG: before.svg === after.svg,
      equalDescribe: JSON.stringify(core.describe(s)) === JSON.stringify(core.describe(t)),
    });
    await close(d);
    if (id === "levels") {
      const manual = s.replace("n x", "v x").replace("n = 4000", "v = 4000");
      log("only caller", {
        errors: errors(manual),
        areas: areas(manual),
        equalSVG: before.svg === core.compile(manual).svg,
        equalDescribe: JSON.stringify(core.describe(s)) === JSON.stringify(core.describe(manual)),
      });
    }
  }
  if (!run || run === "references") {
    const d = fixture("capture");
    await open(d);
    const position = d.positionAt(d.getText().indexOf("f(x)"));
    const result = await ask(d, "references", { position, context: { includeDeclaration: true } }).catch((e) => ({
      code: e.code,
      message: e.message,
    }));
    log("references", { provider: init.capabilities.referencesProvider ?? null, result });
  }
  if (!run || run === "imports") {
    const lib = fixture("lib"),
      d = fixture("main");
    await open(lib);
    await open(d);
    const s = d.getText(),
      position = d.positionAt(s.indexOf("c()"));
    const world = core.makeVirtualWorld({ "lib.arch": lib.getText() });
    const definition = await ask(d, "definition", { position });
    const local = await ask(lib, "definition", { position: lib.positionAt(lib.getText().indexOf("c()")) });
    log("imports", {
      errors: errors(s, { world }),
      definition,
      local: describeRange(lib, local?.range),
      published: diagnostics.get(d.uri)?.map((m) => m.code),
    });
  }
});
