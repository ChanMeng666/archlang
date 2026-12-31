<script setup lang="ts">
// The five jobs: what ArchLang is for, read from site-shared/jobs.json, which the README reads too, so
// nothing here retypes a sentence, a link or a limit (docs/plans/public-surfaces/value-first.md).
// Two places draw them. The home page's band has one card a job, in the file's order: its title, its
// before-and-after picture (one with the two sides next to each other, one with them stacked for a narrow
// screen), what the reader gets, and one link to that job on /use-cases (RM9.880: with everything on the
// card the band alone was seven phone screens). With `full`, on the page /use-cases, a card adds who has
// the job, examples to open, the steps that do it, where to start and the limit, and the first card holds
// how an agent uses the CLI, one layer down. A community project there keeps its author and licence and
// says beside its name that it is independent (a jump link can land past the note); the independence note
// of site-shared/community.json is said once, under the cards, for all of them. The home band names no
// project, so it has no note: the Built with band below has the projects and the note.
// The file's `notFor` line closes both lists. site-markdown.mjs reads this component for /index.md and
// /use-cases.md.
import { community, communityNote } from "../../../site-shared/community.json";
import JOBS from "../../../site-shared/jobs.json";
import CopyBox from "./components/CopyBox.vue";
import { linkAuthor } from "./job-links.js";
import { cardHref, textParts } from "./package-text.js";

defineProps<{ full?: boolean }>();

interface Step {
  text: string;
  code?: string;
  link?: { text: string; url: string };
}

const jobs = JOBS.jobs.map((job) => ({
  ...job,
  // The home card has no Limit line, so a job that reads stronger without one says it here in few words.
  getsAtHome: [job.gets, job.homeLimit].filter(Boolean).join(" "),
  links: job.examples.map((e) => ({
    ...cardHref(e.url),
    parts: textParts(e.text),
    author: linkAuthor(e, community),
  })),
  start: job.start.map((s) => ({ ...cardHref(s.url), parts: textParts(s.text) })),
  steps: (job.steps as Step[]).map((s) => ({
    parts: textParts(s.text),
    code: s.code,
    link: s.link && { ...cardHref(s.link.url), text: s.link.text },
  })),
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
  <section class="jobs" :class="{ 'jobs--full': full }" :aria-labelledby="full ? undefined : 'jobs-title'">
    <div class="jobs__inner">
      <h2 v-if="!full" id="jobs-title" class="jobs__title">What it's for</h2>
      <nav v-else class="jobs__jump" aria-label="The five jobs">
        <a v-for="job in jobs" :key="job.id" :href="`#job-${job.id}`">{{ job.title }}</a>
      </nav>
      <article v-for="(job, n) in jobs" :id="`job-${job.id}`" :key="job.id" class="job" :data-job="job.id">
        <component :is="full ? 'h2' : 'h3'" class="job__title">{{ job.title }}</component>
        <p v-if="full" class="job__who">{{ job.who }}</p>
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
            :loading="full && n === 0 ? 'eager' : 'lazy'"
            decoding="async"
          />
        </picture>
        <div class="job__text">
          <p class="job__gets">{{ full ? job.gets : job.getsAtHome }}</p>

          <p v-if="!full" class="job__more">
            <a :href="`/use-cases#job-${job.id}`"
              >Examples, steps and the limit<span class="visually-hidden">: {{ job.title }}</span>&nbsp;→</a
            >
          </p>

          <template v-if="full">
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
                  ><a :href="e.page" target="_blank" rel="noopener">{{ e.name }}</a> by {{ e.author }} ({{ e.licence }}, independent
                  {{ e.tier }}, not reviewed)</template
                >. {{ job.communityUse }}
                <a href="/extend#community-packages">See {{ job.projects.length > 1 ? "their pictures" : "it" }}</a>.
              </li>
            </ul>

            <p class="job__label">Step by step</p>
            <ol class="job__steps">
              <li v-for="(s, i) in job.steps" :key="i">
                <template v-for="(p, k) in s.parts" :key="k"
                  ><code v-if="p.kind === 'code'">{{ p.text }}</code
                  ><template v-else>{{ p.text }}</template></template
                >
                <CopyBox v-if="s.code" :text="s.code" :label="`the text of step ${i + 1}: ${job.title}`" />
                <a
                  v-if="s.link"
                  class="job__step-link"
                  :href="s.link.href"
                  :target="s.link.external ? '_blank' : undefined"
                  :rel="s.link.external ? 'noopener' : undefined"
                  :download="s.link.href.endsWith('.arch') ? 'plan.arch' : undefined"
                  >{{ s.link.text }}</a
                >
              </li>
            </ol>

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
                These commands run in a terminal; <code>npx</code> downloads ArchLang and runs one of them.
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
          </template>
        </div>
      </article>
      <p v-if="full" class="jobs__note">{{ communityNote }}</p>
      <p class="jobs__not-for">{{ JOBS.notFor }}</p>
      <p v-if="!full" class="jobs__built"><a href="/#built-with-title">See what other people have built with it&nbsp;↓</a></p>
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
.job__more a,
.jobs__built a,
.job__detail a {
  font-weight: 600;
  text-decoration: underline;
}
.job__links a:focus-visible,
.job__more a:focus-visible,
.jobs__built a:focus-visible,
.job__step-link:focus-visible,
.jobs__jump a:focus-visible {
  outline: 2px solid var(--redline);
  outline-offset: 2px;
}
.job__more {
  margin: 10px 0 0;
  font-size: 0.95rem;
  line-height: 1.5;
}
.jobs__built {
  margin: 10px 0 0;
  font-size: 0.95rem;
  line-height: 1.5;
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
  padding: clamp(18px, 2.5vw, 28px) 0 0;
  border-top: 1px solid var(--hairline);
  max-width: 70ch;
  font-size: 1.05rem;
  line-height: 1.55;
  color: var(--ink);
}
/* /use-cases: one column inside a doc page, whose own headings and lists are ruled and spaced apart. */
.jobs--full {
  padding: 0;
}
.jobs--full .jobs__not-for {
  padding-top: 14px;
  border-top: 0;
}
.jobs--full .jobs__inner {
  max-width: none;
  padding: 0;
}
.jobs__jump {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  margin: 16px 0 24px;
  font-size: 0.95rem;
  line-height: 1.7;
}
.jobs__jump a {
  font-weight: 600;
  text-decoration: underline;
}
.jobs--full .job {
  grid-template-columns: minmax(0, 1fr);
}
.jobs--full .job__title::before,
.jobs--full .job__title::after {
  display: none;
}
.jobs--full .job__title {
  font-size: 1.5rem;
}
.job__who {
  margin: 0;
  max-width: 68ch;
  font-size: 1.05rem;
  line-height: 1.55;
  color: var(--ink);
}
.jobs--full .job__text {
  max-width: 68ch;
}
.job__steps {
  margin: 0;
  padding: 0 0 0 1.4em;
  list-style: decimal;
  font-size: 1rem;
  line-height: 1.6;
  color: var(--ink);
}
.job__steps li {
  margin: 0;
  padding: 4px 0;
}
.job__step-link {
  display: block;
  width: fit-content;
  font-weight: 600;
  text-decoration: underline;
}
@media (max-width: 767px) {
  .job {
    grid-template-columns: minmax(0, 1fr);
  }
  .jobs:not(.jobs--full) .job {
    gap: 10px;
    padding-block: 15px;
  }
  /* The stacked picture is 600 units wide: wider than that it only gets taller. */
  .job__picture {
    max-width: 460px;
  }
}
</style>
