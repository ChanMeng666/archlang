// Read examples from tools/list and resources rather than copying shipped plans.
import { strict as assert } from "node:assert";
import { local, log } from "./local.mjs";
import { variants } from "./plans.mjs";
const expected = {
  compile: "format output diagnostics",
  describe: "rooms totals bbox bbox_outer freedom diagnostics",
  lint: "diagnostics",
  validate: "strict diagnostics next",
  score: "satisfied total score subscores violations",
  repair: "changed changes unresolved source",
  fix: "passes applied skipped source",
  finish: "changed changes unresolved source",
  suggest: "suggestions",
  complete: "items",
  explain: "code entry",
  reference: "topics",
  link: "bytes playground embed",
  impact: "set lets changed held diagnostics lock coverage summary",
  edit: "source output_hash impact locks span",
  reroll: "complete suggestions",
  fmt: "parsed changed formatted output_hash",
  ast: "ast diagnostics",
};
await local(async ({ tools, call, raw, cli, file }) => {
  assert.equal(tools.length, 18);
  const extra = new Set();
  const remember = (source) => {
    if (source !== undefined && !Object.values(variants).includes(source)) extra.add(source);
  };
  for (const { name, description } of tools) {
    const input = JSON.parse(description.match(/Example: (\{ .*? \})\. /)[1]);
    const m = await call(name, input);
    remember(input.source);
    assert.equal(m.ok, !(name === "validate" || name === "impact"), name);
    for (const k of expected[name].split(" ")) assert(Object.hasOwn(m, k), name + "." + k);
    const command = [name, "-"];
    if (name === "reference") command.splice(0, 2, "context", "--for", input.topics.join(","));
    if (name === "explain") command[1] = input.code;
    if (name === "score") command.push("--brief", file("brief.json", JSON.stringify(input.brief)));
    if (name === "edit") command[1] = file("plan.arch", input.source);
    if (name === "finish" || name === "fix") command.push("--dry-run");
    for (const k of ["profile", "room", "set", "old", "expected_hash", "only", "at", "lock"]) {
      if (input[k] !== undefined) command.push("--" + k.replace("_", "-"), String(input[k]));
    }
    if (input.strict) command.push("--strict");
    const c = await cli(command, input.source);
    assert.equal(c.data.ok, m.ok, name);
    log("example", name, m.ok, c.status);
    const bad = name === "reference" ? { topics: 1 } : name === "explain" ? { code: false } : { ...input, source: 42 };
    assert((await raw(name, bad)).isError, name + " wrong type");
    const empty = await raw(name, {});
    if (name === "compile" || name === "reference")
      assert.equal(JSON.parse(empty.content[0].text).error_kind, "arguments");
    else assert(empty.isError, name + " missing argument");
    if (name === "explain") {
      for (const k of ["example", "fixed"]) {
        const source = 'plan "P" {\n' + m.entry[k] + "\n}";
        remember(source);
        const checked = await call("compile", { source });
        assert.equal(checked.ok, k === "fixed");
        assert.equal(
          checked.diagnostics.some((d) => d.code === m.code),
          k === "example",
        );
      }
    }
  }
  const start = (await call("reference", { topics: ["rules", "start"] })).topics[1].text
    .split("```arch\n")[1]
    .split("```")[0];
  remember(start);
  for (const name of ["compile", "describe", "validate", "finish"]) {
    const r = await call(name, { source: start, ...(name === "validate" && { strict: true }) });
    assert(r.ok, name);
    if (name === "validate") assert.equal(r.next, null);
    if (name === "finish") {
      const checked = await call("validate", { source: r.source, strict: true });
      assert(checked.ok);
      log(
        "finished starter",
        checked.ok,
        checked.diagnostics.map((d) => d.code),
      );
    }
  }
  log("additional distinct inputs from shipped examples and starter", extra.size);
});
