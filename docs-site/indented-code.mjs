// An indented code block (four spaces, CommonMark's other code block) renders exactly as an
// untagged ``` fenced block on the site.
//
// Why: markdown-it emits an indented block as a bare `<pre><code>`. VitePress styles and wraps
// only FENCED blocks (Shiki, the `div.language-*` wrapper, `overflow-x: auto` on its `<pre>`), so
// a bare `<pre>` gets none of it: its long lines run under the "On this page" aside on a desktop
// and push the whole page sideways on a phone (ADRs 0027–0029, card SR6.2). Turning the token
// into a fence at parse time gives every page, present and future, the one code-block treatment
// the site already has, with no second set of styles to keep in step and no edit to a page.
//
// The token keeps its `markup` (empty for an indented block; a real fence always has ``` or
// ~~~), so a converted block stays recognisable in the token stream: `test/docs-indented-code.test.ts`
// reads it that way. Installed by `.vitepress/config.ts` (`markdown.config`).

/**
 * markdown-it plugin: retype every `code_block` token as a `fence` with no info string.
 * @param {{ core: { ruler: { push: (name: string, rule: (state: { tokens: Array<{ type: string; info: string }> }) => void) => void } } }} md
 */
export function indentedCodeAsFence(md) {
  md.core.ruler.push("indented_code_as_fence", (state) => {
    // Block tokens are flat in `state.tokens` (only inline tokens carry children), so one pass
    // reaches an indented block at any nesting: in a list item, a blockquote, a container.
    for (const token of state.tokens) {
      if (token.type !== "code_block") continue;
      token.type = "fence";
      token.info = "";
    }
  });
}
