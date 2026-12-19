/**
 * The simulated demos (card RM9.244): a chat whose assistant calls ArchLang's MCP tools, a code
 * editor that underlines a mistake and fixes it, the command-line tool at work, and the still from a
 * picture to a plan. `docs-site/demos.mjs` holds the one hand-written script (`DEMOS`) and derives
 * everything a tool prints in them (sync-docs.mjs writes it out, site-markdown.mjs copies it into each
 * page's Markdown twin, components/SimDemo.vue draws it). This runs that derivation on `src/` and holds
 * what the card asks:
 *
 * - every answer the chat shows is the real MCP tools' answer: the server is built here
 *   (`createServer`, packages/mcp) and called over the SDK's in-process transport, and each call and
 *   answer, shortened by the same `excerpt()`, equals the demo's;
 * - the editor's problem, its message, its place and its quick fix are what the VS Code extension's
 *   handlers (editors/vscode/src/handlers.ts) publish and offer for the same text, and the fix clears it;
 * - the command line's output is the command-line tool's own (`runArch`, in-process), and the drawing
 *   shown is the file it wrote;
 * - the build fails when the script no longer holds: a wrong example, a finding that vanished, a fix
 *   that no longer clears, a tool, command or flag that no longer exists, or a picture page that
 *   stops saying ArchLang does not read pictures (planted here in memory);
 * - the component plays once, has a real Replay button, honours reduced motion and keeps its size,
 *   and the text a reader sees uses plain words.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CodeActionKind, CodeActionTriggerKind } from "vscode-languageserver-protocol";
import { afterAll, beforeAll, describe as suite, expect, it } from "vitest";
import { createHandlers } from "../editors/vscode/src/handlers.js";
import { createServer } from "../packages/mcp/src/server.js";
import * as core from "../src/index.js";
import { runArch } from "./helpers/cli.js";
// Imported statically (as test/docs-features.test.ts does) so that the local gate's import graph runs
// this file when demos.mjs changes; its exports are typed below.
// @ts-expect-error plain .mjs module without declarations
import * as demosModule from "../docs-site/demos.mjs";
// @ts-expect-error plain .mjs module without declarations
import * as featuresModule from "../docs-site/features.mjs";

const { FEATURES } = featuresModule as unknown as { FEATURES: unknown[] };

type Picture = { src: string; width: number; height: number; alt: string };
type Turn = {
  step: number;
  who: string;
  text?: string;
  tool?: string;
  call?: string;
  answer?: string;
  picture?: Picture;
};
type Demo = {
  key: string;
  label: string;
  page: string;
  kind: string;
  note: string;
  steps: number;
  stepMs: number;
  turns?: Turn[];
  file?: string;
  lines?: string[];
  mark?: { line: number; col: number; start: number; end: number; typed: string };
  problem?: { severity: string; code: string; message: string };
  fix?: { title: string };
  runs?: Array<{ step: number; outputStep: number; command: string; output: string }>;
  drawingStep?: number;
  picture?: Picture;
  start?: Picture;
  between?: string;
  end?: Picture;
  captions?: { start: string; end: string };
  outside?: { note: string; how: string; command: string; rest: string };
};
type Row = Record<string, unknown> & { key: string };
type Run = (
  argv: string[],
  cwd: string,
) => Promise<{ status: number | null; stdout: string; stderr: string; failure?: string }>;
type Page = { files: Record<string, string>; demos: Record<string, Demo> };
const {
  DEMOS,
  DEMO_PICTURES,
  EDITOR_NO_ARCH_DRAWING,
  MAX_PLAY_MS,
  demosPage,
  demoMarkdown,
  excerpt,
  finalSource,
  mcpTools,
} = demosModule as unknown as {
  EDITOR_NO_ARCH_DRAWING: string;
  DEMOS: Row[];
  DEMO_PICTURES: string;
  MAX_PLAY_MS: number;
  demosPage: (repo: string, core: object, run: Run, table?: Row[]) => Promise<Page>;
  demoMarkdown: (d: Demo) => string;
  excerpt: (value: object) => string;
  finalSource: (repo: string, key: string, extractArchBlocks: typeof core.extractArchBlocks) => string;
  mcpTools: (repo: string) => string[];
};

const repo = process.cwd();
const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const run: Run = (argv, cwd) => runArch(argv, { cwd });
const row = (key: string): Row => DEMOS.find((d) => d.key === key)!;
/** The script with one row changed (and only that row, so each planted fault runs one demo). */
const only = (key: string, change: Record<string, unknown>): Row[] => [{ ...row(key), ...change }];
const failsWith = (table: Row[], why: RegExp, c: object = core) =>
  expect(demosPage(repo, c, run, table)).rejects.toThrow(why);

