# HUNT-55: is every example and every sentence in the documentation still right today?

Base: `origin/main` at `c3bf5f5b9`, version 1.88.0, Linux, Node 22. Read only: this branch adds this
report and `report/`, and changes no product file.

**1,944 sentences were each tested against the built compiler, CLI, MCP server or 3D package. 1,926 hold.
18 do not, which make 17 confirmed findings** (7 medium, 10 low). Nothing in the findings crashes or hangs.

Also run: all 799 `arch` blocks in the repository's documentation (154 whole plans, 645 fragments). Eleven whole
plans have an error. Ten are entries of `error-codes.md` that demonstrate one. The other, in
`.github/actions/arch-render/README.md:35`, is abbreviated with `…` and is not meant to run.

## Run it again

```sh
npm ci && npm run build
npm -w packages/archlang-3d run build   # only for the two 3D findings and the 3D pages
node report/run.mjs                     # about 3 minutes, four processes: the table and the findings below
node report/one.mjs langref1            # one file of claims, only what does not hold
node report/fences.mjs                  # every `arch` block
```

Each claim quotes its sentence exactly, so an edited sentence stops the script with `quote not found`. Nothing is
random. CLI claims run in a new empty directory each. `run.mjs` exits 0 when exactly the sentences
below fail. Each finding was also run by hand from an empty directory with the commands given here.

In the inputs, `archlang` is `node dist/cli.js`. Line numbers are those of the base commit.

## Medium

### A5. An imported component cannot find the components of its own module

`docs/language-reference.md:901`: "A component that `m.arch` itself imports from `n.arch` sees `n.arch`'s `let`s,
not `m.arch`'s."

```text
n.arch  plan "N" { let W = 2000
          component s2() { room id=r at (0,0) size W x 300 } }
m.arch  plan "M" { import "n.arch": s2
          component s1() { place s2() as i at (0,0) } }
p.arch  plan "P" { import "m.arch": s1
          place s1() as g at (0,0) }
```

- Command: `archlang compile p.arch -o p.svg`.
- Actual: `E_UNKNOWN_COMPONENT`, `Unknown component "s2"`, exit 2. The same happens when `s2` is a helper written in
  `m.arch` itself.
- **Silent variant:** add `component s2() { room id=mine at (0,0) size 777x300 }` to `p.arch`. Exit 0, no diagnostic, and
  `s1` draws the importer's room: `archlang describe p.arch` says `g.i.mine: 0.23 m²`.
- Expected: `g.i.r`, 2000 x 300 mm = 0.6 m². Adding `import "n.arch": s2` to `p.arch` gives exactly that. Otherwise the
  page has to say that an import by name needs its helpers imported too, and that a component of the same name in the
  importing plan takes over. It promises private helpers only for the `as` form (`:846`).
- Source: `src/ir/expand.ts`, `case "instance"`: one table of component names for the whole plan.

### D1. `W_GARAGE_TOO_NARROW` promises 2700 mm of clear width and measures between wall centrelines

`docs/error-codes.md:5554`: "2700 mm of clear width per bay, which is a body plus the room to open a door on each side".

```text
plan "P" {
  wall id=w exterior thickness 200 { (0,0) (2700,0) (2700,6000) (0,6000) close }
  room id=g at (0,0) size 2700x6000 label "Garage" uses garage
  door garage on w at 1350 width 2400
}
```

- Command: `archlang lint p.arch`.
- Actual: no `W_GARAGE_TOO_NARROW`, with 2700 - 2 x 100 = 2500 mm clear. With 400 mm walls, 2300 mm clear is
  silent as well. The first width that warns is 2699 drawn, 2499 clear.
- Expected: a warning below 2700 clear, which is 2899 drawn here, or a sentence that says "between wall centrelines". The
  warning's own hint repeats "2700 mm of clear width". `docs/says-no.md:243` already says the rule reads the centrelines, so
  the two pages disagree. The depth half of the same rule does measure between inner faces.
- Source: `src/lint/rules/per-room.ts:781`.

### C1. The names that "count as indoors" do not apply to a `window`

`docs/analysis.md:3606`: "`Glazed porch`, `封阳台`, `Food court`, ... and a winter garden count as indoors", in the passage on
the names "the daylight checks read".

