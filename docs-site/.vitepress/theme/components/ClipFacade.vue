<script setup lang="ts">
// One how-to film behind a click, on the same terms as FilmFacade: until the visitor presses
// play the page loads nothing from YouTube. The poster is a frame of the film that this site
// serves, and the player is the privacy-enhanced youtube-nocookie.com embed, inserted on click.
// With no JavaScript the button is a plain link to the video. `privacy.md` says the same.
import { computed, nextTick, ref } from "vue";
import { clock, type Film } from "../films";

const props = defineProps<{
  film: Film;
  /** A 9:16 Short; a film is 16:9. */
  vertical?: boolean;
  /** Where to start, in seconds. Changing it while playing moves the player there. */
  start?: number;
}>();

const playing = ref(false);
/** The player has drawn its first page: it fades in over the poster, never an empty frame. */
const loaded = ref(false);

const at = computed(() => props.start ?? 0);
const link = computed(() => `https://youtu.be/${props.film.id}${at.value ? `?t=${at.value}` : ""}`);
const embed = computed(
  () =>
    `https://www.youtube-nocookie.com/embed/${props.film.id}?autoplay=1&rel=0${at.value ? `&start=${at.value}` : ""}`,
);

/** Counts presses, so a second press on the same chapter starts the player there again. */
const run = ref(0);
const frame = ref<HTMLIFrameElement | null>(null);

/** Start the player (a chapter list calls this after it sets `start`); focus stays where it is. */
function play() {
  playing.value = true;
  run.value++;
  loaded.value = false;
}
/** The poster's own play button: it is gone once the player replaces it, so the focus goes to the player. */
async function press() {
  play();
  await nextTick();
  frame.value?.focus();
}
defineExpose({ play });
</script>

<template>
  <figure class="clip" :class="{ 'clip--vertical': vertical }">
    <div class="clip__frame">
      <!-- The poster stays under the player while YouTube loads it. -->
      <img class="clip__poster" :src="film.poster" alt="" loading="lazy" decoding="async" />
      <iframe
        v-if="playing"
        ref="frame"
        :key="`${at}-${run}`"
        :class="{ 'is-loaded': loaded }"
        :src="embed"
        :title="film.title"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin"
        @load="loaded = true"
      ></iframe>
      <!-- `plan-open`: a control, not a prose link, so doc-pages.css's prose-link rules leave it be. -->
      <a
        v-else
        class="clip__facade plan-open"
        :href="link"
        target="_blank"
        rel="noopener"
        :aria-label="`Play the film: ${film.title} (${clock(film.seconds)}, YouTube)`"
        @click.prevent="press"
      >
        <span class="clip__play" aria-hidden="true">▶</span>
        <span class="clip__len" aria-hidden="true">{{ clock(film.seconds) }}</span>
      </a>
    </div>
    <figcaption class="clip__cap">
      <slot>{{ film.title }}</slot>
    </figcaption>
  </figure>
</template>

<style scoped>
.clip {
  margin: 0;
}
.clip__frame {
  position: relative;
  aspect-ratio: 16 / 9;
  border: 1px solid var(--hairline);
  border-radius: 3px;
  background: var(--paper);
  overflow: hidden;
}
.clip--vertical .clip__frame {
  aspect-ratio: 9 / 16;
}
.clip__frame iframe,
.clip__facade,
.clip__poster {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
}
.clip__poster {
  object-fit: cover;
}
.clip__facade {
  display: flex;
  align-items: center;
  justify-content: center;
}
.clip__frame iframe {
  opacity: 0;
  transition: opacity var(--dur-base) var(--ease-out);
}
.clip__frame iframe.is-loaded {
  opacity: 1;
}
.clip__play {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--redline-ink);
  color: var(--paper-panel);
  font-size: 20px;
  padding-left: 4px;
  transition: background-color var(--dur-press) var(--ease-out);
}
.clip__facade:hover .clip__play {
  background: var(--redline);
}
.clip__facade:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: -4px;
}
.clip__len {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 1px 6px;
  border-radius: 2px;
  background: var(--ink);
  color: var(--paper-panel);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.5;
}
.clip__cap {
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ink-muted);
}
</style>
