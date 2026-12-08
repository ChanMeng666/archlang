# Agent integrations

ArchLang keeps one skill source, `skills/<name>/SKILL.md` (the umbrella `archlang` skill and the task
skills beside it), and publishes it in the shape each agent host reads. The plugin root is a slim
folder, not the repository root: the repository carries an 11 MB font that plugin directories can
reject. Every host but Cursor reads `plugins/archlang/`; Cursor reads its own folder,
`plugins/archlang-cursor/`, because Anthropic's plugin directory reviews `plugins/archlang/` and
accepts a local MCP server, and any file that is not Markdown, text, JSON, YAML or an image (a
Cursor `.mdc` rule), only from a Verified organization. The two `skills/` folders are filled by
`npm run gen:plugin`; the other files below by `npm run gen:agent-manifests`. Both are gated by `npm run check:drift`, so edit
the skill or `src/manifest.ts`, never the output. No generated manifest names a version or a count, so
none can go stale; hosts read the repository's own tags and releases. The one exception is the Gemini
CLI manifest at the repository root, whose `version` Gemini asks to match the release tag: it carries
the core's version, so a release bump reruns `npm run gen:agent-manifests`.

Formats were taken from each host's own documentation on 2026-10-13 (the OpenAI directory's on
2026-10-15); the source URLs are in the header of `scripts/gen-agent-manifests.ts`. The Claude Code plugin (`plugins/archlang/.claude-plugin/`) is
covered in [`overview.md`](overview.md) and is not repeated here.

| Host | Plugin files | MCP server | Copy-in files |
|---|---|---|---|
| Codex and ChatGPT | a ZIP built from `plugins/archlang/`: `plugin.json`, `mcp.json`, `skills/`, `assets/icon.png` (below) | hosted | none |
| GitHub Copilot (CLI) | `plugins/archlang/`: `plugin.json`, `mcp.json`, `skills/` | hosted | `integrations/copilot/*` |
| Cursor | `plugins/archlang-cursor/`: `.cursor-plugin/plugin.json`, `mcp.json`, `skills/`, `rules/archlang.mdc`; listed by the root `.cursor-plugin/marketplace.json` | local | none |
| Gemini CLI | `gemini-extension.json` at the repository root | local | none |
| Any Agent Plugins client | `plugins/archlang/`: `plugin.json`, `mcp.json`, `skills/` | hosted | none |

## What the files are

- `plugin.json`: the portable Agent Plugins manifest (`$schema` `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`).
  Identity fields (name, description, author, homepage, repository, license, keywords) plus the OpenAI
  directory listing under `extensions["com.openai"].interface`: display name, a subtitle of 30
  characters or fewer, the long description, developer, category (`Developer Tools`, from the
  directory's fixed list), capabilities (`Read`, `Write`: the skills read and write `.arch` files and
  the drawings rendered from them), three starter prompts, the website, support, privacy-policy and
  terms URLs, and the icon. The skills are found in the plugin root's `skills/` directory and the MCP
  server in its `mcp.json`, so there is no `skills` or `mcpServers` field.
- `assets/icon.png`: a byte copy of `.claude-plugin/icon.png` (1024 px square PNG), the OpenAI
  listing's `logo` and `composerIcon`.
- `mcp.json`: the MCP server (see below).
- `LICENSE.txt`, `SECURITY.md`: byte copies of the repository's `LICENSE` and `SECURITY.md`, in both
  plugin folders (`LICENSE` gains `.txt` because the directory accepts only file types it can tell).
- `plugins/archlang-cursor/.cursor-plugin/plugin.json`: the Cursor plugin manifest. Cursor requires
  only `name`; it discovers `skills/`, `rules/*.mdc` and `mcp.json` from the plugin root.
- `plugins/archlang-cursor/rules/archlang.mdc`: a Cursor rule scoped to `**/*.arch`.
- `plugins/archlang-cursor/mcp.json`: the local MCP server (see below).
- `.cursor-plugin/marketplace.json` (repository root): Cursor's multi-plugin marketplace file, naming
  the one plugin at `plugins/archlang-cursor`, so a submission or install that takes only the
  repository root still finds it.
- `integrations/copilot/copilot-instructions.md` and `integrations/copilot/archlang.instructions.md`:
  Copilot custom instructions (repository-wide, and path-specific with `applyTo: "**/*.arch"`), for a
  user to copy into their own project.

