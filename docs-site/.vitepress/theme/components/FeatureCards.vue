<script setup lang="ts">
// The /features page's tiles (card RM9.243, rulings RM-D312 and RM-D314: show, do not tell): each
// feature with its picture(s), one sentence and one link. Everything comes from the generated
// features-data.js, which sync-docs.mjs writes from docs-site/features.mjs: the titles, sentences
// and links, the pictures the compiler drew of plans in the repo, the line of source or HTML a tile
// shows, the finding the check tile quotes, the areas describe() reports, the export formats and the
// 3D preview's two lines; a demo tile plays its simulated demo (SimDemo.vue, card RM9.244) in place of
// its picture. Nothing here compiles: each picture is a static file, and the page
// registers this component locally, so no other route loads the data. site-markdown.mjs renders the
// same tiles for the raw /features.md.
import { highlightArch } from "../arch-highlight.js";
import { FEATURES_PAGE } from "../features-data.js";
import SimDemo from "./SimDemo.vue";

/** One picture of a tile: a drawing in /feature-pictures, or the 3D poster with its WebP. */
type Picture = { src: string; width: number; height: number; alt: string; caption?: string; webp?: string };
const CARDS = FEATURES_PAGE.cards.map((c) => ({
  ...c,
  pictures: c.pictures as Picture[],
  demo: (c as { demo?: string }).demo,
}));
/**
 * The tiles that take the whole row: their pictures are compared side by side or there are many, the
 * sheet is a whole page, the facts table sits beside its drawing, and a demo needs the room.
 */
const FULL = new Set(["levels", "facts", "themes", "check", "repair", "sheet", "preview3d", "demo"]);
/** The tiles of the first row, whose pictures load at once; every later picture loads lazily. */
const EAGER = FULL.has(CARDS[0]?.show ?? "") ? 1 : 2;
/**
 * The columns of pictures shown side by side, each as wide as its proportions ask, so that all of them
 * are drawn at one height: a tall plan beside a wide 3D picture, or two floors.
 */
const columns = (ps: Picture[]): string => ps.map((p) => `minmax(0, ${(p.width / p.height).toFixed(4)}fr)`).join(" ");
</script>

