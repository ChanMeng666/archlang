# ArchLang in a streamed Markdown reply (Streamdown)

A runnable example: a chat reply streams through [Streamdown](https://streamdown.ai) and every
` ```arch ` block in it becomes a floor plan once the block is complete. It is an example, not a
package: nothing here is published, and the framework stays inside this folder.

Versions are pinned (`package.json`, `package-lock.json`): Streamdown 2.8.3, React 19.3.1,
`@chanmeng666/arch-plan` 0.1.3 and `@chanmeng666/archlang` 1.74.1.

## Run it

From an empty checkout of this folder:

```sh
npm ci
npm run build
npm run preview          # http://localhost:4173, then "Stream a reply with plans"
npm run verify           # the checks below, in Chromium (needs Playwright: npx playwright install chromium)
```

## The wiring

One custom renderer, registered for the `arch` language:

```tsx
import { Streamdown } from "streamdown";
import { ArchBlock } from "./arch-block";

const renderers = [{ language: "arch", component: ArchBlock }];

<Streamdown isAnimating={streaming} plugins={{ renderers }}>{text}</Streamdown>;
```

[`src/arch-block.tsx`](src/arch-block.tsx) does the rest:

- **A block that is still streaming** (`isIncomplete`) shows its source as text and loads
  nothing. A reply with no `arch` block never requests the element or the compiler.
- **A complete block** imports `@chanmeng666/arch-plan` once per page. The element imports the
  compiler on its first render and draws into its own shadow root through its SVG sanitiser:
  that is the isolation the playground and the docs site already use, so two plans on one page
  share no ids, hatches or colours. The model's text is never injected as HTML.
- **Text streamed after the block** re-renders the reply but not the plan: React keeps the
  element, and the element redraws only when its own text changes.
- **` ```arch static `** (Streamdown passes the words after the language as `meta`) stays a
  readable code block, the convention the docs site uses.
- **A plan that does not parse** replaces its drawing with the diagnostics, one
  `CODE line:col message` per line, and shows the source under them.
- **The block owns its actions**: copy the source, download the SVG, full screen. Where the host
  refuses one (clipboard denied, downloads blocked, no Fullscreen API) the block says so in place
  and offers the fallback: the source to select, a right-click save, an in-page view that Escape
  closes, returning focus to the button.
- **Without the renderer registered**, Streamdown shows each `arch` block as an ordinary code
  block, so the plan stays readable in any client.

### Hosts that render natively

A host that does not render Markdown into a browser DOM (a native app, a terminal) should not
draw the SVG itself. Show the source, or display the drawing in an isolated web view or as an
image produced by `archlang compile`, and keep the same rule: never put the model's text into a
document as markup.

## What `npm run verify` checks

Each line is one check in [`verify.mjs`](verify.mjs); the run writes `verify-output/report.json`
and a screenshot per width.

- A plain reply requests no ArchLang module and compiles nothing.
- Half a block: source shown as text, no compile, no ArchLang module. Closing it: one compile.
  More prose after it: still one. The whole reply: two plans, two compiles.
- ` ```arch static ` stays a readable code block; with the renderer unregistered, both plans
  read as source.
- Two plans keep their own colours (the second has dark walls), and each block's copy and
  download act on its own plan (the clipboard and the saved file are compared with the source
  and the drawn SVG).
- A block that stops parsing loses its old drawing and shows `E_PARSE line:col …` and its source.
- At 320, 390 and 740 px wide: no sideways scroll, every action on screen.
- Clipboard, download and full screen refused: each falls back in place; Escape closes the
  in-page view and returns focus.

## Measured on this example (not a product budget)

Module requests in the production build (`vite build`), gzip level 9, as `verify` recorded them
on 2026-12-15. They are this example's numbers, with Streamdown's own bundle in them; they set no
budget for ArchLang.

| Page state | Scripts requested | Raw | Gzip |
|---|---|---:|---:|
| A reply with no plan | the app (React, Streamdown), Streamdown's code highlighter | 840,871 B | 253,602 B |
| Added by the first plan | `arch-plan` (the element), the ArchLang compiler | 1,986,306 B | 671,104 B |

The compiler arrives once per page, with the first complete plan; later plans add no request.
