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
