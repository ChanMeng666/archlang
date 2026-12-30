/**
 * RM9.525: the formatter keeps every comment once, and in its block for the statement blocks, `title`, `axes`, `strip` and a wall's points.
 *
 * An `if … else` printed each block's comments in both, so every `fmt` doubled them; the comments of
 * a `title` and an `axes` block vanished; those of a `strip` and of a wall's points left their block.
 * A comment inside a setting such as `site`, `theme` or `style` stays inside that setting. A standalone
 * note immediately above a setting moves with it. A blank separates a file note from the setting.
 * This suite checks block membership for the constructs tracked by placedComments below.
 * The laws: a formatted file holds the comments it held, the same text in the same block, and
 * formatting it again changes no byte. They hold over every `.arch` file of the repository, over
 * every example of the error catalogue, and over the examples with a comment put after every token.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, ERROR_CATALOG, format, formatChecked } from "../src/index.js";
import { formatPlan } from "../src/format.js";
import type { Statement } from "../src/ast.js";
import { lex } from "../src/lexer.js";
import { parse } from "../src/parser.js";
import { repair } from "../src/repair.js";
import { exampleNames } from "./helpers/corpus.js";

const plan = (...lines: string[]): string => `plan "P" {\n  units mm\n  north up\n\n  ${lines.join("\n  ")}\n}\n`;
/** Every comment's text, sorted: the formatter may move one, never add, drop or change one. */
const commentsOf = (src: string): string[] =>
  lex(src)
    .comments.map((c) => c.text.trimEnd())
    .sort();

/**
 * Every comment with the blocks it stands in, sorted: each block by its place among its siblings, an
 * `if`'s two apart. `title` and `axes` are blocks too; a construct whose comments are allowed to move
 * out of it is not one here.
 */
function placedComments(src: string): string[] {
  const { plan: ast } = parse(src);
  const { comments, tokens } = lex(src);
  const at: Array<{ start: number; end: number; name: string }> = [];
  const add = (span: { start: number; end: number }, name: string): void => void at.push({ ...span, name });
  /** The `else` of an `if` statement: the last one outside every brace of it. */
  const elseOf = (span: { start: number; end: number }): number => {
    let depth = 0;
    let found = span.end;
    for (const t of tokens) {
      if (t.start < span.start || t.start >= span.end) continue;
      if (t.type === "lcurly") depth++;
      else if (t.type === "rcurly") depth--;
      else if (depth === 0 && t.value === "else") found = t.start;
    }
    return found;
  };
  const walk = (body: readonly Statement[], path: string): void =>
    body.forEach((s, i) => {
      const name = `${path}/${s.kind}${i}`;
      if (s.kind === "if") {
        const mid = s.else ? elseOf(s.span!) : s.span!.end;
        add({ start: s.span!.start, end: mid }, `${name}.then`);
        if (s.else) add({ start: mid, end: s.span!.end }, `${name}.else`);
        walk(s.then, `${name}.then`);
        walk(s.else ?? [], `${name}.else`);
      } else if ("body" in s && Array.isArray(s.body)) {
        add(s.span!, name);
        walk(s.body as Statement[], name);
      } else if (s.kind === "strip" || (s.kind === "wall" && !s.relation) || (s.kind === "stair" && s.pieces))
        add(s.span!, name);
    });
  walk(ast!.body, "");
  for (const c of ast!.components.values()) {
    add(c.span!, c.name);
    walk(c.body, c.name);
  }
  if (ast!.title?.span) add(ast!.title.span, "title");
  if (ast!.axes?.span) add(ast!.axes.span, "axes");
  return comments
    .map((c) => {
      const inside = at.filter((b) => b.start < c.span.start && c.span.start < b.end).map((b) => b.name);
      return `${inside.sort().join(" ")}: ${c.text.trimEnd()}`;
    })
    .sort();
}

