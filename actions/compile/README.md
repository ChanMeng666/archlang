# `actions/compile`: `.arch` files to SVG in GitHub Actions

A composite GitHub Action that compiles each `.arch` floor plan in your repository to an SVG of the
same name, with a pinned version of [`@chanmeng666/archlang`](https://www.npmjs.com/package/@chanmeng666/archlang).
The SVG is exactly what `archlang compile` writes on your own machine: the action adds nothing.

By default it only compiles and uploads the SVGs as a workflow artifact. It commits them back to
the branch only when you set `commit: "true"`.

To render ` ```arch ` blocks inside Markdown instead, use
[`.github/actions/arch-render`](../../.github/actions/arch-render/README.md).

## Usage

Pin the action to a release tag (`vX.Y.Z` below: the first release after 1.74.1 that carries this
action, or any later one). The tag also pins the compiler: `@vX.Y.Z` compiles with
`@chanmeng666/archlang` X.Y.Z, so a plan's SVG changes only when you move the tag.

```yaml
# .github/workflows/floor-plans.yml
name: Floor plans
on:
  push:
    paths: ["**/*.arch"]
  pull_request:
    paths: ["**/*.arch"]

permissions:
  contents: read

jobs:
  compile:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: ChanMeng666/archlang/actions/compile@vX.Y.Z
        with:
          files: "plans/*.arch"
```

`plans/studio.arch` becomes `plans/studio.svg`. A plan with `level` blocks writes one SVG per
storey, `plans/house.L1.svg`, `plans/house.L2.svg`, as the CLI does.

Before writing any SVG the action checks the output paths for the whole run, ignoring case
as `archlang batch` does. The action also treats composed and decomposed spellings of the
same character as equal. For example, `house.arch` with a level 1 and `house.L1.arch` would
both write `house.L1.svg`. The step fails and names both inputs and the conflicting path.
Rename one source or narrow `files` so each SVG has one source.

Overlapping patterns compile a source once per output path. For example,
`plans/house.arch plans/*.arch` writes each drawing once. Two directory links to the same
source also share one job beside the source. With `out-dir`, distinct mirrored paths each
get their own copy.

You can separate patterns with spaces or newlines. The `svgs` output carries one path per
line, so a line break (LF or CR) in a matched path or the trimmed `out-dir` fails the step
before any SVG is written.

### Commit the SVGs back

```yaml
on:
  push:
    branches: [main]
    paths: ["**/*.arch"]

permissions:
  contents: write

jobs:
  compile:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: ChanMeng666/archlang/actions/compile@vX.Y.Z
        with:
          files: "plans/*.arch"
          commit: "true"
```

The commit adds only the SVGs it wrote, and the push uses the `GITHUB_TOKEN` your checkout holds;
the action reads no other secret. Pushes made with `GITHUB_TOKEN` do not start another workflow
run. On `pull_request`, check out the head branch (`ref: ${{ github.head_ref }}`) first: a
detached HEAD is refused rather than pushed. A pull request from a fork cannot be pushed to, and
since a push made with `GITHUB_TOKEN` starts no workflow, a pull request whose last commit is the
action's has no checks on it: commit back on pushes to a branch such as `main`, or re-run checks
yourself. The SVGs must not be ignored by `.gitignore`, `out-dir` must be inside the repository,
and the checkout must be the workspace root (no `path:`).

## Put the plan in your README

The job summary includes one Markdown snippet per compiled plan. Each image links to the
[playground](https://playground.archlang.uk) when the CLI can make an edit link.

```markdown
[![studio](plans/studio.svg)](https://playground.archlang.uk/#z=…)
```

The image path is relative to the repository root. Paste it into the root `README.md` or adjust
it for a subdirectory. The snippet encodes special characters and non-ASCII text in the URL.
For example, `plans/a b#1.svg` becomes `plans/a%20b%231.svg`. The file on disk and the `svgs`
output keep the original name.

The `#z=` link carries the plan you compiled. Copy the new snippet after a change.
`archlang link plans/studio.arch` prints the same link locally.

## When a plan does not compile

The action still compiles every other file, then fails the step. Each diagnostic is written to the
log with its code, `line:col` and fix, and as an annotation on the file and line, so it shows on
the pull request's changed files. A broken plan writes no SVG.

## Inputs

| Input | Default | Description |
|-------|---------|-------------|
| `files` | `**/*.arch` | A glob or space-separated paths and globs. `node_modules` is skipped. |
| `out-dir` | `""` | Empty: each SVG beside its source. A directory: the SVGs there, under each source's own path (`out/plans/studio.svg`). |
| `version` | `""` | An exact `x.y.z` of `@chanmeng666/archlang`. Empty: the version of the ref the action is pinned to. |
| `upload` | `true` | Upload the SVGs as a workflow artifact. |
| `artifact-name` | `archlang-svg` | That artifact's name. |
| `commit` | `false` | Commit the SVGs and push them to the checked-out branch. |
| `commit-message` | `docs: compile ArchLang floor plans` | That commit's message. |
| `use-local` | `false` | The ArchLang repository's own self-test only: run its `src/cli.ts`. |

## Outputs

| Output | Description |
|--------|-------------|
| `compiled` | Number of `.arch` files that compiled. |
| `failed` | Number that did not. |
| `svgs` | The SVG files written, one path per line. |
| `version` | The ArchLang version that compiled them. |

## Requirements

A runner with Node.js 18 or newer, `npm`, bash 4 or newer and network access to the npm registry.
GitHub's Linux runners have all of them; it is tested only on `ubuntu-latest`, by
[`action-compile-selftest.yml`](../../.github/workflows/action-compile-selftest.yml).
