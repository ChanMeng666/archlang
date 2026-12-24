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
npm run preview          # http://localhost:4173, then "Stream a reply with plans"; stop it before verify
npx playwright install chromium   # once: Playwright is a dev dependency, its browser is not
npm run verify           # the checks below, in Chromium (starts its own server on 4173)
```

`npm run dev` works too (`verify` checks that it draws both plans).

## The wiring

One custom renderer, registered for the `arch` language:

```tsx
import { Streamdown } from "streamdown";
import { ArchBlock } from "./arch-block";

const renderers = [{ language: "arch", component: ArchBlock }];

<Streamdown isAnimating={streaming} plugins={{ renderers }}>{text}</Streamdown>;
```

`isAnimating` is required while the reply streams: Streamdown sets a block's `isIncomplete` only
when it is on. Without it a half-written block counts as complete and is compiled (and fails to
parse) on every token.

Two lines of [`vite.config.ts`](vite.config.ts) keep the first plan's download small:

- `@chanmeng666/archlang` is aliased to [`src/slim-core.ts`](src/slim-core.ts), which re-exports
  only the three names the element uses (`compile`, `diagnosticToJson`, `THEMES`). The element
  imports the whole core by name; without the alias the bundler keeps all of it, about 1.98 MB
  raw instead of 1.16 MB.
- `clipper2-wasm` is aliased to [`src/no-clipper.ts`](src/no-clipper.ts). The core has a guarded
  optional import of it that only the core's own tests reach; Vite's dev server resolves it up
  front and would otherwise refuse the compiler chunk.

Any bundler can do the same; nothing here is Vite-specific beyond the config syntax. The
re-export in `slim-core.ts` names the core's file by a relative `node_modules` path, which holds
for this folder's own install; in a workspace that hoists packages, point it at wherever the core
is installed.

[`src/arch-block.tsx`](src/arch-block.tsx) does the rest:

- **A block that is still streaming** (`isIncomplete`) shows its source as text and loads
  nothing. A reply with no `arch` block never requests the element or the compiler.
- **A complete block** imports `@chanmeng666/arch-plan` once per page. The element imports the
  compiler on its first render and draws into its own shadow root through its SVG sanitiser (the
  same sanitiser the playground uses). The shadow root is what keeps two plans on one page apart:
  no ids, hatches or colours leak between them or into the page. The model's text is never
  injected as HTML.
- **Text streamed after the block** re-renders the reply but not the plan: React keeps the
  element, and the element redraws only when its own text changes.
- **` ```arch static `** (Streamdown passes the words after the language as `meta`) stays a
  readable code block. This is the docs site's rule (`docs-site/.vitepress/config.ts`: an `arch`
  fence with `static` in its info string is highlighted, not drawn), and the planned Markdown
  plugins (card EMB.2) keep it, so a host draws the same blocks either way.
- **A plan that does not parse** replaces its drawing with the diagnostics, one
  `CODE line:col message` per line, and shows the source under them.
- **The block owns its actions**: copy the source, download the SVG, full screen. Where the host
  refuses one (clipboard denied, downloads blocked, no Fullscreen API) the block says so in place
  and offers the fallback: the source to select for Copy source, the SVG text to select for Copy
  SVG (and for Download, which points there), an in-page dialog for full screen that Escape or
  Close shuts, returning focus to the button.
- **Without the renderer registered**, Streamdown shows each `arch` block as an ordinary code
  block, so the plan stays readable in any client.

### Hosts with a restricted page

The block's actions need the page's permission. Where the reply renders in an iframe or a web
view, the host decides what works:

- **Downloads**: a sandboxed iframe needs `allow-downloads` in its `sandbox` list. Without it the
  browser drops the file silently, so the block says only that a download was requested and
  points to **Copy SVG**.
- **Clipboard**: the iframe needs `allow="clipboard-write"`. Without it Copy says it was blocked and
  shows the source to select; Copy SVG does the same with the drawing's SVG text.
- **Full screen**: the iframe needs `allow="fullscreen"` (or `allowfullscreen`). Without it the
  block opens an in-page dialog instead (Escape or Close returns focus to the button).
- **Content Security Policy**: `script-src` must allow the two chunks the first plan loads (the
  element and the compiler); both are same-origin files in this build. The element writes no
  inline script, but it adds a `<style>` element to its shadow root, so `style-src` must allow
  inline styles (`'unsafe-inline'` or a nonce the host injects). Under Trusted Types
  (`require-trusted-types-for 'script'`) the element's sanitiser, which parses the SVG through
  `innerHTML`, is refused and the block stays at "drawing": such a host needs a default policy or
  should show the source instead.
- **Native web views** (WKWebView, Android WebView): enable JavaScript; downloads and the
  clipboard go through the app's own handlers, so wire those or expect the fallbacks above.

