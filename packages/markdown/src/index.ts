/**
 * The package entry: both plugins and the renderer they share, for a caller that wants them all.
 */
export { archMarkdownIt } from "./markdown-it.js";
export type { ArchMarkdownItOptions, MarkdownItFenceContext, MarkdownItLike, MarkdownItToken } from "./markdown-it.js";
export { remarkArch } from "./remark.js";
export type { MdastNode, RemarkArchOptions } from "./remark.js";
export { ArchFenceError, formatDiagnostics, renderArchFence, scopeSvgIds } from "./render.js";
export type { ArchCompile, ArchCompileResult, ArchDiagnostic, ArchFence, ArchRenderOptions } from "./render.js";
