# Agent integrations

ArchLang keeps one skill source, `skills/<name>/SKILL.md`, and publishes it in the shape each agent
host reads. The plugin root is a slim folder, not the repository root (it carries an
11 MB font that plugin directories can reject); Anthropic's plugin directory still downloads the
whole repository, so it reads the folder from a plugin-only branch (below). Every host but Cursor reads `plugins/archlang/`;
Cursor reads `plugins/archlang-cursor/`, because Anthropic's plugin directory reviews
`plugins/archlang/` and accepts a local MCP server, and any file that is not Markdown, text, JSON,
YAML or an image (a Cursor `.mdc` rule), only from a Verified organization. The two `skills/` folders
are filled by `npm run gen:plugin`; the other files below by `npm run gen:agent-manifests`. Both are
gated by `npm run check:drift`, so edit the skill or `src/manifest.ts`, never the output. No generated
manifest names a version or a count, except the Gemini CLI manifest at the repository root, whose
`version` Gemini asks to match the release tag: a release bump reruns `npm run gen:agent-manifests`.

Formats come from each host's own documentation; the source URLs are in the header of
`scripts/gen-agent-manifests.ts`. The Claude Code plugin (`plugins/archlang/.claude-plugin/`) is
not repeated here.

| Host | Plugin files | MCP server | Copy-in files |
|---|---|---|---|
| Codex and ChatGPT | a ZIP built from `plugins/archlang/`: `plugin.json`, `mcp.json`, `skills/`, `assets/icon.png` (below) | hosted | none |
| GitHub Copilot (CLI) | `plugins/archlang/`: `plugin.json`, `mcp.json`, `skills/` | hosted | `integrations/copilot/*` |
| Cursor | `plugins/archlang-cursor/`: `.cursor-plugin/plugin.json`, `mcp.json`, `skills/`, `rules/archlang.mdc`; listed by the root `.cursor-plugin/marketplace.json` | local | none |
| Gemini CLI | `gemini-extension.json` at the repository root | local | none |
| Any Agent Plugins client | `plugins/archlang/`: `plugin.json`, `mcp.json`, `skills/` | hosted | none |

## What the files are

- `plugin.json`: the portable Agent Plugins manifest: identity fields plus the OpenAI directory
  listing under `extensions["com.openai"].interface` (display name, a subtitle of 30 characters or
  fewer, description, category `Developer Tools`, capabilities `Read` and `Write`, three starter
  prompts, website, support, privacy and terms URLs, icon). Skills are found in the plugin root's
  `skills/` and the MCP server in its `mcp.json`, so there is no `skills` or `mcpServers` field.
- `assets/icon.png`: a byte copy of `.claude-plugin/icon.png`. `LICENSE.txt` and `SECURITY.md`: byte
  copies of the root files, in both plugin folders (`.txt` because the directory accepts only file
  types it can tell).
- `plugins/archlang-cursor/`: `.cursor-plugin/plugin.json` (Cursor requires only `name`; it discovers
  `skills/`, `rules/*.mdc` and `mcp.json`), `rules/archlang.mdc` (scoped to `**/*.arch`) and `mcp.json`
  (the local server). The root `.cursor-plugin/marketplace.json` names this one plugin, so a
  submission that takes only the repository root still finds it.
- `integrations/copilot/copilot-instructions.md` and `archlang.instructions.md`: Copilot custom
  instructions (repository-wide, and path-specific with `applyTo: "**/*.arch"`), for a user to copy.
- `gemini-extension.json` (repository root): the Gemini CLI manifest: `name`, the core's `version`
  and `description`, the stdio MCP server, and `contextFileName` set to
  `integrations/copilot/copilot-instructions.md` (a root `GEMINI.md` would load as contributor
  context, and `AGENTS.md` is the only root instruction file).