let page: Page;
let client: Client;
beforeAll(async () => {
  page = await demosPage(repo, core, run);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer().connect(serverSide);
  client = new Client({ name: "docs-demos-test", version: "0.0.0" });
  await client.connect(clientSide);
}, 120_000);
afterAll(async () => {
  await client?.close();
});
const demo = (key: string): Demo => page.demos[key]!;

/** Words a reader with no technical background would have to look up, outside code and tool output. */
const JARGON =
  /\b(AST|DSL|deterministic\w*|lint\w*|SVG|DXF|PDF|PNG|JSON|TXT|API|syntax|pars(e|er|ing)|compiler|render\w*|annotat\w*|diagnostic\w*|HTML)\b/i;
/** No surface claims to be first or only (RM-D315), nor uses the words RM-D314 rules out. */
const BANNED = /(?<![-\w])(first|only)\b|\b(design|layout|lay out|arrang)\w*/i;
/** Every sentence a demo shows a reader in plain words (code and what a tool prints are exempt). */
const prose = (d: Demo): string[] => [
  d.label,
  d.note,
  ...(d.turns ?? [])
    .filter((t) => t.who !== "tool")
    .map((t) => t.text!.replace(/^The check says: .*? I will/, "I will")),
  ...(d.turns ?? []).flatMap((t) => (t.picture ? [t.picture.alt] : [])),
  ...[d.picture, d.start, d.end].flatMap((p) => (p ? [p.alt] : [])),
  d.between ?? "",
  ...(d.outside ? [d.outside.note, d.outside.how, d.outside.rest] : []),
  ...(d.captions ? [d.captions.start, d.captions.end] : []),
];

