import * as core from "../dist/index.js";
import { withServer, fixture, document, apply, describeRange } from "./wire.mjs";
const errors = (s) =>
  core
    .compile(s)
    .diagnostics.filter((x) => x.severity === "error")
    .map((x) => x.code);
const run = process.argv[2];

await withServer(async ({ ask, open, close, diagnostics }) => {
  for (const [id, key, control] of [
    ["datum", "a.right"],
    ["future", "n x", (s) => s.replace("n x", "n x 2000")],
    ["context", "room", (s) => s.replaceAll("furniture", "widthValue")],
    ["scope", "c(3000)", (s) => s.replace("}c(", "} c(")],
    ["emoji", "😀"],
    ["zone", "zone"],
    ["strip", "strip"],
  ]) {
    if (run && run !== id) continue;
    const original = fixture(id);
    const source = original.getText().replaceAll("\r\n", "\n");
    for (const s of control ? [source, control(source)] : [id === "emoji" ? source.replace("\n", "\r\n") : source]) {
      const d = document(s, original.uri),
        i = s.lastIndexOf(key),
        position = d.positionAt(i);
      await open(d);
      const r = { position, errors: errors(s) };
      const items = await ask(d, "completion", { position });
      const range = (at) => ({ start: d.positionAt(i), end: d.positionAt(i + at) });
      if (id === "datum" || id === "future") {
        const def = await ask(d, "definition", { position });
        r.definition = describeRange(d, def?.range);
        r.hover = (await ask(d, "hover", { position }))?.contents.value;
      }
      if (id === "datum") {
        r.label = core.describe(s).furniture[0].label;
        const rename = (at) => ask(d, "rename", { position: d.positionAt(at), newName: "q" });
        r.fromUse = await rename(i).catch((e) => ({ code: e.code, reason: e.message }));
        const edits = (await rename(s.indexOf("a at"))).changes[d.uri];
        r.fromDeclaration = edits.map((e) => describeRange(d, e.range));
        const t = apply(d, edits);
        r.after = { errors: errors(t), label: core.describe(t).furniture[0].label };
      }
      if (id === "future") {
        r.completion = items.find((c) => c.label === "n")?.detail;
        if (!r.errors.length) r.area = core.describe(s).rooms[0].area_m2;
      }
      if (id === "context" || id === "scope") {
        const label = id === "context" ? "wc" : "n";
        const item = items.find((c) => c.label === label);
        r.count = items.length;
        r.hasRoom = items.some((c) => c.label === "room");
        r.chosen = item?.label ?? null;
        r.detail = item?.detail;
        if (item)
          r.after = errors(apply(d, [item.textEdit ?? { range: range(id === "scope" ? 1 : 4), newText: item.label }]));
      }
      if (id === "zone" || id === "strip") {
        r.count = items.length;
        r.offered = items.some((c) => c.label === key);
        r.hover = await ask(d, "hover", { position });
        r.area = core.describe(s).rooms[0].area_m2;
      }
      if (id === "emoji")
        r.published = diagnostics
          .get(d.uri)
          .filter((m) => m.severity === 1)
          .map((m) => [m.range, m.message]);
      console.log(id, JSON.stringify(r));
      await close(d);
    }
  }
});
