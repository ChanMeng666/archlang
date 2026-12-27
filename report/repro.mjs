// One isolated file per probe. Run "node report/repro.mjs" or give one case name.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import {
  createProtocolConnection,
  StreamMessageReader,
  StreamMessageWriter,
} from "vscode-languageserver-protocol/node.js";
import { TextDocument } from "vscode-languageserver-textdocument";
import * as api from "../dist/index.js";

const cases = new Map();
const probe = (name, text, run) => cases.set(name, { text, run });
const codes = (s) => api.compile(s).diagnostics.map((d) => d.code);
const warnings = (s) => api.lint(s).map((d) => d.code);
const bare = (range) => [range.start.line, range.start.character, range.end.line, range.end.character];
const room = "room id=bay at (0,0) size 3000x3000";
const arc = "wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 2000 cw }";
const plan = (...lines) => ['plan "P" {', ...lines, "}"].join("\n");

probe(
  "use",
  plan('component c() { room id=kitchen at (0,0) size 3000x3000 label "" }', "place c() as west at (0,0)"),
  async ({ s, at, rename, replace }) => {
    const edit = await rename(at("kitchen"), "x_kitchen");
    const read = (t) => ({
      compile: codes(t),
      rooms: api.describe(t).rooms.map((r) => [r.id, r.uses]),
      lint: warnings(t),
    });
    return { edit, before: read(s), after: read(replace(edit)) };
  },
);

probe(
  "arc",
  plan(arc, "wall id=y partition thickness 100 { (0,-1000) (4000,-1000) }", "door sliding at (2000,-400) width 900"),
  async ({ s, actions, replace }) => {
    const a = (await actions("quickfix"))[0];
    return {
      before: codes(s),
      preferred: a.isPreferred,
      edit: a.changes[0].newText,
      after: codes(replace(a.changes)),
      manual: codes(s.replace("at (2000,-400)", "on y at 50%")),
    };
  },
);

probe("project", plan(arc, "window at (1500,-500) width 900"), async ({ actions, replace }) => {
  const a = (await actions("quickfix"))[0];
  const t = replace(a.changes);
  return {
    preferred: a.isPreferred,
    edit: a.changes[0].newText,
    actual: api.resolvePlan(t).ir.elements.at(-1).at,
    expected: { x: 2000 - Math.SQRT2 * 1000, y: -Math.SQRT2 * 1000 },
  };
});

probe(
  "against",
  plan(room, "furniture chair against # bay", " bay.top size 400x400"),
  async ({ s, at, rename, request }) => {
    const pos = at("bay.top");
    const t = s.replace("id=bay", "id=pod").replace("bay.top", "pod.top");
    return {
      before: codes(s),
      definition: bare((await request("definition", pos)).range),
      rename: await rename(pos, "pod"),
      manual: codes(t),
      control: api.rename(s.replace("# bay", "# ---"), s.indexOf("id=bay") + 3, "pod"),
    };
  },
);

probe("edge", plan(room, "furniture chair against bay.top size 400x400"), async ({ s, at, request, replace }) => {
  const pos = at("bay.top", 2);
  const c = (await request("completion", pos)).find((c) => c.label === "bay");
  return { before: codes(s), caret: pos, edit: c.textEdit, after: codes(replace([c.textEdit])) };
});

probe(
  "scope",
  'plan "P" { component c() { room id=lo at (0,0) size 3000x3000 }\n' +
    room +
    "\nfurniture chair in bay centered size 400x400\n}",
  async ({ s, at, request }) => {
    const pos = at("bay centered");
    return {
      before: codes(s),
      offered: (await request("completion", pos)).map((c) => c.label),
      after: codes(s.replace("in bay", "in lo")),
    };
  },
);

probe("loop", plan("let n = 2", "for i in 0..n { column at (i*1000,0) size 200x200 }"), async ({ s, at, request }) => {
  const items = await request("completion", at("..n", 2));
  return {
    before: codes(s),
    variables: items.filter((c) => c.kind === 6).map((c) => c.detail),
    after: codes(s.replace("..n", "..i")),
  };
});

probe(
  "signature",
  plan("let f(a) = a", "if true { let f(x,y) = x+y room at (0,0) size f(1000,2000) x 3000 }"),
  async ({ s, at, request }) => ({
    compile: codes(s),
    width: api.describe(s).rooms[0].bbox.w,
    definition: bare((await request("definition", at("f(1000"))).range),
    help: await request("signatureHelp", at("2000)")),
  }),
);

