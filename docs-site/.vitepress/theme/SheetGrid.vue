<script setup lang="ts">
// The drawing styles as drafting-sheet cards, at the foot of /examples. Each card is a sheet: a
// numbered title block (A-101 … A-106), a header that shows a real compiled artifact, then the
// specification copy. Rows are separated by a dimension line — the drawing detail that says
// "this is a measured document". (The card__art--poche 45° hatch fallback stays for any future
// art-less sheet; today every card carries a compiled drawing.)
//
// ONE PLAN, SIX STYLES (showcase-redesign card SR4). Every card draws the same showcase plan,
// examples/showcase/drafting-sheets.arch, and its theme variants beside it, which differ from it
// in their `theme` line alone: the default, then the five built-in themes. The feature tour these
// cards used to carry (storeys, sheets, geometry, site, fixtures, composition, materials, each on
// a top-level example) is the showcase set's own section of the page above them.
//
// Each drawing is also a DOOR into the playground. `example` names the plan the art was compiled
// from, and EXAMPLE_LINKS (minted at build time by sync-docs.mjs) turns it into a `#z=` permalink
// opening that exact source with its plan already drawn. One name drives both, so a card cannot
// show one plan and open another.
import { EXAMPLE_LINKS } from "./examples-data.js";

/** A plan the gallery ships — the keys sync-docs.mjs derives from examples/*.arch and
 *  examples/showcase/*.arch (theme variants included).
 *  Typed as the literal union rather than `string` so a card naming a plan that is not
 *  in the gallery is a BUILD error, not a card whose link silently reads `undefined`.
 *  (It is also what makes `EXAMPLE_LINKS[s.example]` legal under the generated module's
 *  index-signature-free type.) */
type ExampleName = keyof typeof EXAMPLE_LINKS;

/** Which drawing OF `example` a card shows. Deliberately not a list of paths: every
 *  route is derived from the one `example` name by {@link artSrcs}, so there is no way
 *  to spell a card that pictures one plan and opens another.
 *  - absent — the plan's own drawing, `/examples/<name>.svg`
 *  - `{ levels }` — the per-storey pages a multi-storey plan compiles to (sync-docs.mjs
 *    writes them beside the whole-plan SVG, under the CLI's own `<stem>.L<n>` law) */
type Art = { levels: readonly number[] };

interface Sheet {
  no: string;
  tag: string;
  title: string;
  body: string;
  /** The plan this sheet SHOWS. Both the drawing and the playground link are derived
   *  from it, so a card cannot picture one plan and open another. Absent = an art-less
   *  sheet, which falls back to wall poché. */
  example?: ExampleName;
  art?: Art;
}

/** Every drawing a card shows: its site route and its OWN alt text, both derived from
 *  the one `example` name. The alt is per-drawing on purpose — three images captioned
 *  with one string tells a screen-reader user there are three of something and nothing
 *  about which storey is which. */
function artSrcs(s: Sheet): Array<{ src: string; alt: string }> {
  if (!s.example) return [];
  if (!s.art) return [{ src: `/examples/${s.example}.svg`, alt: `${s.title} — a compiled ArchLang floor plan` }];
  const { levels } = s.art;
  return levels.map((n) => ({
    src: `/examples/${s.example}.L${n}.svg`,
    alt: `${s.example}.arch storey ${n} of ${levels.length} — a compiled ArchLang floor plan`,
  }));
}

/** A file name cut into the pieces it may wrap between: each piece ends at a dot of the plan's
 *  name and the last keeps its `.arch`, so `drafting-sheets.presentation.arch` breaks only as
 *  `drafting-sheets.` / `presentation.arch`, never inside a word (a narrow card used to print
 *  `…presentation.a` / `rch`). Each piece is set `nowrap` and a `<wbr>` sits between them; the
 *  text read out is unchanged. */
function fileParts(example: string): string[] {
  const parts = example.split(".");
  return parts.map((p, i) => (i < parts.length - 1 ? `${p}.` : `${p}.arch`));
}

/** Every card draws the same plan; no figure is typed here (the plan's facts are on the page
 *  above). Each body is one literal string: site-markdown.mjs reads the cards out of this file. */
