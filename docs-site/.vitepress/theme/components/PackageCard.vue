<script setup lang="ts">
// One package as a quiet typographic tile: its name (the picture), who made it, and what it does,
// the whole tile a link to its page. Shared by the docs home's Built with band (BuiltWith.vue) and
// the /extend page's cards (PackageCards.vue). Every value is a site-shared/community.json field the
// caller passes in; nothing is typed here.
import { computed } from "vue";
import { cardHref, textParts } from "../package-text";

const props = defineProps<{ name: string; page: string; what: string; author?: string }>();

const link = computed(() => cardHref(props.page));
const what = computed(() => textParts(props.what));
</script>

<template>
  <a
    class="package-card"
    :href="link.href"
    :target="link.external ? '_blank' : undefined"
    :rel="link.external ? 'noopener' : undefined"
  >
    <span class="package-card__name">{{ name }}{{ link.external ? " ↗" : "" }}</span>
    <span v-if="author" class="package-card__by">by {{ author }}</span>
    <span class="package-card__what"
      ><template v-for="(p, i) in what" :key="i"
        ><code v-if="p.kind === 'code'">{{ p.text }}</code
        ><template v-else>{{ p.text }}</template></template
      ></span
    >
  </a>
</template>

<style scoped>
/* A control, not a prose link: doc-pages.css §7 colours and underlines `.vp-doc a` at (0,3,1), and
   at (0,4,1) on :hover and :visited. The doubled class plus the scope attribute puts each rule here
   one class above its match, so the tile keeps its ink and no underline in every state. */
.vp-doc a.package-card.package-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  height: 100%;
  box-sizing: border-box;
  padding: 14px 16px;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper-panel);
  color: var(--ink);
  text-decoration: none;
  transition: border-color var(--dur-press) var(--ease-out);
}
.vp-doc a.package-card.package-card:hover,
.vp-doc a.package-card.package-card:visited {
  color: var(--ink);
  text-decoration: none;
}
.vp-doc a.package-card.package-card:hover {
  border-color: color-mix(in srgb, var(--redline) 45%, var(--hairline));
}
.package-card:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.package-card__name {
  font-family: var(--font-mono);
  font-size: 0.95rem;
  font-weight: 600;
  overflow-wrap: anywhere;
  color: var(--ink);
}
.package-card__by {
  font-size: 0.82rem;
  color: var(--ink-muted);
}
.package-card__what {
  margin-top: 4px;
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--ink-muted);
}
.package-card__what code {
  font-size: 0.8rem;
}
@media (prefers-reduced-motion: reduce) {
  .vp-doc a.package-card.package-card {
    transition: none;
  }
}
</style>
