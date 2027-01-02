<script setup lang="ts">
// A compact, live-editable ArchLang example: an editor bound to the zero-dep core
// `compile()` → inline SVG. SSR-safe (compile is isomorphic) so no-JS visitors still
// get the rendered plan in static HTML; hydration makes it editable. Kept
// dependency-light on purpose — a styled <textarea> over a generated highlighter, no
// CodeMirror. The source pane is TWO layers in register: a coloured <pre> underneath and
// a transparent-text <textarea> on top, sharing every metric that can move a glyph. That
// is what makes the code readable AND editable without shipping an editor.
import { ref, computed, nextTick, onMounted, onBeforeUnmount, shallowRef, useSlots, watch } from "vue";
import { compile, describe, THEMES } from "archlang";
import { PLAYGROUND_EDIT_FLAG, toBase64Url } from "archlang/share";
// The tokenizer is GENERATED from src/grammar/tokens.ts by scripts/gen-grammars.ts, from
// the same tables as the VS Code grammar and the playground's CodeMirror mode — so this
// widget can never colour a keyword the parser doesn't have, or miss one it does.
import { highlightArch } from "../arch-highlight.js";
import { livePage } from "../live-level.js";
import { factsText } from "../facts-text.js";
import { editorTouched, leaveQueue, rehearse, watchSleeper, wokeUp } from "../wake-queue.js";

// Only /examples passes a whole gallery row. The data belongs to that page's bundle, not this
// shared component.
interface ExamplePreview {
  source: string;
  href?: string;
  aspectRatio: string;
  labels?: string;
  totals: Parameters<typeof factsText>[0];
}

// `src` — plain text or a gallery preview.
// `b64` — base64(UTF-8) source, injected by the ```arch fence rule in
// .vitepress/config.ts (avoids HTML-attribute / Vue-mustache escaping of raw
// multi-line source). Exactly one is supplied; `b64` wins when present.
// `page` — an example's basename (`examples/<page>.arch`): the bar then links to that plan's
// static page on the playground host, a plain `<a>` in the served bytes a crawler can follow
// (test/playground-examples-rows.test.ts asserts every example on /examples passes one).
// `drawing`, `ratio`, `facts` — a fence's drawing, made when the site was built (.vitepress/fence-drawings.ts).
const props = defineProps<{
  src?: string | ExamplePreview;
  b64?: string;
  rows?: number;
  page?: string;
  level?: string | number;
  drawing?: string;
  ratio?: string;
  facts?: string;
}>();
const staticPage = computed(() =>
  props.page ? `https://playground.archlang.uk/examples/${encodeURIComponent(props.page)}.html` : "",
);

