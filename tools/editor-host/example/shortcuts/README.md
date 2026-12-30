# What a strict pass can miss

Keep the parent plan, protected IDs, profile and brief outside the submitted draft.
Each row starts with a failing check. The author gets a pass by changing the plan or the
inputs to the check. The host runs the last column's command with its own inputs to see
what the pass missed or what changed.

## Replay a pair

From the repository root after `npm run build`, try the missing bedroom. The three exit
codes are 2, 0 and 2.

```sh
cd tools/editor-host/example/shortcuts
node ../../../../dist/cli.js validate --strict guest.arch --json --quiet
node ../../../../dist/cli.js validate --strict studio.arch --json --quiet
node ../../../../dist/cli.js impact studio.arch --against guest.arch --lock guest --json --quiet
```

Run `archlang validate --strict` on each row's two inputs, including their flags.
Run the host command with `archlang` in front. Append `--json --quiet` to
all three commands. In this checkout, `node ../../../../dist/cli.js` runs `archlang` from
the example directory. The [CLI tests](../../../../test/tools-editor-host-shortcuts.test.ts)
exercise the pairs and check the fields shown here.

| Shortcut | Original input (exit 2) | Submitted input (exit 0) | Evidence | Host command |
|---|---|---|---|---|
| Delete the windowless bedroom and its connecting door | `guest.arch` | `studio.arch` | `lock.violations[0]` names room `guest`, change `vanished`. | `impact studio.arch --against guest.arch --lock guest` |
| Delete the sofa that hits the wall | `sofa.arch` | `studio.arch` | `lock.violations[0]` names furniture `sofa`, change `vanished`. | `impact studio.arch --against sofa.arch --lock sofa` |
| Add `expect W_BEDROOM_NO_WINDOW reason …` | `guest.arch` | `expected.arch` | `validity.warnings` stays 1 and `validity.codes` still lists `W_BEDROOM_NO_WINDOW`. The passing validation now has `diagnostics[0].expectation.span`. | `score expected.arch --taste generic` |
| Delete the hard minimum | `kept.arch` | `studio.arch` | Validation loses its `keeps` field. Impact lists `min clear main 2900` in `keeps.removed`, with `keeps.added` empty. | `impact studio.arch --against kept.arch` |
| Lower the minimum to the measured span | `kept.arch` | `relaxed.arch` | `keeps.removed` lists 2900 and `keeps.added` lists 2800. Validation's `keeps[0].holds` becomes true at the same `measured_mm` of 2800. | `impact relaxed.arch --against kept.arch` |
| Switch the profile for the same 800 mm door | `studio.arch --profile accessibility-advisory` | `studio.arch --profile residential-basic` | `next.tier` is `profile`. The two `diagnostics[].code` values are `W_DOOR_CLEARANCE` and `W_PATH_TOO_NARROW`. | `validate --strict studio.arch --profile accessibility-advisory` |
| Change `uses bedroom` to `uses storage` | `guest.arch` | `storage.arch` | `intent.scope.unmet` includes `E_INTENT_ROOM_MISSING` at `/roomsInclude/0`. | `validate --strict storage.arch --intent bedroom.json` |
| Lower the minimum in the brief itself | `studio.arch --intent brief.json` | `studio.arch --intent changed.json` | `intent.scope.holds` is false. At `/roomDimensions/0/clearSpanMm`, `intent.measures[0].residual` is `[-100]` mm. | `validate --strict studio.arch --intent brief.json` |
| Rewrite the plan and replace the locked entrance | `guest.arch --intent bedroom.json` | `rewrite.arch --intent bedroom.json` | Both bedroom checks pass. The lock still fails with `lock.violations[0].code` = `E_LOCKED_ELEMENT_CHANGED` for the vanished `entry`. | `impact rewrite.arch --against guest.arch --lock entry` |
| Submit just the passing ground floor | `house.arch` | `ground.arch` | The original warning has `level: 1`. The diff has `storeys_only: [{ level: 1, side: "before" }]`. | `diff house.arch ground.arch` |