/** The default and the first two themes. */
const row1: Sheet[] = [
  {
    no: "A-101",
    tag: "Default",
    title: "No theme line",
    body: "A three-bedroom bungalow issued as a full A3 sheet with its title block, notes and schedules, as every plan compiles when it names no theme: dark ink on white paper and hatched poché in the cut walls.",
    example: "drafting-sheets",
  },
  {
    no: "A-102",
    tag: "theme blueprint",
    title: "White linework on blueprint blue",
    body: "A classic cyanotype: the walls, symbols and dimensions in white on a deep blue ground, the ground surfaces in shades of the same blue. The same sheet as A-101; the file differs from it in its theme line.",
    example: "drafting-sheets.blueprint",
  },
  {
    no: "A-103",
    tag: "theme mono",
    title: "Pure black and white",
    body: "Black linework on white, for crisp prints and line drawings. The same sheet as A-101; the file differs from it in its theme line.",
    example: "drafting-sheets.mono",
  },
];

/** The last three themes. */
const row2: Sheet[] = [
  {
    no: "A-104",
    tag: "theme dark",
    title: "Light lines on a dark ground",
    body: "Pale linework on a charcoal sheet, for a screen with a dark interface. The same sheet as A-101; the file differs from it in its theme line.",
    example: "drafting-sheets.dark",
  },
  {
    no: "A-105",
    tag: "theme presentation",
    title: "Warm paper for slides",
    body: "Soft warm paper, a serif face and quieter inks: a finished look for slides and client decks. The same sheet as A-101; the file differs from it in its theme line.",
    example: "drafting-sheets.presentation",
  },
  {
    no: "A-106",
    tag: "theme rendered",
    title: "Fixtures tinted by material",
    body: "The presentation paper in the default's sans, with every fixture symbol filled in a pale tint of what it is made of, while the line work still leads. The same sheet as A-101; the file differs from it in its theme line.",
    example: "drafting-sheets.rendered",
  },
];

/** The page's bands, each with the grid it lays its cards on and the art-box height
 *  that grid earns them. Declared here rather than inline in the template so the card
 *  anatomy is written ONCE — when the rows were copy-pasted markup, a change to one
 *  row's card silently left the other row's behind. */
const BANDS: ReadonlyArray<{ rows: Sheet[]; row: string; art: string }> = [
  { rows: row1, row: "sheets__row--3", art: "card__art--trio" },
  { rows: row2, row: "sheets__row--3", art: "card__art--trio" },
];
</script>

<template>
  <section class="sheets">
   <div class="sheets__inner">
    <!-- Dimension-line section divider -->
    <div class="dimdiv" role="presentation">
      <span class="dimdiv__tick" />
      <span class="dimdiv__line" />
      <h2 class="dimdiv__label">Styles · Sheets A-101 — A-106</h2>
      <span class="dimdiv__line" />
      <span class="dimdiv__tick" />
    </div>

    <!-- One card per row band. The template is written once and driven by the row
         arrays + their art-box modifier, so a card's anatomy cannot drift between
         rows the way it did when the markup was copy-pasted per row. -->
    <template v-for="(band, i) in BANDS" :key="i">
      <div v-if="i > 0" class="dimdiv dimdiv--inner" role="presentation">
        <span class="dimdiv__tick" />
        <span class="dimdiv__line" />
        <span class="dimdiv__tick" />
      </div>

      <div class="sheets__row" :class="band.row">
        <article v-for="s in band.rows" :key="s.no" class="card">
          <div
            class="card__art"
            :class="[band.art, { 'card__art--poche': !s.example, 'card__art--multi': artSrcs(s).length > 1 }]"
          >
            <img
              v-for="a in artSrcs(s)"
              :key="a.src"
              :src="a.src"
              :alt="a.alt"
              loading="lazy"
            />
          </div>
          <div class="card__meta">
            <span class="card__no">{{ s.no }}</span>
            <span class="card__tag" :title="s.tag">{{ s.tag }}</span>
          </div>
          <h3 class="card__title">{{ s.title }}</h3>
          <p class="card__body">{{ s.body }}</p>
          <!-- The file name is VISIBLE, not just an aria-label: eight links reading only
               "Open in Playground" on one page collide as accessible names, and naming the
               source is the more useful half anyway. Reads as a title-block row. -->
          <a
            v-if="s.example"
            class="card__open plan-open"
            :href="EXAMPLE_LINKS[s.example]"
            target="_blank"
            rel="noopener"
          >
            <span class="card__open-file"
              ><template v-for="(part, j) in fileParts(s.example)" :key="j"
                ><wbr v-if="j > 0" /><span class="card__open-part">{{ part }}</span></template
              ></span
            >
            <span class="card__open-cta">Open in Playground&nbsp;↗</span>
          </a>
        </article>
      </div>
    </template>
   </div>
  </section>
