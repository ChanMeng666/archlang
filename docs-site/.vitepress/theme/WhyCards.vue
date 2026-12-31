<script setup lang="ts">
// Why it exists: doors.json's one line on why it was made, then the three PS-D1 cards, word for word (test/docs-home-copy.test.ts pins them). Each card
// shows its title and a small demo a reader can work without reading (RM-D312, RM-D314); the card's
// sentence and its proof sit one layer down, in a fold on the same page. Every drawing, figure and
// message is HOME, which sync-docs.mjs makes from HOME_PROOFS on every build, all on the showcase
// set (examples/showcase/, card SR4): the plan at five values of one `let` with describe()'s
// reading of one room, an impact() of one changed number, and a lint() of a bedroom with its window
// taken out (the highlight on the flagged room is added by the site). No figure is typed here.
// Every picture is the plan's drawing alone (`drawingOnly`, card SR4c); each set of pictures is
// framed on one window, so they are at one scale. No demo compiles in the browser.
import { onBeforeUnmount, onMounted, ref } from "vue";
import { areaText } from "./facts-text.js";
import { HOME } from "./home-data.js";
import { whyLine } from "../../../site-shared/doors.json";

/** The cards. `body` marks code with backticks; site-markdown.mjs reads this table. */
const WHY = [
  {
    key: "exact",
    title: "Exact.",
    body: "Areas and reachability are computed, not estimated; the same text gives the same drawing, byte for byte.",
  },
  {
    key: "change",
    title: "Change one line, see what moved.",
    body: "Edit a number and only what depends on it moves; `impact --lock` proves the rest didn't.",
  },
  {
    key: "check",
    title: "It checks itself.",
    body: "An unreachable room or an opening off its wall comes back as a message with a code and a fix your AI can apply; checks other than reachability and area are advisory.",
  },
] as const;

/**
 * What the language itself gives, as positive properties only: no contrast with any other format
 * or output (positioning B1). `text` marks code with backticks; site-markdown.mjs reads it.
 */
const LANGUAGE = {
  heading: "What writing it as a language gives you",
  text: "Rooms, walls, doors and windows have names, so the compiler can measure each room and check how the rooms connect. Some mistakes — an unreachable room, an opening off its wall — come back as a message with a code that points at the exact place in the text, often with a fix your AI can apply; other checks are advisory. The same text gives the same bytes every time, and `impact` shows which parts of the drawing a change moved.",
} as const;

/** The pages behind "It checks itself": what describe and lint report, and every error code. */
const CHECKS = [
  { href: "/analysis", label: "The checks →" },
  { href: "/errors", label: "Error codes →" },
] as const;

/** The fold's label on each card: where the card's sentence and its proof are. */
const MORE = "How it is proven";

/** `a `b` c` → text and code runs, so the template never needs v-html. */
const runs = (s: string) => s.split("`").map((text, i) => ({ text, code: i % 2 === 1 }));

const { exact, change, check } = HOME;

// Exact: the slider. The server renders the plan as it is written (`knob.at`); a frame's drawing
// loads when the slider moves to it, and the rest are fetched on the first touch, focus or key,
// so a visit that never uses the slider loads one drawing.
const at = ref<number>(exact.knob.at);
const frame = () => exact.frames[at.value]!;
let warmed = false;
function warm() {
  if (warmed) return;
  warmed = true;
  for (const f of exact.frames) new Image().src = f.drawing;
}

// Change and check: a two-state switch each. The server renders the plan as it is (change) and
// the plan with the message raised (check), the state each card is about.
const changed = ref(false);
const cleared = ref(false);

// The language fold opens when a link names its heading (`/#what-a-language-gives`).
const lang = ref<HTMLDetailsElement | null>(null);
function openOnHash() {
  if (location.hash === "#what-a-language-gives" && lang.value) lang.value.open = true;
}
onMounted(() => {
  openOnHash();
  window.addEventListener("hashchange", openOnHash);
});
onBeforeUnmount(() => window.removeEventListener("hashchange", openOnHash));
</script>