probe("lint", plan('room at (0,0) size 3000x3000 label "Powder"'), async ({ s, diagnostics, actions }) => {
  const marker = diagnostics.find((d) => d.code === "W_ALIAS_MATCH");
  const fix = api.lint(s).find((d) => d.code === marker.code).fixes[0];
  const t = s.replace('"Powder"', '"Powder" uses wc');
  return {
    marker: marker.code,
    fix,
    actions: await actions("quickfix"),
    manual: codes(t),
    stillRaised: warnings(t).includes(marker.code),
  };
});

probe(
  "kinds",
  plan(...[0, 1000, 2000].map((x) => "column at (" + x + ",0) size 200x200")),
  async ({ init, actions, replace }) => {
    const a = (await actions("refactor"))[0];
    const columns = api.resolvePlan(replace(a.changes)).ir.elements;
    return {
      advertised: init.capabilities.codeActionProvider,
      returned: [a.kind, a.title],
      x: columns.map((c) => c.at.x),
    };
  },
);

probe(
  "cr",
  ['plan "P" { let w = 3000', "room at (0,0) size w x 3000", "}"].join("\r"),
  async ({ s, at, request, rename }) => {
    const pos = at("w x");
    const decl = at("w =");
    const edits = await rename(decl, "side");
    const t = TextDocument.applyEdits(TextDocument.create("file:///cr.arch", "arch", 1, s), edits);
    return { compile: codes(s), pos, decl, definition: await request("definition", pos), edits, t, after: codes(t) };
  },
);

for (const [tag, s] of [
  ["eof", 'plan "P" { room at (0,0) size 1 x "'],
  ["escape", 'plan "P" { let x = "' + "\\"],
]) {
  probe(tag, s, async ({ s, diagnostics }) => ({
    length: s.length,
    spans: api
      .compile(s)
      .diagnostics.filter((d) => d.span)
      .map((d) => [d.code, d.span.start, d.span.end]),
    ranges: diagnostics.filter((d) => d.severity === 1).map((d) => [d.code, ...bare(d.range)]),
  }));
}

probe(
  "hover",
  plan("height 3000", "level 1 {", room, "furniture chair in bay centered size 400x400", "}"),
  async ({ s, at, request }) => {
    const words = ["height", "level"];
    const items = await request("completion", at("height"));
    return {
      compile: codes(s),
      offered: items.filter((i) => words.includes(i.label)),
      hover: await Promise.all(
        [...words, "in bay"].map(async (w) => [w, (await request("hover", at(w, 1)))?.contents.value ?? null]),
      ),
    };
  },
);
probe(
  "head",
  plan("wall id=w exterior thickness 200 height 900 { (0,0) (4000,0) }", "window on w at center width 900 head 2100"),
  async ({ s, actions, replace }) => {
    const a = (await actions("quickfix"))[0];
    const t = replace(a.changes);
    const again = api.codeActions(t, { start: 0, end: t.length }).find((f) => f.isPreferred);
    const e = again?.edits[0];
    return {
      before: codes(s),
      preferred: a.isPreferred,
      edit: a.changes[0].newText,
      after: codes(t),
      next: e && { was: t.slice(e.span.start, e.span.end), suggested: e.newText },
      manual: codes(t.replace("head 900", "sill 0 head 900")),
    };
  },
);

for (const n of [32767, 32768]) {
  const k = "k".repeat(n);
  probe("long" + n, 'plan "P" {\nlet ' + k + " = 1\nroom at (", async ({ s, at, rename, request }) => {
    const pos = at("kk");
    function error(e) {
      return { type: e.name, code: e.code, end: e.message.slice(-32) };
    }
    let core, wire;
    try {
      core = api.renameOutcome(s, s.indexOf(k), "u");
    } catch (e) {
      core = error(e);
    }
    try {
      wire = await rename(pos, "u");
    } catch (e) {
      wire = error(e);
    }
    return { core, wire, serverAlive: !!(await request("hover", at("let"))) };
  });
}

