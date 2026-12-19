"""Exercise the receiving end against fresh CLI exports and damaged delivery files."""
import csv
import io
import sys

sys.dont_write_bytecode = True
from reconcile import AFTER, BEFORE, ROOT, compare, ledger, measure, require


def six_columns(text):
    """The CSV as it was before demolition had rows: no status, the standing walls of a category in one row."""
    rows = {}
    for r in csv.DictReader(io.StringIO(text)):
        if r.pop("status") == "demolish":
            continue
        key = tuple(v for k, v in r.items() if k != "value")
        rows[key] = rows.get(key, 0) + float(r["value"] or 0)
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["level", "section", "item", "width_mm", "field", "value"])
    for key, value in rows.items():
        writer.writerow([*key, value])
    return out.getvalue()


def check():
    source = (ROOT / AFTER).read_text(encoding="utf8")
    raw = measure(AFTER, source)
    after = ledger(raw)
    before = ledger(measure(BEFORE, (ROOT / BEFORE).read_text(encoding="utf8")))
    report = compare(before, after)[""]
    require(report["after_centreline_mm"] == dict(existing=57000, new=4000, demolish=10600), "wall totals")
    require(report["room_delta_net_m2"]["r_bed"] == -6.46, "bedroom net area")
    require(report["floor_delta_net_m2"] == 0.63, "whole floor")
    lines = source.splitlines()
    for prefix in ("  wall ", "  room "):
        take = [line for line in lines if line.startswith(prefix)]
        lines = [take.pop() if line.startswith(prefix) else line for line in lines]
    require(ledger(measure("reordered", "\n".join(lines))) == after, "declaration order")

    removed = "('', 'walls', 'partition', 'demolish', 'length_centreline_mm')"
    bedroom = "('', 'rooms', 'r_bed', '', 'area_net_m2')"
    for original, broken, reason in [
        (",10600,demolish", ",10600,new", "duplicate ('', 'walls', 'partition', 'new', 'length_centreline_mm')"),
        (",10600,demolish", ",10.6,demolish", f"missing or mismatched {removed}"),
        (",walls,partition,,length_centreline_mm,10600,demolish\n", "", f"missing or mismatched {removed}"),
        (",rooms,r_bed,,area_net_m2,11.78,\n", "", f"missing or mismatched {bedroom}"),
        ("area_net_m2,11.78", "area_net_m2,12.8", f"missing or mismatched {bedroom}"),
    ]:
        require(original in raw["csv"], original)
        try:
            ledger(dict(raw, csv=raw["csv"].replace(original, broken)))
        except ValueError as error:
            require(str(error) == reason, f"rejected {broken!r} for another reason: {error}")
            continue
        raise ValueError(f"accepted corrupt row {broken}")

    # One object name per level, different lengths and area changes.
    def two(w, h):
        def storey(level, width):
            return f'''level {level} "Hall" {{
              wall id=shell exterior thickness 200 status existing {{ (0,0) ({level * 1000},0) }}
              room id=r_hall at (0,1000) size {width}x2000
            }}'''
        return ledger(measure("levels", f'plan "Levels" {{ units mm\n{storey(1, w)}\n{storey(2, h)}\n}}'))

    levels = compare(two(3000, 4000), two(4000, 3000))
    for k, expected in [("1", 2), ("2", -2)]:
        require(levels[k]["walls"]["shell"]["centreline_mm"] == int(k) * 1000, "wrong wall level")
        require(levels[k]["room_delta_net_m2"]["r_hall"] == expected, "wrong room level")

    legacy = ledger(dict(raw, csv=six_columns(raw["csv"])))
    require(set(legacy[""]["centreline_mm"].values()) == {None}, "missing split interpreted as zero")
    require("x_kitchen" in compare(before, legacy)[""]["unaligned_walls"], "unknown demolition not reported")
    print("Reconciled both revisions, reversed declarations, repeated ids and legacy CSV. Rejected five corruptions.")


if __name__ == "__main__":
    check()