```text
plan "P" {
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=c partition thickness 100 { (4000,0) (4000,4000) }
  room id=b at (0,0) size 4000x4000 uses bedroom
  room id=q at (4000,0) size 4000x4000 label "Food court"
  window on c at 2000 width 1000
}
```

- Commands: `archlang lint p.arch`, `archlang score p.arch --taste generic --json`.
- Actual: no `W_BEDROOM_NO_WINDOW`, and R7 (daylight) measures 1 of 1. R12 on the same plan measures 0 of 1.
- Control: with `door glazed_sliding on c at 2000 width 1000` in place of the window, `W_BEDROOM_NO_WINDOW` is raised.
- Expected: no daylight from an indoor room for either, or a sentence saying that R7 and the window lint count every window
  on the room's edge and that the names decide only glazed doors and R12. `W_HABITABLE_NO_WINDOW`'s entry reads that way,
  so the page may be the side to change.
- Source: `src/analyze/storey-light.ts` (`buildingLight`), `src/analyze/daylight.ts` (`otherLight`, doors only).

### B3. `ridge(1000)`, the page's own example, does not raise `W_ROOF_WORD_PLACED`

`docs/language-reference.md:3779-3783`: "A clause word followed by `=` or `(` starts a statement instead (`flat = 2`,
`ridge(1000)`) ... In a plan with a component of that name such a call places it, and `W_ROOF_WORD_PLACED` says so".

```text
plan "P" {
  units mm
  component ridge(a) { column at (a,2000) size 300x300 }
  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  roof overhang 400 ridge(1000)
}
```

- Command: `archlang compile p.arch -o p.svg`.
- Actual: exit 0, no diagnostic, the column is drawn and the roof has no ridge. `rise` behaves the same. With `verge` in
  place of `ridge` the warning comes.
- Expected: the warning, or a sentence naming the five words that raise it, as `docs/error-codes.md` does (`eaves`, `ceiling`,
  `slope`, `flat`, `verge`).
- Source: `ROOF_CLAUSE_EXAMPLES` in `src/clause-order.ts`, read by `src/parser.ts`.

### E1. `describe --level 2` does not carry every storey in `levels[]`

`docs/cli-reference.md:441` and `archlang describe --help`: "the upper storey's rooms/areas/access as the top-level facts
(`levels[]` carries every storey)".

```text
plan "H" {
  level 1 { room at (0,0) size 3000x3000 }
  level 2 { room at (0,0) size 3000x3000 }
}
```

- Command: `archlang describe h.arch --level 2 --json`.
- Actual: `levels` holds one entry, storey 2. Without `--level` it holds two.
- Expected: two entries, or the sentence changed. `docs/analysis.md:886` says the opposite and is right: "`levels[]` narrows
  to it". An agent that follows the help loses the other storeys.
- Source: the `describe` examples in `src/manifest.ts`.

### E3. `archlang://plan-schema` does not exist

`docs/recognition-to-plan-json.md:11`: "the schema ... which the MCP server also serves as `archlang://plan-schema`".

- Command: `resources/list` to `packages/mcp/src/server.ts` over stdio (`node report/one.mjs pages3`).
- Actual: `archlang://spec`, `context`, `schema`, `grammar`, `intent-schema`, `capabilities`. The Plan JSON schema is
  `archlang://schema`, as `packages/mcp/README.md:182` says.
- Expected: `archlang://schema` in the sentence. A reader who follows it cannot read the resource.

### A3. A room name wraps although it fits on one line

`docs/language-reference.md:1988`: "the fewest lines that fit". `:2016`: "Width is an estimate covering two faces,
character by character, taking the wider of Roboto ... and Helvetica Bold".

```text
plan "P" {
  room id=a at (0,0) size 2000x6000 label "Dining Hall"
  room at (2000,0) size 9000x6000
}
```

- Command: `archlang compile p.arch -o p.svg`.
- Actual: two lines, `Dining` and `Hall`, at a label size of 330.
- Expected: one line. By hand from the Helvetica Bold widths, `Dining Hall` is 5.22 em, 5.22 x 330 = 1,723 mm, under the
  2,000 mm room. It goes on one line from about 2,260 mm wide, which matches a flat 0.62 em a character. `Living Kitchen
  Dining Hall` takes four lines where three fit.
- Source: `src/label-placement.ts` (`wrapLabels`), `src/text-layout.ts` (`fewestLines`), `src/text-metrics.ts` (`textWidth`). The
  later shrinking step does measure by character. Related, not the same: HUNT-48 M2 (accented letters).