<template>
  <section class="why" aria-labelledby="why-title">
    <div class="why__inner">
      <h2 id="why-title" class="why__title">Why it exists</h2>
      <p class="why__line">{{ whyLine }}</p>
      <div class="why__grid">
        <article v-for="c in WHY" :key="c.key" class="why-card" :data-why="c.key">
          <h3 :id="`why-${c.key}`" class="why-card__title">{{ c.title }}</h3>

          <div v-if="c.key === 'exact'" class="demo">
            <div class="demo__stage">
              <img
                :src="frame().drawing"
                :alt="`${exact.plan}, ${exact.knob.label.toLowerCase()} ${frame().value} ${exact.knob.unit}, compiled with its dimensions`"
                loading="lazy"
              />
            </div>
            <p class="demo__reading">
              {{ exact.knob.room }} <strong>{{ areaText(frame().net_area_m2, frame().area_m2) }}</strong>
            </p>
            <label class="demo__slider">
              <span class="demo__slider-label">{{ exact.knob.label }}: {{ frame().value }} {{ exact.knob.unit }}</span>
              <input
                v-model.number="at"
                type="range"
                min="0"
                :max="exact.frames.length - 1"
                step="1"
                :aria-valuetext="`${frame().value} ${exact.knob.unit}`"
                @pointerdown="warm"
                @focus="warm"
                @keydown="warm"
              />
            </label>
          </div>

          <div v-else-if="c.key === 'change'" class="demo">
            <div class="demo__switch" role="group" :aria-labelledby="`why-${c.key}`">
              <button type="button" :aria-pressed="!changed" @click="changed = false">
                {{ change.from }} {{ change.noun }}
              </button>
              <button type="button" :aria-pressed="changed" @click="changed = true">
                {{ change.to }} {{ change.noun }}
              </button>
            </div>
            <div class="demo__stage demo__stage--pair">
              <img
                :class="{ on: !changed }"
                :aria-hidden="changed ? 'true' : undefined"
                :src="change.before"
                :alt="`${change.example}.arch with ${change.from} ${change.noun}`"
                loading="lazy"
              />
              <img
                :class="{ on: changed }"
                :aria-hidden="changed ? undefined : 'true'"
                :src="change.after"
                :alt="`${change.example}.arch with ${change.to} ${change.noun}`"
                loading="lazy"
              />
            </div>
            <p class="demo__reading">{{ change.changed }} parts moved, {{ change.held }} stayed.</p>
          </div>

          <div v-else class="demo">
            <div class="demo__switch" role="group" :aria-labelledby="`why-${c.key}`">
              <button type="button" :aria-pressed="!cleared" @click="cleared = false">{{ check.words.raised }}</button>
              <button type="button" :aria-pressed="cleared" @click="cleared = true">{{ check.words.cleared }}</button>
            </div>
            <div class="demo__stage demo__stage--pair">
              <img
                :class="{ on: !cleared }"
                :aria-hidden="cleared ? 'true' : undefined"
                :src="check.raised"
                :alt="`${check.example}.arch without its line ${check.drop}: the compiler raises ${check.code}, and the site highlights the room it names`"
                loading="lazy"
              />
              <img
                :class="{ on: cleared }"
                :aria-hidden="cleared ? undefined : 'true'"
                :src="check.cleared"
                :alt="`${check.example}.arch as it is: ${check.code} is not raised`"
                loading="lazy"
              />
            </div>
            <p class="demo__reading" aria-live="polite">
              <span v-if="!cleared" class="demo__chip">{{ check.message }}</span>
              <template v-else>That message is gone.</template>
            </p>
          </div>

          <details class="why-card__fold">
            <summary>
              {{ MORE }}<span class="visually-hidden">: {{ c.title }}</span>
            </summary>
            <p class="why-card__body">
              <template v-for="(r, i) in runs(c.body)" :key="i"
                ><code v-if="r.code">{{ r.text }}</code
                ><template v-else>{{ r.text }}</template></template
              >
            </p>
            <p v-if="c.key === 'check'" class="why-card__more">
              <template v-for="(l, i) in CHECKS" :key="l.href"
                ><template v-if="i > 0"> · </template><a :href="l.href">{{ l.label }}</a></template
              >
            </p>

            <table v-if="c.key === 'exact'" class="why-card__table">
              <caption>
                describe() on {{ exact.example }}.arch as written ({{ exact.knob.label.toLowerCase() }}
                {{ exact.frames[exact.knob.at]!.value }} {{ exact.knob.unit }})
              </caption>
              <thead>
                <tr>
                  <th scope="col">Room</th>
                  <th scope="col" class="num">Area</th>
                  <th scope="col" class="num">Net</th>
                  <th scope="col">Reachable</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in exact.rooms" :key="r.label">
                  <th scope="row">{{ r.label }}</th>
                  <td class="num">{{ r.area_m2 }} m²</td>
                  <td class="num">{{ r.net_area_m2 }} m²</td>
                  <td>{{ r.reachable ? "yes" : "no" }}</td>
                </tr>
              </tbody>
            </table>

            <p v-else-if="c.key === 'change'" class="why-card__proof">
              <code>{{ change.let }} = {{ change.from }}</code> → <code>{{ change.let }} = {{ change.to }}</code> in
              {{ change.example }}.arch. <code>impact</code>: {{ change.changed }} elements moved, {{ change.held }} held.
              <code>--lock {{ change.lock.join(",") }}</code>: {{ change.lockOk ? "nothing locked moved" : "a locked element moved" }}.
            </p>

            <p v-else class="why-card__proof">
              <code>{{ check.code }}</code> {{ check.message }}
              <template v-if="check.fix"
                ><br />Fix:
                <template v-for="(r, i) in runs(check.fix)" :key="i"
                  ><code v-if="r.code">{{ r.text }}</code
                  ><template v-else>{{ r.text }}</template></template
                ></template
              >
            </p>
          </details>
        </article>
      </div>

      <details ref="lang" class="why__lang">
        <summary>
          <h3 id="what-a-language-gives" class="why__lang-title" tabindex="-1">{{ LANGUAGE.heading }}</h3>
        </summary>
        <p class="why__lang-body">
          <template v-for="(r, i) in runs(LANGUAGE.text)" :key="i"
            ><code v-if="r.code">{{ r.text }}</code
            ><template v-else>{{ r.text }}</template></template
          >
        </p>
      </details>
    </div>
  </section>
