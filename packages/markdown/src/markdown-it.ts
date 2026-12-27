/**
 * markdown-it plugin (VitePress and any markdown-it site): each ```arch fence becomes a drawing.
 *
 *   import { compile } from "@chanmeng666/archlang";
 *   import { archMarkdownIt } from "@chanmeng666/archlang-markdown/markdown-it";
 *   md.use(archMarkdownIt, { compile });
 *
 * A fence with `static` after the language (```arch static) stays a highlighted code block;
 * one with `level=2` draws that storey of the plan instead of the lowest.
 */
import { type ArchFence, type ArchRenderOptions, levelOf, renderArchFence, splitInfo, takesFence } from "./render.js";

/** The part of a markdown-it token this plugin reads. */
export interface MarkdownItToken {
  info: string;
  content: string;
}

/** The part of a markdown-it instance this plugin touches. */
export interface MarkdownItLike {
  renderer: {
    rules: {
      // A method signature, so markdown-it's own `RenderRule` type is assignable to it.
      fence?(tokens: MarkdownItToken[], idx: number, options: unknown, env: unknown, self: unknown): string;
    };
  };
}

/** What a `render` hook gets besides the fence. */
export interface MarkdownItFenceContext {
  /** The first `level=` flag wins, quoted or bare. Without one this is undefined.
   * The author's text has only its surrounding quotes removed. It is unvalidated.
   * Escape it before inserting it into HTML. */
  readonly level?: string;
  /** The fence as markdown-it would render it without this plugin (highlighted code). */
  highlighted(): string;
  /** The fence as this plugin renders it by default. */
  rendered(): string;
}

export interface ArchMarkdownItOptions extends ArchRenderOptions {
  /** Render a fence yourself; `undefined` falls back to the default. */
  render?(fence: ArchFence, context: MarkdownItFenceContext): string | undefined;
}

/** The env's page path, where the host gives one (VitePress: `relativePath`; others: `path`). */
function pageOf(env: unknown): string | undefined {
  if (typeof env !== "object" || env === null) return undefined;
  const e = env as { relativePath?: unknown; path?: unknown };
  const p = e.relativePath ?? e.path;
  return typeof p === "string" ? p : undefined;
}

/** How many plans each page (its markdown-it `env`) has drawn so far: the next plan's place. */
const planCount = new WeakMap<object, number>();
function nextIndex(env: unknown): number {
  if (typeof env !== "object" || env === null) return 1;
  const n = (planCount.get(env) ?? 0) + 1;
  planCount.set(env, n);
  return n;
}

export function archMarkdownIt(md: MarkdownItLike, options: ArchMarkdownItOptions = {}): void {
  const fallback = md.renderer.rules.fence;
  if (!fallback) throw new Error("archlang-markdown: this markdown-it has no fence rule to wrap");
  const previous = fallback.bind(md.renderer.rules);
  md.renderer.rules.fence = (tokens, idx, opts, env, self) => {
    const token = tokens[idx];
    if (!token) return previous(tokens, idx, opts, env, self);
    const { lang, flags } = splitInfo(token.info);
    if (!takesFence(lang, flags, options.languages)) return previous(tokens, idx, opts, env, self);
    const fence: ArchFence = { source: token.content, flags, file: pageOf(env), index: nextIndex(env) };
    const rendered = () => renderArchFence(fence, options);
    if (options.render) {
      const own = options.render(fence, {
        get level() {
          return levelOf(flags);
        },
        highlighted: () => previous(tokens, idx, opts, env, self),
        rendered,
      });
      if (own !== undefined) return own;
    }
    return rendered();
  };
}

export default archMarkdownIt;