suite("the simulated demos", () => {
  it("pins the script: one demo per surface, each on the page it opens, and the picture tile's still", () => {
    expect(DEMOS.map((d) => [d.key, d.page])).toEqual([
      ["chat", "/mcp"],
      ["editor", "/vs-code"],
      ["cli", "/cli"],
      ["image", "/from-an-image"],
    ]);
    expect(DEMO_PICTURES).toBe("/demo-pictures");
    expect(Object.keys(page.files).sort()).toEqual([
      "chat.draft.svg",
      "chat.fixed.svg",
      "cli.plan.svg",
      "editor.plan.svg",
      "image.plan.svg",
      "image.sketch.svg",
    ]);
    for (const f of Object.values(page.files)) expect(f).toMatch(/^<svg\b/);
  });

  it("calls MCP tools that the server serves, and shows each call and answer as the real tool gives it", async () => {
    const listed = (await client.listTools()).tools;
    expect(mcpTools(repo)).toEqual(expect.arrayContaining(listed.map((t) => t.name).filter((n) => n !== "read_me")));
    const d = demo("chat");
    const calls = d.turns!.filter((t) => t.who === "tool");
    expect(calls.map((t) => t.tool)).toEqual(["compile", "lint", "compile"]);
    const script = (
      row("chat").turns as Array<{ tool?: string; plan?: string; args?: Record<string, unknown> }>
    ).filter((t) => t.tool);
    const source = read(row("chat").plan as string);
    const plans: Record<string, string> = {
      draft: source
        .split("\n")
        .filter((l) => !l.trimStart().startsWith(row("chat").drop as string))
        .join("\n"),
      fixed: source,
    };
    for (const [i, t] of calls.entries()) {
      const s = script[i]!;
      const tool = listed.find((x) => x.name === t.tool)!;
      expect(tool, t.tool).toBeDefined();
      const args = { source: plans[s.plan!]!, ...(s.args ?? {}) };
      // Every argument the demo sends is one the tool takes.
      for (const k of Object.keys(args))
        expect(Object.keys(tool.inputSchema.properties ?? {}), `${t.tool} ${k}`).toContain(k);
      const result = await client.callTool({ name: t.tool!, arguments: args });
      const text = (result.content as Array<{ type: string; text?: string }>).find((c) => c.type === "text")!.text!;
      const answer = JSON.parse(text) as Record<string, unknown>;
      expect(t.call, `call ${i + 1}`).toBe(excerpt(args));
      expect(t.answer, `answer ${i + 1}`).toBe(excerpt(answer));
      // The drawing shown is the one the answer carries.
      if (t.picture) expect(page.files[t.picture.src.slice(DEMO_PICTURES.length + 1)]).toBe(answer.output);
    }
    // The finding the assistant quotes is the real one, and the plan as written draws clean.
    expect(calls[1]!.answer).toContain('"code": "W_ROOM_MISSING_DEFINING"');
    const quoted = d.turns!.find((t) => t.text?.startsWith("The check says: "))!.text!;
    expect(quoted).toContain(core.lint(plans.draft!)[0]!.message);
    expect(core.lint(plans.fixed!)).toEqual([]);
  });

  it("underlines the problem the editor extension publishes, and its quick fix clears it", () => {
    const d = demo("editor");
    const handlers = createHandlers(core);
    const [from, to] = row("editor").mistake as [string, string];
    const source = read(row("editor").plan as string);
    const typed = source.replace(from, to);
    const uri = "file:///house.arch";
    const published = handlers.diagnostics(typed, uri);
    expect(published).toHaveLength(1);
    const p = published[0]!;
    expect(p.code).toBe(d.problem!.code);
    expect(p.message).toBe(d.problem!.message);
    expect(p.severity).toBe(1);
    expect([p.range.start.line + 1, p.range.start.character + 1]).toEqual([d.mark!.line, d.mark!.col]);
    expect(p.range.end.character).toBe(d.mark!.end);
    expect(d.mark!.typed).toBe(typed.split("\n")[d.mark!.line - 1]);
    const fixes = handlers
      .codeAction(typed, uri, p.range, [CodeActionKind.QuickFix], CodeActionTriggerKind.Invoked)
      .filter((a) => a.isPreferred);
    expect(fixes.map((a) => a.title)).toEqual([d.fix!.title]);
    const edits = fixes[0]!.edit!.changes![uri]!;
    expect(edits).toHaveLength(1);
    const lines = typed.split("\n");
    const e = edits[0]!;
    expect(e.range.start.line).toBe(e.range.end.line);
    const line = lines[e.range.start.line]!;
    lines[e.range.start.line] = line.slice(0, e.range.start.character) + e.newText + line.slice(e.range.end.character);
    const fixed = lines.join("\n");
    expect(fixed).toBe(source);
    expect(handlers.diagnostics(fixed, uri)).toEqual([]);
    expect(d.lines!.join("\n")).toBe(source.replace(/\n$/, ""));
    expect(page.files["editor.plan.svg"]).toBe(core.compile(source, { noCache: true }).svg);
    // Typed, the problem listed, the quick fix offered, applied: no step for a drawing.
    expect(d.steps).toBe(4);
  });

  it("says the editor does not draw .arch files: in the demo, on /vs-code under it, and on the /features tile", () => {
    const d = demo("editor");
    expect(EDITOR_NO_ARCH_DRAWING).toBe("The editor does not draw .arch files.");
    // The extension does draw a plan in a Markdown preview (editors/vscode/README.md), and the caption names it.
    expect(read("editors/vscode/README.md")).toContain("Markdown preview");
    expect(d.outside!.rest).toContain("preview of a Markdown file");
    expect(d.note).toContain(EDITOR_NO_ARCH_DRAWING);
    expect(d.outside!.note).toBe(`Not shown in the editor. ${EDITOR_NO_ARCH_DRAWING}`);
    // The command the caption names is one the command-line tool has, on the demo's own file.
    expect(d.outside!.command).toBe(`archlang compile ${d.file}`);
    expect(core.buildManifest("demo").commands.map((c) => c.name)).toContain("compile");
    expect(demoMarkdown(d)).toContain(`Not shown in the editor. ${EDITOR_NO_ARCH_DRAWING}`);
    // The component draws the caption, outside the editor window, and no stand-in that answers the fix.
    const vue = read("docs-site/.vitepress/theme/components/SimDemo.vue");
    const template = vue.slice(vue.indexOf("<template>"), vue.indexOf("</template>\n\n<style"));
    const editorAt = template.indexOf('<div class="sim__editor">');
    const outsideAt = template.indexOf('<figure class="sim__view sim__outside">');
    expect(outsideAt).toBeGreaterThan(editorAt);
    expect(template.slice(outsideAt)).toMatch(
      /^<figure class="sim__view sim__outside">\s*<p class="sim__outside-tag">\{\{ d\.outside!\.note \}\}<\/p>/,
    );
    expect(template).toContain("<code>{{ d.outside!.command }}</code>");
    expect(template.slice(outsideAt, template.indexOf("</figure>", outsideAt))).not.toMatch(/later\(|step/);
    expect(vue).not.toContain("No drawing while");
    // /vs-code says it right under the demo; the /features tile says it in its sentence.
    const md = read("docs-site/vs-code.md");
    const after = md.slice(md.indexOf('<SimDemo which="editor" />') + '<SimDemo which="editor" />'.length).trimStart();
    expect(after.startsWith(EDITOR_NO_ARCH_DRAWING)).toBe(true);
    const tile = (FEATURES as Array<{ key: string; sentence: string; show: { demo?: string } }>).find(
      (f) => f.show.demo === "editor",
    )!;
    expect(tile.sentence.toLowerCase()).toContain(EDITOR_NO_ARCH_DRAWING.slice(0, -1).toLowerCase());
  });

  it("shows the command-line tool's own output, and the drawing is the file it wrote", async () => {
    const d = demo("cli");
    expect(d.runs!.map((r) => r.command)).toEqual([
      "archlang compile tiny-house.arch -o tiny-house.svg",
      "archlang lint tiny-house.arch --json",
    ]);
    const source = read("examples/tiny-house.arch");
    const svg = core.compile(source, { noCache: true }).svg;
    expect(d.runs![0]!.output).toBe(`✓ tiny-house.arch → tiny-house.svg (${Buffer.byteLength(svg)} bytes, SVG)`);
    const lint = JSON.parse(d.runs![1]!.output) as { ok: boolean; diagnostics: unknown[] };
    expect(lint.ok).toBe(true);
    expect(lint.diagnostics).toEqual([]);
    expect(page.files["cli.plan.svg"]).toBe(svg);
    // The command, then its output; the drawing after the command that wrote it.
    expect(d.runs!.map((r) => [r.step, r.outputStep])).toEqual([
      [0, 1],
      [3, 4],
    ]);
    expect(d.drawingStep).toBe(2);
    expect(d.steps).toBe(5);
  });

  it("starts the picture tile from a sketch of the page's worked example and ends on its real drawing", () => {
    const d = demo("image");
    const doc = read("docs/from-an-image.md");
    expect(doc).toContain("ArchLang does not read images.");
    const source = finalSource(repo, "image", core.extractArchBlocks);
    expect(doc).toContain(source);
    expect(page.files["image.plan.svg"]).toBe(core.compile(source, { noCache: true }).svg);
    const sketch = page.files["image.sketch.svg"]!;
    // The sketch is the drawing itself, its text hidden and its lines made rough: nothing is redrawn.
    const lines = core.compile(source, { noCache: true, drawingOnly: true }).svg;
    const styleAt = sketch.indexOf("<defs>");
    const styleEnd = sketch.indexOf("</style>") + "</style>".length;
    expect(sketch.slice(0, styleAt) + sketch.slice(styleEnd)).toBe(lines);
    expect(d.steps).toBe(1);
    expect(d.between).toContain("never the picture");
    // The sketch says, where it is shown, that it is made from the plan; the note that a real result
    // is a starting point to check, not a copy of the picture (as docs/from-an-image.md says).
    expect(d.captions).toEqual({
      start: "A sketch made from the finished plan, standing in for your photo",
      end: "What ArchLang draws from the text",
    });
    expect(d.note).toContain("a starting point to check against the building, not a copy of the picture");
    expect(doc).toContain("a starting point to confirm, not a\ncopy of the image");
    const md = demoMarkdown(d);
    expect(md).toContain(`${d.captions!.start}:`);
    expect(md).toContain(`${d.captions!.end}:`);
    const vue = read("docs-site/.vitepress/theme/components/SimDemo.vue");
    expect(vue).toContain("<figcaption>{{ d.captions!.start }}</figcaption>");
    expect(vue).toContain("<figcaption>{{ d.captions!.end }}</figcaption>");
  });

  it("plays each demo within the time the card allows, and shows the drawings with a size", () => {
    expect(MAX_PLAY_MS).toBe(12000);
    for (const d of Object.values(page.demos)) {
      expect(d.stepMs * (d.steps - 1), d.key).toBeLessThanOrEqual(MAX_PLAY_MS);
      for (const p of [d.picture, d.start, d.end, ...(d.turns ?? []).map((t) => t.picture)].filter(
        Boolean,
      ) as Picture[]) {
        expect(p.width, p.src).toBeGreaterThan(0);
        expect(p.height, p.src).toBeGreaterThan(0);
        expect(p.alt.length, p.src).toBeGreaterThan(20);
      }
    }
  });

  it("speaks in plain words, outside code and what a tool prints, and claims nothing first or only", () => {
    for (const d of Object.values(page.demos))
      for (const text of prose(d)) {
        expect(BANNED.exec(text)?.[0], `${d.key}: "${text}"`).toBeUndefined();
        expect(JARGON.exec(text)?.[0], `${d.key}: "${text}"`).toBeUndefined();
      }
  });

  it("writes each demo into its page's Markdown twin as text, with its Demo label", () => {
    for (const d of Object.values(page.demos)) {
      const md = demoMarkdown(d);
      expect(md.startsWith(`**Demo: ${d.label.toLowerCase()}.**`), d.key).toBe(true);
      expect(md).not.toMatch(/^</m);
    }
    expect(demoMarkdown(demo("chat"))).toContain(demo("chat").turns![2]!.answer!);
    expect(demoMarkdown(demo("editor"))).toContain(demo("editor").problem!.message);
    expect(demoMarkdown(demo("cli"))).toContain(demo("cli").runs![1]!.output);
  });

  it("puts each demo on its page, under the opening paragraph", () => {
    for (const p of ["docs-site/mcp.md", "docs-site/vs-code.md", "docs-site/agents.md"]) {
      const md = read(p);
      const at = md.indexOf("<SimDemo which=");
      expect(at, p).toBeGreaterThan(0);
      // Within the first screen: no heading between the title and the demo.
      expect(md.slice(md.indexOf("\n# "), at).match(/^##/m), p).toBeNull();
      expect(md).toContain('import SimDemo from "./.vitepress/theme/components/SimDemo.vue";');
    }
    // The two canonical docs get theirs in their site copy only (sync-docs.mjs `withDemo`).
    const sync = read("docs-site/sync-docs.mjs");
    expect(sync).toContain("const siteBody = withDemo(linkRewrite(body, src), dest);");
    expect(sync).toContain('["docs/cli-reference.md", "cli.md"]');
    expect(sync).toContain('["docs/from-an-image.md", "from-an-image.md"]');
  });

  it("plays once when seen, replays on a real button, and shows the last frame without motion or scripts", () => {
    const vue = read("docs-site/.vitepress/theme/components/SimDemo.vue");
    const template = vue.slice(vue.indexOf("<template>"), vue.indexOf("</template>\n\n<style"));
    // The server's HTML is the last frame: every step is drawn, a later one only see-through
    // in its place, so a screen reader reads the whole result while it plays too.
    expect(vue).toContain("const step = ref(d.value.steps - 1);");
    expect(vue).toContain(".sim__later {\n  opacity: 0;\n  pointer-events: none;\n}");
    // What cannot be seen yet takes no keyboard focus, and the button is not offered without scripts.
    expect(template).toContain(':tabindex="step < r.outputStep ? -1 : 0"');
    expect(template).toContain(":class=\"{ 'sim__replay--idle': !live }\"");
    expect(vue).toContain('{ rootMargin: "0px 0px -25% 0px" }');
    expect(vue).toContain('window.matchMedia?.("(prefers-reduced-motion: reduce)").matches');
    expect(vue).toContain("seen?.disconnect();");
    expect(vue).not.toMatch(/setInterval|\bloop\b|autoplay/);
    // One button, a real one, that replays (its condition holds a `>`, so it is found by its text).
    expect(template.split("<button").length - 1).toBe(1);
    // aria-disabled while it plays, never `disabled`, which would drop the focus of the key that pressed it.
    expect(template).toContain(":aria-disabled=\"playing ? 'true' : 'false'\"");
    expect(template).toContain('@click="replay"');
    expect(template).not.toMatch(/:disabled=/);
    expect(vue).toContain("function replay(): void {\n  if (playing.value) return;\n  play();\n}");
    expect(template).toContain('<span class="sim__tag">Demo</span>');
    for (const img of template.match(/<img\b[^>]*>/g) ?? []) {
      expect(img).toMatch(/:width="/);
      expect(img).toMatch(/:height="/);
      expect(img).toMatch(/:alt="/);
    }
    // Light only: colours come from the site's tokens.
    const style = vue.slice(vue.indexOf("<style scoped>"));
    expect(style).not.toMatch(/#[0-9a-f]{3,8}\b|\brgb\(|prefers-color-scheme|\.dark\b/i);
  });
});

suite("the demos fail the build when the script no longer holds", () => {
  const timeout = { timeout: 120_000 };

  it(
    "a wrong example: the line the chat adds is not in the plan, or the plan has another finding",
    timeout,
    async () => {
      await failsWith(
        only("chat", { plan: "examples/tiny-house.arch" }),
        /chat: `furniture double_bed` is not one line/,
      );
      await failsWith(
        only("editor", { plan: "examples/tiny-house.arch" }),
        /editor: `window on living.top` is not once/,
      );
      await failsWith(
        only("cli", { plan: "examples/two-bed.arch" }),
        /cli: `lint two-bed.arch --json` reports W_SCALE_WITHOUT_PAPER/,
      );
    },
  );

  it("a finding that vanished: the check reports nothing on the draft", timeout, async () => {
    const quiet = { ...core, lint: () => [] };
    await failsWith(
      only("chat", {}),
      /chat: lint on the draft plan reports nothing, not W_ROOM_MISSING_DEFINING/,
      quiet,
    );
    await failsWith(
      only("editor", { code: "E_UNKNOWN_REF" }),
      /editor: the typed plan has E_PARSE, not E_UNKNOWN_REF alone/,
    );
  });

  it("a fix that no longer clears: no quick fix, or one that does not give the plan back", timeout, async () => {
    await failsWith(only("editor", {}), /editor: E_PARSE offers no quick fix/, { ...core, codeActions: () => [] });
    const wrong = {
      ...core,
      codeActions: (s: string, span: { start: number; end: number }) =>
        core.codeActions(s, span).map((a) => ({ ...a, edits: a.edits.map((e) => ({ ...e, newText: "windo" })) })),
    };
    await failsWith(only("editor", {}), /editor: the quick fix does not give back/, wrong);
  });

  it("a renamed tool, command or flag", timeout, async () => {
    const turns = (row("chat").turns as Array<Record<string, unknown>>).map((t) =>
      t.tool === "lint" ? { ...t, tool: "check" } : t,
    );
    await failsWith(only("chat", { turns }), /chat: the MCP servers serve no tool check/);
    await failsWith(
      only("cli", {
        runs: [
          ["compile", "{file}", "-o", "{stem}.svg"],
          ["lint", "{file}", "--jsonn"],
        ],
      }),
      /cli: `archlang lint` has no flag --jsonn/,
    );
    const noLint = {
      ...core,
      buildManifest: (v: string) => {
        const m = core.buildManifest(v);
        return { ...m, commands: m.commands.filter((c) => c.name !== "lint") };
      },
    };
    await failsWith(only("cli", {}), /cli: the command-line tool has no command lint/, noLint);
    // The command the editor's caption names.
    const noCompile = {
      ...core,
      buildManifest: (v: string) => {
        const m = core.buildManifest(v);
        return { ...m, commands: m.commands.filter((c) => c.name !== "compile") };
      },
    };
    await failsWith(
      only("editor", {}),
      /editor: the command-line tool has no command compile, which the drawing's caption names/,
      noCompile,
    );
  });

  it("runs the commands in one temporary folder, with the plan's name filled in, and removes it", timeout, async () => {
    const seen: Array<{ argv: string[]; cwd: string }> = [];
    const spy: Run = (argv, cwd) => {
      seen.push({ argv, cwd });
      expect(existsSync(join(cwd, "tiny-house.arch"))).toBe(true);
      return run(argv, cwd);
    };
    await demosPage(repo, core, spy, only("cli", {}));
    expect(seen.map((s) => s.argv)).toEqual([
      ["compile", "tiny-house.arch", "-o", "tiny-house.svg"],
      ["lint", "tiny-house.arch", "--json"],
    ]);
    expect(new Set(seen.map((s) => s.cwd)).size).toBe(1);
    expect(existsSync(seen[0]!.cwd)).toBe(false);
    // Also when a command throws.
    let left = "";
    const broken: Run = async (_, cwd) => {
      left = cwd;
      throw new Error("planted");
    };
    await expect(demosPage(repo, core, broken, only("cli", {}))).rejects.toThrow(/planted/);
    expect(left).not.toBe("");
    expect(existsSync(left)).toBe(false);
  });

  it("a command that did not finish: a time-out, a signal or a process that would not start", timeout, async () => {
    const stuck: Run = async () => ({ status: null, stdout: "", stderr: "", failure: "spawnSync node ETIMEDOUT" });
    await expect(demosPage(repo, core, stuck, only("cli", {}))).rejects.toThrow(
      /cli: `archlang compile tiny-house.arch -o tiny-house.svg` did not finish: spawnSync node ETIMEDOUT/,
    );
  });

  it("a picture page that stops saying ArchLang does not read pictures", timeout, async () => {
    await failsWith(only("image", { says: "ArchLang reads images." }), /image: docs\/from-an-image.md no longer says/);
  });
});

suite("the demos insert text as it is", () => {
  it("a quoted finding with `$&` or `$'` in it is quoted as written", { timeout: 120_000 }, async () => {
    const odd = "costs $& and $' and $1";
    const dollars = {
      ...core,
      lint: (s: string) => core.lint(s).map((x) => ({ ...x, message: odd })),
    };
    const out = await demosPage(repo, dollars, run, only("chat", {}));
    const quoted = out.demos.chat!.turns!.find((t) => t.text?.startsWith("The check says: "))!.text!;
    expect(quoted).toBe(`The check says: ${odd} I will add a double bed.`);
  });
});
