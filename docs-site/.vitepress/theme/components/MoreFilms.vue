<script setup lang="ts">
// The short films about a task instead of a door, each with the docs page on the same task.
// Everything shown comes from films.json; site-markdown.mjs renders the /start.md copy from it.
import { MORE_FILMS } from "../films";
import ClipFacade from "./ClipFacade.vue";
</script>

<template>
  <div class="more-films">
    <ClipFacade v-for="f in MORE_FILMS" :key="f.id" :film="f" vertical>
      <a v-if="f.page" :href="f.page">{{ f.title }}&nbsp;→</a>
      <template v-else>{{ f.title }}</template>
    </ClipFacade>
  </div>
</template>

<style scoped>
.more-films {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 176px));
  gap: 28px;
  margin: 24px 0 0;
}
@media (max-width: 560px) {
  .more-films {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px;
  }
}
</style>
