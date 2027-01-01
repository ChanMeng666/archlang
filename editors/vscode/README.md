# ArchLang for VS Code

Write floor plans as code. ArchLang is an open-source language that compiles `.arch` text into SVG, DXF or PDF floor plans, and this extension gives `.arch` files full editor support.

<a href="https://archlang.uk/examples"><img src="https://raw.githubusercontent.com/ChanMeng666/archlang/main/docs-site/public/3d/city-apartment.plan.png" width="640" alt="A one-bedroom city flat compiled from ArchLang: an open living-kitchen and the bedroom on the sunny side, opening onto a long balcony, every room furnished and dimensioned." /></a>

<!-- doors:start -->
## Try it

ArchLang turns a short text file into a floor plan with exact sizes, and points out problems such as a room with no way in. Change one number and it redraws.

- **ChatGPT, no install:** [ArchLang app in ChatGPT](https://chatgpt.com/plugins/plugin_asdk_app_6acf8381cca08191bfb3eb7305fb6970), then ask, for example: "Draw a two-bedroom flat of about 75 m² as an ArchLang plan, and check it."
- **claude.ai, no install:** add `https://mcp.archlang.uk/mcp` as a custom connector ([the steps](https://archlang.uk/start#door-claudeai))
- **Coding agent:** `claude mcp add --transport http archlang https://mcp.archlang.uk/mcp`; locally, `claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp`; skills, `npx -y skills add ChanMeng666/archlang --yes` ([skills.sh](https://skills.sh/ChanMeng666/archlang))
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

## Features

- **Syntax highlighting** for `.arch` files, including metric unit suffixes such as `4m`, `40cm` and `20mm`.
- **Live diagnostics** show compiler errors and warnings as squiggles and in Problems. Once the plan resolves, you also see the default lint warnings from `archlang validate`, such as `W_ROOM_DISCONNECTED` for a room with no door or opening. Put `expect W_ROOM_TOO_SMALL reason "Meter cupboard"` before a deliberately small room. A match becomes an **Expected** hint with your reason, stripped of control characters, and has no quick fix. The Problems panel omits hints, so hover over the dots in the editor to read the reason. Turn off lint warnings with `archlang.lint.enabled`. The editor checks the open file without resolving `import`. Imported components can therefore appear unresolved, and Problems omits diagnostics inside imported files.
- **Diagnostic help** includes hints and related locations, such as the first declaration of a duplicate id. Select a code in Problems to open its [explanation](https://archlang.uk/errors) in the browser.
- **Hover**: documentation for the element or keyword under the cursor.
- **Completion**: after a measured offset and `from`, choose an available jamb such as `sky.start` to insert `sky.start to jamb`. Other completions include keywords such as `zone` and plan-level `strip`, elements, built-in functions and the `let` names, parameters, loop variables and components declared in this file that are in scope; `fill` with a quoted colour after a zone id or label, even if the id starts a new line; fixture categories after `furniture`, the clear zones not yet written after a furniture's `clear`, and available furniture kinds after `allow` in one; `flight` and `landing` inside a block `stair`; the room and wall ids declared in this file (in a `component` or `level`, its own) after `between`, `and`, `around`, `except`, a door's, window's or opening's `on` and `wall`, `swing into`, a furniture's `in`, `against` and `against wall`, and a room's `right-of`, `left-of`, `above` and `below`; after a `wall` clause, also the wall categories the file uses. After `between a and`, the list excludes `a`. Rooms and walls inside `if false { … }` are offered only while editing that branch. Completing the room in `against bay.top` or `door on bay.top` keeps `.top`, even across comments and line breaks after `against` or `on`. It also keeps compass names such as `.north`. Choosing `bay` over `bax.old` replaces the entire name with `bay`, leaving you to choose the edge. Ids from a `place`d or inline component are not offered. Nothing is offered in a comment or a label's own words, and only variables and functions inside its `{…}`.
- **Go to definition**: jump from a use of a `let` name, component parameter, loop variable or component declared in this file to where it is declared. A reference to an opening jamb (`sky.start`), a room or a wall by id (`swing into hall`, `hall.top`, `on w1`, `west.main`) goes to the `id=` that declares it, a room of a `strip` included. You can also jump from a resolved reference inside a fixture label such as `"{hall.right}"`.
- **Rename**: rename a `let` name, function, component, parameter or loop variable together with every use of it in the document, the ones in a string's `{…}` included. A name that cannot stand where it would be written (`if`, `my width`) is refused with the reason, and nothing is renamed while the old name is written in text that is not read: a statement that does not parse, or a setting a later one overrides. The id of a room, a wall or an opening used as a jamb anchor is renamed with every reference that resolves to it, in its own scope: another level's room of the same name is left alone, and a component's `main` is renamed in `west.main` too. You can start the rename on a resolved id inside a label's `{…}`. Literal label text, titles and comments stay intact. When a component reads a storey's variable, rename follows the storeys that call the component, including calls through another component. If a component call is incomplete or a component's use of a plan or storey name is unresolved, the editor explains why it cannot safely rename that binding. You can still rename an unrelated parameter of the same name. An id is renamed only when that can be shown to be safe; otherwise nothing changes and the reason is shown: the plan has an error or an `import`; the new name is taken; the old or the new name is written in a statement the plan does not run as it stands (an `if` not taken, a loop of no turns, a component never placed) or in a part of an expression that was not evaluated; a plugin statement reads the id; a room with no `label` would be read differently under the new id; or the id belongs to another kind of element (a door with no jamb references, a piece of furniture). Other files are not read: an imported component that uses a name of this file's own `let` still reads the old one, so compile after renaming such a `let`.
- **Formatting** uses the `archlang fmt` formatter. Format Document keeps LF or CRLF line endings. VS Code converts CR-only line endings to CRLF on open. The language server preserves CR line endings for clients that send CR-only documents. Enable `editor.formatOnSave` to format when you save.
- **Signature help**: parameter hints for functions and for components declared in this file.
- **Quick fixes** let you apply compiler suggestions, such as attaching a misplaced door to its nearest wall. With `archlang.lint.enabled` on, you can also apply lint suggestions, such as adding `uses wc` to a room labeled “Powder”. The server uses the current document and sends versioned fix data to clients that support it.
- **Refactoring** can turn repeated statements into a `for` loop when you explicitly request code actions and the compiler verifies the rewrite.

## Floor plans in Markdown preview

A fenced block tagged `arch` renders as the compiled floor plan in VS Code's built-in Markdown preview (`Ctrl+Shift+V`, or `Cmd+Shift+V` on macOS). `archlang` works as a fence tag too. If the plan has an error, the preview shows the error and your source instead.

Use `arch level=2` on the opening fence to draw level 2. Without `level=` the preview shows the lowest storey. Negative levels work too. If the requested level is invalid or absent, the preview explains why and shows the source.

````
```arch
plan "Studio" {
  units mm
  wall exterior thickness 200 { (0, 0) (5000, 0) (5000, 4000) (0, 4000) close }
  room id=r_living at (0, 0) size 5000x4000 label "Living" uses living
}
```
````

## Install

Search for "ArchLang" in the Extensions view, or run:

```
code --install-extension ChanMeng.archlang
```

Open any file ending in `.arch` and the extension activates. Everything runs locally; no account or API key is needed.

## Compile from the command line

The extension edits; the `archlang` CLI renders. No install is needed:

```
npx -y @chanmeng666/archlang compile plan.arch -o plan.svg
```

## Use with an AI agent

ArchLang ships an MCP server so agents can write, check and render plans:

```
npx -y @chanmeng666/archlang-mcp
```

See [archlang.uk/agents](https://archlang.uk/agents) for setup. Language docs and a live playground are at [archlang.uk](https://archlang.uk).

## Links

- Source and issues: [github.com/ChanMeng666/archlang](https://github.com/ChanMeng666/archlang)
- License: MIT
