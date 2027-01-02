import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { compile, offsetToLineCol } from "@chanmeng666/archlang";
import { compile as compileSsr } from "@vue/compiler-ssr";
import { build } from "esbuild";
import MarkdownIt from "markdown-it";
import { describe, expect, it } from "vitest";
import {
  type ArchCompile,
  type ArchFence,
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
const TWO =
  'plan "Two floors" {\n  level 1 {\n    room id=living at (0,0) size 5000x4000 label "Living" uses living\n  }\n  level 2 {\n    room id=bedroom at (0,0) size 4000x3000 label "Bedroom" uses bedroom\n  }\n}\n';
const BASEMENT = TWO.replace("level 1", "level -1").replace("level 2", "level 1");
const NO_9 = 'error level="9" is not a storey of this plan (its levels are 1, 2)';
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

  it("scopes SVG references without changing text or accessible labels in either HTML renderer", () => {
    const source = 'plan "url(#arch-title)" { room id=r at (0,0) size 3000x2000 label "url(#A-FLOR)" }\n';
    const options = { compile: (s: string) => compile(s, { accessible: true }) };
    const tree: MdastNode = { type: "root", children: [{ type: "code", lang: "arch", value: source }] };
    remarkArch(options)(tree);
    for (const html of [
      new MarkdownIt().use(archMarkdownIt, options).render(fence("arch", source)),
      tree.children?.[0]?.value,
    ]) {
      expect(html).toContain('<title id="arch-1-arch-title">url(#arch-title)</title>');
      expect(html).toContain('aria-labelledby="arch-1-arch-title arch-1-arch-desc"');
      expect(html).toContain('id="arch-1-A-FLOR"');
      expect(html).toContain(">url(#A-FLOR)</text>");
      expect(html).toMatch(/<desc [^>]*>[^<]*url\(#A-FLOR\)/);
    }

    const literal = ' id="fake" href="#x" aria-labelledby="x" url(#x)';
    const svg =
      '<svg aria-describedby="x  other"><g id="x" aria-label="url(#x)" fill="url(#x)" mask="url(#fake)"/>' +
      '<use href="#x" xlink:href="#x" data-href="#x"/><text>' +
      literal +
      "</text></svg>";
    expect(scopeSvgIds(svg, "p-")).toBe(
      '<svg aria-describedby="p-x  other"><g id="p-x" aria-label="url(#x)" fill="url(#p-x)" mask="url(#fake)"/>' +
        '<use href="#p-x" xlink:href="#p-x" data-href="#x"/><text>' +
        literal +
        "</text></svg>",
    );
  });

  it("scopes local paint references inside style elements without touching captions", () => {
    const text = "<title>url(#ink)</title><desc>url(#ink)</desc><text>url(#ink)</text>";
    const svg =
      '<svg><style type="text/css">\n.a { fill: url(#ink); stroke: url(#missing) }\n</style>' +
      '<style><![CDATA[.b{mask:url(#mask)}]]></style><g id="ink" style="mask:url(#mask)"/><mask id="mask"/>' +
      text +
      "</svg>";
    expect(scopeSvgIds(svg, "p-")).toBe(
      '<svg><style type="text/css">\n.a { fill: url(#p-ink); stroke: url(#missing) }\n</style>' +
        '<style><![CDATA[.b{mask:url(#p-mask)}]]></style><g id="p-ink" style="mask:url(#p-mask)"/><mask id="p-mask"/>' +
        text +
        "</svg>",
    );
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

  it("leaves sheet dimensions, diagnostics and unupgraded source to the host stylesheet", () => {
    const paper = 'plan "P" { paper A4 room id=r at (0,0) size 3000x2000 }\n';
    const svg = compile(paper).svg;
    expect(svg).toContain('width="297mm" height="210mm"');
    const sheet = new MarkdownIt().use(archMarkdownIt, { compile, idPrefix: false, className: "sheet" });
    expect(sheet.render(fence("arch", paper))).toBe('<div class="sheet">' + svg + "</div>\n");
    const error = md().render(fence("arch level=9", TWO));
    expect(error).toContain("<pre>" + NO_9.replaceAll('"', "&quot;"));
    const live = new MarkdownIt().use(archMarkdownIt, { output: "element" });
    expect(live.render(fence("arch", paper))).toContain("<pre>\n" + paper + "</pre>");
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
    expect(code).not.toContain("_ssrRenderStyle");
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

it("keeps references local across fragments with the README prefixes or one markdown-it env", () => {
  const readme = readFileSync(join(PKG, "README.md"), "utf8");
  const example = readme.split("## Joining fragments")[1]?.split("## Licence")[0] ?? "";
  const prefixes = [...example.matchAll(/idPrefix: "([^"]+)"/g)].map((m) => m[1]!);
  expect(prefixes).toHaveLength(2);
  const options = { compile: (s: string) => compile(s, { accessible: true }) };
  const sources = [PLAN, PLAN.replace("Studio", "楼上")];
  const md = new MarkdownIt().use(archMarkdownIt, options);
  const env = {};
  for (const pair of [
    sources.map((s) => md.render(fence("arch", s), env)),
    sources.map((s, i) =>
      new MarkdownIt().use(archMarkdownIt, { ...options, idPrefix: prefixes[i] }).render(fence("arch", s)),
    ),
    sources.map((value, i) => {
      const t: MdastNode = { type: "root", children: [{ type: "code", lang: "arch", value }] };
      remarkArch({ ...options, idPrefix: prefixes[i] })(t);
      return t.children?.[0]?.value ?? "";
    }),
  ]) {
    const all = ids(pair.join(""));
    expect(new Set(all).size).toBe(all.length);
    pair.forEach((html, i) => {
      const names = /aria-labelledby="([^"]+)"/.exec(html)?.[1]?.split(" ");
      expect(names).toHaveLength(2);
      expect(html).toContain('<title id="' + names![0] + '">' + (i === 0 ? "Studio" : "楼上") + "</title>");
      expect(html).toContain('<desc id="' + names![1] + '">');
    });
  }
});

describe("diagnostic positions", () => {
  it("uses the compiler's error positions and matches its line rule for diagnostics alone", () => {
    for (const source of ['plan "C" {\r?\r}', 'plan "C" {\r\n?\r\n}', 'plan "C" {\r?\n}', '\uFEFFplan "间" { ? }']) {
      const result = compile(source);
      expect(result.errors).toHaveLength(1);
      const { line, col } = result.errors[0]!;
      const expected = "E_PARSE " + line + ":" + col + ' Unexpected character "?"';
      const t: MdastNode = { type: "root", children: [{ type: "code", lang: "arch", value: source }] };
      remarkArch({ compile, as: "image" })(t);
      expect(t.children?.[0]?.value).toBe(expected);
      expect(formatDiagnostics(source, result.diagnostics)).toEqual([
        expected,
        "W_EMPTY_PLAN Plan draws no element, lot line or axes (a shown route and notes do not count)",
      ]);
    }
    // An imported module's position cannot be inferred from the fence text.
    const t: MdastNode = { type: "root", children: [{ type: "code", lang: "arch", value: PLAN }] };
    remarkArch({
      as: "image",
      compile: () => ({
        svg: "",
        diagnostics: [{ severity: "error", message: "Missing", span: { start: 0, end: 1 } }],
        errors: [{ message: "Missing", line: 7, col: 12 }],
      }),
    })(t);
    expect(t.children?.[0]?.value).toBe("error 7:12 Missing");
  });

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

  it("uses the parsed plan name for image alt text, including escapes and the requested storey", () => {
    const quoted = 'plan "A\\" B" { room id=r at (0,0) size 3000x2000 }';
    const chinese = TWO.replace("Two floors", '二层 \\"小屋\\"');
    const t = tree(code("arch", quoted), code("arch", chinese, "level=2"));
    remarkArch({ compile, as: "image" })(t);
    expect(t.children?.map((n) => n.alt)).toEqual(['A" B', '二层 "小屋", level 2']);

    const minimal = tree(code("arch", "custom syntax"));
    remarkArch({ compile: () => ({ svg: "<svg/>", diagnostics: [] }), as: "image" })(minimal);
    expect(minimal.children?.[0]?.alt).toBe("Floor plan");
  });

  it("recovers image names from source only when the compiler omits the name", () => {
    const stripped: ArchCompile = (source) => {
      const { svg, diagnostics, pages } = compile(source);
      return { svg, diagnostics, pages };
    };
    const escaped = '\uFEFF# plan "Ignore"\rplan # header\r "A\\" B\\\\C\\n小屋" { room at (0,0) size 3000x2000 }';
    const t = tree(code("arch", PLAN), code("arch", escaped), code("arch", TWO, "level=2"));
    remarkArch({ compile: stripped, as: "image" })(t);
    const name = 'A" B\\C\n小屋';
    expect(compile(escaped).ast?.name).toBe(name);
    expect(t.children?.map((n) => n.alt)).toEqual(["Studio", name, "Two floors, level 2"]);

    const override = tree(code("arch", PLAN));
    remarkArch({ compile: () => ({ svg: "<svg/>", diagnostics: [], ast: { name: "From AST" } }), as: "image" })(
      override,
    );
    expect(override.children?.[0]?.alt).toBe("From AST");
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

describe("a fence's level", () => {
  const pages = compile(TWO).pages ?? [];
  const svgOf = (level: number) => pages.find((p) => p.level === level)?.svg ?? "";
  type Options = { compile?: ArchCompile; onError?: "show" | "throw"; output?: "svg" | "element" };
  const remark = (meta: string | null, value: string, options: Options & { as?: "html" | "image" }) => {
    const t: MdastNode = { type: "root", children: [{ type: "code", lang: "arch", meta, value }] };
    remarkArch({ compile, idPrefix: false, ...options })(t, { path: "a.md" });
    return t.children?.[0];
  };
  const info = (meta: string | null) => (meta === null ? "arch" : `arch ${meta}`);
  // Each entry: what it draws, or the text of its problem.
  const entries: Record<string, (meta: string | null, src: string, options?: Options) => string> = {
    "markdown-it": (meta, src, options) =>
      new MarkdownIt()
        .use(archMarkdownIt, { compile, idPrefix: false, ...options })
        .render(fence(info(meta), src), { path: "a.md" }),
    "remark, html": (meta, src, options) => remark(meta, src, { ...options })?.value ?? "",
    "remark, image": (meta, src, options) => {
      const node = remark(meta, src, { ...options, as: "image" });
      const svg = decodeURIComponent((node?.url ?? "").replace("data:image/svg+xml;charset=utf-8,", ""));
      return node?.type === "image"
        ? `<div class="arch-plan">${svg}</div>\n`
        : `<div class="arch-plan arch-plan--error"><pre>${(node?.value ?? "").replaceAll('"', "&quot;")}</pre></div>\n`;
    },
  };
  const drawn = (svg: string) => `<div class="arch-plan">${svg}</div>\n`;
  const problem = (line: string) =>
    `<div class="arch-plan arch-plan--error"><pre>${line.replaceAll('"', "&quot;")}</pre></div>\n`;

  it("has two storeys that draw differently to choose from", () => {
    expect(pages.map((p) => p.level)).toEqual([1, 2]);
    expect(svgOf(1)).not.toBe(svgOf(2));
    expect(compile(TWO).svg).toBe(svgOf(1));
  });

  for (const [name, draw] of Object.entries(entries)) {
    describe(name, () => {
      it("draws the storey asked for, quoted or not, beside other words", () => {
        for (const meta of [
          "level=2",
          'level="2"',
          "level='2'",
          "wide level=2",
          "level=2 level=1",
          '"My plan"level=2',
          '"楼上"level=2',
          "wide 'My plan'level=2",
          '"My level=1 plan"level="2"',
          "[Upper floor]level=2",
          "level=2[Upper floor]",
          "[Upper level=1]level=2",
          'level="2"[Upper floor]',
        ]) {
          expect(draw(meta, TWO), meta).toBe(drawn(svgOf(2)));
        }
        expect(draw("level=1", TWO)).toBe(drawn(svgOf(1)));
      });

      it("draws the lowest storey without one, and a plan without levels as before", () => {
        expect(draw(null, TWO)).toBe(drawn(svgOf(1)));
        expect(draw("wide", TWO)).toBe(drawn(svgOf(1)));
        expect(draw('title="My plan"level=2', TWO)).toBe(drawn(svgOf(1)));
        expect(draw(null, PLAN)).toBe(drawn(compile(PLAN).svg));
      });

      it("shows a level the plan does not declare as an error", () => {
        expect(draw("level=9", TWO)).toBe(problem(NO_9));
        expect(draw("level=", TWO)).toBe(problem(NO_9.replace("9", "")));
        expect(draw("level=1", PLAN)).toBe(
          problem('error level="1" cannot be drawn: the compiler returned no separate storeys for this plan'),
        );
      });

      it("draws a storey below ground", () => {
        const basement = compile(BASEMENT).pages ?? [];
        expect(basement.map((p) => p.level)).toEqual([-1, 1]);
        expect(basement[0]?.svg).not.toBe(basement[1]?.svg);
        expect(draw("level=-1", BASEMENT)).toBe(drawn(basement[0]?.svg ?? ""));
        expect(draw("level=1", BASEMENT)).toBe(drawn(basement[1]?.svg ?? ""));
      });

      it("does not say a plan has no levels when compile passed no pages on", () => {
        const noPages = (source: string) => {
          const { svg, diagnostics } = compile(source);
          return { svg, diagnostics };
        };
        expect(draw("level=2", TWO, { compile: noPages })).toBe(
          problem('error level="2" cannot be drawn: the compiler returned no separate storeys for this plan'),
        );
        expect(draw(null, TWO, { compile: noPages })).toBe(drawn(svgOf(1)));
      });

      it("reads no level= out of a quoted value or a bracketed title with spaces", () => {
        const titles = [
          'title="Plan, level=2 of 3"',
          "title='Plan, level=2 of 3'",
          "[Upper floor level=2]",
          "{1}[a level=2 b]",
        ];
        for (const title of titles) {
          expect(draw(title, TWO), title).toBe(drawn(svgOf(1)));
          expect(draw(`${title} level=2`, TWO), title).toBe(drawn(svgOf(2)));
          expect(draw(`level=2 ${title}`, TWO), title).toBe(drawn(svgOf(2)));
        }
        // An apostrophe or a bracket that nothing closes hides no level.
        for (const meta of ["Bob's level=2 Ann's", "[open level=2", "'open level=2", "[plan] level=2"]) {
          expect(draw(meta, TWO), meta).toBe(drawn(svgOf(2)));
        }
      });

      it("shows the plan's own errors first", () => {
        expect(draw("level=9", BROKEN)).toBe(draw(null, BROKEN));
        expect(draw("level=9", BROKEN)).toContain("E_PARSE 3:1");
      });

      it("fails the build with onError: throw, naming the page", () => {
        const strict = () => draw("level=9", TWO, { onError: "throw" });
        expect(strict).toThrow(ArchFenceError);
        expect(strict).toThrow(`an arch block in a.md cannot be drawn:\n${NO_9}`);
        expect(draw("level=2", TWO, { onError: "throw" })).toBe(drawn(svgOf(2)));
      });
    });
  }

  it("keeps the first quoted level verbatim for hooks, elements and errors", () => {
    const seen: (string | undefined)[] = [];
    const md = new MarkdownIt().use(archMarkdownIt, {
      compile,
      render(_f, context) {
        seen.push(context.level);
        return undefined;
      },
    });
    for (const [meta, value] of [
      ['level="2 " level=1', "2 "],
      ['"My plan"level="2 " level=1', "2 "],
      ["level='  二 \t 层  ' level=2", "  二 \t 层  "],
      ['title="A static level=1 view" [a level=1 b] level="2"', "2"],
      ['level="" level=2', ""],
      ['level="[Upper floor]" level=2', "[Upper floor]"],
      ['level="2 static level=1" level=2', "2 static level=1"],
    ] as const) {
      const html = md.render(fence(info(meta), TWO));
      expect(seen.pop(), meta).toBe(value);
      const el = remark(meta, TWO, { output: "element" });
      expect(el?.value).toContain(' level="' + value + '"');
      if (value === "2") expect(html).toContain("Bedroom");
      else expect(html).toContain("level=&quot;" + value + "&quot; is not a storey");
    }
  });

  it("scopes the ids of two storeys of one plan on one page", () => {
    const html = new MarkdownIt()
      .use(archMarkdownIt, { compile })
      .render(fence("arch level=1", TWO) + fence("arch level=2", TWO));
    expect(html).toBe(drawn(scopeSvgIds(svgOf(1), "arch-1-")) + drawn(scopeSvgIds(svgOf(2), "arch-2-")));
  });

  it("escapes the level it could not find", () => {
    const html = entries["markdown-it"]?.("level=<b>&", TWO) ?? "";
    expect(html).toContain("level=&quot;&lt;b&gt;&amp;&quot; is not a storey");
  });

  it("names the level in an image's alt text only when the fence gives one", () => {
    expect(remark("level=2", TWO, { as: "image" })?.alt).toBe("Two floors, level 2");
    expect(remark(null, TWO, { as: "image" })?.alt).toBe("Two floors");
  });

  it('becomes the level attribute with output: "element", which is unchanged without one', () => {
    for (const draw of [entries["markdown-it"], entries["remark, html"]]) {
      const open = (meta: string | null) =>
        /^<arch-plan[^>]*>/.exec(draw?.(meta, TWO, { output: "element" }) ?? "")?.[0];
      expect(open("level=2")).toBe('<arch-plan class="arch-plan" level="2" v-pre>');
      expect(open('level="><i>')).toBe('<arch-plan class="arch-plan" level="&quot;&gt;&lt;i&gt;" v-pre>');
      expect(open(null)).toBe('<arch-plan class="arch-plan" v-pre>');
    }
  });

  it("draws a quoted title containing static and passes it as one flag to both hooks", () => {
    const seen: string[][] = [];
    const options = {
      compile,
      idPrefix: false as const,
      render(f: ArchFence) {
        seen.push(f.flags);
        return undefined;
      },
    };
    const meta = 'title="a static view"';
    const md = new MarkdownIt().use(archMarkdownIt, options);
    const t: MdastNode = { type: "root", children: [{ type: "code", lang: "arch", meta, value: PLAN }] };
    const expected = drawn(compile(PLAN).svg);
    expect(md.render(fence(info(meta), PLAN))).toBe(expected);
    remarkArch(options)(t);
    expect(t.children?.[0]).toEqual({ type: "html", value: expected });
    expect(seen).toEqual([[meta], [meta]]);
  });

  it("leaves `static level=2` as code", () => {
    const src = fence("arch static level=2", TWO);
    expect(new MarkdownIt().use(archMarkdownIt, { compile }).render(src)).toBe(new MarkdownIt().render(src));
    for (const as of ["html", "image"] as const) {
      expect(remark("static level=2", TWO, { as })).toEqual({
        type: "code",
        lang: "arch",
        meta: "static level=2",
        value: TWO,
      });
    }
  });
});

describe("the package", () => {
  it.each(["README.md", "../../docs-site/embed.md"])("bundles the VitePress theme entry from %s", async (file) => {
    const doc = readFileSync(join(PKG, file), "utf8");
    const entry = new MarkdownIt()
      .parse(doc, {})
      .find(
        (token) =>
          token.type === "fence" && token.content.includes('import "@chanmeng666/archlang-markdown/responsive.css"'),
      );
    expect(entry).toBeDefined();
    const out = await build({
      stdin: { contents: entry!.content, loader: "ts", resolveDir: PKG },
      bundle: true,
      external: ["vitepress/theme"],
      format: "esm",
      outdir: "out",
      write: false,
      metafile: true,
    });
    const js = Object.values(out.metafile.outputs).find((output) => output.entryPoint);
    expect(js?.exports).toContain("default");
    expect(js?.imports.map((item) => item.path)).toContain("vitepress/theme");
    expect(out.outputFiles.find((f) => f.path.endsWith(".css"))?.text).toContain(":where(.arch-plan > svg)");
  });

  it("ships the optional stylesheet as a CSS import that bundlers must keep", () => {
    const pkg = JSON.parse(readFileSync(join(PKG, "package.json"), "utf8"));
    expect(pkg.files).toContain("responsive.css");
    expect(pkg.exports["./responsive.css"]).toBe("./responsive.css");
    expect(pkg.sideEffects).toContain("./responsive.css");
    const css = readFileSync(join(PKG, "responsive.css"), "utf8");
    expect(css).toContain(":where(.arch-plan > svg)");
    expect(css).toContain(":where(.arch-plan > pre)");
  });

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