## Low

### A2. "Any order" does not hold for words that belong to the placement

`docs/language-reference.md:1152-1154`: "the clauses after the placement come in any order, each at most once".

| Statement, with a wall `w` and a room `a` | Actual (`archlang compile`) |
|---|---|
| `furniture sofa against wall w size 2000x900 side left` | `E_PARSE` Unknown statement "side", and `E_FURN_AGAINST` |
| `furniture sofa against wall w side left size 2000x900` | draws |
| `room id=b right-of a size 1000x1000 gap 100` | `E_PARSE` Unknown statement "gap" |
| `room id=b right-of a gap 100 size 1000x1000` | draws |
| `furniture wc in a anchor top rotate 0 inset 50` | `E_PARSE` Unknown statement "inset" |

Expected: the page lists the words that are part of the placement and stay in order (`segment`, `offset`, `side`, `align`, `gap`,
`flush`, `inset`). Source: `src/elements/furniture.ts`, `src/elements/room.ts`, `src/clause-order.ts`.

### A1. The wall ids in the component example do not exist

`docs/language-reference.md:694`: "(`west.wall_1` / `east.wall_1`, never `wall_1` / `wall_4`)".

```text
plan "P" {
  component k() { wall exterior thickness 200 { (0,0) (3000,0) } }
  place k() as west at (0,0)
  door on west.wall_1 at 50% width 900
}
```

`archlang compile`: `E_ATTACH_WALL_REF`, exit 2. `door on west.exterior_1` compiles. An automatic wall id is its category and a
number, so the example should be `west.exterior_1`.

### A4. `E_FACING_TRANSPOSED` is described the wrong way round for a WC

`docs/language-reference.md:3088`: "a turn that would put a catalogued piece's back on its short side is
`E_FACING_TRANSPOSED`".

- `furniture wc at (3000,1000) facing q` with `furniture chair id=q at (0,1200) size 500x500` is refused: "puts the back of wc
  "wc_1" on its short side; write `size 700x400`". The WC is 400 x 700, so unturned to the side its back lies on the long side.
- With `size 1400x700` the back is on the 700 mm short side, and it compiles.
- Expected: "on a side other than the one the catalogue puts it on". The message and `docs/error-codes.md` (`E_FACING_TRANSPOSED`)
  share the wording. Source: `src/elements/furniture.ts`, `src/error-catalog/furniture.ts`.

### B1. `finish` adds `schedule rooms` to a plan that has a `schedule`

`docs/language-reference.md:6368`: "| `schedule rooms` | the plan has no `schedule` and has rooms |".

`plan "P" { schedule openings room at (0,0) size 3000x3000 }` through `archlang finish p.arch --dry-run --json` adds `schedule rooms`.
The result is sensible. The condition should read "no `schedule rooms`". Source: `src/finish.ts`.

### B2. `reads-invalid` is not given for a malformed expression node

`docs/language-reference.md:7280`: an entry of `exprs` "is not an expression tree as the parser builds one (a node missing a field,
...)".

A plugin element with `reads: () => ({ exprs: [{ t: "num" }] })`, or `[{ t: "idnt", name: "w" }]`, then
`describe(source, { plugins, facts: ["depends"] })`. Actual: a normal row with empty `on`, `params` and `axes`, nothing under
`unknown`. `[{}]` does give `reads-invalid`. A mistyped node therefore reads as "depends on nothing". Source: `wellFormed` in
`src/cursor-reads.ts`.

### C2. R16 leaves out doors from outside, and the page does not say so

`docs/analysis.md:3630`: "per door into a room under 15 m² (not a hall)".

```text
plan "P" {
  wall id=w exterior thickness 200 { (0,0) (3200,0) (3200,3200) (0,3200) close }
  room id=r at (0,0) size 3200x3200 uses living
  door on w at 1600 width 800
}
```

`archlang score p.arch --taste generic --json`: R16 is `assessable: false`, `too-few-items`, for a 10.24 m² room with a door.
Expected: "per door between two rooms", the wording of the comment in `src/taste/criteria.ts` (`R16.judge`).

### E4. The 3D preview no longer builds winders as a level landing

`docs/whats-new.md:683`: "The 3D preview builds a winder landing as a level landing for now."

