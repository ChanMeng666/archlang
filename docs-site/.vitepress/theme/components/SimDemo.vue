<script setup lang="ts">
// A simulated demo (card RM9.244): a chat with an AI assistant that calls an ArchLang tool, a code
// editor that underlines a mistake and fixes it, the command-line tool at work, or the still from a
// picture to a plan. Drawn here in plain markup and styles, labelled "Demo": a simulation, not a
// recording, and no named product's window. Everything a tool prints in it comes from the generated
// demos-data.js, which sync-docs.mjs writes from docs-site/demos.mjs by running the real thing.
//
// The server's HTML is the last frame, the whole result, so a reader without scripts, or one who asks
// for reduced motion, sees all of it at once. Otherwise the demo plays once, step by step, when it
// first comes into view, and the Replay button plays it again. Every step is always in the page and
// keeps its place (a later step is see-through, not removed), so nothing moves when it starts, and a
// screen reader can read the whole result at any time.
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { DEMOS_PAGE } from "../demos-data.js";

const props = defineProps<{ which: string }>();

type Picture = { src: string; width: number; height: number; alt: string };
type Turn = { step: number; who: string; text?: string; tool?: string; call?: string; answer?: string; picture?: Picture };
type Run = { step: number; outputStep: number; command: string; output: string };
type Demo = {
  key: string;
  label: string;
  kind: string;
  note: string;
  steps: number;
  stepMs: number;
  turns?: Turn[];
  file?: string;
  lines?: string[];
  mark?: { line: number; col: number; start: number; end: number; typed: string };
  problem?: { severity: string; code: string; message: string };
  fix?: { title: string };
  at?: { problem: number; offer: number; fixed: number };
  outside?: { note: string; how: string; command: string; rest: string };
  runs?: Run[];
  drawingStep?: number;
  picture?: Picture;
  start?: Picture;
  between?: string;
  captions?: { start: string; end: string };
  end?: Picture;
};

const d = computed(() => (DEMOS_PAGE.demos as Record<string, Demo>)[props.which]!);
/** The step on screen: the last one until the demo plays. */
const step = ref(d.value.steps - 1);
const playing = ref(false);
/** Whether scripts run here: without them the Replay button does nothing, so it is not shown. */
const live = ref(false);
const root = ref<HTMLElement | null>(null);
let timers: number[] = [];
let seen: IntersectionObserver | undefined;

/** The class of a part that appears at step `at`: hidden, in its place, until then. */
const later = (at: number) => (step.value < at ? "sim__later" : "");

function stop(): void {
  for (const t of timers) window.clearTimeout(t);
  timers = [];
  playing.value = false;
}

function play(): void {
  stop();
  const { steps, stepMs } = d.value;
  if (steps < 2) return;
  step.value = 0;
  playing.value = true;
  for (let i = 1; i < steps; i++)
    timers.push(
      window.setTimeout(() => {
        step.value = i;
        if (i === steps - 1) playing.value = false;
      }, i * stepMs),
    );
}

/** The Replay button: plays again, unless the demo is playing now (the button is then aria-disabled). */
function replay(): void {
  if (playing.value) return;
  play();
}

onMounted(() => {
  live.value = true;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (still || d.value.steps < 2 || !("IntersectionObserver" in window) || !root.value) return;
  seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen?.disconnect();
      play();
    },
    // Once its top edge is a quarter of the way up the screen: a tall demo never shows a third of
    // itself in a short window, so a share of the demo would never be reached.
    { rootMargin: "0px 0px -25% 0px" },
  );
  seen.observe(root.value);
});
onBeforeUnmount(() => {
  stop();
  seen?.disconnect();
});

/** The editor's steps: the problem listed, the quick fix offered, then applied. */
const PROBLEM_AT = computed(() => d.value.at?.problem ?? 0);
const OFFER_AT = computed(() => d.value.at?.offer ?? 0);
const FIXED_AT = computed(() => d.value.at?.fixed ?? 0);
/** The editor's line as it reads at this step: the typed mistake underlined, then the fixed text. */
const markParts = computed(() => {
  const m = d.value.mark!;
  return { before: m.typed.slice(0, m.start), bad: m.typed.slice(m.start, m.end), after: m.typed.slice(m.end) };
});
/** The file the command line's opening command wrote (its `-o`). */
const written = computed(() => {
  const words = d.value.runs?.[0]?.command.split(" ") ?? [];
  return words[words.indexOf("-o") + 1] ?? "";
});
</script>

