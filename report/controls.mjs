import assert from "node:assert/strict";
import * as core from "../dist/index.js";
import { withServer, document, fixture, apply, describeRange } from "./wire.mjs";

const results = { local: 0, imports: 0, versions: 0, quickfix: 0, oldFixes: 0 };
const calls = [
  ["rom at (0,0) size 3000x3000", "E_PARSE", "rom"],
  ['room at (0,0) size 3000x3000 label "Powder"', "W_ALIAS_MATCH", "room"],
  ["wall id=w exterior thickness 200 { (0,0) (6000,0) } door at (3000,1500) width 900", "W_DOOR_OFF_WALL", "door"],
];
await withServer(async ({ open, close, ask, change, diagnostics }) => {
  // Two open documents define distinct homonyms. Keep both open when testing the importer.
  const a = fixture("lib");
  const b = document('plan "中😀" {\r\n\tcomponent c() { room at (0,0) size 4000x3000 }\n c() }', "file:///b.arch");
  const c = document(a.getText().replace(" } }", " } c() }"), a.uri);
  await open(c);
  await open(b);
  for (const doc of [c, b]) {
    const text = doc.getText(),
      position = doc.positionAt(text.lastIndexOf("c()"));
    const def = await ask(doc, "definition", { position });
    const start = text.indexOf("c()");
    assert.equal(def.uri, doc.uri);
    assert.deepEqual(describeRange(doc, def.range), [start, start + 1]);
    const edit = await ask(doc, "rename", { position, newName: "newName" });
    assert.deepEqual(Object.keys(edit.changes), [doc.uri]);
    const t = apply(doc, edit.changes[doc.uri]);
    assert.equal(t, text.replaceAll("c()", "newName()"));
    assert.equal(core.compile(t).svg, core.compile(text).svg);
    assert.deepEqual(core.describe(t), core.describe(text));
    results.local++;
  }
  await close(c);
  await open(a);
  const main = fixture("main");
  const world = core.makeVirtualWorld({ "lib.arch": a.getText() });
  for (const text of [
    main.getText(),
    'plan "P" { import "lib.arch": c place c() as part at (0,0) }',
    'plan "P" { import "lib.arch" as part place part() as x at (0,0) }',
  ]) {
    const doc = document(text, main.uri);
    assert.deepEqual(core.compile(text, { world }).errors, []);
    await open(doc);
    const position = doc.positionAt(
      text.lastIndexOf("(", text.indexOf(" at (") < 0 ? text.length : text.indexOf(" at (")) - 1,
    );
    const target = await ask(doc, "definition", { position });
    console.log("import", doc.getText().slice(doc.offsetAt(position) - 3, doc.offsetAt(position) + 3), target);
    if (target === null) results.imports++;
    await close(doc);
  }
  await close(a);
  await close(b);
  for (const sep of ["\n", "\r", "\r\n", "mixed"]) {
    const head = 'plan "中😀" {' + (sep === "mixed" ? "\r\n" : sep) + "\t";
    const tail = (sep === "mixed" ? "\n" : sep) + "}";
    const uri = "file:///edit.arch";
    let text = head + tail;
    let doc = document(text, uri),
      version = 1;
    await open(doc);
    const modify = async (edits) => {
      const next = apply(doc, edits);
      await change(
        uri,
        ++version,
        edits
          .toSorted((a, b) => doc.offsetAt(b.range.start) - doc.offsetAt(a.range.start))
          .map((e) => ({ range: e.range, text: e.newText })),
      );
      text = next;
      doc = document(text, uri);
      results.versions++;
    };
    for (const [body, code, token] of calls) {
      await modify([
        {
          range: { start: doc.positionAt(head.length), end: doc.positionAt(text.length - tail.length) },
          newText: body,
        },
      ]);
      const p = doc.positionAt(text.indexOf(token));
      const request = { range: { start: p, end: p }, context: { only: ["quickfix"], triggerKind: 1, diagnostics: [] } };
      const actions = await ask(doc, "codeAction", request);
      const marker = diagnostics.get(uri).find((d) => d.code === code);
      assert(marker, code);
      assert.deepEqual(marker.range.start, p);
      assert.equal(actions.length, 1);
      const [action] = actions;
      assert.equal(action.diagnostics[0].code, code);
      assert.deepEqual(action.diagnostics[0].range, marker.range);
      assert.equal(action.isPreferred, true);
      const edits = action.edit.changes[uri];
      assert(text.startsWith(head));
      await modify(edits);
      assert(text.startsWith(head) && text.endsWith(tail));
      assert.deepEqual(core.compile(text).errors, []);
      assert(![...core.compile(text).diagnostics, ...core.lint(text)].some((d) => d.code === code));
      results.quickfix++;
      request.context.diagnostics = [marker];
      const stale = await ask(doc, "codeAction", request);
      results.oldFixes += stale.filter((a) => a.diagnostics.some((m) => m.code === code)).length;
    }
    await close(doc);
  }
});
console.log(results);
