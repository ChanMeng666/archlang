<script setup lang="ts">
// The five jobs: what ArchLang is for, read from site-shared/jobs.json, which the README and /features
// read too, so nothing here retypes a sentence, a link or a limit (docs/plans/public-surfaces/value-first.md).
// One card a job, in the file's order: its before-and-after picture (one with the two sides next to each
// other, one with them stacked for a narrow screen), what the reader gets, examples to open, where to
// start and the limit. A community project keeps its author and licence; the independence note of
// site-shared/community.json is said once, under the cards, for all of them. Their own pictures are in the
// Built with band below. The file's `notFor` line closes the band. The first card also holds how an agent
// uses the CLI, one layer down.
// site-markdown.mjs reads this component for /index.md.
import { community, communityNote } from "../../../site-shared/community.json";
import JOBS from "../../../site-shared/jobs.json";
import { linkAuthor } from "./job-links.js";
import { cardHref, textParts } from "./package-text.js";

const jobs = JOBS.jobs.map((job) => ({
  ...job,
  links: job.examples.map((e) => ({
    ...cardHref(e.url),
    parts: textParts(e.text),
    author: linkAuthor(e, community),
  })),
  start: job.start.map((s) => ({ ...cardHref(s.url), parts: textParts(s.text) })),
  projects: job.community.map((name) => {
    const entry = community.find((e) => e.name === name);
    if (!entry) throw new Error(`JobCards: community.json has no ${name}`);
    return entry;
  }),
}));

/** The width under which the stacked picture is the readable one. */
const NARROW = "(max-width: 767px)";
</script>

<template>
  <section class="jobs" aria-labelledby="jobs-title">
    <div class="jobs__inner">
      <h2 id="jobs-title" class="jobs__title">What it's for</h2>
      <article v-for="job in jobs" :id="`job-${job.id}`" :key="job.id" class="job" :data-job="job.id">
        <h3 class="job__title">{{ job.title }}</h3>
        <picture class="job__picture">
          <source
            :media="NARROW"
            :srcset="job.picture.narrow.src"
            :width="job.picture.narrow.width"
            :height="job.picture.narrow.height"
          />
          <img
            :src="job.picture.src"
            :alt="job.picture.alt"
            :width="job.picture.width"
            :height="job.picture.height"
            loading="lazy"
            decoding="async"
          />
        </picture>
        <div class="job__text">
          <p class="job__gets">{{ job.gets }}</p>

          <p class="job__label">Examples</p>
          <ul class="job__links">
            <li v-for="l in job.links" :key="l.href">
              <a :href="l.href" :target="l.external ? '_blank' : undefined" :rel="l.external ? 'noopener' : undefined"
                ><template v-for="(p, i) in l.parts" :key="i"
                  ><code v-if="p.kind === 'code'">{{ p.text }}</code
                  ><template v-else>{{ p.text }}</template></template
                ></a
              ><template v-if="l.author"> by {{ l.author }}</template>
            </li>
            <li v-if="job.projects.length > 0">
              <template v-for="(e, i) in job.projects" :key="e.name"
                ><template v-if="i > 0">, </template
                ><a :href="e.page" target="_blank" rel="noopener">{{ e.name }}</a> by {{ e.author }} ({{
                  e.licence
                }})</template
              >. {{ job.communityUse }}
              <a href="#built-with-title">See {{ job.projects.length > 1 ? "their pictures" : "it" }} below</a>.
            </li>
          </ul>

          <p class="job__label">Where to start</p>
          <ul class="job__links">
            <li v-for="l in job.start" :key="l.href">
              <a :href="l.href" :target="l.external ? '_blank' : undefined" :rel="l.external ? 'noopener' : undefined"
                ><template v-for="(p, i) in l.parts" :key="i"
                  ><code v-if="p.kind === 'code'">{{ p.text }}</code
                  ><template v-else>{{ p.text }}</template></template
                ></a
              >
            </li>
          </ul>

          <p class="job__limit"><strong>Limit.</strong> {{ job.limit }}</p>

          <details v-if="job.id === 'app'" class="job__fold">
            <summary>How an agent uses it</summary>
            <p class="job__detail">
              Every <code>archlang</code> command takes <code>--json</code> and returns a deterministic exit code;
              <code>archlang context</code> prints the language, the workflow and the error catalog as one bundle for a
              system prompt (<code>llms-full.txt</code>); and <code>SKILL.md</code> is the write&nbsp;→&nbsp;compile&nbsp;→&nbsp;describe&nbsp;→&nbsp;repair
              loop an agent follows. <code>describe</code> returns rooms, areas, adjacency and an access graph, and
              <code>lint</code> says what is wrong, so an agent reads a plan without an image. The language fits in a
              <a href="/spec">one-page spec</a>.
            </p>
            <pre class="job__term" tabindex="0" aria-label="describe --json on city-apartment.arch"><span class="job__prompt">$</span> npx -y @chanmeng666/archlang describe city-apartment.arch --json
{ "rooms": 7, "doors": 8, "windows": 7, "floor_area_m2": 71.28 }</pre>
          </details>
        </div>
      </article>
      <p class="jobs__note">{{ communityNote }}</p>
      <p class="jobs__not-for">{{ JOBS.notFor }}</p>
    </div>
  </section>
