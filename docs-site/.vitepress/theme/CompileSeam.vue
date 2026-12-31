<script setup lang="ts">
// The landing hero: "The Compile Boundary" (ADR 0010 §5), with the plan in the visitor's hands
// (docs/plans/public-surfaces/value-first.md § 3, card RM9.872).
//
// Left, the SOURCE world: what ArchLang is (the h1, the category line and the canonical line), then
// three ways on, and under them the two ways to get a plan now, at equal weight: the ChatGPT app and
// the prompt for a coding agent. Right, across the plum seam, the SHEET world: one small plan, drawn
// by the real compile() from the text shown under it, and two controls that change that text: the
// width of a room, and a door taken out or put back. Every number and message is the compiler's.
//
// SSR & hydration: compile() and describe() are pure and isomorphic, so the server renders the
// plan as written, complete, and the client starts from the same state. The controls are in the HTML,
// disabled until Vue has mounted, so nothing moves when they wake; with scripting off CSS hides them.
// Nothing plays by itself: "See it move" does, once, and under reduced motion it makes the change in
// one step.
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { compile, describe } from "archlang";
import { toBase64Url } from "archlang/share";
import { EXAMPLE_COUNT, HOME } from "./home-data.js";
import { areaText, count } from "./facts-text.js";
import { highlightArch } from "./arch-highlight.js";
import {
  drawnWords,
  FRAME,
  frameDrawing,
  markChanged,
  markRoom,
  markSize,
  planAt,
  WIDTHS,
  writtenPlan,
} from "./home-plan.js";
import { stripHeaderComments } from "./strip-header-comments.js";
// Every door comes from the one doors file every public surface reads (test/site-doors.test.ts).
import { agentPrompt, canonicalLine, headline, doors as NO_INSTALL } from "../../../site-shared/doors.json";
// Who it is for, from the file that holds the five jobs (test/docs-home-copy.test.ts).
import { whoFor } from "../../../site-shared/jobs.json";
import CopyBox from "./components/CopyBox.vue";

// The plan sync-docs.mjs read and checked (HOME_PROOFS.hero), without its leading comment: that is
// for a reader of the file.
const PLAN = HOME.hero;
const PROMPT = agentPrompt.join("\n");
const raw: string = stripHeaderComments(PLAN.source);
const written = writtenPlan(raw);
const STEP = WIDTHS[1]! - WIDTHS[0]!;

const width = ref(written.width);
const door = ref(true);
const mounted = ref(false);

const source = computed(() => planAt(raw, { width: width.value, door: door.value }));
const draw = (text: string) => compile(text, { noCache: true, drawingOnly: true, annotate: true }).svg;
const writtenWords = drawnWords(draw(raw));
// lint()'s own finding, which the build took from the plan without its door at every width, and
// checked that the plan with it has none (sync-docs.mjs): the browser gets the words, not the linter.
const problem = computed(() => (door.value ? undefined : PLAN.finding));
const drawing = computed(() =>
  frameDrawing(markRoom(markChanged(draw(source.value), writtenWords), problem.value?.span)),
);
const code = computed(() => markSize(highlightArch(source.value), source.value, written.width));
const facts = computed(() => describe(source.value));
const roomArea = computed(() => {
  const words = drawnWords(drawing.value);
  return words[words.indexOf(written.room) + 1] ?? "";
});
const verdict = computed(() => problem.value?.message ?? "No problems found.");

/** The link opens the plan as it stands: the build's own link until something changes. */
const playground = computed(() =>
  source.value === raw
    ? PLAN.link
    : `${NO_INSTALL.playground.url}/#src=${toBase64Url(new TextEncoder().encode(source.value))}`,
);

