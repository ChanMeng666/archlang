import assert from "node:assert/strict";
import * as core from "../dist/index.js";
import { plans, seed } from "./corpus.mjs";
import { withServer, document, describeRange, apply } from "./wire.mjs";

const all = Array.from(plans());
assert.equal(new Set(all.map((p) => p.source)).size, all.length);
const totals = {
  seed,
  plans: 0,
  positions: 0,
  referencesUnsupported: 0,
  items: 0,
  insertFailures: 0,
  explicit: 0,
  explicitFailures: 0,
  distinctInsertions: 0,
  renames: 0,
  distinctRenames: 0,
  refused: 0,
  formats: 0,
  actions: 0,
  marked: 0,
  flagged: 0,
  plansWithFailedInsertion: 0,
  plansWithFix: 0,
};
const counts = {},
  first = {};
const failed = (s) => core.compile(s).errors.length !== 0;
function result(s) {
  const c = core.compile(s);
  return [c.svg, ...(c.pages ?? []).map((p) => p.svg), JSON.stringify(core.describe(s))].join("\n");
}
// The transport has no client's word range for items with no textEdit. Use the entire ASCII
// word around the caret, including its suffix. Never infer an edit for explicit ranges.
function replace(s, i, item, d) {
  if (item.textEdit) return apply(d, [item.textEdit]);
  const left = s.slice(0, i).match(/\w*$/)[0].length;
  const right = s.slice(i).match(/^\w*/)[0].length;
  return s.slice(0, i - left) + (item.insertText ?? item.label) + s.slice(i + right);
}
function* positions(s) {
  let line = 0,
    character = 0;
  for (let i = 0; i <= s.length; i++) {
    if (!(i && /[\uDC00-\uDFFF]/.test(s[i]))) yield { i, position: { line, character } };
    if (s[i] === "\r" || s[i] === "\n") {
      if (s[i] === "\r" && s[i + 1] === "\n") i++;
      line++;
      character = 0;
    } else character++;
  }
}
await withServer(async ({ open, close, ask }) => {
  for (const { id, source: s, sites, family } of all.slice(0, Number(process.argv[2] ?? all.length))) {
    assert(!failed(s), id);
    totals.plans++;
    const issues = new Set();
    function note(issue, i, detail) {
      issues.add(issue);
      first[issue] ??= { id, i, detail };
    }
    const d = document(s, "file:///" + id + ".arch");
    const before = result(s);
    const inserted = new Map(),
      renamed = new Map(),
      formatted = new Set(),
      fixed = new Set();
    await open(d);
    for (const { i, position } of positions(s)) {
      totals.positions++;
      assert.equal(d.offsetAt(position), i);
      const site = sites.find((o) => o.start <= i && i < o.end);
      const span = (range) => describeRange(d, range);
      const [items, hover, definition, refs, rename, format, actions] = await Promise.all([
        ask(d, "completion", { position }),
        ask(d, "hover", { position }),
        ask(d, "definition", { position }),
        ask(d, "references", { position, context: { includeDeclaration: true } }).catch((e) => {
          if (e.code !== -32601) throw e;
          totals.referencesUnsupported++;
          return null;
        }),
        ask(d, "rename", { position, newName: "q" }).catch((e) => {
          if (e.code !== -32803) throw e;
          totals.refused++;
          return null;
        }),
        ask(d, "formatting", { options: { tabSize: 2, insertSpaces: true } }),
        ask(d, "codeAction", {
          range: { start: position, end: position },
          context: { only: ["quickfix"], triggerKind: 1, diagnostics: [] },
        }),
      ]);
      if (site) {
        totals.marked++;
        const decl = sites.find((o) => o.key === site.key && o.decl);
        if (refs) {
          const returned = refs.map((r) => [r.uri, ...span(r.range)]).sort();
          const expected = sites
            .filter((o) => o.key === site.key)
            .map((o) => [d.uri, o.start, o.end])
            .sort();
          if (JSON.stringify(returned) !== JSON.stringify(expected)) note("references", i, returned);
        }
        if (String(span(definition?.range)) !== String([decl.start, decl.end]) || definition?.uri !== d.uri)
          note("definition", i, span(definition?.range));
        if (site.key !== "a" && site.key !== "b" && String(span(hover?.range)) !== String([site.start, site.end]))
          note("hover-range", i, hover);
        if (family === "keyword" && hover?.contents.value.includes("Built-in"))
          note("id-hover", i, hover.contents.value);
        if (!rename) note("missing", i, site);
      }
      if ((family === "zone" || family === "strip") && i === s.indexOf(family)) {
        if (!hover || !items.some((item) => item.label === family)) note("statement-help", i, family);
      }
      if (family === "component" && i === s.indexOf("}") + 1 && items.some((c) => c.detail === "parameter n of c"))
        note("scope-end", i);
      if (family === "wrap" && i === s.indexOf("a.top") && !items.some((c) => c.label === "a"))
        note("wrapped-edge", i, items.length);
      if (hover?.range) {
        const [a, b] = span(hover.range);
        if (a > i || b < i) note("outside-hover", i, [a, b]);
      }
      if (rename) {
        totals.renames++;
        const edits = rename.changes[d.uri];
        const ranges = edits.map((e) => span(e.range)).sort();
        const symbol = site ?? sites.find((o) => o.end === i);
        if (symbol) {
          const expected = sites
            .filter((o) => o.key === symbol.key)
            .map((o) => [o.start, o.end])
            .sort();
          if (JSON.stringify(ranges) !== JSON.stringify(expected)) note("rename-sites", i, { ranges, expected });
        } else note("extra-rename", i, ranges);
        const t = apply(d, edits);
        if (!renamed.has(t)) {
          totals.distinctRenames++;
          const old = d.getText(edits[0].range);
          if (edits.some((e) => e.newText !== "q" || d.getText(e.range) !== old)) note("edit-text", i, edits);
          if (failed(t) || result(t).replace(/\bq\b/g, old) !== before) note("rename-output", i, t);
          renamed.set(t, true);
        }
      }
      if (format.length) {
        totals.formats++;
        const t = apply(d, format);
        if (!formatted.has(t)) {
          if (failed(t) || result(t) !== before) note("format-output", i, t);
          const next = document(t, d.uri);
          await close(d);
          await open(next);
          const again = await ask(next, "formatting", { options: { tabSize: 2, insertSpaces: true } });
          if (again.length) note("second-format", i, again);
          await close(next);
          await open(d);
          formatted.add(t);
        }
      }
      for (const action of actions) {
        totals.actions++;
        const t = apply(d, action.edit.changes[d.uri]);
        if (fixed.has(t)) continue;
        fixed.add(t);
        const code = action.diagnostics?.[0].code;
        if (failed(t) || [...core.compile(t).diagnostics, ...core.lint(t)].some((m) => m.code === code))
          note("quickfix", i, { code, t });
      }
      if (family === "comment" && i === s.indexOf("#x") + 2 && items.length)
        note("comment-completion", i, items.length);
      if (family === "mixed" && i === s.lastIndexOf("a centered")) {
        const info = items.find((c) => c.label === "a")?.detail;
        if (info !== "room · line 3") note("detail-line", i, info);
      }
      for (const item of items) {
        totals.items++;
        if (item.textEdit) {
          totals.explicit++;
          const [a, b] = span(item.textEdit.range);
          if (i < a || i > b || item.textEdit.range.start.line !== item.textEdit.range.end.line)
            note("outside-completion", i, item);
        }
        const t = replace(s, i, item, d);
        if (!inserted.has(t)) {
          inserted.set(t, failed(t));
          totals.distinctInsertions++;
        }
        if (inserted.get(t)) {
          totals.insertFailures++;
          if (item.textEdit) totals.explicitFailures++;
          if (family === "conditional" && i === s.lastIndexOf("a centered") && item.label === "b")
            note(
              "inactive-room",
              i,
              core.compile(t).diagnostics.map((e) => e.code),
            );
          if (family === "between" && i === s.lastIndexOf("b at center") && item.label === "a")
            note(
              "same-room",
              i,
              core.compile(t).diagnostics.map((e) => e.code),
            );
        }
      }
    }
    if (family === "fix" && !fixed.size) note("no-fix", 0);
    await close(d);
    if (issues.size) totals.flagged++;
    if ([...inserted.values()].includes(true)) totals.plansWithFailedInsertion++;
    if (fixed.size) totals.plansWithFix++;
    for (const issue of issues) {
      counts[issue] ??= [];
      counts[issue].push(id);
    }
    if (totals.plans % 32 === 0) console.error("processed", totals.plans);
  }
});
console.log(totals);
for (const [issue, ids] of Object.entries(counts))
  console.log(
    issue,
    ids.length,
    [...new Set(ids.map((id) => id.split("-")[0]))].join(" "),
    JSON.stringify(first[issue]),
  );
