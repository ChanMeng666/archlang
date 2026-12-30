/** Source writes keep CR, CRLF, LF and local mixed endings, including beside line comments. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { call, connect } from "../packages/mcp/test/helpers.js";
import {
  applyFixes,
  compile,
  finish,
  format,
  formatChecked,
  makeVirtualWorld,
  parse,
  proveWhileFixes,
  repair,
  reroll,
  resolvePlan,
} from "../src/index.js";
import { lex } from "../src/lexer.js";
import { runArch } from "./helpers/cli.js";
import { sha256 } from "./helpers/digest.js";
import { withTmpDir } from "./helpers/tmp.js";

const room = "room id=r at (0,0) size 3000x3000 uses dining";
const column = "column at (100,100) size 200x200";
const table = "furniture dining_table in r anchor center size 1800x1500 rotate 0";
const settings = ["paper A4 landscape", "scale 1:50", "dims auto all", "schedule rooms"];
const title = 'title { project "P" }';

function elements(source: string) {
  expect(compile(source, { noCache: true }).errors).toEqual([]);
  return resolvePlan(source).ir!.elements.map(({ span: _span, ...element }) => element);
}

async function write(file: string, command: string, ...flags: string[]) {
  const result = await runArch([command, file, ...flags]);
  expect(result.status, result.stderr).toBe(0);
  return readFileSync(file, "utf8");
}

describe("finish writes only the additions (RM9.708)", () => {
  for (const [name, header, dining, comment, post] of [
    ["LF", "\n", "\n", "\n", "\n"],
    ["CRLF", "\r\n", "\r\n", "\r\n", "\r\n"],
    ["CR", "\r", "\r", "\r", "\r"],
    ["mixed", "\n", "\r\n", "\r\n", "\n"],
  ] as const) {
    it.each([false, true])(`round trips ${name} on disk, furnish only = %s`, async (only) => {
      const original = 'plan "P" {' + header + room + dining + "# c" + comment + column + post + "}";
      const before = elements(original);
      expect(before.map((e) => e.kind)).toEqual(["room", "column"]);
      const additions = only ? [table + dining] : [settings.join(header) + header, table + dining, title + post];
      const args = only ? ["--only", "furnish", "--json"] : ["--json"];
      await withTmpDir(async (dir) => {
        const file = join(dir, "p.arch");
        writeFileSync(file, original);
        const out = await write(file, "finish", ...args);
        const expected = original
          .replace(header + room, header + (only ? "" : settings.join(header) + header) + room)
          .replace("# c", table + dining + "# c")
          .replace(post + "}", post + (only ? "" : title + post) + "}");
        expect(readFileSync(file)).toEqual(Buffer.from(expected));
        const after = elements(out);
        expect(after.filter((e) => e.kind !== "furniture")).toEqual(before);
        expect(after.filter((e) => e.kind === "furniture")).toMatchObject([{ category: "dining_table", room: "r" }]);
        // Remove independently specified whole lines, including their exact terminators.
        let restored = out;
        for (const insert of additions) {
          expect(restored).toContain(insert);
          restored = restored.replace(insert, "");
        }
        expect(Buffer.from(restored)).toEqual(Buffer.from(original));
        const again = await runArch(["finish", file, ...args]);
        expect(again.status).toBe(0);
        expect(JSON.parse(again.stdout)).toMatchObject({ changed: false, wrote: false, changes: [] });
        expect(readFileSync(file)).toEqual(Buffer.from(out));
      });
    });
  }

  it.each(["\troom at (0,0) size 1200x1200", " \t  room at (0,0) size 1200x1200 \t", "\t \t"])(
    "keeps blanks inside both braces of %j",
    async (body) => {
      const src = 'plan "P" {' + body + "}";
      await withTmpDir(async (dir) => {
        const file = join(dir, "inline.arch");
        writeFileSync(file, src);
        const out = await write(file, "finish");
        expect(elements(out)).toEqual(elements(src));
        const schedule = body.includes("room") ? "\n  schedule rooms" : "";
        const head = "\n  paper A4 landscape\n  scale 1:50\n  dims auto overall" + schedule;
        const tail = "\n  " + title + "\n";
        expect(out).toContain(head);
        expect(out).toContain(tail);
        const restored = out.replace(tail, "").replace(head + (schedule ? "\n" : ""), "");
        expect(Buffer.from(restored)).toEqual(Buffer.from(src));
        expect(await write(file, "finish")).toBe(out);
      });
    },
  );

  it("quotes a literal CR in the new project title without splitting the string", async () => {
    const src = 'plan "A\\\rB" {\r  # keep\r  ' + column + "\r}";
    await withTmpDir(async (dir) => {
      const file = join(dir, "title.arch");
      writeFileSync(file, src);
      const out = await write(file, "finish");
      expect(out).toContain('title { project "A\\\rB" }');
      expect(out).not.toContain("\n");
      expect(parse(out).plan).toMatchObject({ name: "A\rB", title: { project: "A\rB" } });
      expect(elements(out)).toEqual(elements(src));
      expect(await write(file, "finish")).toBe(out);
    });
  });

  it("takes each storey's own break even when both rooms have the same id", () => {
    const same = room + ' label ""';
    const src =
      'plan "重复" {\r\n  level 0 "Lo" {\r\n    ' + same + '\n  }\n  level 1 "Hi" {\n\t\t' + same + "\r\n  }\n}";
    const out = finish(src).source;
    expect(out).toContain(same + "\n    " + table + "\n  }");
    expect(out).toContain(same + "\r\n\t\t" + table + "\r\n  }");
    expect(compile(out).errors).toEqual([]);
    expect(resolvePlan(out).levels.map((l) => l.ir.elements.map((e) => e.kind))).toEqual([
      ["room", "furniture"],
      ["room", "furniture"],
    ]);
    expect(finish(out).changed).toBe(false);
  });

  it("borrows the break above scale and below paper even away from the header", () => {
    const src = 'plan "P" {\r\n  room at (0,0) size 3000x3000\n';
    const paper = finish(src + "  scale 1:100\r\n}").source;
    expect(paper).toContain("3000x3000\n  paper A4 landscape\n  scale 1:100\r\n");
    const scale = finish(src + "  paper A3 # issued\n}").source;
    expect(scale).toContain("  paper A3 # issued\n  scale 1:50\n");
  });
});

describe("fmt previews the bytes it writes", () => {
  it.each([
    ["LF", "\n", "\n"],
    ["CRLF", "\r\n", "\r\n"],
    ["CR", "\r", "\r"],
    ["mixed", "\n", "\r\n"],
  ] as const)("%s across files, pipes and MCP", async (_, header, statement) => {
    const source = 'plan "P" {' + header + "column at (1m,100) size 200x200" + statement + "}" + header;
    const lf = 'plan "P" {\n  units mm\n\n  column at (1000, 100) size 200x200\n}\n';
    const formatted =
      'plan "P" {' +
      header +
      "  units mm" +
      header +
      header +
      "  column at (1000, 100) size 200x200" +
      statement +
      "}" +
      header;
    expect(format(source)).toBe(lf);
    expect(formatChecked(source)).toEqual({ formatted: lf, parsed: true, diagnostics: [] });
    const report = {
      ok: true,
      parsed: true,
      changed: true,
      formatted,
      source_hash: sha256(source),
      output_hash: sha256(formatted),
    };
    const client = await connect();
    try {
      await withTmpDir(async (dir) => {
        const file = join(dir, "fmt.arch");
        writeFileSync(file, source);
        expect((await runArch(["fmt", file])).stdout).toBe(formatted);
        expect(JSON.parse((await runArch(["fmt", file, "--json"])).stdout)).toEqual(report);
        expect((await runArch(["fmt", "-"], { input: source })).stdout).toBe(formatted);
        const preview = await runArch(["fmt", "-", "--json"], { input: source });
        expect(preview.status).toBe(0);
        expect(JSON.parse(preview.stdout)).toEqual(report);
        expect(await call(client, "fmt", { source })).toEqual(report);
        const written = await runArch(["fmt", file, "--write", "--json"]);
        expect(written.status).toBe(0);
        expect(JSON.parse(written.stdout)).toMatchObject({ changed: true, written_hash: report.output_hash });
        expect(readFileSync(file)).toEqual(Buffer.from(formatted));
        const after = await runArch(["fmt", file, "--json"]);
        expect(after.status).toBe(0);
        const clean = { ...report, changed: false, source_hash: report.output_hash };
        expect(JSON.parse(after.stdout)).toEqual(clean);
        expect(await call(client, "fmt", { source: formatted })).toEqual(clean);
        const again = await runArch(["fmt", file, "--write", "--json"]);
        expect(again.status).toBe(0);
        expect(JSON.parse(again.stdout)).toMatchObject({ changed: false });
        expect(readFileSync(file)).toEqual(Buffer.from(formatted));
      });
    } finally {
      await client.close();
    }
  });

  it.each([
    ["first", "\r\n", "\n"],
    ["last", "\n", "\r\n"],
  ])("keeps CRLF on the %s of two comments that become identical (RM9.744)", (_, first, last) => {
    const src =
      'plan "Test" {\n  units mm\n\n# Note' +
      first +
      "  column at (0, 0) size 100x100\n  # Note" +
      last +
      "  column at (500, 0) size 100x100\n}\n";
    const expected = src.replace("\n# Note", "\n  # Note");
    const lf = expected.replaceAll("\r\n", "\n");
    expect(format(src)).toBe(lf);
    expect(format(src, { checked: true })).toEqual({ parsed: true, diagnostics: [], formatted: lf });
    expect(formatChecked(src)).toEqual({ parsed: true, diagnostics: [], formatted: lf });
    for (const input of [src, expected]) {
      expect(formatChecked(input, { preserveLineEndings: true })).toEqual({
        parsed: true,
        diagnostics: [],
        formatted: expected,
      });
    }
    expect(elements(expected)).toEqual(elements(src));
  });

  it("aligns repeated comments against a final brace without a terminator (RM9.744)", () => {
    const head = 'plan "T" {\n  units mm\n\n  column at (0, 0) size 100x100\n';
    const src = head + "# same\r\n  # same\n}";
    const expected = head + "  # same\r\n  # same\n}\n";
    for (const input of [src, expected]) {
      const result = formatChecked(input, { preserveLineEndings: true });
      expect(result.parsed).toBe(true);
      expect(JSON.stringify(result.formatted.slice(head.length))).toBe(JSON.stringify(expected.slice(head.length)));
      expect(result.formatted).toBe(expected);
    }
  });

  it("anchors interior runs even with changes at both ends and a new blank after units", () => {
    const src =
      'plan "Test" {\n  units mm\n# same\n  column at (0, 0) size 100x100\r\n' +
      "  # same\r\n  # same\n  column at (500, 0) size 100x100\n# same\r\n}\n";
    const expected =
      'plan "Test" {\n  units mm\n\n  # same\n  column at (0, 0) size 100x100\r\n' +
      "  # same\r\n  # same\n  column at (500, 0) size 100x100\n  # same\r\n}\n";
    for (const input of [src, expected]) {
      expect(formatChecked(input, { preserveLineEndings: true })).toEqual({
        parsed: true,
        diagnostics: [],
        formatted: expected,
      });
    }
  });

  it("matches back from a unique line when an earlier statement splits", () => {
    const header = 'plan "Test" {\n  units mm\n\n';
    const a = "  column at (0, 0) size 100x100";
    const b = "column at (500, 0) size 100x100";
    const anchor = "  # same\r\n  column at (1000, 0) size 100x100\n";
    const src = header + "# same\n" + a + " " + b + "\n" + anchor + "# last\n}\n";
    const expected = header + "  # same\n" + a + "\n  " + b + "\n" + anchor + "  # last\n}\n";
    expect(formatChecked(src, { preserveLineEndings: true })).toEqual({
      parsed: true,
      diagnostics: [],
      formatted: expected,
    });
    expect(elements(expected)).toEqual(elements(src));
  });

  it("reserves unchanged column endings before splitting an earlier pair on one line", () => {
    const header = 'plan "P" {\n  units mm\n\n';
    const first = "  column at (0, 0) size 200x200";
    const second = "column at (500, 0) size 200x200";
    const tail = "  column at (1000, 0) size 200x200\r\n  column at (1500, 0) size 200x200\n}\n";
    const source = header + first + " " + second + "\n" + tail;
    const formatted = header + first + "\n  " + second + "\n" + tail;
    for (const input of [source, formatted]) {
      expect(formatChecked(input, { preserveLineEndings: true })).toEqual({ formatted, parsed: true, diagnostics: [] });
    }
  });

  it("keeps a mixed blank with its room when fmt adds a blank after units", () => {
    const src = 'plan "P" {\n  units mm\n  room at (0,0) size 3000x3000\n\r\n  column at (100,100) size 200x200\n}';
    const formatted =
      'plan "P" {\n  units mm\n\n  room at (0, 0) size 3000x3000\n\r\n  column at (100, 100) size 200x200\n}\n';
    for (const input of [src, formatted]) {
      expect(formatChecked(input, { preserveLineEndings: true })).toEqual({ formatted, parsed: true, diagnostics: [] });
    }
  });
});

describe("source between loop rewrite spans (RM9.744)", () => {
  const world = makeVirtualWorld({ "x.arch": 'plan "Lib" { component a() { column at (0, 0) size 100x100 } }' });
  const spare = "component spare(x) { column at (x, 0) size 300x300 }";
  const declarations = [spare, 'import "x.arch": a', "units mm"];
  const body = "column at (i * 500, 0) size 100x100";
  const prefix = 'expect W_ROOM_TOO_SMALL reason "ok"';
  const small = "room at (i * 4000, 0) size 1500x2000";
  const hidden = "if show { column at (0, 2000) size 100x100 }";

  function checkLoop(src: string) {
    const result = compile(src, { world });
    expect(result.errors).toEqual([]);
    expect(result.diagnostics.map((d) => d.code)).toEqual(["W_WHILE_DEPRECATED"]);
  }

  it("declines a while fix across plan declarations, including a component used only in a dead branch", () => {
    for (const gap of declarations) {
      for (const after of gap === spare ? ["", "if false { spare(0) }"] : [""]) {
        const src = `plan "T" {\nlet i = 0\n${gap}\nwhile i < 3 {\n${body}\ni = i + 1\n}\n${after}\n}`;
        checkLoop(src);
        expect(proveWhileFixes(src, { world }), `fix across ${gap}`).toHaveLength(0);
      }
    }
  });

  it("declines a reroll across a plan declaration in either gap", () => {
    const columns = [0, 4000, 8000].map((x) => `column at (${x}, 0) size 300x300`);
    for (const gap of declarations) {
      for (const i of [1, 2]) {
        const rows = [...columns];
        rows.splice(i, 0, gap);
        const src = ['plan "T" {', ...rows, "}"].join("\n");
        expect(compile(src, { world }).errors).toEqual([]);
        expect(reroll(src, { world }), `reroll across ${gap}`).toHaveLength(0);
      }
    }
  });

  it("declines to append an inline statement to a carried comment", () => {
    const src = `plan "T" {\nlet show = false\nlet i = 0 # bay\nwhile i < 3 { ${hidden}\n${body}\ni = i + 1\n}\n}`;
    checkLoop(src);
    expect(proveWhileFixes(src), "carried comment would hide if").toHaveLength(0);
  });

  it("declines to skip an expect prefix before a comment on the opening line", () => {
    const src = `plan "T" {\nlet i = 0\nwhile i < 3 { ${prefix} # note\n${small}\ni = i + 1\n}\n}`;
    checkLoop(src);
    expect(proveWhileFixes(src), "carried comment would drop expect").toHaveLength(0);
  });

  it("preserves every non-header, non-increment token in generated plans", () => {
    function tokens(text: string) {
      const result = lex(text);
      expect(result.errors).toEqual([]);
      return result.tokens.map((t) => text.slice(t.start, t.end));
    }
    const cases = fc.record({
      count: fc.integer({ min: 2, max: 5 }),
      order: fc.shuffledSubarray(declarations, { minLength: declarations.length }),
      eol: fc.constantFrom("\n", "\r", "\r\n"),
    });
    for (const { count, order, eol } of fc.sample(cases, { seed: 744, numRuns: 3 })) {
      // Construct the expected stream from the generated fragments, independently
      // of parser spans. Exercise both accepted and refused edits for every draw.
      for (const mode of ["gap", "inline", "prefix", "safe", "comment"]) {
        const top = ['plan "T" {', "let show = false", ...(mode === "gap" ? [] : order)];
        const init = mode === "inline" ? "let i = 0 # bay" : "let i = 0";
        const gap = mode === "gap" ? order : mode === "comment" ? ["# units mm", ""] : [];
        const opening = mode === "prefix" ? prefix + " # note" : mode === "comment" ? "" : hidden;
        const rest = [...(mode === "prefix" ? [] : [prefix]), small, body];
        const tail = ["# tail", "}", "if show { spare(0) a() }", "}"];
        const src = [...top, init, ...gap, `while i < ${count} { ${opening}`, ...rest, "i = i + 1", ...tail].join(eol);
        checkLoop(src);
        const fixes = proveWhileFixes(src, { world }).map((p) => p.fix);
        const { output } = applyFixes(src, fixes);
        const safe = mode === "safe" || mode === "comment";
        const expected = safe ? [...top, `for i in 0..${count} { ${opening}`, ...rest, ...tail].join(eol) : src;
        expect(tokens(output), `retained tokens in ${mode}`).toEqual(tokens(expected));
        expect(fixes).toHaveLength(safe ? 1 : 0);
        expect(compile(output, { world }).errors).toEqual([]);
      }
    }
  });
});

describe("comment preservation across automatic rewrites (RM9.744)", () => {
  function comments(text: string) {
    expect(compile(text).errors).toEqual([]);
    return parse(text)
      .plan!.comments!.map((c) => c.text)
      .sort();
  }

  const loop = [
    "  let i = 0",
    "  while i < 3 {",
    "    column at (i * 500, 0) size 100x100",
    "    i = i + 1",
    "    # Leave clearance",
    "",
    "  }",
  ];
  for (const [name, a, b] of [
    ["LF", "\n", "\n"],
    ["CR", "\r", "\r"],
    ["CRLF", "\r\n", "\r\n"],
    ["mixed", "\r\n", "\n"],
  ] as const) {
    it(`drops only the increment line from the body, including its own break (${name})`, async () => {
      const rows = ['plan "Test" {', ...loop, "}"];
      const src = rows.map((row, i) => row + (i === rows.length - 1 ? "" : i % 2 ? b : a)).join("");
      const expected =
        'plan "Test" {' +
        a +
        "  for i in 0..3 {" +
        a +
        "    column at (i * 500, 0) size 100x100" +
        b +
        "    # Leave clearance" +
        b +
        a +
        "  }" +
        b +
        "}";
      await withTmpDir(async (dir) => {
        const file = join(dir, "tail.arch");
        writeFileSync(file, src);
        const out = await write(file, "fix");
        expect(out).toBe(expected);
        expect(compile(out).svg).toBe(compile(src).svg);
        expect(compile(out).diagnostics).toEqual([]);
        expect(await write(file, "fix")).toBe(expected);
      });
    });
  }

  it.each(["    i = i + # step\n      1", "    i = i + 1 # step", "    column at (0, 500) size 100x100 i = i + 1"])(
    "declines to drop a shared or commented increment line: %s",
    async (increment) => {
      const src = ['plan "Test" {', ...loop, "}"].join("\n").replace("    i = i + 1", increment);
      expect(compile(src).errors).toEqual([]);
      expect(compile(src).diagnostics.map((d) => d.code)).toContain("W_WHILE_DEPRECATED");
      await withTmpDir(async (dir) => {
        const file = join(dir, "unsafe.arch");
        writeFileSync(file, src);
        expect(await write(file, "fix")).toBe(src);
      });
    },
  );

  it.each([
    ["while", loop, ["fix"]],
    ["while with a padded brace", ["  let i = 0 # bay", "  while i < 3 { \t", ...loop.slice(2)], ["fix"]],
    [
      "while with comments in the initial value and condition",
      ["  let i = # initial", "    0", "  while i < # stop", "    3 { # repeated", ...loop.slice(2)],
      ["fix"],
    ],
    ["extract-let", ["  room id=r at (0,0) size 4000x3000 # width"], ["fix", "--refactor", "extract-let:D=3000@all"]],
    ["inline-let", ["  let D = 3000 # D", "  room id=r at (0,0) size 4000 x D"], ["fix", "--refactor", "inline-let:D"]],
    [
      "relative-room",
      [
        '  room id=a at (0,0) size 3000x3000 label ""',
        '  room id=b at (3000,0) size 2000x3000 label "" # at (3000,0)',
        "  walls from rooms exterior 200 partition 100",
        "  door on a.left at center width 900",
        "  door between a and b at center width 900",
      ],
      ["fix", "--refactor", "relative-room:b"],
    ],
    ["reroll", [0, 4000, 8000].map((x) => `  column at (${x},0) size 300x300`), ["reroll", "--write"]],
  ] as const)("%s preserves the multiset of comment texts", async (_, body, [command, ...flags]) => {
    const src = ['plan "房间 #1" {', "  # 重复", ...body, "  # 重复", "}"].join("\r\n");
    await withTmpDir(async (dir) => {
      const file = join(dir, "comments.arch");
      writeFileSync(file, src);
      const out = await write(file, command, ...flags);
      expect(out).not.toBe(src);
      expect(comments(out)).toEqual(comments(src));
      expect(compile(out).svg).toBe(compile(src).svg);
    });
  });
});

describe("other source writers", () => {
  it.each(["\n", "\r\n", "\r"])("fmt and repair write back %j and keep the column after a comment", async (eol) => {
    const src = [
      'plan "P" {',
      "wall id=w exterior thickness 100 { (0,0) (5000,0) (5000,5000) (0,5000) close }",
      "room id=r at (0,0) size 5000x5000",
      "furniture id=f bed at (-200,1000) size 1500x2000",
      "# keep",
      "column at (4000,4000) size 200x200",
      "}",
    ].join(eol);
    await withTmpDir(async (dir) => {
      const file = join(dir, "plan.arch");
      writeFileSync(file, src);
      const formatted = await write(file, "fmt", "--write");
      expect(formatted).toContain("  # keep" + eol + "  column");
      expect(formatted.replaceAll(eol, "")).not.toMatch(/[\r\n]/);
      expect(compile(formatted).svg).toBe(compile(src).svg);
      expect(await write(file, "fmt", "--write")).toBe(formatted);
      const repaired = await write(file, "repair", "-o", file);
      expect(repaired).toContain("bed at (50, 1000)");
      expect(repaired.replaceAll(eol, "")).not.toMatch(/[\r\n]/);
      expect(elements(repaired).some((e) => e.kind === "column")).toBe(true);
      expect(await write(file, "repair", "-o", file)).toBe(repaired);
    });
  });

  it("previews the exact bytes and revision repair writes, including mixed endings (RM9.772)", async () => {
    await withTmpDir(async (dir) => {
      const file = join(dir, "p.arch");
      const out = join(dir, "out.arch");
      for (const eol of ["\r\n", "\r", "\n", "mixed"]) {
        const source = [
          'plan "客厅" {',
          "wall exterior thickness 200 { (0,0) (3000,0) }",
          "furniture sofa at (800,50) size 1200x700",
          "}",
          "",
        ].join(eol === "mixed" ? "\r\n" : eol);
        const input = eol === "mixed" ? source.replace("700\r\n", "700\n") : source;
        writeFileSync(file, input);
        const preview = await runArch(["repair", file, "--json"]);
        expect(preview.status).toBe(0);
        expect(readFileSync(file, "utf8")).toBe(input);
        expect((await runArch(["repair", file, "-o", out])).status).toBe(0);
        const bytes = readFileSync(out);
        const written = bytes.toString("utf8");
        expect(written).toBe(input.replace("(800,50)", "(800,100)"));
        expect(JSON.parse(preview.stdout)).toMatchObject({
          changed: true,
          source_hash: sha256(input),
          source: written,
          output_hash: sha256(bytes),
        });
      }
    });
  });

  it("fmt retains every break in a long run of identical comments in order", async () => {
    const notes = "  # same\r\n  # same\n".repeat(2048);
    const src = 'plan "P" {\n' + notes + "  " + column + "\r\n}";
    const expected = 'plan "P" {\n  units mm\n\n' + notes + "  column at (100, 100) size 200x200\r\n}\r\n";
    await withTmpDir(async (dir) => {
      const file = join(dir, "notes.arch");
      writeFileSync(file, src);
      expect(await write(file, "fmt", "--write")).toBe(expected);
      expect(elements(expected)).toEqual(elements(src));
      expect(await write(file, "fmt", "--write")).toBe(expected);
    });
  });

  it.each([
    ["CRLF", "\r\n", "\r\n", "\r\n"],
    ["CR", "\r", "\r", "\r"],
    ["mixed", "\n", "\r\n", "\r"],
  ])("repair -o leaves every byte except the moved coordinate on %s input", async (_, a, b, c) => {
    const src =
      'plan "P" {' +
      a +
      " wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }" +
      b +
      "room id=r at (0,0) size 4m x 4m" +
      c +
      "   furniture bed at (500,0) size 1500x2000 # retained" +
      b +
      "}";
    await withTmpDir(async (dir) => {
      const file = join(dir, "input.arch");
      const target = join(dir, "output.arch");
      writeFileSync(file, src);
      const result = await runArch(["repair", file, "-o", target]);
      expect(result.status, result.stderr).toBe(0);
      const expected = src.replace("(500,0)", "(500,100)");
      expect(readFileSync(target)).toEqual(Buffer.from(expected));
      expect(readFileSync(file)).toEqual(Buffer.from(src));
      expect(compile(expected).errors).toEqual([]);
      const json = await runArch(["repair", file, "--json"]);
      expect(JSON.parse(json.stdout).source).toBe(expected);
      expect(repair(src).source).toBe(expected);
      const client = await connect();
      try {
        expect(await call(client, "repair", { source: src })).toMatchObject({
          ok: true,
          changed: true,
          source: expected,
        });
      } finally {
        await client.close();
      }
    });
  });

  it("fmt refuses an unsafe reprint and repair leaves the escaped CR in the name untouched", async () => {
    const src = [
      'plan "A\\\rB" {',
      "wall id=w exterior thickness 100 { (0,0) (5000,0) (5000,5000) (0,5000) close }",
      "room id=r at (0,0) size 5000x5000",
      "furniture id=f bed at (-200,1000) size 1500x2000",
      "}",
    ].join("\r");
    await withTmpDir(async (dir) => {
      const file = join(dir, "literal.arch");
      writeFileSync(file, src);
      expect(formatChecked(src, { preserveLineEndings: true })).toMatchObject({
        parsed: false,
        refusal: "readback",
        lineEndingConflict: true,
        formatted: src,
      });
      const result = await runArch(["fmt", file, "--write", "--json"]);
      expect(result.status).toBe(2);
      expect(JSON.parse(result.stdout)).toMatchObject({ changed: false, refusal: "readback" });
      expect(readFileSync(file, "utf8")).toBe(src);
      const expected = src.replace("(-200,1000)", "(50,1000)");
      const preview = await runArch(["repair", file, "--json"]);
      expect(preview.status).toBe(0);
      expect(readFileSync(file, "utf8")).toBe(src);
      const repair = await runArch(["repair", file, "-o", file]);
      expect(repair.status, repair.stderr).toBe(0);
      const bytes = readFileSync(file);
      expect(bytes).toEqual(Buffer.from(expected));
      expect(JSON.parse(preview.stdout)).toMatchObject({
        ok: true,
        changed: true,
        source: expected,
        source_hash: sha256(src),
        output_hash: sha256(bytes),
      });
    });
  });

  it("refuses a changed preview and in-place write when the plan still exceeds the drawing limit", async () => {
    const src = [
      'plan "P" {',
      `notes "${"y".repeat(20_000)}"`,
      "wall exterior thickness 200 { (0,0) (3000,0) }",
      "furniture sofa at (800,50) size 1200x700",
      "}",
    ].join("\r\n");
    expect(repair(src).source).toBe(src.replace("(800,50)", "(800,100)"));
    await withTmpDir(async (dir) => {
      const file = join(dir, "limit.arch");
      writeFileSync(file, src);
      const preview = await runArch(["repair", file, "--json"]);
      expect(preview.status).toBe(2);
      expect(JSON.parse(preview.stdout)).toMatchObject({
        ok: false,
        changed: false,
        changes: [],
        unresolved: [{ reason: expect.stringContaining("E_DRAWING_LIMIT") }],
        source: src,
        source_hash: sha256(src),
        output_hash: sha256(src),
      });
      const write = await runArch(["repair", file, "-o", file]);
      expect(write.status).toBe(2);
      expect(write.stderr).toContain("E_DRAWING_LIMIT");
      expect(readFileSync(file)).toEqual(Buffer.from(src));
    });
  });

  it("fix carries the comment into a counted loop without introducing LF", async () => {
    const src = [
      'plan "P" {',
      "  let i = 0 # keep",
      "  while i < 3 {",
      "    column at (i * 300, 0) size 100x100",
      "    i = i + 1",
      "  }",
      "}",
    ].join("\r");
    await withTmpDir(async (dir) => {
      const file = join(dir, "loop.arch");
      writeFileSync(file, src);
      const out = await write(file, "fix");
      expect(out).toContain("for i in 0..3 {\r    # keep\r    column");
      expect(out).not.toContain("\n");
      expect(compile(src).diagnostics.map((d) => d.code)).toContain("W_WHILE_DEPRECATED");
      expect(compile(out).diagnostics).toEqual([]);
      expect(compile(out).svg).toBe(compile(src).svg);
      expect(await write(file, "fix")).toBe(out);
    });
  });

  it("extract-let follows the break above the comment attached to the first use", async () => {
    const src = 'plan "P" {\r\n  grid 100\n  # note\r\n  room id=r at (0,0) size 4000x3000\r\n}';
    await withTmpDir(async (dir) => {
      const file = join(dir, "binding.arch");
      writeFileSync(file, src);
      const out = await write(file, "fix", "--refactor", "extract-let:D=3000@all");
      expect(out).toBe(src.replace("  # note", "  let D = 3000\n  # note").replace("4000x3000", "4000 x D"));
      expect(compile(out).svg).toBe(compile(src).svg);
      expect(compile(out.replace("D = 3000", "D = 3200")).svg).toBe(compile(src.replace("3000", "3200")).svg);
    });
  });

  it.each(["\r", "\n"])("reroll takes %j from before the run and leaves the following comment", async (eol) => {
    const first = eol === "\n" ? "\r\n" : eol;
    const src =
      'plan "P" {' +
      first +
      [
        "  units mm",
        "  column at (0,0) size 300x300",
        "  column at (4000,0) size 300x300",
        "  column at (8000,0) size 300x300",
        "  # after",
        "}",
      ].join(eol);
    await withTmpDir(async (dir) => {
      const file = join(dir, "row.arch");
      writeFileSync(file, src);
      const out = await write(file, "reroll", "--write");
      expect(out).toContain(
        ["  for i in 0..3 {", "    column at (i * 4000, 0) size 300x300", "  }", "  # after"].join(eol),
      );
      expect(compile(out).errors).toEqual([]);
      expect(compile(out).svg).toBe(compile(src).svg);
      expect(await write(file, "reroll", "--write")).toBe(out);
    });
  });
});