describe("a comment stays in the block it was written in", () => {
  const ROOM = "room id=r at (0, 0) size 4000x3000";
  /** Each is already canonical, so formatting it is the identity. */
  const canonical: Record<string, string> = {
    "if … else": plan(
      ROOM,
      "if 1 > 0 {",
      "  # keep the desk here",
      "  furniture desk at (500, 500) size 1200x600  # by the window",
      "  # end of the first",
      "} else {",
      "  # fallback bed",
      "  furniture bed at (500, 500) size 1500x2000",
      "  # end of the second",
      "}",
    ),
    "if … else nested in both blocks": plan(
      "for i in 0..2 {",
      "  if i > 0 {",
      "    # a",
      "    if i > 1 {",
      "      # b",
      "    } else {",
      "      # c",
      "    }",
      "  } else {",
      "    if i > 1 {",
      "      # d",
      "    } else {",
      "      # e",
      "    }",
      "  }",
      "}",
    ),
    axes: plan("axes {", "  # structural grid", "  x at 0, 4000  # bays", "  # depth", "  y at 0", "  # end", "}"),
    title: plan("title {", "  # signed off by J. Lee", '  project "P"  # client', '  date "2026"', "  # end", "}"),
    "a title of comments alone": plan("title {", "  # nothing yet", "}"),
    strip: plan(
      "strip right at (0, 0) gap 100 height 3000 {",
      "  # first",
      "  room id=a size 3000  # wide",
      "  room id=b size 2000",
      "  # last",
      "}",
    ),
    "a wall's points": plan(
      "wall id=w exterior thickness 200 {",
      "  # north",
      "  (0, 0)",
      "  (4000, 0)  # corner",
      "  arc (4000, 3000) radius 2000 cw  # bay",
      "  # south",
      "  (0, 3000)",
      "  close",
      "  # end",
      "}",
    ),
  };
  // An `if` expression in the condition has blocks of its own (review of #2405, B1).
  const COND = "if if i > 0 { 1 } else { 0 } > 0 {";
  canonical["a condition that holds an `if` expression, a loop inside"] = plan(
    "for i in 0..2 {",
    `  ${COND}`,
    "    for j in 0..2 {",
    "      # a",
    "      column at (j * 1000, 0) size 200x200",
    "    }",
    "  } else {",
    "    column at (0, 500) size 200x200",
    "  }",
    "}",
  );
  canonical["a condition that holds an `if` expression, a comment straight in each block"] = plan(
    "for i in 0..2 {",
    `  ${COND}`,
    "    # a",
    "    column at (0, 0) size 200x200",
    "  } else {",
    "    # b",
    "    column at (0, 500) size 200x200",
    "  }",
    "}",
  );
  canonical["a wall whose thickness holds an `if` expression"] = plan(
    "let big = true",
    "wall exterior thickness if big { 300 } else { 200 } {",
    "  (0, 0)  # corner",
    "  (4000, 0)",
    "}",
  );
  for (const [name, src] of Object.entries(canonical)) it(name, () => expect(format(src)).toBe(src));

  it("a comment beside the word `else` goes into the second block", () => {
    const src = plan("if 1 > 0 {", "  # a", "} # b", "# c", "else # d", "{", "  # e", "}");
    expect(format(src)).toBe(plan("if 1 > 0 {", "  # a", "} else {", "  # b", "  # c", "  # d", "  # e", "}"));
  });

  it("rows written out of order, or twice, keep each comment beside its row", () => {
    const src = plan("axes {", "  # y", "  y at 0 # y row", "  x at 0 # x1", "  # x", "  x at 4000 # x2", "}");
    expect(format(src)).toBe(
      plan("axes {", "  # x", "  # x2", "  x at 0, 4000  # x1", "  # y", "  y at 0  # y row", "}"),
    );
  });

  it("a comment between a row's positions stays above that row", () => {
    const src = plan("axes {", "  x at 0, # west wall", "    6000 # east wall", "  y at 0", "}");
    expect(format(src)).toBe(plan("axes {", "  # west wall", "  x at 0, 6000  # east wall", "  y at 0", "}"));
  });

  it("`repair` keeps the comments when editing a placement", () => {
    const src = plan(
      "wall id=w exterior thickness 200 { (0, 0) (5000, 0) (5000, 4000) (0, 4000) close }",
      "room id=r at (0, 0) size 5000x4000 uses bedroom",
      "axes {",
      "  # grid",
      "  x at 0, 5000",
      "}",
      "if 1 > 0 {",
      "  # keep",
      "  furniture bed at (1000, -300) size 1500x2000",
      "} else {",
      "  # other",
      "  column at (2000, 2000) size 200x200",
      "}",
    );
    const r = repair(src);
    expect(r.changed).toBe(true);
    expect(commentsOf(r.source)).toEqual(commentsOf(src));
  });
});

