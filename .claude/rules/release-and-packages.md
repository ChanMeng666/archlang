---
paths:
  - ".github/workflows/**"
  - "package.json"
  - "CHANGELOG.md"
  - "packages/mcp/**"
  - "editors/vscode/**"
---

# Release, CI and the published packages
- `repository.url`'s owner is `ChanMeng666` byte-for-byte (provenance fails otherwise).
- `packages/mcp`: version-bump and lockstep rules are in `.claude/rules/mcp.md`. Never relax the
  lockstep dep-range pin.
- Build and package the VS Code extension and the shim in the PRIMARY checkout, after root
  `npm run build`: a worktree bundles the primary's core (`editors/vscode/resolve-core.mjs`
  refuses). The CI job map is `.github/workflows/ci.yml` itself.

## Traps

- **`actions/setup-node` takes the runner's tool cache, which lags a Node security release by
  days**; every setup-node step carries `check-latest: true`, so a new one must too (the job log
  prints `Attempting to download` when it bites).
- **vsce rejects an SVG image from a host outside its badge allow-list** (raw.githubusercontent.com
  included): the VS Code README uses PNGs.
- **A version bump reddens CI's vitest shards until `editors/vscode/dist/server.js` is rebuilt**:
  `editors/vscode/test/stdio.test.ts` compares the bundle's stamped core version with the
  workspace's. The build order: `.claude/commands/release-check.md` item 6.
- **`@chanmeng666/arch-plan`'s `prepack` refuses a stale root `dist/`**: run `npm run build` at the
  root before packing or publishing it.
- **Renaming or adding a `ci.yml` job**: keep the ten required check names and update `FULL_RUN_JOBS` in
  `scripts/ci-proven.mjs`. `test/ci-proven.test.ts` pins job names and step guards, `test/e2e-shards.test.ts`
  the E2E spec lists; a mismatch fails open (the `main` push is never proven, silently slow).
