# Release audit of RM9.691 and RM9.708

| Input | Commit |
| --- | --- |
| origin/main | `f405442b7e857c0c6115d27964a78286b5cf5f1a` |
| origin/codex/rm9.691 | `245c268844f6b67e3d86d2f6eac9b2d3f79069a8` |
| origin/codex/rm9.708 | `b18366e32c3a52d43af899338454e438871da353` |

I merged .691 then .708 on detached HEAD from the pinned main. Both merges were clean. The resulting Git tree is `f390d7b111953b106261e7bf05b83bc1ced43cdb`. The delivery branch has main's product code. Only the audit lives here.

**Release recommendation.** Hold the two changes for G2, G1 and W1. The merged build can invent an entrance, remove a real one, and delete an authored comment during automatic loop conversion. The two entrance errors also change daylight credit for glazed doors. The checks below distinguish the six findings from one known duplicate and one undecided tie.

## Reproduction

Use Node 24 (run here on Linux with 24.22.3 and npm 11.19.1). From this branch with the three commits available, use fresh sibling paths. The reproductions use original synthetic plans. The separate corpus check only compares local files. Seed 32 is fixed, and the targeted cases are exhaustive over the listed choices.

```sh
git worktree add --detach ../hunt32-merged f405442b7e857c0c6115d27964a78286b5cf5f1a
(
  cd ../hunt32-merged
  git merge --no-ff --no-edit 245c268844f6b67e3d86d2f6eac9b2d3f79069a8
  git merge --no-ff --no-edit b18366e32c3a52d43af899338454e438871da353
  git rev-parse 'HEAD^{tree}'
  npm ci && npm run build
)
npm ci && npm run build
node --import tsx report/contacts.mjs
```

For each G1–G3 key below, substitute it for `G1-1000-door` in these commands. The script prints both versions, selecting fields from `describe`, `lint`, `buildingLight` and the table in the actual SVG. `--source` emits the complete .arch. The CLI commands check the merged result. Omit unrelated warnings when comparing the excerpts.

```sh
key=G1-1000-door
node --import tsx report/contacts.mjs "$key"
node --import tsx report/contacts.mjs "$key" --source > "../$key.arch"
for cmd in describe lint compile; do
  node ../hunt32-merged/dist/cli.js "$cmd" "../$key.arch" --json
done
```

## Deduplication

I checked `docs/plans/product-roadmap/cards.md` on the pinned tree. RM9.691 covers missing wall-face contacts. RM9.704 concerns physical obstructions and junction warnings, RM9.705 concerns light through a neighbouring partition and corner orientation, and RM9.707 concerns enclosure. RM9.708 covers lost CR-only statements and tabs in `finish`. I group effects of the same decision across opening types, the graph, lint and the table. An existing discrepancy in main is identified separately. P1 means a materially wrong route or silent loss of authored content. P2 means a narrower inconsistency or a source fidelity failure.

## Results

**2,558 distinct .arch inputs, 44 with confirmed discrepancies.** There are 2,406 synthetic inputs and 152 corpus controls. Three of the 44 reproduce an existing card. The remaining **41 inputs reduce to six findings**. This includes main comparisons where only a subset of the failing layouts regressed. The inputs deliberately include counterexamples, so these counts do not estimate prevalence.

| Replay with `node --import tsx` | Inputs | Affected | Scope |
| --- | ---: | ---: | --- |
| `report/contacts.mjs` | 27 | 27 | G1, G2, G3 |
| `report/comments.mjs` | 4 | 4 | W1 |
| `report/sweep.mjs` | 2,217 | 3 | all 1,101 integer thicknesses, only RM9.705 mismatches |
| `report/edges.mjs` | 20 | 8 | G4, W2 |
| `report/writers.mjs --all` | 132 | 0 | 264 source-edit paths, subject to the output contracts below |
| `report/variants.mjs` | 6 | 2 | G1 and G2 glazing, four unconfirmed U1 inputs |
| `report/corpus.mjs` | 152 | 0 | 153 repository files, one byte-identical duplicate |

The table counts distinct source inputs across replays and interfaces. It excludes generated outputs, intermediate edits and the artifact-only checks below. A stricter audit counting **every** difference on otherwise untouched lines, including a new final break and LF in repair previews, flags **61** inputs, explained at the end.

