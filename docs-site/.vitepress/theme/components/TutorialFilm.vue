<script setup lang="ts">
// The beginner tutorial with its chapters beside it. Pressing a chapter starts the player
// there; with no JavaScript each chapter is a plain link to that point of the video. The id,
// the length and every chapter come from films.json; site-markdown.mjs renders the /start.md
// copy from the same file.
import { ref } from "vue";
import { clock, TUTORIAL } from "../films";
import ClipFacade from "./ClipFacade.vue";

const start = ref(0);
/** The chapter the visitor last started from; the player gives no position back, so it is not "current". */
const started = ref<number | null>(null);
const player = ref<InstanceType<typeof ClipFacade> | null>(null);

function jump(at: number) {
  start.value = at;
  started.value = at;
  void player.value?.play();
}
</script>

<template>
  <div class="tutorial">
    <ClipFacade ref="player" :film="TUTORIAL" :start="start">
      {{ TUTORIAL.title }} · the player loads from YouTube when you press play.
    </ClipFacade>
    <ol class="tutorial__chapters" aria-label="Chapters">
      <li v-for="c in TUTORIAL.chapters" :key="c.at">
        <!-- `plan-open`: a control, not a prose link, so doc-pages.css's prose-link rules leave it be. -->
        <a
          class="plan-open"
          :class="{ 'is-started': started === c.at }"
          :href="`https://youtu.be/${TUTORIAL.id}?t=${c.at}`"
          target="_blank"
          rel="noopener"
          @click.prevent="jump(c.at)"
        >
          <span class="tutorial__at">{{ clock(c.at) }}</span>
          <span>{{ c.title }}</span>
        </a>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.tutorial {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 232px;
  gap: 24px;
  align-items: start;
  margin: 24px 0 0;
}
.tutorial__chapters {
  list-style: none;
  margin: 0;
  padding: 0;
  font-size: 13.5px;
  line-height: 1.35;
}
.tutorial__chapters li {
  margin: 0;
}
.tutorial__chapters a {
  display: flex;
  gap: 10px;
  padding: 3px 6px;
  border-radius: 2px;
  color: var(--ink);
  font-weight: 400;
  text-decoration: none;
}
.tutorial__chapters a:visited {
  color: var(--ink);
}
.tutorial__chapters a:hover,
.tutorial__chapters a.is-started {
  background: var(--paper-panel);
  color: var(--redline-ink);
}
.tutorial__chapters a:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 1px;
}
.tutorial__at {
  flex: 0 0 3.2em;
  font-family: var(--font-mono);
  color: var(--ink-muted);
}
@media (max-width: 720px) {
  .tutorial {
    grid-template-columns: minmax(0, 1fr);
  }
  .tutorial__chapters {
    columns: 2;
    column-gap: 16px;
  }
}
</style>
