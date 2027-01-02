<script setup>
import SimDemo from "./.vitepress/theme/components/SimDemo.vue";
</script>

# Floor plan MCP server

ArchLang is an open-source language for floor plans, created by
[Chan Meng](https://github.com/ChanMeng666). The MCP `compile` tool turns `.arch` text into SVG,
ASCII or Plan JSON. The local server can also return PNG with its optional renderer.

<SimDemo which="chat" />

The MCP `compile` tool does not return DXF or PDF. Open the plan with `link` and choose DXF or PDF
from the [playground](https://playground.archlang.uk) download menu. The PDF is vector, made in your browser. A plan with Chinese, Japanese or Korean text is saved as a picture there; the CLI writes it as vector.
The hosted server's `link` also returns `dxf.url`, a link that downloads the plan as a DXF file, one
file a storey. That link carries the plan in its path, so opening it sends the plan to
`mcp.archlang.uk` ([privacy](/privacy#the-hosted-mcp-endpoint)). The local server returns no such link.
The [CLI](/cli) and [JavaScript library](/javascript) export DXF (`toDxf()`) and, with the optional
`pdfkit` package in Node.js, vector PDF (`toPdf()`).

## No install

- In ChatGPT: [ArchLang app in ChatGPT](https://chatgpt.com/plugins/plugin_asdk_app_6acf8381cca08191bfb3eb7305fb6970).
- In claude.ai: add `https://mcp.archlang.uk/mcp` as a custom connector.

Its MCP server lets an AI agent in an MCP host (Claude Desktop, Claude Code, Cursor, VS Code,
claude.ai and others) draw a floor plan: the model writes `.arch` text, and the server's tools
compile it, describe it, lint it and fix it. There are two ways to connect, the same tools in both:

| Server | How it runs |
| --- | --- |
| [`@chanmeng666/archlang-mcp`](https://www.npmjs.com/package/@chanmeng666/archlang-mcp) | Your client starts the [local stdio server](https://github.com/ChanMeng666/archlang/blob/main/packages/mcp/src/server.ts) with `npx`. Plan sources up to 4 MiB. Listed on the official MCP registry as `io.github.ChanMeng666/archlang-mcp`. |
| `https://mcp.archlang.uk/mcp` | ArchLang's [hosted Worker](https://github.com/ChanMeng666/archlang/blob/main/packages/mcp-worker/src/worker.ts) receives plan text over Streamable HTTP and processes it in memory. No install or sign-in required. It limits plan size and request rates per address and offers no PNG output. |

Glama lists the hosted server as a connector, with its quality score:
[ArchLang MCP connector on Glama](https://glama.ai/mcp/connectors/io.github.ChanMeng666/archlang-mcp).

If the agent can run shell commands, the [CLI](/agents) does the same work and costs nothing in
the context window until it is called; an MCP server's tool list sits in the context all the time.
The MCP server is for hosts without a shell, and for people who prefer to install a server.

## Self-hosting

From the repository root, run `npm run mcp-worker:build` to build the core and then the HTTP server
in [`packages/mcp-worker/`](https://github.com/ChanMeng666/archlang/tree/main/packages/mcp-worker).
The included `wrangler.jsonc` is for ArchLang's hosted service. It disables `workers.dev` and
defines no routes, so set up your own Cloudflare route or custom domain for `/mcp`.
The configured CPU limit (`limits.cpu_ms`) requires the Workers Paid plan.

The [playground](https://github.com/ChanMeng666/archlang/tree/main/playground) is a separate static site.
Its [short links](/privacy#short-links) need the playground Worker and Workers KV.

## Install the floor plan MCP server

One-click install links. Each opens the host, which shows the server's configuration before it adds
anything. (A root `.mcp.json` is provided for detection by MCP directories.)

| Server | VS Code | VS Code Insiders | Cursor |
| --- | --- | --- | --- |
| Local, `npx -y @chanmeng666/archlang-mcp` | [Install in VS Code](vscode:mcp/install?%7B%22name%22%3A%22archlang%22%2C%22type%22%3A%22stdio%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40chanmeng666%2Farchlang-mcp%22%5D%7D) | [Install in VS Code Insiders](vscode-insiders:mcp/install?%7B%22name%22%3A%22archlang%22%2C%22type%22%3A%22stdio%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40chanmeng666%2Farchlang-mcp%22%5D%7D) | [Install in Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=archlang&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBjaGFubWVuZzY2Ni9hcmNobGFuZy1tY3AiXX0=) |
| Hosted, `https://mcp.archlang.uk/mcp` | [Install in VS Code](vscode:mcp/install?%7B%22name%22%3A%22archlang%22%2C%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Fmcp.archlang.uk%2Fmcp%22%7D) | [Install in VS Code Insiders](vscode-insiders:mcp/install?%7B%22name%22%3A%22archlang%22%2C%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Fmcp.archlang.uk%2Fmcp%22%7D) | [Install in Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=archlang&config=eyJ1cmwiOiJodHRwczovL21jcC5hcmNobGFuZy51ay9tY3AifQ==) |

Or by hand:

Claude Code:

```bash
claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp
```

To type less, `npx -y archlang-mcp` starts the same server.

Claude Desktop (`claude_desktop_config.json`) and Cursor (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "archlang": {
      "command": "npx",
      "args": ["-y", "@chanmeng666/archlang-mcp"]
    }
  }
}
```

VS Code (`.vscode/mcp.json`):

```json
{
  "servers": {
    "archlang": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@chanmeng666/archlang-mcp"]
    }
  }
}
```

claude.ai, or any host that takes a remote server: add `https://mcp.archlang.uk/mcp` as a custom
connector, with no authentication. In claude.ai, and other hosts that support MCP Apps, the
`compile` result is shown in a viewer you can pan and zoom.

## What the tools do

| Tool | What it does |
| --- | --- |
| `compile` | Source to SVG (or ASCII, Plan JSON, or PNG on the local server), with diagnostics. |
| `describe` | Rooms, areas, adjacency, what each door connects, reachability from the entrance; with `room`, for one room of a large plan. |
| `lint` | Advisory warnings: a windowless bedroom, a bathroom reached through a bedroom, a narrow door. Says which checks could not run on the plan, and why. |
| `validate` | The ship gate: parse, resolve and lint, optionally strict or against a brief, with the one item to fix first. |
| `score` | How much of a written brief a plan satisfies, as a number. |
| `fix` | Applies the machine-applicable fixes the diagnostics carry, as `archlang fix` does. |
| `repair` | Moves furniture out of walls, doorways and door swings. |
| `finish` | Furnishes empty rooms and adds paper, scale, dimensions, title, schedule and legend. |
| `suggest` | Door and window statements that would fix an unreachable room or a windowless bedroom. |
| `complete` | Completion items at a position in the source. |
| `explain` | What a diagnostic code means and how to fix it, with an example and the same example corrected. |
| `reference` | One part of the language spec by topic (a section, or one statement's line such as `door`), instead of the whole page. |
| `link` | A playground URL that opens the plan in a browser. On the hosted server, also a DXF download link. |
| `impact` | What an edit changes before you keep it: what moved and why, what held, what broke, each changed room's area before and after, and whether locked ids stayed put. |
| `edit` | Changes the width of one rectangular room written with its own `at` and `size`, between wall centrelines, by replacing one number, and returns the new text only if the plan is still the one you chose from, the edited plan compiles and every locked id stayed put. A broken `keep` or a new warning does not stop it: both are listed in the reply's `impact` report, under `keeps.broke` and `diagnostics.broke`. A refusal says why, and what to do next. It writes nothing. |
| `reroll` | A `for` loop, proven to draw the same plan, for each run of three or more statements that differ by a constant step; `complete:false` when a large plan ran out the core's work budget before every run was tried. |
| `fmt` | The plan in its one canonical layout, with whether anything changed; a plan that does not parse is refused and returned as it was. |
| `ast` | The plan's syntax tree with every node's span, from parsing alone; scripting stays as written. |

If an argument looks like a misspelling of a missing argument, the tool returns
`error_kind: "arguments"` without running. Retry with the suggested name, for example
`lock` for `locks` or `intent` for `intents`. If you already provided the correct name,
the tool uses it. `ignored_arguments` lists unused top-level names, including redundant
spellings. Remove extra fields if the tool reports too many.

Use `accessible: true` only for SVG. Omit it for text or PNG. On a plan with several storeys,
PNG returns one image of the lowest storey unless you choose a `level`. Render warnings
identify that storey. A room filter in `describe` counts dropped fixture schedule rows in
`scope.omitted.schedule_fixtures`.

In `validate`, each requested `graph` connection must join two different rooms. If an id and
a label resolve to the same room, the check fails and `graph.self_connections` lists the
room id. Remove the connection or change one end.

The hosted server adds `read_me`, which says what the server is, which version answers you and what it
keeps. If your AI app can call tools but cannot read resources, ask the assistant to call `read_me`
first: it explains how to create, change and check a plan with tools alone. The npm server has no
`read_me`; it gives its version only in the MCP handshake, so an assistant that cannot see the
handshake should call that version unknown. Both servers
also expose the language as resources: `archlang://spec` (the whole language on one page),
`archlang://reference/{topic}` (one part of it, as `reference` returns it), `archlang://context`, the Plan JSON and intent schemas, the GBNF grammar, and
`archlang://capabilities`, which lists every tool and CLI command and the export formats.

## An AI agent drawing a floor plan

Asked for *"a garden studio with a shower room, entered from the south"*, an agent reads
`archlang://spec`, then writes something like this and passes it to `compile`:

```arch
plan "Garden studio" {
  units mm
  grid 50
  room id=studio at (0,0)        size 5000x3600 label "Studio" uses living
  room id=shower right-of studio size 1800x3600 label "Shower room" uses bath
  walls from rooms exterior 200 partition 100
  door on studio.bottom at center width 900 swing into studio
  door between studio and shower at 1800 from start width 800 swing into shower
  window on studio.top width 1800
  furniture shower in shower anchor top flush size 900x900
  furniture basin against shower.right
  furniture wc against shower.bottom
}
```

`describe` then confirms two rooms, 18 m² and 6.48 m², both reachable from the entrance, and
`lint` returns no warnings. An earlier draft put the basin beside the shower-room door, and `lint`
returned four warnings, among them `W_SWING_OBSTRUCTED`: the door needs 800 mm of clear swing and
the basin stood 206 mm from the hinge. That loop — write, compile, read the facts and warnings, edit — is what
the tools are for, and it needs no image.

## FAQ

### Is there an MCP server for floor plans?

Yes. `@chanmeng666/archlang-mcp` is an MCP server for ArchLang floor plans. Run it locally with
`npx -y @chanmeng666/archlang-mcp`, or connect to the hosted one at `https://mcp.archlang.uk/mcp`.

### Can an AI agent draw a floor plan?

Yes, by writing it as text. The agent writes ArchLang source, the `compile` tool draws it as SVG,
and `describe` and `lint` tell the agent the room areas, what each door connects and what is wrong,
so it can check the plan against the brief without looking at the drawing. The
[agent gallery](/gallery) shows plans an agent wrote from one-paragraph briefs.

### Does the hosted MCP server need an account or an API key?

No. `https://mcp.archlang.uk/mcp` has no sign-in. It keeps no plan source and no request logs; the
[privacy page](/privacy) says what it does keep.

### Should I use the MCP server or the CLI?

Use the CLI when the agent has a shell: `npx -y @chanmeng666/archlang context` gives it the whole
language in one call, and nothing sits in its context until it runs a command. Use the MCP server
when the host has no shell, or when you want the tools listed in the host's UI.

## Next

- [Use it from an agent](/agents): the CLI loop, exit codes and JSON output.
- [The intent contract](/intent): write the brief down as data and check the plan against it.
- [ADR 12](/adr/0012-mcp-shim-discoverability) and [ADR 26](/adr/0026-hosted-mcp-worker): why the
  servers exist and how the hosted one is built.