// A separate transport sweep uses handwritten line/character expectations.
// Compare the actual WorkspaceEdit, applied by the protocol library, to a fresh rendering.
const positionTests = new Map();
if (process.argv.includes("positions")) {
  for (let i = 0; i < 144; i++) {
    const [kind, eol] = [
      ["LF", "\n"],
      ["CRLF", "\r\n"],
      ["CR", "\r"],
    ][i % 3];
    const name = "width" + i;
    const prefix = 'plan "户型🧭' + i + '" { let ';
    const before = "room at (0,0) size ";
    const label = ' x 3000 label "宽🏠 {';
    const make = (w) => [prefix + w + " = " + (2300 + i), before + w + label + w + '}"', "}"].join(eol);
    const expectedStarts = [
      [0, prefix.length],
      [1, before.length],
      [1, before.length + name.length + label.length],
    ];
    probe("position-" + i, make(name), async ({ s, request, rename, replace }) => {
      assert.deepEqual(codes(s), []);
      const row = positionTests.get(kind) ?? { inputs: 0, definition: 0, hover: 0, rename: 0 };
      positionTests.set(kind, row);
      row.inputs++;
      const [line, character] = expectedStarts[1 + (Math.floor(i / 3) % 2)];
      const pos = { line, character: character + (Math.floor(i / 6) % (name.length + 1)) };
      const d = await request("definition", pos),
        h = await request("hover", pos);
      const edit = await rename({ line: 0, character: prefix.length }, "depth");
      if (!d || String(bare(d.range)) !== String([0, prefix.length, 0, prefix.length + name.length])) row.definition++;
      if (!h || String(bare(h.range)) !== String([line, character, line, character + name.length])) row.hover++;
      if (!Array.isArray(edit) || replace(edit) !== make("depth")) row.rename++;
    });
  }
}

const requested = process.argv
  .slice(2)
  .flatMap((key) => (key === "positions" ? [...cases.keys()].filter((k) => k.startsWith("position-")) : [key]));
for (const key of requested) assert(cases.has(key), "unknown case: " + key);
const server = spawn(
  process.execPath,
  [fileURLToPath(new URL("../editors/vscode/dist/server.js", import.meta.url)), "--stdio"],
  { stdio: ["pipe", "pipe", "inherit"] },
);
const exited = once(server, "exit");
const rpc = createProtocolConnection(new StreamMessageReader(server.stdout), new StreamMessageWriter(server.stdin));
const timeout = setTimeout(() => {
  server.kill();
  throw Error("LSP timeout");
}, 30000);
const pending = new Map();
rpc.onNotification("textDocument/publishDiagnostics", ({ uri, diagnostics }) => pending.get(uri)?.(diagnostics));
rpc.listen();
try {
  const init = await rpc.sendRequest("initialize", { processId: process.pid, rootUri: null, capabilities: {} });
  console.log(JSON.stringify(init.serverInfo));
  await rpc.sendNotification("initialized", {});
  for (const [key, { text: s, run }] of cases) {
    if (requested.length && !requested.includes(key)) continue;
    const uri = "file:///report-" + key + ".arch";
    const doc = TextDocument.create(uri, "arch", 1, s);
    const got = new Promise((resolve) => pending.set(uri, resolve));
    await rpc.sendNotification("textDocument/didOpen", {
      textDocument: { uri, languageId: "arch", version: 1, text: s },
    });
    const diagnostics = await got;
    pending.delete(uri);
    const at = (word, n = 0) => {
      const offset = s.indexOf(word);
      assert(offset >= 0, word);
      return doc.positionAt(offset + n);
    };
    const request = (method, position, args = {}) =>
      rpc.sendRequest("textDocument/" + method, { textDocument: { uri }, position, ...args });
    const replace = (edits) => TextDocument.applyEdits(doc, edits);
    const rename = async (pos, newName) => {
      try {
        const edit = await request("rename", pos, { newName });
        return edit?.changes?.[uri] ?? null;
      } catch (e) {
        if (e.code !== -32803) throw e;
        return { code: e.code, message: e.message };
      }
    };
    const actions = async (kind) => {
      const range = { start: doc.positionAt(0), end: doc.positionAt(s.length) };
      const list = await request("codeAction", undefined, {
        range,
        context: { diagnostics, only: [kind], triggerKind: 1 },
      });
      return list.map((a) => ({
        title: a.title,
        kind: a.kind,
        isPreferred: a.isPreferred,
        changes: a.edit.changes[uri],
      }));
    };
    if (!key.startsWith("position-"))
      console.log(key, JSON.stringify(s.replace(/k{1000,}/, (m) => "<k x " + m.length + ">")));
    const out = await run({ s, at, init, request, replace, rename, actions, diagnostics });
    if (out) console.log(JSON.stringify(out));
    await rpc.sendNotification("textDocument/didClose", { textDocument: { uri } });
  }
  if (positionTests.size)
    console.log("positions (inputs and mismatch counts)", JSON.stringify(Object.fromEntries(positionTests)));
  await rpc.sendRequest("shutdown");
  await rpc.sendNotification("exit");
  const [result] = await exited;
  assert.equal(result, 0);
} finally {
  clearTimeout(timeout);
  rpc.dispose();
  if (server.exitCode === null) server.kill();
}
