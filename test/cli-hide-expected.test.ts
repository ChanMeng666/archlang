/** CLI-only projection of matched warnings and the pasteable lint footer. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";

const code = "W_ROOM_TOO_SMALL";
const prefix = `expect ${code} reason "Meter cupboard"`;
const room = "room id=a at (0,0) size 1500x2000";
const floor = `${prefix}
  ${room}
  walls from rooms exterior 100 partition 100
  door on a.bottom at center width 800`;
const single = `plan "Store" {\n  ${floor}\n}`;
const bare = single.replace(prefix, "");
const clean = bare.replace("1500", "2000");
const other = "room id=b at (1500,0) size 1500x2000";
const mixed = single
  .replace(room, `${room}\n  ${other}`)
  .replace("width 800", "width 800 swing outward\n  opening between a and b at center width 800");
const total = "2 warnings in 1 code: W_ROOM_TOO_SMALL ×2";
const footer = "1 expected warning hidden.\n";
const tips = (text: string) => text.split("\n").filter((line) => line.startsWith("expect "));

it.each(["lint", "validate", "compile"])("%s hides only the match, even for the same code on stdin", async (verb) => {
  const args = [verb, "-", "--strict"];
  const hide = "--hide-expected";
  const json = [...args, "--json", "--quiet"];
  const human = verb === "compile" ? [...args, "-o", "-"] : args;
  const original = await runArch(json, { input: mixed });
  expect(original.status).toBe(2);
  const full = JSON.parse(original.stdout);
  expect(full).not.toHaveProperty("hidden_expected");
  expect(full.diagnostics).toMatchObject([
    { code, expectation: { span: [mixed.indexOf(prefix), mixed.indexOf(prefix) + prefix.length] } },
    { code },
  ]);
  const result = await runArch([...json, hide], { input: mixed });
  expect(result.status).toBe(2);
  expect(result.stderr).toBe("");
  const reduced = JSON.parse(result.stdout);
  expect(reduced).toEqual({ ...full, hidden_expected: 1, diagnostics: [full.diagnostics[1]] });
  expect(reduced.diagnostics).toMatchObject([
    { code, span: [mixed.indexOf(other), mixed.indexOf(other) + other.length] },
  ]);
  if (verb !== "compile") expect(reduced.summary).toBe(total);
  if (verb === "validate") expect(reduced.next.span[0]).toBe(mixed.indexOf(other));

  const text = await runArch([...human, hide], { input: mixed });
  expect(text.status).toBe(2);
  expect(text.stderr.match(/^warning\[W_ROOM_TOO_SMALL\]/gm)).toHaveLength(1);
  expect(text.stderr).toContain(other);
  expect(text.stderr).not.toContain("(expected)");
  expect(text.stderr.endsWith(footer)).toBe(true);
  if (verb !== "compile") expect(text.stderr.startsWith(total)).toBe(true);
  expect(tips(text.stderr)).toHaveLength(verb === "lint" ? 1 : 0);
});

it.each(["lint", "validate", "compile"])("%s handles no warnings and a wholly expected report", async (verb) => {
  const args = [verb, "-", "--strict", "--hide-expected"];
  const human = verb === "compile" ? ["-o", "-"] : [];
  for (const [input, count] of [
    [clean, 0],
    [single, 1],
  ] as const) {
    const r = await runArch([...args, "--json", "--quiet"], { input });
    expect(r.status, r.stderr).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j).toMatchObject({ ok: true, diagnostics: [], hidden_expected: count });
    if (verb === "validate") expect(j.next).toBeNull();
    const text = await runArch([...args, ...human], { input });
    expect(text.status).toBe(0);
    expect(text.stderr.endsWith(count ? footer : "0 expected warnings hidden.\n")).toBe(true);
    expect(text.stderr).not.toContain("warning[");
    expect(tips(text.stderr)).toEqual([]);
    if (verb === "compile") expect(text.stdout).toMatch(/^<svg/);
    else expect(text.stdout).toBe(count ? "✓ ok (1 warning)\n" : "✓ ok\n");
  }
  const plain = await runArch([verb, "-", "--strict", ...human], { input: single });
  expect(plain.stderr).toContain("warning[W_ROOM_TOO_SMALL] (expected)");
  if (verb === "lint") expect(plain.stderr).toContain("= reason: Meter cupboard");
  expect(plain.stderr).not.toContain("hidden.");
  expect(tips(plain.stderr)).toEqual([]);
  const quiet = await runArch([...args, ...human, "--quiet"], { input: single });
  expect(quiet.stderr).toBe("");
});

it.each(["lint", "validate", "compile"])("%s never hides a miss, a correctness warning or an error", async (verb) => {
  for (const [input, visible] of [
    [single.replace("1500", "5000"), "W_EXPECT_UNFULFILLED"],
    ['plan "D" { dim (0,-100)->(4000,-100) offset -300 text "4500" }', "W_DIM_TEXT_MISMATCH"],
    [bare.replace("1500", "0"), "E_ROOM_SIZE"],
  ] as const) {
    const args = [verb, "-", "--strict", "--hide-expected"];
    const r = await runArch([...args, "--json"], { input });
    expect(r.status).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(j.hidden_expected).toBe(0);
    expect(j.diagnostics.map((d: { code: string }) => d.code)).toContain(visible);
    const text = await runArch([...args, ...(verb === "compile" ? ["-o", "-"] : [])], { input });
    expect(text.stderr).toContain(`[${visible}]`);
    expect(tips(text.stderr)).toEqual([]);
  }
});

it("never suggests a prefix inside a strip and keeps looking for a standalone target", async () => {
  const strip = "strip right at (0,0) gap 0 height 2000 { room id=a size 1500 }";
  const r = await runArch(["lint", "-"], { input: bare.replace(room, strip) });
  expect(r.status).toBe(0);
  expect(r.stderr).toMatch(/^1 warning in 1 code: W_ROOM_TOO_SMALL ×1/);
  expect(r.stderr).toContain("warning[W_ROOM_TOO_SMALL]");
  expect(tips(r.stderr)).toEqual([]);

  const input = mixed.replace(prefix, "").replace(room, strip);
  const both = await runArch(["lint", "-"], { input });
  expect(both.status).toBe(0);
  expect(both.stderr).toContain(total);
  expect(tips(both.stderr)).toEqual([`expect ${code} reason "Explain why"`]);
});

it("keeps the second overlap visible without suggesting a second prefix on the same sofa", async () => {
  const input = `plan "Sofas" {
  furniture id=a sofa at (0,0) size 2000x800
  furniture id=b sofa at (2400,0) size 2000x800
  expect W_FURNITURE_OVERLAP reason "Shared seat"
  furniture id=c sofa at (1200,0) size 2000x800
}`;
  for (const flags of [[], ["--hide-expected"]]) {
    const r = await runArch(["lint", "-", "--strict", ...flags], { input });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/^2 warnings in 1 code: W_FURNITURE_OVERLAP ×2/);
    expect(r.stderr.match(/^warning\[W_FURNITURE_OVERLAP\]:/gm)).toHaveLength(1);
    expect(r.stderr).toContain("furniture id=c");
    expect(r.stderr).toContain(flags.length ? footer : "warning[W_FURNITURE_OVERLAP] (expected)");
    expect(tips(r.stderr)).toEqual([]);
  }
});

it("respects an existing prefix even when its own warning is outside the display filter", async () => {
  const input = single.replace(code, "W_ALIAS_MATCH");
  const r = await runArch(["lint", "-", "--code", code], { input });
  expect(r.status).toBe(0);
  expect(r.stderr).toContain("W_EXPECT_UNFULFILLED");
  expect(r.stderr).not.toContain("warning[W_EXPECT_UNFULFILLED]");
  expect(r.stderr).toContain("warning[W_ROOM_TOO_SMALL]");
  expect(tips(r.stderr)).toEqual([]);
});

it("offers one complete line for the first eligible warning and accepts it verbatim", async () => {
  const input = mixed.replace(prefix, "");
  const r = await runArch(["lint", "-"], { input });
  expect(r.status).toBe(0);
  const lines = tips(r.stderr);
  expect(lines).toHaveLength(1);
  const tip = lines[0]!;
  expect(tip).toMatch(/^expect W_ROOM_TOO_SMALL reason "[^"]+"$/);
  expect(r.stderr.endsWith(`${tip}\n`)).toBe(true);
  const marked = bare.replace(room, `${tip}\n  ${room}`);
  for (const pasted of [marked, marked.replace("1500", "1600"), marked.replaceAll("\n", " ")]) {
    const compiled = await runArch(["compile", "-", "--strict", "--json"], { input: pasted });
    expect(compiled.status).toBe(0);
    expect(JSON.parse(compiled.stdout).diagnostics).toMatchObject([{ code, expectation: { span: expect.any(Array) } }]);
    expect((await runArch(["lint", "-", "--hide-expected"], { input: pasted })).stderr).not.toContain("warning[");
  }
  const fixed = await runArch(["lint", "-", "--strict"], { input: clean });
  expect(fixed.status).toBe(0);
  expect(tips(fixed.stderr)).toEqual([]);
});

it("never runs lint just to hide warnings, and keeps the flag off other commands", async () => {
  const r = await runArch(["compile", "-", "--json", "--hide-expected"], { input: single });
  expect(JSON.parse(r.stdout)).toMatchObject({ ok: true, hidden_expected: 0, diagnostics: [] });
  for (const verb of ["score", "preview", "describe", "watch"]) {
    const refused = await runArch([verb, "-", "--hide-expected"], { input: single });
    expect(refused.status).toBe(3);
    expect(refused.stderr).toContain('unknown flag "--hide-expected"');
  }
});

it("counts matches after the other display filters and suggests only a listed code", async () => {
  const input = `plan "No doors" { ${prefix} ${room} }`;
  const args = ["lint", "-", "--strict", "--hide-expected"];
  const whole = await runArch([...args, "--code", "W_NO_ENTRANCE"], { input });
  expect(whole.status).toBe(2);
  expect(whole.stderr).toContain("warning[W_NO_ENTRANCE]");
  expect(whole.stderr).toContain("0 expected warnings hidden.");
  expect(tips(whole.stderr)).toEqual([]);
  const only = await runArch([...args, "--code", code], { input });
  expect(only.stderr).toContain("showing 0 of 3 diagnostics");
  expect(only.stderr.endsWith(footer)).toBe(true);
  const errors = await runArch([...args, "--severity", "error", "--json"], { input });
  expect(JSON.parse(errors.stdout)).toMatchObject({
    ok: false,
    total_diagnostics: 3,
    hidden_expected: 0,
    diagnostics: [],
  });
  const invalid = await runArch(["lint", "--rules", "--hide-expected"]);
  expect(invalid.status).toBe(3);
  expect(invalid.stderr).toContain("--hide-expected");
});

it("preserves stage, intent and next when an assertion fails independently", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "arch-hide-"));
  writeFileSync(join(cwd, "intent.json"), JSON.stringify({ rooms: 2 }));
  const humanArgs = ["validate", "-", "--stage", "drafting", "--intent", "intent.json"];
  const args = [...humanArgs, "--json", "--quiet"];
  const input = single.replace(prefix, `north up\n  ${prefix}`);
  const plain = JSON.parse((await runArch(args, { input, cwd })).stdout);
  expect(plain).toMatchObject({
    ok: false,
    diagnostics: [{ code }],
    at_stage: { stage: "drafting" },
    intent: { ok: false },
  });
  const r = await runArch([...args, "--hide-expected"], { input, cwd });
  expect(r.status).toBe(2);
  expect(JSON.parse(r.stdout)).toEqual({ ...plain, hidden_expected: 1, diagnostics: [] });
  const human = await runArch([...humanArgs, "--hide-expected"], { input, cwd });
  expect(human.stderr.endsWith(footer)).toBe(true);
  expect(human.stderr).not.toContain("warning[");
});

it("reports a multi-page compile once in text and brief JSON", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "arch-pages-"));
  const input = `plan "D" { level 1 { ${floor} } level 2 { ${floor} } }`;
  const args = ["compile", "-", "--strict", "--hide-expected"];
  const r = await runArch([...args, "--json=brief"], { input, cwd });
  expect(r.status, r.stderr).toBe(0);
  expect(JSON.parse(r.stdout)).toMatchObject({
    written: false,
    pages: [{ level: 1 }, { level: 2 }],
    hidden_expected: 2,
    diagnostics: [],
  });
  const text = await runArch([...args, "-o", "floor-{level}.svg"], { input, cwd });
  expect(text.status, text.stderr).toBe(0);
  expect(text.stderr).toBe("2 expected warnings hidden.\n");
  for (const level of [1, 2]) expect(readFileSync(join(cwd, `floor-${level}.svg`), "utf8")).toMatch(/^<svg/);
});

it("counts imported copies independently through rotation, reflection and repeated ids upstairs", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "arch-library-"));
  writeFileSync(
    join(cwd, "unit.arch"),
    `plan "U" { component unit(w) { ${prefix} room id=a at (0,0) size w x 2000 } }`,
  );
  const input = `plan "P" {
    import "unit.arch": unit
    level 1 { place unit(1500) as left at (0,0) rotate 90 place unit(5000) as right at (6000,0) mirror x }
    level 2 { place unit(1500) as left at (0,0) }
  }`;
  writeFileSync(join(cwd, "main.arch"), input);
  for (const path of ["main.arch", "-"]) {
    const r = await runArch(
      ["validate", path, "--hide-expected", "--quiet", "--json", "--code", `${code},W_EXPECT_UNFULFILLED`],
      { input, cwd },
    );
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({
      hidden_expected: 2,
      diagnostics: [{ code: "W_EXPECT_UNFULFILLED", file: "unit.arch", level: 1, instance: "right" }],
    });
  }
});

it("explains eligibility in the CLI and in each warning's catalogue entry", async () => {
  const doc = readFileSync("docs/error-codes.md", "utf8");
  for (const [name, phrase] of [
    [code, `expect ${code} reason`],
    ["W_OPENING_OVERLAP", "door or opening or window"],
    ["W_ROOM_OVERLAP", "cannot be expected"],
    ["W_EXPECT_UNFULFILLED", "cannot be expected"],
    ["W_NO_ENTRANCE", "cannot be expected"],
  ] as const) {
    const text = await runArch(["explain", name.toLowerCase()]);
    expect(text.stdout).toContain(phrase);
    const section = doc.split(`## ${name}\n`)[1]!.split("\n## ")[0]!;
    expect(section).toContain(phrase);
  }
});
