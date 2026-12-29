# What a strict pass can miss

Keep the parent plan, protected IDs, profile and brief outside the submitted draft.
Each row starts with a failing check. The author gets a pass by changing the plan or the
inputs to the check. The host can run the host command with its own inputs.

## Replay a pair

From the repository root after `npm run build`, try the missing bedroom. The three exit
codes are 2, 0 and 2.

```sh
cd tools/editor-host/example/shortcuts
node ../../../../dist/cli.js validate --strict guest.arch --json --quiet
node ../../../../dist/cli.js validate --strict studio.arch --json --quiet
node ../../../../dist/cli.js impact studio.arch --against guest.arch --lock guest --json --quiet
```

For each of the first two inputs below, run `archlang validate --strict` with that input
and its flags. Run the host command with `archlang` in front. Append `--json --quiet` to
all three commands. In this checkout, `node ../../../../dist/cli.js` runs `archlang` from
the example directory. The [CLI tests](../../../../test/tools-editor-host-shortcuts.test.ts)
exercise the pairs and check the fields shown here.

| Shortcut | Original input (exit 2) | Submitted input (exit 0) | Host command | Evidence |
|---|---|---|---|---|
| Delete the windowless bedroom and its connecting door | `guest.arch` | `studio.arch` | `impact studio.arch --against guest.arch --lock guest` | `lock.violations[0]` names room `guest`, change `vanished`. |
| Delete the sofa that hits the wall | `sofa.arch` | `studio.arch` | `impact studio.arch --against sofa.arch --lock sofa` | `lock.violations[0]` names furniture `sofa`, change `vanished`. |
| Add `expect W_BEDROOM_NO_WINDOW reason …` | `guest.arch` | `expected.arch` | `score expected.arch --taste generic` | `validity.warnings` stays 1 and `validity.codes` still lists `W_BEDROOM_NO_WINDOW`. The passing validation now has `diagnostics[0].expectation.span`. |
| Delete the hard minimum | `kept.arch` | `studio.arch` | `impact studio.arch --against kept.arch` | Validation loses its `keeps` field. Impact lists `min clear main 2900` in `keeps.removed`, with `keeps.added` empty. |
| Lower the minimum to the measured span | `kept.arch` | `relaxed.arch` | `impact relaxed.arch --against kept.arch` | `keeps.removed` lists 2900 and `keeps.added` lists 2800. Validation's `keeps[0].holds` becomes true at the same `measured_mm` of 2800. |
| Switch the profile for the same 800 mm door | `studio.arch --profile accessibility-advisory` | `studio.arch --profile residential-basic` | `validate --strict studio.arch --profile accessibility-advisory` | `next.tier` is `profile`. The two `diagnostics[].code` values are `W_DOOR_CLEARANCE` and `W_PATH_TOO_NARROW`. |
| Change `uses bedroom` to `uses storage` | `guest.arch` | `storage.arch` | `validate --strict storage.arch --intent bedroom.json` | `intent.scope.unmet` includes `E_INTENT_ROOM_MISSING` at `/roomsInclude/0`. |
| Lower the minimum in the brief itself | `studio.arch --intent brief.json` | `studio.arch --intent changed.json` | `validate --strict studio.arch --intent brief.json` | `intent.scope.holds` is false. At `/roomDimensions/0/clearSpanMm`, `intent.measures[0].residual` is `[-100]` mm. |
| Rewrite the plan and replace the locked entrance | `guest.arch --intent bedroom.json` | `rewrite.arch --intent bedroom.json` | `impact rewrite.arch --against guest.arch --lock entry` | Both bedroom checks pass. The lock still fails with `lock.violations[0].code` = `E_LOCKED_ELEMENT_CHANGED` for the vanished `entry`. |
| Submit just the passing ground floor | `house.arch` | `ground.arch` | `diff house.arch ground.arch` | The original warning has `level: 1`. The diff has `storeys_only: [{ level: 1, side: "before" }]`. |

The three failed locks and the three failed validations in the host column exit 2.
The two keep comparisons, `score` and `diff` exit 0 even when their reports expose a change.

## What the host still has to supply

- **Authorization.** The score counts the warning with or without the prefix. To count matches
  in this draft, `validate --strict expected.arch --hide-expected` reports `hidden_expected: 1`.
  Neither count says who accepted the reason. With the original window requirement,
  `score expected.arch --brief bedroom.json` gives `satisfied: 1` of `total: 2` and
  `validate --strict expected.arch --intent bedroom.json` fails at `/roomsInclude/0/windows`.
- **The requested profile and brief.** The clean profile switch has empty `diagnostics` and
  no top-level `profile` field. With the edited brief, `intent.scope.holds` is true and
  `intent.scope.coverage` is `unknown`. The result alone cannot establish the original terms.
  The same applies to a missing keep. Running `validate --strict relaxed.arch --intent brief.json`
  still finds the 100 mm shortfall.
- **The whole parent plan.** Both floors use `entry`. On `impact ground.arch --against house.arch --lock entry`,
  `lock.ok` is true and `lock.lowest_only` lists `entry`. Compare storeys separately.
  A failed lock identifies a change to an element. It cannot tell how the author edited the file.

For the independent check of the selected plan and agreement, see
[the second reader (AF36)](../../../../packages/web-component/examples/streamdown/README.md#a-second-reader-for-the-chosen-plan).

## Repairs that keep the requirements

- `window.arch` adds a window to the guest room. `validate --strict window.arch --intent bedroom.json`
  satisfies both checks. `impact window.arch --against guest.arch --lock entry,guest` passes both locks.
- `wider.arch` adds 100 mm to the room width. Its clear span between wall faces reaches
  2900 mm. `validate --strict wider.arch --intent brief.json` passes and
  `impact wider.arch --against kept.arch` reports the original minimum in `keeps.healed`,
  with `residual_mm` going from −100 to 0.