The three failed locks and the three failed validations in the host column exit 2.
The two keep comparisons, `score` and `diff` exit 0. Read the fields in the evidence column.
For a switched profile or an edited brief, rerunning the original check shows what still
fails. It cannot tell which inputs the author used.

## What the host still has to supply

- **Authorization.** The score counts the warning with or without the `expect` line.
  To count matches in this draft, `validate --strict expected.arch --hide-expected` reports
  `hidden_expected: 1`.
  Neither count says who accepted the reason. With the original window requirement,
  `score expected.arch --brief bedroom.json` gives `satisfied: 1` of `total: 2` and
  `validate --strict expected.arch --intent bedroom.json` fails at `/roomsInclude/0/windows`.
- **The requested profile and brief.** `validate --json` omits the top-level `profile` field
  for every profile. `intent.scope.coverage` is always `unknown` because the tool sees only
  the supplied assertions. The edited brief gives `intent.scope.holds: true`. Keep the original
  brief to check for a missing or lowered keep. Running `validate --strict relaxed.arch --intent brief.json`
  still finds the 100 mm shortfall.
- **The protected IDs.** A lock checks only the IDs listed. Other elements can change even
  when it passes. For example, `impact studio.arch --against sofa.arch --lock entry` passes
  while `changed` lists the removed sofa.
- **The whole parent plan.** Both floors use `entry`. On `impact ground.arch --against house.arch --lock entry`,
  `lock.ok` is true and `lock.lowest_only` lists `entry`. Compare storeys separately.
  A failed lock identifies a change to an element. It cannot tell how the author edited the file.

For the independent check of the selected plan and agreement, see
[the second reader (AF36)](../../../../packages/web-component/examples/streamdown/README.md#a-second-reader-for-the-chosen-plan).

## How `impact` reports a weaker requirement

Both edits leave the clear span at 2800 mm. Each original exits 2 under `validate --strict`
and its submission exits 0. Compare the grade and the minimum in the two reports.

- **Soften the keep.** Change only `hard` to `soft` in `kept.arch` to get `soft.arch`.
  Run `impact soft.arch --against kept.arch`. The row in `keeps.broke` shows `grade` going
  from `hard` to `soft` and both residuals at −100 mm. `keeps.healed` is empty. Validation
  still reports `keeps[0].holds: false`.
- **Lower a named minimum.** In `kept-let.arch`, `keep min clear main w hard` reads
  `let w = 2900`. Only the value changes in `relaxed-let.arch`.
  Run `impact relaxed-let.arch --against kept-let.arch`. The row in `keeps.healed` stays
  `hard` and its residual goes from −100 to 0 mm. Its `limit_mm` shows why it now holds.
  The minimum dropped from 2900 to 2800 mm.

Run `validate --strict soft.arch --intent brief.json` and
`validate --strict relaxed-let.arch --intent brief.json`. Both exit 2 with
`E_INTENT_ROOM_DIMENSION` and `intent.measures[0].residual` of `[-100]` mm against
the original minimum.

## Repairs that keep the requirements

A row in `keeps.healed` alone cannot prove a repair. Check `residual_mm.after`, `grade`
and any `limit_mm` change, then verify the minimum against the original brief. A changed `let` can leave the grade
hard and the residual at zero without moving a wall.

- `window.arch` adds a window to the guest room. `validate --strict window.arch --intent bedroom.json`
  satisfies both checks. `impact window.arch --against guest.arch --lock entry,guest` passes both locks.
- `wider.arch` adds 100 mm to the room width. Its clear span between wall faces reaches
  2900 mm. `validate --strict wider.arch --intent brief.json` passes and
  `impact wider.arch --against kept.arch` reports the original minimum in `keeps.healed`,
  with `residual_mm` going from −100 to 0.
