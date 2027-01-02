<script setup>
import PagePictures from "./.vitepress/theme/components/PagePictures.vue";
</script>

# Embed a floor plan in a web page

The compiler is a zero-dependency ES module that runs in the browser, so a web page can turn
`.arch` source into an SVG drawing with no server. There are two ways to do it: import the
compiler from jsDelivr and place the SVG yourself, or add the `<arch-plan>` element and give it a
plan.

<PagePictures id="embed/element" />

## Import the compiler from jsDelivr

jsDelivr serves the npm package as one ES module at its `+esm` URL. Pin the version: the URL
below names the one this site was built from.

```html
<div id="plan"></div>
<script type="module">
  import { compile } from "https://cdn.jsdelivr.net/npm/@chanmeng666/archlang@%ARCHLANG_VERSION%/+esm";

  const source = `plan "Garden studio" {
    wall exterior thickness 200 { (0,0) (5000,0) (5000,3600) (0,3600) close }
    room id=r_studio at (0,0) size 5000x3600 label "Studio" uses living
    door at (2500,3600) width 900 wall exterior hinge left swing in
  }`;
  document.getElementById("plan").innerHTML = compile(source, { onError: "svg" }).svg;
</script>
```

`compile()` returns the drawing as an SVG string with its `diagnostics` beside it. With
`onError: "svg"`, a plan that has errors returns an error card instead of an empty string, listing
each diagnostic with its code and `line:col`, so the page always shows something. The same import
also gives you `describe`, `lint` and the rest of the [library API](/agents#also).

Use this form in a Claude Code artifact and on any other page that can load ES modules from
jsDelivr. A Claude Code artifact may load scripts from a few CDNs, `cdn.jsdelivr.net` among them,
and `archlang.uk` is not one of them, so the element below cannot be loaded there.

## The `<arch-plan>` element

One script tag, then one element per drawing:

```html
<script type="module" src="https://archlang.uk/arch-plan.js"></script>

<arch-plan src="https://archlang.uk/examples/first-room.arch"></arch-plan>
```

Each element compiles its plan and draws the SVG into its own shadow root. Every plan on the
[examples page](/examples) is served as source at `/examples/<name>.arch`, next to its drawing at
`/examples/<name>.svg`.

The site serves the element in two builds. Load one of them, not both:

| File | Size | The compiler |
| --- | --- | --- |
| `/arch-plan.js` | a few KB | Slim: imported from the pinned jsDelivr URL above on the first render, once per page and shared by every element. |
| `/arch-plan.standalone.js` | megabytes, since the whole compiler is inside | Standalone: inlined, built from the same source as this site. No CDN dependency. |

The slim build depends on jsDelivr at run time. If jsDelivr cannot be reached, or the page's
Content-Security-Policy does not allow `cdn.jsdelivr.net` in `script-src`, every element shows
`arch-plan: could not load the ArchLang compiler (…)` instead of a drawing. Use the standalone
build when that matters: it needs nothing but `archlang.uk`.

| Attribute | What it does |
| --- | --- |
| `src` | The URL of a `.arch` file, fetched with `fetch`. A file on another origin needs CORS; this site sends `Access-Control-Allow-Origin: *`. |
| `level` | The storey to draw, by its `level` number. Without it, a multi-storey plan draws its lowest storey. |
| `theme` | A built-in theme by name, such as `blueprint`. It overrides the plan's own `theme`. |
| `credit` | Off unless present. Adds one small "Drawn with ArchLang" link under the drawing, in the inherited text colour. Style it with `arch-plan::part(credit)`. Without it the element draws nothing but the plan. |

Without `src`, the element reads its text as the plan. For a readable fallback when
JavaScript is off or the element module fails to load, put the source in a `<pre>`.
Write `&` as `&amp;` and `<` as `&lt;` in the HTML. The browser decodes them before
the element reads the plan.

```html
<arch-plan><pre>plan "A &amp; &lt;B>" {
  room id=r at (0,0) size 3000x2000
}</pre></arch-plan>
```

A child script with `type="text/plain"` also works as input and keeps `<` and `&` literal.
The browser hides its contents, so it provides no visible fallback. An empty element
with only a `src` attribute also stays blank without the module.

To hide the `<pre>` while the module loads, add this CSS. If the element is still
undefined after three seconds, the animation reveals the source again.

```css
arch-plan:not(:defined) { visibility: hidden; animation: arch-plan-reveal 0s 3s forwards; }
@keyframes arch-plan-reveal { to { visibility: visible; } }
```

A plan with errors draws a `<pre>` instead, one line per error as `CODE line:col message`, for
example `E_PARSE 3:1 Expected a value but found "}"`. For inline source, lines count from the
plan's first non-blank line, not from the opening tag; columns count from the start of the line,
so they include any indent the HTML gives the plan. A failed fetch, an unknown theme or a
missing storey are reported in the same `<pre>`; the element never throws. Changing an attribute
or the inline text redraws it. After each render the element dispatches a `render` event whose
`detail` is `{ ok, problems }`, and the drawing and the error list are styleable from the page as
`arch-plan::part(plan)` and `arch-plan::part(diagnostics)`.

[See three elements on a plain HTML page](/arch-plan-demo): a plan loaded by URL, a plan
written inline, and a plan with an error.

## In a bundled app

Install the core with `npm install @chanmeng666/archlang` and call `compile` as in the first
example. What the bundler needs for a browser build:

| Bundler | Setting |
| --- | --- |
| Vite, webpack, Next.js (Turbopack or webpack) | none |
| Rollup | the `@rollup/plugin-node-resolve` plugin, as for any npm package |
| esbuild | `--external:fs --external:url` |
| Cloudflare Worker (Wrangler) | `compatibility_flags = ["nodejs_compat"]` in `wrangler.toml` (`"compatibility_flags": ["nodejs_compat"]` in `wrangler.jsonc`) |

```bash
npx esbuild main.js --bundle --format=esm --external:fs --external:url --outfile=dist/main.js
npx rollup main.js --format es --plugin node-resolve --dir dist
```

esbuild stops at the two Node modules the PNG and PDF exporters load, and the flags tell it to leave
them alone. A page that draws SVG never loads them. Without its flag, Wrangler stops
at the same two (`Could not resolve "fs"`) under an older `compatibility_date`. In a Worker, `compile`,
`describe`, `lint` and `toDxf` run; `toPdf` and `renderPng` need Node.js itself and do not. Checked with Vite 8.4.6, webpack 5.114.5,
Next.js 16.5.3, Rollup 5.2.1, esbuild 0.28.2 and Wrangler 4.177.0.

- The package is an ES module: write `import`, since `require()` finds no entry point.
- Import everything, Plan JSON included, from `@chanmeng666/archlang`. There is no
  `@chanmeng666/archlang/plan-json`.
- For `toPdf` or `renderPng` in a server bundle made with esbuild or Rollup, copy
  `node_modules/@chanmeng666/archlang/dist/assets` to `assets` beside the bundle, and keep `pdfkit`
  and `@resvg/resvg-js` installed.

The element's source is
[`packages/web-component/`](https://github.com/chanmeng666/archlang/tree/main/packages/web-component)
in the repository.

## In a Markdown site

If your site is built from Markdown, a plugin can draw each `arch` code block while the site builds.
The drawing goes into the page as SVG, and no script runs in the reader's browser.

```bash
npm install --save-dev @chanmeng666/archlang-markdown @chanmeng666/archlang
```

For VitePress, add it to the config:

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

The default HTML leaves layout to your theme. On a page without layout rules
for drawings, use the optional `responsive.css` stylesheet to fit wide drawings
and wrap error messages and fallback source. It is available in any release of
the plugin after 0.3.0.

For VitePress with the default theme, create `.vitepress/theme/index.ts` with
the complete file below. If you already have a theme entry, add only the
`responsive.css` import and keep your existing export.

```ts
// .vitepress/theme/index.ts
import DefaultTheme from "vitepress/theme";
import "@chanmeng666/archlang-markdown/responsive.css";
export default DefaultTheme;
```

If your theme uses CSS cascade layers, follow the
[package README's layered import example](https://github.com/ChanMeng666/archlang/tree/main/packages/markdown#fit-drawings-on-narrow-pages).

Then write a plan in a code block whose language is `arch`. A plan with errors shows them in its
place. A plan with several storeys draws its lowest one; in any release of the plugin after 0.1.1,
` ```arch level=2 ` draws level 2. The [package README](https://github.com/ChanMeng666/archlang/tree/main/packages/markdown#readme)
has the setup for Astro and Docusaurus, and every option.

## In a GitHub README

GitHub shows an SVG committed to the repository, so a README can carry a floor plan as an image
generated from its `.arch` source. The
[`actions/compile`](https://github.com/chanmeng666/archlang/tree/main/actions/compile) action
compiles each `.arch` file to an SVG of the same name with a pinned compiler, byte for byte what
`archlang compile` writes locally:

```yaml
permissions:
  contents: write

jobs:
  plans:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: ChanMeng666/archlang/actions/compile@vX.Y.Z
        with:
          files: "plans/*.arch"
          commit: "true"
```

Pin it to a release tag that carries it, any release after 1.74.1: the tag also pins the
compiler, so `@vX.Y.Z` compiles with `@chanmeng666/archlang` X.Y.Z. Without `commit: "true"` it only uploads the SVGs as a workflow artifact. A plan that does not
compile fails the job, with each diagnostic on its file and line. In the README, link the image to
the plan in the playground, where a reader can edit it, and name the source:

```markdown
[![Studio](plans/studio.svg)](https://playground.archlang.uk/#z=…)

Source: [plans/studio.arch](plans/studio.arch)
```

The job summary prints that snippet for every plan, with its `#z=` link filled in; locally,
`archlang link plans/studio.arch` prints the link.