</template>

<style scoped>
.sheets {
  padding-block: clamp(48px, 7vw, 88px) 0;
}
.sheets__inner {
  max-width: 1152px;
  margin: 0 auto;
  padding-inline: 24px;
  /* The rows below ask how wide THIS column is, not the viewport: on /examples the column is
     whatever the sidebar and the outline leave (560 to 688 px across desktop widths), so a
     viewport breakpoint cannot tell a column that holds three sheets from one that does not. */
  container: sheets / inline-size;
}

/* ── Dimension-line divider ──────────────────────────────────────────────── */
.dimdiv {
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 0 0 clamp(28px, 4vw, 44px);
}
.dimdiv--inner {
  margin: clamp(28px, 4vw, 44px) 0;
}
.dimdiv__line {
  flex: 1;
  height: 1px;
  background: var(--hairline);
}
.dimdiv__tick {
  width: 1px;
  height: 12px;
  background: var(--ink-muted);
}
.dimdiv__label {
  flex: none;
  /* It IS the section's h2 (heading order: hero h1 → this → card h3s), styled as
     a dimension-line label. Reset the .vp-doc h2 box so the drawing detail is
     visually unchanged. */
  margin: 0;
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 86;
  font-weight: 600;
  font-size: 11px;
  line-height: 1;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--ink-muted);
}

/* ── Rows ────────────────────────────────────────────────────────────────── */
.sheets__row {
  display: grid;
  gap: clamp(16px, 2.4vw, 28px);
}
.sheets__row--1 {
  grid-template-columns: minmax(0, 1fr);
}
/* A band holds three sheets, so it lays them three across or one above another, never two:
   two columns print the third sheet alone on a second row (2 + 1). Three across needs a 600 px
   column (sheets about 190 px wide, still wider than the A3 drawing the 230 px art box holds). */
