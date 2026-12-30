# @chanmeng666/archlang-markdown

Render ` ```arch ` fenced code blocks as floor plans when your Markdown site builds: a
[markdown-it](https://github.com/markdown-it/markdown-it) plugin for VitePress and other
markdown-it sites, and a [remark](https://github.com/remarkjs/remark) plugin for Astro, Docusaurus
and other unified pipelines.

<p align="center">
  <img src="https://archlang.uk/feature-pictures/markdown.svg" alt="A small house with a living room and a guest room." width="600">
</p>

The picture is what the plugin draws in place of this fenced block:

````markdown
```arch
plan "Little House" {
  units mm
  scale hidden
  north up hidden
  dims auto overall

  room id=living at (0, 0) size 4000x3600 label "Living room" uses living
  room id=bedroom at (4000, 0) size 3000x3600 label "Guest room" uses bedroom
  walls from rooms exterior 200 partition 100
  door on living.bottom at 1200 from start width 900 swing inward
  door between living and bedroom at center width 800 swing into bedroom
  window on living.top width 1400
  window on bedroom.right width 1000
}
```
````

Each plan is compiled once, at build time, and the SVG goes into the page: no script runs in the
reader's browser and nothing is fetched while the site builds. The package has no dependencies.
You pass it `compile` from the `@chanmeng666/archlang` you installed, so your site decides which
compiler version draws its plans.

````markdown
```arch
plan "Studio" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r_main at (0,0) size 4000x3000 label "Main" uses living
}
```
````

Use `arch static` to show the source as a highlighted code block. Only a standalone
`static` flag has this effect. A fence with `arch title="a static view"` now draws
the plan. Both plugins pass each quoted value to a custom `render` hook as part
of a single `fence.flags` entry, including its quotes and spaces. For this example
the array is `['title="a static view"']`.

## Fit drawings on narrow pages

The plugins leave layout to the page by default. In any release of the plugin
after 0.3.0, the optional `responsive.css` stylesheet scales wide inline drawings
down without enlarging smaller ones or changing the SVG's physical dimensions.
It wraps diagnostics and the source of an unregistered `<arch-plan>`. The rules
target the default `arch-plan` class. If you set `className`, adapt the two
selectors to your class in your own CSS.

For VitePress with the default theme, create `.vitepress/theme/index.ts` with
the complete file below. If you already have a theme entry, add only the
`responsive.css` import and keep your existing export.

```ts
// .vitepress/theme/index.ts
import DefaultTheme from "vitepress/theme";
import "@chanmeng666/archlang-markdown/responsive.css";
export default DefaultTheme;
```

In Astro, put the `responsive.css` import in the frontmatter of the shared
`.astro` layout used by your Markdown pages, between the two `---` lines.

The selectors use `:where()` for zero specificity. When both stylesheets are
unlayered, a selector such as `.arch-plan svg` wins in either order. Normal
unlayered declarations take precedence over normal declarations in a cascade
layer, even if the layered selector is more specific.

If your theme uses `@layer`, import the stylesheet into an earlier layer in
your CSS entry. Omit the direct `responsive.css` import above. Declare the
order before the layers are first used, replacing `theme` with your theme's
layer name.

```css
@layer archlang, theme;
@import "@chanmeng666/archlang-markdown/responsive.css" layer(archlang);
```

## A plan with several storeys

A fence draws one storey. Without `level`, that is the lowest one, and nothing on the page says the
plan has others. In any release after 0.1.1, write `level=` and the storey's number after the language
to draw another, with no space around the `=` and no curly braces:

````markdown
```arch level=2
plan "Two floors" {
  level 1 {
    room id=living at (0,0) size 5000x4000 label "Living" uses living
  }
  level 2 {
    room id=bedroom at (0,0) size 5000x4000 label "Bedroom" uses bedroom
  }
}
```
````

To show every storey, repeat the block with each number. A number the plan does not declare puts a
line that lists its levels where the drawing would be. When the plugin compiles the plan itself (any
`output` but `"element"`), `onError: "throw"` fails the build instead.

## Install

```bash
npm install --save-dev @chanmeng666/archlang-markdown @chanmeng666/archlang
```

Then add the plugin for your site below. The package is ESM only: load it with `import`.

## VitePress (markdown-it)

```ts
// .vitepress/config.mts
import { compile } from "@chanmeng666/archlang";
import { archMarkdownIt } from "@chanmeng666/archlang-markdown/markdown-it";
import { defineConfig } from "vitepress";

export default defineConfig({
  markdown: {
    config(md) {
      md.use(archMarkdownIt, { compile });
    },
  },
});
```

The same `md.use(archMarkdownIt, { compile })` works on any markdown-it instance.

## Astro (remark)

Astro 7 runs remark plugins only through its own remark package, so install that too:

```bash
npm install @astrojs/markdown-remark
```

```js
// astro.config.mjs
import { unified } from "@astrojs/markdown-remark";
import { compile } from "@chanmeng666/archlang";
import { remarkArch } from "@chanmeng666/archlang-markdown/remark";

