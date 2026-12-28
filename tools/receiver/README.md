# Receiving a kitchen plan

There are no independent users of these examples yet. This is one internal rehearsal.
Two npm installs, the maintainers' source tests and a second process reading a file are
separate observations. None establishes continued use by another project.

Run from the checkout root. The replay needs Node and the checked-in files. The second
command needs only Python 3.6+ and its standard library. Neither fetches a package.

```sh
node tools/receiver/receive.mjs
python3 -I -S tools/receiver/read.py < tools/receiver/records/npm-1.81.0.json
```

The first command prints the four decisions, the selected kitchen's estimate and a
simulated warning removal. A difference between the two plans for the same input, a
changed source or a receipt that disagrees with its plan stops the replay. Exit zero
means the replay completed. Look at each decision before handing anything on.

## What came through

Each example uses the same two **published** builds of `@chanmeng666/archlang`,
[1.70.0](records/npm-1.70.0.json) and [1.81.0](records/npm-1.81.0.json). Each record
keeps the installed version, npm lock integrity, original text, compile and lint runs,
Plan JSON, the [local GeoJSON conversion](../plan-to-geojson/) and receiver results.
The [editor host](../editor-host/) runs each revision against the installed release.
These records omit the derived wall outlines and the rendered drawing. The replay
cannot detect changes visible only in those outlines or on the sheet. A tag build or
an unpublished candidate with the same version number would need its own run.

| Receiver | Facts on [the selected draft](with.arch) in both releases | What is lost or left to the receiver |
|---|---|---|
| Furniture estimate in [receive.mjs](receive.mjs) | One stove at USD 420 and two counters at USD 85 per piece give a known subtotal of USD 590. The sink has no price. Its unit price, amount and the final total are `null`. | The bill keeps category, ids and count. It drops placement and size. The shop supplies the price list, currency and ordering unit. A zero price means free. Get the sink price before quoting. |
| Independent order check in [receive.mjs](receive.mjs) | Door `entry` is 900 mm wide. The shop requires at least 1000 mm. A missing, ambiguous or unmeasured entry gives `not-checked`. | This checks nominal width. A clear opening would need frame and leaf information. Keep the order outside the drawing and apply it again after each edit. |
| Python in [read.py](read.py) | Four furniture rectangles paired by id, category and room. The door centre (2000, 3200) mm becomes (2, −3.2) local metres. The property `width_mm` stays 900. | Plan JSON resolves the width parameter. GeoJSON loses the wall-relative placements and marks derived walls without drawing them. Recover the y direction and units, and keep the original text for editable relations and comments. |

These are two trusted, single-storey inputs with at most four named pieces and two openings.
The reader checks the selected file's seven features, the furniture rings in the converter's
order and the entry point and width. It does not validate the window or room geometry.
Both readers limit a saved record to 32 KiB.

## What the upgrade changes

Both inputs compile and draw on both releases with no compile diagnostics. The Plan JSON
and GeoJSON match across releases for each input. The stove runs from x = 1700 to 2300 mm
at y = 100 mm. [Without counters](without.arch) it has no landing on either side.
[With counters](with.arch) each worktop touches it for its full depth and extends 500 mm.
Compare those lengths by hand with the 305 and 381 mm limits.

| Input | 1.70.0 | 1.81.0 |
|---|---|---|
| Without | `W_ROOM_MISSING_DEFINING`. No hob landing check. Review by hand. | Same room warning plus `W_HOB_NO_LANDING`. Block on the latter. |
| With | Empty lint list. No hob landing check. Review by hand. | No findings. Allow at the hob check only. |

The host keeps all diagnostics. A reported `W_HOB_NO_LANDING` blocks the hob even
when coverage of the furniture family is partial. A missing rule or incomplete run
requires manual review. Even when the family ran, the rule can say nothing because
there is no hob or because a side wall leaves no space for a landing.

Before allowing a quiet run, the host measures the Plan JSON rectangles independently.
It needs exactly one stove, hob or cooktop. In the same room it follows touching
counters or worktops out from each side, allowing no gaps. The shorter run must
reach 305 mm and the longer 381 mm. Without that evidence the result is
`not-judged` and goes to manual review. The bare stove away from the side walls
is the positive control for the advertised rule. On these two inputs, no warning
disappeared between the releases.

The last output is **synthetic**. Rename the landing key in the catalogue and findings.
An old deny list lets the bare hob through. A cached warning still blocks it under the old
name. Comparing the configured key against both catalogues flags both as `removed-key`
and requests review. A key absent from both catalogues also needs review
(`unknown-key`).

## Continue, roll back or leave

1. Start with the bare plan. Add the two counters as in `with.arch`. Keep that source
   for the next edit. Keep the landing measurement, price lookup, door order and
   warning key check when upgrading.
2. The Python command takes the selected row, checks its source against `with.arch`
   and returns a draft with only `entry_w` changed to 1000. It writes nothing.
   [The test](../../test/tools-receiver.test.ts) recompiles that draft with the checkout's
   source and checks the order, furniture and window. It also changes a bill's count,
   unit and piece ids separately. The replay rejects each change.
3. For a direct check, count the pieces, compare the entry width against the order
   and measure the two landings by hand. We did not measure the relative cost of
   this approach, recovery from a bad receipt or switching tools.
   To roll back, use 1.70.0 and restore manual review. To leave, keep the source,
   dimensions, order and price list and redo the two landing measurements.
   A pinned release and these local checks suffice for this example.

## Refresh the records by hand

On Linux with Node, npm and the checkout's dev tools installed, run this one command.
It executes code from the two pinned npm packages in separate temporary installations
with install scripts and optional dependencies disabled. It checks the installed
packages against the pinned npm integrity values before loading them and removes
each temporary installation on exit. It replaces the two records. Review any changes
in the facts and what the host permits.

```sh
node tools/receiver/record.mjs --from-npm && node_modules/.bin/biome format --write tools/receiver/records
```

CI uses the saved files and separately exercises the recording logic on source.
It skips the Python examples with a message if Python 3 is unavailable.