**Thin walls.** 652 sweep cases, four G4 controls and 142 corpus plans with all walls below 400 mm give **zero changes in 798 comparisons** of SVG, serialized `describe` and `lint` against main. The corpus pass also compared compilation errors. All 152 distinct inputs compiled on both revisions and no corpus output changed. These are differential controls only. No repository plan is used as a reproduction.

The sweep calculates expected rectangular contacts and aperture overlaps before reading observations. It uses 21 detailed sections plus seeded fill, centreline, flush, just inside and outside, end offsets −1 to +451, both corners, a 1050 mm high low wall alongside a full partition and a three-room junction. Of the 2,217 plans, 843 change at least one output. Expected recoveries are excluded from the failure count. At a three-room gap the sweep reads the window result without asserting a unique owner.

### Write checks and limits

`report/writers.mjs` runs the CLI dispatcher against real files and the local MCP server via the SDK. It checks LF, CRLF, CR, two LF/CRLF patterns and a mix with a bare CR inside a comment. With LF present the bare CR is comment data. Every layout includes Unicode comments and a blank, both with and without a final break. It compares surviving lines including terminators, checks write hashes where returned, recompiles both passes, compares SVG, summary, diagnostics and lint to LF controls, and verifies unchanged SVG for layout-preserving operations. `--all` prints escaped sources, both results and status. Otherwise it prints exceptions and totals.

- CLI `fmt --write` plus stdin, `finish` (both, each stage and reissue), `fix` (loop, inline-let, extract-let, relative-room), `repair -o`, `reroll --write`, `transform --scale 2` and `edit`. MCP `fmt`, `finish`, `fix`, `repair`, `reroll` and `edit`. CLI edit and MCP return text or edits. The script applies reroll spans in reverse order.
- On the ordinary fixtures, repeatable edits settle on pass two with no changes, zero passes or no suggestions. Repeating the three named refactors returns `name-taken`, `unknown-name` or `unsupported-shape`. Reusing the original edit hash returns `changed-draft`. These leave the text alone. Scaling twice intentionally multiplies dimensions twice. The independent width check is 3200 → 6400 → 12800.
- `node --import tsx report/outputs.mjs` reuses four inputs. Two runs of `compile`, `batch`, `preview` and the initial render of `watch` leave the source intact and produce identical artifacts. `md --in-place` keeps the fenced bytes and settles on its second run for LF, CRLF and mixed Markdown. A CR-only Markdown wrapper yields zero recognised blocks on both runs, so it does not exercise an edit. `new` and `import --from openplan3d` create identical compilable files in fresh destinations. They have no pre-existing .arch lines to preserve.
- This was a local CLI and MCP audit on Linux. No live service, native Windows or VS Code session was involved.

## Confirmed findings

### P1 · G2 · A shallow room turns an internal connection into an entrance

Run `G2-1000-door`, then `G2-1000-window` (replace `door` with `window`). Nine targeted cases include cased openings. A tenth tests glazing via `node --import tsx report/variants.mjs`.

```arch
plan "Test" {
wall id=w exterior thickness 1000 { (0,0) (6000,0) }
room id=a at (0,500) size 6000x400 uses living
room id=b at (0,-3500) size 6000x3000 uses living
door id=d on w at 3000 width 900
schedule openings
}
```

**Geometry.** At x=3000 the faces are y=±500. The entire span [2550,3450] meets a at +500 and b at −500. The first 400 mm past the positive face are floor. Neither side is outside. Expect `between:["a","b"]`, `ambiguous:false`, no entrance and `a / b` in either row. The wall label alone cannot create an entrance. See `docs/analysis.md` under `doors[].between` and `docs/error-codes.md` under W_ROOM_DISCONNECTED, “A door or opening on its wall reaches the wall face or the usual edge tolerance (200 mm by default), whichever is farther from the centreline.”

**Observed.** Main missed both rooms, reported `["exterior"]`, no entrance and W_NO_ENTRANCE. Merged reports `["exterior","b"]`, `ambiguous:false`, `entrances:["d"]`, b reachable, D01 `exterior / b`, W_ROOM_UNREACHABLE for a and no W_NO_ENTRANCE. With the window, main had null room and W01 `-`. Merged has room a, light `[["a","N"],["b","S"]]`, no windowless warning, yet W01 only `b`.

