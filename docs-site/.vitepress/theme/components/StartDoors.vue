<script setup lang="ts">
// /start: every door, one short section each, in doors.json's `order.start` (by friction, for
// the curious non-developer, PS-D2). Each door shows its short film first (films.json), then
// one sentence and the way in. The heading and the sentence are door-copy.json's; the link,
// URL, prompt or command is DoorBody's, from doors.json. site-markdown.mjs renders the
// /start.md copy from the same three files.
import COPY from "../door-copy.json";
import { START_ORDER } from "../doors";
import { SHORTS } from "../films";
import ClipFacade from "./ClipFacade.vue";
import DoorBody from "./DoorBody.vue";
</script>

<template>
  <section v-for="(id, i) in START_ORDER" :key="id" class="start-door" :data-door="id">
    <h2 :id="`door-${id}`" tabindex="-1">
      <span class="start-door__no">{{ i + 1 }}</span> {{ COPY[id].heading }}
    </h2>
    <ClipFacade class="start-door__film" :film="SHORTS[id]" vertical />
    <div class="start-door__way">
      <p>{{ COPY[id].body }}</p>
      <DoorBody :id="id" />
    </div>
  </section>
</template>

<style scoped>
.start-door {
  display: grid;
  grid-template-columns: 176px minmax(0, 1fr);
  column-gap: 32px;
  margin: 24px 0 0;
}
.start-door h2 {
  grid-column: 1 / -1;
}
.start-door__way > p:first-child {
  margin-top: 0;
}
.start-door__no {
  display: inline-block;
  min-width: 1.6em;
  font-family: var(--font-mono);
  color: var(--redline-ink);
}
@media (max-width: 560px) {
  .start-door {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 20px;
  }
  .start-door__film {
    max-width: 200px;
  }
}
</style>