</template>

<style scoped>
.jobs {
  padding-block: clamp(40px, 6vw, 80px) 0;
}
.jobs__inner {
  max-width: 1152px;
  margin: 0 auto;
  padding-inline: 24px;
}
.jobs__title {
  margin: 0 0 clamp(16px, 2.5vw, 28px);
  border: 0;
  padding: 0;
  font-family: var(--font-display);
  font-variation-settings: "wdth" 118;
  font-weight: 640;
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  color: var(--ink);
}
.job {
  display: grid;
  grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr);
  gap: 14px clamp(20px, 3vw, 40px);
  align-items: start;
  padding-block: clamp(24px, 3.5vw, 40px);
  border-top: 1px solid var(--hairline);
  scroll-margin-top: calc(var(--vp-nav-height, 64px) + 8px);
}
.job__title {
  grid-column: 1 / -1;
  margin: 0;
  border: 0;
  padding: 0;
  font-family: var(--font-body);
  font-size: 1.3rem;
  font-weight: 650;
  line-height: 1.3;
  color: var(--ink);
}
.job__picture {
  display: block;
}
.job__picture img {
  display: block;
  width: 100%;
  height: auto;
  margin: 0;
}
.job__gets {
  margin: 0;
  font-size: 1.05rem;
  line-height: 1.5;
  color: var(--ink);
}
.job__label {
  margin: 16px 0 4px;
  font-size: 0.85rem;
  font-weight: 650;
  line-height: 1.4;
  color: var(--ink);
}
.job__links {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.95rem;
  line-height: 1.5;
  color: var(--ink-muted);
}
.job__links li {
  margin: 0;
  padding: 2px 0;
}
.job__links a,
.job__detail a {
  font-weight: 600;
  text-decoration: underline;
}
.job__limit {
  margin: 16px 0 0;
  font-size: 0.95rem;
  line-height: 1.5;
  color: var(--ink-muted);
}
.job__fold {
  margin: 14px 0 0;
}
.job__fold > summary {
  font-size: 0.95rem;
  color: var(--ink-muted);
  cursor: pointer;
}
.job__fold > summary:hover {
  color: var(--ink);
}
.job__fold > summary:focus-visible,
.job__term:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.job__detail {
  margin: 10px 0 0;
  font-size: 0.92rem;
  line-height: 1.6;
  color: var(--ink-muted);
}
.job__term {
  margin: 12px 0 0;
  padding: 12px 14px;
  overflow-x: auto;
  border: 1px solid var(--src-border);
  border-radius: 4px;
  background: var(--src-surface);
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--src-fg);
}
.job__prompt {
  color: var(--plum-deep);
  user-select: none;
}
.jobs__note {
  margin: 0;
  padding: clamp(18px, 2.5vw, 28px) 0 0;
  border-top: 1px solid var(--hairline);
  max-width: 80ch;
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--ink-muted);
}
.jobs__not-for {
  margin: 0;
  padding: 14px 0 0;
  max-width: 70ch;
  font-size: 1.05rem;
  line-height: 1.55;
  color: var(--ink);
}
@media (max-width: 767px) {
  .job {
    grid-template-columns: minmax(0, 1fr);
  }
  /* The stacked picture is 600 units wide: wider than that it only gets taller. */
  .job__picture {
    max-width: 460px;
  }
}
</style>
