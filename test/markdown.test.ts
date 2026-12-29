/** extractArchBlocks; rewriteMarkdown; CLI — md format handling and --keep-source. */

import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FORMAT_LIST } from "../src/cli/io.js";
import { compile, describe as describePlan, extractArchBlocks, rewriteMarkdown } from "../src/index.js";
import { keepSourceReplacement } from "../src/markdown.js";
import { levelOf } from "../packages/markdown/src/render.js";
import { liveLevelAttr, livePage } from "../docs-site/.vitepress/theme/live-level.js";
import { runArch } from "./helpers/cli.js";

/**
 * Pure markdown-embedding helpers behind `arch md`: locate ```arch fenced blocks
 * and rewrite them to image links. No IO — offsets index into the input string.
 */

describe("extractArchBlocks", () => {
  it("finds a single arch block with its source, info, and a range covering the fences", () => {
    const md = '# Title\n\n```arch\nplan "X" { room at (0,0) size 1x1 }\n```\n\nafter\n';
    const blocks = extractArchBlocks(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.index).toBe(0);
    expect(blocks[0]!.info).toBe("arch");
    expect(blocks[0]!.source).toBe('plan "X" { room at (0,0) size 1x1 }');
    const slice = md.slice(blocks[0]!.range[0], blocks[0]!.range[1]);
    expect(slice.startsWith("```arch")).toBe(true);
    expect(slice.trimEnd().endsWith("```")).toBe(true);
  });

  it("indexes multiple blocks in order and ignores non-arch fences", () => {
    const md = ["```js", "const x = 1;", "```", "", "```arch", "a", "```", "", "```arch", "b", "```"].join("\n");
    const blocks = extractArchBlocks(md);
    expect(blocks.map((b) => b.index)).toEqual([0, 1]);
    expect(blocks.map((b) => b.source)).toEqual(["a", "b"]);
  });

  it("supports ~~~ fences", () => {
    const md = "~~~arch\nplan x\n~~~\n";
    const blocks = extractArchBlocks(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.source).toBe("plan x");
  });

  it("ignores an unterminated fence (no block)", () => {
    const md = "```arch\nplan x\nnever closed\n";
    expect(extractArchBlocks(md)).toHaveLength(0);
  });

  it("returns nothing for a doc with no arch blocks", () => {
    expect(extractArchBlocks("# just prose\n\nno code here\n")).toEqual([]);
  });
});

describe("rewriteMarkdown", () => {
  it("replaces each block with its image link and keeps surrounding text", () => {
    const md = "intro\n\n```arch\nplan x\n```\n\noutro\n";
    const blocks = extractArchBlocks(md);
    const out = rewriteMarkdown(md, blocks, ["![Plan 1](p-1.svg)"]);
    expect(out).toContain("intro");
    expect(out).toContain("![Plan 1](p-1.svg)");
    expect(out).toContain("outro");
    expect(out).not.toContain("plan x");
  });

  it("leaves a block untouched when its replacement is undefined", () => {
    const md = "```arch\nok\n```\n\n```arch\nbad\n```\n";
    const blocks = extractArchBlocks(md);
    const out = rewriteMarkdown(md, blocks, ["![ok](a.svg)", undefined]);
    expect(out).toContain("![ok](a.svg)");
    expect(out).toContain("bad"); // the second block stays as source
  });

  it("splices back-to-front so multiple replacements stay aligned", () => {
    const md = "```arch\na\n```\n\n```arch\nb\n```\n";
    const blocks = extractArchBlocks(md);
    const out = rewriteMarkdown(md, blocks, ["[[A]]", "[[B]]"]);
    expect(out.indexOf("[[A]]")).toBeLessThan(out.indexOf("[[B]]"));
    expect(out).not.toContain("```");
  });
});

function run(args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return runArch(args);
}

const MD_DOC = '# doc\n\n```arch\nplan "P" { units mm room at (0,0) size 3000x3000 label "Hall" }\n```\n';

function writeDoc(): { dir: string; doc: string } {
  const dir = mkdtempSync(join(tmpdir(), "arch-md-"));
  const doc = join(dir, "doc.md");
  writeFileSync(doc, MD_DOC, "utf8");
  return { dir, doc };
}

