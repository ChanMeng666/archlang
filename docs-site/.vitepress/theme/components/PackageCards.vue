<script setup lang="ts">
// The /extend page's package cards (card RM9.231), read from site-shared/community.json, the one
// list every surface shares (RM-D288): it names no project that is not there (RM-D315) and prints no
// count. `list="community"`: one card per community entry, each with its author, its licence in plain
// words ("Free to use": every listed project is under an open-source licence, which the criteria
// require), where to get it and its source (one link when the two are the same page), community.json's
// own marking for one entry (`entryNote`, never retyped) and its start line in a fold. The page's one real picture comes in as the default slot (Markdown in extend.md, so the
// credit sentence stays where test/site-markdown.test.ts reads it) and goes on the first entry's
// card; test/site-community.test.ts holds that picture to the first entry's name and author.
// `list="official"`: ArchLang's own packages as plain tiles. site-markdown.mjs writes both for
// /extend.md.
import { community, entryNote, official } from "../../../../site-shared/community.json";
import { textParts } from "../package-text";
import PackageCard from "./PackageCard.vue";

defineProps<{ list: "community" | "official" }>();
</script>

<template>
  <ul v-if="list === 'community'" class="package-cards package-cards--community">
    <li
      v-for="(e, i) in community"
      :key="e.name"
      class="package-cards__item"
      :class="{ 'package-cards__item--pictured': i === 0 && $slots.default }"
    >
      <div v-if="i === 0 && $slots.default" class="package-cards__picture"><slot /></div>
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
      </div>
    </li>
  </ul>
  <ul v-else class="package-cards package-cards--official">
    <li v-for="e in official" :key="e.name" class="package-cards__item">
      <PackageCard :name="e.name" :page="e.page" :what="e.what" />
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
/* The pictured card takes the whole row: the picture first, its words beside it on a wide screen. */
.package-cards__item--pictured {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: 16px;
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
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper-panel);
}
.package-cards__picture :deep(p) {
  margin: 0;
}
.package-cards__picture :deep(a) {
  display: block;
}
.package-cards__picture :deep(a:focus-visible) {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.package-cards__picture :deep(img) {
  display: block;
  width: 100%;
  height: auto;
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
