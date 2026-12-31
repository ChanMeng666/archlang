<script setup lang="ts">
// The home gallery: six furnished plans from the showcase set (examples/showcase/, card SR4),
// each drawing a door into the playground. The drawing, the link and the facts line all derive
// from the one `example` name, so a card cannot show one plan and open another
// (homepage-links.spec.ts decodes every link). Captions are plain words, at most 20
// (test/docs-home-copy.test.ts). These are the repository's own plans: the archlang-showcase
// repository's plans appear on /showcase, not here.
//
// A card whose plan has a 3D preview in public/3d/manifest.json (ASSETS_3D, card X6) swaps its
// drawing for the preview's poster on hover or focus of its link, and its "3D" badge toggles the
// swap for a tap or a key. The drawing stays the card's picture; the poster lies over it, lazy.
// When any card has a poster, the limits line (PS-D12, `PREVIEW_LIMITS`) sits under the grid.
//
// A card whose plan has a static page on the playground (EXAMPLE_PAGES, from EXAMPLE_ROWS through
// sync-docs.mjs) also links that page as a plain href: the drawing, its source and its facts in
// served bytes, which a crawler can follow and a `#z=` link is not.
//
// A card's picture is the plan's drawing alone (HOME_DRAWINGS: `compile(…, { drawingOnly: true })`,
// card SR4c), so the plan fills the card instead of a corner of an A3 sheet. sync-docs.mjs writes
// one for each plan this PLANS table names. The full sheet stays one click away, on the plan's
// "Plan and source" page.
import { reactive } from "vue";
import { EXAMPLE_PAGES } from "./example-pages-data.js";
import { EXAMPLE_LINKS } from "./examples-data.js";
import { EXAMPLE_FACTS, HOME_DRAWINGS } from "./home-data.js";
import { areaText, count } from "./facts-text.js";
import { ASSETS_3D, PREVIEW } from "./three-d-data.js";

// A card reads its plan's facts and link, so it names a plan both tables hold (both cover the
// top-level examples and the showcase set since card SR4).
type ExampleName = keyof typeof EXAMPLE_FACTS & keyof typeof EXAMPLE_LINKS;
type Poster = (typeof ASSETS_3D)[number]["poster"];

const POSTERS: ReadonlyMap<string, Poster> = new Map(ASSETS_3D.map((a) => [a.name, a.poster]));
const PAGES: ReadonlyMap<string, string> = new Map(Object.entries(EXAMPLE_PAGES));
/** The cards whose badge is pressed. */
const shown = reactive<Record<string, boolean>>({});

const PLANS: ReadonlyArray<{ example: ExampleName; caption: string }> = [
  { example: "courtyard-home", caption: "A single-storey family house wrapped round a paved courtyard with a rill pool." },
  { example: "renovation", caption: "A 1960s flat drawn for its works: the walls that come out dashed, the new walls solid." },
  { example: "cafe-bakery", caption: "A street-corner café with its bakery on show behind the service bar, and a pavement terrace." },
  { example: "studio-office", caption: "A small architecture practice on a column grid, its open studio on the south light." },
  { example: "health-centre", caption: "A community health centre: reception and waiting at one end, eight consulting rooms along one corridor." },
  { example: "library-pavilion", caption: "The ground floor of a two-storey library round a double-height circular reading room." },
];
</script>

<template>
  <section class="home-gallery" aria-labelledby="home-gallery-title">
    <div class="home-gallery__inner">
      <h2 id="home-gallery-title" class="home-gallery__title">Plans written in ArchLang</h2>
      <p class="home-gallery__note">
        Selected examples, not a benchmark. Every one is a text file in the repository;
        <a href="/examples">all the examples</a> · <a href="/gallery">plans written by an AI agent</a>.
      </p>
      <ul class="home-gallery__grid">
        <li v-for="p in PLANS" :key="p.example" class="home-gallery__item">
          <div class="home-gallery__card" :data-show="shown[p.example] ? '3d' : 'plan'">
            <a class="home-gallery__open plan-open" :href="EXAMPLE_LINKS[p.example]" target="_blank" rel="noopener">
              <span class="home-gallery__art">
                <img data-role="plan" :src="HOME_DRAWINGS[p.example]" :alt="`${p.caption} Compiled from ${p.example}.arch.`" loading="lazy" />
                <picture
                  v-if="POSTERS.get(p.example)"
                  class="home-gallery__3d"
                  :aria-hidden="shown[p.example] ? undefined : 'true'"
                >
                  <source :srcset="POSTERS.get(p.example)?.webp" type="image/webp" />
                  <img
                    :src="POSTERS.get(p.example)?.png"
                    :width="POSTERS.get(p.example)?.width"
                    :height="POSTERS.get(p.example)?.height"
                    :alt="`The 3D preview of ${p.example}.arch, from the same source.`"
                    loading="lazy"
                    decoding="async"
                  />
                </picture>
              </span>
              <span class="home-gallery__cta">Open in Playground&nbsp;↗</span>
            </a>
            <button
              v-if="POSTERS.get(p.example)"
              type="button"
              class="home-gallery__badge"
              :aria-pressed="shown[p.example] ? 'true' : 'false'"
              :aria-label="`Show the 3D preview of ${p.example}.arch`"
              @click="shown[p.example] = !shown[p.example]"
            >
              3D
            </button>
          </div>
          <p class="home-gallery__cap">{{ p.caption }}</p>
          <p class="home-gallery__facts">
            {{ p.example }}.arch · {{ count(EXAMPLE_FACTS[p.example].rooms, "room") }} ·
            {{ areaText(EXAMPLE_FACTS[p.example].net_floor_area_m2, EXAMPLE_FACTS[p.example].floor_area_m2) }}
          </p>
          <p v-if="PAGES.get(p.example)" class="home-gallery__page">
            <a class="example-page" :href="PAGES.get(p.example)" :aria-label="`Plan and source: ${p.example}.arch`"
              >Plan and source →</a
            >
          </p>
        </li>
      </ul>
      <p v-if="PLANS.some((p) => POSTERS.has(p.example))" class="home-gallery__limits">{{ PREVIEW.limits }}</p>
    </div>
  </section>