**Glazing check.** Substitute `door id=d glazed_sliding on w at 3000 width 1800`. The entire span still connects two indoor floors. Main's glazed list is empty. Merged credits b with daylight and drops one W_HABITABLE_NO_WINDOW. `src/analyze/daylight.ts:otherLight` reads the false exterior endpoint.

**Cause and cards.** In `src/analyze/connectors.ts`, `openingFloors` finds both, but `faceConnection` substitutes outside for the empty probe at +1000 and `connectorConnection` accepts the pair before consulting the nearer endpoint. `src/opening-schedule.ts:openingRows` reuses that pair. Related to RM9.691, distinct new false entrance. No matching card.

### P1 · G1 · A gap behind the first room removes the only entrance

Run `G1-1000-door`. Six targeted cases cover doors and cased openings. A seventh tests glazing via `node --import tsx report/variants.mjs`.

```arch
plan "Test" {
wall id=w exterior thickness 1000 { (0,0) (6000,0) }
room id=a at (0,0) size 6000x900 uses living
room id=b at (0,900) size 2950x3000 uses living
room id=c at (3050,900) size 2950x3000 uses living
door id=d on w at 3000 width 900
schedule openings
}
```

**Geometry.** The inside face y=500 is covered by a across all 900 mm. No floor at y=−500. Rooms b and c start 400 mm beyond that face. Their 100 mm gap cannot split the front room. Expect `["exterior","a"]`, no ambiguity, entrance d and D01 `exterior / a`. The gap condition in `docs/analysis.md` under `edges[].ambiguous` says “when the opening spans two rooms on one face and its centre falls in the gap between them.” Here the opening spans only a.

**Observed.** Main got the pair and entrance right but already reported `straddles:["b","c"]`. Merged gives `doors[0].between:["a"]`, edge `["a",""]`, `ambiguous:true`, `entrances:[]`, no reachable room and D01 `a`. W_CONNECTOR_AMBIGUOUS and W_NO_ENTRANCE appear.

**Glazing check.** Substitute `door id=d glazed_sliding on w at 3000 width 1800`. The door still faces the outside and lights a. Main credits a, merged gives it no light and a third W_HABITABLE_NO_WINDOW. `src/analyze/daylight.ts:otherLight` skips the ambiguous edge.

**Cause and cards.** In `src/analyze/connectors.ts:connectorFaces` the +1000 probe is already behind a. `connectorConnection` uses that remote split to veto the pair despite the unique nearer floor. The new veto changes reachability. No matching card. Unlike RM9.704, no crossing partition is present.

### P1 · W1 · Automatic loop conversion silently deletes a standalone comment and blank

Run `node --import tsx report/comments.mjs`. It uses `fix test.arch --json` on a real file and MCP `fix({source})` over paired SDK transports. Save this as CR only, no final break, including one empty line before the inner closing brace.

```arch
plan "Test" {
  let i = 0
  while i < 3 {
    column at (i * 500, 0) size 100x100
    i = i + 1
    # Leave clearance

  }
}
```

**Expected.** The increment alone accounts for one deleted statement. The next two lines are outside it. Keep `"    # Leave clearance\r\r"` exactly once or decline. The column centres remain (0,0), (500,0), (1000,0). The comment-preservation invariant is explicit in `src/while-fix.ts` above `buildCandidateEdit` (“declines rather than silently drop it”). A proof about the drawing cannot prove this byte invariant.

**Observed.** Main declines the CR rewrite (`passes:0`). Merged CLI reports `passes:1,wrote:true`, applicability `machine-applicable`. CLI and MCP both produce exactly `"plan \"Test\" {\r  for i in 0..3 {\r    column at (i * 500, 0) size 100x100\r  }\r}"`. Second pass has zero passes, CLI `wrote:false`. The SVG and semantic summary match, with W_WHILE_DEPRECATED gone. The comment and blank are gone too. All four layouts fail on merged. LF, CRLF and mixed already failed on main, so CR is the newly exposed loss.

