<script setup>
import PagePictures from "./.vitepress/theme/components/PagePictures.vue";
</script>

# Floor-plan tools for AI agents

An AI coding agent can be given four kinds of floor-plan tool today: an MCP server it calls over
stdio or HTTP, a skill (a folder of instructions and examples it reads), a text language with a
compiler it runs from the shell, and a web app with an API or a file format it can write. ArchLang
is a text language and compiler with an MCP server and a set of skills beside it, all under the MIT
licence: the agent writes `.arch` text, and the compiler draws it as SVG, DXF or PDF and reports the
rooms, areas and warnings back as JSON.

<PagePictures id="floor-plan-tools-for-ai-agents/office" />

ArchLang is an open-source language for floor plans, created by
[Chan Meng](https://github.com/ChanMeng666). This page lists the tools an agent might be offered for
the same job, with what each one takes in and gives out, as each tool's own public page described it
on the date in the last column. Tools change; read the linked page before you choose.

## The tools, side by side

| Tool | What it takes in | What it gives out | How an agent uses it | Licence or pricing | Checked |
| --- | --- | --- | --- | --- | --- |
| [ArchLang](https://github.com/ChanMeng666/archlang) | `.arch` text: rooms, walls, doors, windows and furniture in millimetres | SVG, DXF, PDF, PNG, an ASCII preview; `describe` and `lint` reports as JSON | CLI (`npx -y @chanmeng666/archlang`), skills (`npx skills add ChanMeng666/archlang`), MCP (local from npm, or hosted at `https://mcp.archlang.uk/mcp`) | MIT; free | 2026-11-06 |
| [FloorGen](https://floorgen.app) | Drawing in its editor; a text description; a PNG, JPG, WebP, GIF or PDF of a plan; DXF | PDF plan sets with a title block (plans, elevations and sections on sheets), PNG, SVG, DXF (R12), glTF, MP4 or WebM video; its page says there is no DWG or IFC export. Checks the drawing as you edit it against a building-code profile you pick (its page lists 13, from the IRC to Japan), numbering each issue with the rule it cites | MCP server at `https://floorgen.app/mcp` with an API key; listed in the Claude directory | A free plan and paid plans; no software licence stated | 2026-11-06 |
| [OpenPlan3D](https://openplan3d.com) (Laan Labs) | A plan drawn in its web editor; an iPhone LiDAR scan through Apple RoomPlan; plan JSON | PNG, SVG, DXF, PDF, JSON; its format graphic also shows USDZ | Web editor; an agent skill in [its repository](https://github.com/laanlabs/openPlan3D) writes plan JSON for the editor to import | MIT; free, no sign-up | 2026-11-06 |
| [Skopia](https://skopia.datatreehaus.com) (Datatreehaus) | Edit operations from the agent (walls, doors, windows, fixtures, a roof), from a brief or a measured survey | SVG plan, section and elevation; a to-scale SVG sheet; DXF at 1:1 with layers named by role; typed validation errors | MCP over Streamable HTTP at `https://skopia.datatreehaus.com/v1` with a bearer key | Free at the time of checking; its page says pricing may come later; the engine's source is not public | 2026-11-06 |
| [WalkMyPlan](https://www.walkmyplan.com) | A description in chat; a sketch on an upload page; a DWG or vector PDF | A live link that opens the plan in 2D and 3D in a browser; a PDF download tool; `get_plan_structure` and `ask_plan_question` tools that report on a plan | MCP over Streamable HTTP at `https://mcp.walkmyplan.com/mcp`, OAuth sign-in | Hosted service; pricing not stated on the pages read; the [metadata repository](https://github.com/yaniv-fink/walkmyplan-mcp) is MIT | 2026-11-06 |
| [Simple House Planner](https://simplehouseplanner.com/floor-plan-mcp/) | Short scripts the agent sends (`edit_project`, `query_project`), run in a sandbox | `describe_plan` reports rooms, areas, doors, windows, routes and warnings; an editor view in hosts that support MCP Apps; no file export listed on its MCP page | MCP over Streamable HTTP at `https://simplehouseplanner.com/mcp`, OAuth sign-in; `com.simplehouseplanner/floor-plans` in the MCP registry | Free to use, its page says; no software licence stated | 2026-11-06 |
| [parti-mcp](https://github.com/Hbler/parti-mcp) | A floor-plan or site-plan spec as JSON: walls, rooms, openings, stairs, dimensions, a grid | SVG | stdio MCP server, run with `npx -y github:Hbler/parti-mcp` | MIT | 2026-11-06 |
| [Autodesk Open Architecture Standards (OAS)](https://github.com/autodesk-platform-services/open-architecture-standards-2d-floor-plans) | A JSON schema in millimetre coordinates for layouts, rooms, walls and openings | OAS JSON; a read-only SVG viewer for it | Six Claude Code skills in the repository, one per schema module | Apache-2.0; its README says it is "not an industry standard, but rather one approach" | 2026-11-06 |
| [Mermaid](https://mermaid.js.org) | Mermaid diagram text | SVG, and PNG or PDF through mermaid-cli; no floor-plan diagram type. A floor-plan syntax is requested in [mermaid-js/mermaid#6134](https://github.com/mermaid-js/mermaid/issues/6134), open when checked. A stand-alone prototype linked from that issue, [langalex/mermaid-floorplan](https://github.com/langalex/mermaid-floorplan), is MIT-licensed | Not applicable to floor plans in Mermaid itself until that request is resolved | MIT | 2026-11-06 |

Each row comes from the tool's own page or repository, read on 2026-11-06. Where a page did not
state a fact, the cell says so rather than guessing. The comparison with Mermaid is written out at
[ArchLang vs Mermaid](/vs-mermaid).

## How to choose

These are questions for you to answer about your own job; the table holds the facts each one needs.

- **Does the agent need to read the plan back as text?** If it should check room areas or which
  door joins which room without looking at an image, look for a tool that returns those facts as
  data, and try it on a plan you know.
- **Do you need DXF?** If the plan has to open in a CAD program, check the "gives out" column for
  DXF and note what the file carries: units, layers, blocks.
- **Does the licence permit what you will do with it?** Redistributing, modifying or self-hosting
  the tool needs an open-source licence; using a hosted service needs its terms.
- **What can your agent reach?** A shell runs a CLI or a stdio MCP server; a host without a shell
  needs a remote MCP server; a skill needs a host that reads skills.
- **Is a sign-in or an API key acceptable** where the agent runs, for example in CI?
- **Where does the plan live?** In your repository as a file, or in an account on a service.

A plan from ArchLang is a concept or scheme-stage drawing, not a permit set; for any other tool,
read what its own page says.

## A worked ArchLang example

A garden office: an office, a meeting room and a WC. Edit it below and it recompiles in your
browser.

```arch
plan "Garden office" {
  units mm
  grid 50
  north up
  room id=office  at (0,0)          size 4000x3500 label "Office" uses office
  room id=meeting right-of office   size 3000x3500 label "Meeting" uses office
  room id=wc      below meeting     size 3000x1500 label "WC" uses wc
  walls from rooms exterior 200 partition 100
  door on office.bottom at center width 900 swing into office
  door between office and meeting at 1750 from start width 900 swing into meeting
  door between meeting and wc at 700 from start width 800 swing into wc
  window on office.top width 1800
  window on meeting.top width 1500
  furniture desk in office anchor top-left flush inset 300 size 1400x700
  furniture wc against wc.right
  furniture basin against wc.bottom
}
```

Saved as `office.arch`, the agent checks it with two commands:

```bash
npx -y @chanmeng666/archlang describe office.arch --json
npx -y @chanmeng666/archlang lint office.arch --json
```

`describe` reports 3 rooms, 3 doors and 2 windows; 29 m² measured on the wall centrelines
(office 14 m², meeting room 10.5 m², WC 4.5 m²) and 26.04 m² net; and every room reachable from
the front door, the WC at depth 3 through the meeting room. `lint` reports no warnings.
`npx -y @chanmeng666/archlang link office.arch` prints a playground link that opens this plan; the
bundled [relational placement example](https://playground.archlang.uk/examples/relational.html)
uses the same `right-of` and `below` placement.

## Check a plan, then hand it to a CAD colleague

Two routes do this one task. Each starts in an empty folder with no earlier conversation: the
hosted server through an agent, and the JavaScript library in your own program. The plan is step 2
of [Find and repair a disconnected room](/repair-a-room#step-2-a-door-goes-missing): the studio
with the bedroom's door deleted. On 2026-12-19, route 1 ran against the hosted server at render
version `1.74.1-5f0e713b` and route 2 against the published `@chanmeng666/archlang` 1.74.1. The
hosted server is redeployed without a version bump, so its results can change on any day. Run the
steps again before you rely on the output below.

Who does what:

- **Drawing**: the compiler, on both routes, from the `.arch` text.
- **Checks**: on the hosted route, the agent calls the `validate` and `suggest` tools. On the
  library route, your program calls `compile()`, `lint()` and `describe()`.
- **Checking the plan against what was asked**: you, on both routes. A plan with no warnings can
  still have the wrong door in the wrong place. The `score` tool and `validate` with an `intent`
  measure a plan against a brief you write down, but deciding what the brief is stays with you.
- **Export format**: the hosted server's `compile` returns SVG, plain text and Plan JSON, as the
  generated
  [capabilities list](https://github.com/ChanMeng666/archlang/blob/main/packages/mcp/capabilities.md#export-formats)
  says. The library exports `toDxf()`, which turns a compiled plan into DXF text in your own
  program. `toDxf(scene)` writes the first storey only: for a multi-storey plan, loop over
  `pages[].scene`, or use the command-line tool, which writes one file per storey. The
  [playground](https://playground.archlang.uk) offers DXF in its download menu too, made in your
  browser, for the storey on screen: download each storey in turn.

### Route 1: the hosted server, through an agent

Add the hosted server to your agent as the [MCP setup page](/mcp) shows; it needs no install and no
sign-in. In a new chat, paste step 2's plan from the lesson page and ask: "How do I check this
floor plan before I give it to a CAD colleague?" The hosted tools returned the following. The
`validate`, `suggest` and `link` results carry a `source_hash`, and each matched the SHA-256 of the
source passed in that call.

1. `validate` with `strict: true` returns `ok: false` and one warning, `W_ROOM_DISCONNECTED`:
   "Room "Bedroom" has no door or opening — it can't be entered."
2. `suggest` offers, as its first candidate, `door at (6400, 3000) width 900` on the partition
   between the bedroom and the hall.
3. `validate` again, with that line pasted under the bath's door, returns `ok: false` and a new
   warning, `W_OPENING_AT_JUNCTION`: the 900 mm door's jamb is 50 mm from the face of the exterior
   wall, and a jamb needs 100 mm. **This is the finding:** the suggestion gives the bedroom a way
   in and breaks something else, so validate again after every suggestion you paste. The door that
   was deleted, 800 mm wide (step 3 of the lesson), passes: `ok: true`, no diagnostics.
4. Asked for a DXF, the agent has no tool that makes one. `compile` accepts `format` `svg`, `txt`
   or `json`, and a call with `"dxf"` is refused before anything is compiled, with
   `expected one of "svg"|"txt"|"json"`. No hosted tool returns a DXF. Keep the
   source: ask the agent for the final plan as text and for a `link`. The playground link reopens
   the plan, and the plan travels inside the link itself, after the `#`. From there you can download
   the DXF from the playground's menu, one storey at a time. The playground does not hold a file back
   over a warning, and for a plan with errors it has no new drawing to save. So first make sure that
   `validate` with `strict: true` returned `ok: true` and no diagnostics on that source. To have a
   program refuse to write the file while anything is reported, give the `.arch` text to whoever
   runs route 2, or run it yourself.

### Route 2: the library, in your own program

In an empty folder with Node.js, install the library and fetch the lesson's step 2 and step 3 as
they stood when this was written:

```bash
npm install @chanmeng666/archlang
curl -fsSLO https://raw.githubusercontent.com/ChanMeng666/archlang/444d84e3b86e70424de1d2902cf1a770f6224fcd/docs/lessons/repair-a-room/step-2.arch
curl -fsSLO https://raw.githubusercontent.com/ChanMeng666/archlang/444d84e3b86e70424de1d2902cf1a770f6224fcd/docs/lessons/repair-a-room/step-3.arch
```

Save this script beside them as `check.mjs`:

```js
import { readFileSync, writeFileSync } from "node:fs";
import { compile, describe, formatDiagnostic, lint, toDxf } from "@chanmeng666/archlang";

const file = process.argv[2];
const source = readFileSync(file, "utf8");
const show = (d) => console.log(formatDiagnostic(source, d));

const { scene, diagnostics } = compile(source);
const errors = diagnostics.filter((d) => d.severity === "error");
if (errors.length > 0) {
  errors.forEach(show);
  console.log("the plan does not compile: nothing checked, no DXF written");
  process.exit(1);
}

// compile()'s own warnings (W_ROOM_OVERLAP, ...) and the default lint rules
const findings = [...diagnostics, ...lint(source)];
findings.forEach(show);
const noWayIn = describe(source).access.rooms.filter((r) => !r.reachable).map((r) => r.id);
console.log("rooms with no way in:", noWayIn.length ? noWayIn.join(", ") : "none");

if (findings.length > 0) {
  console.log("no DXF written: fix the plan first");
  process.exit(2);
}
const out = file.replace(/\.arch$/i, "") + ".dxf";
writeFileSync(out, toDxf(scene));
console.log(`wrote ${out}`);
```

Run `node check.mjs step-2.arch`, then the same for `step-3.arch`:

```text
$ node check.mjs step-2.arch
warning[W_ROOM_DISCONNECTED]: Room "Bedroom" has no door or opening — it can't be entered.
   --> 19:3
   |
19 |   room id=r_bed    at (4000,0)    size 3000x3000 label "Bedroom"           uses bedroom
   |   ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
   = help: Add a `door` or a cased `opening` on one of its walls.
rooms with no way in: r_bed
no DXF written: fix the plan first
$ node check.mjs step-3.arch
rooms with no way in: none
wrote step-3.dxf
```

The first run exits with status 2 and the second with 0. A plan that does not parse stops before
any check and exits with status 1. Here `room` in step 2 was misspelt `rooom`:

```text
$ node check.mjs broken.arch
error[E_PARSE]: Unknown statement "rooom"
   --> 19:3
   |
19 |   rooom id=r_bed    at (4000,0)    size 3000x3000 label "Bedroom"           uses bedroom
   |   ^^^^^
   = help: did you mean `room`?
the plan does not compile: nothing checked, no DXF written
```

With the suggested 900 mm door pasted into step 2 instead, the script reports the same
`W_OPENING_AT_JUNCTION` as route 1 and writes no DXF. The script reports what `compile()` and the
default `lint()` rules find, and any finding stops it. Route 1's `validate` with `strict: true`, as
run here, applies the same gate. The differences are that `validate` can also take a profile, an
intent or a room graph, and that the hosted server runs a build of the main branch, not the npm
release 1.74.1. The rule that a DXF waits until nothing is reported is this script's, not
ArchLang's. The script confirms that the bedroom has a way in, but it cannot tell whether the brief
wanted that door off the hall at 800 mm. That check is still yours, as on route 1.

For more of the library, see [Packages built on ArchLang](/extend#for-developers) and the
[JavaScript library](/javascript).

## FAQ

### What floor-plan tools can an AI agent use?

MCP servers (ArchLang, FloorGen, Skopia, WalkMyPlan, Simple House Planner, parti-mcp), skills
(ArchLang, OpenPlan3D, Autodesk OAS), a text language with a compiler (ArchLang), and web apps
the agent writes files for (OpenPlan3D). The table above says what each takes in and gives out.

### Which of these are open source?

As their own pages state: ArchLang (MIT), OpenPlan3D (MIT), parti-mcp (MIT), Autodesk OAS
(Apache-2.0) and Mermaid (MIT). FloorGen and Simple House Planner state no software licence,
Skopia says its engine's source is not public, and WalkMyPlan's public repository holds the MCP
server's metadata and documentation.

### Can an agent check a plan it wrote?

With ArchLang, `describe` returns the rooms, areas and reachability from the entrance, and `lint`
returns advisory warnings such as a windowless bedroom or a room with no door, each with a fix. The
table notes where another tool's page lists a report or validation step of its own.

### Is an ArchLang plan ready for a building permit?

No. Treat it as a concept or scheme-stage drawing to discuss and develop, then take it to a
professional for anything that needs approval. For any other tool, read what its own page says.

## Next

- [Floor plan MCP server](/mcp): set up ArchLang's server in each host.
- [Use it from an agent](/agents): the CLI loop, exit codes and JSON output.
- [Generate a floor plan with a coding agent](/floor-plan-with-a-coding-agent): install and the loop.