`verify` runs the restricted case in a real `sandbox="allow-scripts allow-same-origin"` iframe.

A host that does not render Markdown into a browser DOM at all (a native text view, a terminal)
should not draw the SVG itself. Show the source, or display the drawing in an isolated web view
or as an image produced by `archlang compile`, and keep the same rule: never put the model's text
into a document as markup.

## Continue from the plan a person chose

Open `#continue` (`npm run preview`, then the "Continue from a chosen plan" link). Two replies each
hold a plan that meets the same brief, so no check can say which one the person wants.

- **Use this version** on a plan makes it the parent of the next edit, and nothing else does: not a
  newer reply, a late one, a preview, full screen, scrolling or a reload. With nothing chosen, asking for an edit
  is answered with a question. There is no "latest plan" default, and an answer is not taken as the
  next parent either.
- **Cancel the choice** leaves nothing chosen. Choosing the same plan twice, or pressing Send twice,
  is one edit: the request's id comes from the round, the version, the instruction and the brief.
- **A policy** may choose instead of a person (`Handoff.applyPolicy`), only in the conversation,
  round and replies its scope names, only when its rule accepts exactly one plan, and never over
  what a person chose or cancelled in that round. The choice records the policy, who allowed it, its rule and its scope.
- **What is saved** (`sessionStorage`, one tab) is a reference: conversation, message, revision,
  drawing options, compiler version, source hash and who chose it. The plan, the brief and the
  instruction are not saved. After a reload the source comes from the host's own replies, or from
  the store the host gives as `recall`, and must match the hash. If it is missing, refused or
  different, the panel asks; it never substitutes another version.
- **A host that takes no context** (untick the box), or one that refuses the request, gets the
  request as text to copy, with the confirmed conditions, the open questions and the original
  source, plus the source on its own. Nothing is sent without a press of the button.

[`src/continue-from.ts`](src/continue-from.ts) holds these rules without React or a DOM;
[`src/continue-ui.tsx`](src/continue-ui.tsx) is the button and the panel. To use them, put a reply in
`Handoff.receive` once it is complete, and wrap it in `MessageContext`; a block outside them shows
no button. A plan that does not draw cannot be chosen, and that includes one that imports a file,
because a reply holds only the one source. The button needs Web Crypto (HTTPS or localhost).

This page's "model" is a script that knows two edits ([`src/two-desks.mjs`](src/two-desks.mjs)), and
its answers live only in the page: after a reload the two first replies come back and an answer does
not, so an answer chosen before the reload is asked about again. A real host reads its own transcript.

## What the answer did to the agreement

Under each answer the page shows a receipt ([`src/agreement.ts`](src/agreement.ts), no React or DOM;
[`src/receipt-ui.tsx`](src/receipt-ui.tsx) draws it). It keeps three questions apart: did the plan
draw, is its own strict check clean, and does it still do what was agreed. Move the partition 400 mm
and delete `keep min clear lounge 3600`, and the first two say yes: the picture is the same, byte for
byte, as with the minimum, and nothing complains. So the agreement (`AGREEMENT` in
[`src/two-desks.mjs`](src/two-desks.mjs)) is kept outside every plan and measured on its own. Send
"Make the study 400 mm wider." to see it: the scripted answer drops the minimum on purpose.

- **The verdict** is `continue`, `reject` (the agreement is broken: go back to the parent, nobody has
  to be asked) or `ask` (only a person can settle it: a new finding, a `keep` dropped or softened that
  nobody agreed on, an agreed room whose id is gone or now carries another label, something not checked,
  or a person who confirms every plan). Its reasons come first. A `keep offset` or `keep fixed` is known
  by its text only: when a `let` in it changes value, that is not noticed.
- **Only a person's words change the agreement.** A lower, softer, moved or missing minimum is
  reported. A person's revision or withdrawal is shown beside the original words and respected; an
  agent's stays a proposal. A new minimum excuses an old `keep` only where the plan writes the new one,
  and a withdrawal excuses none that another condition on that room still needs.
- **The agreed room is known by its label in the original plan** (`measure.label`), not only by its id: a
  wrong label let through once is asked about again. When a person agrees to a new label, write it into
  the agreement. Without `label` a plan is held against the one before it; a receipt says
  so only when it is `continue` and the condition is met.
- **A room is known by its storey too** (`measure.storey`, the number of its `level`). Two storeys may each
  have a room of one id. Without a storey such a room is "not checked", and the receipt names the storeys;
  with it only that storey's room and `keep` count. The tools bind a room by id or label, so where storeys
  share the id the room is asked for by its label, and it is "not checked" where the label is shared too.