**Cause and cards.** `src/while-fix.ts:buildCandidateEdit` takes the body only to the start of the increment, then resumes at the indentation of the closing brace. The new CR-aware line check admits this unsafe slice. Consumers are `src/cli/commands-author.ts:cmdFix` and `packages/mcp/src/tools.ts:registerTools`. No matching card. RM9.708 concerns a comment swallowing code in `finish`, a different edit.

### P2 · G3 · A valid end contact disappears when the opposite side has a normal hit

Run `G3-400-window` and `G3-400-door`. Twelve targeted cases include cased openings.

```arch
plan "Test" {
wall id=w partition thickness 400 { (0,0) (6000,0) }
room id=a at (0,200) size 3000x3000 uses living
room id=b at (0,-3200) size 6000x3000 uses living
window id=d on w at 3100 width 900
schedule openings
}
```

**Geometry.** Both rooms are flush. The centre is 100 mm past a, within the 200 mm rectangular end tolerance. The aperture [2650,3550] overlaps a by 350 mm and b by 900 mm on opposite sides. Expect W01 `a / b`. The ROOM(S) row of `docs/language-reference.md` says “a window lists the room it serves (`describe().windows[].room`) and, on a wall between two rooms, the other one too.” The 200 mm end rule is also exercised by `test/thick-wall-openings.test.ts` for a single contact.

**Observed.** Main W01 `a / b`, merged W01 `b`. Both versions report window room a, light in both rooms and no W_HABITABLE_NO_WINDOW. With a door, main reports `["a","b"]`. Merged reports `["b"]`, edge `["b",""]`, `ambiguous:false`, D01 `b`, yet neither room gets W_ROOM_DISCONNECTED. The E facing already present in main is outside this count.

**Cause and cards.** `src/analyze/connectors.ts:connectorConnection` replaces all edge contacts with normal hits and restores a lone contact only if there are no hits anywhere. `src/analyze/connector-facts.ts:openingContact` keeps it for daylight and `src/lint/rules/per-room.ts:hasWayIn`. `src/opening-schedule.ts:openingRows` drops it. No matching card. Unlike RM9.705 the opening overlaps both rooms, and the regression is in the table and graph.

### P2 · G4 · Daylight advice points to a wall that stops before the room

Run `node --import tsx report/edges.mjs` and read `G4-1200` and `G4-1200-window`. It runs `lint - --json` and `describe - --json`. Six failures in 18 inputs.

```arch
plan "Test" {
wall id=w exterior thickness 1200 { (0,0) (6000,0) }
room id=a at (6300,0) size 4000x1800 uses living
}
```

**Geometry.** The wall's x projection ends at 6000, 300 mm before a. Intersection length is zero. Even a point at 6000 is beyond the 200 mm end tolerance. Per `docs/language-reference.md`, Wall, “A wall end that nothing meets stops at its last point, square across the wall”. Expect no exterior wall along a.

**Observed.** Main W_HABITABLE_NO_WINDOW begins “No `exterior` wall runs along an outside edge of this room”. Merged advises “Add a `window` on wall `w`, which runs along this room's (`a`) outside edge.” Add `window id=x on w at 5850 width 300` with its right jamb exactly at 6000. Both versions report `room:null`, and merged repeats the same suggestion.

**Cause and cards.** `src/lint/rules/room-contents.ts:outsideWallsAlong` compares radial distance to `src/analyze/connectors.ts:openingReach` without checking projection or direction. The left edge's quarter point (6300,450) is √(300²+450²) = 540.833 mm from the endpoint. The hint flips between thickness 1081 and 1082 exactly as predicted. This is the reverse of the missing hint in RM9.691. No matching card.

### P2 · W2 · Reindenting a comment moves its CRLF to an untouched line

Run `node --import tsx report/edges.mjs`, records `W2-first` and `W2-last`. Both `fmt test.arch --write --json` and MCP `fmt({source})` reproduce it. Two affected inputs. Use LF including the final break, except CRLF after the first comment. For the second input, put the one CRLF after the second comment instead.

```arch
plan "Test" {
  units mm

# Note
  column at (0, 0) size 100x100
  # Note
  column at (500, 0) size 100x100
}
```

**Expected.** Only the indentation of line 4 needs to change. Line 6 already has its final text and is separated from line 4 by a distinct column. Its bytes should remain `"  # Note\n"` for W2-first. No statements split or join. This is a failure against the requested byte check. `docs/language-reference.md`, Line endings and source edits, qualifies mixed reprints as “best-effort” and says “It matches identical lines first”.

