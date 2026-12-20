<script setup lang="ts">
// The /words page's cards: each word, its one picture and its one sentence (card RM9.235, rulings
// RM-D312 and RM-D314: show, do not tell). Everything comes from the generated words-data.js, which
// sync-docs.mjs writes from docs-site/words.mjs: the words and sentences, the pictures the compiler
// drew of the one small house, its source text, the finding the check card quotes and the export
// formats. Nothing here compiles: each picture is a static file, and the page registers this
// component locally, so no other route loads the data. site-markdown.mjs renders the same cards for
// the raw /words.md.
import { highlightArch } from "../arch-highlight.js";
import { WORDS_PAGE } from "../words-data.js";

const CARDS = WORDS_PAGE.cards;
/** Pictures that can be on the first screen load at once; the rest when they come near. */
const EAGER = 3;
</script>

<template>
  <ol class="words">
    <li v-for="(c, i) in CARDS" :id="c.key" :key="c.key" class="word" :class="`word--${c.show}`">
      <h2 class="word__title">{{ c.word }}</h2>
      <figure class="word__pic">
        <!-- Everything highlightArch emits is escaped. The compile card's copy is a picture of the text
             the source card already gives in full, so a screen reader hears it once. -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <pre v-if="c.source" class="word__src" :aria-hidden="c.show === 'compile' ? 'true' : undefined"><code v-html="highlightArch(c.source)"></code></pre>
        <span v-if="c.show === 'compile'" class="word__arrow" aria-hidden="true">→</span>
        <img
          class="word__img"
          :src="c.picture.src"
          :alt="c.alt"
          :width="c.picture.width"
          :height="c.picture.height"
          :loading="i < EAGER ? 'eager' : 'lazy'"
          decoding="async"
        />
        <p v-if="c.message" class="word__msg"><span class="word__mark" aria-hidden="true">!</span>{{ c.message }}</p>
        <ul v-if="c.formats" class="word__formats">
          <li v-for="f in c.formats" :key="f.id" class="word__format">
            <span class="word__ext">{{ f.id.toUpperCase() }}</span>
            <span class="word__what">{{ f.name }}</span>
          </li>
        </ul>
      </figure>
      <p class="word__text">{{ c.sentence }}</p>
    </li>
  </ol>
</template>

<style scoped>
.words {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
  gap: clamp(40px, 5vw, 56px) 24px;
  margin: clamp(28px, 4vw, 40px) 0 0;
  padding: 0;
  list-style: none;
}
.word {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  min-width: 0;
}
/* The source text needs the row's width to stay readable, and the compile card two columns for its
   text, arrow and drawing; below 640px there is one column, which each fills anyway. */
.word--source {
  grid-column: 1 / -1;
}
@media (min-width: 640px) {
  .word--compile {
    grid-column: span 2;
  }
}
.word__title {
  margin: 0 0 12px;
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 112;
  font-size: 1.35rem;
  font-weight: 640;
  line-height: 1.2;
  letter-spacing: 0;
  color: var(--ink);
}
/* A card's word is not a section rule: no witness ticks (doc-pages.css draws them on h2). */
.word__title::before,
.word__title::after {
  content: none;
}
.word__pic {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 12px;
  border: 1px solid var(--hairline);
  border-radius: 4px;
  background: var(--paper-panel);
}
/* A drawing alone fills its frame; the drawing's own page is its ground. */
.word--plan .word__pic,
.word--part .word__pic {
  padding: 0;
  overflow: hidden;
}
.word__img {
  display: block;
  width: 100%;
  height: auto;
  min-width: 0;
}
/* The source text keeps every statement on one line: its column takes the width the longest line
   needs, the drawing the rest; where the row is narrower than that, the text scrolls inside its box
   rather than breaking a statement. */
.word--source .word__pic {
  display: grid;
  grid-template-columns: minmax(0, max-content) minmax(160px, 1fr);
  align-items: center;
}
.word--source .word__src {
  white-space: pre;
  overflow-wrap: normal;
  overflow-x: auto;
}
.word--compile .word__pic {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1.3fr);
  align-items: center;
}
@media (max-width: 640px) {
  .word--source .word__pic,
  .word--compile .word__pic {
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
  }
  .word--source .word__src {
    justify-self: stretch;
  }
  .word--compile .word__arrow {
    transform: rotate(90deg);
  }
}
.word__src {
  margin: 0;
  padding: 12px;
  border-radius: 3px;
  background: var(--src-surface);
  color: var(--src-fg);
  font-family: var(--font-mono);
  font-size: 0.78rem;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
/* In the compile card the text is a small page turning into the drawing, not a block to read. */
.word--compile .word__src {
  padding: 8px;
  font-size: 0.42rem;
  line-height: 1.45;
}
.word__arrow {
  font-size: 1.4rem;
  color: var(--ink-muted);
}
.word__msg {
  display: flex;
  gap: 8px;
  align-items: baseline;
  margin: 0;
  padding: 8px 10px;
  border-left: 3px solid var(--redline);
  background: var(--src-surface);
  font-size: 0.9rem;
  line-height: 1.4;
  color: var(--ink);
}
.word__mark {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 1.2em;
  height: 1.2em;
  border-radius: 50%;
  background: var(--redline);
  color: var(--paper-panel);
  font-size: 0.8em;
  font-weight: 700;
}
.word__formats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.word__format {
  display: flex;
  gap: 6px;
  align-items: baseline;
  margin: 0;
  padding: 3px 8px;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper);
  font-size: 0.8rem;
  line-height: 1.35;
}
.word__ext {
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--ink);
}
.word__what {
  color: var(--ink-muted);
}
.word__text {
  margin: 12px 0 0;
  max-width: 40ch;
  font-size: 0.95rem;
  line-height: 1.55;
  color: var(--ink-muted);
}
</style>