describe("Markdown storeys", () => {
  const src = `plan "Same" {
    level -1 { room at (0,0) size 3000x3000 label "下层" }
    level 2 { room at (0,0) size 5000x4000 label "上层" }
  }`;
  const fence = (flags: string) => ["~~~arch" + flags, src, "~~~", ""].join("\n");

  it.each([false, true])("draws the requested page, keeping default image bytes (in-place %s)", async (inPlace) => {
    const { dir, doc } = writeDoc();
    const flags = [
      ' title="a level=2 plan"',
      ' level="2" level=-1',
      " level=-1",
      "",
      " [Upper floor]level=2",
      " level=2[Upper floor]",
      ' "My plan"level=2',
    ];
    writeFileSync(doc, flags.map(fence).join("\n"));
    const args = ["md", doc, "--json", ...(inPlace ? ["--in-place"] : ["--keep-source"])];
    const result = await run(args);
    expect(result.status, result.stdout).toBe(0);
    const drawn = compile(src);
    expect(drawn.errors).toEqual([]);
    expect(drawn.pages![1]!.svg).toContain("上层");
    const stem = join(dir, inPlace ? "doc" : "doc.out");
    const image = (i: number) => readFileSync(`${stem}-${i}.svg`, "utf8");
    const upper = drawn.pages![1]!.svg;
    expect([1, 2, 3, 4, 5, 6, 7].map(image)).toEqual([drawn.svg, upper, drawn.svg, drawn.svg, upper, upper, upper]);
    expect(readFileSync(stem + ".md", "utf8")).toContain(fence(flags[1]!));
    if (inPlace) expect(JSON.parse((await run(args)).stdout)).toMatchObject({ changed: false, updated_images: [] });
  });

  it("reports a bad level per block, never overwrites its source and bounds the error text", async () => {
    const { dir, doc } = writeDoc();
    const md = ["9", "", "02", "x".repeat(60000)].map((v) => fence(" level=" + v)).join("\n");
    writeFileSync(doc, md);
    const r = await run(["md", doc, "--json", "--in-place"]);
    expect(r.status).toBe(3);
    const { images } = JSON.parse(r.stdout);
    expect(images).toHaveLength(4);
    for (const row of images)
      expect(row).toMatchObject({ ok: false, error_kind: "arguments", error: expect.any(String) });
    expect(images[0].error).toBe('level="9" is not a storey of this plan (its levels are -1, 2)');
    expect(r.stdout.length).toBeLessThan(2000);
    expect(readFileSync(doc, "utf8")).toBe(md);
    expect(existsSync(join(dir, "doc-1.svg"))).toBe(false);
  });

  it("bounds the list of storeys in an unknown level error", async () => {
    const { doc } = writeDoc();
    const levels = Array.from({ length: 23 }, (_, i) => `level ${i} { room at (0,0) size 1000x1000 }`);
    writeFileSync(doc, fence(" level=42").replace(src, `plan "Tower" { ${levels.join("\n")} }`));
    const r = await run(["md", doc, "--json"]);
    expect(r.status).toBe(3);
    expect(JSON.parse(r.stdout).images[0].error).toContain("18, 19, … (+3 more)");
  });

  it("reports a level on a flat plan to the terminal, leaving the fence intact", async () => {
    const { doc } = writeDoc();
    const flat = fence(" level=1").replace(src, 'plan "Flat" { room at (0,0) size 2000x2000 }');
    writeFileSync(doc, flat);
    const r = await run(["md", doc]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('block 1: level="1" cannot be drawn because this plan has no level blocks');
    expect(readFileSync(doc, "utf8")).toBe(flat);
  });

  it("passes a safe level to ArchLive and selects matching artwork and facts", () => {
    const result = compile(src);
    const summary = describePlan(src);
    expect(summary.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(liveLevelAttr(levelOf(["[Plan", "level=2]"]))).toBe("");
    expect(liveLevelAttr(levelOf(["level='2'"]))).toBe(' level="2"');
    expect(liveLevelAttr(levelOf(['level="><b>']))).toBe(' level=""');
    expect(livePage(result, result.pages)?.svg).toBe(result.svg);
    expect(livePage(result, result.pages, "-1")?.svg).toContain("下层");
    expect(livePage(result, result.pages, "2")?.svg).toContain("上层");
    expect(livePage(summary, summary.levels, 2)?.totals.floor_area_m2).toBe(20);
    expect(livePage(summary, summary.levels)?.totals.floor_area_m2).toBe(9);
    expect(livePage(result, result.pages, "9")).toBeUndefined();
    expect(livePage(result, undefined, "0")).toBeUndefined();
  });
});

/**
 * `arch md` routes `-f` through the one shared `parseFormat`, so an unknown id gets
 * the same full-format-list error as every other command, and a *known but
 * unembeddable* id (dxf/pdf/txt) gets the subset error. Both are usage errors (3).
 */
describe("CLI — md format handling", () => {
  it("renders the arch blocks with the default svg format, exit 0", async () => {
    const { dir, doc } = writeDoc();
    const out = join(dir, "doc.out.md");
    const r = await run(["md", doc, "-o", out, "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.blocks).toBe(1);
    expect(j.images[0].format).toBe("svg");
    expect(existsSync(join(dir, "doc.out-1.svg"))).toBe(true);
    expect(readFileSync(out, "utf8")).toContain("![Floor plan 1](doc.out-1.svg)");
  }, 60000);

  it("accepts -f png (the other embeddable format)", async () => {
    const { dir, doc } = writeDoc();
    const out = join(dir, "doc.out.md");
    const r = await run(["md", doc, "-o", out, "-f", "png", "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.images[0].format).toBe("png");
  }, 60000);

  it("rejects a known-but-unembeddable format (-f dxf) with exit 3, naming the svg|png subset", async () => {
    const { doc } = writeDoc();
    const r = await run(["md", doc, "-f", "dxf"]);
    expect(r.status).toBe(3);
    expect(r.stderr.trim()).toBe('error: md supports -f svg or png (got "dxf")');
  }, 60000);

  it("rejects an unknown format (-f bogus) with exit 3 and the shared format-list message", async () => {
    const { doc } = writeDoc();
    const r = await run(["md", doc, "-f", "bogus"]);
    expect(r.status).toBe(3);
    expect(r.stderr.trim()).toBe(`error: unknown format "bogus" (use ${FORMAT_LIST})`);
  }, 60000);
});

/**
 * RM9.60: `archlang md --keep-source` keeps each rendered block's source after its image, folded
 * in a `<details>` element; without the flag the output is byte-for-byte what it was.
 */
describe("CLI — md --keep-source (RM9.60)", () => {
  const FENCE = '```arch\nplan "P" { units mm room at (0,0) size 3000x3000 label "Hall" }\n```';

  it("without the flag, the rewritten Markdown is exactly the image link (the default is unchanged)", async () => {
    const { dir, doc } = writeDoc();
    const out = join(dir, "doc.out.md");
    expect((await run(["md", doc, "-o", out, "--quiet"])).status).toBe(0);
    expect(readFileSync(out, "utf8")).toBe("# doc\n\n![Floor plan 1](doc.out-1.svg)\n");
  }, 60000);

  it("with the flag, the image comes first and the fenced source follows, folded", async () => {
    const { dir, doc } = writeDoc();
    const out = join(dir, "doc.out.md");
    expect((await run(["md", doc, "-o", out, "--keep-source", "--quiet"])).status).toBe(0);
    expect(readFileSync(out, "utf8")).toBe(
      `# doc\n\n![Floor plan 1](doc.out-1.svg)\n\n<details>\n<summary>ArchLang source</summary>\n\n${FENCE}\n\n</details>\n`,
    );
  }, 60000);

  it("a block that fails to render stays as written, once", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arch-md-"));
    const doc = join(dir, "bad.md");
    const bad = "```arch\nplan {\n```\n";
    writeFileSync(doc, bad, "utf8");
    const out = join(dir, "bad.out.md");
    expect((await run(["md", doc, "-o", out, "--keep-source", "--quiet"])).status).toBe(2);
    expect(readFileSync(out, "utf8")).toBe(bad);
  }, 60000);

  it("the pure splice keeps the block's indentation on every line it writes (a list item stays one)", () => {
    const md = "- item\n\n    ~~~arch title=a\n    plan x\n    ~~~\n";
    const [b] = extractArchBlocks(md);
    expect(keepSourceReplacement(md, b!, "![p](p.svg)")).toBe(
      "    ![p](p.svg)\n\n    <details>\n    <summary>ArchLang source</summary>\n\n    ~~~arch title=a\n    plan x\n    ~~~\n\n    </details>",
    );
  });

  it("the pure splice adds no blank line where one already follows or the document ends", () => {
    const tail = "\n\n</details>";
    for (const md of ["```arch\nplan x\n```\n\nnext\n", "```arch\nplan x\n```\n", "```arch\nplan x\n```"]) {
      const [b] = extractArchBlocks(md);
      expect(keepSourceReplacement(md, b!, "I").endsWith(`\`\`\`${tail}`), JSON.stringify(md)).toBe(true);
    }
  });

  it("a byte-order mark stays at byte 0, ahead of the image, not in front of the fence", () => {
    const md = "\uFEFF```arch\nplan x\n```\n\nafter\n";
    const [b] = extractArchBlocks(md);
    const rep = keepSourceReplacement(md, b!, "I");
    expect(rep.startsWith("\uFEFFI\n")).toBe(true);
    expect(rep).toContain("\n```arch\nplan x\n```\n");
    expect(rep.indexOf("\uFEFF", 1)).toBe(-1);
  });

  it("a line right after the block is kept out of the `</details>` HTML block by a blank line", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arch-md-"));
    const doc = join(dir, "next.md");
    writeFileSync(doc, `${FENCE}\n## Next\nSee **bold**.\n`, "utf8");
    const out = join(dir, "next.out.md");
    expect((await run(["md", doc, "-o", out, "--keep-source", "--quiet"])).status).toBe(0);
    expect(readFileSync(out, "utf8")).toBe(
      `![Floor plan 1](next.out-1.svg)\n\n<details>\n<summary>ArchLang source</summary>\n\n${FENCE}\n\n</details>\n\n## Next\nSee **bold**.\n`,
    );
  }, 60000);
});