**Observed.** Main prints LF for both. Merged prints line 4 as `"  # Note\n"` and line 6 as `"  # Note\r\n"`. Reversing the two source breaks reverses the two output breaks. Both paths return `changed:true` then `changed:false`. Recompilation matches exactly.

**Cause and cards.** In `src/diagnostics.ts:sourceReprint` the first output occurrence consumes the only exact match, from line 6. Fallback then assigns line 4's break to line 6. `src/format.ts:formatChecked`, `src/cli/commands-author.ts:cmdFmt` and `packages/mcp/src/tools.ts:registerTools` share this result. No matching card. RM9.708's acceptance test is about insertions in `finish`.

## Existing duplicate excluded from the new findings

**P2 · RM9.705.** Run `node --import tsx report/sweep.mjs corner-350` for the complete plan, expected fields and both actual outputs. The same issue occurs at 390 and 399. The minimum relevant lines of the 350 case are below.

```arch
plan "Grid" {
wall id=w exterior thickness 350 { (0,0) (7000,0) }
wall id=r exterior thickness 350 { (0,0) (0,4000) }
room id=a at (175,175) size 6650x3000 uses living
window id=x on w at 330 width 300
}
```

The host is horizontal, the room lies south and the window starts 5 mm clear of the inner return. Expect N. Both versions give W in the sweep for `windows[].facing` and daylight. `src/site.ts:windowFacingPage` favours the closer edge, 155 mm versus 175 mm. No change below 400 mm.

## Unconfirmed · U1 · Equal spans can select a route by declaration order

Run `node --import tsx report/variants.mjs` for the four U1 records. The same script emits the two glazed-door controls in G1 and G2.

```arch
plan "Tie" {
wall id=w partition thickness 800 { (0,0) (6000,0) }
room id=a at (0,0) size 3000x3000
room id=b at (3000,0) size 3000x3000
room id=c at (0,-3400) size 6000x3000
door id=d on w at 3000 width 900
schedule openings
}
```

The positive side divides [2550,3450] exactly 450/450, or 400/400 after jamb insets. The negative face at −400 is entirely c. Main reports `["a","b"]` and `ambiguous:false`. Merged gives `["a","c"]`, or `["b","c"]` after swapping only the declarations of a and b. D01 follows that choice. Lint warns W_CONNECTOR_AMBIGUOUS even though the edge is usable. Extend c to the centreline by changing −3400 to −3000. Both versions now report `ambiguous:true`, and merged keeps only c.

Potential P1 if the graph must withhold an equal tie. `src/analyze/connectors.ts:connectorConnection` applies the three-contact rule before extra face reach, while `roomOfFace` breaks equal lengths by source order. `docs/analysis.md` specifies greater coverage but leaves equal coverage open. `test/thick-wall-openings.test.ts` explicitly accepts the first room in the mixed layout. This is a policy question within RM9.691, excluded from confirmed counts. No separate card found.

NEED-DECISION Should a 50/50 split remain ambiguous even when the third room touches only the face? I recommend withholding the route when geometry cannot distinguish the rooms.

## Observed contract differences, excluded from confirmed defect totals

The formatting and preview behaviours below precede the branch. They remain visible under a strict byte check. Use `node --import tsx report/writers.mjs --all` and inspect the escaped `source`, `actual` and `second` fields of the named records.

- Whole-file `fmt` and a changed `repair` add a final line ending after the closing brace in all twelve unterminated inputs for these two commands. For example, `fmt/disk/both/CR/none` ends in `"}"` (hex 7d) and comes back as 7d 0d. The second run leaves those bytes alone. This comes from the whole-file printer in `src/format.ts`. Source splices preserve EOF.
- MCP `repair` returns an LF preview in all ten non-LF layouts. For example, `repair/mcp/both/CR/final` turns `"  units mm\r"` into `"  units mm\n"`. The CLI file write retains the source style. `packages/mcp/src/tools.ts:registerTools` returns the core repair text directly. The language reference explicitly allows an LF repair preview. Five of these ten also lack a final newline. Counting these two behaviours adds 17 distinct inputs without implying a new regression.
