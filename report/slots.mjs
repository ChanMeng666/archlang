import * as core from "../dist/index.js";
import { withServer, fixture, document, describeRange, apply } from "./wire.mjs";

const log = (id, x) => console.log(id, JSON.stringify(x));
const errors = (s) =>
  core
    .compile(s)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);
const run = process.argv[2];

await withServer(async ({ ask, open, close }) => {
  for (const [id, needle, target, length] of [
    ["pair", "b at center", "a", 1],
    ["inactive", "a centered", "b", 1],
    ["edge", "a.top", "room", 1],
    ["category", "bed", "sofa", 3],
    ["comment", "}", "", 0],
    ["hover", "abs", "", 0],
    ["lines", "a centered", "", 0],
  ]) {
    if (run && run !== id) continue;
    let d = fixture(id);
    if (id === "lines") {
      // One CRLF, a tab, one bare CR, one LF. Keep the fixture friendly to git autocrlf.
      d = document(d.getText().replaceAll("\r\n", "\n").replace("\n\t", "\r\n\t\r"), d.uri);
    }
    const s = d.getText(),
      i = s.indexOf(needle),
      position = d.positionAt(i);
    await open(d);
    const items = await ask(d, "completion", { position });
    const fields = { errors: errors(s), position };
    const accept = (item) =>
      apply(d, [
        item.textEdit ?? {
          range: { start: position, end: d.positionAt(i + length) },
          newText: item.insertText ?? item.label,
        },
      ]);
    if (target) {
      const item = items.find((c) => c.label === target);
      log(id, {
        ...fields,
        items: items.length,
        first: items.slice(0, 3).map((c) => c.label),
        chosen: item?.label,
        edit: item?.textEdit,
        after: item && errors(accept(item)),
        failed: items.filter((c) => errors(accept(c)).length > 0).length,
      });
    }
    if (id === "comment") {
      const t = s.replace("#x", "#ignored");
      log(id, {
        ...fields,
        labels: items.map((c) => c.label),
        sameSvg: core.compile(s).svg === core.compile(t).svg,
        sameDescribe: JSON.stringify(core.describe(s)) === JSON.stringify(core.describe(t)),
      });
    }
    if (id === "hover" || id === "lines") {
      const def = await ask(d, "definition", { position });
      const hover = await ask(d, "hover", { position });
      log(id, {
        ...fields,
        definition: def?.range,
        span: describeRange(d, def?.range),
        detail: items.find((c) => c.label === "a")?.detail,
        hover: hover?.contents.value,
      });
    }
    await close(d);
  }
});