<template>
  <ol class="features">
    <li
      v-for="(c, ci) in CARDS"
      :id="c.key"
      :key="c.key"
      class="feature"
      :class="[`feature--${c.show}`, { 'feature--full': FULL.has(c.show) }]"
    >
      <h2 class="feature__title">{{ c.title }}</h2>
      <figure class="feature__pic">
        <!-- Everything highlightArch emits is escaped. -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <pre v-if="c.code && c.code.lang === 'arch'" class="feature__src"><code v-html="highlightArch(c.code.text)"></code></pre>
        <!-- The Markdown block is a whole plan that scrolls, so it takes the focus and says what it holds. -->
        <pre
          v-else-if="c.code && c.code.lang === 'markdown'"
          class="feature__src"
          tabindex="0"
          role="region"
          :aria-label="c.code.label"
        ><code>{{ c.code.text }}</code></pre>
        <pre v-else-if="c.code" class="feature__src"><code>{{ c.code.text }}</code></pre>
        <!-- A demo tile plays its demo; its picture (the drawing the demo ends on) is for the Markdown copy. -->
        <SimDemo v-if="c.demo" :which="c.demo" />
        <div v-else class="feature__pics" :style="{ '--cols': columns(c.pictures) }">
          <div v-for="p in c.pictures" :key="p.src" class="feature__one">
            <picture v-if="p.webp">
              <source :srcset="p.webp" type="image/webp" />
              <img
                class="feature__img"
                :src="p.src"
                :alt="p.alt"
                :width="p.width"
                :height="p.height"
                :loading="ci < EAGER ? 'eager' : 'lazy'"
                decoding="async"
              />
            </picture>
            <img
              v-else
              class="feature__img"
              :src="p.src"
              :alt="p.alt"
              :width="p.width"
              :height="p.height"
              :loading="ci < EAGER ? 'eager' : 'lazy'"
              decoding="async"
            />
            <span v-if="p.caption" class="feature__cap">{{ p.caption }}</span>
          </div>
        </div>
        <p v-if="c.message" class="feature__msg"><span class="feature__mark" aria-hidden="true">!</span>{{ c.message }}</p>
        <table v-if="c.facts" class="feature__facts">
          <tbody>
            <tr v-for="r in c.facts.rooms" :key="r.label">
              <th scope="row">{{ r.label }}</th>
              <td>{{ r.area }}</td>
            </tr>
            <tr class="feature__total">
              <th scope="row">{{ c.facts.totalLabel }}</th>
              <td>{{ c.facts.total }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="c.facts" class="feature__counts">{{ c.facts.counts }}</p>
        <ul v-if="c.formats" class="feature__formats">
          <li v-for="f in c.formats" :key="f.id" class="feature__format">
            <span class="feature__ext">{{ f.id.toUpperCase() }}</span>
            <span class="feature__what">{{ f.name }}</span>
          </li>
        </ul>
        <div v-if="c.lines" class="feature__lines">
          <p><strong>{{ c.lines.lead }}</strong> {{ c.lines.rest }}</p>
          <p class="feature__limits">{{ c.lines.limits }}</p>
        </div>
      </figure>
      <p class="feature__text">{{ c.sentence }}</p>
      <p class="feature__link"><a :href="c.link.href">{{ c.link.text }}&nbsp;→</a></p>
    </li>
  </ol>
</template>

<style scoped>
.features {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
  gap: clamp(40px, 5vw, 56px) 32px;
  margin: clamp(28px, 4vw, 40px) 0 clamp(32px, 4vw, 48px);
  padding: 0;
  list-style: none;
}
.feature {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  min-width: 0;
}
.feature--full {
  grid-column: 1 / -1;
}
.feature__title {
  margin: 0 0 12px;
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 112;
  font-size: 1.35rem;
  font-weight: 640;
  line-height: 1.2;
  letter-spacing: 0;
  color: var(--ink);
}
/* A tile's title is not a section rule: no witness ticks (doc-pages.css draws them on h2). */
.feature__title::before,
.feature__title::after {
  content: none;
}
.feature__pic {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 12px;
  border: 1px solid var(--hairline);
  border-radius: 4px;
  background: var(--paper-panel);
}
/* A demo draws its own frame. */
.feature--demo .feature__pic {
  padding: 0;
  border: 0;
  background: transparent;
}
.feature--demo .feature__pic > :deep(.sim) {
  margin: 0;
}
/* Pictures to compare sit side by side at every width, at one height; the themes fill their row. */
.feature__pics {
  display: grid;
  grid-template-columns: var(--cols);
  gap: 12px;
  /* Side by side pictures share the row's height, so their captions line up at the bottom. */
  align-items: stretch;
}
.feature--themes .feature__pics {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 110px), 1fr));
}
/* On a phone the 3D tile's plan and picture stack, each the full width. */
@media (max-width: 559px) {
  .feature--preview3d .feature__pics {
    grid-template-columns: minmax(0, 1fr);
  }
}
/* On a wide screen the facts table sits beside the drawing it describes. */
@media (min-width: 720px) {
  .feature--facts .feature__pic {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 12px 24px;
    align-content: start;
  }
  .feature--facts .feature__pics {
    grid-row: 1 / span 2;
  }
}
.feature__one {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.feature__img {
  display: block;
  width: 100%;
  height: auto;
  min-width: 0;
}
.feature__cap {
  margin-top: auto;
  font-size: 0.8rem;
  line-height: 1.35;
  color: var(--ink-muted);
  text-align: center;
}
.feature__src {
  margin: 0;
  padding: 10px 12px;
  border-radius: 3px;
  background: var(--src-surface);
  color: var(--src-fg);
  font-family: var(--font-mono);
  font-size: 0.74rem;
  line-height: 1.5;
  /* A line or two, wrapped so a reader sees all of it without scrolling sideways. */
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
/* The Markdown tile's block is a whole small plan: a page of text, shown small, its indents kept. */
.feature--markdown .feature__src {
  max-height: 14em;
  font-size: 0.62rem;
  white-space: pre;
  overflow: auto;
}
.feature__msg {
  display: flex;
  gap: 8px;
  align-items: baseline;
  margin: 0;
  padding: 8px 10px;
  border-left: 3px solid var(--redline);
  background: var(--src-surface);
  font-size: 0.9rem;
  line-height: 1.4;
  color: var(--ink);
}
.feature__mark {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 1.2em;
  height: 1.2em;
  border-radius: 50%;
  background: var(--redline);
  color: var(--paper-panel);
  font-size: 0.8em;
  font-weight: 700;
}
.feature__facts {
  display: table;
  width: 100%;
  margin: 0;
  border-collapse: collapse;
  font-size: 0.88rem;
  line-height: 1.4;
}
.feature__facts th,
.feature__facts td {
  padding: 4px 8px;
  border: 0;
  border-bottom: 1px solid var(--hairline);
  background: transparent;
  text-align: left;
  font-weight: 400;
  color: var(--ink);
}
.feature__facts td {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.feature__facts tr {
  background: transparent;
}
.feature__total th,
.feature__total td {
  font-weight: 650;
  border-bottom: 0;
}
.feature__counts {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ink-muted);
}
.feature__formats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.feature__format {
  display: flex;
  gap: 6px;
  align-items: baseline;
  margin: 0;
  padding: 3px 8px;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper);
  font-size: 0.8rem;
  line-height: 1.35;
}
.feature__ext {
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--ink);
}
.feature__what {
  color: var(--ink-muted);
}
.feature__lines {
  font-size: 0.8rem;
  line-height: 1.45;
  color: var(--ink);
}
.feature__lines p {
  margin: 0 0 6px;
}
.feature__limits {
  color: var(--ink-muted);
}
.feature__text {
  margin: 12px 0 0;
  max-width: 48ch;
  font-size: 0.95rem;
  line-height: 1.55;
  color: var(--ink-muted);
}
.feature__link {
  margin: 6px 0 0;
  font-size: 0.9rem;
}
.feature__link a {
  color: var(--redline-ink);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.feature__link a:hover {
  color: var(--redline-ink);
}
</style>