// The result, said once: a drag or the demonstration is many changes, so the live region speaks when
// they have stopped. What changed since it last spoke comes first, then what the plan says now.
const said = ref("");
let sayTimer: ReturnType<typeof setTimeout> | undefined;
let told = { width: width.value, door: door.value };
watch([width, door], () => {
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => {
    const now = { width: width.value, door: door.value };
    const changes = [
      now.door === told.door ? "" : `The bedroom door is ${now.door ? "back" : "out"}.`,
      now.width === told.width ? "" : `${written.room} ${now.width} mm wide, ${roomArea.value}.`,
    ].filter(Boolean);
    told = now;
    if (changes.length > 0) said.value = [...changes, verdict.value].join(" ");
  }, 500);
});

const planEl = ref<HTMLElement | null>(null);
const sizeEl = ref<HTMLInputElement | null>(null);

/** "See it move": the focus goes to the size control, and the room grows (or goes back) before it. */
const DEMO_WIDTH = WIDTHS[WIDTHS.length - 1]!;
let demoTimer: ReturnType<typeof setInterval> | undefined;
const stopDemo = () => clearInterval(demoTimer);
function seeItMove() {
  stopDemo();
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  sizeEl.value?.focus({ preventScroll: true });
  planEl.value?.scrollIntoView({ block: "nearest", behavior: still ? "instant" : "smooth" });
  const to = width.value === DEMO_WIDTH ? written.width : DEMO_WIDTH;
  if (still) {
    width.value = to;
    return;
  }
  const step = () => {
    width.value += Math.sign(to - width.value) * STEP;
    if (width.value === to) stopDemo();
  };
  demoTimer = setInterval(step, 350);
}

function toggleDoor() {
  stopDemo();
  door.value = !door.value;
}

onMounted(() => {
  mounted.value = true;
});
onBeforeUnmount(() => {
  stopDemo();
  clearTimeout(sayTimer);
});
</script>

