# `arch-render` — render `arch` fences in Markdown (GitHub Action)

A composite GitHub Action that renders every ` ```arch ` fenced code block in your
Markdown into an SVG (or PNG) floor-plan image and rewrites each fence to an image
link — the CI counterpart of the [`arch md`](../../../README.md) CLI command.

By default it writes `<name>.out.md` next to each file and **does not commit**. With
`in-place: "true"` it [updates your README itself](#see-the-plan-in-your-readme) and commits
the images that changed.

## See the plan in your README

GitHub shows an ` ```arch ` block as source text: it renders only a few block languages
itself (Mermaid among them), and no action can change that. So the picture has to be an
image in the repository. With `in-place: "true"` you write the plan once, in the README,
and the action keeps the picture next to it:

````markdown
```arch
plan "Studio" {
  wall id=shell exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r at (0,0) size 5000x4000 label "Studio"
}
```
````

becomes, after the first push,

````markdown
![Floor plan 1](README-1.svg)

<details>
<summary>ArchLang source</summary>

```arch
plan "Studio" { … }
```

</details>
````

Edit the plan inside the fold and push: the action rewrites `README-1.svg` and commits it.
A push that changes no plan makes no commit, and the README's other bytes are never touched.
Copy this file into `.github/workflows/`:

```yaml
# .github/workflows/readme-plans.yml
name: README floor plans
on:
  push:
    branches: [main]
    paths: ["README.md"]

permissions:
  contents: write

jobs:
  plans:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 20
      - uses: ChanMeng666/archlang/.github/actions/arch-render@main
        with:
          files: README.md
          in-place: "true"
```

The same works by hand: `npx @chanmeng666/archlang md README.md --in-place`, then commit.
The action runs the published CLI (`version: latest`), so this needs a release whose
`archlang md --help` lists `--in-place`; pin a tag only from such a release.

## Usage

Pin the action to a git ref on this repo. There is **no floating `@v1` tag** — use a
release tag (recommended) or `@main`. The examples use `@main` until a release
includes the [file encoding check](#file-encoding).

```yaml
# .github/workflows/render-plans.yml
name: Render floor plans
on:
  push:
    paths: ["**/*.md"]

jobs:
  render:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 20

      - name: Render arch fences
        uses: ChanMeng666/archlang/.github/actions/arch-render@main
        with:
          files: "**/*.md"
          format: svg
```

Each successfully rendered `foo.md` produces `foo.out.md` (fences rewritten to `![Floor plan N](foo.out-N.svg)`)
plus the image files alongside it. The originals are left untouched.

Spaces separate patterns in `files`. Use a glob such as `docs/*.md` to match `docs/Plan A.md`.
Each match keeps its spaces. If a selected path contains a line break (LF or CR), the action
fails before rendering any files. Rename that file or narrow the glob.

A shared `out-dir` puts every output in one directory. For example, `a/plan.md` and
`b/plan.md` would both write `plan.out.md` and use the same image names. The step reports
both sources and the conflicting path before writing anything. It ignores case and Unicode
composition when comparing output paths. Rename one file or leave `out-dir` empty to keep
the outputs in separate directories. Overlapping globs for one source and destination
render it once.

### Commit the output

Without `in-place`, the action never commits. Pair it with
[`stefanzweifel/git-auto-commit-action`](https://github.com/stefanzweifel/git-auto-commit-action):

```yaml
      - name: Render arch fences
        uses: ChanMeng666/archlang/.github/actions/arch-render@main
        with:
          files: "docs/**/*.md"

      - name: Commit rendered plans
        uses: stefanzweifel/git-auto-commit-action@v5
        with:
          commit_message: "docs: render arch floor plans"
          file_pattern: "*.out.md *.svg"
```

(Give the job `permissions: { contents: write }` so it can push.)

## Inputs

| Input | Default | Description |
|-------|---------|-------------|
| `files` | `**/*.md` | Glob or space-separated Markdown paths. Generated `*.out.md` files and `node_modules` are skipped automatically. |
| `format` | `svg` | `svg` (zero dependency) or `png`. See the [PNG note](#png-output) below. |
| `out-dir` | `""` (alongside each source) | Directory for the rewritten `*.out.md` and images. In a shared directory, conflicting names fail the step before rendering. |
| `error-svg` | `true` | On a block that fails to compile, still render a self-describing error-card image and rewrite the block to it (the job stays green). Set `false` to leave failing fences in place and **fail the job**. |
| `version` | `latest` | npm version or dist-tag of `@chanmeng666/archlang` to run via `npx`. Ignored when `use-local` is `true`. |
| `in-place` | `false` | Update each file itself (`archlang md --in-place`): every block stays, folded under its image `<name>-<n>.svg`. `out-dir` must be empty. Never on unless you set it. |
| `commit` | `true` | With `in-place`: commit and push the files that changed; nothing changed, no commit. Needs `permissions: contents: write` and a branch push (not a pull request). |
| `commit-message` | `docs: update ArchLang floor-plan images` | Message of that commit. |
| `use-local` | `false` | Run the CLI from the checked-out repo (`node --import tsx src/cli.ts`) instead of npm. For developing/self-testing **this** repo; requires `npm ci` first. |

## Outputs

| Output | Description |
|--------|-------------|
| `rendered` | Total number of `arch` blocks that rendered successfully. |
| `failed` | Total number of `arch` blocks that failed to compile. |
| `changed` | With `in-place`: `true` when a Markdown file or an image changed. |

## Exit-code policy

An `arch md` exit of `2` can mean a block failed or the whole file was refused.

- With **`error-svg: true` (default)**, the action accepts exit `2` only when
  the JSON report contains an `images` array. The job counts failed blocks in
  `failed` and their error cards appear in the Markdown.
- With **`error-svg: false`**, a failed block stays as a fence and the job fails.
- IO (exit `1`) and usage (exit `3`) errors always fail the job.

## File encoding

When the CLI refuses a selected Markdown file with `invalid-text`, the action checks
the original bytes for an `arch` block. With no block, it warns and skips the file.
This lets the default `**/*.md` glob include unrelated documents in other encodings.

If the file contains an `arch` block, the job fails with either `error-svg` setting.
The log names the file and the reason. In `in-place` mode the action makes **no commit**
for the entire run, even if it already updated other files in the checkout.
Convert the affected file to UTF-8 and rerun the workflow.

**Upgrading from `v1.84.1` or earlier.** An older action pin with the default
`version: latest` can run a newer CLI that refuses the file. With error cards
enabled, that action can still report success without writing any output for
the file. Update the action ref in `uses:` to a release containing this fix.
Changing the CLI `version` alone does not update the action.

## PNG output

`format: svg` is the zero-friction default (no native dependency). `format: png`
rasterizes via the optional `@resvg/resvg-js` dependency; `npx` installs optional
dependencies by default, so it usually works out of the box, but SVG is recommended
for the most reliable, dependency-free CI.

## Pinning

`ChanMeng666/archlang` tags every release as `vX.Y.Z`, so pin to a release
that includes the encoding check. Replace `@main` in both examples with the
published `@vX.Y.Z` tag. To pin the CLI too, set `version` to the corresponding
npm version without the leading `v`. There is no maintained `@v1` alias.
