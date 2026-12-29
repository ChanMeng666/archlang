/**
 * The one renderer both plugins share: an ```arch fence's source in, an HTML string out.
 *
 * The package imports nothing from the core. The caller passes `compile` from the
 * `@chanmeng666/archlang` it installed, so the site picks the compiler's version, the package adds
 * no dependency, and nothing is fetched while the site builds.
 */

/** The part of a core diagnostic this package reads. */
export interface ArchDiagnostic {
  severity: "error" | "warning" | string;
  message: string;
  code?: string;
  /** Offsets into the source string (UTF-16 code units, as JavaScript indexes a string). */
  span?: { start: number; end: number };
}

/** The part of the core's `compile()` result this package reads. */
export interface ArchCompileResult {
  /** The drawing; of a plan with several storeys, its lowest one. */
  svg: string;
  diagnostics: readonly ArchDiagnostic[];
  /** The core projects errors in diagnostic order, with positions in their own source file. */
  errors?: readonly { message: string; line?: number; col?: number }[];
  /** Name decoded by the compiler, when the caller passes through the parsed plan. */
  ast?: { name: string };
  /** Each storey's drawing, when the plan declares `level` blocks. */
  pages?: readonly { level: number; svg: string }[];
}

/** `compile` from `@chanmeng666/archlang`, or anything with its shape. */
export type ArchCompile = (source: string) => ArchCompileResult;

/** One fence, as both plugins see it. */
export interface ArchFence {
  /** The plan source: the fence's content. */
  source: string;
  /**
   * The words after the language in the info string (```arch static → ["static"]). `level=2` picks
   * the storey to draw. Without it a plan with several storeys draws its lowest.
   * A flag such as `title="a static view"` stays one entry, quotes and spaces included.
   */
  flags: string[];
  /** The page being built, when the host says (for error messages). */
  file?: string;
  /** This plan's place on its page, from 1: it scopes the SVG's ids. */
  index?: number;
}

export interface ArchRenderOptions {
  /**
   * The compiler, `compile` from `@chanmeng666/archlang`. Needed by `output: "svg"`, the default;
   * `output: "element"` and a `render` of your own may leave it out.
   */
  compile?: ArchCompile;
  /**
   * `"svg"` (default): compile at build time and inline the drawing. `"element"`: write an
   * `<arch-plan>` element holding the source, for a page that loads `@chanmeng666/arch-plan`.
   */
  output?: "svg" | "element";
  /**
   * A plan with errors: `"show"` (default) renders its diagnostics in place of the drawing;
   * `"throw"` fails the build with them.
   */
  onError?: "show" | "throw";
  /** The fence languages to take. Default `["arch"]`. */
  languages?: readonly string[];
  /** The class on the wrapping element. Default `"arch-plan"`. */
  className?: string;
  /**
   * Every SVG uses the same ids (`poche`, the layer groups), so two plans on one page would share
   * them. By default each plan's ids get the prefix `<idPrefix><n>-`, n its index in the env or tree;
   * `false` keeps them as `compile()` wrote them. Default `"arch-"`.
   */
  idPrefix?: string | false;
}

/** Thrown with `onError: "throw"`: a plan in the page does not compile, or lacks the storey asked for. */
export class ArchFenceError extends Error {
  readonly diagnostics: readonly ArchDiagnostic[];
  constructor(message: string, diagnostics: readonly ArchDiagnostic[]) {
    super(message);
    this.name = "ArchFenceError";
    this.diagnostics = diagnostics;
  }
}

/** A fence the plugins hand to the renderer: its language is taken and it is not `static`. */
export function takesFence(lang: string, flags: readonly string[], languages: readonly string[] = ["arch"]): boolean {
  return languages.includes(lang) && !flags.includes("static");
}

/** Keep spaces and tabs inside complete quotes or bracketed titles. Only open a quote at a
 * word boundary or after = (an apostrophe in Bob's is ordinary text). A stray opener falls
 * through to a single non-space character, so it cannot hide a later flag. */