<template>
  <section class="seam-hero" aria-label="ArchLang: floor plans as code">
    <div class="seam-hero__stage">
      <!-- SOURCE WORLD -->
      <div class="pane pane--source pane--message">
        <div class="src-inner">
          <!-- The headline and the longer line below are doors.json's (ADR 0010). The small line
               between them is written here: it names the category for a crawler, outside the h1
               (test/docs-home-copy.test.ts). -->
          <h1 class="headline">{{ headline }}</h1>
          <p class="category">A declarative language for floor plans.</p>

          <p class="tagline">{{ canonicalLine }}</p>

          <!-- One line on a phone: the plan and its slider stay on the first screen (homepage-links.spec.ts). -->
          <p class="who"><a href="/use-cases">{{ whoFor }}</a></p>

          <p class="actions">
            <!-- vp-raw: VitePress's router takes a click on a link before this handler can, changes the
                 address and jumps; it leaves a link with this class alone. The href is for a reader
                 without JavaScript. -->
            <a class="action action--main vp-raw" href="#hero-plan" @click.exact.prevent="seeItMove">See it move</a>
            <a class="action" href="/start">Ask your AI for one</a>
            <a class="action" href="/javascript">Put it in your product</a>
          </p>

          <!-- What it costs, on the first screen (owner, 2026-12-11): a Product Hunt reader asked for
               pricing up front. The playground needs no account; the ChatGPT and claude.ai hosts do,
               so this never says "no signup" (test/docs-home-copy.test.ts). -->
          <p class="free">Free and open source (MIT). No account needed for the playground.</p>
        </div>
      </div>

      <!-- THE SEAM -->
      <div class="seam" aria-hidden="true"></div>

      <!-- SHEET WORLD: the plan, its two controls, what the compiler says, and its text -->
      <div class="pane pane--sheet">
        <div class="sheet">
          <!-- What "See it move" brings into view: the drawing, the controls and the message. -->
          <div id="hero-plan" ref="planEl" class="sheet__live">
          <div class="sheet__title">
            <span>{{ facts.plan }}</span
            ><span>{{ count(facts.totals.rooms, "room") }}</span
            ><span>{{ areaText(facts.totals.net_floor_area_m2, facts.totals.floor_area_m2) }}</span>
          </div>
          <!-- eslint-disable vue/no-v-html -->
          <div
            class="sheet__svg"
            role="img"
            :aria-label="`The floor plan drawn from the text: ${written.room} ${width} mm wide, ${roomArea}, beside a bedroom ${door ? 'with a door between them' : 'with no door'}.`"
            :style="{ aspectRatio: `${FRAME.width} / ${FRAME.height}` }"
            v-html="drawing"
          ></div>

          <div class="controls" role="group" aria-label="Change the plan">
            <label class="size">
              <span class="size__label"
                >{{ written.room }} width <strong>{{ width }} mm</strong></span
              >
              <input
                ref="sizeEl"
                v-model.number="width"
                class="size__input"
                type="range"
                :min="WIDTHS[0]"
                :max="DEMO_WIDTH"
                :step="STEP"
                :aria-label="`${written.room} width`"
                :aria-valuetext="`${width} mm`"
                :disabled="!mounted"
                @pointerdown="stopDemo"
                @keydown="stopDemo"
                @input="stopDemo"
              />
            </label>
            <button type="button" class="door-toggle" :disabled="!mounted" @click="toggleDoor">
              <!-- Both labels share one cell, so the button keeps its size; one of them shows. -->
              <span :class="{ off: !door }">Take out the bedroom door</span>
              <span :class="{ off: door }">Put the bedroom door back</span>
            </button>
          </div>

          <p class="verdict" :class="{ 'verdict--problem': problem }">
            <span v-if="problem" class="verdict__who">ArchLang says</span>
            <span class="verdict__text">{{ verdict }}</span>
          </p>
          <p class="visually-hidden" aria-live="polite">{{ said }}</p>
          </div>

          <pre class="code" :aria-label="`The plan's text, ${PLAN.id}.arch`" tabindex="0"><code v-html="code"></code></pre>
          <!-- eslint-enable vue/no-v-html -->
          <a
            class="sheet__open plan-open"
            :href="playground"
            :aria-label="`Open in Playground: ${facts.plan} (${PLAN.id}.arch)`"
            target="_blank"
            rel="noopener"
            >Open in Playground&nbsp;↗</a
          >
        </div>
      </div>

      <!-- SOURCE WORLD again: the two ways to get a plan now, at equal weight (PS-D2, docs home). -->
      <div class="pane pane--source pane--doors">
        <div class="src-inner">
          <div class="primaries">
            <a class="primary primary--chatgpt" :href="NO_INSTALL.chatgpt.url" target="_blank" rel="noopener">
              <span class="primary__title">Use it in ChatGPT</span>
              <span class="primary__sub">{{ NO_INSTALL.chatgpt.label }} · {{ NO_INSTALL.chatgpt.note }}</span>
              <span class="primary__go">Open&nbsp;↗</span>
            </a>
            <div class="primary primary--prompt">
              <span class="primary__title">Copy the prompt for your agent</span>
              <CopyBox :text="PROMPT" label="the prompt for your agent" clip />
            </div>
          </div>

          <p class="hero-links">
            <a :href="NO_INSTALL.playground.url" target="_blank" rel="noopener">Or open a plan in the playground&nbsp;↗</a>
            <a href="#ways-in">claude.ai, VS Code and the rest&nbsp;↓</a>
          </p>

          <!-- D4: N is the number of example plans this build compiled into the site: the rows of
               EXAMPLE_ROWS, which the playground's menu counts too; a theme variant is not a plan
               (card SR4c). -->
          <p class="proof">
            {{ EXAMPLE_COUNT }} example plans, every one compiled and checked in CI · SVG · PDF · DXF · PNG ·
            MIT
          </p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Full-bleed: .VPHome is already full-width, so the hero spans edge to edge below the nav. */
.seam-hero {
  color: var(--src-fg);
  --seam-w: 3px;
}
.seam-hero__stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--seam-w) minmax(0, 1fr);
  grid-template-rows: auto 1fr;
  grid-template-areas: "message seam sheet" "doors seam sheet";
}

