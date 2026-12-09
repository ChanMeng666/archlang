---
paths:
  - "src/**"
  - "examples/**"
---

# Working on the core compiler

AGENTS.md § Hard rules apply; this says where they live.
- Environment comes through `World` (`src/world.ts`). A new numeric setting or length goes through
  the number-domain checks (`checkNumberDomain`/`checkDrawnSizes`, `src/ir/checks.ts`); no output
  ever prints `Infinity` or `NaN`.
- A shape-derived position uses `pointInPolygon`, `polygonLabelPoint`, or a probe one wall
  thickness off each face; never `room.size`, a bbox or a centroid.
- A byte-identity test takes its baseline with the test's own digest. An SVG+`describe()`+`lint()`
  corpus sweep cannot see parse/resolve diagnostics; add `compile().diagnostics` when a change
  reaches the resolver. Module map: `docs/agents/module-map.md` (pipeline: `architecture.md`).
