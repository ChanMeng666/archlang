"""Exercise the receiving end against fresh CLI exports and damaged delivery files."""
import sys

sys.dont_write_bytecode = True
from reconcile import AFTER, BEFORE, ROOT, compare, ledger, measure, require


def check():
    source = (ROOT / AFTER).read_text(encoding="utf8")
    raw = measure(AFTER, source)
    after = ledger(raw)
    before = ledger(measure(BEFORE, (ROOT / BEFORE).read_text(encoding="utf8")))
    report = compare(before, after)[""]
    require(report["after"] == dict(existing=57000, new=4000, demolish=10600), "wall totals")
    require(report["room_delta_net_m2"]["r_bed"] == -6.46, "bedroom net area")
    require(report["floor_delta_net_m2"] == 0.63, "whole floor")
    lines = source.splitlines()
    for prefix in ("  wall ", "  room "):
        take = [line for line in lines if line.startswith(prefix)]
        lines = [take.pop() if line.startswith(prefix) else line for line in lines]
    require(ledger(measure("reordered", "\n".join(lines))) == after, "declaration order")

    for original, broken in [
        (",10600,demolish", ",10600,new"),
        (",10600,demolish", ",10.6,demolish"),
        (",rooms,r_bed,,area_net_m2,11.78,\n", ""),
        ("area_net_m2,11.78", "area_net_m2,12.8"),
    ]:
        require(original in raw["csv"], original)
        try:
            ledger(dict(raw, csv=raw["csv"].replace(original, broken)))
        except ValueError:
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

    legacy = ledger(measure("legacy", (ROOT / BEFORE).read_text().replace(" status existing", "")))
    require(legacy[""]["centreline_mm"]["demolish"] is None, "missing split interpreted as zero")
    print("Reconciled both revisions, reversed declarations, repeated ids and legacy CSV. Rejected four corruptions.")


if __name__ == "__main__":
    check()