/* ── Panes ──────────────────────────────────────────────────────────────── */
.pane {
  min-width: 0;
  display: flex;
}
.pane--source {
  background: var(--src-bg);
  align-items: flex-start;
  justify-content: flex-end;
}
.pane--message {
  grid-area: message;
  padding: clamp(24px, 3vw, 44px) clamp(24px, 4vw, 60px) 0;
}
.pane--doors {
  grid-area: doors;
  padding: 0 clamp(24px, 4vw, 60px) clamp(24px, 3vw, 44px);
}
.pane--sheet {
  grid-area: sheet;
  background: var(--paper);
  /* two-tier drafting grid: 8px minor, 40px major */
  background-image:
    repeating-linear-gradient(to right, var(--grid-line) 0 1px, transparent 1px 8px),
    repeating-linear-gradient(to bottom, var(--grid-line) 0 1px, transparent 1px 8px),
    repeating-linear-gradient(to right, var(--grid-line) 0 1px, transparent 1px 40px),
    repeating-linear-gradient(to bottom, var(--grid-line) 0 1px, transparent 1px 40px);
  padding: clamp(24px, 3vw, 44px) clamp(24px, 4vw, 60px);
  align-items: center;
  justify-content: flex-start;
}
.src-inner {
  width: 100%;
  max-width: 560px;
}

/* ── Headline ────────────────────────────────────────────────────────────── */
.headline {
  margin: 0;
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 112;
  font-weight: 640;
  letter-spacing: -0.02em;
  line-height: 1.05;
  font-size: clamp(2.1rem, 3.6vw, 2.9rem);
  /* The three lines the site's font sets it in, kept while a narrower fallback font shows, so nothing
     under it moves when the font arrives. */
  min-height: 3.15em;
  color: var(--src-fg);
}
.category {
  margin: 10px 0 0;
  font-size: 0.95rem;
  line-height: 1.4;
  color: var(--src-muted);
}
.tagline {
  margin: 16px 0 0;
  max-width: 32rem;
  font-family: var(--font-body);
  font-size: 1.08rem;
  line-height: 1.55;
  color: var(--src-fg);
}
.who {
  margin: 10px 0 0;
  max-width: 32rem;
  font-size: 0.95rem;
  line-height: 1.5;
  color: var(--src-fg);
}
.who a {
  font-weight: 600;
  color: var(--plum-deep);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.who a:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}

.free {
  margin: 10px 0 0;
  font-family: var(--font-body);
  font-size: 0.95rem;
  font-weight: 600;
  line-height: 1.5;
  color: var(--src-fg);
}

/* ── The three ways on: one filled, two outlined ─────────────────────────── */
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 10px;
  margin: 20px 0 0;
}
.action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 6px 16px;
  border: 1px solid var(--src-rule);
  border-radius: 3px;
  background: var(--src-surface);
  font-family: var(--font-body);
  font-size: 0.95rem;
  font-weight: 600;
  line-height: 1.3;
  text-decoration: none;
  color: var(--src-fg);
  transition:
    border-color var(--dur-press) var(--ease-out),
    background-color var(--dur-press) var(--ease-out);
}
.action:hover {
  border-color: var(--redline);
}
.action--main {
  border-color: var(--redline-ink);
  background: var(--redline-ink); /* white on it is 6.5:1 */
  color: #fff;
}
.action--main:hover {
  background: var(--redline);
}
.action:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}

/* ── The two primaries: one grid, two equal columns, the same box for each ───── */
.primaries {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 20px;
}
.primary {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid var(--src-rule);
  border-radius: 4px;
  background: var(--src-surface);
  color: var(--src-fg);
  text-decoration: none;
}
.primary__title {
  font-family: var(--font-body);
  font-size: 1rem;
  font-weight: 650;
  line-height: 1.3;
}
.primary__sub {
  font-size: 13px;
  color: var(--src-muted);
}
.primary--chatgpt {
  transition: border-color var(--dur-press) var(--ease-out);
}
.primary--chatgpt:hover {
  border-color: var(--redline);
}
.primary--chatgpt:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
/* Each card's one action is drawn the same way: the redline control (attention only). */
.primary__go,
.primary--prompt :deep(.copybox__btn) {
  align-self: flex-start;
  padding: 5px 12px;
  border: 0;
  border-radius: 3px;
  background: var(--redline-ink); /* white on it is 6.5:1 */
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  color: #fff;
}
.primary__go {
  margin-top: auto;
}
.primary--chatgpt:hover .primary__go,
.primary--prompt :deep(.copybox__btn:hover) {
  background: var(--redline);
  color: #fff;
}
.primary--prompt :deep(.copybox) {
  margin: 0;
  padding: 6px 6px 6px 8px;
}
.primary--prompt :deep(.copybox__text) {
  font-size: 11px;
}
@media (max-width: 1100px) {
  .primaries {
    grid-template-columns: 1fr;
  }
}

