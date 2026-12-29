import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { harness, roots, snapshot } from "./io.mjs";

const layouts = {
  LF: ["\n"],
  CRLF: ["\r\n"],
  CR: ["\r"],
  mix: ["\n", "\r\n"],
  mix2: ["\r\n", "\r\n", "\n"],
  all3: ["\n", "\r\n", "\r\n"],
};
const a = "  room id=a at (0, 0) size 3200x3500";
const col = "  column at (5000, 3500) size 200x200";
const cases = {
  fmt: ["fmt", ["--write"], ["  column at (1m,200) size 200x200", col]],
  finish: ["finish", [], [a + " uses dining", col]],
  issue: ["finish", ["--reissue"], ["  paper A4 landscape", "  scale 1:10", "  room id=a at (0, 0) size 9000x6000"]],
  fix: [
    "fix",
    [],
    [
      "  let i = 0 # start",
      "  while i < 3 {",
      "    # row",
      "    column at (i * 500, 0) size 100x100",
      "    i = i + 1",
      "  }",
      col,
    ],
  ],
  reroll: ["reroll", ["--write"], [0, 3200, 6400].map((x) => "  column at (" + x + ", 0) size 300x300")],
  repair: [
    "repair",
    [],
    [
      "  wall id=w exterior thickness 100 {",
      "    (0, 0)",
      "    (6000, 0)",
      "    (6000, 5000)",
      "    (0, 5000)",
      "    close",
      "  }",
      "  room id=a at (0, 0) size 6000x5000",
      "  furniture id=f bed at (-100, 500) size 1500x2000",
      col,
    ],
  ],
  extract: ["fix", ["--refactor", "extract-let:L=3500@all"], [a]],
  inline: ["fix", ["--refactor", "inline-let:L"], ["  let L = 3500", "  room id=a at (0, 0) size 3200 x L"]],
  relative: [
    "fix",
    ["--refactor", "relative-room:b"],
    [
      a,
      "  room id=b at (3200, 0) size 2400x3500",
      "  walls from rooms exterior 200 partition 100",
      "  door on a.left at center width 900",
      "  door between a and b at center width 900",
    ],
  ],
  transform: ["transform", ["--scale", "2"], [a, col]],
  edit: ["edit", [], [a, "  column at (100, 200) size 200x200"]],
};
const normalize = (s) => s.replace(/\r\n$|\r$/, "\n");
const counts = { inputs: 0, paths: 0, mcpPreviewLF: 0, addedEOF: 0, failures: 0 };
const h = await harness(roots.merged);
const reference = new Map();
const survivors = (id, row, i, n) => {
  if (i === n - 1) return true;
  if (i < 4 || i === n - 2 || row === "    # row") return true;
  switch (id) {
    case "fmt":
      return row === col;
    case "issue":
      return row === a || row.includes("room id");
    case "fix":
      return !row.includes("let ") && !row.includes("while ") && !row.includes("i =");
    case "repair":
      return !row.includes("furniture");
    case "relative":
      return !row.includes("room id=b");
    case "edit":
      return row.includes("column");
    case "finish":
      return true;
    default:
      return false;
  }
};
function noChange(id, via, b) {
  const r = b.json;
  if (id === "fix") return r.passes === 0 && r.applied.length === 0;
  if (id === "reroll") return via === "mcp" ? r.suggestions.length === 0 : r.applied === 0 && r.wrote === false;
  if (id === "repair" && via === "disk") return b.err.includes("no changes");
  if (["inline", "relative", "extract", "edit"].includes(id)) return b.status !== 0 && !r.wrote;
  if (id === "transform") return r.changed === true;
  return r.changed === false;
}
async function previewEdit(s) {
  const file = join(h.dir, "preview.arch");
  const digest = createHash("sha256").update(s).digest("hex");
  const results = [];
  for (let i = 0; i < 2; i++) {
    writeFileSync(file, s);
    const r = await h.cli([
      "edit",
      file,
      "--room",
      "a",
      "--set",
      "size.w=3800",
      "--old",
      "3200",
      "--expected-hash",
      digest,
      "--json",
    ]);
    if (r.status === 0) s = r.json.source;
    results.push({ ...r, text: s });
  }
  return results;
}
async function exercise(id, cmd, flags, rows, via, only, reissue) {
  const label = [id, via, only ?? "both"].join("/");
  let control;
  for (const [layout, breaks] of Object.entries(layouts))
    for (const eof of [true, false]) {
      const eol = (i) => breaks[i % breaks.length];
      // With LF present a lone CR belongs to the comment. It must stay within that line.
      const lines = rows.map(
        (r, i) => (layout === "all3" ? r.replace("Keep α", "Keep\rα") : r) + (i < rows.length - 1 || eof ? eol(i) : ""),
      );
      const source = lines.join("");
      const key = label + "/" + layout + "/" + (eof ? "final" : "none");
      if (via === "disk" && !only) counts.inputs++;
      counts.paths++;
      const opts =
        id === "edit"
          ? { room: "a", set: "size.w=3800", old: "3200" }
          : only
            ? { only }
            : reissue
              ? { reissue: true }
              : {};
      const [a, b] =
        via === "mcp"
          ? await h.mcp(source, cmd, opts)
          : id === "edit"
            ? await previewEdit(source)
            : await h.disk(source, cmd, only ? ["--only", only] : flags);
      const fail = [];
      if (a.status !== 0 || a.text === source) fail.push("first");
      if (!noChange(id, via, b)) fail.push("response");
      if (id !== "transform" && a.text !== b.text) fail.push("second");
      const preview = via === "mcp" && id === "repair";
      const printed = id === "fmt" || id === "repair";
      if (preview && layout !== "LF" && !a.text.includes("\r\n") && a.text.includes("\n")) counts.mcpPreviewLF++;
      if (printed && !eof && /[\r\n]$/.test(a.text)) counts.addedEOF++;
      const allLines = a.text.includes("\n") ? a.text.match(/[^\n]*(?:\n|$)/g) : a.text.match(/[^\r]*(?:\r|$)/g);
      let cursor = -1;
      for (const [i, line] of lines.entries()) {
        if (!survivors(id, rows[i], i, lines.length)) continue;
        const same = allLines.findIndex(
          (v, j) =>
            j > cursor &&
            (v === line ||
              (preview && normalize(v) === normalize(line)) ||
              (i === lines.length - 1 && !eof && printed && /^\}(\r\n|\r|\n)$/.test(v))),
        );
        if (same < 0) fail.push("lost " + JSON.stringify(line));
        else cursor = same;
      }
      if (breaks.length === 1 && !preview && /[\r\n]/.test(a.text.split(breaks[0]).join(""))) fail.push("foreign EOL");
      // Recompile each saved byte sequence. For an intentional change, use
      // the same edit of the LF twin, plus independent checks on the new content.
      const before = snapshot(h.core, source);
      const one = snapshot(h.core, a.text);
      const two = snapshot(h.core, b.text);
      if (id !== "transform") assert.deepEqual(two, one, key);
      if (!control) control = [one, two];
      const firstKey = [id, only, layout, eof].join("/");
      if (via === "disk") reference.set(firstKey, a.text);
      else if (!preview && reference.get(firstKey) !== a.text) fail.push("CLI vs MCP");
      const summary = (x) => JSON.stringify(x.desc, (k, v) => (k === "span" ? undefined : v));
      if (summary(one) !== summary(control[0]) || summary(two) !== summary(control[1])) fail.push("LF describe");
      if (JSON.stringify([one.codes, two.codes]) !== JSON.stringify(control.map((s) => s.codes)))
        fail.push("LF diagnostics");
      if (one.svg !== control[0].svg || two.svg !== control[1].svg) fail.push("LF rendering");
      if (JSON.stringify([one.lint, two.lint]) !== JSON.stringify(control.map((s) => s.lint))) fail.push("LF lint");
      if (["fmt", "inline", "extract", "relative", "reroll", "fix"].includes(id) && before.svg !== one.svg)
        fail.push("SVG changed");
      if (id === "finish" && !only && (!a.text.includes("dining_table") || !a.text.includes("schedule rooms")))
        fail.push("finish");
      if (id === "edit" && !a.text.includes("3800")) fail.push("width");
      if (id === "transform" && (!a.text.includes("6400") || !b.text.includes("12800"))) fail.push("scale");
      if (id === "repair" && !a.text.includes("bed at (50, 500)")) fail.push("bed");
      if (id === "fmt" && via === "disk") {
        const pipe = await h.cli(["fmt", "-", "--json"], source);
        if (pipe.json.formatted !== a.text) fail.push("stdin");
      }
      if (fail.length) counts.failures++;
      if (fail.length || process.argv.includes("--all"))
        console.log(
          JSON.stringify({
            key,
            fail,
            source,
            actual: a.text,
            second: b.text,
            firstStatus: a.status,
            secondStatus: b.status,
            reason: a.json.reason,
            again: b.json.reason,
          }),
        );
    }
}
try {
  for (const [id, [cmd, flags, body]] of Object.entries(cases)) {
    const rows = ['plan "Write" {', "  units mm", "", "  # Keep α", ...body, "  # End", "}"];
    for (const via of ["disk", "mcp"]) {
      if (via === "mcp" && ["inline", "extract", "relative", "transform"].includes(id)) continue;
      for (const only of id === "finish" ? [undefined, "sheet", "furnish"] : [undefined]) {
        await exercise(id, cmd, flags, rows, via, only, id === "issue");
      }
    }
  }
} finally {
  await h.close();
}
console.log(JSON.stringify(counts));
