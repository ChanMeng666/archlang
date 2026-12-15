import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "@chanmeng666/archlang";
import { build } from "esbuild";
import MarkdownIt from "markdown-it";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArchFenceError, archMarkdownIt, type MdastNode, remarkArch } from "../src/index.js";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const PLAN =
  'plan "Studio" {\n  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  room id=r_main at (0,0) size 4000x3000 label "Main" uses living\n}\n';
const BROKEN = 'plan "Broken" {\n  room id=r at (0,0) size\n}\n';
const fence = (info: string, body: string) => `\`\`\`${info}\n${body}\`\`\`\n`;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("archMarkdownIt", () => {
  const md = () => new MarkdownIt().use(archMarkdownIt, { compile });

  it("inlines the drawing compile() makes, byte for byte", () => {
    const html = md().render(fence("arch", PLAN));
    expect(html).toBe(`<div class="arch-plan">${compile(PLAN).svg}</div>\n`);
    expect(compile(PLAN).svg.startsWith("<svg")).toBe(true);
  });

  it("leaves `arch static` and other languages to markdown-it", () => {
    const plain = new MarkdownIt();
    for (const src of [fence("arch static", PLAN), fence("js", "let a = 1;\n"), fence("", "x\n")]) {
      expect(md().render(src)).toBe(plain.render(src));
    }
  });

  it("shows a broken plan's errors, escaped, with line:col and code", () => {
    const html = md().render(fence("arch", BROKEN));
    expect(html).toMatch(/^<div class="arch-plan arch-plan--error" role="alert"><pre>/);
    expect(html).toContain("3:1 error E_PARSE Expected a value but found &quot;}&quot;");
    expect(html).not.toContain("<svg");
  });

  it("fails the build with onError: throw, naming the page", () => {
    const strict = new MarkdownIt().use(archMarkdownIt, { compile, onError: "throw" });
    expect(() => strict.render(fence("arch", BROKEN), { relativePath: "guide/plans.md" })).toThrow(ArchFenceError);
    expect(() => strict.render(fence("arch", BROKEN), { relativePath: "guide/plans.md" })).toThrow(/guide\/plans\.md/);
  });

  it("writes an <arch-plan> element without compiling", () => {
    const tricky = `${PLAN}# </script> stays inside\n`;
    const html = new MarkdownIt().use(archMarkdownIt, { output: "element" }).render(fence("arch", tricky));
    expect(html.startsWith('<arch-plan class="arch-plan">\n<script type="text/plain">\n')).toBe(true);
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).toContain("<\\/script> stays inside");
  });

  it("hands a render hook the fence and markdown-it's own output", () => {
    const seen: string[] = [];
    const html = new MarkdownIt()
      .use(archMarkdownIt, {
        render(f, ctx) {
          seen.push(f.source);
          return f.flags.includes("skip") ? undefined : `<X>${ctx.highlighted()}</X>`;
        },
        output: "element",
      })
      .render(fence("arch", PLAN) + fence("arch skip", PLAN));
    expect(seen).toEqual([PLAN, PLAN]);
    expect(html).toContain(`<X>${new MarkdownIt().render(fence("arch", PLAN))}</X>`);
    expect(html).toContain("<arch-plan");
  });

  it("needs compile for svg output", () => {
    expect(() => new MarkdownIt().use(archMarkdownIt).render(fence("arch", PLAN))).toThrow(/compile option/);
  });
});

describe("remarkArch", () => {
  const tree = (...children: MdastNode[]): MdastNode => ({ type: "root", children });
  const code = (lang: string, value: string, meta: string | null = null): MdastNode => ({
    type: "code",
    lang,
    meta,
    value,
  });

  it("turns an arch code node into raw HTML, nested ones too", () => {
    const t = tree(code("arch", PLAN), { type: "blockquote", children: [code("arch", PLAN)] }, code("ts", "x"));
    remarkArch({ compile })(t);
    const html = `<div class="arch-plan">${compile(PLAN).svg}</div>\n`;
    expect(t.children?.[0]).toEqual({ type: "html", value: html });
    expect(t.children?.[1]?.children?.[0]).toEqual({ type: "html", value: html });
    expect(t.children?.[2]).toEqual(code("ts", "x"));
  });

  it("keeps `arch static`", () => {
    const t = tree(code("arch", PLAN, "static"));
    remarkArch({ compile })(t);
    expect(t.children?.[0]).toEqual(code("arch", PLAN, "static"));
  });

  it("as image: an SVG data URL, for MDX", () => {
    const t = tree(code("arch", PLAN));
    remarkArch({ compile, as: "image" })(t);
    const img = t.children?.[0];
    expect(img?.type).toBe("image");
    expect(decodeURIComponent((img?.url ?? "").replace("data:image/svg+xml;charset=utf-8,", ""))).toBe(
      compile(PLAN).svg,
    );
  });

  it("as image: a broken plan becomes a text code block of its errors, or throws", () => {
    const t = tree(code("arch", BROKEN));
    remarkArch({ compile, as: "image" })(t);
    expect(t.children?.[0]?.type).toBe("code");
    expect(t.children?.[0]?.value).toMatch(/^\d+:\d+ error E_/);
    expect(() =>
      remarkArch({ compile, as: "image", onError: "throw" })(tree(code("arch", BROKEN)), { path: "docs/a.mdx" }),
    ).toThrow(/docs\/a\.mdx/);
  });
});

describe("the package", () => {
  it("fetches nothing while it renders", () => {
    const fetch = vi.fn(() => {
      throw new Error("network");
    });
    vi.stubGlobal("fetch", fetch);
    new MarkdownIt().use(archMarkdownIt, { compile }).render(fence("arch", PLAN));
    remarkArch({ compile })({ type: "root", children: [{ type: "code", lang: "arch", value: PLAN }] } as MdastNode);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("imports nothing but its own files, and stays under 8 KB minified", async () => {
    const out = await build({
      entryPoints: [join(PKG, "src/index.ts")],
      bundle: true,
      minify: true,
      format: "esm",
      platform: "neutral",
      write: false,
      metafile: true,
    });
    const inputs = Object.keys(out.metafile.inputs).map((p) =>
      relative(PKG, join(process.cwd(), p)).split("\\").join("/"),
    );
    expect(inputs.every((p) => p.startsWith("src/"))).toBe(true);
    expect(out.outputFiles[0]?.contents.byteLength).toBeLessThan(8 * 1024);
    const pkg = JSON.parse(readFileSync(join(PKG, "package.json"), "utf8")) as { dependencies?: object };
    expect(pkg.dependencies).toBeUndefined();
  });
});
