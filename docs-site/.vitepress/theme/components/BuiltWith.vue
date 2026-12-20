<script setup lang="ts">
// Built with ArchLang: the community projects, read from site-shared/community.json, the one list
// every surface shares (RM-D288), and the listings a reader can open and check (RM-D315). It names
// no project that is not in community.json (others add themselves through the criteria), and it
// shows no star, download, install or score number. Nothing here retypes a name, an author or a
// URL: the cards are community.json's entries, the listing links are identity.json's
// `softwareSameAs` (chosen by host) and doors.json's ChatGPT app. One tile per entry (card RM9.241),
// each with the entry's own picture as community.json registers it (file, size and the alt that
// credits its author), lazy, with its width and height set so nothing shifts; an entry with none
// says `noPicture` in words. Under it one quiet line names the entry, its author, its licence and its
// marking, worded as the README's caption (`pictureCaption` in scripts/community-list.ts).
// site-markdown.mjs reads this component for /index.md.
import {
  community,
  communityNote,
  criteria,
  noPicture,
  pictureNote,
} from "../../../../site-shared/community.json";
import { softwareSameAs } from "../../../../site-shared/identity.json";
import { doors } from "../doors";
// The tile itself is shared with the /extend page's cards (PackageCards.vue).
import PackageCard from "./PackageCard.vue";

/** The listings shown, by the host of an identity.json `softwareSameAs` URL, and what each is. */
const LISTED = [
  { host: "marketplace.visualstudio.com", label: "Visual Studio Marketplace" },
  { host: "open-vsx.org", label: "Open VSX" },
] as const;

const listings = [
  { label: "ChatGPT", url: doors.chatgpt.url },
  ...LISTED.map(({ host, label }) => {
    const url = softwareSameAs.find((u) => new URL(u).host === host);
    if (!url) throw new Error(`BuiltWith: identity.json's softwareSameAs has no ${host} listing`);
    return { label, url };
  }),
];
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
          <p v-else class="built-with__picture built-with__picture--none">{{ noPicture }}</p>
          <p class="built-with__caption">{{ e.name }} by {{ e.author }} · {{ e.licence }} licence · independent {{ e.tier }}, {{ pictureNote }}</p>
          <PackageCard :name="e.name" :page="e.page" :author="e.author" :what="e.what" />
        </li>
      </ul>
      <p class="built-with__note">
        {{ communityNote }} <a :href="criteria">Add your project</a>
      </p>
      <p class="built-with__listed">
        <span class="built-with__listed-label">Also listed in</span>
        <template v-for="(l, i) in listings" :key="l.url"
          ><template v-if="i > 0"> · </template
          ><a :href="l.url" target="_blank" rel="noopener">{{ l.label }} ↗</a></template
        >
      </p>
    </div>
  </section>
</template>

<style scoped>
.built-with {
  padding-block: clamp(72px, 10vw, 128px) 0;
}
.built-with__inner {
  max-width: 1152px;
  margin: 0 auto;
  padding-inline: 24px;
}
.built-with__title {
  margin: 0 0 clamp(20px, 3vw, 32px);
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 118;
  font-weight: 640;
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  color: var(--ink);
}
/* Two tiles to a row on a wide screen, one on a narrow one, with room between them. */
.built-with__tiles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: clamp(32px, 4vw, 56px) clamp(20px, 3vw, 40px);
  margin: 0;
  padding: 0;
  list-style: none;
}
@media (max-width: 720px) {
  .built-with__tiles {
    grid-template-columns: minmax(0, 1fr);
  }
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
/* No picture yet: the words in the picture's place, at the pictures' proportions. */
.built-with__picture--none {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 5 / 3;
  font-size: 0.85rem;
  color: var(--ink-muted);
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
