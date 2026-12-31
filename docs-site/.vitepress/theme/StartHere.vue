<script setup lang="ts">
// The last band: every way in, one tab each (DoorsCard.vue, from site-shared/doors.json). The hero's
// "claude.ai, VS Code and the rest" link lands on it (`#ways-in`).
import DoorsCard from "./components/DoorsCard.vue";
</script>

<template>
  <section class="start-here" aria-labelledby="start-title">
    <div class="start-here__inner">
      <h2 id="start-title" class="start-here__title">Start here</h2>
      <DoorsCard />
    </div>
  </section>
</template>

<style scoped>
.start-here {
  padding-block: clamp(48px, 7vw, 96px) 0;
}
.start-here__inner {
  max-width: 1152px;
  margin: 0 auto;
  padding-inline: 24px;
}
.start-here__title {
  margin: 0 0 clamp(16px, 2.5vw, 28px);
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 118;
  font-weight: 640;
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  color: var(--ink);
}
</style>
