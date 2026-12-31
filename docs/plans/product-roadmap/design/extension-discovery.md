# Finding extensions from an empty directory

[RM9.205](../cards.md#rm9-205) · 2026-12-27 UTC · Published `@chanmeng666/archlang@1.80.0`

**Start with the installed README offline or [llms.txt](https://archlang.uk/llms.txt) online.**
Both lead to the first extension and the community list. Neither `archlang context` nor
`archlang manifest` gives an explicit route to either destination.

## What each starting point revealed

| Starting point | First extension | Community list | Network |
| --- | --- | --- | --- |
| `archlang context` | No guide. Plugin hits are diagnostics such as `E_PLUGIN_SHAPE`. | Names `llms.txt` as the map but links to [the convention](https://llmstxt.org/). No project map URL or README pointer. | Local after install |
| `archlang manifest` and `archlang manifest --json` | No guide. Both list `context` among 30 commands. The JSON describes its output as `llms-full.txt` and spec topics. | Neither form lists community projects or points to the map. Following `context` ends at the row above. | Local after install |
| [Website llms.txt](https://archlang.uk/llms.txt), “Packages and extensions” | [Write your first extension](https://archlang.uk/extend#without-a-fork) and a pointer to “First extension” in the package README | Inline list and a direct [JSON link](https://archlang.uk/community.json) | Online for each fresh fetch |
| Installed `node_modules/@chanmeng666/archlang/README.md` | Expand “First extension offline” or search for “Check a window” and “Draw a desk” in the text. | “Packages and extensions” contains both tables and the JSON URL. | Offline for examples and tables. Fetching the JSON needs network. |

The map, extension page and JSON each returned HTTP 200. The rendered page has
`id="without-a-fork"`, both examples, `id="community-packages"` and two tables under
[The full list](https://archlang.uk/extend#the-full-list). [Raw Markdown](https://archlang.uk/extend.md)
also returned 200 with both examples and the JSON link. The page identifies the example build as
1.80.0. The map and list are live, unversioned snapshots and can change independently of npm.

## How to reproduce

On Linux with Node 24.22.3 and npm 11.19.1, npm's `latest` resolved to 1.80.0.
Use two empty directories outside the checkout. The first needs registry access for the install.

```sh
npm install --prefix . --ignore-scripts --no-audit --no-fund @chanmeng666/archlang@1.80.0
```

Put that directory's absolute `node_modules/.bin` first on `PATH` and change to the second,
empty directory. Check `command -v archlang` before reading the three starting points.

```sh
archlang --version
archlang context
archlang manifest
archlang manifest --json
curl -fsSL --max-time 20 https://archlang.uk/llms.txt
```

The binary and JSON manifest both reported 1.80.0. Context and both manifest forms exited 0.
`strace -f -e trace=socket,connect` recorded no network calls. The working directory stayed empty.
Default context matched all 230,449 bytes of the installed `llms-full.txt`. The core package
contained no `llms.txt` or `community.json` file.

I searched for `/extend`, `without-a-fork`, `First extension`, `community`, the project map URL
and all six community names. None appeared in either manifest, full context (text or JSON),
starter, any of the four sections or `--for rules,start`. Asking `archlang context --for extension,community`
returned exit 3 and listed the supported topics. The full bundle does supply `archlang.uk`
schema links, so a web client can infer the origin and try `/llms.txt` there.

## Who can follow the path

**CLI only.** A binary on `PATH` worked in the empty directory but left no local README there.
An offline host needs read access to the installation directory to use the tables and examples.

For the other hosts I inspected source at `c46b0d14a`. I did not run an editor, an MCP server
or a signed-in client.

- **MCP resources.** The local [stdio server](../../../../packages/mcp/src/server.ts) reads files
  from disk. The [hosted server](../../../../packages/mcp-worker/scripts/build.mjs) requires a
  connection. Both supply the same resources for
  `archlang://context` and `archlang://capabilities`. The [MCP bundle](../../../../llms-full.mcp.txt)
  repeats the convention link. [Capabilities](../../../../packages/mcp/capabilities.md) links to CLI
  documentation. Neither supplies the extension or list link.
- **Tools only.** The hosted [`read_me`](../../../../packages/mcp-worker/src/server.ts) and the
  [`reference` tool](../../../../packages/mcp/src/tools.ts) give workflow help and spec topics.
  Neither exposes the package README or a community lookup.
- **Skills and editors.** The installed skills, [plugin copies](../../../../plugins) and
  [VS Code extension](../../../../editors/vscode) give no direct pointer in their instructions or
  commands. VS Code's README links to [Agents](https://archlang.uk/agents), whose “Machine-readable
  artifacts” table links to the map. That route requires web access.
- **Browser entry points.** The [homepage tiles](../../../../docs-site/.vitepress/theme/components/BuiltWith.vue)
  and [playground link](../../../../playground/index.html) already lead to
  [Community packages](https://archlang.uk/extend#community-packages) on the page with both examples.

## What the list establishes

I compared [the source](../../../../site-shared/community.json) with the installed README, live
`/extend` tables, map and JSON. All four carried the same **eight official and six community**
entries. The installed README, live map and live JSON each matched their generated counterpart at
`c46b0d14a` byte for byte. The served JSON drops the source comment, expands picture URLs and
repeats the independence notice in each community entry's `marking`. Accounting for those changes
gave identical records.

- Seven official entries share this repository. ArchLang Kitchen is an official MIT tool by
  Chan Meng with `external: true` and its own source repository.
- The six independent entries comprise two packages and four tools, five MIT and one CC0-1.0.
  For each, the tables and JSON agree on author, licence, tier, publication venue, page and source.
  The map gives the page link. JSON also gives the `source` URL. The WebWriter widget is on npm
  in the tool tier. The roof package offers preliminary design without structural proof.
- The grouping identifies maintainer responsibility. Current maintenance activity, compatible
  versions and local availability remain unknown. Picture provenance only identifies the illustrated
  run. I compared source links as data without visiting third-party repositories.

**Execution requires separate permission.** Community entries are independent, unreviewed by
ArchLang's maintainers and carry no endorsement or compliance assurance. Listing grants no
permission to install or run anything. I installed only the core and its dependencies and ran no
community code. The CLI, MCP servers and playground do not load third-party elements. A caller's
own program can pass trusted definitions per call through `plugins`.

## One suggested sentence

Add one sentence to [Discovery in the agent guide](../../../../docs-site/agents.md#discovery).

> For extension examples and the community list, see “First extension offline” and “Packages and
> extensions” in the installed core README or follow [the project map](https://archlang.uk/llms.txt)
> to [the guide](https://archlang.uk/extend#without-a-fork) and [the JSON list](https://archlang.uk/community.json).

Since RM9.873 the README has neither section: the offline programs are in the installed
`examples/write-an-extension.md` and the list is under “Built by others”, so reword the sentence first.

This reuses the existing list. Reaching context-only clients would require a separate, approved
change to the [shared bundle introduction](../../../../scripts/gen-llms-full.ts). A manifest-only
client would still have to follow the `context` command.
