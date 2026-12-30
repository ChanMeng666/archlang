/**
 * EMB.15: `archlang md --in-place` — the Markdown file keeps its ```arch blocks, each folded under
 * its image, and a second run changes nothing. The pure edit (`inPlaceEdit`) carries the shapes:
 * a fresh block, a block an earlier run folded, a block folded by hand, list indentation, a
 * byte-order mark. The CLI tests carry what only the command does: image files, CRLF, a failing
 * block, the write guard, and the default path left as it was.
 */

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import MarkdownIt from "markdown-it";
import { describe, expect, it } from "vitest";
import { extractArchBlocks } from "../src/index.js";
import { applyEdits, inPlaceEdit, inPlaceImageTarget, isInPlaceImageTarget } from "../src/markdown.js";
import { sha256Hex } from "../src/cli/source-hash.js";
import { runArch } from "./helpers/cli.js";

/** Run every block's in-place edit, naming images `d-<n>.svg` as the CLI does for `d.md`. */
function pass(md: string): string {
  const blocks = extractArchBlocks(md);
  return applyEdits(
    md,
    blocks.map((b) =>
      inPlaceEdit(md, b, inPlaceImageTarget("d", b.index + 1, "svg"), `Floor plan ${b.index + 1}`, (t) =>
        isInPlaceImageTarget("d", t),
      ),
    ),
  );
}

const FOLD = (img: string, fence: string, indent = ""): string =>
  [img, "", "<details>", "<summary>ArchLang source</summary>", "", ...fence.split("\n"), "", "</details>"]
    .map((l) => (l === "" ? "" : indent + l))
    .join("\n");

describe("inPlaceEdit (pure)", () => {
  it("folds a fresh block under its image, and a second pass is the identity", () => {
    const md = "# T\n\n```arch\nplan a\n```\n\nafter\n";
    const once = pass(md);
    expect(once).toBe(`# T\n\n${FOLD("![Floor plan 1](d-1.svg)", "```arch\nplan a\n```")}\n\nafter\n`);
    expect(pass(once)).toBe(once);
  });

  it("several blocks: each folded once, the prose between them byte for byte", () => {
    const md = "a\n\n```arch\nplan a\n```\n\nb\n\n```js\nx\n```\n\n~~~arch\nplan b\n~~~\nc";
    const once = pass(md);
    expect(once.match(/<details>/g)).toHaveLength(2);
    expect(once).toContain("![Floor plan 1](d-1.svg)");
    expect(once).toContain("![Floor plan 2](d-2.svg)");
    expect(once).toContain("\n\nb\n\n```js\nx\n```\n\n");
    expect(once.endsWith("</details>\n\nc")).toBe(true);
    expect(pass(once)).toBe(once);
  });

  it("an earlier fold keeps its alt text and summary; only the image target is written again", () => {
    // `d-3.svg`: the block was third before a block above it was removed.
    const md = `x\n\n${FOLD("![My studio](d-3.svg)", "```arch\nplan a\n```").replace("ArchLang source", "Source")}\n`;
    const out = pass(md);
    expect(out).toBe(md.replace("d-3.svg", "d-1.svg"));
    expect(pass(out)).toBe(out);
  });

  it("an image a reader put above a hand fold is not taken over: the block's image goes below it", () => {
    const fold = "<details>\n<summary>Source</summary>\n\n```arch\nplan a\n```\n\n</details>\n";
    const md = `![Screenshot](docs/shot.png)\n\n${fold}`;
    const out = pass(md);
    expect(out).toBe(`![Screenshot](docs/shot.png)\n\n![Floor plan 1](d-1.svg)\n\n${fold}`);
    expect(pass(out)).toBe(out);
  });

  it("a summary with markup is still the fold's summary (no second fold)", () => {
    const md = "<details>\n<summary><b>Plan</b> source</summary>\n\n```arch\nplan a\n```\n\n</details>\n";
    const out = pass(md);
    expect(out.match(/<details>/g)).toHaveLength(1);
    expect(out).toContain("<summary><b>Plan</b> source</summary>");
    expect(pass(out)).toBe(out);
  });

  it("two blocks with no blank line between them: each folded once, and the rerun is the identity", () => {
    const md = "```arch\nplan a\n```\n```arch\nplan b\n```\n";
    const once = pass(md);
    expect(once.match(/<details>/g)).toHaveLength(2);
    expect(pass(once)).toBe(once);
  });

  it("an image target is percent-encoded where a link target needs it, and read back as the command's own", () => {
    expect(inPlaceImageTarget("plan(1)", 2, "svg")).toBe("plan%281%29-2.svg");
    expect(inPlaceImageTarget("Design Notes", 1, "png")).toBe("Design%20Notes-1.png");
    expect(isInPlaceImageTarget("plan(1)", "plan%281%29-7.svg")).toBe(true);
    expect(isInPlaceImageTarget("plan(1)", "plan%281%29-x.svg")).toBe(false);
    expect(isInPlaceImageTarget("d", "docs/shot.png")).toBe(false);
    expect(inPlaceImageTarget("C#", 1, "svg")).toBe("C%23-1.svg");
    expect(inPlaceImageTarget("notes?&a", 1, "svg")).toBe("notes%3F%26a-1.svg");
  });

  it("a block folded by hand with no image gets its image above the fold, not a second fold", () => {
    const md = "x\n\n<details>\n<summary>Plan</summary>\n\n```arch\nplan a\n```\n\n</details>\n";
    const out = pass(md);
    expect(out).toBe(
      "x\n\n![Floor plan 1](d-1.svg)\n\n<details>\n<summary>Plan</summary>\n\n```arch\nplan a\n```\n\n</details>\n",
    );
    expect(out.match(/<details>/g)).toHaveLength(1);
    expect(pass(out)).toBe(out);
  });

  it("a block in a list item keeps the item's indentation on every line written, and stays idempotent", () => {
    const md = "- item\n\n  ```arch\n  plan a\n  ```\n\n  more\n- next\n";
    const once = pass(md);
    expect(once).toBe(
      `- item\n\n${FOLD("![Floor plan 1](d-1.svg)", "```arch\nplan a\n```", "  ")}\n\n  more\n- next\n`,
    );
    expect(pass(once)).toBe(once);
  });

  it("a line right after a fold gets the blank line CommonMark needs, once", () => {
    const md = "```arch\nplan a\n```\n## Next\n";
    const once = pass(md);
    expect(once.endsWith("</details>\n\n## Next\n")).toBe(true);
    expect(pass(once)).toBe(once);
  });

  it("a byte-order mark stays at byte 0 through both passes", () => {
    const md = "\uFEFF```arch\nplan a\n```\n";
    const once = pass(md);
    expect(once.startsWith("\uFEFF![Floor plan 1](d-1.svg)\n")).toBe(true);
    expect(once.indexOf("\uFEFF", 1)).toBe(-1);
    expect(pass(once)).toBe(once);
  });

  it("a fold at another indentation, or with prose inside it, is not this block's fold", () => {
    const md = "<details>\n<summary>S</summary>\n\nprose\n\n```arch\nplan a\n```\n\n</details>\n";
    const out = pass(md);
    expect(out.match(/<details>/g)).toHaveLength(2);
    expect(pass(out)).toBe(out);
  });
});

