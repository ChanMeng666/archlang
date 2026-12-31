<script setup lang="ts">
// Built with ArchLang: the community projects, read from site-shared/community.json, the one list
// every surface shares (RM-D288), and the listings a reader can open and check (RM-D315, RM9.237).
// It names no project that is not in community.json (others add themselves through the criteria),
// and it shows no star, download, install or score number. Nothing here retypes a name, an author
// or a URL: the cards are community.json's entries; the listing links are site-shared/listings.json
// (ChatGPT from doors.json, Marketplace/Open VSX from identity.json by host, the rest as verified
// URLs). One tile per entry (card RM9.241), each with the entry's own picture as community.json
// registers it (file, size and the alt that credits its author), lazy, with its width and height
// set so nothing shifts; an entry with none keeps a drafting-grid preview (tier badge + start
// command + `noPicture`), never an empty framed box. Under it one quiet line names the entry,
// its author, its licence and its marking, worded as the README's caption (`pictureCaption` in
// scripts/community-list.ts). site-markdown.mjs reads this component for /index.md.
import {
  community,
  communityNote,
  criteria,
  noPicture,
  pictureNote,
} from "../../../../site-shared/community.json";
import { softwareSameAs } from "../../../../site-shared/identity.json";
import listings from "../../../../site-shared/listings.json";
import { doors } from "../doors";
// The tile itself is shared with the /extend page's cards (PackageCards.vue).
import PackageCard from "./PackageCard.vue";

type ListingRow =
  | { label: string; urlFrom: "doors.chatgpt" }
  | { label: string; urlFrom: "identity"; host: string }
  | { label: string; url: string; note?: string };

const rows = listings.alsoListed as ListingRow[];

const resolved = rows.map((row) => {
  if ("urlFrom" in row && row.urlFrom === "doors.chatgpt") {
    return { label: row.label, url: doors.chatgpt.url };
  }
  if ("urlFrom" in row && row.urlFrom === "identity") {
    const url = softwareSameAs.find((u) => new URL(u).host === row.host);
    if (!url) throw new Error(`BuiltWith: identity.json's softwareSameAs has no ${row.host} listing`);
    return { label: row.label, url };
  }
  if ("url" in row) return { label: row.label, url: row.url, note: row.note };
  throw new Error("BuiltWith: listings.json row has no resolvable URL");
});
</script>

<template>
  <section class="built-with" aria-labelledby="built-with-title">
    <div class="built-with__inner">
      <h2 id="built-with-title" class="built-with__title">Built with ArchLang</h2>
      <ul class="built-with__tiles">
        <li v-for="e in community" :key="e.name" class="built-with__tile">
          <a v-if="e.picture" class="built-with__picture" href="/extend#community-packages"
            ><img
              :src="e.picture.src"
              :alt="e.picture.alt"
              :width="e.picture.width"
              :height="e.picture.height"
              loading="lazy"
              decoding="async"
          /></a>
          <p v-else class="built-with__picture built-with__picture--none">
            <span class="built-with__none-kind">{{ e.tier }}</span>
            <code class="built-with__none-use">{{ e.use }}</code>
            <span class="built-with__none-label">{{ noPicture }}</span>
          </p>
          <p class="built-with__caption">{{ e.name }} by {{ e.author }} · {{ e.licence }} licence · independent {{ e.tier }}, {{ pictureNote }}</p>
          <PackageCard :name="e.name" :page="e.page" :author="e.author" :what="e.what" />
        </li>
      </ul>
      <p class="built-with__note">
        {{ communityNote }} <a href="/extend#community-packages">How to start with each</a> ·
        <a :href="criteria">Add your project</a>
      </p>
      <p class="built-with__listed">
        <span class="built-with__listed-label">Also listed in</span>
        <template v-for="(l, i) in resolved" :key="l.url"
          ><template v-if="i > 0"> · </template
          ><a :href="l.url" target="_blank" rel="noopener"
            >{{ l.label }}&nbsp;↗</a
          ><template v-if="l.note"> ({{ l.note }})</template></template
        >
      </p>
    </div>
  </section>
</template>

<style scoped>
.built-with {
  padding-block: clamp(48px, 7vw, 96px) 0;
}
.built-with__inner {
  max-width: 1152px;
  margin: 0 auto;
  padding-inline: 24px;
}
.built-with__title {
  margin: 0 0 clamp(16px, 2.5vw, 28px);
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 118;
  font-weight: 640;
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  color: var(--ink);
  scroll-margin-top: calc(var(--vp-nav-height, 64px) + 16px);
}
/* Two tiles to a row on a wide screen, one on a narrow one, with room between them. */
.built-with__tiles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: clamp(24px, 3vw, 40px) clamp(16px, 2.5vw, 32px);
  margin: 0;
  padding: 0;
  list-style: none;
}
.built-with__tile {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
}
.built-with__picture {
  display: block;
  margin: 0;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper-panel);
}
.built-with__picture:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.built-with__picture img {
  display: block;
  width: 100%;
  height: auto;
}
/* The picture's credit: one quiet line, right under it. */
.built-with__caption {
  margin: -4px 0 0;
  font-size: 0.75rem;
  line-height: 1.45;
  color: var(--ink-muted);
}
/* No picture yet: a deliberate drafting-grid preview at the pictures' proportions (RM-D366). */
.built-with__picture--none {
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
.built-with__none-kind {
  font-family: var(--font-display);
  font-variation-settings: "wdth" 88;
  font-weight: 600;
  font-size: 0.68rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink);
}
.built-with__none-use {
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
.built-with__none-label {
  font-size: 0.78rem;
  line-height: 1.4;
}
/* A phone shows the tiles as one row to swipe, the next one always in sight, each with its picture,
   credit and note (RM9.880). The row scrolls, never the page; its padding leaves room for a focus outline. */
@media screen and (max-width: 720px) {
  .built-with__tiles {
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: min(86%, 320px);
    gap: 14px;
    margin-inline: -24px;
    padding: 4px 24px 10px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    scroll-padding-inline: 24px;
  }
  .built-with__tile {
    scroll-snap-align: start;
  }
}
.built-with__note,
.built-with__listed {
  max-width: 72ch;
  margin: 16px 0 0;
  font-size: 0.82rem;
  line-height: 1.5;
  color: var(--ink-muted);
}
.built-with__listed {
  margin-top: 8px;
}
.built-with__listed-label {
  margin-right: 8px;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 88;
  font-weight: 600;
  font-size: 0.72rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
</style>