export function infoWords(info: string): string[] {
  return info.match(/(?:(?<![^\s=])(?:"[^"]*"|'[^']*')|\[[^[\]]*\]|\S)+/g) ?? [];
}

/** Split an info string into its language and the words after it. */
export function splitInfo(info: string): { lang: string; flags: string[] } {
  const words = infoWords(info);
  return { lang: words[0] ?? "", flags: words.slice(1) };
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The diagnostics' lines, as `<arch-plan>` shows them: `E_PARSE 3:1 Expected a value…`. */
export function formatDiagnostics(source: string, diagnostics: readonly ArchDiagnostic[]): string[] {
  return diagnosticLines(source, diagnostics);
}

function diagnosticLines(
  source: string,
  diagnostics: readonly ArchDiagnostic[],
  errors?: ArchCompileResult["errors"],
): string[] {
  return diagnostics.map((d, i) => {
    const error = errors?.[i];
    const at =
      error?.message === d.message && error.line !== undefined && error.col !== undefined
        ? error
        : d.span && lineCol(source, d.span.start);
    return `${d.code ?? d.severity}${at ? ` ${at.line}:${at.col}` : ""} ${d.message}`;
  });
}

// Standalone diagnostics and custom compilers may have only UTF-16 spans. As in the core's
// offsetToLineCol, any LF in the whole file wins over CR, and an initial BOM takes no column.
export function lineCol(source: string, offset: number): { line: number; col: number } {
  const end = Math.min(Math.ceil(offset), source.length);
  if (!(end > 0)) return { line: 1, col: 1 };
  const lines = source.slice(0, end).split(source.includes("\n") ? "\n" : "\r");
  const bom = lines.length === 1 && source.charCodeAt(0) === 0xfeff ? 1 : 0;
  return { line: lines.length, col: lines[lines.length - 1]!.length + 1 - bom };
}

/**
 * The SVG with each id, and every reference to one (`url(#x)`, `href="#x"`, `aria-labelledby`),
 * prefixed, so plans on one page do not share ids.
 */
export function scopeSvgIds(svg: string, prefix: string): string {
  // The compiler emits XML with escaped text and quoted attributes. Read complete start tags
  // and whole attribute values so even an id-shaped string in a label cannot introduce an id.
  const tags = /<[A-Za-z](?:[^<>"']|"[^"<]*"|'[^'<]*')*>/g;
  const attributes = /\s([\w:.-]+)=("[^"]*"|'[^']*')/g;
  const ids = new Set<string>();
  for (const [tag] of svg.matchAll(tags)) {
    if (!tag.includes("id=")) continue;
    for (const [, key, quoted] of tag.matchAll(attributes)) {
      if (key === "id" && quoted && quoted.length > 2) ids.add(quoted.slice(1, -1));
    }
  }
  if (ids.size === 0) return svg;
  const p = (id: string) => (ids.has(id) ? prefix + id : id);
  const urls = (value: string) => value.replace(/url\(#([^()\s]+)\)/g, (_m, id: string) => `url(#${p(id)})`);
  const scoped = svg.replace(tags, (tag) => {
    if (!/id=|href=|aria-|url\(/.test(tag)) return tag;
    return tag.replace(attributes, (attr, key: string, quoted: string) => {
      const value = quoted.slice(1, -1);
      let next: string;
      if (key === "id") next = p(value);
      else if ((key === "href" || key === "xlink:href") && value.startsWith("#")) next = `#${p(value.slice(1))}`;
      else if (/^aria-(?:labelledby|describedby|controls|owns|flowto|details|errormessage|activedescendant)$/.test(key))
        next = value.replace(/\S+/g, p);
      else if (/^(?:fill|stroke|mask|clip-path|filter|cursor|marker(?:-start|-mid|-end)?|style)$/.test(key))
        next = urls(value);
      else return attr;
      return attr.slice(0, -quoted.length) + quoted[0] + next + quoted[0];
    });
  });
  // Only a style element's text contains CSS. Keep the start tag separate so
  // its attributes cannot receive a second prefix.
  const style = /(<style(?=[\s>])(?:[^<>"']|"[^"<]*"|'[^'<]*')*>(?:\s*<!\[CDATA\[)?)([^<]*)/g;
  return scoped.replace(style, (_m, open: string, css: string) => open + urls(css));
}

/** The source as an HTML text node: `<arch-plan>` reads it back as `textContent`, unchanged. */
function escapeText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** The SVG with its ids scoped to the fence's place on the page, unless `idPrefix` is `false`. */
export function scoped(svg: string, fence: ArchFence, options: ArchRenderOptions): string {
  if (options.idPrefix === false) return svg;
  return scopeSvgIds(svg, `${options.idPrefix ?? "arch-"}${fence.index ?? 1}-`);
}

/**
 * The storey a fence asks for (```arch level=2 → "2"), as text like the `level` attribute of
 * `<arch-plan>`; quotes around it are dropped. `undefined` when it names none. The first one counts,
 * as with a repeated HTML attribute. A quoted value or a `[…]` title with a space in it is another
 * tool's text, not options, so a `level=` inside one is not read.
 */
export function levelOf(flags: readonly string[]): string | undefined {
  // The CLI passes the entire opening line. Other callers can split a title across words.
  // Rejoin only between words so whitespace inside a quoted plugin flag stays intact.
  // A title can touch level=2. Strip a quote at a word boundary, but keep
  // the entire value after "=" so spaces and brackets inside it stay literal.
  const info = flags.join(" ").replace(/(^|[\s=])(?:"[^"]*"|'[^']*')|\[[^[\]]*\]/g, (part, before?: string) => {
    if (before === undefined) return /\s/.test(part) ? "" : part;
    return before === "=" ? part : before;
  });
  const flag = infoWords(info).find((f) => f.startsWith("level="));
  return flag?.slice("level=".length).replace(/^(["'])(.*)\1$/s, "$2");
}

/**
 * Compile one fence and take the storey it asks for: the drawing, or the lines that say why there
 * is none (thrown with `onError: "throw"`).
 */
export function drawFence(
  fence: ArchFence,
  compile: ArchCompile,
  onError: ArchRenderOptions["onError"],
): { svg: string; name?: string } | { problems: string[] } {
  const result = compile(fence.source);
  const errors = result.diagnostics.filter((d) => d.severity === "error");
  const where = fence.file ? ` in ${fence.file}` : "";
  if (result.svg === "" || errors.length > 0) {
    const problems =
      errors.length > 0
        ? diagnosticLines(fence.source, errors, result.errors)
        : formatDiagnostics(fence.source, result.diagnostics);
    if (onError !== "throw") return { problems };
    throw new ArchFenceError(`an arch block${where} does not compile:\n${problems.join("\n")}`, result.diagnostics);
  }
  const level = levelOf(fence.flags);
  const name = result.ast?.name;
  if (level === undefined) return { svg: result.svg, name };
  const pages = result.pages ?? [];
  const page = pages.find((p) => String(p.level) === level);
  if (page) return { svg: page.svg, name };
  // Without `pages`, a plan with no levels and a `compile` that does not pass them on look the same.
  const message =
    pages.length > 0
      ? `level="${level}" is not a storey of this plan (its levels are ${pages.map((p) => p.level).join(", ")})`
      : `level="${level}" cannot be drawn: the compiler returned no separate storeys for this plan`;
  const missing = { severity: "error", message };
  const problems = formatDiagnostics(fence.source, [missing]);
  if (onError !== "throw") return { problems };
  throw new ArchFenceError(`an arch block${where} cannot be drawn:\n${problems.join("\n")}`, [missing]);
}

/** The HTML for one fence. */
export function renderArchFence(fence: ArchFence, options: ArchRenderOptions = {}): string {
  const cls = escapeHtml(options.className ?? "arch-plan");
  if (options.output === "element") {
    // Escaped text in a <pre>, not a <script> child: Vue (VitePress) drops a <script> in a page
    // template, condenses whitespace everywhere but in <pre> (a `#` comment runs to the end of its
    // line), and `v-pre` keeps it off `{{ }}`. The element reads the text back as `textContent`;
    // the newline after <pre> is dropped by both the HTML parser and Vue.
    const level = levelOf(fence.flags);
    const attr = level === undefined ? "" : ` level="${escapeHtml(level)}"`;
    return `<arch-plan class="${cls}"${attr} v-pre><pre>\n${escapeText(fence.source)}</pre></arch-plan>\n`;
  }
  if (!options.compile) {
    throw new TypeError(
      'archlang-markdown: output "svg" needs the compile option (compile from "@chanmeng666/archlang")',
    );
  }
  const drawn = drawFence(fence, options.compile, options.onError);
  if ("svg" in drawn) return `<div class="${cls}">${scoped(drawn.svg, fence, options)}</div>\n`;
  return `<div class="${cls} ${cls}--error"><pre>${escapeHtml(drawn.problems.join("\n"))}</pre></div>\n`;
}
