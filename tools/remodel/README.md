# Reconcile a remodel

Run from the repository root with Python 3.9+ and the built CLI (`npm ci && npm run build` on a new checkout).

```sh
python3 tools/remodel/reconcile.py > remodel-report.json
python3 tools/remodel/check.py
```

[before.arch](before.arch) is an illustrative survey. It restores the kitchen and dining partitions and the unsplit bedroom shown by the changes in [remodel.arch](../../examples/remodel.arch). It leaves out openings and furniture because the net calculation uses uninterrupted wall bands. Check the survey assumption against the actual earlier drawings before using these figures.

For each revision the script runs `archlang takeoff --format csv` and `archlang describe --facts quantities --json`. The report keeps both exports, the source path, a SHA-256 revision of the text supplied on stdin, and each storey's Plan JSON (`archlang compile -f json -o -`, with `--level` for a building). Plan JSON supplies the points that the grouped CSV lacks. This example accepts straight runs in whole millimetres. CSV status identifies work on the later drawing. The empty level key means a single storey.

Wall lengths run along each wall's centreline, straight through its openings, so they are not clear lengths to price.

| Wall centreline, mm | Existing | New | Demolish |
| --- | ---: | ---: | ---: |
| Survey | 67,600 | 0 | 0 |
| Remodel | 57,000 | 4,000 | 10,600 |

Check the demolition row by hand. `x_kitchen` runs from (3000, 0) to (3000, 7600) mm. Its 7,600 mm plus `x_dining`'s 3,000 mm make 10,600 mm. Do not add the individual lengths a second time. The new standing length is 61,000 mm. The survey explicitly declares existing work. A legacy six-column file counts the standing walls and has no status breakdown: they are reconciled together, the three status totals are null and every wall is listed as unaligned, the demolished ones included. Its measured lengths remain in the raw export.

Room changes subtract the earlier net floor area from the later one, both in m² to two decimals. The bedroom loses 6.46 m². The living space gains 21.17 m² including the former kitchen and dining rooms. The whole floor gains 0.63 m². The two former rooms and the new study have no partner, so the whole-floor change comes from the two floor totals. The centreline areas stay separate.

Keys are scoped by level and explicitly agreed for these two plans in `ROOMS` and `WALLS`. Only add ids to those sets after checking their provenance. Unknown or one-sided room ids remain unaligned. With no stable keys, compare the common storey totals and retain the category rows in the CSV. Missing net measurements or inconsistent rows stop the example. The check script also reverses declarations, repeats ids on separate levels and tries five damaged exports. Measurements imply no prices, waste, stock, structural capacity or work sequence.

## Derive the status from two plans

When both drawings exist, a script can derive what stays, what is new and what comes out, instead of trusting the `status` someone wrote. [derive_status.py](derive_status.py) is an example of such a script. It belongs to whoever holds both files: `compile`, `describe` and Plan JSON keep saying only what a plan says.

```sh
python3 tools/remodel/derive_status.py as-built.arch planned.arch --tolerance wall=60 --tolerance roof=50 > status.json
python3 tools/remodel/check_status.py
```

It compares the plans with `archlang impact --json` and writes a record. It never writes to a plan.

| Key | Content |
| --- | --- |
| `before`, `after` | SHA-256 of each file. An imported file is not in the hash |
| `tolerance_mm` | The tolerances you gave, per kind |
| `elements` | Every part of the building that has a status, one storey at a time: `status`, the displacement (`adjusted`), the `evidence`, and the status `declared` in the planned drawing |
| `contradictions` | Each written `status` that the comparison does not bear out. Decide these yourself: the script corrects nothing |
| `not_compared` | What the record does not answer |

`status` is one of three:

- `existing`: it stands in both plans. If it changed, `adjusted` says how: a move no longer than your tolerance (`dx`, `dy`), or another change that leaves it in its place. A wall that was cut or made longer has to keep its old line, and a roof its planes.
- `new` and `demolish`: the comparison finds it in one plan only, and no part of the same kind is in its place in the other. A part that moved further than the tolerance has one entry of each.

**A name that changed is not a demolition.** A wall can stand where it stood under another id. That happens when someone renames it, swaps two ids or splits a wall in two, and when a room beside a wall of `walls from rooms` is split. So a wall that reads as `demolish` and runs along a standing wall of the planned drawing gets no status, over any length above 10 mm. The same goes for a wall that reads as `new` and runs along a wall of the as-built plan. Both go to `not_compared`, where `lies_on` names the other walls and the length they share: at most eight of them, the longest length first. `more` counts the rest. The script does not guess which is which. This also holds for a wall that you take down and build again on the same line. Any other part is checked for one in exactly its place, except three: a roof and a roof window, which the comparison pairs by place itself, and an opening that `open between` makes, whose place no public output gives.

**A wall opened with `open between` does not stand.** The compiler keeps such a wall in its lists, so the comparison sees no change when the clause comes or goes. The script reads the clause in both plans. If it opens the whole wall in one of them only, the wall gets no status, and `not_compared` names the wall and the clause. If it opens the wall in both, there is nothing to say. With a `width`, the clause leaves wall on each side of the opening, so the wall is `existing` and the opening is `new`.

**Tolerances are yours.** A surveyor's and a carpenter's differ, so there is no default. A kind that changed and has no tolerance is listed in `not_compared`. For a wall, a roof or a roof window the least is 10 mm, because the comparison reports no smaller move of these. A roof's tolerance bounds its move, and its eaves. It bounds the ridge only while the outline stays: a roof with another outline has to keep its pitch, and the ridge may then move further. `adjusted.ridge_mm` gives that change.

**Read `not_compared` with the elements.** An empty list of changes is not "all existing". A plan that does not resolve gives no elements and exit code 2. A storey only one plan has, a comparison that ran out of its budget and each word of the report's `not_read` (a wall's height, for example) are listed there. So is every part that was resized: the 2,500 mm that come out of a shortened wall have no row of their own.

The rows of the table in the [design note](../../docs/plans/product-roadmap/design/status-from-as-built.md) are the first ten cases of `check_status.py`, with the expected record of each written by hand. Three read differently today, because the comparison improved after the note was written:

| Change | In the note | Now |
| --- | --- | --- |
| A room of `walls from rooms` is renamed | its wall demolished and rebuilt | existing |
| A partition without an id is inserted ahead of another | the old one moved, the last one new | only the inserted one is new |
| A partition is added on an upper storey | existing | new |

Known limits:

- It does not know a roof's frame. Rafters, purlins and a ridge beam that could stay are the work of [archlang-roof](https://www.npmjs.com/package/archlang-roof). This record says how the roof changed, not what that means for the timber.
- It does not replace a survey on site. It compares two drawings, and is no better than the as-built one.
- No public output gives the `status` written on a roof, so a roof is never checked for a contradiction. A roof marked `status demolish` in the planned drawing does read as `demolish`.
- The walls of two placed components can share a name. If one of them moves, the record leaves it undecided and says so.
- A wall that changed its length or its shape and also left its old line is not decided.
- For `lies_on`, the wall tolerance limits the distance between the two lines. Directions within 2 degrees count. For a slightly larger angle, the sideways drift over the full length of the shorter wall must fit **both** 10 mm and 5% of that length (about 2.87 degrees at most). An extra vertex or arc chord does not restart the length. For example, a 10 mm difference over 200 mm leaves a possible match for you to check. With `wall=60`, a stub from (1000, 0) to (1080, 50) beside a horizontal wall still turns 32 degrees. It counts as new if added, and a demolition mark on it needs an as-built counterpart.
