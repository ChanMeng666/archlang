<script setup lang="ts">
// "Reads its own plans" — the SHEET world showing that ArchLang is not just a
// renderer: the same source that draws the plan (left) also answers questions
// about it (right). describe() returns a room schedule, areas, adjacency, an
// access graph and circulation facts as data — image-free — so an agent can
// verify intent without ever looking at a picture. Compiled at setup (compile is
// isomorphic) so the drawing and the schedule are in the SSR HTML.
import { compile, describe } from "archlang";
import { EXAMPLES, EXAMPLE_LINKS } from "./examples-data.js";

// The plan this band reads its own facts from — examples/showcase/city-apartment.arch (the
// showcase set, card SR4), synced into examples-data.js by sync-docs.mjs, so the drawing and
// the schedule beside it can never drift from the file the docs gallery ships. A one-bedroom
// flat: few enough rooms that the derived table fits in a band beside the drawing, with a real
// fit-out behind every room.
const PLAN = "city-apartment";
const SRC: string = EXAMPLES[PLAN];
// The same plan, as a playground permalink minted at build time by sync-docs.mjs —
// so a reader who has just seen what describe() says about this drawing can open the
// source that produced BOTH. One name (PLAN) drives the drawing, the facts and the link.
const PLAN_LINK: string = EXAMPLE_LINKS[PLAN];

// The drawing alone (`drawingOnly`, card SR4c): the room schedule beside it is the
// band's table, so the sheet's own title block and tables are left off the inlined drawing.
const svg = compile(SRC, { noCache: true, drawingOnly: true }).svg;
// NB no `noCache` here: `describe()` takes `DescribeOptions` (plugins/world/tolerance)
// and has no result cache to bypass — it re-derives from `parse()`, whose memo is keyed
// on the source text, so the same source always yields the same facts. The option was an
// ignored excess property; the first vue-tsc pass over this file caught it.
const facts = describe(SRC);
const rooms = facts.rooms;
const totals = facts.totals;
// Read off the access graph, never written as a claim.
const allReachable = facts.access.rooms.every((r) => r.reachable);
</script>

<template>
  <section class="facts">
   <div class="facts__inner">
    <div class="facts__intro">
      <p class="facts__eyebrow">Facts from the same text</p>
      <h2 class="facts__title">Reads its own plans</h2>
      <p class="facts__lede">Every plan comes with its rooms, their areas and how they connect.</p>
    </div>

    <!-- The drawing, its schedule and the long sentence, one layer down (RM-D314). -->
    <details class="facts__fold">
    <summary>See a plan and the room schedule it gives</summary>
    <p class="facts__detail">
      A plan compiles to a drawing and to <em>facts</em>: <code>describe()</code> returns rooms,
      areas, adjacency and an access graph, and <code>lint()</code> says what is wrong. An agent reads
      them without an image.
    </p>
    <div class="facts__split">
      <!-- The drawing -->
      <figure class="facts__plan">
        <figcaption class="facts__plan-cap">{{ facts.plan.toUpperCase() }} · A-201 · SCALE {{ facts.scale ?? "—" }}</figcaption>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="facts__plan-svg" v-html="svg"></div>
        <a class="facts__open plan-open" :href="PLAN_LINK" target="_blank" rel="noopener">
          <span class="facts__open-file">{{ PLAN }}.arch</span>
          <span class="facts__open-cta">Open in Playground&nbsp;&#8599;</span>
        </a>
      </figure>

      <!-- The schedule it derives from the same source -->
      <div class="facts__schedule">
        <div class="facts__schedule-head">
          <span>Room schedule</span>
          <span class="facts__schedule-src">← describe()</span>
        </div>
        <table class="schedule">
          <thead>
            <tr>
              <th scope="col">Room</th>
              <th scope="col">Use</th>
              <th scope="col" class="num">Area</th>
              <th scope="col" class="num">Adj.</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rooms" :key="r.id">
              <th scope="row">{{ r.label }}</th>
              <td class="use">{{ r.uses.join(", ") || "—" }}</td>
              <td class="num">{{ r.area_m2 }} m²</td>
              <td class="num">{{ r.adjacent.length }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td class="use">{{ totals.rooms }} rooms</td>
              <td class="num">{{ totals.floor_area_m2 }} m²</td>
              <td class="num">{{ totals.doors + totals.windows }}</td>
            </tr>
          </tfoot>
        </table>
        <p class="facts__foot">
          {{ totals.doors }} doors · {{ totals.windows }} windows ·
          {{ facts.access.hasEntrance ? "an entrance" : "no entrance" }} ·
          {{ allReachable ? "every room reachable" : "a room cannot be reached" }}
        </p>
      </div>
    </div>
    </details>
   </div>
  </section>
</template>

<style scoped>
.facts {
  padding-block: clamp(72px, 10vw, 128px);
}
.facts__inner {
  max-width: 1152px;
  margin: 0 auto;
  padding-inline: 24px;
}
.facts__intro {
  max-width: 46rem;
}
.facts__eyebrow {
  margin: 0 0 12px;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 86;
  font-weight: 600;
  font-size: 11px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--redline-ink);
}
.facts__title {
  margin: 0;
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 122;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  font-size: clamp(1.9rem, 3.6vw, 2.8rem);
  color: var(--ink);
}
.facts__lede {
  margin: 18px 0 0;
  font-family: var(--font-body);
  font-size: 1.02rem;
  line-height: 1.65;
  color: var(--ink-muted);
}
.facts__fold {
  margin-top: 18px;
}
.facts__fold > summary {
  display: flex;
  align-items: baseline;
  gap: 8px;
  list-style: none;
  cursor: pointer;
  font-size: 0.9rem;
  color: var(--ink-muted);
}
.facts__fold > summary::-webkit-details-marker {
  display: none;
}
.facts__fold > summary::before {
  content: "+";
  width: 1ch;
  font-family: var(--font-mono);
  color: var(--redline-ink);
}
.facts__fold[open] > summary::before {
  content: "−";
}
.facts__fold > summary:hover {
  color: var(--ink);
}
.facts__fold > summary:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.facts__detail {
  max-width: 62ch;
  margin: 14px 0 0;
  font-size: 0.98rem;
  line-height: 1.6;
  color: var(--ink-muted);
}
.facts__detail code,
.facts__lede code {
  /* neutralise the .vp-doc inline-code chip in this branded section */
  font-family: var(--font-mono);
  font-size: 0.9em;
  color: var(--ink);
  background: transparent;
  padding: 0;
  border-radius: 0;
}