- **One basis is measured**, the shorter clear span between wall faces, whichever way it runs. A width
  in a direction or on centrelines is "not checked", never credited to that figure. How a window opens
  stays an open question: a symbol does not say.
- **What else changed** is `impact`'s own answer: changed, stayed, new, cleared, and what it did not
  compare. On a plan of several storeys each row names its storey, and a storey `impact` did not compare,
  such as one only one plan has, is a question. A storey's own height, floor level, slab and name are no part of
  `impact`: the receipt compares them from `describe`. When the parent was chosen over another plan, the receipt says whether what set it apart is
  still there.
- **One text for both readers.** `writeReceipt` gives the words and a JSON record of the same receipt;
  `readReceipt` returns the record only if the words and the verdict can be made again from it and the
  parent's source matches its hash. That catches a careless edit; it is not a signature. The receipt
  holds the parent's source, so it is as private as the plan. It chooses nothing, and permits nothing
  but starting the next edit: not sending, sharing or overwriting.
- **Several candidates**: `pick` takes the best by the host's preference, the first of equals, without
  asking.

Give `explain` the tools the host has. `coreTools` runs the compiler; `mcpTools` calls an ArchLang MCP
server by the names in its `tools/list`. A tool that is absent or fails leaves its part "not checked",
and lint alone never lets a plan through: it does not see a broken minimum. An agreement the tool refuses,
for a minimum that is not a number say, is reported as not accepted, with the tool's reason, and no figure
stands in for the refused one. A minimum that is not a number of at least 0 is never met, also where the tool
does not look at it. A call a server refuses for its size or rate (`E_INPUT_TOO_LARGE`, `E_RATE_LIMITED`) is
"not checked" as well: it says nothing about the plan, so it is never a reason to reject one.

The pinned compiler, 1.74.1, cannot measure a clear span a plan does not state (1.75.0 can). Here the
figure is read from the plan's own minimum while there is one, and that reading does not see a side of
the room without a wall, so the receipt says where it comes from. Once the minimum is dropped, the receipt says
that it is missing and that the span was not checked. The checks run in a worker with its own copy of
the compiler, fetched after the first answer.

No person and no model has tried this receipt; what it says is checked by the repository's tests.

## What `npm run verify` checks

Each line is one check in [`verify.mjs`](verify.mjs); the run writes `verify-output/report.json`
and a screenshot per width.

- A plain reply requests no ArchLang module and compiles nothing.
- Half a block: source shown as text, no compile, no ArchLang module. Closing it: one compile.
  More prose after it: still one. The whole reply: two plans, two compiles.
- ` ```arch static ` stays a readable code block; with the renderer unregistered, both plans
  read as source.
- Two plans keep their own colours (the second has dark walls); no plan id or hatch pattern
  reaches the page's own DOM, and each shadow root keeps its own hatch fill.
- Each block's copy and download act on its own plan (the clipboard must equal the source
  exactly; the saved file must equal the drawn SVG, serialised).
- A block that stops parsing loses its old drawing and shows `E_PARSE line:col …` and its source.
- At 320, 390 and 740 px wide: no sideways scroll, every action on screen.
- In a sandboxed iframe (clipboard, downloads and full screen refused): Copy and Copy SVG say
  they were blocked and show the source and the exact drawn SVG to select; Download saves nothing
  and claims nothing; full screen opens the in-page dialog, Tab and Shift+Tab stay inside it, and
  Escape closes it and returns focus.
- On `#continue`, viewing B full screen leaves the choice empty. Once you choose A, a late reply
  leaves A selected. A plan with a missing import has a disabled choice button. A reload keeps A
  selected without storing the plan text. The drawing, the copy, the file and the request's parent
  are all A. Two clicks send one edit. Without host context the copied request holds the chosen
  source. Cancelling clears the choice.
- The answer to the desk edit gets a receipt that lets it continue with 250 mm spare; the one that
  dropped the minimum draws, and its receipt refuses it and names what else changed and what is open.
- `npm run dev` draws both plans.

## Measured on this example (not a product budget)

Module requests in the production build (`vite build`), gzip level 9, as `verify` recorded them
on 2026-12-24. They are this example's numbers, with Streamdown's own bundle in them; they set no
budget for ArchLang.

| Page state | Scripts requested | Raw | Gzip |
|---|---|---:|---:|
| A reply with no plan | the app (React, Streamdown, the `#continue` page), Streamdown's code highlighter | 857,346 B | 259,479 B |
| Added by the first plan | `arch-plan` (the element), the ArchLang compiler (`slim-core`) | 1,166,362 B | 398,377 B |

The compiler arrives once per page, with the first complete plan; later plans add no request. The receipt's
panel (6 kB raw) and the worker that makes it (about 2.0 MB raw, 674 kB gzip) are requested only after
an answer on `#continue`.
