<script setup lang="ts">
// Built with ArchLang: the community projects, read from site-shared/community.json, the one list
// every surface shares (RM-D288), and the listings a reader can open and check (RM-D315). It names
// no project that is not in community.json (others add themselves through the criteria), and it
// shows no star, download, install or score number. Nothing here retypes a name, an author or a
// URL: the cards are community.json's entries, the listing links are identity.json's
// `softwareSameAs` (chosen by host) and doors.json's ChatGPT app. The one picture is the composed
// sheet in public/community/, whose alt is the credit sentence every surface carries word for
// word (test/site-markdown.test.ts). site-markdown.mjs reads this component for /index.md.
import { community, communityNote, criteria } from "../../../../site-shared/community.json";
import { softwareSameAs } from "../../../../site-shared/identity.json";
import { doors } from "../doors";

/** The listings shown, by the host of an identity.json `softwareSameAs` URL, and what each is. */
const LISTED = [
  { host: "registry.modelcontextprotocol.io", label: "MCP Registry" },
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
      <div class="built-with__body">
        <a class="built-with__picture" href="/extend#community-packages">
          <img src="/community/furnished-flat-mep.svg" alt="The furnished ArchLang flat beside preliminary electrical and plumbing sheets from archlang-mep, an independent community package by bytesCaleb (not reviewed by ArchLang's maintainers). The sheets are not a compliance check." width="540" height="324" loading="lazy" />
        </a>
        <ul class="built-with__list">
          <li v-for="e in community" :key="e.name" class="built-with__item">
            <a class="built-with__card" :href="e.page" target="_blank" rel="noopener">
              <span class="built-with__name">{{ e.name }}</span>
              <span class="built-with__by">by {{ e.author }}</span>
              <span class="built-with__what">{{ e.what }}</span>
            </a>
          </li>
        </ul>
      </div>
      <p class="built-with__note">
        {{ communityNote }} <a :href="criteria">Add your project</a>
      </p>
      <p class="built-with__listed">
        <span class="built-with__listed-label">Also listed in</span>
        <template v-for="(l, i) in listings" :key="l.url"
          ><template v-if="i > 0"> · </template
          ><a :href="l.url" target="_blank" rel="noopener">{{ l.label }}</a></template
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
.built-with__body {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: clamp(20px, 3vw, 40px);
  align-items: start;
}
@media (max-width: 900px) {
  .built-with__body {
    grid-template-columns: minmax(0, 1fr);
  }
}
.built-with__picture {
  display: block;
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
.built-with__list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}
@media (max-width: 560px) {
  .built-with__list {
    grid-template-columns: minmax(0, 1fr);
  }
}
.built-with__item {
  margin: 0;
}
/* A quiet typographic tile: the name is the picture. A control, not a prose link, so it outranks
   doc-pages.css §7's link colour and hover underline (0,4,1 with :visited) by its own selector. */
.vp-doc .built-with .built-with__list a.built-with__card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  height: 100%;
  padding: 14px 16px;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper-panel);
  color: var(--ink);
  text-decoration: none;
  transition: border-color var(--dur-press) var(--ease-out);
}
.vp-doc .built-with .built-with__list a.built-with__card:hover {
  border-color: color-mix(in srgb, var(--redline) 45%, var(--hairline));
  color: var(--ink);
  text-decoration: none;
}
.built-with__card:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.built-with__name {
  font-family: var(--font-mono);
  font-size: 0.95rem;
  font-weight: 600;
  overflow-wrap: anywhere;
  color: var(--ink);
}
.built-with__by {
  font-size: 0.82rem;
  color: var(--ink-muted);
}
.built-with__what {
  margin-top: 4px;
  font-size: 0.85rem;
  line-height: 1.45;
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
@media (prefers-reduced-motion: reduce) {
  .vp-doc .built-with .built-with__list a.built-with__card {
    transition: none;
  }
}
</style>
