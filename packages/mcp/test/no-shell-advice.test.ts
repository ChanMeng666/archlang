/**
 * No reply of this server tells its caller to run a command (RM9.1067): an MCP client has tools and may have no shell.
 *
 * Nothing here lists codes or sentences. What a command looks like is read from the CLI's own manifest, every catalogue
 * entry is asked for through `explain`, and every string literal of the core and of both servers is read from the
 * source, so advice written tomorrow is held to the same rule. `src/wording.ts` has the words.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";
import { buildManifest, ERROR_CATALOG, lintReport } from "../../../src/index.js";
import { replyText, toolWords } from "../src/wording.js";
import { call, connect } from "./helpers.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const COMMANDS = buildManifest("0.0.0").commands.flatMap((c) => [c.name, ...(c.aliases ?? [])]);

/** A program to start, a command of the CLI's, or a flag. */
const SHELL = new RegExp(
  [
    String.raw`\bnpx\b`,
    String.raw`\bnpm (?:i|install|run|exec)\b`,
    `\\barch(?:lang)? (?:${COMMANDS.join("|")})\\b`,
    String.raw`(?:^|[^\w-])--[a-z]`,
    "`[^`]* -[a-z]\\b[^`]*`",
  ].join("|"),
);

/** Every sentence in `value`, apart from a plan's own text. */
function strings(value: unknown, key = ""): string[] {
  if (["source", "example", "fixed", "formatted", "output", "newText"].includes(key)) return [];
  if (typeof value === "string") return [value];
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) => strings(v, Array.isArray(value) ? key : k));
}

/** Files whose words no MCP reply holds. */
const ELSEWHERE: readonly (readonly [RegExp, string])[] = [
  [/^src\/cli(\/|\.ts$)|^src\/manifest\.ts$/, "the command line and its reference"],
  [/^src\/lsp/, "the editor's hovers"],
  [/^src\/import\/openplan3d\.ts$/, "the command line's importer, which no tool calls"],
  [/^src\/geometry\/clipper\.ts$/, "a test oracle's loader"],
  [/^packages\/mcp\/src\/server\.ts$/, "the program's own --help"],
  [/^src\/backends\/png\.ts$/, "a width out of range is clamped first"],
  [/^src\/optional-import\.ts$/, "a missing renderer has this server's own sentence, and no tool writes a PDF"],
  [/^src\/error-catalog/, "read through `explain` instead"],
];

const sources = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(`${dir}/${e.name}`) : e.name.endsWith(".ts") ? [`${dir}/${e.name}`] : [],
  );

/** The literals of a file, a hole written as `x`. What a tool, a flag or a schema describes is listed and not replied. */
function literals(file: string): string[] {
  const text = readFileSync(join(ROOT, file), "utf8");
  if (!SHELL.test(text)) return [];
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isPropertyAssignment(n) && ["description", "cli"].includes(n.name.getText())) return;
    if (ts.isStringLiteralLike(n)) out.push(n.text);
    else if (ts.isTemplateExpression(n))
      out.push(n.head.text + n.templateSpans.map((s) => `x${s.literal.text}`).join(""));
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
  return out;
}

it("knows a command when it sees one", () => {
  for (const said of ["run `npx x`", "npm i x", "`archlang fix`", "pass `--unsafe`", "(--unsafe)", "`compile -f json`"])
    expect(said).toMatch(SHELL);
  for (const said of ["the `fix` tool", "`unsafe:true`", "a 3-by-4 room", "the ArchLang command line", "a — b"])
    expect(said).not.toMatch(SHELL);
});

it("explains every code without a command, and the catalogue keeps its own words", async () => {
  const client = await connect();
  const reworded: string[] = [];
  for (const [code, entry] of Object.entries(ERROR_CATALOG)) {
    const out = (await call(client, "explain", { code })).entry as typeof entry;
    for (const said of strings(out)) expect(said, code).not.toMatch(SHELL);
    expect(out.example, code).toBe(entry.example);
    if (out.fix !== entry.fix || out.cause !== entry.cause) {
      reworded.push(code);
      // Only a sentence that named a command is touched.
      expect(`${entry.fix} ${entry.cause}`, code).toMatch(SHELL);
    }
  }
  expect(reworded.length).toBeGreaterThan(30);
});

it("leaves no command in any sentence the core or a server can put in a reply", () => {
  const files = ["src", "packages/mcp/src", "packages/mcp-worker/src"]
    .flatMap(sources)
    .filter((f) => !ELSEWHERE.some(([re]) => re.test(f)));
  let read = 0;
  const left: string[] = [];
  for (const file of files)
    for (const text of literals(file)) {
      if (!SHELL.test(text)) continue;
      read++;
      const said = toolWords(text);
      if (SHELL.test(said)) left.push(`${file}: ${said}`);
    }
  expect(left).toEqual([]);
  // The scan reads what it is meant to: these sentences exist.
  expect(read).toBeGreaterThan(10);
});

it("replies to broken and refused calls in the tools' own words", async () => {
  const client = await connect();
  const steep = `plan "S" {
  level 0 height 3000 { wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    stair id=s at (1000,1000) size 1000x1500 dir up }
  level 1 height 3000 { wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    stair id=s at (1000,1000) size 1000x1500 dir down }
}`;
  const flat = `plan "A" {\n  let W = 3000\n  room id=a at (0,0) size W x 3000\n}`;
  const noLet = 'plan "A" { room at (0,0) size 3000x3000 }';
  const calls: [string, Record<string, unknown>][] = [
    ["compile", { source: 'plan "A" { rom }' }],
    ["validate", { source: 'plan "A" { rom }' }],
    ["repair", { source: 'plan "A" { rom }' }],
    ["lint", { source: steep }],
    ["validate", { source: steep, strict: true }],
    ["impact", { source: flat, set: "Q=1" }],
    ["impact", { source: flat, set: "W=x" }],
    ["impact", { source: noLet, set: "W=1" }],
    ["describe", { source: flat, select: "sources" }],
    ["describe", { source: flat, select: "stairs" }],
    ["compile", { source: 'plan "A" { roof overhang 300 room at (0,0) size 3000x3000 }', overlay: "headroom" }],
  ];
  for (const [tool, args] of calls)
    for (const said of strings(await call(client, tool, args))) expect(said, tool).not.toMatch(SHELL);
  // The lint warning above is one whose hint names the CLI's flag: the case is not empty.
  expect(strings(lintReport(steep)).some((s) => SHELL.test(s))).toBe(true);
});

it("rewords sentences alone, never a plan's text or a name", () => {
  const source = '# run `archlang fix --unsafe`\nplan "`archlang fix`" {}';
  const reply = { source, label: "`archlang fix`", fix: "Use `archlang fix`.", hints: ["`--lock`", 3], n: 1 };
  expect(JSON.parse(replyText(reply))).toEqual({ ...reply, fix: "Use the `fix` tool.", hints: ["`lock`", 3] });
  const plain = { ok: true, message: "a — b", list: [1, "x"] };
  expect(replyText(plain, 2)).toBe(JSON.stringify(plain, null, 2));
});