<template>
  <section ref="root" class="sim" :class="`sim--${d.kind}`" :aria-label="`Demo: ${d.label.toLowerCase()}`">
    <div class="sim__bar">
      <span class="sim__tag">Demo</span>
      <span class="sim__title">{{ d.label }}</span>
      <!-- aria-disabled, not disabled: a disabled button drops the keyboard focus that pressed it. -->
      <button
        v-if="d.steps > 1"
        type="button"
        class="sim__replay"
        :class="{ 'sim__replay--idle': !live }"
        :aria-disabled="playing ? 'true' : 'false'"
        @click="replay"
      >
        Replay<span class="sim__vh"> the demo: {{ d.label.toLowerCase() }}</span>
      </button>
    </div>

    <ol v-if="d.kind === 'chat'" class="sim__chat">
      <li v-for="t in d.turns" :key="t.step" class="sim__turn" :class="[`sim__turn--${t.who}`, later(t.step)]">
        <template v-if="t.who === 'tool'">
          <p class="sim__who">The assistant uses the ArchLang tool <code>{{ t.tool }}</code></p>
          <pre class="sim__json"><code><span class="sim__arrow" aria-hidden="true">→</span><span class="sim__vh">It sends:</span> {{ t.call }}
<span class="sim__arrow" aria-hidden="true">←</span><span class="sim__vh">It gets back:</span> {{ t.answer }}</code></pre>
          <img
            v-if="t.picture"
            class="sim__img sim__img--chat"
            :src="t.picture.src"
            :alt="t.picture.alt"
            :width="t.picture.width"
            :height="t.picture.height"
            loading="lazy"
            decoding="async"
          />
        </template>
        <template v-else>
          <p class="sim__who">{{ t.who === "person" ? "You" : "Assistant" }}</p>
          <p class="sim__say">{{ t.text }}</p>
        </template>
      </li>
    </ol>

    <div v-else-if="d.kind === 'editor'" class="sim__split">
      <div class="sim__editor">
        <p class="sim__file"><code>{{ d.file }}</code></p>
        <ol class="sim__code" :aria-label="`The text of ${d.file}`">
          <li v-for="(l, i) in d.lines" :key="i" :class="{ sim__fixed: i + 1 === d.mark!.line && step >= FIXED_AT }">
            <!-- Until the fix the eye sees the mistake; a screen reader reads the fixed line at every step,
                 so it agrees with the problem list below, which it also reads whole. -->
            <template v-if="i + 1 === d.mark!.line && step < FIXED_AT"
              ><code aria-hidden="true"
                >{{ markParts.before }}<span class="sim__squiggle">{{ markParts.bad }}</span>{{ markParts.after }}</code
              ><code class="sim__vh">{{ l }}</code></template
            ><code v-else>{{ l || " " }}</code>
          </li>
        </ol>
        <ol class="sim__problems" aria-label="Problems">
          <li :class="later(PROBLEM_AT)">
            <span class="sim__sev" aria-hidden="true">×</span>
            <span
              ><code class="sim__code-id">{{ d.problem!.code }}</code> line {{ d.mark!.line }}, column {{ d.mark!.col }}
              <span class="sim__done" :class="later(FIXED_AT)">fixed</span></span
            >
            <pre class="sim__msg"><code>{{ d.problem!.message }}</code></pre>
          </li>
          <li :class="later(OFFER_AT)">
            <span class="sim__sev sim__sev--fix" aria-hidden="true">✎</span>
            <span>Quick fix: <code>{{ d.fix!.title }}</code></span>
          </li>
          <li :class="later(FIXED_AT)">
            <span class="sim__sev sim__sev--ok" aria-hidden="true">✓</span>
            <span>No problems</span>
          </li>
        </ol>
      </div>
      <!-- Outside the editor window, and the same at every step: the extension does not draw a .arch file, so the
           drawing does not answer the fix; its caption says where a drawing really comes from. -->
      <figure class="sim__view sim__outside">
        <p class="sim__outside-tag">{{ d.outside!.note }}</p>
        <img
          class="sim__img"
          :src="d.picture!.src"
          :alt="d.picture!.alt"
          :width="d.picture!.width"
          :height="d.picture!.height"
          loading="lazy"
          decoding="async"
        />
        <figcaption>
          {{ d.outside!.how }} <code>{{ d.outside!.command }}</code>{{ d.outside!.rest }}
        </figcaption>
      </figure>
    </div>

    <div v-else-if="d.kind === 'cli'" class="sim__split">
      <div class="sim__term">
        <template v-for="r in d.runs" :key="r.step">
          <p class="sim__cmd" :class="later(r.step)"><span aria-hidden="true">$ </span><code>{{ r.command }}</code></p>
          <pre
            class="sim__out"
            :class="later(r.outputStep)"
            :tabindex="step < r.outputStep ? -1 : 0"
            role="region"
            :aria-label="`What ${r.command} prints`"
          ><code>{{ r.output }}</code></pre>
        </template>
      </div>
      <figure class="sim__view" :class="later(d.drawingStep!)">
        <img
          class="sim__img"
          :src="d.picture!.src"
          :alt="d.picture!.alt"
          :width="d.picture!.width"
          :height="d.picture!.height"
          loading="lazy"
          decoding="async"
        />
        <figcaption><code>{{ written }}</code>, the file the command wrote</figcaption>
      </figure>
    </div>

    <div v-else class="sim__still">
      <figure class="sim__view">
        <img
          class="sim__img"
          :src="d.start!.src"
          :alt="d.start!.alt"
          :width="d.start!.width"
          :height="d.start!.height"
          loading="lazy"
          decoding="async"
        />
        <figcaption>{{ d.captions!.start }}</figcaption>
      </figure>
      <p class="sim__between"><span class="sim__to" aria-hidden="true">→</span>{{ d.between }}</p>
      <figure class="sim__view">
        <img
          class="sim__img"
          :src="d.end!.src"
          :alt="d.end!.alt"
          :width="d.end!.width"
          :height="d.end!.height"
          loading="lazy"
          decoding="async"
        />
        <figcaption>{{ d.captions!.end }}</figcaption>
      </figure>
    </div>

    <p class="sim__note">{{ d.note }}</p>
  </section>