.hero-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 14px 0 0;
  font-size: 14px;
}
.hero-links a {
  color: var(--plum-deep);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.proof {
  margin: 14px 0 0;
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--src-muted);
}

/* ── The seam ────────────────────────────────────────────────────────────── */
.seam {
  grid-area: seam;
  position: relative;
  background: var(--plum);
}
.seam::after {
  /* redline tick row on the PAPER side */
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: var(--seam-w);
  width: 6px;
  background: repeating-linear-gradient(to bottom, var(--redline) 0 2px, transparent 2px 13px);
  opacity: 0.85;
}

/* ── The plan: its drawing, its controls, what the compiler says, its text ── */
.sheet {
  width: 100%;
  max-width: 520px;
  background: var(--paper-panel);
  border: 1px solid var(--hairline);
  box-shadow: 0 1px 0 var(--hairline), 0 18px 40px -24px rgb(28 36 48 / 35%);
}
.sheet__live {
  position: relative;
  scroll-margin-block: calc(var(--vp-nav-height, 64px) + 8px) 8px;
}
.sheet__title {
  display: flex;
  gap: 14px;
  /* One line in any font and at any area, so the drawing under it never moves. */
  overflow: hidden;
  white-space: nowrap;
  padding: 7px 14px;
  border-bottom: 1px solid var(--hairline);
  font-family: var(--font-display);
  font-variation-settings: "wdth" 86;
  font-weight: 600;
  font-size: 10.5px;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
  color: var(--ink-muted);
}
.sheet__title span:first-child {
  color: var(--ink);
}
.sheet__svg {
  width: 100%;
  overflow: hidden;
}
.sheet__svg :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
/* What a control changed, marked the same way in the drawing and in the text. The marks are the
   site's: a style on the compiler's own words and shapes. */
