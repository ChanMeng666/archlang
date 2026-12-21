<script setup lang="ts">
// The /extend page's package cards (card RM9.231), read from site-shared/community.json, the one
// list every surface shares (RM-D288): it names no project that is not there (RM-D315) and prints no
// count. `list="community"`: one card per community entry, each with its author, its licence in plain
// words ("Free to use": every listed project is under an open-source licence, which the criteria
// require), where to get it and its source (one link when the two are the same page), community.json's
// own marking for one entry (`entryNote`, never retyped) and its start line in a fold. Each card shows
// its entry's own picture (card RM9.241): community.json's `picture`, registered once there with its
// alt and how it was made, linked to the full-size file; an entry with none keeps a drafting-grid
// preview (tier badge + start command + `noPicture`), never an empty framed box.
// `list="official"`: plain package tiles and separate repositories with a real example. site-markdown.mjs writes both for
// /extend.md.
import { community, entryNote, noPicture, official } from "../../../../site-shared/community.json";
import { textParts } from "../package-text";
import PackageCard from "./PackageCard.vue";

defineProps<{ list: "community" | "official" }>();
</script>

<template>
  <ul v-if="list === 'community'" class="package-cards package-cards--community">
    <li v-for="e in community" :key="e.name" class="package-cards__item package-cards__item--pictured">
      <a v-if="e.picture" class="package-cards__picture" :href="e.picture.src"
        ><img
          :src="e.picture.src"
          :alt="e.picture.alt"
          :width="e.picture.width"
          :height="e.picture.height"
          loading="lazy"
          decoding="async"
      /></a>
      <p v-else class="package-cards__picture package-cards__picture--none">
        <span class="package-cards__none-kind">{{ e.tier }}</span>
        <code class="package-cards__none-use">{{ e.use }}</code>
        <span class="package-cards__none-label">{{ noPicture }}</span>
      </p>
      <div class="package-cards__text">
        <PackageCard :name="e.name" :page="e.page" :author="e.author" :what="e.what" />
        <p class="package-cards__where">
          Free to use ({{ e.licence }} licence) ·
          <template v-if="e.page !== e.source"
            ><a :href="e.page" target="_blank" rel="noopener">Get it on {{ e.on }} ↗</a> ·
            <a :href="e.source" target="_blank" rel="noopener">Source code ↗</a></template
          ><a v-else :href="e.source" target="_blank" rel="noopener">Source code on {{ e.on }} ↗</a>
        </p>
        <p class="package-cards__note">{{ entryNote }}</p>
        <details class="package-cards__start">
          <summary>How to start</summary>
          <p>
            <template v-for="(p, j) in textParts(e.use)" :key="j"
              ><code v-if="p.kind === 'code'">{{ p.text }}</code
              ><a v-else-if="p.kind === 'link'" :href="p.href" target="_blank" rel="noopener">{{ p.text }} ↗</a
              ><template v-else>{{ p.text }}</template></template
            >
          </p>
        </details>
        <details v-if="e.picture" class="package-cards__start">
          <summary>How the picture was made</summary>
          <p>
            Made with {{ e.picture.made.with }}. Input:
            <template v-for="(p, j) in textParts(e.picture.made.input)" :key="j"
              ><code v-if="p.kind === 'code'">{{ p.text }}</code
              ><template v-else>{{ p.text }}</template></template
            >.<template v-if="e.picture.made.command"> Command: {{ e.picture.made.command }}.</template>
            Changes: {{ e.picture.made.changes }}
          </p>
        </details>
      </div>
    </li>
  </ul>
  <ul v-else class="package-cards package-cards--official">
    <li
      v-for="e in official"
      :key="e.name"
      class="package-cards__item"
      :class="{ 'package-cards__item--pictured': e.external }"
    >
      <a v-if="e.external && e.picture" class="package-cards__picture" :href="e.picture.src">
        <img
          :src="e.picture.src"
          :alt="e.picture.alt"
          :width="e.picture.width"
          :height="e.picture.height"
          loading="lazy"
          decoding="async"
        />
      </a>
      <div v-if="e.external && e.picture" class="package-cards__text">
        <PackageCard :name="e.name" :page="e.page" :what="e.what" />
        <p class="package-cards__where">
          {{ e.licence }} licence ·
          <a :href="e.source" target="_blank" rel="noopener">Source on {{ e.on }} ↗</a>
        </p>
        <p class="package-cards__where">
          <template v-for="(p, j) in textParts(e.use)" :key="j"
            ><code v-if="p.kind === 'code'">{{ p.text }}</code
            ><a v-else-if="p.kind === 'link'" :href="p.href" target="_blank" rel="noopener">{{ p.text }} ↗</a
            ><template v-else>{{ p.text }}</template></template
          >
        </p>
        <details class="package-cards__start">
          <summary>How the picture was made</summary>
          <p>
            Made with {{ e.picture.made.with }}. Input: {{ e.picture.made.input }}.
            <template v-if="e.picture.made.command">Command: {{ e.picture.made.command }}. </template>
            Changes: {{ e.picture.made.changes }}
          </p>
        </details>
      </div>
      <PackageCard v-else :name="e.name" :page="e.page" :what="e.what" />
    </li>
  </ul>
</template>

<style scoped>
.package-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 28px 16px;
  margin: 24px 0 0;
  padding: 0;
  list-style: none;
}
.package-cards--official {
  gap: 12px;
}
.package-cards__item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
}
/* A community card takes the whole row: its picture first, its words beside it on a wide screen. */
.package-cards--community {
  gap: 40px;
}
.package-cards__item--pictured {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}
@media (max-width: 640px) {
  .package-cards__item--pictured {
    grid-template-columns: minmax(0, 1fr);
  }
}
.package-cards__text {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.package-cards__picture {
  display: block;
  margin: 0;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper-panel);
}
.package-cards__picture:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.package-cards__picture img {
  display: block;
  width: 100%;
  height: auto;
}
/* No picture yet: a deliberate drafting-grid preview at the pictures' proportions (RM-D366). */
.package-cards__picture--none {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  aspect-ratio: 5 / 3;
  box-sizing: border-box;
  padding: 14px 16px;
  background:
    repeating-linear-gradient(0deg, var(--grid-line) 0 1px, transparent 1px 8px),
    repeating-linear-gradient(90deg, var(--grid-line) 0 1px, transparent 1px 8px),
    repeating-linear-gradient(0deg, var(--grid-line) 0 1px, transparent 1px 40px),
    repeating-linear-gradient(90deg, var(--grid-line) 0 1px, transparent 1px 40px);
  background-color: var(--paper);
  color: var(--ink-muted);
}
.package-cards__none-kind {
  font-family: var(--font-display);
  font-variation-settings: "wdth" 88;
  font-weight: 600;
  font-size: 0.68rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink);
}
.package-cards__none-use {
  display: block;
  max-width: 100%;
  margin: auto 0;
  padding: 8px 10px;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--src-surface);
  color: var(--src-fg);
  font-family: var(--font-mono);
  font-size: 0.72rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.package-cards__none-label {
  font-size: 0.78rem;
  line-height: 1.4;
}
.package-cards__where,
.package-cards__note {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.5;
  color: var(--ink-muted);
}
.package-cards__start {
  margin: 0;
  font-size: 0.82rem;
}
.package-cards__start summary {
  /* VitePress gives a summary 16px above and below, which sets two closed folds far apart. */
  margin: 2px 0;
  cursor: pointer;
  color: var(--ink);
}
.package-cards__start summary:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.package-cards__start p {
  margin: 6px 0 0;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
</style>