`plugins/archlang/mcp.json` declares the hosted server, `https://mcp.archlang.uk/mcp` (Streamable
HTTP, no sign-in), and so does the Claude manifest (`"type": "http"`): both directories that read this
folder take a remote server and refuse a local one. Copilot CLI gives the portable `plugin.json`
precedence over the Claude manifest, so Copilot users get the hosted server too. A plan an agent
passes to a tool is sent to `mcp.archlang.uk`, compiled in memory and not stored
([privacy](https://archlang.uk/privacy)); it has no PNG or PDF renderer, and gives a DXF as a
download link (the `link` tool's `dxf.url`), which carries the plan to the server when it is opened. To use the
local server instead, add it yourself (`claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp`)
and disable the plugin's. `plugins/archlang-cursor/mcp.json` declares that local server,
unpinned: Cursor users keep PNG output and offline use, and nothing is sent.

## How a user installs them

- **Codex / ChatGPT:** Codex is available in the [ChatGPT desktop app](https://help.openai.com/en/articles/20001275-chatgpt-work-and-codex).
  Search for ArchLang in the Plugins tab. To install the skills manually, copy the folders you want
  from `plugins/archlang/skills/` into the project's `.agents/skills/`. The ArchLang integration
  in Codex is still untested end to end.
- **GitHub Copilot:** the plugin is not listed in Awesome Copilot (closed as not relevant),
  so copy the skill folders into `.github/skills/`, and optionally
  `integrations/copilot/copilot-instructions.md` to `.github/copilot-instructions.md` and
  `archlang.instructions.md` to `.github/instructions/`.
- **Cursor:** not yet listed in the Cursor Marketplace (awaiting review); once listed,
  install from there. Locally, copy `plugins/archlang-cursor/` to `~/.cursor/plugins/local/archlang`
  and reload.
- **Gemini CLI:** `gemini extensions install https://github.com/ChanMeng666/archlang`.
- **OpenClaw:** `clawhub install archlang` (<https://clawhub.ai/chanmeng666/skills/archlang>).
- **Anything else:** `npx skills add ChanMeng666/archlang`. With the GitHub CLI install one skill at a
  time by path, e.g. `gh skill install ChanMeng666/archlang skills/archlang --agent cursor`;
  `gh skill install --all` refuses, because it also finds the plugins' copies and reads the matching
  names as a conflict.

## Hosted MCP server

`https://mcp.archlang.uk/mcp` is the same tool set over Streamable HTTP, with no sign-in
([ADR 0026](adr/0026-hosted-mcp-worker.md)). claude.ai takes it as a custom connector; it is listed in the Claude Connectors Directory, and `compile` renders as an MCP App card.
Both servers have an `edit` tool: it changes one rectangular room's centreline width, refuses when the plan is not
the text whose `source_hash` it is given or when a locked id changes or cannot be checked, and returns the new
source. It writes nothing, so the host that keeps the plan decides whether to save it. The hosted server also
refuses a new plan over its 64 KB limit on an argument.
The directory's carousel loads its pictures from `docs-site/public/claude-directory/`, so those files stay
where they are: the hosted viewer page with real results from the hosted compiler, not screenshots of Claude.

## Submission

The policy is stated once, in [`seo.md`](seo.md) section 8: an agent may drive a submission form or
publish step when the owner has asked for that listing; the owner personally does account creation,
logins, 2FA/OTP, token and secret creation, acceptance of terms and attestations, native file
pickers and the final submit. The state of each listing is the private social ledger's generated
`ledger/_index/listings.md`; the steps below are the recipes.

### Claude plugin directory (claude.ai)

The directory downloads the whole repository archive before it reads the plugin path, and refuses an
archive over 50 MiB compressed (256 MiB uncompressed). This repository's is larger, so the submission
tracks the orphan branch `claude-plugin`, which holds only `plugins/archlang/` at the same path.
`.github/workflows/plugin-branch-mirror.yml` copies that folder from `main` on every `main` push that
touches it, and pushes only when the folder's tree differs from the branch's. Never commit to the
branch by hand.

- A push to `claude-plugin` becomes a new directory version at the next check (pushes between two
  checks may make one), and a new version can replace one that is still in review. While a version
  waits for a reviewer, hold every change that reaches `plugins/archlang/`, which is generated: its
  sources `skills/*/SKILL.md` (`gen:plugin`), the root `LICENSE` and `SECURITY.md` and
  `src/manifest.ts` (`gen:agent-manifests`), and the release version that `gen:plugin` stamps into
  `plugins/archlang/.claude-plugin/plugin.json`. `check:drift` puts the regenerated folder in the
  same PR, so the mirror pushes it on merge.
- The directory checks the branch about every 6 hours; "Submit latest version" on the plugin's page
  scans the newest commit at once.
- What the directory refuses in the plugin's text: an `npx` or `uvx` command
  (`scripts/check-no-npx-in-plugin.mjs`, which scans text files including dot-folders such as `.claude-plugin/` and skips binary assets); a local (stdio) MCP server or a file outside Markdown, text,
  JSON, YAML and images (both accepted only from a Verified organization); and any text telling the
  user or Claude to add an MCP server the plugin does not declare. The plugin declares only the
  hosted server; `test/claude-plugin.test.ts` fails on the usual wordings (the local server's
  package name, `mcp add`, `.mcp.json`, an undeclared server URL); a reviewer is the full check. The local server is documented elsewhere (`docs-site/mcp.md`).
- The portal can tie a refusal to the original submission, and then a new commit may not clear it;
  its remedy for a plugin that was never live is to withdraw (Settings; this closes any open appeal)
  and submit again. Submitting the same repository and path again reopens the same submission.
- A passed scan can still be followed by an automatic refusal after publishing was requested.
  `Review didn't finish` (`AUTO_REFUSED`) names no fault in the plugin. "Submit latest version"
  scans the same commit again; the one time this was tried, the finding came back. The options then
  are to rescan later or to appeal.
- Each decision can be appealed once
  ([directory docs](https://claude.com/docs/plugins/submit)), from the plugin page's Review tab;
  replies show on the case page linked there. A new version closes an open appeal unless it is
  refused for the same reasons, so the hold above also applies until the appeal is closed.
- The [directory docs](https://claude.com/docs/directory/submission-status) give
  `directory@anthropic.com` for questions about a plugin submission. The owner approves the exact
  text of an appeal or an email before it is sent.

### OpenAI plugin directory (Codex and ChatGPT)

The format is OpenAI's portable "Agent Plugins" layout (<https://developers.openai.com/plugins/build/plugins>;
limits at <https://developers.openai.com/plugins/deploy/submission>). The listing fields live in the
generated `plugin.json`.

`npm run build:openai-plugin` (`scripts/build-openai-plugin.ts`) writes
`dist-openai/archlang-plugin-<core version>.zip` (gitignored) from the generated `plugins/archlang/`,
and refuses a stale folder. At the archive root: `plugin.json` with
`"version"` set to the core's version (the repository's has none), `mcp.json` declaring the hosted
server (`type: "streamable-http"`, no headers, no sign-in), `assets/icon.png` and `skills/`, whose
`npx -y` and `npm i -g` commands name the core's version (the scan flags an unpinned package).
`.claude-plugin/`, `README.md`, `LICENSE.txt` and `SECURITY.md` stay out. It reopens the ZIP and checks
it; `npm run prove:openai-plugin` repeats that check on an existing ZIP.

1. Sign in at <https://platform.openai.com/plugins> with an organization-owner account (or a member
   with Apps Management Write), switch to the organization that owns the plugin, and complete the
   verification in organization settings.
2. Take the ZIP `release.yml` built from the tag (`gh run download <run id> -n openai-plugin`), or run
   `npm run build:openai-plugin` in a checkout of the tag; upload `archlang-plugin-<version>.zip`. The FIRST draft of a new plugin goes through the plugins
   LIST page's "Upload new or existing plugin" (its dialog's own file input takes the ZIP through
   Claude in Chrome's `file_upload`); a NEW VERSION of an existing plugin goes through the plugin's own
   page, "Upload new version" (dialog "Create draft from ZIP").
3. Choose **Upload new or existing plugin**, then the **With MCP** path, and upload the ZIP as a NEW
   plugin draft (OpenAI cannot add an MCP server to an existing skills-only plugin; delete the
   earlier skills-only draft first if the portal refuses the duplicate name). Resolve the Metadata and
   Skills findings. Under **MCPs**, connect `archlang` with no authentication and complete the
   domain-verification challenge: the Worker serves `GET /.well-known/openai-apps-challenge` from the
   `OPENAI_APPS_CHALLENGE` entry under `vars` in `packages/mcp-worker/wrangler.jsonc`; paste the
   portal's token there in a one-line PR, let `deploy-mcp` ship it, then verify (the token is a
   public string). Every tool declares its MCP annotations, which the scan requires.
4. Fill in the review form (countries; five positive and three negative test cases; a reviewer-accessible
   video URL, which stays out of this repository; release notes). Submit and attest to the policies:
   the draft locks. The attestations need the owner's own word (for updates of the existing plugin,
   the standing owner ruling that an agent submits and publishes every version); a changed or new
   attestation goes to the owner first. An update of an approved plugin goes straight to "Ready to
   publish" without a human review wait.
5. An update between core releases needs a new `version` whose skills still name a CLI that is on npm:
   `npm run build:openai-plugin -- --plugin-version=<version>` sets `plugin.json` and the ZIP's name
   and leaves the pin at the core's version.
6. After approval the agent publishes (owner, RM-D391). A change to the listing or the skills needs a new
   ZIP with a new `version`. A change to the hosted server's tools takes effect when ChatGPT calls
   them, but the portal's tool list follows only a scan (rules:
   <https://developers.openai.com/plugins/deploy/app-review>): a changed tool keeps its old
   definition live until the new one passes automated checks. After a deploy that changes the hosted
   tools or their instructions, press Rescan on the MCPs tab and check it. A deploy must keep the
   approved input schemas working until the new definitions are live; one that breaks them is rolled
   back, not left for review.

The hosted tools are all ChatGPT can count on: its sandbox cannot reach npm, so no skill
can run the CLI there, and the hosted server has no PDF or PNG renderer. Each starter prompt must
finish on the hosted tools alone, and `archlang-export` hands PDF, PNG and DXF to the Playground
through the `link` tool. The hosted `link` result also carries `dxf.url`, a DXF file download from
`mcp.archlang.uk` (one file a storey); the skill's text does not name it yet.

### Awesome Copilot (GitHub Copilot CLI marketplace)

1. Do not edit `plugins/external.json` in `github/awesome-copilot`: external plugins go through an issue
   form at <https://github.com/github/awesome-copilot/issues/new/choose>, opened from the owner's
   GitHub account.
2. Fill in: the repository `https://github.com/ChanMeng666/archlang`; the plugin path
   `plugins/archlang`; an immutable ref (a release tag) and that tag's full commit SHA; the name
   `archlang`; the description from `plugin.json`; the release tag's version (the manifest carries
   none); the license, `MIT`.
3. A new release needs a new ref and SHA in the listing.

### Cursor Marketplace

1. Sign in to Cursor with the owner's account and open <https://cursor.com/marketplace/publish>.
2. Submit the repository `https://github.com/ChanMeng666/archlang` with the plugin path
   `plugins/archlang-cursor`; the manifest it reads is `.cursor-plugin/plugin.json` in that folder (if
   the form takes only a repository root, the root `.cursor-plugin/marketplace.json` names it). The
   publish page cannot edit a filed application, so a changed path goes to
   `marketplace-publishing@cursor.com`.
3. Cursor reviews every plugin and every update by hand before listing it. Follow its submission
   checklist at <https://cursor.com/docs/reference/plugins>.

Listing counts and install numbers measure usage, not revenue; none is quoted
in this repository.