export default {
  markdown: { processor: unified({ remarkPlugins: [[remarkArch, { compile }]] }) },
};
```

In Astro 6, leave that package out and write
`markdown: { remarkPlugins: [[remarkArch, { compile }]] }`.
These settings draw inline SVG in `.md` files. For `.mdx` pages, use `as: "image"` as in the next example.

## Docusaurus (remark, MDX)

Docusaurus loads its config file the CommonJS way, so an `import` of an ESM-only package in
`docusaurus.config.js` stops the build with `ERR_PACKAGE_PATH_NOT_EXPORTED`. Load both packages
from a small `.cjs` file beside the config instead. MDX drops raw HTML, so ask for an image: the
SVG becomes a `data:` URL, and the plan's name its alt text.
If the site sets a Content Security Policy, its image policy (`img-src`) must allow `data:` for these drawings.

```js
// arch-plans.cjs
module.exports = () => async (tree, file) => {
  const { compile } = await import("@chanmeng666/archlang");
  const { remarkArch } = await import("@chanmeng666/archlang-markdown/remark");
  remarkArch({ compile, as: "image" })(tree, file);
};
```

```js
// docusaurus.config.js
import archPlans from "./arch-plans.cjs";

// inside the docs preset options
docs: { remarkPlugins: [archPlans] },
```

For blog posts, add the same `remarkPlugins` entry to the classic preset's `blog` options.

## Tried with

Version 0.1.0 of this package was tried in each of these with `@chanmeng666/archlang` 1.75.0 and
the setup above. The page held one good plan and one broken plan: the good one was drawn, and the
broken one showed its error line.

| Host | Version |
|------|---------|
| markdown-it | 15.2.0 |
| VitePress | 1.6.4 |
| unified, with remark-parse 11.0.0 and remark-rehype 11.1.2 | 11.0.5 |
| Astro, with `@astrojs/markdown-remark` 7.4.0 | 7.5.3 |
| Astro | 6.4.8 |
| Docusaurus | 3.10.2 |

## Options

| Option | Default | What it does |
|--------|---------|--------------|
| `compile` | none | `compile` from `@chanmeng666/archlang`. Needed unless `output` is `"element"`. |
| `output` | `"svg"` | `"svg"` inlines the drawing. `"element"` writes an `<arch-plan v-pre>` element with the source as the text of a `<pre>` in it (whitespace kept, also through Vue) and the fence's `level`, if it has one, as its attribute, for a page that loads `@chanmeng666/arch-plan`; nothing is compiled at build time. In VitePress, also tell Vue it is a custom element: `vue: { template: { compilerOptions: { isCustomElement: (tag) => tag === "arch-plan" } } }`. |
| `onError` | `"show"` | A plan with errors, or a `level` it does not declare: `"show"` puts its errors where the drawing would be, one `CODE line:col message` per line as `<arch-plan>` lists them; `"throw"` fails the build with them and names the page. |
| `languages` | `["arch"]` | The fence languages to take. |
| `className` | `"arch-plan"` | The class of the wrapping `<div>`; an error adds `<className>--error`. |
| `idPrefix` | `"arch-"` | Every drawing uses the same ids, so each plan's ids (and the references to them) get `<idPrefix><n>-`, where n starts at 1 for each markdown-it `env` or remark tree. See [Joining fragments](#joining-fragments). `false` leaves them as compiled. |
| `as` (remark) | `"html"` | `"html"` inserts a raw HTML node; `"image"` an image node (MDX), whose alt text is the plan's name and the level when the fence gives one. If a custom compiler omits `ast.name`, remark reads the name from the plan header. If neither supplies a name, it uses “Floor plan”. |
| `render` | none | Render a fence yourself. markdown-it gets `(fence, { highlighted, rendered, level })`. The first `level=` flag wins, whether its value is quoted or bare. For example, `arch level="2" level=1` gives the string `"2"`. With no flag, `level` is `undefined`. The hook receives the text inside matching quotes verbatim, including spaces and tabs, without validation. Escape it before inserting it into HTML. The remark hook gets `(fence)` and returns an mdast node. Return `undefined` for the default. |

## Joining fragments

Two independent renders both start at 1. When you join fragments on one page, give each
fragment a distinct `idPrefix` so its hatches and accessible names refer to its own SVG.
For example, use these options with separate markdown-it instances or remark transforms.

```js
const west = { compile, idPrefix: "west-" };
const east = { compile, idPrefix: "east-" };
remarkArch(west)(westTree);
remarkArch(east)(eastTree);
```

With markdown-it you can instead share one `env` object across the calls for that page.
Start a fresh object for the next page.

```js
const env = {};
const html = md.render(firstFragment, env) + md.render(secondFragment, env);
```

## Licence

MIT