const PLAN = (label: string): string => `plan "P" { units mm room at (0,0) size 3000x3000 label "${label}" }`;

function docDir(name: string, text: string): { dir: string; doc: string } {
  const dir = mkdtempSync(join(tmpdir(), "arch-md-inplace-"));
  const doc = join(dir, name);
  writeFileSync(doc, text, "utf8");
  return { dir, doc };
}

/** Every file in `dir` with its bytes' SHA-256, to prove a run changed nothing or one image only. */
function snapshot(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of readdirSync(dir).sort()) out[f] = sha256Hex(readFileSync(join(dir, f)));
  return out;
}

describe("CLI — md output", () => {
  const text = `\`\`\`arch\n${PLAN("Hall")}\n\`\`\`\n`;

  it("keeps the summary out of streamed Markdown and silences it with -q", async () => {
    const { dir } = docDir("d.md", text);
    for (const quiet of [false, true]) {
      const r = await runArch(["md", "d.md", "-o", "-", ...(quiet ? ["-q"] : [])], { cwd: dir });
      expect(r.status).toBe(0);
      expect(r.stdout).toBe("![Floor plan 1](out-1.svg)\n");
      expect(r.stderr).toBe(quiet ? "" : "✓ d.md → - (1 block, 1 rendered)\n");
      expect(readFileSync(join(dir, "out-1.svg"), "utf8")).toMatch(/^<svg /);
    }
  });

  it("writes a CommonMark image whose URL resolves to the unescaped file", async () => {
    const { dir } = docDir("d.md", text);
    const name = "A B(1)#图";
    const r = await runArch(["md", "d.md", "-o", `${name}.md`], { cwd: dir });
    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
    expect(r.stdout).toBe(`✓ d.md → ${name}.md (1 block, 1 rendered)\n`);
    const md = readFileSync(join(dir, `${name}.md`), "utf8");
    expect(md).toBe("![Floor plan 1](A%20B%281%29%23图-1.svg)\n");
    const html = new MarkdownIt("commonmark").render(md);
    const url = new URL(/<img src="([^"]+)"/.exec(html)![1]!, "https://example.org/");
    expect(url.hash).toBe("");
    const file = decodeURIComponent(url.pathname.slice(1));
    expect(file).toBe(`${name}-1.svg`);
    expect(readFileSync(join(dir, file), "utf8")).toMatch(/^<svg /);
  });
});