describe("the comment laws", () => {
  const law = (name: string, src: string): boolean => {
    const { formatted, parsed } = formatChecked(src);
    if (!parsed) return false;
    expect(placedComments(formatted), name).toEqual(placedComments(src));
    expect(format(formatted), name).toBe(formatted);
    return true;
  };

  it("hold for every `.arch` file of the repository", { timeout: 30_000 }, () => {
    const files = execFileSync("git", ["ls-files", "-z", "*.arch"], { encoding: "utf8" }).split("\0").filter(Boolean);
    const held = files.filter((f) => law(f, readFileSync(f, "utf8")));
    expect(held.length).toBeGreaterThan(500);
  });

  it("hold for every example of the error catalogue", { timeout: 30_000 }, () => {
    // An example is a whole plan or a fragment of one; one that does not parse is refused verbatim.
    const held = Object.entries(ERROR_CATALOG).filter(
      ([code, { example }]) => law(code, example) || law(code, `plan "P" {\n${example}\n}\n`),
    );
    expect(held.length).toBeGreaterThan(250);
  });

  it("hold for the examples with a comment after every seventh token, drawing the same", { timeout: 30_000 }, () => {
    let held = 0;
    for (const name of exampleNames()) {
      const src = readFileSync(`examples/${name}`, "utf8");
      if (src.length > 6_000) continue;
      for (let from = 0; from < 7; from++) {
        let out = "";
        let at = 0;
        lex(src).tokens.forEach((t, i) => {
          if (i % 7 !== from || t.type === "eof") return;
          out += `${src.slice(at, t.end)} # c${i}\n`;
          at = t.end;
        });
        out += src.slice(at);
        if (!law(`${name} from ${from}`, out)) continue;
        held++;
        if (from === 0) expect(compile(format(out)).svg, name).toBe(compile(out).svg);
      }
    }
    expect(held).toBeGreaterThan(100);
  });
});