</template>

<style scoped>
.why {
  padding-block: clamp(72px, 10vw, 128px) 0;
}
.why__inner {
  max-width: 1152px;
  margin: 0 auto;
  padding-inline: 24px;
}
.why__title {
  margin: 0 0 12px;
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 118;
  font-weight: 640;
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  color: var(--ink);
}
.why__line {
  margin: 0 0 clamp(20px, 3vw, 32px);
  max-width: 62ch;
  font-size: 1.05rem;
  line-height: 1.6;
  color: var(--ink);
}
.why__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: clamp(20px, 3vw, 40px);
}
@media (max-width: 900px) {
  .why__grid {
    grid-template-columns: 1fr;
  }
}
/* A phone shows the three cards as one row to swipe, the next one always in sight (RM9.880). The row
   scrolls, never the page; its padding leaves room for a focus outline. */
@media screen and (max-width: 560px) {
  .why__grid {
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: min(86%, 340px);
    align-items: start;
    gap: 16px;
    margin-inline: -24px;
    padding: 4px 24px 10px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    scroll-padding-inline: 24px;
  }
  .why-card {
    scroll-snap-align: start;
  }
}
.why-card {
  /* The hidden label in its summary is placed against the card, so that it moves with it in the row. */
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.why-card__title {
  margin: 0 0 14px;
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 108;
  font-weight: 650;
  font-size: 1.2rem;
  line-height: 1.2;
  color: var(--ink);
}

/* ── The demos ─────────────────────────────────────────────────────────── */
.demo {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
/* One fixed box per drawing, so nothing shifts while a frame loads or a switch flips. */
.demo__stage {
  position: relative;
  height: 200px;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper-panel);
}
.demo__stage img {
  display: block;
  width: 100%;
  height: 100%;
  padding: 8px;
  object-fit: contain;
}
.demo__stage--pair img {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity var(--dur-base) var(--ease-in-out);
}
.demo__stage--pair img.on {
  opacity: 1;
}
.demo__reading {
  margin: 0;
  min-height: 1.6em;
  font-size: 0.98rem;
  line-height: 1.5;
  color: var(--ink-muted);
}
.demo__reading strong {
  font-family: var(--font-mono);
  font-size: 1.15rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}
.demo__chip {
  display: inline-block;
  padding: 2px 10px;
  border: 1px solid var(--redline);
  border-radius: 999px;
  background: color-mix(in srgb, var(--redline) 8%, var(--paper));
  font-size: 0.92rem;
  color: var(--redline-ink);
}
.demo__slider {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.demo__slider-label {
  font-size: 0.9rem;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.demo__slider input {
  width: 100%;
  margin: 0;
  accent-color: var(--redline-ink);
  cursor: pointer;
}
.demo__slider input:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 4px;
}
.demo__switch {
  display: inline-flex;
  align-self: flex-start;
  border: 1px solid var(--hairline);
  border-radius: 999px;
  padding: 3px;
  background: var(--paper-panel);
}
.demo__switch button {
  min-height: 32px;
  padding: 4px 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  font-family: var(--font-body);
  font-size: 0.9rem;
  font-weight: 550;
  color: var(--ink-muted);
  cursor: pointer;
  transition:
    background-color var(--dur-press) var(--ease-out),
    color var(--dur-press) var(--ease-out);
}
.demo__switch button:hover {
  color: var(--ink);
}
.demo__switch button[aria-pressed="true"],
.demo__switch button[aria-pressed="true"]:hover {
  background: var(--ink);
  color: var(--paper);
}
.demo__switch button:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}

/* ── The fold under each card ─────────────────────────────────────────── */
.why-card__fold {
  margin-top: 12px;
  font-size: 0.92rem;
  color: var(--ink-muted);
}
.why-card__fold > summary,
.why__lang > summary {
  display: flex;
  align-items: baseline;
  gap: 8px;
  list-style: none;
  cursor: pointer;
}
.why-card__fold > summary::-webkit-details-marker,
.why__lang > summary::-webkit-details-marker {
  display: none;
}
.why-card__fold > summary::before,
.why__lang > summary::before {
  content: "+";
  flex: none;
  width: 1ch;
  font-family: var(--font-mono);
  color: var(--redline-ink);
}
.why-card__fold[open] > summary::before,
.why__lang[open] > summary::before {
  content: "−";
}
.why-card__fold > summary {
  font-size: 0.88rem;
  color: var(--ink-muted);
}
.why-card__fold > summary:hover {
  color: var(--ink);
}
.why-card__fold > summary:focus-visible,
.why__lang > summary:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.why-card__body {
  margin: 10px 0 0;
  line-height: 1.55;
}
.why-card code,
.why__lang-body code {
  padding: 0;
  border: 0;
  background: none;
  font-family: var(--font-mono);
  font-size: 0.88em;
  color: var(--ink);
}
.why-card__more {
  margin: 8px 0 0;
}
.why-card__more a {
  color: var(--plum-deep);
  text-underline-offset: 3px;
}
.why-card__more a:hover {
  color: var(--plum-deep);
}
.why-card__proof {
  margin: 8px 0 0;
  font-size: 12.5px;
  line-height: 1.5;
}
.why-card__table {
  display: table;
  width: 100%;
  margin: 10px 0 0;
  border-collapse: collapse;
  font-size: 12.5px;
}
.why-card__table caption {
  caption-side: top;
  text-align: left;
  font-family: var(--font-mono);
  font-size: 11.5px;
  padding-bottom: 4px;
}
.why-card__table tr {
  border: 0;
  background: none;
}
.why-card__table th,
.why-card__table td {
  padding: 3px 6px;
  border: 0;
  border-top: 1px solid var(--hairline);
  background: none;
  text-align: left;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.4;
  letter-spacing: 0;
  text-transform: none;
  color: var(--ink);
}
.why-card__table thead th {
  color: var(--ink-muted);
}
.why-card__table .num {
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* What a language gives: one fold under the cards, its heading the summary, at reading width. */
.why__lang {
  max-width: 62ch;
  margin: clamp(28px, 4vw, 44px) 0 0;
}
.why__lang-title {
  margin: 0;
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 108;
  font-weight: 650;
  font-size: 1.1rem;
  line-height: 1.25;
  color: var(--ink);
  scroll-margin-top: calc(var(--vp-nav-height, 64px) + 16px);
}
.why__lang-body {
  margin: 10px 0 0;
  font-size: 0.98rem;
  line-height: 1.6;
  color: var(--ink-muted);
}
@media (max-width: 560px) {
  .demo__stage {
    height: 180px;
  }
  .why__lang {
    margin-top: 14px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .demo__stage--pair img,
  .demo__switch button {
    transition: none;
  }
}
</style>