.sheets__row--3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.sheets__row--2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
@container sheets (max-width: 599.98px) {
  .sheets__row {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* ── Card = a sheet ──────────────────────────────────────────────────────── */
.card {
  display: flex;
  flex-direction: column;
  background: var(--paper-panel);
  border: 1px solid var(--hairline);
  border-radius: 2px;
  overflow: hidden;
  transition: border-color var(--dur-press) var(--ease-out);
  container: sheet / inline-size; /* the header's tracking asks how wide its sheet is */
}
.card:hover {
  border-color: color-mix(in srgb, var(--redline) 45%, var(--hairline));
}

/* The art box is the card's whole reason to exist, and it used to be 150px tall for
   every sheet — which turned a 50 × 32 m library into a grey smudge. Each band now
   gets the height its drawings need, and `object-fit: contain` keeps every one of
   them un-cropped and un-stretched inside it. */
.card__art {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 14px;
  border-bottom: 1px solid var(--hairline);
  background: var(--paper);
}
.card__art--full {
  height: 400px;
}
.card__art--trio {
  height: 230px;
}
.card__art--duo {
  height: 300px;
}
/* `width`/`height: 100%` rather than `max-*`: a compiled plan's SVG carries an
   intrinsic size in the low hundreds, so a `max-width` box lets it sit at that size
   and leave most of the sheet empty — the drawing has to be told to fill the box.
   `object-fit: contain` is what keeps that from distorting one: the plan letterboxes
   inside the box at its own aspect ratio, never cropped and never stretched. */
.card__art img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
/* A multi-drawing sheet (A-102's three storeys) shares the box between its pages:
   each gets an equal share of the width and the full height, so three portrait
   sheets read as three drawings rather than one wide one. */
.card__art--multi img {
  min-width: 0;
  flex: 1 1 0;
}
.card__art--poche {
  /* 45° wall poché — the fill an architect hatches into a cut wall */
  background: repeating-linear-gradient(
    45deg,
    var(--paper) 0 7px,
    color-mix(in srgb, var(--hairline) 70%, transparent) 7px 8px
  );
}
@container sheets (max-width: 599.98px) {
  /* One column (the rows rule above): a card is now as wide as the column, so the 3-col
     height starves the drawing it finally has room for. */
  .card__art--trio,
  .card__art--duo {
    height: 300px;
  }
  .card__art--full {
    height: 320px;
  }
  /* A-102's three storeys STACK on a phone rather than staying three-across. Side by
     side inside a ~299px card they would be ~93px each — narrower than anywhere else on
     the page, and unreadable. Stacked, each storey gets the card's full width. The card
     grows tall, which on a phone costs a scroll; three illegible slivers cost the point
     of the card. `height: auto` releases the fixed box, so the column is as tall as the
     drawings need. */
  .card__art--multi {
    flex-direction: column;
    height: auto;
    gap: 14px;
  }
  .card__art--multi img {
    flex: none;
    width: 100%;
    /* …but not without a ceiling. Unbounded, a 560px-wide phone gives each storey a
       682px-tall drawing and a 2100px card — four screens of scrolling for one of eight
       sheets. Capping the width caps the height with it (these are A3 portrait), and
       narrower viewports are already under the cap, so 375px is unaffected. */
    max-width: 340px;
    height: auto;
    margin-inline: auto;
  }
}
/* The header is ONE line, so every title in a row starts at the same height: a wrapped tag
   ("THEME PRESENTATION" under "A-105") set one sheet's title 26 px below its neighbours'. On a
   sheet under 200 px (the 624 px column, 1000 to 1439 px wide) the tracking tightens until the
   longest tag fits; if a font still runs wider, the tag ends in an ellipsis and its `title`
   carries the whole of it. */
.card__meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 86;
  font-weight: 600;
  font-size: 10.5px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  white-space: nowrap;
}
@container sheet (max-width: 199.98px) {
  .card__meta {
    letter-spacing: 0.04em;
  }
}
.card__no {
  flex: none;
  color: var(--redline-ink);
  font-variant-numeric: tabular-nums;
}
.card__tag {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--ink-muted);
}
.card__title {
  margin: 8px 0 0;
  padding: 0 16px;
  border: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 108;
  font-weight: 600;
  letter-spacing: 0.01em;
  font-size: 1.22rem;
  line-height: 1.15;
  color: var(--ink);
}
.card__body {
  margin: 10px 0 0;
  padding: 0 16px 18px;
  font-family: var(--font-body);
  font-size: 0.92rem;
  line-height: 1.6;
  color: var(--ink-muted);
}
/* The way into the playground, drawn as the sheet's bottom rule — same shape as the
   hero sheet's Replay row, so a card reads as a drawing with a control strip rather
   than a marketing tile. `margin-top: auto` pins it to the bottom of the flex column
   so a short card and a long one line their strips up across the row. */
.card__open {
  margin-top: auto;
  display: flex;
  flex-wrap: wrap; /* a sheet too narrow for the name and the link puts the link on its own line */
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 10px;
  padding: 9px 16px;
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
/* The source file, spelled as a file: mono, mixed case, no tracking — the one
   place on the card that names the thing the drawing was compiled from. It wraps rather than
   being cut: the theme variants share their first sixteen characters
   (`drafting-sheets.…`), so an ellipsis would print the same name on every card. It wraps
   only after a dot (`fileParts`): each piece is `nowrap`, the `<wbr>` between them the one
   place a line may end. */
.card__open-file {
  min-width: 0;
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0;
  text-transform: none;
}
.card__open-part {
  white-space: nowrap;
}
.card__open-cta {
  flex: none;
  color: var(--redline-ink);
  white-space: nowrap;
}
.card__open:hover {
  color: var(--ink);
  background: color-mix(in srgb, var(--redline) 7%, transparent);
}
.card__open:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: -2px;
}
@media (prefers-reduced-motion: reduce) {
  .card__open {
    transition: none;
  }
}
</style>
