---
layout: home

# The landing page is fully custom. The hero (the "compile seam") is injected via the
# home-hero-before slot (CompileSeam.vue); the body below is the section
# components plus one inline "built for agents" band, in the order of the public-surfaces plan
# (docs/plans/public-surfaces/README.md §4). No `hero:`/`features:` frontmatter, so neither the
# stock VitePress hero nor the VPFeatures grid renders.
---

<SameSource />

<WhyCards />

<HowSteps />

<BuiltWith />

<HomeGallery />

<IsIsntTable />

<FactsSection />

<section class="agents" aria-label="Built for agents">
  <div class="agents__inner">
    <p class="agents__eyebrow">// built for agents</p>
    <h2 class="agents__title">An interface, not just an image.</h2>
    <p class="agents__lede">
      Your AI reads each plan's rooms, areas and messages as data, and fixes what they point at.
    </p>
    <details class="agents__fold">
    <summary>
      How an agent uses it
    </summary>
    <p class="agents__detail">
      Every <code class="agents__code">archlang</code> command takes
      <code class="agents__code">--json</code> and returns a deterministic exit code;
      <code class="agents__code">archlang context</code> prints the language, the workflow and the error
      catalog as one bundle for a system prompt (<code class="agents__code">llms-full.txt</code>); and
      <code class="agents__code">SKILL.md</code> is the write&nbsp;→&nbsp;compile&nbsp;→&nbsp;describe&nbsp;→&nbsp;repair
      loop an agent follows.
    </p>
    <div class="agents__term" aria-hidden="true">
      <span class="agents__prompt">$</span> npx -y @chanmeng666/archlang describe city-apartment.arch <span class="agents__flag">--json</span>
      <br />{ <span class="agents__key">"rooms"</span>: 7, <span class="agents__key">"doors"</span>: 8, <span class="agents__key">"windows"</span>: 7, <span class="agents__key">"floor_area_m2"</span>: 71.28 }
    </div>
    </details>
    <div class="agents__actions">
      <a class="agents__btn agents__btn--solid" href="/agents">Use it from an agent →</a>
      <a class="agents__btn agents__btn--ghost" href="/spec">One-page spec</a>
    </div>
  </div>
</section>

<TopicsRow />

<script setup>
import SameSource from "./.vitepress/theme/SameSource.vue";
import HomeGallery from "./.vitepress/theme/HomeGallery.vue";
import BuiltWith from "./.vitepress/theme/components/BuiltWith.vue";
</script>
