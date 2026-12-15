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
  /** Byte offsets into the UTF-8 source. */
  span?: { start: number; end: number };
}

/** The part of the core's `compile()` result this package reads. */
export interface ArchCompileResult {
  svg: string;
  diagnostics: readonly ArchDiagnostic[];
}

/** `compile` from `@chanmeng666/archlang`, or anything with its shape. */
export type ArchCompile = (source: string) => ArchCompileResult;

/** One fence, as both plugins see it. */
export interface ArchFence {
  /** The plan source: the fence's content. */
  source: string;
  /** The words after the language in the info string (```arch static → ["static"]). */
  flags: string[];
  /** The page being built, when the host says (for error messages). */
  file?: string;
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
}

/** Thrown with `onError: "throw"`: a plan in the page does not compile. */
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

/** Split an info string into its language and the words after it. */
export function splitInfo(info: string): { lang: string; flags: string[] } {
  const words = info
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "");
  return { lang: words[0] ?? "", flags: words.slice(1) };
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** 1-based line and column (in code points) of a byte offset into the UTF-8 encoding of `source`. */
export function lineCol(source: string, byteOffset: number): { line: number; col: number } {
  let bytes = 0;
  let line = 1;
  let col = 1;
  for (const ch of source) {
    if (bytes >= byteOffset) break;
    const cp = ch.codePointAt(0) ?? 0;
    bytes += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    if (ch === "\n") {
      line++;
      col = 1;
    } else col++;
  }
  return { line, col };
}

/** One line per diagnostic: `2:13 error E_PARSE Unexpected character "@"`. */
export function formatDiagnostics(source: string, diagnostics: readonly ArchDiagnostic[]): string[] {
  return diagnostics.map((d) => {
    const at = d.span ? lineCol(source, d.span.start) : null;
    const where = at ? `${at.line}:${at.col} ` : "";
    return `${where}${d.severity}${d.code ? ` ${d.code}` : ""} ${d.message}`;
  });
}

/** The HTML for one fence. */
export function renderArchFence(fence: ArchFence, options: ArchRenderOptions = {}): string {
  const cls = escapeHtml(options.className ?? "arch-plan");
  if (options.output === "element") {
    // `</script` cannot appear inside the script element; nothing else needs escaping there.
    const text = fence.source.replace(/<\/(script)/gi, "<\\/$1");
    return `<arch-plan class="${cls}">\n<script type="text/plain">\n${text}</script>\n</arch-plan>\n`;
  }
  if (!options.compile) {
    throw new TypeError(
      'archlang-markdown: output "svg" needs the compile option (compile from "@chanmeng666/archlang")',
    );
  }
  const result = options.compile(fence.source);
  const errors = result.diagnostics.filter((d) => d.severity === "error");
  if (result.svg !== "" && errors.length === 0) {
    return `<div class="${cls}">${result.svg}</div>\n`;
  }
  const lines = formatDiagnostics(fence.source, errors.length > 0 ? errors : result.diagnostics);
  if (options.onError === "throw") {
    const where = fence.file ? ` in ${fence.file}` : "";
    throw new ArchFenceError(`an arch block${where} does not compile:\n${lines.join("\n")}`, result.diagnostics);
  }
  return `<div class="${cls} ${cls}--error" role="alert"><pre>${escapeHtml(lines.join("\n"))}</pre></div>\n`;
}
