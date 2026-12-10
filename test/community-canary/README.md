# Community package canary

The nightly job runs the pinned CLI from `archlang-mep`, an independent community package.
It builds and packs the ArchLang checkout, installs the fixture lock without lifecycle scripts
or registry peers, and extracts the core into the empty peer location. It checks the packed
version and logs the core entry Node resolves from the CLI's directory.

For each of the [three fixed plans](plans/README.md), the CLI requests SVG and DXF.
The check requires four non-empty sheets in each format, a non-empty JSON takeoff and XLSX
workbook, and a positive total number of setting-out points. PNG and PDF are untested.
The newest nightly on `main` reports the result under “Community package canary (advisory)”.
Use `npm run canary:community` from the repository root if you need to reproduce it locally.
The CLI runs with your local credentials.

## Update the pin

This fixture has its own lockfile outside the npm workspaces and the root Dependabot group.
Update it manually. The scheduled job runs third-party code on `main`. That code can reach
the Actions runtime token and caches scoped to `main`.

1. Check `npm view archlang-mep version` and its publication date in `npm view archlang-mep time --json`.
   Allow seven days from publication before adopting the release.
2. In this directory, run `npm install --package-lock-only --save-exact --ignore-scripts --legacy-peer-deps archlang-mep@<version>`
   with the chosen version. Review both manifest and lockfile changes.
3. Before running the new CLI or merging the bump, fetch the tarballs named in the lockfile and
   verify their integrity against it. Re-read the source in the new package tarball, including
   its CLI, and review any new or changed dependency bytes it can execute.
4. Run the canary from the repository root and include its output in the pin review.
   Follow the [release check](../../.claude/commands/release-check.md) when recording a failure.
