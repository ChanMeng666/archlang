import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { compile, offsetToLineCol } from "@chanmeng666/archlang";
import { compile as compileSsr } from "@vue/compiler-ssr";
import { build } from "esbuild";
import MarkdownIt from "markdown-it";
import { describe, expect, it } from "vitest";
import {
  ArchFenceError,
  archMarkdownIt,
  formatDiagnostics,
  type MdastNode,
  remarkArch,
  scopeSvgIds,
} from "../src/index.js";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const PLAN =
  'plan "Studio" {\n  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n  room id=r_main at (0,0) size 4000x3000 label "Main" uses living\n}\n';
const BROKEN = 'plan "Broken" {\n  room id=r at (0,0) size\n}\n';
const fence = (info: string, body: string) => `\`\`\`${info}\n${body}\`\`\`\n`;

const ids = (html: string) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const unescapeText = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

describe("archMarkdownIt", () => {
  const md = () => new MarkdownIt().use(archMarkdownIt, { compile });

  it("inlines the drawing compile() makes, byte for byte apart from its scoped ids", () => {
    const svg = compile(PLAN).svg;
    expect(svg.startsWith("<svg")).toBe(true);
    expect(md().render(fence("arch", PLAN))).toBe(`<div class="arch-plan">${scopeSvgIds(svg, "arch-1-")}</div>\n`);
    const raw = new MarkdownIt().use(archMarkdownIt, { compile, idPrefix: false });
    expect(raw.render(fence("arch", PLAN))).toBe(`<div class="arch-plan">${svg}</div>\n`);
  });

  it("gives two plans on one page no shared id, each reference following its own", () => {
    const html = md().render(fence("arch", PLAN) + fence("arch", PLAN));
    const all = ids(html);
    expect(all.length).toBeGreaterThan(2);
    expect(new Set(all).size).toBe(all.length);
    for (const m of html.matchAll(/url\(#([^)]+)\)/g)) expect(all).toContain(m[1]);
    expect(html).toContain("arch-2-");
    // A new page starts counting again.
    expect(md().render(fence("arch", PLAN))).not.toContain("arch-2-");
  });

  it("leaves `arch static` and other languages to markdown-it", () => {
    const plain = new MarkdownIt();
    for (const src of [fence("arch static", PLAN), fence("js", "let a = 1;\n"), fence("", "x\n")]) {
      expect(md().render(src)).toBe(plain.render(src));
    }
  });

  it("shows a broken plan's errors, escaped, with line:col and code", () => {
    const html = md().render(fence("arch", BROKEN));
    expect(html).toBe(
      '<div class="arch-plan arch-plan--error"><pre>E_PARSE 3:1 Expected a value but found &quot;}&quot;</pre></div>\n',
    );
    expect(html).not.toContain("<svg");
  });

  it("fails the build with onError: throw, naming the page", () => {
    const strict = new MarkdownIt().use(archMarkdownIt, { compile, onError: "throw" });
    expect(() => strict.render(fence("arch", BROKEN), { relativePath: "guide/plans.md" })).toThrow(ArchFenceError);
    expect(() => strict.render(fence("arch", BROKEN), { relativePath: "guide/plans.md" })).toThrow(/guide\/plans\.md/);
  });

  it("writes an <arch-plan> element without compiling, its text read back unchanged, through Vue too", () => {
    const tricky = `${PLAN}# </script> <!--<script> & {{ vue }}  stay   text\nplan "x" # a comment\n`;
    const html = new MarkdownIt().use(archMarkdownIt, { output: "element" }).render(fence("arch", tricky));
    const m = /^<arch-plan class="arch-plan" v-pre><pre>\n([^<]*)<\/pre><\/arch-plan>\n$/.exec(html);
    expect(m).not.toBeNull();
    expect(unescapeText(m?.[1] ?? "")).toBe(tricky);
    // VitePress compiles each page as a Vue template: whitespace and the text must survive it.
    const code = compileSsr(html, { isCustomElement: (tag) => tag === "arch-plan" }).code;
    const pre = /<pre>([^<]*)<\/pre>/.exec(code)?.[1] ?? "";
    expect(unescapeText(pre.replace(/&quot;/g, '"'))).toBe(tricky);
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

describe("diagnostic positions", () => {
  it("count the core's offsets, so a plan with non-ASCII text points at the right line", () => {
    const src = `plan "${"间".repeat(40)}" {\n  room id=r at (0,0) size\n}\n`;
    const errors = compile(src).diagnostics.filter((d) => d.severity === "error");
    expect(errors.length).toBeGreaterThan(0);
    const lines = formatDiagnostics(src, errors);
    errors.forEach((d, i) => {
      const at = offsetToLineCol(src, d.span?.start ?? 0);
      expect(lines[i]).toBe(`${d.code} ${at.line}:${at.col} ${d.message}`);
    });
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
    const html = (n: number) => `<div class="arch-plan">${scopeSvgIds(compile(PLAN).svg, `arch-${n}-`)}</div>\n`;
    expect(t.children?.[0]).toEqual({ type: "html", value: html(1) });
    expect(t.children?.[1]?.children?.[0]).toEqual({ type: "html", value: html(2) });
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
    expect(img?.alt).toBe("Studio");
    expect(decodeURIComponent((img?.url ?? "").replace("data:image/svg+xml;charset=utf-8,", ""))).toBe(
      compile(PLAN).svg,
    );
  });

  it("as image: a broken plan becomes a text code block of its errors, or throws", () => {
    const t = tree(code("arch", BROKEN));
    remarkArch({ compile, as: "image" })(t);
    expect(t.children?.[0]?.type).toBe("code");
    expect(t.children?.[0]?.value).toBe('E_PARSE 3:1 Expected a value but found "}"');
    expect(() =>
      remarkArch({ compile, as: "image", onError: "throw" })(tree(code("arch", BROKEN)), { path: "docs/a.mdx" }),
    ).toThrow(/docs\/a\.mdx/);
  });
});

describe("the package", () => {
  // Nothing to fetch or install at build time: the bundle is only the package's own files.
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

  // As `packages/web-component/test/peer-range.test.ts`: a core MAJOR fails this on purpose. Re-check
  // what the plugins read of `compile()`'s result (`ArchCompileResult`), then move the range.
  it("has a caret peer range that admits the root core version", () => {
    const read = (file: string) => JSON.parse(readFileSync(join(PKG, file), "utf8"));
    const core = read("../../package.json").version as string;
    const range = read("package.json").peerDependencies["@chanmeng666/archlang"] as string;
    expect(range).toMatch(/^\^\d+\.\d+\.\d+$/);
    const [floorMajor, floorMinor, floorPatch] = range.slice(1).split(".").map(Number) as [number, number, number];
    const [major, minor, patch] = core.split(".").map(Number) as [number, number, number];
    expect(major, `core ${core} is outside ${range}`).toBe(floorMajor);
    expect(minor > floorMinor || (minor === floorMinor && patch >= floorPatch), `core ${core} is below ${range}`).toBe(
      true,
    );
  });
});