- `gemini-extension.json` (repository root): the Gemini CLI extension manifest. `name`, the core's
  `version` and `description`, the same stdio MCP server as the Cursor plugin's `mcp.json`, and `contextFileName` set to
  `integrations/copilot/copilot-instructions.md` (Gemini accepts a relative path inside the extension;
  a root `GEMINI.md` would also load as contributor context, and `AGENTS.md` is the only root
  instruction file).

`plugins/archlang/mcp.json` declares the hosted server, `https://mcp.archlang.uk/mcp` (Streamable
HTTP, no sign-in; below), and so does the Claude manifest (`"type": "http"`): both directories that
read this folder take a remote server and refuse a local one (Anthropic's, from a publisher that is
not a Verified organization; OpenAI's, from any public submission). Copilot CLI gives the portable
`plugin.json` precedence over the Claude manifest, so Copilot users get the hosted server too. A plan
an agent passes to a tool is then sent to `mcp.archlang.uk`, compiled in memory and not stored
([privacy](https://archlang.uk/privacy)); the hosted server has no PNG or PDF renderer. To use the
local server instead, add it yourself (Claude Code: `claude mcp add archlang -- npx -y
@chanmeng666/archlang-mcp`) and disable the plugin's.

`plugins/archlang-cursor/mcp.json` declares the local stdio server run with `npx -y
@chanmeng666/archlang-mcp`, the unpinned command the README recommends, so it names no version:
Cursor users keep PNG output and offline use, and the Cursor plugin sends nothing.

## How a user installs them

- **Codex / ChatGPT:** open the Plugins tab and search for ArchLang
  (<https://chatgpt.com/plugins/plugin_asdk_app_6acf8381cca08191bfb3eb7305fb6970>). Without the directory, copy the folders you want from `plugins/archlang/skills/` into the
  project's `.agents/skills/` (or `~/.agents/skills/` for every project).
- **GitHub Copilot:** once the plugin is in Awesome Copilot, `copilot plugin install archlang@awesome-copilot`.
  Without it, copy the skill folders into the project's `.github/skills/`, and optionally
  `integrations/copilot/copilot-instructions.md` to `.github/copilot-instructions.md` and
  `integrations/copilot/archlang.instructions.md` to `.github/instructions/`.
- **Cursor:** once listed, install from the Cursor Marketplace. Locally, copy `plugins/archlang-cursor/` to
  `~/.cursor/plugins/local/archlang` and reload the window. (The Cursor plugin used to be
  `plugins/archlang/`; a copy made from it keeps working, and a refresh copies the new folder.)
- **Gemini CLI:** `gemini extensions install https://github.com/ChanMeng666/archlang`. The gallery
  at <https://geminicli.com/extensions/> lists repositories with the `gemini-cli-extension` topic.
- **OpenClaw:** the skill is on ClawHub at <https://clawhub.ai/chanmeng666/skills/archlang>;
  `clawhub install archlang` puts it in `./skills/archlang`.
- **Anything else:** `npx skills add ChanMeng666/archlang` installs the same skills for the hosts the
  `skills` CLI supports. With the GitHub CLI, install one skill at a time by path, e.g.
  `gh skill install ChanMeng666/archlang skills/archlang --agent cursor`: `gh skill install --all`
  refuses, because it also finds the plugins' copies under `plugins/archlang/skills/` and
  `plugins/archlang-cursor/skills/` and reads the matching names as a conflict.

## Hosted MCP server

`https://mcp.archlang.uk/mcp` is the same tool set over Streamable HTTP, with no sign-in
([ADR 0026](adr/0026-hosted-mcp-worker.md)). claude.ai takes it as a custom connector per user. A listing was submitted to the Claude Connectors Directory (claude.ai/directory, separate from the Claude plugin directory) on 3 December 2026 and is in review, not yet publicly listed. Its `compile` result renders as an MCP App card.

## Submission

The policy is stated once, in [`seo.md`](seo.md) section 8: an agent may drive a submission form or
publish step through the owner's logged-in browser or CLI when the owner has asked for that listing.
The owner personally does account creation, logins, 2FA/OTP, API-token and secret creation,
acceptance of terms and attestations, native file pickers,
and the final submit of anything that accepts terms. Live status per host is the table in
`seo.md`; the steps below are the recipes.

### OpenAI plugin directory (Codex and ChatGPT)

The format is OpenAI's portable "Agent Plugins" layout
(<https://developers.openai.com/plugins/build/plugins>; field reference and limits at
<https://developers.openai.com/plugins/deploy/submission> and
<https://developers.openai.com/plugins/deploy/submission-errors>). The listing fields live in the
generated `plugin.json`, so the dashboard's Metadata checks read them from the ZIP.

`npm run build:openai-plugin` (`scripts/build-openai-plugin.ts`) writes
`dist-openai/archlang-plugin-<core version>.zip` (gitignored) from the generated `plugins/archlang/`,
and refuses a folder that is out of step with its generators. At the archive root: `plugin.json` with
`"version"` set to the core's version (final submission requires a semantic version and an update must
change it; the repository's `plugin.json` has none), `mcp.json` declaring the hosted server
(`type: "streamable-http"`, `url: "https://mcp.archlang.uk/mcp"`, no headers, no sign-in),
`assets/icon.png` and `skills/`, whose `npx -y` and `npm i -g` commands name the core's version (the
directory's scan flags an unpinned package as a mutable source, and a finding left open may lead to
rejection). `.claude-plugin/`, `README.md`, `LICENSE.txt` and `SECURITY.md` stay out. It then
opens the written ZIP again and checks the entry list and both rewritten files;
`npm run prove:openai-plugin` repeats that check on an existing ZIP.

1. Sign in at <https://platform.openai.com/plugins> with an organization-owner account (or a member with
   Apps Management Write; the portal can open in another of the account's organizations, showing no
   ArchLang plugin, until the organization switcher names the one that owns it), and
   complete the individual or business verification in organization settings.
2. In the PRIMARY checkout, on the release's commit, run `npm run build:openai-plugin`; upload
   `dist-openai/archlang-plugin-<version>.zip`. Two cases. (a) The FIRST draft of a new plugin goes
   through the plugins LIST page's "Upload new or existing plugin" (step 3). Its dropzone creates a file
   input on the fly and opens the native picker, which an agent cannot fill, but it also opens an
   "Upload Plugin" dialog, and that dialog's own file input took the ZIP through Claude in Chrome's
   `file_upload` on 2026-11-12. (b) A NEW VERSION of an existing plugin goes through the plugin's own
   page: "Create draft from ZIP" has a file input that `file_upload` fills.
3. Choose **Upload new or existing plugin**, then the **With MCP** path (the hosted server is remote
   HTTPS), and upload the ZIP as a NEW plugin draft: OpenAI does not support adding an MCP server to
   an existing skills-only plugin (<https://developers.openai.com/plugins/deploy/submission>), so do
   not upload it into the earlier skills-only `archlang` draft, and delete that draft first if the
   portal refuses the duplicate name. Resolve the Metadata and Skills findings. Under **MCPs**, connect
   `archlang` with no authentication and complete the domain-verification challenge. The Worker
   serves `GET /.well-known/openai-apps-challenge` as `text/plain` from the `OPENAI_APPS_CHALLENGE`
   entry under `vars` in `packages/mcp-worker/wrangler.jsonc` (a 404 while it is empty): paste the
   portal's token there in a one-line PR, let `deploy-mcp` ship it, then verify. The token is a
   public verification string, not a secret. Every tool declares its MCP annotations (read-only,
   not destructive, idempotent, closed-world), which the tool scan requires.
4. Fill in the review form, four steps: countries and translations; five positive test cases; three
   negative test cases; supporting content, which holds only "Video walkthrough URL" (required,
   reviewer-accessible) and "Release notes". The video on file is the owner's unlisted narrated
   command-line demo; its URL stays out of this repository. Submit and attest to the policies:
   the draft locks ("In review", "Cancel review" replaces Submit, review information is read-only).
   The attestations need the owner's own word; for the existing plugin's updates that word is the
   standing ruling RM-D44 (`docs/plans/product-roadmap/README.md` §6.14: an agent submits and
   publishes every version). A changed or new attestation still goes to the owner first; an
   agent's or a page's text is never it. After Submit the plugin's detail page may still read
   "Not submitted" for a while: check the plugins list. An update of an already approved plugin goes straight to "Ready to publish"
   with no human review wait, and "Publish Version" asks no further attestations.
5. An update between core releases needs a new `version`, but its skills must still name a CLI
   that is on npm: `npm run build:openai-plugin -- --plugin-version=<version>` sets `plugin.json`
   and the ZIP's name and leaves the pin at the core's version. The next core release then takes a
   higher version than any plugin version already used.
6. After approval the owner chooses when to publish. The portal does not accept `.app.json` references
   or lifecycle hooks; the ZIP has neither. A later change to the listing or the skills needs a new ZIP
   with a new `version`, uploaded as a new version. A change to the hosted server's tools takes
   effect when ChatGPT calls them: calls always reach the live server. What ChatGPT and the portal
   show (tool definitions, server instructions) follows only after a scan. On 2026-11-01, before
   publication, those definitions were 18 days old, Rescan and Reconnect were disabled, and a new
   draft did not refresh them; OpenAI's reason for that is "Rescan may be unavailable during another
   scan, an active appeal, or when the plugin is not eligible for scanning". Until publication the
   tools also showed "Not live" and the MCP card "Endpoint unavailable", which clears on publish.
   After publication, OpenAI's documented rule
   (<https://developers.openai.com/plugins/deploy/submission>,
   <https://developers.openai.com/plugins/deploy/app-review>, read 2026-12-08) is a daily scan; a
   new or changed tool becomes available once it passes automated checks, each tool on its own, and
   a changed tool keeps its old definition live until the new one passes; a deleted tool leaves the
   list at the next scan, without checks; changed server instructions are reviewed with the tools
   they affect and can hold their updates. None of this needs a new ZIP; the listing and the skills
   still do. Because calls reach the new server before any scan, a deploy must keep the approved
   input schemas working until the new definitions are live, and a deploy that breaks them is rolled
   back, not left for review. Observed on 2026-12-08 with 1.72.1 published: the MCPs tab lists the
   server instructions and all 13 tools as "Published", last checked 5 days before, no findings,
   and Rescan and Reconnect are offered. Five days is not daily, so do not wait for the scan: after
   a deploy that changes the hosted tools or their instructions, press Rescan (it requests a scan
   at once) and check the tab. Non-blocking findings (a skill "could create a security risk")
   do not block submission but may be raised in review.

The hosted tools are all ChatGPT can count on. Its sandbox has Node and npm but no route to the
npm registry (checked 2026-11-01 on a free account: `Could not resolve host: registry.npmjs.org`),
so no skill can reach the CLI there, and the hosted server has no PDF or PNG renderer. Each starter
prompt must therefore finish on the hosted tools alone, and `archlang-export` hands PDF, PNG and DXF
to the Playground through the `link` tool. Live tests so far ran in one account, whose chats had
already saved a `plan.arch`, so the prompts that name that file are unverified for a user with
none (O.12 in `backlog.md`), and Codex is untested (O.13).

### Awesome Copilot (GitHub Copilot CLI marketplace)

1. Do not edit `plugins/external.json` in `github/awesome-copilot`: its contributing guide routes
   external plugins through an issue form. Open a new issue at <https://github.com/github/awesome-copilot/issues/new/choose>
   from the owner's GitHub account and choose the external plugin form.
2. Fill in: the repository `https://github.com/ChanMeng666/archlang` (public GitHub hosting is the only
   source accepted); the plugin path `plugins/archlang`; an immutable ref (a release tag) and that tag's
   full 40-character commit SHA; the plugin name `archlang`; its description from `plugin.json`; the
   plugin version, which is the version of that release tag (the manifest carries none); and the
   license, `MIT`.
3. A new release needs a new ref and SHA in the listing.

### Cursor Marketplace

1. Sign in to Cursor with the owner's account and open <https://cursor.com/marketplace/publish>.
2. Submit the repository `https://github.com/ChanMeng666/archlang` with the plugin path
   `plugins/archlang-cursor` (plugins must be open source and are distributed as Git repositories); the
   manifest it reads is `.cursor-plugin/plugin.json` in that folder. If the form takes only a
   repository root, the root `.cursor-plugin/marketplace.json` names that folder. The publisher
   application already filed (`seo.md` section 8) named `plugins/archlang`, which no longer holds a
   Cursor manifest. The publish page cannot edit a filed application, so the new path goes to the
   contact that page names, `marketplace-publishing@cursor.com`: the owner sent it on 2026-11-17 and
   awaits a reply.
3. Cursor reviews every plugin and every update by hand before listing it. Follow its submission
   checklist at <https://cursor.com/docs/reference/plugins>.

Listing counts, ratings and install numbers on these hosts measure usage, not revenue, and are quoted
nowhere in this repository.