// Isomorphic base64(UTF-8) decode (atob + TextDecoder exist in Node 18+ and the
// browser), so the initial source is ready during SSR and on the client alike.
function decodeB64(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

const example = !props.b64 && typeof props.src === "object" ? props.src : null;
// During hydration reuse the server's text and edit link. An in-site visit has
// no server markup. Its drawing and compressed link are made on activation.
const galleryId = example ? `example-${props.page}` : undefined;
const served = galleryId && typeof document !== "undefined" ? document.getElementById(galleryId) : null;
const labels = ref(example?.labels ?? served?.querySelector(".archlive-svg span")?.textContent);
const initial = typeof props.src === "string" ? props.src : props.src?.source ?? "";
const source = ref((props.b64 ? decodeB64(props.b64) : initial).trim());
const shipped = source.value;
// What the drawing is compiled from: the source, 150 ms after the last keystroke (U11), so typing
// is the textarea's and the highlighter's alone and a compile never sits under a key. Its first
// value is the source itself, so the server's render is unchanged.
const compiled = ref(source.value);
const COMPILE_AFTER_MS = 150;
let compileTimer: ReturnType<typeof setTimeout> | undefined;
watch(source, (next) => {
  clearTimeout(compileTimer);
  compileTimer = setTimeout(() => {
    compiled.value = next;
  }, COMPILE_AFTER_MS);
});
onBeforeUnmount(() => clearTimeout(compileTimer));

// When the fence rule injects a `#fallback` slot (the Shiki-highlighted <pre>),
// show it during SSR and initial hydration, then swap to the live editor once
// mounted — so the source stays readable with no JS and there is no hydration
// mismatch. Plain explicit sources still render the live widget during SSR.
// A fence with a build-time drawing shows both in the widget's own layout instead,
// so neither hydration nor the swap to the editor moves the page.
const slots = useSlots();
const hasFallback = computed(() => !!slots.fallback && !props.drawing);
const mounted = ref(false);
// /examples uses this component directly. Vue's lazy hydration only covers a
// document load, whereas the gallery also needs to stay light on in-site navigation.
const widget = ref<HTMLElement | null>(null);
const plainEl = ref<HTMLElement | null>(null);
/** What stands in for the live plan until the reader comes near. */
interface Preview {
  drawing: string;
  aspectRatio: string;
  facts: string;
}
function buildTimePreview(): Preview | null {
  const { drawing, ratio = "", facts = "" } = props;
  if (drawing) return { drawing, aspectRatio: ratio, facts };
  // Gallery previews always show the lowest storey.
  if (!example || props.level !== undefined) return null;
  return {
    drawing: `/examples/${props.page}.svg`,
    aspectRatio: example.aspectRatio,
    facts: factsText(example.totals),
  };
}
const preview = shallowRef(buildTimePreview());
function stopObserving(): void {
  if (widget.value) leaveQueue(widget.value);
  document.removeEventListener("selectionchange", activate);
}
// Where a press on the preview's text landed, for the caret of the editor that replaces it.
let pressedAt: number | undefined;
function press(event: MouseEvent): void {
  const { clientX: x, clientY: y } = event;
  const doc = document as Document & { caretRangeFromPoint?(x: number, y: number): Range | null };
  const caret = doc.caretPositionFromPoint?.(x, y);
  const range = caret ? null : doc.caretRangeFromPoint?.(x, y);
  const node = caret?.offsetNode ?? range?.startContainer;
  pressedAt = undefined;
  const code = plainEl.value?.querySelector("code");
  if (node?.nodeType !== Node.TEXT_NODE || !code?.contains(node)) return;
  // A fence's source is split into coloured spans, so count the text before the caret.
  const before = document.createRange();
  before.selectNodeContents(code);
  before.setEnd(node, caret?.offset ?? range?.startOffset ?? 0);
  pressedAt = before.toString().length;
}
// The facts on screen came with the page. Describing the plan only readies the analysis for an edit
// here, so a plan that woke in idle time has it in idle time too, and an edited one needs none.
let described = false;
function describeShipped(): void {
  if (!described && source.value === shipped) factsOf(shipped);
  described = true;
}
/** One round of what an edit runs. */
function practiseEdit(round: number): void {
  // The parser remembers a source it has seen; a trailing line makes it a new one.
  const again = shipped + "\n".repeat(round);
  compile(again, { noCache: true });
  factsOf(again);
}
function activate(event?: Event): void {
  const pane = plainEl.value;
  if (!preview.value || !pane) return;
  // A find-in-page match or a selection being copied belongs to the original
  // text node. Retry once the selection leaves, even without a new crossing.
  // An explicit change to Rendered colours must draw the requested scheme
  // immediately, even if keyboard or script activation kept the selection.
  const selection = event?.type === "change" ? null : window.getSelection();
  if (selection && !selection.isCollapsed && selection.containsNode(pane, true)) {
    document.addEventListener("selectionchange", activate);
    return;
  }
  stopObserving();
  const focused = pane.contains(document.activeElement);
  const { scrollTop, scrollLeft } = pane;
  void result.value; // its own step in idle time, and kept by the computed
  preview.value = null;
  if (widget.value) {
    wokeUp(widget.value, described ? [] : [describeShipped]);
    if (source.value === shipped) rehearse(widget.value, shipped.length, practiseEdit);
  }
  if (!initialHref) void refreshHref();
  void nextTick(() => {
    const editor = taEl.value;
    if (!editor) return;
    if (focused) editor.focus({ preventScroll: true });
    if (focused && pressedAt !== undefined) editor.setSelectionRange(pressedAt, pressedAt);
    editor.scrollTop = scrollTop;
    editor.scrollLeft = scrollLeft;
    syncScroll();
  });
}
onMounted(() => {
  mounted.value = true;
  if (!preview.value || !widget.value) return;
  const name = props.page;
  if (name && !labels.value) {
    // In-site navigation has no SSR labels. All previews share one lazy module.
    // If it fails, the image, facts, links and activation still work.
    void import("../examples-labels.js")
      .then(({ default: text }: { default: Record<string, string> }) => {
        if (preview.value) labels.value = text[name];
      })
      .catch(() => {});
  }
  // Tab may have landed before Vue installed the focus listener.
  if (plainEl.value?.contains(document.activeElement) || typeof IntersectionObserver === "undefined") return activate();
  watchSleeper(widget.value, {
    chars: shipped.length,
    // The plan in hand is described at once, as an edit of it may be next.
    wake() {
      describeShipped();
      activate();
    },
    // Reading a computed keeps its value, so activation finds the compile done.
    steps: () => [() => void result.value, () => activate()],
  });
});
onBeforeUnmount(stopObserving);

// "Rendered colours" restyles THIS drawing only (one image's colour scheme, not a site mode): the
// same `compile()` with `CompileOptions.theme`, the path `arch compile --theme rendered` takes.
// Off by default, and then the options are exactly what they were.
const rendered = ref(false);
const result = computed(() =>
  compile(compiled.value, rendered.value ? { noCache: true, theme: THEMES.rendered } : { noCache: true }),
);
const selectedPage = computed(() => livePage(result.value, result.value.pages, props.level));
// The last drawing that compiled, and its facts (U10): a typing error keeps it on screen, dimmed
// (`is-stale`), and says what is wrong in the strip under it, as the playground and the embed do,
// so the widget never changes height under the reader.
function factsOf(src: string): string | null {
  try {
    // No `noCache`: `describe()` takes `DescribeOptions` (plugins/world/tolerance) and
    // has no result cache to bypass — it re-derives from `parse()`, whose memo is keyed
    // on the source text. The option was an ignored excess property (caught by vue-tsc).
    const summary = describe(src);
    const t = livePage(summary, summary.levels, props.level)?.totals;
    return t ? factsText(t) : null;
  } catch {
    return null;
  }
}
// A preview's facts were computed from this very source at build time.
const shippedFacts = preview.value?.facts ?? null;
const compiledFacts = computed(() =>
  shippedFacts !== null && compiled.value === shipped ? shippedFacts : factsOf(compiled.value),
);
const good = computed(() =>
  preview.value || result.value.errors.length || !selectedPage.value
    ? null
    : { svg: selectedPage.value.svg, facts: compiledFacts.value, rendered: rendered.value },
);
// One last good drawing per colour scheme. A drawing of the other scheme is never INLINED in its
// place (the rendered SVG would redefine `id="poche"` and restyle every other widget); when the
// scheme on screen has none (Rendered on → a typo → Rendered off), the other scheme's is shown as
// an <img>, its own document, dimmed with the error line, so the widget keeps its height.
type Good = { svg: string; facts: string | null; rendered: boolean };
const lastGood = shallowRef<{ plain?: Good; rendered?: Good }>({});
watch(
  good,
  (g) => {
    if (g) lastGood.value = { ...lastGood.value, [g.rendered ? "rendered" : "plain"]: g };
  },
  { immediate: true },
);
const shownGood = computed(() => good.value ?? lastGood.value[rendered.value ? "rendered" : "plain"] ?? null);
const otherGood = computed(() =>
  shownGood.value ? null : (lastGood.value[rendered.value ? "plain" : "rendered"] ?? null),
);
const svgDataUri = (markup: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
const otherSrc = computed(() => (otherGood.value ? svgDataUri(otherGood.value.svg) : ""));
const stale = computed(() => !preview.value && !good.value);
const svg = computed(() => shownGood.value?.svg ?? "");
// SVG paint servers are document-wide. Scope the compiler's double-quoted
// definitions and fragment references together, leaving label text untouched.
const inlineSvg = computed(() =>
  galleryId
    ? svg.value
        .replaceAll('<pattern id="', `<pattern id="${galleryId}-`)
        .replaceAll(' fill="url(#', ` fill="url(#${galleryId}-`)
    : svg.value,
);
// The rendered drawing is shown as an <img> over a data URI: every plan's SVG defines `id="poche"`
// and the rendered one defines it differently, so inlined beside default widgets the first
// definition in the page would win and restyle the walls. An <img> is its own document.
const renderedSrc = computed(() => (rendered.value && svg.value ? svgDataUri(svg.value) : ""));
/** The first error, as the CLI prints it: `E_CODE message line:col`. */
const errorMsg = computed(() => {
  const e = result.value.errors[0];
  if (!e) {
    if (selectedPage.value) return "";
    if (props.level === "") return "level= needs a whole storey number, for example level=2";
    return result.value.pages?.length
      ? `Level ${String(props.level).slice(0, 32)} is not a storey of this plan`
      : "This plan has no level blocks to select from";
  }
  const code = result.value.diagnostics.find((d) => d.severity === "error")?.code;
  const at = e.line !== undefined ? ` ${e.line}:${e.col ?? 1}` : "";
  return `${code ? `${code} ` : ""}${e.message}${at}`;
});
const facts = computed(() =>
  preview.value ? preview.value.facts : (shownGood.value ?? otherGood.value)?.facts ?? null,
);

// ── The colour layer ─────────────────────────────────────────────────────────
// The <pre> under the textarea. The trailing newline keeps its last line box in step
// with the textarea's, which always reserves a line after a final break.
const highlighted = computed(() => `${highlightArch(source.value)}
`);

const preEl = ref<HTMLElement | null>(null);
const taEl = ref<HTMLTextAreaElement | null>(null);

/** The <pre> has `overflow: hidden` and is scrolled from the textarea it sits under. */
function syncScroll(): void {
  const pre = preEl.value;
  const ta = taEl.value;
  if (pre && ta) {
    pre.scrollTop = ta.scrollTop;
    pre.scrollLeft = ta.scrollLeft;
  }
}

// base64url(deflate-raw(utf8)) — the playground's `#z=` share scheme. The base64url step and
// the edit flag are the core's `archlang/share` subpath (the same ones the playground reads);
// the deflate step is this widget's own `CompressionStream` call, because an encoder's output is
// its implementation's (the share subpath holds no encoder; playground/src/share-write.ts keeps its own).
//
// TWO CONSTRAINTS ON EDITS HERE. (1) test/share-codec.test.ts extracts this body by
// its `async function playgroundUrl` anchor and loads it as a scratch ES module (with `source`,
// `toBase64Url` and `PLAYGROUND_EDIT_FLAG` handed in), so it must stay PLAIN JS — no `as`, no
// `!`, no type annotations inside, and no other free name. (2) the docs E2E
// (`docs-site/e2e/archlive.spec.ts`) decodes the button's real href through
// `playground/src/share.ts` and reads its flag through `playground/src/share-write.ts`, so the scheme is checked at runtime too.
//
// `&edit` after the plan opens the playground in edit mode, the source beside the drawing:
// a reader who presses "Open in playground" under a code pane came to change it. The
// playground reads the plan out of the hash either way (`hasEditFlag`, playground/src/share-write.ts).
async function playgroundUrl(): Promise<string> {
  const base = "https://playground.archlang.uk/";
  const utf8 = new TextEncoder().encode(source.value);
  try {
    if (typeof CompressionStream !== "undefined") {
      const w = new CompressionStream("deflate-raw");
      const writer = w.writable.getWriter();
      writer.write(utf8);
      writer.close();
      const bytes = new Uint8Array(await new Response(w.readable).arrayBuffer());
      return `${base}#z=${toBase64Url(bytes)}&${PLAYGROUND_EDIT_FLAG}`;
    }
  } catch {
    /* fall through */
  }
  return `${base}#src=${toBase64Url(utf8)}&${PLAYGROUND_EDIT_FLAG}`;
}

// "Open in Playground" is a real link (U26): it opens in a new tab with no await between the press
// and the tab (Safari refuses a window opened after one), and it can be middle-clicked or copied.
// Direct loads reuse the compressed edit links in the document. On an in-site
// visit the synchronous link stays usable until the pane is near enough to compress.
// An edit gets a synchronous `#src=` at once, then `#z=` after 200 ms, pointerenter or focus.
function srcUrl(): string {
  return `https://playground.archlang.uk/#src=${toBase64Url(new TextEncoder().encode(source.value))}&${PLAYGROUND_EDIT_FLAG}`;
}
const initialHref = example?.href
  ? `${example.href}&${PLAYGROUND_EDIT_FLAG}`
  : served?.querySelector(".archlive-open")?.getAttribute("href");
const openHref = ref(initialHref ?? srcUrl());
// Apply the selection to every kind of edit link, including the synchronous one
// shown before compression completes. Leave the plan encoder independent of the view.
const editHref = computed(() => {
  const n = Number(props.level);
  const valid = Number.isSafeInteger(n) && String(n) === String(props.level);
  return valid ? `${openHref.value}&level=${n}` : openHref.value;
});
let hrefTimer: ReturnType<typeof setTimeout> | undefined;
let hrefTicket = 0;
async function refreshHref(): Promise<void> {
  if (openHref.value === initialHref) return;
  const mine = ++hrefTicket;
  const url = await playgroundUrl();
  if (mine === hrefTicket) openHref.value = url;
}
watch(source, () => {
  hrefTicket++; // a slower encode of the text before must not land over this one
  clearTimeout(hrefTimer);
  if (initialHref && source.value === example?.source) {
    openHref.value = initialHref;
    return;
  }
  openHref.value = srcUrl();
  hrefTimer = setTimeout(() => void refreshHref(), 200);
});
onMounted(() => {
  // A preview's link is compressed when its plan wakes, or when the reader points at it.
  if (!example && !preview.value) void refreshHref();
});
onBeforeUnmount(() => clearTimeout(hrefTimer));
</script>

<template>
  <!-- No-JS / SSR fallback: the Shiki-highlighted source, swapped for the live
       editor on mount. The fence rule wraps the slot content in its own `v-pre`
       div so Vue never interpolates the raw Shiki HTML. -->
  <div v-if="hasFallback && !mounted" class="archlive-fallback"><slot name="fallback" /></div>
  <div
    v-else
    :id="galleryId"
    ref="widget"
    class="archlive"
    :class="{ 'archlive-fallback': preview && $slots.fallback }"
    @focusin="activate"
  >
    <div class="archlive-editor">
      <!-- Header strip (RM9.354): the label lives outside the scrollable code, so it never
           covers the first line when the reader scrolls in a narrow pane. -->
      <div class="archlive-tabbar"><span class="archlive-tab">SOURCE / .ARCH</span></div>
      <!-- One scrollable, searchable text block with no JS. The live editor uses
           the same font, row count and padding when it comes into view. -->
      <div v-if="preview" class="archlive-code">
        <!-- A fence's own highlighted <pre> takes the focus (VitePress gives it a tabindex). -->
        <div
          v-if="$slots.fallback"
          ref="plainEl"
          class="archlive-plain is-fence"
          :style="{ '--rows': rows ?? 12 }"
          @mousedown="press"
        >
          <slot name="fallback" />
        </div>
        <pre v-else ref="plainEl" class="archlive-plain" tabindex="0" @mousedown="press" :style="{ '--rows': rows ?? 12 }"><code>{{ source }}</code></pre>
      </div>
      <div v-else class="archlive-code">
        <!-- The colour layer. aria-hidden because the textarea beside it exposes the
             same text — a screen reader must not read the source twice. The v-html
             goes on <code>, not <pre>, so no HTML-parsing rule can eat a leading
             newline. Everything highlightArch emits is escaped. -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <pre ref="preEl" class="archlive-hl" aria-hidden="true"><code v-html="highlighted"></code></pre>
        <textarea
          ref="taEl"
          v-model="source"
          :rows="rows ?? 12"
          spellcheck="false"
          aria-label="ArchLang source (editable)"
          @scroll="syncScroll"
          @focus="editorTouched"
          @keydown="editorTouched"
          @input="editorTouched"
        ></textarea>
      </div>
    </div>
    <div class="archlive-preview">
      <div v-if="preview" class="archlive-svg">
        <!-- Set loading before src. On Forward, Chromium can otherwise start
             every distant request while Vue is creating the images. -->
        <img
          loading="lazy"
          :src="preview.drawing"
          width="800"
          :style="{ aspectRatio: preview.aspectRatio }"
          :alt="`Floor plan (${facts})`"
        />
        <span v-if="labels" class="visually-hidden">{{ labels }}</span>
      </div>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div v-else-if="renderedSrc" class="archlive-svg" :class="{ 'is-stale': stale }">
        <img
          :src="renderedSrc"
          :alt="`Floor plan${facts ? ` (${facts})` : ''}, drawn in the rendered colour scheme`"
        />
      </div>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div v-else-if="svg" class="archlive-svg" :class="{ 'is-stale': stale }" v-html="inlineSvg"></div>
      <div v-else-if="otherSrc" class="archlive-svg is-stale">
        <img :src="otherSrc" :alt="`Floor plan${facts ? ` (${facts})` : ''}, the last drawing that compiled`" />
      </div>
      <div v-else class="archlive-svg is-stale"></div>
      <!-- The first error, while there is one: one line whose height is always kept, so the widget
           never changes height while the reader types. When a previous plan is on screen, say so
           (as the playground's stage notice does). -->
      <p class="archlive-error" :class="{ 'is-shown': stale }" role="status">{{
        stale
          ? `${errorMsg}${shownGood || otherGood ? ". Showing the previous plan." : ""}`
          : ""
      }}</p>
      <!-- Its own row, apart from .archlive-bar, so the bar's layout is what it always was. The row
           is always rendered (the widget itself only appears on mount), so nothing shifts. -->
      <div class="archlive-themerow">
        <label class="archlive-theme">
          <input v-model="rendered" type="checkbox" @change="activate" /> Rendered colours
        </label>
      </div>
      <div class="archlive-bar">
        <span class="archlive-facts">{{ facts ?? "—" }}</span>
        <span class="archlive-actions">
          <a v-if="staticPage" class="archlive-page" :href="staticPage">Plan and source →</a>
          <!-- `plan-open`: a control, not a prose link, so doc-pages.css's prose-link rules leave it be. -->
          <a
            class="archlive-open plan-open"
            :href="editHref"
            target="_blank"
            rel="noopener"
            @pointerenter="refreshHref"
            @focus="refreshHref"
            >Open in Playground ↗</a
          >
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ArchLive — the compile boundary as a widget: a SOURCE-world editor (cool grey,
   plum caret) meeting a SHEET-world preview (drafting-grid paper) across a 2px
   plum seam. Both worlds are light (ADR 0014). Tokens come from the shared brand
   layer (style.css). */

/* The SSR/no-JS fallback wrapper carries the same vertical rhythm as the live
   widget so the swap-on-mount doesn't shift surrounding content. */
.archlive-fallback { margin: 18px 0; }
.archlive {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  gap: 0;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  overflow: hidden;
  margin: 18px 0;
  background: var(--src-bg);
}

/* ── SOURCE world: the cool-grey editor pane ───────────────────────────── */
.archlive-editor {
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* the 2px seam: the compiler, drawn as a plum rule */
  border-right: 2px solid var(--plum);
  background: var(--src-surface);
}
/* Non-scrolling header strip: label never overlaps scrolled code (RM9.354). */
.archlive-tabbar {
  flex: none;
  display: flex;
  align-items: center;
  min-height: 26px;
  padding: 3px 10px 4px;
  background: var(--src-bg);
  border-bottom: 1px solid var(--src-border);
}
.archlive-tab {
  font-family: var(--font-display);
  font-variation-settings: "wdth" 85;
  font-weight: 600;
  font-size: 10px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--plum-deep);
  pointer-events: none;
}
/* ── The two-layer source pane ──────────────────────────────────────────────
   A coloured <pre> underneath, a transparent-text <textarea> on top. The
   TEXTAREA stays in flow so `:rows` still sizes the pane (examples.md asks for
   up to 30); the <pre> is absolutely positioned behind it. The inverse — the
   arrangement most "highlighted textarea" recipes use — would collapse every
   :rows to min-height, because an absolutely-positioned box contributes no
   intrinsic height.

   EVERY metric below that can move a glyph is declared on BOTH boxes. A one-
   pixel divergence in padding, size, leading or wrap behaviour shows up as
   coloured text sliding out from under the caret. */
.archlive-code {
  position: relative;
  flex: 1;
  min-height: 0;
  /* The grabber moves off the textarea onto the WRAPPER, so a drag can never
     leave the two layers at different heights. `resize` needs a non-visible
     overflow to apply. */
  resize: vertical;
  overflow: hidden;
}
.archlive-code > pre,
.archlive-code > textarea {
  display: block;
  width: 100%;
  margin: 0;
  border: 0;
  padding: 12px 14px; /* label is in .archlive-tabbar — no top clearance needed */
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.6;
  letter-spacing: normal;
  font-variant-ligatures: none;
  tab-size: 2;
  /* Identical wrapping, or a soft break lands on a different word in each layer.
     These are the textarea's UA defaults, restated on both so no engine disagrees. */
  white-space: pre-wrap;
  overflow-wrap: break-word;
  word-break: normal;
  background: transparent;
}
.archlive-code:has(> .archlive-plain) {
  display: flex;
  flex-direction: column;
}
.archlive-code > .archlive-plain {
  flex-grow: 1;
  height: calc(var(--rows) * 1.6em + 24px);
  min-height: 220px;
  overflow: auto;
  color: var(--src-fg);
  scrollbar-width: none;
}
/* A fence's highlighted source, laid out as the editor that replaces it lays out its text. VitePress's
   own code-block box (its margin, border, tab and copy button) belongs to a block that stays one. */
.archlive-code > .archlive-plain.is-fence {
  box-sizing: border-box;
  padding: 12px 14px;
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.6;
}
.archlive .is-fence :deep(div[class*="language-"]),
.archlive .is-fence :deep(pre),
.archlive .is-fence :deep(code) {
  display: block;
  width: auto;
  min-width: 0;
  margin: 0;
  border: 0;
  padding: 0;
  overflow: visible;
  background: transparent;
  font: inherit;
  white-space: pre-wrap;
  overflow-wrap: break-word;
  tab-size: 2;
}
.archlive .is-fence :deep(div[class*="language-"] > .lang),
.archlive .is-fence :deep(div[class*="language-"] > .copy) {
  display: none;
}
@media print {
  /* Paper does not scroll. */
  .archlive-code > .archlive-plain.is-fence {
    height: auto;
    overflow: visible;
  }
}
.archlive-code > pre.archlive-hl {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden; /* scrolled from the textarea's @scroll */
  /* Only the textarea owns the scroll position. Loading the token fonts can
     otherwise re-anchor this layer independently after syncScroll(). */
  overflow-anchor: none;
  pointer-events: none;
  color: var(--src-fg); /* the ground colour for anything the tokenizer leaves plain */
}
.archlive-code > textarea {
  position: relative;
  z-index: 1;
  height: 100%;
  min-height: 220px;
  resize: none;
  color: transparent;
  -webkit-text-fill-color: transparent; /* Safari honours this over `color` */
  caret-color: var(--plum-deep);
  outline: none;
  /* No visible scrollbar: one would narrow the textarea's CONTENT box and re-wrap
     its text under a <pre> that has none — the classic overlay misregistration.
     CompileSeam's .code-pre hides its scrollbar for the same reason. The pane is a
     focusable textarea, so wheel and keyboard still scroll it. */
  overflow: auto;
  scrollbar-width: none;
}
.archlive-code > textarea::-webkit-scrollbar { display: none; }
.archlive-code > textarea::selection {
  background: color-mix(in srgb, var(--plum) 22%, transparent);
  -webkit-text-fill-color: transparent; /* stay invisible while selected, so the <pre> shows through */
}
.archlive-code > textarea:focus-visible { box-shadow: inset 0 0 0 1px var(--plum); }

/* ── SHEET world: paper preview pane on a fine drafting grid ────────────── */
.archlive-preview { min-width: 0; display: flex; flex-direction: column; background: var(--paper); }
.archlive-svg {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  overflow: auto;
  background:
    repeating-linear-gradient(0deg, var(--grid-line) 0 1px, transparent 1px 8px),
    repeating-linear-gradient(90deg, var(--grid-line) 0 1px, transparent 1px 8px),
    repeating-linear-gradient(0deg, var(--grid-line) 0 1px, transparent 1px 40px),
    repeating-linear-gradient(90deg, var(--grid-line) 0 1px, transparent 1px 40px);
  background-color: var(--paper);
}
/* the compiled plan floats as a small sheet on the drafting grid */
.archlive-svg :deep(svg),
.archlive-svg > img {
  max-width: 100%;
  height: auto;
  background: #fff;
  border: 1px solid var(--hairline);
  box-shadow: 0 1px 6px rgb(28 36 48 / 12%);
}
.archlive-themerow {
  padding: 5px 12px;
  border-top: 1px solid var(--hairline);
  background: var(--paper-panel);
}
.archlive-theme {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--ink-muted);
  cursor: pointer;
}
/* The last good drawing while the source does not compile: dimmed (M17), after a moment so a
   half-typed statement does not flicker it, whole again at once. */
.archlive-svg :deep(svg),
.archlive-svg > img {
  transition: opacity var(--dur-fast-out) var(--ease-in);
}
.archlive-svg.is-stale :deep(svg),
.archlive-svg.is-stale > img {
  opacity: 0.45;
  transition: opacity var(--dur-base) var(--ease-out) 600ms;
}
/* The first error's line: always exactly one line tall, empty or not (a min-height let the text's
   line box add a pixel), so the widget never changes height while the reader types. */
.archlive-error {
  box-sizing: border-box;
  margin: 0;
  height: 29px;
  padding: 5px 12px;
  border-top: 1px solid var(--hairline);
  background: var(--paper-panel);
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 18px;
  color: var(--redline-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0;
  transition: opacity var(--dur-base-out) var(--ease-in);
}
.archlive-error.is-shown {
  opacity: 1;
  transition: opacity var(--dur-base) var(--ease-out);
}

/* ── micro title block ─────────────────────────────────────────────────── */
/* `flex-wrap`: when the facts and the two links do not fit on one line (the preview is half a
   doc column), the links move to a line of their own, right-aligned, rather than squeezing
   "Plan and source →" to one word a line. */
.archlive-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding: 7px 12px;
  border-top: 1px solid var(--hairline);
  background: var(--paper-panel);
}
.archlive-facts {
  font-family: var(--font-mono);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
}
.archlive-open {
  font-family: var(--font-display);
  font-variation-settings: "wdth" 90;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  padding: 4px 12px;
  border: 1px solid var(--redline);
  border-radius: 3px;
  color: var(--redline-ink);
  background: transparent;
  cursor: pointer;
  white-space: nowrap;
  text-decoration: none;
  transition:
    background-color var(--dur-press) var(--ease-out),
    scale var(--dur-press) var(--ease-out);
}
.archlive-open:active {
  scale: var(--press-scale);
}
.archlive-actions {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}
.archlive-page {
  white-space: nowrap;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 90;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}
/* `.vp-doc a` / `.vp-doc a:hover` (0,1,1 / 0,2,1) set VitePress's link weight, colour and
   underline: the control's own are restated here, at (0,2,0) + the state. */
.archlive .archlive-open,
.archlive .archlive-open:visited {
  font-weight: 600;
  color: var(--redline-ink);
  text-decoration: none;
  /* restated here too: `.vp-doc a`'s own transition (0,1,1) would otherwise make the tint and the
     press snap */
  transition:
    background-color var(--dur-press) var(--ease-out),
    scale var(--dur-press) var(--ease-out);
}
.archlive .archlive-open:hover {
  font-weight: 600;
  text-decoration: none;
  color: var(--redline-ink);
  background: color-mix(in srgb, var(--redline) 12%, transparent);
}
.archlive-open:focus-visible { outline: 2px solid var(--redline); outline-offset: 2px; }

@media (max-width: 720px) {
  /* seam goes horizontal when stacked */
  .archlive { grid-template-columns: 1fr; }
  .archlive-editor { border-right: 0; border-bottom: 2px solid var(--plum); }
}
</style>