Save the page's own "Winder stair" block, then `archlang3d build p.arch -o p.glb`, with and without `winders 4`. The stair has
456 triangle indices with it and 396 without. `packages/archlang-3d/src/mesh/stair.ts` builds one tread for each winder.

### E5. The 3D preview does build a balcony's railing

`docs/whats-new.md:747`: "A balcony's railing is not built yet; the limits line under every 3D preview says so."

```text
plan "B" {
  room id=r at (0,0) size 4000x3000 uses living
  walls from rooms exterior 200 partition 100
  door on r.bottom at center width 900
  outdoor balcony id=bc at (4100,0) size 1500x3000
}
```

`archlang3d build p.arch -o p.glb`: the GLB has a node `fence:bc:rail`. `docs-site/3d.md` describes the railing, and the
limits line no longer mentions it.

### E2. The agent page gives old sizes for `archlang context`

`docs-site/agents.md:78`: "the catalog alone is about 100 KB, where the bundle is about 220 KB in all."

`archlang context --section errors | wc -c` gives 110,770 and `archlang context | wc -c` gives 240,329. `archlang context --help` and
`docs/cli-reference.md` say 111 KB and 240 KB.

### E6. `describe --select` does not mark its result as narrowed

`docs-site/agents.md:129-131`: "`--select`, `--room`, `--code` and `--severity` narrow what you *read* ... and a narrowed result says so
(`filtered: true`, `total_diagnostics: n`)." `docs/analysis.md:3228` says the same.

| Command, on a plan with one room | `filtered` | `total_diagnostics` |
|---|---|---|
| `archlang describe p.arch --json --select rooms` | absent | absent |
| `archlang describe p.arch --json --room room_1` | `true` | absent |
| `archlang lint p.arch --json --code W_NO_ENTRANCE` | `true` | present |

`describe` never filters its diagnostics, so the count is not needed there, but the sentence promises both keys for all four flags.

## Not confirmed, for a person to judge

- `language-reference.md:1031` leaves "a loop already at `while`'s 10,000-iteration cap" without a fix. A loop of exactly 10,000 gets
  one. Only 10,001 is left alone.
- `language-reference.md:6458`: a different placement rule "gives `changed`". Going from `at center` to `at 2000 from start` with the same
  centre gives no row, and a lock passes. "Placement rule" may mean only the host.
- `language-reference.md:801` names room, `place`, a wall's door, room as an order Plan JSON cannot hold. That exact order came back
  unchanged.
- `W_DOORWAY_BLOCKED` and `W_EXIT_APPROACH_BLOCKED` are silent 1 mm inside their stated limits (299 of 300, 913 of 914).
- The `W_*_OFF_WALL` entries carry a machine fix that their "Fix" paragraphs do not mention.
- A comment in `examples/furnished-flat.arch` says eighty-three catalogued kinds. The catalogue has 119.

## Seen again, already reported, not counted

- `W_BOUNDARY_NO_WALL` counts the end wall's thickness in the run (HUNT-51 L6).
- `E_LEVEL_MIX` leaves `datum level` out of its list (HUNT-51 L33). `show route <kind>` is also allowed there and missing.

Every finding above was searched for in `docs/plans/product-roadmap/cards.md` and in the reports of HUNT-34 to 45, 47 to 52. No
report file was found on the HUNT-46 branch.

## What was run, by page

"Checks" can exceed "Sentences" where one sentence has two tests.

