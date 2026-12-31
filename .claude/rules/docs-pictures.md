---
paths:
  - "docs-site/**"
  - "site-shared/community.json"
  - "packages/*/README.md"
  - "editors/vscode/README.md"
---

# Pictures on the public pages

A visitor with no technical background should understand a page from its pictures (owner, RM-D312, RM-D317).

- Every docs page shows a picture in its first screen. `docs-site/e2e/page-pictures.spec.ts` counts
  pictures as rendered, by displayed size. Its list of pages without one only shrinks.
- The compiler draws them when the site is built; never draw one by hand. Page figures:
  `docs-site/page-pictures.mjs`. `/features`: `features.mjs`. The five jobs of
  `site-shared/jobs.json`, before and after: `job-pictures.mjs`. Simulated demos: `demos.mjs`, which shows
  real tool output and says "Demo".
- Say only what the product does: in VS Code the editor does not draw a `.arch` file; the Markdown
  preview draws an `arch` fence.
- A community package's picture is made from a pinned version and registered, with how it was made, in
  `site-shared/community.json`. The font package's is made by `scripts/font-readme-pictures.ts`.
- **Before you judge alt text or a caption, render each picture alone and look at it**, also at 390 px
  wide: two code-only reviews passed a figure that marked nothing. One `<img>` a picture; SVGs inlined
  in one page share their ids and colours.
- The Claude directory loads `docs-site/public/claude-directory/` by address: never move those files.