describe("a radius before a point keeps the parentheses it needs", () => {
  // `radius R (0, 3000)` reads back as the call `R(0, 3000)`, and the point is lost.
  const wall = (radius: string): string =>
    plan(
      "let R = 1600",
      `wall exterior thickness 200 { (0,0) (4000,0) arc (4000,3000) radius ${radius} (0,3000) close }`,
    );
  const ring = (radius: string): string =>
    plan("let R = 1600", `room id=r polygon (0,0) (4000,0) arc (4000,3000) radius ${radius} (0,3000)`);
  it.each([
    ["a wall", wall("(R)"), "radius (R)"],
    ["a wall, a product", wall("(1 * R)"), "radius (1 * R)"],
    ["a wall, with a direction", wall("(R) cw"), "radius R cw"],
    ["a room's ring", ring("(R)"), "radius (R) (0, 3000)"],
    ["a plain number", ring("1600"), "radius 1600 (0, 3000)"],
  ])("%s", (_, src, text) => {
    const out = format(src);
    expect(out.replace(/\s+/g, " ")).toContain(text);
    expect(format(out)).toBe(out);
    expect(compile(src, { noCache: true }).errors).toEqual([]);
    expect(compile(out, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
  });
});

describe("a long name before the end of a radius costs one read of it", () => {
  // The search for a name at the end began again at each letter: 200,000 letters took about 20 s,
  // past the test timeout.
  const value = `if 1 > 0 { 1600 } else { ${"a".repeat(200_000)} }`;
  it.each([
    ["a wall's arc", `wall exterior thickness 200 { (0,0) (4000,0) arc (4000,3000) radius ${value} (0,3000) close }`],
    ["a ring's arc", `room polygon (0,0) (4000,0) arc (4000,3000) radius ${value} (0,3000)`],
    ["a dormer", `roof overhang 400 ridge x pitch 40 dormer down (${value}) (-1) eaves 100 pitch 40`],
  ])("%s", (_, stmt) => {
    const { formatted, parsed } = formatChecked(plan(stmt));
    expect(parsed).toBe(true);
    expect(format(formatted) === formatted).toBe(true);
  });
});

describe("fmt prints `north` only where the source wrote it (RM1.2d)", () => {
  const src = (north: string): string =>
    `plan "P" {\n  units mm\n${north}  grid 50\n  room at (0,0) size 4000x3000\n}\n`;

  it("writes none for a plan that wrote none, drawing the same", () => {
    const out = format(src(""));
    expect(out).toBe('plan "P" {\n  units mm\n  grid 50\n\n  room at (0, 0) size 4000x3000\n}\n');
    expect(format(out)).toBe(out);
    expect(compile(out).svg).toBe(compile(src("")).svg);
  });

  it.each(["north up", "north right", "north 30", "north up hidden", "north 30 hidden"])("keeps `%s`", (north) => {
    expect(format(src(`  ${north}\n`))).toContain(`\n  ${north}\n`);
  });

  it("keeps `north hidden`, as the `north up hidden` it always printed", () => {
    expect(format(src("  north hidden\n"))).toContain("\n  north up hidden\n");
  });

  it("still prints the `north` of a plan no source wrote", () => {
    const { plan: ast } = parse(src(""));
    const { bodyStart: _, ...built } = ast!;
    expect(formatPlan(built, "")).toContain("\n  north up\n");
    expect(formatPlan({ ...ast!, bodyStart: 0 }, "")).toContain("\n  north up\n");
  });
});

it("prints the default grade before a trailing comment when a setting moves (RM9.632)", () => {
  const src = `plan "P" {
    component soft() {}
    room id=r at (0,0) size 2000x3000
    keep fixed r.left at 0 # hold
    north up
    # still a call
    soft()
  }`;
  const once = formatChecked(src);
  expect(once.parsed).toBe(true);
  expect(once.formatted).toContain("at 0 hard  # hold\n  # still a call\n  soft()");
  expect(formatChecked(once.formatted)).toEqual(once);
  expect(compile(src).svg).not.toBe("");
  expect(compile(once.formatted).svg).toBe(compile(src).svg);
});

describe("blank lines beside standalone comments (RM9.632 B1)", () => {
  const room = "room id=r at (0,0) size 2000x3000";
  const printed = "room id=r at (0, 0) size 2000x3000";
  const check = (src: string, expected: string[]) => {
    const once = formatChecked(src);
    expect(once.parsed).toBe(true);
    expect(once.formatted).toBe(expected.join("\n") + "\n");
    expect(formatChecked(once.formatted)).toEqual(once);
    const svg = compile(src).svg;
    expect(svg).not.toBe("");
    expect(compile(once.formatted).svg).toBe(svg);
  };

  it.each(["\n", "\r\n"])("keeps one blank in header, leading and footer gaps with %j", (newline) => {
    check(
      [
        "# file",
        "",
        "  ",
        "# doc",
        "\t",
        'plan "P" {',
        "# group",
        "north up",
        "",
        "  ",
        "# room",
        "",
        room + " # tail",
        "",
        "# one",
        "",
        "\t",
        "# two",
        "}",
      ].join(newline),
      [
        "# file",
        "",
        "# doc",
        "",
        'plan "P" {',
        "  units mm",
        "  # group",
        "  north up",
        "",
        "  # room",
        "",
        `  ${printed}  # tail`,
        "",
        "  # one",
        "",
        "  # two",
        "}",
      ],
    );
  });

  it("keeps the gap across a setting hoisted away from the following statement", () => {
    check(['plan "P" {', "# before", "", "north up", room, "}"].join("\n"), [
      'plan "P" {',
      "  # before",
      "",
      "  units mm",
      "  north up",
      "",
      `  ${printed}`,
      "}",
    ]);
  });

  it("keeps gaps after a block's first comment and a comment within a multiline statement", () => {
    check(
      [
        'plan "P" {',
        "zone west {",
        "# block",
        "",
        "",
        "room id=r at (0,0)",
        "# middle",
        "",
        "size 2000x3000",
        "column at (200,300) size 200x200",
        "}",
        "}",
      ].join("\n"),
      [
        'plan "P" {',
        "  units mm",
        "",
        "  zone west {",
        "    # block",
        "",
        `    ${printed}`,
        "    # middle",
        "",
        "    column at (200, 300) size 200x200",
        "  }",
        "}",
      ],
    );
  });

  it("leaves title and axes row spacing alone", () => {
    check(
      [
        'plan "P" {',
        "title {",
        "# project",
        "",
        'project "Hi"',
        "}",
        "axes {",
        "# top",
        "",
        "x at 0",
        "}",
        room,
        "}",
      ].join("\n"),
      [
        'plan "P" {',
        "  units mm",
        "",
        "  title {",
        "    # project",
        '    project "Hi"',
        "  }",
        "  axes {",
        "    # top",
        "    x at 0",
        "  }",
        `  ${printed}`,
        "}",
      ],
    );
  });
});
