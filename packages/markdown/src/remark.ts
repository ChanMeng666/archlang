/**
 * remark plugin (Astro, Docusaurus, any unified pipeline): each ```arch code node becomes a drawing.
 *
 *   import { compile } from "@chanmeng666/archlang";
 *   import { remarkArch } from "@chanmeng666/archlang-markdown/remark";
 *   unified().use(remarkParse).use(remarkArch, { compile })
 *
 * `as: "html"` (default) inserts a raw HTML node: right for Astro's Markdown and any pipeline that
 * keeps raw HTML. `as: "image"` inserts an image with the SVG as a data URL: right for MDX
 * (Docusaurus), which drops raw HTML. A fence with `static` after the language stays code, and one
 * with `level=2` draws that storey instead of the lowest.
 */
import {
  type ArchFence,
  type ArchRenderOptions,
  drawFence,
  infoWords,
  levelOf,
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

// A minimal compiler can omit the AST. Read only the plan header in that case,
// following the core lexer's comments, line breaks and string escapes.
function sourcePlanName(source: string): string | undefined {
  const newline = source.includes("\n") ? "\n" : "\r";
  let i = source.charCodeAt(0) === 0xfeff ? 1 : 0;
  function skipTrivia(): void {
    while (i < source.length) {
      if (source[i] === "#") {
        const end = source.indexOf(newline, i);
        i = end < 0 ? source.length : end + 1;
      } else if (" \t\r\n".includes(source[i]!)) i++;
      else break;
    }
  }
  skipTrivia();
  if (!source.startsWith("plan", i)) return undefined;
  i += 4;
  skipTrivia();
  if (source[i++] !== '"') return undefined;
  let value = "";
  while (i < source.length) {
    const ch = source[i++];
    if (ch === '"') return value;
    if (ch === newline) break;
    if (ch === "\\") {
      if (i === source.length) break;
      const escaped = source[i++]!;
      value += escaped === "n" ? "\n" : escaped;
    } else value += ch;
  }
  return undefined;
}

function convert(node: MdastNode, walk: Walk): MdastNode | undefined {
  const { options, file } = walk;
  if (node.type !== "code") return undefined;
  const flags = infoWords(node.meta ?? "");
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
  const drawn = drawFence(fence, options.compile, options.onError);
  if ("problems" in drawn) return { type: "code", lang: "text", meta: null, value: drawn.problems.join("\n") };
  const level = levelOf(flags);
  return {
    type: "image",
    // An image is its own document, so its ids need no scoping.
    url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawn.svg)}`,
    // Two storeys of one plan on a page are two pictures, so the alt text names the one asked for.
    alt: (drawn.name ?? sourcePlanName(fence.source) ?? "Floor plan") + (level === undefined ? "" : `, level ${level}`),
    title: null,
  };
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