.sheet__svg :deep(.is-changed) {
  fill: var(--plum-deep);
  font-weight: 700;
}
.sheet__svg :deep(.is-flagged) {
  fill: color-mix(in srgb, var(--redline) 18%, var(--paper-panel));
}
.controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: 8px 16px;
  padding: 10px 14px;
  border-top: 1px solid var(--hairline);
}
/* With no script the controls could do nothing, so they are not shown; the plan and its text are. */
@media (scripting: none) {
  .controls {
    display: none;
  }
}
.size {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.size__label {
  font-size: 13.5px;
  line-height: 1.4;
  color: var(--ink);
}
.size__label strong {
  font-family: var(--font-mono);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.size__input {
  width: 100%;
  height: 24px;
  margin: 0;
  accent-color: var(--redline-ink);
  cursor: pointer;
}
.size__input:focus,
.size__input:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.door-toggle span {
  grid-area: 1 / 1;
}
.door-toggle .off {
  visibility: hidden;
}
.door-toggle {
  display: grid;
  place-items: center;
  min-height: 44px;
  padding: 6px 12px;
  border: 1px solid var(--src-rule);
  border-radius: 3px;
  background: var(--paper-panel);
  font-family: var(--font-body);
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  cursor: pointer;
  transition: border-color var(--dur-press) var(--ease-out);
}
.door-toggle:hover:not(:disabled) {
  border-color: var(--redline);
}
.door-toggle:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
/* Two lines are kept for the message, so nothing under it moves when it comes and goes. */
.verdict {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: baseline;
  gap: 10px;
  box-sizing: border-box;
  min-height: calc(2 * 1.4 * 14px + 17px);
  margin: 0;
  padding: 8px 14px;
  border-top: 1px solid var(--hairline);
  font-size: 14px;
  line-height: 1.4;
  color: var(--ink);
}
.verdict--problem {
  background: color-mix(in srgb, var(--redline) 8%, var(--paper-panel));
}
.verdict--problem .verdict__text {
  font-weight: 600;
  color: var(--redline-ink);
}
.verdict__who {
  font-size: 12.5px;
  color: var(--ink-muted);
}
.code {
  margin: 0;
  padding: 10px 14px;
  overflow-x: auto;
  border-top: 1px solid var(--src-border);
  background: var(--src-surface);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.5;
  color: var(--src-fg);
}
/* The text's own line height is the only one: a keyword, a comment or a marked number is in another
   face (or, while that face loads, in a fallback), and would make its line a pixel taller. */
.code code {
  display: block;
  padding: 0;
  font: inherit;
}
.code :deep(span) {
  line-height: 0;
}
.code:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: -2px;
}
.code :deep(.knob) {
  border-bottom: 1px dashed currentcolor;
}
.code :deep(.knob.is-changed) {
  border-bottom-style: solid;
  background: color-mix(in srgb, var(--plum) 18%, transparent);
  font-weight: 700;
  color: var(--plum-deep);
}
/* The one comment in the text shown is the door taken out. */
.code :deep(.ahl-comment) {
  background: color-mix(in srgb, var(--redline) 12%, transparent);
}
.sheet__open {
  display: block;
  padding: 7px 14px;
  border-top: 1px solid var(--hairline);
  font-family: var(--font-display);
  font-variation-settings: "wdth" 86;
  font-weight: 600;
  font-size: 10.5px;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  text-align: center;
  text-decoration: none;
  color: var(--redline-ink);
}
.sheet__open:hover {
  background: color-mix(in srgb, var(--redline) 7%, transparent);
}
.sheet__open:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: -2px;
}

/* ── Mobile: the message, the plan, then the doors; the seam goes horizontal ── */
@media (max-width: 767px) {
  /* Room for the audience line: the slider still ends on a 390x844 first screen. */
  .who {
    margin-top: 6px;
  }
  .actions {
    margin-top: 14px;
  }
  .seam-hero__stage {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto var(--seam-w) auto auto;
    grid-template-areas: "message" "seam" "sheet" "doors";
  }
  .pane--source,
  .pane--sheet {
    justify-content: center;
  }
  .pane--message {
    padding: 18px 16px;
  }
  .pane--sheet {
    padding: 18px 16px 24px;
  }
  .pane--doors {
    padding: 4px 16px 28px;
  }
  .headline {
    font-size: 1.75rem;
    min-height: 0;
  }
  .category {
    margin-top: 8px;
  }
  .tagline {
    margin-top: 10px;
    font-size: 1rem;
    line-height: 1.45;
  }
  .actions {
    margin-top: 14px;
  }
  .action--main {
    flex-basis: 100%;
  }
  .action {
    flex: 1 1 auto;
    padding-inline: 10px;
  }
  .free {
    font-size: 0.85rem;
  }
  .code {
    font-size: 10.5px;
  }
  .primaries {
    margin-top: 16px;
    gap: 10px;
  }
  .seam::after {
    top: var(--seam-w);
    bottom: auto;
    left: 0;
    right: 0;
    width: auto;
    height: 6px;
    background: repeating-linear-gradient(to right, var(--redline) 0 2px, transparent 2px 13px);
  }
}

/* The headline takes three lines from here down, as on a wide screen. */
@media (max-width: 400px) {
  .headline {
    min-height: 3.15em;
  }
}

/* A very narrow phone, or two narrow columns: the message needs a third line. */
@media (max-width: 379px), (min-width: 768px) and (max-width: 959px) {
  .verdict {
    min-height: calc(3 * 1.4 * 14px + 17px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .action,
  .door-toggle,
  .primary--chatgpt {
    transition: none;
  }
}
</style>