| Page | Sentences | Checks | Wrong |
|---|---:|---:|---:|
| `.github/actions/arch-render/README.md` | 2 | 2 | 0 |
| `README.md` | 1 | 1 | 0 |
| `docs-site/3d.md` | 5 | 5 | 0 |
| `docs-site/agents.md` | 10 | 10 | 2 |
| `docs-site/check-a-floor-plan.md` | 9 | 9 | 0 |
| `docs-site/embed.md` | 2 | 2 | 0 |
| `docs-site/extend.md` | 8 | 8 | 0 |
| `docs-site/floor-plan-dsl.md` | 4 | 4 | 0 |
| `docs-site/floor-plan-with-a-coding-agent.md` | 2 | 2 | 0 |
| `docs-site/floor-plans-as-code.md` | 2 | 2 | 0 |
| `docs-site/guide.md` | 5 | 5 | 0 |
| `docs-site/install.md` | 4 | 4 | 0 |
| `docs-site/javascript.md` | 9 | 9 | 0 |
| `docs-site/mcp.md` | 5 | 5 | 0 |
| `docs-site/relational.md` | 11 | 11 | 0 |
| `docs-site/text-to-dxf-floor-plan.md` | 8 | 8 | 0 |
| `docs-site/vs-mermaid.md` | 2 | 2 | 0 |
| `docs/analysis.md` | 258 | 258 | 2 |
| `docs/axonometric.md` | 23 | 23 | 0 |
| `docs/cli-reference.md` | 164 | 164 | 1 |
| `docs/common-mistakes.md` | 9 | 9 | 0 |
| `docs/edit-one-room.md` | 21 | 21 | 0 |
| `docs/error-codes.md` | 293 | 295 | 1 |
| `docs/from-an-image.md` | 5 | 5 | 0 |
| `docs/furniture.md` | 55 | 55 | 0 |
| `docs/import.md` | 4 | 4 | 0 |
| `docs/intent.md` | 62 | 62 | 0 |
| `docs/language-reference.md` | 790 | 790 | 9 |
| `docs/recognition-to-plan-json.md` | 10 | 10 | 1 |
| `docs/repair-a-room.md` | 7 | 7 | 0 |
| `docs/says-no.md` | 17 | 18 | 0 |
| `docs/whats-new.md` | 74 | 74 | 2 |
| `llms-install.md` | 1 | 1 | 0 |
| `packages/archlang-3d/README.md` | 9 | 9 | 0 |
| `packages/markdown/README.md` | 1 | 1 | 0 |
| `packages/mcp/README.md` | 19 | 19 | 0 |
| `tools/bed-access/README.md` | 7 | 7 | 0 |
| `tools/bed-review/README.md` | 4 | 4 | 0 |
| `tools/candidate-comparison/README.md` | 1 | 1 | 0 |
| `tools/cross-storey/README.md` | 1 | 1 | 0 |
| `tools/dishwasher-door/README.md` | 3 | 3 | 0 |
| `tools/host-side/README.md` | 1 | 1 | 0 |
| `tools/plan-to-geojson/README.md` | 2 | 2 | 0 |
| `tools/quantity-review/README.md` | 4 | 4 | 0 |
| `tools/receiver/README.md` | 2 | 2 | 0 |
| `tools/remodel/README.md` | 2 | 2 | 0 |
| `tools/reusable-parts/README.md` | 1 | 1 | 0 |
| `tools/solver-host/README.md` | 1 | 1 | 0 |
| `tools/turning-space/README.md` | 1 | 1 | 0 |
| `tools/window-swing/README.md` | 3 | 3 | 0 |
| Total | 1944 | 1947 | 18 |

CLI flags and exit codes: the claims for `cli-reference.md` run every command and its exit codes 0, 1, 2, 3 and 4. For every flag,
the replay scripts on `wip/codex/hunt-38` were also run at this base: 34 help screens, 219 flags, 99 examples and 1,487
input and output cases, 0 failed. The same branch's link check found 0 missing among 5,680 local links and 4,631 anchors.

## Not done

- Not every sentence was tested. The long pages were sampled through their rules, limits, defaults and printed
  output. `furniture.md`'s rule summary table, the longest geometric exceptions, and the sentences on step budgets are not covered.
- Not read sentence by sentence: `CONTRIBUTING.md`, `docs/testing.md`, `docs/seo.md`, `docs/hosting-and-domains.md`,
  `docs/integrations.md`, `docs/backlog*.md`, `docs/plans/`, `docs/adr/`, `docs/agents/`, `docs/showcase.md`, the gallery and
  examples pages, `tools/editor-host/README.md` and the longer part of `tools/extend-without-fork/README.md`. Of
  `packages/archlang-3d/README.md` only nine sentences were run.
- Fragments that are not whole plans were compiled inside a plan. 213 of 645 have errors. Those outside `error-codes.md` refer to
  elements not in the fragment or are abbreviated with `…`. Those in `error-codes.md` were covered through the page's claims, not
  reviewed one by one.
- Not run, for lack of network or because they publish or cost: the hosted MCP server, the live sites, YouTube and community links, the VS
  Code extension, GitHub Actions themselves, `claude`, `codex` and `gemini` install commands, video export.
- The repository's own test suites were not run.
