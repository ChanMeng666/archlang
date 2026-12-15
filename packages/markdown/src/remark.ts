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

interface Walk {
  options: RemarkArchOptions;
  file: string | undefined;
  /** Plans drawn so far on this page. */
  count: number;
}

/** The plan's own name (`plan "Studio" {`), for the image's alt text. */
function planName(source: string): string | undefined {
  return /^\s*plan\s+"([^"]*)"/m.exec(source)?.[1];
}

function convert(node: MdastNode, walk: Walk): MdastNode | undefined {
  const { options, file } = walk;
  if (node.type !== "code") return undefined;
  const flags = (node.meta ?? "").split(/\s+/).filter((w) => w !== "");
  if (!takesFence(node.lang ?? "", flags, options.languages)) return undefined;
  walk.count++;
  const fence: ArchFence = { source: node.value ?? "", flags, file, index: walk.count };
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
    // An image is its own document, so its ids need no scoping.
    return {
      type: "image",
      url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg)}`,
      alt: planName(fence.source) ?? "Floor plan",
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

function visit(node: MdastNode, walk: Walk): void {
  const children = node.children;
  if (!children) return;
  for (let i = 0; i < children.length; i++) {
    const child = children[i] as MdastNode;
    const replaced = convert(child, walk);
    if (replaced) children[i] = replaced;
    else visit(child, walk);
  }
}

/** A unified attacher: `.use(remarkArch, { compile })`. */
export function remarkArch(options: RemarkArchOptions = {}) {
  return (tree: MdastNode, file?: { path?: string }): void => {
    visit(tree, { options, file: typeof file?.path === "string" ? file.path : undefined, count: 0 });
  };
}

export default remarkArch;