</template>

<style scoped>
.home-gallery {
  /* Tighter gallery band (RM9.237): same six cards, less vertical padding and art height. */
  padding-block: clamp(48px, 7vw, 96px) 0;
}
.home-gallery__inner {
  max-width: 1152px;
  margin: 0 auto;
  padding-inline: 24px;
}
.home-gallery__title {
  margin: 0;
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 118;
  font-weight: 640;
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  color: var(--ink);
}
.home-gallery__note {
  max-width: 68ch;
  margin: 8px 0 clamp(14px, 2vw, 20px);
  font-size: 14px;
  color: var(--ink-muted);
}
.home-gallery__grid {
  display: grid;
  /* Six cards in one denser row on a wide screen (RM9.237); wrap below. */
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: clamp(10px, 1.5vw, 16px);
  margin: 0;
  padding: 0;
  list-style: none;
}
@media (max-width: 1100px) {
  .home-gallery__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(12px, 2vw, 20px);
  }
}
@media (max-width: 900px) {
  .home-gallery__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.home-gallery__item {
  margin: 0;
}
.home-gallery__open {
  position: relative;
  display: block;
  border: 1px solid var(--hairline);
  border-radius: 2px;
  background: var(--paper-panel);
  text-decoration: none;
  transition: border-color var(--dur-press) var(--ease-out);
}
.home-gallery__open:hover {
  border-color: color-mix(in srgb, var(--redline) 45%, var(--hairline));
}
.home-gallery__open:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.home-gallery__card {
  position: relative;
}
.home-gallery__art {
  position: relative;
  display: block;
}
.home-gallery__art > img {
  display: block;
  width: 100%;
  height: 140px;
  padding: 8px;
  object-fit: contain;
}
@media (max-width: 1100px) {
  .home-gallery__art > img {
    height: 160px;
    padding: 10px;
  }
}
@media (max-width: 560px) {
  .home-gallery__art > img {
    height: 144px;
  }
}
/* The 3D poster lies over the drawing: shown on hover or focus of the card's link, or while the
   badge is pressed. */
.home-gallery__3d,
.home-gallery__3d img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.home-gallery__3d {
  background: var(--paper-panel);
  opacity: 0;
  transition: opacity var(--dur-fast-out) var(--ease-in);
}
.home-gallery__open:hover .home-gallery__3d,
.home-gallery__open:focus-visible .home-gallery__3d,
.home-gallery__card[data-show="3d"] .home-gallery__3d {
  opacity: 1;
  transition: opacity var(--dur-fast) var(--ease-out);
}
.home-gallery__badge {
  position: absolute;
  top: 8px;
  right: 8px;
  min-width: 44px;
  min-height: 32px;
  padding: 4px 10px;
  border: 1px solid var(--hairline);
  border-radius: 2px;
  background: var(--paper);
  font-family: var(--font-display);
  font-variation-settings: "wdth" 88;
  font-weight: 600;
  font-size: 11px;
  letter-spacing: 0.1em;
  color: var(--redline-ink);
  cursor: pointer;
}
.home-gallery__badge[aria-pressed="true"] {
  border-color: var(--redline-ink);
  background: var(--redline-ink);
  color: #fff;
}
.home-gallery__badge:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.home-gallery__cta {
  display: block;
  padding: 7px 12px;
  border-top: 1px solid var(--hairline);
  font-family: var(--font-display);
  font-variation-settings: "wdth" 88;
  font-weight: 600;
  font-size: 10.5px;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--redline-ink);
}
.home-gallery__cap {
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ink-muted);
}
.home-gallery__limits {
  margin: 16px 0 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ink-muted);
}
/* A phone shows the six cards as one row to swipe, the next one always in sight, not six screens' worth
   of column (RM9.880). The row scrolls, never the page; its padding leaves room for a focus outline. */
@media screen and (max-width: 560px) {
  .home-gallery__grid {
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: min(78%, 300px);
    gap: 14px;
    margin-inline: -24px;
    padding: 4px 24px 10px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    scroll-padding-inline: 24px;
  }
  .home-gallery__item {
    scroll-snap-align: start;
  }
  /* The line shows whenever a poster does (a pressed badge, hover or focus); the band above says it too. */
  .home-gallery__inner:not(
      :has(
        [data-show="3d"],
        .home-gallery__open:hover .home-gallery__3d,
        .home-gallery__open:focus-visible .home-gallery__3d
      )
    )
    .home-gallery__limits {
    display: none;
  }
  .home-gallery__note,
  .home-gallery__facts,
  .home-gallery__page {
    line-height: 1.5;
  }
}
.home-gallery__facts {
  margin: 2px 0 0;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--ink-muted);
}
.home-gallery__page {
  margin: 2px 0 0;
  font-size: 12.5px;
}
@media (prefers-reduced-motion: reduce) {
  .home-gallery__open,
  .home-gallery__3d {
    transition: none;
  }
}
</style>
