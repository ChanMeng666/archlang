// Each plan goes through the 16 source tools. The other two read diagnostic
// codes and spec topics. Run the complete catalogues once, without a source.
import { strict as assert } from "node:assert";
import { isDeepStrictEqual as equal } from "node:util";
import { ERROR_CATALOG, REFERENCE_TOPICS } from "../dist/index.js";
import { hash, local, log } from "./local.mjs";
import { variants, bound } from "./plans.mjs";

const differences = new Map();
const fields = new Set();
const outcomes = new Map();
const detail = process.argv.includes("--details");
function compare(label, name, m, c, skip = []) {
  const a = m,
    b = c.data ?? {};
  const key = name + " " + c.status + " " + String(a.ok) + " " + (a.error_kind ?? "-");
  outcomes.set(key, (outcomes.get(key) ?? 0) + 1);
  const mismatch = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (skip.includes(k)) continue;
    if (!(k in a) || !(k in b)) {
      fields.add(name + " " + (k in a ? "MCP" : "CLI") + " " + k);
      if (k === "ok" || k === "error_kind" || k === "diagnostics") mismatch.push(k);
      continue;
    }
    if (!equal(a[k], b[k])) mismatch.push(k);
  }
  if (!mismatch.length) return;
  const type = name + " " + mismatch.join(",");
  if (!differences.has(type)) differences.set(type, []);
  differences.get(type).push(label);
  if (detail && differences.get(type).length === 1) {
    for (const k of mismatch) {
      const brief = (v) => JSON.stringify(v ?? null).slice(0, 420);
      log(label, name, k, "MCP", brief(a[k]), "CLI", c.status, brief(b[k]));
    }
  }
}
function stripStage(d) {
  if (!d) return d;
  for (const item of [...(Array.isArray(d.diagnostics) ? d.diagnostics : []), ...(d.intent?.violations ?? [])])
    delete item.stage;
  return d;
}
await local(async ({ tools, call, cli, file, client, checkPaths }) => {
  const sourceTools = tools.filter((t) => t.inputSchema.properties.source);
  assert.equal(sourceTools.length, 16);
  assert.equal(tools.length, 18);
  const seen = new Set();
  const brief = file("brief.json", JSON.stringify(bound));
  const graph = file("graph.json", JSON.stringify({ a: ["b"] }));
  let pasted = 0,
    spliced = 0;
  const cases = Object.entries(variants);
  assert.equal(new Set(Object.values(variants)).size, cases.length);
  for (const [label, source] of cases) {
    const path = file("plan.arch", source);
    const query = async (name, params = {}, args = [], command = name, input = "-") => {
      seen.add(name);
      const m = await call(name, { source, ...params });
      const c = await cli([command, input, ...args], source);
      const skip = ["summary", "wrote", "target", "diff", "written", "hidden_expected"];
      if (name === "validate") stripStage(c.data);
      if (m.pages && c.data?.pages) {
        assert.deepEqual(
          m.pages.map(({ level, name, output }) => ({
            level,
            ...(name !== undefined && { name }),
            bytes: Buffer.byteLength(output),
          })),
          c.data.pages,
        );
        skip.push("pages");
      }
      compare(label, name + (params.strict ? " strict" : ""), m, c, skip);
      return m;
    };
    const rendered = await query("compile");
    if (detail)
      log(
        label,
        rendered.ok,
        rendered.diagnostics.map((d) => d.code),
      );
    if (rendered.ok) {
      for (const page of rendered.pages ?? [rendered]) {
        const args = page.level !== undefined ? ["--level", String(page.level)] : [];
        const draw = await cli(["compile", "-", ...args, "-o", "-"], source, false);
        assert.equal(draw.status, 0, label);
        assert(hash(draw.bytes) === hash(page.output), label + " SVG");
      }
    }
    await query("compile", { strict: true }, ["--strict"]);
    const d = await query("describe");
    if (d.ok && /^sample/.test(label)) {
      const [, w, h] = source.match(/size (\d+)x(\d+)/);
      assert(Math.abs(d.rooms[0].area_m2 - (w * h) / 1e6) < 0.001);
    }
    await query("lint");
    await query("validate");
    await query(
      "validate",
      { strict: true, taste: "generic", profile: "residential-basic", graph: { a: ["b"] }, intent: bound },
      [
        "--strict",
        "--profile",
        "residential-basic",
        "--taste",
        "generic",
        "--graph",
        graph,
        "--intent",
        brief,
        "--feedback",
      ],
    );
    await query("score", { brief: bound }, ["--brief", brief]);
    await query("repair");
    await query("fix", {}, ["--dry-run"]);
    await query("finish", {}, ["--dry-run"]);
    const sug = await query("suggest");
    for (const group of sug.suggestions ?? []) {
      for (const candidate of group.candidates) {
        pasted++;
        const pos = group.insertAt ?? source.lastIndexOf("}");
        const trial = source.slice(0, pos) + "\n" + candidate.insertText + "\n" + source.slice(pos);
        const outcome = await call("compile", { source: trial, diagnostics_only: true });
        assert(outcome.ok, label + " bad suggestion " + candidate.insertText);
      }
    }
    await query("complete", { at: source.length + 17 }, ["--at", String(source.length + 17)]);
    await query("link");
    await query("impact", { against: source }, ["--against", path]);
    const edit = { room: "a", set: "size.w=3200", old: "3000", expected_hash: hash(source) };
    await query(
      "edit",
      edit,
      ["--room", edit.room, "--set", edit.set, "--old", edit.old, "--expected-hash", edit.expected_hash],
      "edit",
      path,
    );
    const loops = await query("reroll");
    for (const { span, replacement } of loops.suggestions) {
      spliced++;
      const trial = source.slice(0, span.start) + replacement + source.slice(span.end);
      const check = await call("compile", { source: trial });
      assert(check.ok && check.output === rendered.output, label + " bad reroll");
    }
    await query("fmt");
    await query("ast");
  }
  assert.deepEqual(seen, new Set(sourceTools.map((t) => t.name)));
  for (const code of Object.keys(ERROR_CATALOG)) {
    const m = await call("explain", { code: code.toLowerCase() });
    const c = await cli(["explain", code.toLowerCase()]);
    assert.equal(c.status, 0);
    assert.deepEqual(m, c.data);
    for (const k of ["code", "severity", "message", "cause", "fix", "example"]) assert(m.entry[k], code + " " + k);
  }
  for (const topic of REFERENCE_TOPICS) {
    const m = await call("reference", { topics: [topic] });
    const c = await cli(["context", "--for", topic]);
    assert.equal(c.status, 0);
    assert.deepEqual(m, c.data);
    const text = (await client.readResource({ uri: "archlang://reference/" + topic })).contents[0].text;
    checkPaths("reference/" + topic, text);
    assert.equal(text, m.topics[0].text);
  }
  for (const { uri } of (await client.listResources({})).resources) {
    const text = (await client.readResource({ uri })).contents[0].text;
    assert(text && !text.includes("not found — run"));
    checkPaths(uri, text);
  }
  log({ pasted, spliced });
  log(
    "sources",
    cases.length,
    "tools",
    tools.length,
    "codes",
    Object.keys(ERROR_CATALOG).length,
    "topics",
    REFERENCE_TOPICS.length,
  );
  for (const [name, labels] of differences) log("delta", name, labels);
  log("one-sided keys", [...fields].sort());
  log("CLI status / MCP ok / kind", Object.fromEntries(outcomes));
});
