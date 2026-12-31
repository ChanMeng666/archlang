<script setup lang="ts">
// One entry of the agent gallery (`/gallery`): the brief, who wrote the plan, the drawing,
// and the source behind it. Everything comes from `gallery-data.js`, which sync-docs.mjs
// generates from `docs/gallery/` — this component holds no plan of its own.
//
// The drawing is a pre-rendered `/gallery/<id>.svg` in a lazy <img>, and the source sits in a
// closed <details>. Nothing compiles in the reader's browser, so the page costs a phone one
// small HTML document plus the sheets it actually scrolls to.
import { computed, onMounted, ref } from "vue";
import { highlightArch } from "../arch-highlight.js";
import { GALLERY } from "../gallery-data.js";

const props = defineProps<{ id: string }>();

// The `rendered` colour scheme of the same sheets (pre-rendered by sync-docs through the core's
// `compile()` with a theme). One checkbox per plan, off by default; the rendered files are not
// requested until it is ticked. It restyles these drawings only, never the page.
const rendered = ref(false);
const mounted = ref(false);
onMounted(() => {
  mounted.value = true;
});
const sheetFile = (sheet: { file: string; rendered?: string }) =>
  rendered.value && sheet.rendered ? sheet.rendered : sheet.file;

const plan = computed(() => GALLERY.find((p) => p.id === props.id));
const lines = computed(() => (plan.value ? plan.value.source.trimEnd().split("\n").length : 0));
const highlighted = computed(() => (plan.value ? highlightArch(plan.value.source.trimEnd()) : ""));
</script>

<template>
  <div v-if="plan" class="agent-plan">
    <!-- Brief → plan → playground, in the order a visitor asks: what was asked, what came back,
         where to touch it. The source and the provenance follow. -->
    <p class="agent-plan-label">The brief, as given to {{ plan.model }}</p>
    <blockquote class="agent-plan-brief">{{ plan.brief }}</blockquote>
    <figure v-for="(sheet, i) in plan.sheets" :key="sheet.file" class="agent-plan-sheet">
      <a :href="`/gallery/${sheetFile(sheet)}`" target="_blank" rel="noopener">
        <img
          :src="`/gallery/${sheetFile(sheet)}`"
          :width="sheet.width"
          :height="sheet.height"
          :alt="
            plan.sheets.length > 1
              ? `${plan.title}: compiled floor plan, sheet ${i + 1} of ${plan.sheets.length}`
              : `${plan.title}: compiled floor plan`
          "
          loading="lazy"
          decoding="async"
        />
      </a>
      <figcaption v-if="plan.sheets.length > 1">Sheet {{ i + 1 }} of {{ plan.sheets.length }}, one per storey</figcaption>
    </figure>
    <!-- The row is reserved before mount (min-height) and the box appears on mount, so nothing shifts. -->
    <p class="agent-plan-theme">
      <label v-if="mounted"><input v-model="rendered" type="checkbox" /> Show the drawing in the rendered colours</label>
    </p>
    <p class="agent-plan-open">
      <a class="agent-plan-open__btn plan-open" :href="plan.link" target="_blank" rel="noopener">Open in Playground ↗</a>
    </p>
    <p class="agent-plan-by">
      Written by <strong>{{ plan.model }}</strong>, then completed with <code>arch finish</code>.
    </p>
    <details class="agent-plan-source">
      <summary>Source: {{ lines }} lines of ArchLang</summary>
      <!-- Everything highlightArch emits is escaped. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <pre><code v-html="highlighted"></code></pre>
    </details>
    <p class="agent-plan-links">
      <!-- `target` keeps the router from taking a text file for a page and showing its 404. -->
      <a :href="`/gallery/${plan.id}.arch`" target="_self">Raw source</a>
    </p>
  </div>
  <p v-else class="agent-plan-missing">No gallery plan named “{{ id }}”.</p>
</template>

<style scoped>
/* Sheet world throughout (paper, ink, hairlines); the source world appears only inside the
   opened <details>. Light only (ADR 0014); every colour is a token from style.css. */
.agent-plan {
  margin: 16px 0 40px;
}
.agent-plan-label {
  margin: 0 0 4px;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 85;
  font-weight: 600;
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
/* The brief as a chat message, the same bubble the home hero uses. */
.agent-plan-brief {
  max-width: 44rem;
  margin: 0 0 14px;
  padding: 10px 14px;
  border: 1px solid var(--hairline);
  border-radius: 14px 14px 14px 4px;
  background: var(--paper-panel);
  color: var(--ink);
  font-size: 15px;
  line-height: 1.6;
}
.agent-plan-theme {
  min-height: 24px; /* reserved before mount */
  margin: 0 0 8px;
  font-size: 14px;
  line-height: 24px;
  color: var(--ink-muted);
}
.agent-plan-theme label {
  cursor: pointer;
}
.agent-plan-open {
  margin: 0 0 8px;
}
.vp-doc a.agent-plan-open__btn {
  display: inline-block;
  padding: 7px 16px;
  border-radius: 3px;
  background: var(--redline-ink); /* white on it is 6.5:1 */
  color: #fff;
  font-weight: 600;
  text-decoration: none;
}
.vp-doc a.agent-plan-open__btn:hover {
  background: var(--redline);
  color: #fff;
}
.agent-plan-by {
  margin: 0 0 12px;
  font-size: 14px;
  color: var(--ink-muted);
}
.agent-plan-by strong {
  color: var(--ink);
}
.agent-plan-sheet {
  margin: 0 0 12px;
  padding: 12px;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper);
}
.agent-plan-sheet a {
  display: block;
}
/* The width/height attributes carry the sheet's aspect, so the box is reserved before the
   image loads; a portrait sheet is capped by the viewport instead of running off it. */
.agent-plan-sheet img {
  display: block;
  width: auto;
  max-width: 100%;
  height: auto;
  max-height: 85vh;
  margin: 0 auto;
  background: var(--paper-panel);
  border: 1px solid var(--hairline);
}
.agent-plan-sheet figcaption {
  margin-top: 8px;
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--ink-muted);
  text-align: center;
}
.agent-plan-source {
  margin: 0 0 10px;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper-panel);
}
.agent-plan-source summary {
  padding: 9px 14px;
  font-family: var(--font-mono);
  font-size: 12.5px;
  color: var(--ink);
  cursor: pointer;
}
.agent-plan-source summary:focus-visible {
  outline: 2px solid var(--plum);
  outline-offset: -2px;
}
.agent-plan-source pre {
  margin: 0;
  padding: 12px 14px;
  overflow-x: auto;
  border-top: 1px solid var(--hairline);
  background: var(--src-surface);
  color: var(--src-fg);
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.6;
  tab-size: 2;
}
.agent-plan-source code {
  padding: 0;
  background: transparent;
  font-size: inherit;
  color: inherit;
}
.agent-plan-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 0;
  font-size: 14px;
}
.agent-plan-missing {
  color: var(--redline-ink);
}
</style>
