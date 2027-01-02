# What ArchLang can and cannot do

ArchLang compiles `.arch` text to floor-plan drawings and checks them. This page is generated from the tool list both MCP servers serve and the CLI manifest.

## Tools on both servers (18)

- `compile`: Compile a floor plan to a drawing
- `describe`: Describe a plan (facts, no render)
- `lint`: Lint architectural soundness
- `validate`: Validate (parse + resolve + lint)
- `score`: Score a plan against a brief (intent meter)
- `repair`: Repair furniture placement
- `fix`: Apply machine-applicable diagnostic fixes
- `finish`: Finish the drawing
- `suggest`: Suggest topology fixes (advisory)
- `complete`: Completions at a source offset
- `explain`: Explain a diagnostic code
- `reference`: Read the language spec by topic
- `link`: Share link to the rendered plan
- `impact`: What an edit changes, before you keep it
- `edit`: Change one room's width, checked
- `reroll`: Offer loops for repeated statements
- `fmt`: Format a plan canonically
- `ast`: The plan's syntax tree

The hosted server (https://mcp.archlang.uk/mcp) adds:

- `read_me`: How to use this server. Explain this hosted ArchLang server in one page: its version, how to create, change and check a plan with tools alone, the size cap, what is unavailable, image URLs, and what it keeps (nothing). Call it first when unsure.

## The loop

1. Write the plan as `.arch` source.
2. `compile` it. Errors are diagnostics, usually with a span, often a fix; `fix` applies the machine-applicable ones, edit the rest by hand.
3. `describe` it; check rooms, areas and doors against the brief.
4. `validate` with strict:true (parse, resolve, `lint`); fix its next item first, then every warning, then back to 2.
5. `finish` once lint is clean, before export: it adds what the plan lacks and deletes nothing.

- Draw a plan from an image or PDF: https://archlang.uk/from-an-image
- Change one room without moving the others: https://archlang.uk/edit-one-room

## What `fix` resolves

`fix` resolves the codes below; any other code is edited by hand (the `explain` tool says how). The `fix` tool reads `compile`'s and `lint`'s diagnostics, as `archlang fix` does, and proves the same `while` rewrites. A code in two groups says when its edit takes each.

- `machine-applicable`, applied by default: `E_ARC_DOORWAY_WIDTH`, `E_ARC_RADIUS`, `E_ATTACH_POS_RANGE` (no other wall meets the host between its ends and no column stands in front), `E_DOOR_KIND_CLAUSE` (the statement fits on one line), `E_DOOR_OPEN_RANGE` (the statement fits on one line), `E_HEIGHT_RANGE`, `E_OPENING_ABOVE_WALL`, `E_PARSE` (either the word is none the language or the plan knows and one word of a closed list alone is within the distance limit or a room's `id` is followed by its name with no `=` and a trial of that edit alone clears the error and sets nothing for the whole plan and adds no error but a repeated id or an import that cannot be read or a later misspelt word with a fix of its own), `E_ROOM_ALIGN`, `E_ROOM_ALIGN_AXIS`, `E_ROOM_ARC_RADIUS`, `E_SILL_ABOVE_HEAD` (both heights are written the wrong way round and exchanging them fits the wall), `E_WINDOW_KIND_CLAUSE` (the statement fits on one line), `W_ALIAS_MATCH`, `W_DIM_INSIDE`, `W_DIM_OVERLAP`, `W_DOOR_OFF_WALL` (a single-line statement has a literal point with one nearest placement written as a percentage on a wall it names or that divides the two rooms it stands between), `W_FIXTURE_BACK_TO_ROOM`, `W_OPENING_OFF_WALL` (a single-line statement has a literal point with one nearest placement written as a percentage on a wall it names or that divides the two rooms it stands between), `W_POCKET_RUN`, `W_ROOM_PAST_ROOF`, `W_SWING_OBSTRUCTED`, `W_WHILE_DEPRECATED` (outside any component), `W_WINDOW_OFF_WALL` (a single-line statement has a literal point with one nearest placement written as a percentage on a wall it names or that divides the two rooms it stands between)
- `maybe-incorrect`, applied only with `unsafe:true` (`archlang fix --unsafe`): `E_ATTACH_POS_RANGE` (another wall meets the host between its ends or a column stands in front), `E_ATTACH_WALL_REF`, `E_DIM_CURVE_REF`, `E_DOOR_KIND_CLAUSE` (the rewrite spans lines and could remove a comment), `E_DOOR_LANDING`, `E_DOOR_OPEN_RANGE` (the rewrite spans lines and could remove a comment), `E_FACING_TARGET`, `E_FURN_AGAINST`, `E_FURN_ROOM`, `E_LAYOUT_REF`, `E_OPENING_DATUM` (a bare offset fits from an end or a parallel datum can be replaced), `E_OPENING_HOST_AMBIGUOUS`, `E_OPENING_NIB`, `E_OPENING_NO_SHARED_WALL` (a door moves between the two rooms or a window to the room's one exterior edge), `E_PARSE` (the position expected one word or the word is one the language or the plan knows or another candidate is within the limit or the word is a closed-list word glued to the number after it or the edit leaves or adds an error or would set something for the whole plan or no trial was made as in `parse()` and the embed and past the step budget), `E_PLACE_REF`, `E_ROOF_WALL`, `E_SILL_ABOVE_HEAD` (the `sill` is dropped for the default one), `E_WALL_BETWEEN_ROOM`, `E_WINDOW_KIND_CLAUSE` (the rewrite spans lines and could remove a comment), `W_DIM_TEXT_MISMATCH`, `W_DOORWAY_BLOCKED`, `W_DOOR_OFF_WALL` (the statement spans lines or does not show which wall was meant or a statement or an import could not be read or the fix breaks a tie or changes the nearest wall or needs a distance or a column stands in front), `W_FOOTPRINT_TRANSPOSED`, `W_OPENING_OFF_WALL` (the statement spans lines or does not show which wall was meant or a statement or an import could not be read or the fix breaks a tie or changes the nearest wall or needs a distance or a column stands in front), `W_SEAT_DRAWN_TWICE`, `W_SWING_ROOM_NOT_ADJACENT`, `W_UNKNOWN_FURNITURE`, `W_WHILE_DEPRECATED` (inside a component), `W_WINDOW_OFF_WALL` (the statement spans lines or does not show which wall was meant or a statement or an import could not be read or the fix breaks a tie or changes the nearest wall or needs a distance or a column stands in front)
- `has-placeholders`, never applied (the edit holds a `<…>` to fill in): `E_DOOR_WIDTH`, `E_OPENING_DATUM` (the position is missing or the offset or percentage needs a manual edit), `E_OPENING_NO_SHARED_WALL` (a window on a room with two or more exterior edges), `E_OPENING_WIDTH`, `E_WINDOW_WIDTH`

## Lint confidence categories

Each `lint` warning code has one, declared by its rule; `explain` returns it as `category`. A diagnostic does not carry it.

- `correctness` (5 codes): the plan contradicts what it states itself; no judgement threshold is read and nobody intends it
- `suspicious` (77 codes): very likely a mistake, though a deliberate plan can look like this
- `style` (7 codes): a drafting convention that sound plans also break
- `pedantic` (8 codes): a strict or heuristic reading that is often not a defect

## Export formats

- `svg`: no dependency
- `dxf`: CLI, library (`toDxf()`), playground download, or a hosted download URL (the hosted server's `link` returns it as `dxf.url`; the npm server's does not), no dependency
- `txt`: no dependency
- `json`: no dependency
- `pdf`: vector PDF from the CLI or Node.js library (`toPdf()`) needs the optional `pdfkit`. The playground download is the same vector PDF, made in the browser; a plan with text its one font lacks (CJK) is saved there as a picture.
- `png`: needs the optional `@resvg/resvg-js`

`compile` returns `svg`, `txt`, `json`, `png` on the npm server (`png` only where its optional renderer is installed), and `svg`, `txt`, `json` on the hosted server.

`compile` also accepts `strict`. Fail on unexpected warnings (compile or lint anywhere, export on rendered storeys). Return diagnostics without output.

## What it does not do

- ArchLang does not read images. Text is the only input; the first guide above says how an assistant that sees images writes the text.
- No tool writes a file or reaches anything outside the server: each returns text (or, for `png`, an image).
- The MCP `compile` tool does not return `dxf` or `pdf`.
- In Node.js, `pdf` and `png` each need an optional dependency the zero-dependency core does not install.
- Format "png" is unavailable on the hosted server, which has no image renderer: use format "svg", or GET /svg/<payload> on the hosted server for an image URL.

## Limits

- The compiler's work is counted, never timed: past a budget it stops with a catalogued code, and the `explain` tool gives its numbers:
  - `E_DIAGNOSTIC_LIMIT`: More than 500 diagnostics; further diagnostics were not collected.
  - `E_DRAWING_LIMIT`: The drawing is larger than any plan may draw.
  - `E_ELEMENT_LIMIT`: The plan expands to too many elements.
  - `E_IMPORT_LIMIT`: A file given to `archlang import` needs more work to convert than any plan does.
  - `E_KEEP_LIMIT`: Too many keeps, or too many targets in one keep.
  - `E_RANGE_LIMIT`: Range too large.
  - `E_ROOM_WALL_LIMIT`: Too many edges to find a room.
  - `E_STEP_LIMIT`: Evaluation did more work than any plan needs.
  - `E_WHILE_LIMIT`: `while` exceeded its iteration cap.
  - `W_DIAGNOSTIC_LIMIT`: More than 500 diagnostics, all warnings; further diagnostics were not collected.
  - `W_LABEL_LIMIT`: Moving the room labels clear of what is drawn took more work than a storey or plan may; the rest stay where they are drawn, or at their polygon's centroid.
- The hosted server refuses any one tool argument over 64 KB with `E_INPUT_TOO_LARGE` before compiling anything, and an address that sends more than 600 requests in 60 s gets `E_RATE_LIMITED`. The npm server refuses a plan argument over 4 MiB the same way, before parsing it, and has no request cap. The CLI has neither.
- The platform the hosted server runs on limits a request to about 5 s of CPU time and can end one that goes over with an error of its own, not a catalogued code. The npm server and the CLI have no such limit.

## CLI commands no tool serves

The command-line tool `archlang` (the npm package `@chanmeng666/archlang`, installed separately; CLI reference: https://archlang.uk/cli) also has these commands, which no MCP tool serves:

- `archlang batch`: render many .arch files in one call, concurrently
- `archlang md`: render Markdown arch fences as image links, drawing the lowest storey by default. Put level=2 on a fence to select a declared storey. A missing level, including level=1 on a plan without level blocks, is an error (exit 3)
- `archlang preview`: render a PNG you can look at (zero-install where the optional binary is present)
- `archlang watch`: recompile on save (interactive)
- `archlang takeoff`: quantities as csv or md
- `archlang transform`: scale a whole plan by one factor: coordinates and outline lengths are rewritten, sizes that are made or regulated stay, and `impact` reports what moved
- `archlang diff`: two plans: what changed and how much did not, grouped by kind of element
- `archlang manifest`: the CLI manifest, the whole CLI API as structured data
- `archlang doctor`: report what this install can do: Node, PNG/PDF, fonts, PATH, MCP shim, skills
- `archlang spec`: print the one-prompt language spec (spec.llm.md)
- `archlang context`: print the full bundled agent context (spec + workflow + CLI + errors)
- `archlang new`: scaffold a starter .arch, or copy a shipped example
- `archlang import`: convert an OpenPlan3D plan (JSON) to .arch source, reporting what it left out
