import { count } from "./count.mjs";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "../dist/index.js";
import { cli } from "./cli.mjs";

const temp = mkdtempSync(join(tmpdir(), "arch-rows-"));
const moduleFile = join(temp, "parts.arch");
const caller = join(temp, "main.arch");
const importer = 'plan "Q" { import "parts.arch": B place B() as u at (0,0) }';
async function readCaller() {
  const { status, json } = await cli(["describe", caller, "--import-root", temp, "--json"]);
  return { status, codes: json.diagnostics.map((d) => d.code) };
}
try {
  writeFileSync(caller, importer);
  for (const middle of ["component B() { column at (0,0) size 300x300 }", "north up", "grid 100", ""]) {
    const input = [
      'plan "P" {',
      "  column at (0,0) size 200x200",
      middle,
      "  column at (500,0) size 200x200",
      "  column at (1000,0) size 200x200",
      "}",
    ].join("\n");
    writeFileSync(moduleFile, input);
    const consumerBefore = middle.startsWith("component") && (await readCaller());
    const argv = ["reroll", moduleFile, "--write", "--json"];
    const { status, json: j } = await cli(argv);
    const after = readFileSync(moduleFile, "utf8");
    count(input, middle ? !after.includes(middle) : !after.includes("\n\n"));
    const consumerAfter = middle.startsWith("component") && (await readCaller());
    console.log(
      JSON.stringify({
        input,
        status,
        ok: j.ok,
        wrote: j.wrote,
        applied: j.applied,
        after,
        localSvgEqual: compile(input).svg === compile(after).svg,
        consumerBefore,
        consumerAfter,
      }),
    );
  }
  const loop = [
    'plan "P" {',
    "let i = 0",
    "component B() { column at (0,0) size 300x300 }",
    "while i < 2 {",
    "  column at (i*500,0) size 100x100",
    "  i=i+1",
    "}",
    "}",
  ];
  const input = loop.join("\n");
  writeFileSync(moduleFile, input);
  const consumerBefore = await readCaller();
  const fix = await cli(["fix", moduleFile, "--json"]);
  const after = readFileSync(moduleFile, "utf8");
  count(input, !after.includes("component B"));
  console.log(
    JSON.stringify({
      input,
      status: fix.status,
      after,
      localSvgEqual: compile(input).svg === compile(after).svg,
      consumerBefore,
      consumerAfter: await readCaller(),
    }),
  );
  for (const eol of ["\n", "\r\n", "\r", "mixed"]) {
    const lines = [
      loop[0],
      "let i = # lo",
      "0",
      "while i < # hi",
      "2 {",
      loop[4],
      "  i=i+ # step",
      "1",
      "# tail",
      "}",
      "}",
    ];
    const s = lines
      .map((l, k) => l + (k === lines.length - 1 ? "" : eol === "mixed" ? (k % 2 ? "\r\n" : "\n") : eol))
      .join("");
    const args = ["fix", "-", "-o", "-"];
    const r = await cli(args, s);
    count(
      s,
      ["# lo", "# hi", "# step", "# tail"].some((mark) => !r.stdout.includes(mark)),
    );
    console.log(
      JSON.stringify({
        input: s,
        status: r.status,
        after: r.stdout,
        again: (await cli(args, r.stdout)).stdout === r.stdout,
      }),
    );
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
