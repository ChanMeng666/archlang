---
layout: home

# The landing page is fully custom. The hero (the plan a visitor changes) is injected via the
# home-hero-before slot (CompileSeam.vue); the body below is the section components, in the order of
# docs/plans/public-surfaces/value-first.md § 3. No `hero:`/`features:` frontmatter, so neither the
# stock VitePress hero nor the VPFeatures grid renders.
---

<JobCards />

<HowSteps />

<WhyCards />

<SameSource />

<BuiltWith />

<HomeGallery />

<IsIsntTable />

<StartHere />

<TopicsRow />

<script setup>
import JobCards from "./.vitepress/theme/JobCards.vue";
import SameSource from "./.vitepress/theme/SameSource.vue";
import HomeGallery from "./.vitepress/theme/HomeGallery.vue";
import BuiltWith from "./.vitepress/theme/components/BuiltWith.vue";
import StartHere from "./.vitepress/theme/StartHere.vue";
</script>
