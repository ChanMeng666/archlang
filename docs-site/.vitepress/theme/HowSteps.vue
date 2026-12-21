<script setup lang="ts">
// How: four picture tiles, then the doors card and the film. Each tile is a small pictogram drawn
// with the brand's tokens, a title and a body of a dozen words at most, in plain language (RM-D312,
// RM-D314). The four titles are a caption of the steps, never a slogan (RM-D313): they stay here,
// out of the hero, the page title and every meta. site-markdown.mjs reads STEPS and NOTE for /index.md.
import DoorsCard from "./components/DoorsCard.vue";
import FilmFacade from "./components/FilmFacade.vue";
import { HOME } from "./home-data.js";

const STEPS = [
  {
    title: "You ask",
    body: "Say what you want: the rooms, their sizes, what opens where.",
  },
  {
    title: "Your AI writes",
    body: "It writes the plan as a short ArchLang text file.",
  },
  {
    title: "ArchLang draws and checks",
    body: "A dimensioned drawing, each room's area, and any problems found.",
  },
  {
    title: "You decide",
    body: "Keep it, or ask for a change and see what moved.",
  },
] as const;

/** The formats, in small print under the tiles: the PNG nuance is part of the sentence. */
const NOTE =
  "A dimensioned drawing in SVG, PDF or DXF, or PNG with one optional download; the same text gives the same file every time.";
</script>

<template>
  <section class="how" aria-labelledby="how-title">
    <div class="how__inner">
      <h2 id="how-title" class="how__title">How it works</h2>
      <ol class="how__steps">
        <li v-for="(s, i) in STEPS" :key="s.title" class="how__step">
          <svg class="how__pic" viewBox="0 0 64 48" aria-hidden="true" focusable="false">
            <template v-if="i === 0">
              <!-- A speech bubble. -->
              <path class="how__line" d="M10 8h44a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H28l-10 8v-8h-8a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4z" />
              <path class="how__line how__line--soft" d="M16 17h32M16 24h22" />
            </template>
            <template v-else-if="i === 1">
              <!-- A short text file. -->
              <path class="how__line" d="M16 4h24l10 10v30H16z" />
              <path class="how__line" d="M40 4v10h10" />
              <path class="how__line how__line--soft" d="M22 22h20M22 28h14M22 34h18" />
            </template>
            <template v-else-if="i === 2">
              <!-- A plan with a tick. -->
              <path class="how__wall" d="M8 6h40v36H8z" />
              <path class="how__line" d="M28 6v14M8 22h20v20M28 30h20" />
              <circle class="how__mark-bg" cx="50" cy="38" r="9" />
              <path class="how__mark" d="M45.5 38.2l3 3 6-6.2" />
            </template>
            <template v-else>
              <!-- Two options, one chosen. -->
              <path class="how__line how__line--soft" d="M4 10h24v26H4z" />
              <path class="how__line how__line--soft" d="M4 22h12v14" />
              <path class="how__chosen" d="M36 10h24v26H36z" />
              <path class="how__line" d="M48 10v12h12" />
              <path class="how__mark" d="M41.5 42.2l3 3 6-6.2" />
            </template>
          </svg>
          <h3 class="how__step-title">{{ s.title }}</h3>
          <p class="how__step-body">{{ s.body }}</p>
        </li>
      </ol>
      <p class="how__note">{{ NOTE }}</p>
      <!-- One link line where a new reader meets these words, to each word in a picture (/words). -->
      <p class="how__words"><a href="/words">New to these words? See them in pictures&nbsp;→</a></p>
      <!-- And one beside it, to every feature in a picture (/features). -->
      <p class="how__features"><a href="/features">See what it can do, in pictures&nbsp;→</a></p>
      <div class="how__doors">
        <DoorsCard />
        <FilmFacade :poster="HOME.check.cleared" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.how {
  /* Tighter band (RM9.237): keep PS §4 order, shorten the stack with doors+film side by side. */
  padding-block: clamp(48px, 7vw, 96px) 0;
}
.how__inner {
  max-width: 1152px;
  margin: 0 auto;
  padding-inline: 24px;
}
.how__title {
  margin: 0 0 clamp(20px, 3vw, 32px);
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 118;
  font-weight: 640;
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  color: var(--ink);
}
.how__steps {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: clamp(20px, 3vw, 40px);
  margin: 0;
  padding: 0;
  list-style: none;
}
@media (max-width: 900px) {
  .how__steps {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 480px) {
  .how__steps {
    grid-template-columns: 1fr;
  }
}
.how__step {
  margin: 0;
  padding: 0;
}
.how__pic {
  display: block;
  width: 64px;
  height: 48px;
  margin-bottom: 14px;
  overflow: visible;
}
.how__line,
.how__wall,
.how__chosen,
.how__mark {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.how__line {
  stroke: var(--ink);
  stroke-width: 2;
}
.how__line--soft {
  stroke: var(--ink-muted);
  stroke-width: 1.5;
}
.how__wall {
  stroke: var(--ink);
  stroke-width: 3;
}
.how__chosen {
  stroke: var(--redline-ink);
  stroke-width: 2.5;
}
.how__mark-bg {
  fill: var(--paper);
  stroke: var(--redline-ink);
  stroke-width: 2;
}
.how__mark {
  stroke: var(--redline-ink);
  stroke-width: 2.5;
}
.how__step-title {
  margin: 0 0 6px;
  border: 0;
  padding: 0;
  font-family: var(--font-body);
  font-size: 1.05rem;
  font-weight: 650;
  line-height: 1.3;
  color: var(--ink);
}
.how__step-body {
  margin: 0;
  max-width: 28ch;
  font-size: 0.95rem;
  line-height: 1.55;
  color: var(--ink-muted);
}
.how__note {
  margin: clamp(20px, 3vw, 28px) 0 0;
  max-width: 62ch;
  font-size: 0.85rem;
  line-height: 1.5;
  color: var(--ink-muted);
}
.how__words,
.how__features {
  margin: 8px 0 0;
  font-size: 0.85rem;
  line-height: 1.5;
}
.how__features {
  margin: 4px 0 clamp(28px, 4vw, 40px);
}
.how__words a,
.how__features a {
  color: var(--redline-ink);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.how__words a:hover,
.how__features a:hover {
  color: var(--redline-ink);
}
.how__doors {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: clamp(16px, 2.5vw, 28px);
  align-items: start;
}
@media (min-width: 900px) {
  /* Doors card beside the film: one denser band instead of a stacked 1.9 screens (RM9.237). */
  .how__doors {
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
    gap: clamp(20px, 3vw, 36px);
  }
}
.how__doors :deep(.film) {
  width: 100%;
  max-width: 720px;
  margin: 0;
}
@media (min-width: 900px) {
  .how__doors :deep(.film) {
    max-width: none;
  }
}
</style>
