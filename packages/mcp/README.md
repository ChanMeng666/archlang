# @chanmeng666/archlang-mcp

A [Model Context Protocol](https://modelcontextprotocol.io) server for
[ArchLang by Chan Meng](https://archlang.uk) — author, inspect, and repair
architectural floor plans written as code, from any MCP-speaking host.

It is a **thin stdio shim over the `@chanmeng666/archlang` library** (no subprocess,
no re-implementation): each tool wraps one pure, exported function. The core stays
**zero-dependency** — the MCP SDK lives only in this package.

<!-- doors:start -->
## Try it

ArchLang turns a short text file into a floor plan with exact sizes, and points out problems such as a room with no way in. Change one number and it redraws.

- **ChatGPT, no install:** [ArchLang app in ChatGPT](https://chatgpt.com/plugins/plugin_asdk_app_6acf8381cca08191bfb3eb7305fb6970), then ask, for example: "Draw a two-bedroom flat of about 75 m² as an ArchLang plan, and check it."
- **claude.ai, no install:** add `https://mcp.archlang.uk/mcp` as a custom connector ([the steps](https://archlang.uk/start#door-claudeai))
- **Coding agent:** `claude mcp add --transport http archlang https://mcp.archlang.uk/mcp`; locally, `claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp`; skills, `npx -y skills add ChanMeng666/archlang --yes` ([skills.sh](https://skills.sh/ChanMeng666/archlang))
- **VS Code:** [Marketplace](https://marketplace.visualstudio.com/items?itemName=ChanMeng.archlang) or [Open VSX](https://open-vsx.org/extension/ChanMeng/archlang)
- **Playground, in the browser:** https://playground.archlang.uk
<!-- doors:end -->

<table>
<tr>
<td align="center" width="50%"><a href="https://archlang.uk/3d"><img src="https://raw.githubusercontent.com/ChanMeng666/archlang/main/docs-site/public/3d/riverside-house.plan.png" width="100%" alt="The ground floor of a two-storey family house on a riverside lot: living room, kitchen and dining, study, hall and stair, with the terrace, the pool and the river, dimensioned." /></a><br><sub>Plan</sub></td>
<td align="center" width="50%"><a href="https://archlang.uk/3d"><img src="https://raw.githubusercontent.com/ChanMeng666/archlang/main/docs-site/public/3d/riverside-house.poster.png" width="100%" alt="The same plan extruded to a 3D preview in plain colours: walls, openings, floors, furniture, the pool terrace and the garden." /></a><br><sub>3D preview</sub></td>
</tr>
</table>

Same source, plan and 3D preview. The 3D preview is extruded from the same .arch file by the separate archlang-3d package, and checked against the plan: every 3D element comes from the plan's elements, and every solid is closed. [What the 3D preview shows →](https://archlang.uk/3d)

3D preview: walls, openings, floors, stairs, furniture, outdoor surfaces and fences in plain colours, and the terrain a plan writes; any other ground is the viewer's, not part of the building and not in the file; the viewer hides the roof until you show it, and it is pitched where the plan declares its slopes; no sections, elevations or BIM.

## If your agent has a shell

ArchLang's primary agent interface is the agent-native **`archlang` CLI**, not this
server. A CLI costs **nothing in an agent's context window until it is called**,
whereas an MCP tool schema sits in the window permanently. If your agent already has
a shell, prefer:

```bash
npx -y @chanmeng666/archlang context     # the whole language + workflow + CLI + errors, one call
npx -y @chanmeng666/archlang compile plan.arch -o out.svg --json
```

After `npm i -g @chanmeng666/archlang` the same calls are `archlang context` and
`archlang compile …`. The package also installs an `arch` alias, but on Linux, macOS and
Git Bash coreutils ships its own `arch`, so a bare `arch` there runs the wrong program.

This MCP server exists so MCP-native hosts can **discover** ArchLang through the
registry and drive it without a shell. It is listed on the official MCP registry as
**`io.github.ChanMeng666/archlang-mcp`**. It is the discoverability channel, not a
replacement. See [ADR 0012](https://github.com/chanmeng666/archlang/blob/main/docs/adr/0012-mcp-shim-discoverability.md)
(which amends [ADR 0009](https://github.com/chanmeng666/archlang/blob/main/docs/adr/0009-ai-first-context-and-distribution.md)'s distribution-over-protocol stance).

## Server instructions

At `initialize` the server sends a short `instructions` string, which hosts that support it
add to the model's context: read the spec's `rules` and `start` topics with `reference` first
(other topics when the plan needs them; the whole `archlang://spec` resource as a fallback), then write `.arch` →
`compile` (and `fix`) → `describe` → `validate` with `strict:true` → `finish` before export.
It is `SKILL.md`'s loop, condensed, and a test holds the commands it names to the CLI manifest
and to that loop's order.

## Tools

Every tool takes ArchLang `source` (a `plan "…" { … }` string) and returns
structured JSON. `compile` also accepts `plan_json` (the Plan-JSON / RPLAN shape) in place of
`source`. A call with both is refused. The reader treats optional fields set to `null` as absent.
It warns about unknown keys (`W_JSON_UNKNOWN_KEY`), known fields that have no effect
(`W_JSON_IGNORED_FIELD`), repeated ids that it renames (`W_JSON_RENAMED_ID`) and conflicting
door swings (`W_JSON_SWING_CONFLICT`, where `swing_building` takes precedence over `swing`).

If a top-level argument looks like a misspelling of a missing argument, the tool does
not run. It returns `error_kind:"arguments"` and suggests a name. For example, change
`locks` to `lock` before retrying an edit. When `lock` is already present it takes effect
and `locks` is ignored. Older cores without spelling suggestions also list unused names.
Remove extra arguments if the call reports too many. Otherwise the reply lists unused
names in `ignored_arguments` (first 20,
each shortened after 200 characters, with any remaining count in `ignored_arguments_omitted`).
These checks leave nested objects such as `intent` to their own validators.

A plan argument over 4 MiB (UTF-8 bytes; `plan_json` as compact JSON) is refused with
`E_INPUT_TOO_LARGE` before it is parsed. The CLI has no such limit. A whole JSON-RPC message over
16 MiB closes the connection without an answer.
Every result of a call that passed `source` ends with `source_hash`, the SHA-256 (hex) of that
input's UTF-8 bytes; `repair`, `fix` and `finish`, which return a rewritten `source`, add
`output_hash`, the SHA-256 of exactly that returned text. The result of a `compile`
call that passed `plan_json` ends with `plan_json_hash`: the SHA-256 of that object's canonical text
([RFC 8785](https://www.rfc-editor.org/rfc/rfc8785): keys sorted, no whitespace), so it is the same
whatever order the keys were sent in. It is not the hash of a file. The tools write no files.
`source_hash` and `output_hash` are for the CLI's `--expected-hash`, which refuses to rewrite a file
whose bytes no longer hash to the value given (`E_STALE_SOURCE`): write the returned `source` to the file, then pass its
`output_hash`. For a file that is valid UTF-8 and holds the text unchanged (a BOM and CRLF line
ends included) the MCP hash and the CLI's agree.

Every hint, fix and reason is in the words of these tools, never a command to type: where the command line says
`archlang fix --unsafe`, a reply here says the `fix` tool with `unsafe:true`. Codes, positions and edits are the same.

A failure a tool returns is `ok:false` with `error_kind`, which says what to change before calling
again: `source` (the plan has error diagnostics, or `compile` found a warning with `strict:true`), `arguments` (a call argument is wrong),
`environment` (this server cannot produce that output) or `internal` (a bug in the tool; an exception
that escapes a tool's own code is flagged `isError` as well). The tools are deterministic, so the same call fails the
same way. Two refusals come before any tool runs and carry no `error_kind`: an argument the tool's
schema refuses (`isError` text), and on the hosted server `E_INPUT_TOO_LARGE` or `E_RATE_LIMITED`.
A failed `validate` gate, a missed `score` assertion, a working `link` with `errors` and a failed
`impact` lock on two resolved plans all give `ok:false` without `error_kind`. Every tool's description
says which of these it returns, what an empty answer means, and gives an example call.

| Tool | What it does |
|------|--------------|
| `compile` | Render source (or `plan_json`) to SVG, or to zero-dep ASCII (`format:"txt"`), Plan JSON as an object (`format:"json"`, the shape `plan_json` takes) or a PNG image (`format:"png"`, at `archlang preview`'s width unless `width` overrides it, within a clamped range; needs the optional `@resvg/resvg-js`, which the `.mcpb` bundle leaves out). `accessible` (with `annotate` an operable drawing, see [below](#what-compiles-accessible-and-annotate-do-here)), `overlay:"circulation"`, `overlay:"headroom"` (clear-height lines under a roof lining) and `overlay:"woflv"` (the WoFlV AREAS table) opt-ins. Returns output + diagnostics. With `strict:true`, a compile, lint or PNG warning returns `ok:false`, `error_kind:"source"` and diagnostics without a drawing. For multiple storeys SVG, TXT and Plan JSON return every storey in `pages[]` unless `level` selects one. PNG lists `levels` and renders one image (lowest or `level`), with render warnings only for that page. |
| `describe` | Semantic facts (rooms, areas, adjacency, doors, circulation, zones, storeys, the exact `floor_polygon`/`floor_circle` shape, and a `freedom` report of which positions are hand-authored vs resolver-derived) — verify intent without an image. `room` (ids, with commas), `level` and `select` (field names) narrow as the CLI's `describe --room`, `--level` and `--select` do; see [One room of a plan](#one-room-of-a-plan). |
| `lint` | Advisory `W_*` soundness warnings (may include the fix-carrying `W_ALIAS_MATCH` for a room use inferred from an indirect label alias); `profile` selects a ruleset. `skipped_checks`, present when a check did not run on the plan, lists each family of checks with its `status` (`partial` or `skipped`) and why, as `validate` does with `strict`: an empty `diagnostics` speaks for the other checks only. |
| `validate` | Parse + resolve + lint, the ship gate. `strict` fails on warnings; `graph` rejects a connection to the same room under either its id or its label (`graph.self_connections`) and checks the intended connections by doors, cased openings, stairs and lifts. Write `L1/hall` for a repeated id. A shared label fails the check even on one storey. Use an id from `graph.ambiguous_rooms[].write`. `intent` gates on a brief's contract (per `archlang://intent-schema`) and returns `intent.measures`, each bound size's figure in `measured`, its signed `residual` and `pass`, with what it reads in `intent.scope.bases` under the same `path`; `profile` and `taste` add a lint ruleset and a taste score; `next` names the one item to fix first. |
| `score` | The continuous intent METER: how much of a brief a plan satisfies (`satisfied`/`total`/`score`/`subscores`). Measures, never gates. |
| `repair` | Explicit corrector: furniture out of walls/doorways/swings → new `.arch` source + change log. Never adds doors/windows. |
| `finish` | Complete the drawing: furnish the rooms that hold no furniture, then add the missing `paper`, `scale`, `dims auto`, `title`, `schedule rooms` and `legend` → new `.arch` source + change log. Fills only what is missing; `only` runs one stage (`furnish` or `sheet`); `reissue` may replace `paper`/`scale`. |
| `fix` | Apply the machine-applicable fixes on a plan's diagnostics (syntactic corrector; bounded fixpoint), as `archlang fix` does. A pass that raises the error count, adds an error code on an edited element or breaks a hard `keep` is rolled back with `stopReason`. `while` loops become `for` where the rewrite is proven to draw the same plan. `skipped` lists each declined fix with its reason. `unsafe` widens to `maybe-incorrect`. |
| `suggest` | Advisory door/window statements (each referencing its wall by a stable ref — an authored id or a unique category — or absolute coordinates, never a re-bindable positional id) to resolve unreachable rooms / windowless bedrooms — data, never applied. `profile` judges them by the ruleset `lint` uses under that name. |
| `complete` | LSP completion items in scope at a source offset, counted in UTF-16 units (a JavaScript string index), not bytes. |
| `explain` | A diagnostic code's catalogue entry: message, cause, fix, an example that raises it and, for most codes, `fixed`, the example corrected (the CLI's `explain --json`). |
| `reference` | Part of the language spec by topic instead of the whole page: a section (`rules`, `start`, …) or one statement's grammar line by its keyword (`door`, `furniture`, …), at most 8 a call; the CLI's `context --for`. A door, window, opening, furniture, stair, void or level topic also has `signature`: its clauses, its codes and one error corrected. Each topic is also the `archlang://reference/{topic}` resource. An empty, unknown or too long list is `ok:false` with every topic and a suggestion for close matches. |
| `link` | Two URLs that show the plan in a browser with nothing to install: `playground` (the hosted editor, rendered) and `embed` (the plan alone, for an iframe), plus `bytes`, the compressed plan's size, and `ok` (with an `errors` count when the plan does not compile; it still links and the page shows the diagnostics). The plan rides in the URL fragment. Above 1 MiB (1,048,576 UTF-8 bytes before compression), `link` returns `ok:false`, `error_kind:"arguments"` and no URLs. The CLI's `link` exits 2. The hosted server's smaller 64 KiB argument limit still applies. The core must export `./link` and `./share`. When `./link` is missing, the tool reports the version it needs. When the plan imports a Playground library, `warning` explains why the hosted `/svg/` and `/dxf/` URLs are unavailable. For a plan it can compile without imports, the hosted server adds `dxf`. Its `url` downloads the plan as a DXF file, `storeys` counts all storeys and `levels` lists safe integer levels only. That URL carries the plan in its path, so opening it sends the plan to the hosted server. This npm server returns no DXF link. |
| `impact` | What an edit changes, before it is kept: `against` (the plan before) or `set` (`NAME=value`, one top-level `let` changed) against `source`; returns the CLI's `impact --json` report: changed `let`s, what moved and why, what held, diagnostics broken or healed, each changed room's `area_m2` (and `net_area_m2` where computable) { before, after, delta } and, when both sides resolve, the lowest storey's totals, with `other_storeys` for each other storey with a changed, held or unknown row; `lock` (ids) adds a `lock` verdict naming each locked element that changed or id that names none. A side that does not resolve is listed in `unresolved` with its errors; nothing reads files, so `import` does not resolve. |
| `edit` | Change one rectangular room's centreline width by replacing one number: `expected_hash` (the `source_hash` of the text the change was chosen from), `room` (its written `id=`), `set` (`size.w=3200`), `old` (the number written now), `via` when the width reads a top-level `let`, `lock` (ids that must not change). Returns the new `source` and its `output_hash`, the replaced `span` in UTF-8 bytes, `reads` (each place that reads the `let`), the `impact` report and `locks`: the locked ids sorted into `unchanged`, `changed` and `unchecked`. It is refused, with a `reason`, an `error` that says in a sentence what stopped it and what to do next, and no new text, for example when the text or the old number is not the one named, when a locked id changes or cannot be checked, when the plan has `import` or `level`, when the plan does not compile before or after the edit (`compile-error`), or does not because of the named room itself (`room-id`, `not-root` or `duplicate-clause`), and when the reply would be over 4 MiB. A room that is not a rectangle with its own `at` and `size`, such as one placed `right-of` another, is `unsupported-shape`. These are examples, not the full list: read the `reason`. The hosted server also refuses a new plan over its 64 KiB limit on an argument (`source-too-large`), since the next call there could not send it back. A `keep` the edit breaks, or a new warning, does not refuse it: read `impact.keeps.broke` and `impact.diagnostics.broke`. Writes nothing. |
| `reroll` | For each run of three or more consecutive statements that differ by a constant step, a `for` loop proven to draw the same plan (the CLI's `reroll --json`): `{ span, replacement, count, loopVar, tokensBefore, tokensAfter }`, never applied, and `complete`: `false` when the step budget ran out before every candidate was tried (the loops returned still stand); a plan with errors is `ok:false` with `error_kind` "source" and its errors. |
| `fmt` | Returns the CLI's `fmt --json` report with `formatted`, `changed` and `output_hash`. All three reflect the input's line endings (best effort for mixed LF and CRLF). Older compilers can still print LF. A refusal leaves the source unchanged and returns `ok:false`, `parsed:false` and `diagnostics`. The `refusal` field is `"parse"` for invalid input or `"readback"` when formatting would change how the plan is read. Older compilers may omit this field. Writes nothing. |
| `ast` | The syntax tree of `source` as JSON, every node with its `span`, in UTF-16 units (the CLI's `ast --json`: `ast`, `diagnostics`); parsing only, scripting unexpanded. The parser recovers, so `ast` is present on a source with errors too. A tree over 4 MiB of JSON is refused, a limit the CLI does not have. |

### One room of a plan

`describe` with `room: "kitchen"` returns that room and the doors, windows, openings and furniture that belong to it.
On a plan of several storeys it reads the lowest one unless `level` names another. Values are the ones the whole reply gives.

`select: "rooms,totals"` keeps only those top-level fields, with or without `room`.

- `ok`, `plan`, `units`, `diagnostics` and `scope` always stay. `diagnostics` is the whole plan's, so a fault in a wall or a neighbouring room is not lost.
- `scope.omitted` counts the rows `room` left out of each list, and the other storeys.
- `scope.not_selected` names the fields `select` left out; `scope.absent` names the ones it asked for that this plan or storey does not have.
- `scope.in_no_room` counts windows and furniture the plan ties to no room (a piece written without `in <room>`), which may still stand in this one. A window whose room was not read stays in `windows`, with `room_omitted`.
- `scope.also_on_levels` names the other storeys that have a room with the same id.
- With `room`, `scope.narrowed` names the blocks cut to the room, such as `access`; `scope.not_narrowed` names what still covers the whole storey or plan, such as `totals`, and the parts of a cut block that do, such as `access.hasEntrance`. With `level` or `select` alone neither is given, and facts such as `vertical`, `keeps`, `sections` and `site` are still the whole building's.
- `scope.unchecked` and `scope.more` say that `lint` was not run, and which call returns the rest.

An id the storey does not have, a `level` the plan lacks, an unknown field and an empty `room` or `select` are `ok:false`
with `error_kind:"arguments"`. The error gives the names that exist and, when the room is on another storey, says which.
The CLI's extra facts (`--facts`) are not offered here.

### What `compile`'s `accessible` and `annotate` do here

`accessible: true` gives the SVG its `<title>`/`<desc>` pair and `role="img"` on the root.
`annotate: true` stamps each element with its source span and identity (`data-span`, `data-arch-id`,
`data-arch-kind`, `data-arch-label`, and `data-arch-primary` on the one shape that stands for it).
Together each primary shape carries `role="button"`, `tabindex="-1"` and an `aria-label`. That is
markup a host can build on, not a drawing that works by itself: `tabindex="-1"` takes no Tab stop,
the root is still `role="img"`, which a screen reader reads as one picture, and no script comes with
the SVG. The host inlines it, moves focus between the controls, handles the keys and, if the controls
are to be reached, changes the root's role.

`acc_id_prefix` names the `<title>`/`<desc>` ids (`<prefix>-title`, `<prefix>-desc`) and the hatch
knock-out mask ids, so several plans on one HTML page do not share `arch-title` and `arch-desc`.
Layer and hatch pattern ids take no prefix: plans on one page still share those. The prefix is ASCII
letters, digits, `_` and `-` only, at most 64 characters. Every page of a multi-storey plan carries the same ids, so two of
its `pages[]` on one HTML page share them: compile each with `level` and its own prefix.

An argument that would do nothing is refused with `error_kind:"arguments"`, as `width` is off png:
`accessible:true` off `svg`; `annotate` on `json` or `png`; `acc_id_prefix` without `accessible:true`, off `svg`, or with any other
character (the core drops those, so `平面图-1` and `立面图-1` would both be `-1`). `format:"txt"` always compiled
with `annotate`, so the argument is accepted there and changes nothing.

These are the core's `compile(src, { annotate: true, accessible: { idPrefix: "plan-7" } })` and the
CLI's `archlang compile --accessible --annotate --acc-id-prefix plan-7`.

The output contract, what an embedder still owns, and the known screen-reader limitations are in
the [language reference](https://archlang.uk/reference#keyboard-and-screen-reader-operability-annotate-accessible).

## Resources

| URI | Content |
|-----|---------|
| `archlang://spec` | The whole language in one page (`spec.llm.md`). |
| `archlang://reference/{topic}` | One topic of the spec, as the `reference` tool returns it (a template: `archlang://reference/door`). A name that is not a topic reads as the topic list and a suggestion for close matches. |
| `archlang://context` | Full agent context: spec + workflow + CLI reference + error catalog (`llms-full.mcp.txt`: `llms-full.txt` with the CLI steps worded as these tools). |
| `archlang://schema` | JSON Schema (2020-12) for the Plan-JSON compile input. |
| `archlang://grammar` | GBNF constrained-decoding grammar for guaranteed-parseable generation. |
| `archlang://intent-schema` | JSON Schema (2020-12) for a brief's Intent — the shape `validate`'s `intent` and `score`'s `brief` take. |
| `archlang://capabilities` | Every tool (and the hosted server's extra `read_me`) and CLI command, the codes `fix` resolves by applicability, the export formats, the limits, what ArchLang does not do, and the authoring loop, generated from the tool lists, the CLI manifest and the fix producers. |

## Install

### Claude Code

```bash
claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp
```

### Claude Desktop

Add to `claude_desktop_config.json` (Settings → Developer → Edit Config):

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

### Cursor

Add to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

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

### VS Code

Add to `.vscode/mcp.json`:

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

## License

MIT © Chan Meng
