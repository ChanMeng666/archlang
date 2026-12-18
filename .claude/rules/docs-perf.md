---
paths:
  - "docs-site/sync-docs.mjs"
  - "docs-site/examples.md"
  - "docs-site/.vitepress/theme/components/ArchLive.vue"
  - "docs-site/e2e/archlive.spec.ts"
---

# Comparing docs loading and editing

Read [the site rules](sites.md) first. The totals experiment (`ac9416998`, all 50 editors mounted)
saved work on entry and Forward but made the first edit slower in eight of eight mobile in-site
pairs (`879997dc9`), and cold and warm direct visits missed it: repeat on the current core before
reusing that patch. The sibling archlang-lab index locates the measured builds and raw visits.

## Preserve the counterexample

- Compare builds from the same revision, changing only the proposed diff.
  Restart each preview, verify its served assets and keep separate caches.
  Alternate order. Record failures, individual pairs and the host load.
- Start on a settled `/start`, follow the link to `/examples` without a document
  reload, change First Room's 4200 to 4600, restore it, go Back and then Forward.
  Record entry and reopening separately. Repeat editing on cold and warm direct
  loads. A priming visit does not count as a pair.
- Time the first change from selecting the digit through observing the new SVG
  text. Also record the full edit and restore phases. Check the facts (source and
  area) and the decoded link against the edited text. Separate input dispatch,
  timer wait, compile, analysis, SVG mutation and readback when investigating a
  delay. A screenshot gives an upper bound on when the new pixels appeared.
  Keep single-digit restore, undo, whole-text replacement and paste separate.
- Check all source texts, facts, drawings, Markdown and real no-script links.
  Exercise keyboard focus, hash navigation, touch editing and error recovery.
  Recompute expected facts from the same core as the build. A static snapshot
  must never serve stale facts for a new source.

## Read the results

Report request bytes (preload and prefetch included) through restore and per phase, main-thread
time and elapsed time separately. Inclusive CPU samples overlap. Show both arm medians, the median
of paired changes, how often the candidate lost and adverse outliers, because a faster journey can
hide a consistently slower first edit.

Check cold and warm mobile `/javascript` paint. For warm `/javascript`, record the LCP element and
its paint relative to Vue startup, with `/start` as a control. The original split and the later
totals experiment have different baselines. Keep them separate.
