/**
 * RM9.525: the formatter keeps every comment once, and keeps it in its own block.
 *
 * An `if … else` printed each block's comments in both, so every `fmt` doubled them; the comments of
 * a `title` and an `axes` block vanished; those of a `strip` and of a wall's points left their block.
 * The laws: a formatted file holds the comments it held, the same number and the same text, and
 * formatting it again changes no byte. They hold over every `.arch` file of the repository, over
 * every example of the error catalogue, and over the examples with a comment put after every token.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, ERROR_CATALOG, format, formatChecked } from "../src/index.js";
import { formatPlan } from "../src/format.js";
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

  it("`repair`, the formatter's other caller, keeps them too", () => {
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
    expect(commentsOf(formatted), name).toEqual(commentsOf(src));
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
