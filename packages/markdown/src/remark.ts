/**
 * remark plugin (Astro, Docusaurus, any unified pipeline): each ```arch code node becomes a drawing.
 *
 *   import { compile } from "@chanmeng666/archlang";
 *   import { remarkArch } from "@chanmeng666/archlang-markdown/remark";
 *   // astro.config.mjs: markdown: { remarkPlugins: [[remarkArch, { compile }]] }
 *
 * `as: "html"` (default) inserts a raw HTML node: right for Astro's Markdown and any pipeline that
 * keeps raw HTML. `as: "image"` inserts an image with the SVG as a data URL: right for MDX
 * (Docusaurus), which drops raw HTML. A fence with `static` after the language stays code.
 */
import {
  type ArchFence,
  type ArchRenderOptions,
  ArchFenceError,
  formatDiagnostics,
  renderArchFence,
  takesFence,
} from "./render.js";

/** The part of an mdast node this plugin reads or writes. */
export interface MdastNode {
  type: string;
  children?: MdastNode[];
  lang?: string | null;
  meta?: string | null;
  value?: string;
  url?: string;
  alt?: string | null;
  title?: string | null;
}

export interface RemarkArchOptions extends ArchRenderOptions {
  /** `"html"` (default): a raw HTML node. `"image"`: an image node with a data URL (MDX). */
  as?: "html" | "image";
  /** Render a fence yourself; `undefined` falls back to the default. */
  render?(fence: ArchFence): MdastNode | undefined;
}

function convert(node: MdastNode, options: RemarkArchOptions, file: string | undefined): MdastNode | undefined {
  if (node.type !== "code") return undefined;
  const flags = (node.meta ?? "").split(/\s+/).filter((w) => w !== "");
  if (!takesFence(node.lang ?? "", flags, options.languages)) return undefined;
  const fence: ArchFence = { source: node.value ?? "", flags, file };
  const own = options.render?.(fence);
  if (own !== undefined) return own;
  if (options.as !== "image" || options.output === "element") {
    return { type: "html", value: renderArchFence(fence, options) };
  }
  if (!options.compile) {
    throw new TypeError(
      'archlang-markdown: as "image" needs the compile option (compile from "@chanmeng666/archlang")',
    );
  }
  const result = options.compile(fence.source);
  const errors = result.diagnostics.filter((d) => d.severity === "error");
  if (result.svg !== "" && errors.length === 0) {
    const title = /<title>([^<]*)<\/title>/.exec(result.svg)?.[1];
    return {
      type: "image",
      url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg)}`,
      alt: title ?? "Floor plan",
      title: null,
    };
  }
  const lines = formatDiagnostics(fence.source, errors.length > 0 ? errors : result.diagnostics);
  if (options.onError === "throw") {
    const where = file ? ` in ${file}` : "";
    throw new ArchFenceError(`an arch block${where} does not compile:\n${lines.join("\n")}`, result.diagnostics);
  }
  return { type: "code", lang: "text", meta: null, value: lines.join("\n") };
}

function walk(node: MdastNode, options: RemarkArchOptions, file: string | undefined): void {
  const children = node.children;
  if (!children) return;
  for (let i = 0; i < children.length; i++) {
    const child = children[i] as MdastNode;
    const replaced = convert(child, options, file);
    if (replaced) children[i] = replaced;
    else walk(child, options, file);
  }
}

/** A unified attacher: `.use(remarkArch, { compile })`. */
export function remarkArch(options: RemarkArchOptions = {}) {
  return (tree: MdastNode, file?: { path?: string }): void => {
    walk(tree, options, typeof file?.path === "string" ? file.path : undefined);
  };
}

export default remarkArch;