describe("CLI — md --in-place (EMB.15)", () => {
  it("two runs: the second changes no byte; editing one block rewrites only its image", async () => {
    const text = `# R\n\n\`\`\`arch\n${PLAN("Hall")}\n\`\`\`\n\nmid\n\n\`\`\`arch\n${PLAN("Den")}\n\`\`\`\n`;
    const { dir, doc } = docDir("README.md", text);
    const first = await runArch(["md", doc, "--in-place", "--json"]);
    expect(first.status).toBe(0);
    const j1 = JSON.parse(first.stdout);
    expect(j1.changed).toBe(true);
    expect(j1.updated_images).toHaveLength(2);
    const after1 = snapshot(dir);
    expect(Object.keys(after1)).toEqual(["README-1.svg", "README-2.svg", "README.md"]);
    expect(readFileSync(doc, "utf8")).toContain("```arch\n" + PLAN("Den"));

    const second = await runArch(["md", doc, "--in-place", "--json"]);
    expect(second.status).toBe(0);
    const j2 = JSON.parse(second.stdout);
    expect(j2.changed).toBe(false);
    expect(j2.updated_images).toEqual([]);
    expect(snapshot(dir)).toEqual(after1);

    writeFileSync(doc, readFileSync(doc, "utf8").replace('"Den"', '"Study"'), "utf8");
    const md2 = readFileSync(doc, "utf8");
    const third = JSON.parse((await runArch(["md", doc, "--in-place", "--json"])).stdout);
    expect(third.changed).toBe(false);
    expect(third.updated_images).toEqual([join(dir, "README-2.svg")]);
    const after3 = snapshot(dir);
    expect(after3["README-1.svg"]).toBe(after1["README-1.svg"]);
    expect(after3["README-2.svg"]).not.toBe(after1["README-2.svg"]);
    expect(readFileSync(doc, "utf8")).toBe(md2);
  }, 120_000);

  it.each(["\r", "\r\n", "\n"])("folds once using the fence's %j breaks and original offsets", async (eol) => {
    const fence = ["~~~arch", 'plan "P" {', "# note level=999", "}", "~~~"].join(eol);
    const text = `# 图${eol}${fence}${eol}after`;
    const blocks = extractArchBlocks(text);
    expect(blocks).toHaveLength(1);
    const [start, end] = blocks[0]!.range;
    expect(text.slice(start, end)).toBe(fence);
    const { dir, doc } = docDir("d.md", text);
    const run = () => runArch(["md", doc, "--in-place", "--json"]);
    const first = await run();
    expect(first.status).toBe(0);
    expect(JSON.parse(first.stdout)).toMatchObject({ blocks: 1, changed: true });
    const expected = [
      "# 图",
      "![Floor plan 1](d-1.svg)",
      "",
      "<details>",
      "<summary>ArchLang source</summary>",
      "",
      fence,
      "",
      "</details>",
      "",
      "after",
    ].join(eol);
    expect(readFileSync(doc, "utf8")).toBe(expected);
    expect(readFileSync(join(dir, "d-1.svg"), "utf8")).toContain("<svg");
    const second = await run();
    expect(JSON.parse(second.stdout)).toMatchObject({ blocks: 1, changed: false, updated_images: [] });
    expect(readFileSync(doc, "utf8")).toBe(expected);
  });

  it("keeps mixed breaks in prose, code and an existing fold", () => {
    const fence = '~~~arch\rplan "P" {\n}\r\n~~~';
    const text = `one\r\ntwo\n${fence}\rafter`;
    const once = pass(text);
    expect(once).toContain(`one\r\ntwo\n![Floor plan 1](d-1.svg)\r\r<details>\r`);
    expect(once).toContain(`${fence}\r\r</details>\r\rafter`);
    const edited = once.replace("<details>\r", "<details>\r\n");
    expect(pass(edited)).toBe(edited);
  });

  it("a CRLF file stays CRLF, a failing block stays as written, and the rerun is a no-op", async () => {
    const text = `# C\r\n\r\n\`\`\`arch\r\n${PLAN("Hall")}\r\n\`\`\`\r\n\r\n\`\`\`arch\r\nplan {\r\n\`\`\`\r\n`;
    const { dir, doc } = docDir("c.md", text);
    expect((await runArch(["md", doc, "--in-place", "--quiet"])).status).toBe(2);
    const out = readFileSync(doc, "utf8");
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
    expect(out).toContain("```arch\r\nplan {\r\n```\r\n");
    expect(out.match(/<details>/g)).toHaveLength(1);
    const before = snapshot(dir);
    expect((await runArch(["md", doc, "--in-place", "--quiet"])).status).toBe(2);
    expect(snapshot(dir)).toEqual(before);
  }, 120_000);

  it("--expected-hash: a stale file is refused before any write; without --in-place it is bad usage", async () => {
    const text = `\`\`\`arch\n${PLAN("Hall")}\n\`\`\`\n`;
    const { dir, doc } = docDir("g.md", text);
    const stale = await runArch(["md", doc, "--in-place", "--expected-hash", "0".repeat(64), "--json"]);
    expect(stale.status).toBe(4);
    expect(JSON.parse(stale.stdout).code).toBe("E_STALE_SOURCE");
    expect(readdirSync(dir)).toEqual(["g.md"]);
    expect(readFileSync(doc, "utf8")).toBe(text);
    const ok = await runArch(["md", doc, "--in-place", "--expected-hash", sha256Hex(text), "--json"]);
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout).written_hash).toBe(sha256Hex(readFileSync(doc)));
    expect((await runArch(["md", doc, "--expected-hash", sha256Hex(text)])).status).toBe(3);
    expect((await runArch(["md", doc, "--in-place", "-o", join(dir, "x.md")])).status).toBe(3);
  }, 120_000);

  it("a file named with parentheses and a space links its image and the rerun changes nothing", async () => {
    const text = `\`\`\`arch\n${PLAN("Hall")}\n\`\`\`\n`;
    const { dir, doc } = docDir("My plan(1).md", text);
    expect((await runArch(["md", doc, "--in-place", "--quiet"])).status).toBe(0);
    expect(readFileSync(doc, "utf8")).toContain("![Floor plan 1](My%20plan%281%29-1.svg)");
    expect(readdirSync(dir)).toContain("My plan(1)-1.svg");
    const before = snapshot(dir);
    expect((await runArch(["md", doc, "--in-place", "--quiet"])).status).toBe(0);
    expect(snapshot(dir)).toEqual(before);
  }, 120_000);

  it("a file named with # links its image percent-encoded (a bare # would start a fragment)", async () => {
    const { doc } = docDir("C#.md", `\`\`\`arch\n${PLAN("Hall")}\n\`\`\`\n`);
    expect((await runArch(["md", doc, "--in-place", "--quiet"])).status).toBe(0);
    expect(readFileSync(doc, "utf8")).toContain("![Floor plan 1](C%23-1.svg)");
  }, 60_000);

  it("an image that cannot be written leaves its block as it was and exits 1", async () => {
    const text = `\`\`\`arch\n${PLAN("Hall")}\n\`\`\`\n`;
    const { dir, doc } = docDir("w.md", text);
    mkdirSync(join(dir, "w-1.svg")); // a directory where the image would go
    expect((await runArch(["md", doc, "--in-place", "--quiet"])).status).toBe(1);
    expect(readFileSync(doc, "utf8")).toBe(text);
  }, 60_000);

  it("joins extracted source with LF and keeps CRLF after the image in ordinary md output", async () => {
    const text = 'Before\r\n~~~arch\r\nplan "House" {\r\nroom id=a at (0,0) size 4000x3000\r\n}\r\n~~~\r\nAfter\r\n';
    expect(extractArchBlocks(text)[0]!.source).toBe('plan "House" {\nroom id=a at (0,0) size 4000x3000\n}');
    const { dir, doc } = docDir("d.md", text);
    expect((await runArch(["md", doc, "--quiet"])).status).toBe(0);
    expect(readFileSync(join(dir, "d.out.md"), "utf8")).toBe("Before\r\n![Floor plan 1](d.out-1.svg)\r\nAfter\r\n");
    expect(readFileSync(doc, "utf8")).toBe(text);
  });

  it("without --in-place the input file is untouched and <name>.out.md is what it was", async () => {
    const text = `# doc\n\n\`\`\`arch\n${PLAN("Hall")}\n\`\`\`\n`;
    const { dir, doc } = docDir("doc.md", text);
    expect((await runArch(["md", doc, "--quiet"])).status).toBe(0);
    expect(readFileSync(doc, "utf8")).toBe(text);
    expect(readFileSync(join(dir, "doc.out.md"), "utf8")).toBe("# doc\n\n![Floor plan 1](doc.out-1.svg)\n");
  }, 60_000);
});