.facts__split {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: clamp(24px, 4vw, 48px);
  margin-top: clamp(32px, 5vw, 52px);
  align-items: start;
}
@media (max-width: 767px) {
  .facts__split {
    grid-template-columns: 1fr;
  }
}

/* ── The plan (a real sheet) ─────────────────────────────────────────────── */
.facts__plan {
  margin: 0;
  background: var(--paper-panel);
  border: 1px solid var(--hairline);
  box-shadow: 0 14px 34px -26px rgb(28 36 48 / 40%);
}
.facts__plan-cap {
  padding: 9px 14px;
  border-bottom: 1px solid var(--hairline);
  font-family: var(--font-display);
  font-variation-settings: "wdth" 86;
  font-weight: 600;
  font-size: 10.5px;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
/* The figure's bottom rule, matching the caption above it — the drawing sits between
   two title-block strips, and the lower one is the way into the source. Same shape as
   SheetGrid's .card__open; both carry `.plan-open`, which doc-pages.css §7 excludes
   from the prose-link colour/underline rules. */
.facts__open {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 14px;
  border-top: 1px solid var(--hairline);
  font-family: var(--font-display);
  font-variation-settings: "wdth" 88;
  font-weight: 600;
  font-size: 10.5px;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--ink-muted);
  text-decoration: none;
  transition:
    color var(--dur-press) var(--ease-out),
    background-color var(--dur-press) var(--ease-out);
}
.facts__open-file {
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0;
  text-transform: none;
}
.facts__open-cta {
  flex: none;
  color: var(--redline-ink);
  white-space: nowrap;
}
.facts__open:hover {
  color: var(--ink);
  background: color-mix(in srgb, var(--redline) 7%, transparent);
}
.facts__open:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: -2px;
}
@media (prefers-reduced-motion: reduce) {
  .facts__open {
    transition: none;
  }
}

.facts__plan-svg {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
}
.facts__plan-svg :deep(svg) {
  width: 100%;
  height: auto;
  max-height: 420px;
}

/* ── The schedule ────────────────────────────────────────────────────────── */
.facts__schedule {
  min-width: 0;
}
.facts__schedule-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 2px solid var(--ink);
  font-family: var(--font-display);
  font-variation-settings: "wdth" 100;
  font-weight: 600;
  font-size: 13px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink);
}
.facts__schedule-src {
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0;
  text-transform: none;
  color: var(--redline-ink);
}
.schedule {
  display: table; /* override .vp-doc table { display: block } */
  width: 100%;
  margin: 0;
  border-collapse: collapse;
  font-family: var(--font-body);
}
.schedule tr {
  border: 0; /* override .vp-doc tr border-top */
}
.schedule thead tr,
.schedule tbody tr,
.schedule tfoot tr {
  background: transparent; /* override .vp-doc tr / tr:nth-child(2n) striping */
}
.schedule th,
.schedule td {
  padding: 9px 10px;
  border: 0; /* clear .vp-doc th,td 4-side box */
  border-bottom: 1px solid var(--hairline);
  background: transparent;
  text-align: left;
  font-size: 13.5px;
  line-height: 1.35;
}
.schedule thead th {
  font-family: var(--font-display);
  font-variation-settings: "wdth" 86;
  font-weight: 600;
  font-size: 10.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.schedule tbody th[scope="row"] {
  font-weight: 600;
  color: var(--ink);
}
.schedule .use {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--ink-muted);
}
.schedule .num {
  text-align: right;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}
.schedule tfoot th,
.schedule tfoot td {
  border-bottom: 0;
  border-top: 2px solid var(--ink);
  font-weight: 600;
  color: var(--ink);
}
.facts__foot {
  margin: 14px 0 0;
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--ink-muted);
}
</style>