</template>

<style scoped>
.sim {
  margin: 20px 0 28px;
  border: 1px solid var(--hairline);
  border-radius: 6px;
  background: var(--paper-panel);
  color: var(--ink);
  font-size: 0.9rem;
  line-height: 1.5;
  overflow: hidden;
}
.sim__bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--hairline);
  background: var(--paper);
}
.sim__tag {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--plum-deep);
  color: var(--paper-panel);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.sim__title {
  flex: 1;
  min-width: 0;
  font-weight: 600;
}
.sim__replay {
  padding: 4px 12px;
  border: 1px solid var(--src-rule);
  border-radius: 4px;
  background: var(--paper-panel);
  color: var(--ink);
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;
}
.sim__replay:hover {
  border-color: var(--plum-deep);
  color: var(--ink);
}
.sim__replay:focus-visible {
  outline: 2px solid var(--plum-deep);
  outline-offset: 2px;
}
.sim__replay[aria-disabled="true"] {
  cursor: default;
  color: var(--ink-muted);
}
.sim__vh {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
/* A step not reached yet: see-through in its place, so nothing below it moves when it appears. Not
   `visibility: hidden`, which would take it from a screen reader while the demo plays. */
.sim__later {
  opacity: 0;
  pointer-events: none;
}
/* No scripts (yet): the button keeps its place and is not offered. */
.sim__replay--idle {
  visibility: hidden;
}
.sim__turn,
.sim__cmd,
.sim__out,
.sim__problems li,
.sim__view,
.sim__img {
  transition: opacity var(--dur-slow) var(--ease-out);
}
@media (prefers-reduced-motion: reduce) {
  .sim * {
    transition: none !important;
  }
}
.sim code {
  font-family: var(--font-mono);
  font-size: 0.85em;
}
/* Text in the editor, the terminal and the tool calls is the window's own, not an inline code chip:
   the page's chip (background, border, padding) is taken off there. */
.sim__code code,
.sim__cmd code,
.sim__json code,
.sim__msg code,
.sim__out code {
  padding: 0;
  border: 0;
  border-radius: 0;
  background: none;
  color: inherit;
}
.sim__note {
  margin: 0;
  padding: 8px 12px 10px;
  border-top: 1px solid var(--hairline);
  font-size: 0.8rem;
  color: var(--ink-muted);
}

/* The chat. */
.sim__chat {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 14px 12px;
  list-style: none;
}
.sim__turn {
  max-width: min(100%, 560px);
  margin: 0;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--paper);
}
.sim__turn--person {
  align-self: flex-end;
  background: color-mix(in srgb, var(--plum) 12%, var(--paper-panel));
}
.sim__turn--tool {
  max-width: 100%;
  border: 1px dashed var(--src-rule);
  background: var(--src-surface);
}
.sim__who {
  margin: 0 0 2px;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--ink-muted);
}
.sim__say {
  margin: 0;
}
.sim__json,
.sim__msg,
.sim__out {
  margin: 4px 0 0;
  padding: 6px 8px;
  border-radius: 3px;
  background: var(--src-surface);
  color: var(--src-fg);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.sim__arrow {
  color: var(--plum-deep);
  font-weight: 700;
}
.sim__img {
  display: block;
  width: 100%;
  height: auto;
  background: var(--paper-panel);
}
.sim__img--chat {
  max-width: 260px;
  margin-top: 8px;
  border: 1px solid var(--hairline);
}

/* The editor and the command line: the text beside the drawing, stacked on a phone. */
.sim__split {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 12px;
}
@media (min-width: 720px) {
  .sim__split {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    align-items: start;
  }
}
.sim__editor,
.sim__term {
  min-width: 0;
  border: 1px solid var(--src-rule);
  border-radius: 4px;
  background: var(--src-surface);
  color: var(--src-fg);
}
.sim__file {
  margin: 0;
  padding: 4px 10px;
  border-bottom: 1px solid var(--src-border);
  background: var(--src-bg);
  font-size: 0.8rem;
}
.sim__code {
  margin: 0;
  padding: 6px 0;
  list-style: none;
  counter-reset: line;
  font-size: 0.75rem;
  line-height: 1.5;
}
.sim__code li {
  display: grid;
  grid-template-columns: 2.6em minmax(0, 1fr);
  margin: 0;
  padding: 0 8px 0 0;
  counter-increment: line;
}
.sim__code li::before {
  content: counter(line);
  padding-right: 8px;
  text-align: right;
  color: var(--src-muted);
  font-family: var(--font-mono);
  font-size: 0.85em;
}
.sim__code code {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 1em;
}
.sim__squiggle {
  text-decoration: underline wavy var(--redline);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 3px;
}
.sim__fixed {
  background: color-mix(in srgb, var(--ok) 12%, transparent);
}
.sim__problems {
  margin: 0;
  padding: 8px 10px;
  border-top: 1px solid var(--src-border);
  list-style: none;
  font-size: 0.8rem;
}
.sim__problems li {
  display: grid;
  grid-template-columns: 1.4em minmax(0, 1fr);
  gap: 0 4px;
  margin: 0 0 4px;
}
.sim__problems .sim__msg {
  grid-column: 2;
}
.sim__sev {
  color: var(--redline-ink);
  font-weight: 700;
}
.sim__sev--fix {
  color: var(--plum-deep);
}
.sim__sev--ok {
  color: var(--ok);
}
.sim__done {
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ok) 15%, transparent);
  font-size: 0.75rem;
}
.sim__view {
  margin: 0;
  min-width: 0;
}
.sim__view figcaption {
  margin-top: 6px;
  font-size: 0.8rem;
  color: var(--ink-muted);
  text-align: center;
}
/* The editor's drawing sits apart from the editor window, on the page's own paper, and says so. */
.sim__outside {
  padding: 10px;
  border: 1px dashed var(--src-rule);
  border-radius: 4px;
  background: var(--paper);
}
.sim__outside-tag {
  margin: 0 0 8px;
  font-size: 0.8rem;
  line-height: 1.4;
  font-weight: 700;
  color: var(--ink);
}
.sim__outside figcaption {
  text-align: left;
}
.sim__term {
  padding: 8px 10px;
  font-size: 0.75rem;
}
.sim__cmd {
  margin: 6px 0 0;
  line-height: 1.5;
  font-family: var(--font-mono);
  color: var(--src-fg);
}
.sim__cmd code {
  font-size: 1em;
  font-weight: 600;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.sim__out {
  max-height: 14em;
  overflow: auto;
  border: 1px solid var(--src-border);
}
.sim__out:focus-visible {
  outline: 2px solid var(--plum-deep);
  outline-offset: 1px;
}

/* From a picture: the sketch, what happens in between, the plan. */
.sim__still {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 12px;
  align-items: center;
}
@media (min-width: 720px) {
  .sim__still {
    grid-template-columns: minmax(0, 1fr) minmax(0, 0.8fr) minmax(0, 1fr);
  }
}
.sim__between {
  display: flex;
  gap: 8px;
  align-items: baseline;
  margin: 0;
  font-size: 0.95rem;
}
.sim__to {
  color: var(--plum-deep);
  font-size: 1.3rem;
  font-weight: 700;
}
</style>
