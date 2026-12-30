"""Run from the repository root with Python 3 and a built local CLI."""
from pathlib import Path
import subprocess
import random
import sys
import json

ROOT = Path("report")
SEED = 440060
CLI = ["node", "dist/cli.js"]


def cases():
    plans = {}
    for path in sorted(ROOT.glob("drafts*.txt")):
        for part in ("\n" + path.read_text()).split("\n# ")[1:]:
            header, body = part.strip().split("\n", 1)
            key, rest = header.split(" ", 1)
            kind, brief = rest.split(" | ")
            assert key not in plans
            plans[key] = (kind, brief, f'plan "Plan {key}" {{\n{body}\n}}\n')
    return plans


def run(source, *args):
    result = subprocess.run(CLI + list(args), input=source, capture_output=True,
                            encoding="utf-8", timeout=20)
    assert result.returncode in (0, 2), (result.returncode, result.stderr)
    return result.returncode, json.loads(result.stdout), result.stderr


def versions(key, source, edits):
    yield source
    for review, replacements in edits.get(key, []):
        for old, new in replacements:
            assert source.count(old) == 1, (key, old)
            source = source.replace(old, new)
        yield source


# Nominal totals in m² derived separately from the briefs and footprints.
# Include every storey once. The court in 32 is outside the room sum.
AREAS = [
    4.4*3.8, 8.2*4.1, 5.5*2, 4.8*7, 9*4.4, 5.6*7.4,
    7*5, 8.2*6.7, 6.8*3.8, 6*4.5+3.6*3.4, 8*6, 10*5.4,
    5.2*8.6, 4.5*4.2+3*2.8, 9.2*8.4, 7.2*5.8, 6*3.6, 5.4*11.5+3.1*2.2,
    6.1*8, 7.5*6.2, 6.8*4.9, 11.2*5.4, 2*4*6, 5.2*5+2.3*2.4,
    9*7, 19*6.4, 8.5**2+3.4*4.6, 8*9.2+3.6*5, 10.3*7.6, 7.6*6.3,
    6*5, 10**2-4**2, 10.4*4.4, 7*5.2, 4.2*3.3, 12.6*3.2+8.4*5.3,
    2*7*6.5, 2*7.8*5.6, 2*12*9, 2*8.8*6.2, 3*8.1*6.8, 2*9.8*6.3,
    8*5, 9.2*5.2, 8.8*4.6, 8*4, 6*5.5, 10*6.4,
    8*6-3**2, 10*7, 9.2*8.3-5*3.2, 9*3+4*7.6, 8.3*7.4, 11.6*5+3.9*2.6,
    8*6-2*2/2, (5+9)*6/2, 9*6/2, (6.5+5)*5/2, 6*6+2*6/2, 8*5
]


def check_final(key, src, facts, rooms):
    actual = sum(r["area_m2"] for r in rooms)
    assert abs(actual - AREAS[int(key)-1]) < 1e-6, (key, actual)
    if key == "01":
        assert rooms[0]["net_area_m2"] == 15.12
    if key == "32":
        assert facts["totals"]["outdoor_area_m2"] == 16
    if key == "44":
        assert rooms[0]["net_area_m2"] == 44.44
    if "levels" in facts:
        levels = [level["level"] for level in facts["levels"]]
        assert sorted(facts["vertical"]["reachable_levels"]) == levels, key
    code, obj, err = run(src, "validate", "-", "--strict", "--json")
    assert code == 0 and obj["ok"] and not obj["diagnostics"], (key, obj, err)


def main():
    plans = cases()
    edits = json.loads((ROOT / "edits.json").read_text())
    keys = sorted(plans)
    random.Random(SEED).shuffle(keys)
    mode, *wanted = sys.argv[1:] or ["verify"]
    if wanted:
        keys = wanted
    if mode == "show":
        print(list(versions(keys[0], plans[keys[0]][2], edits))[int(keys[1])], end="")
        return
    for key in keys:
        kind, brief, source = plans[key]
        rounds = list(versions(key, source, edits))
        if mode == "try":
            rounds = rounds[-1:]
        records = []
        for i, src in enumerate(rounds):
            code, obj, err = run(src, "lint", "-", "--strict", "--json")
            diags = obj["diagnostics"]
            records.append(dict(exit=code, stderr=err, diagnostics=diags))
            if mode == "try":
                print(key, code, *(f"{d['code']}@{d.get('line','-')} {d['message']} / {d.get('fix','-')}" for d in diags), sep="\n  ")
                continue
            assert (code == 0) == obj["ok"] == (not diags), key
            if not diags and i < len(rounds)-1:
                # A later validation pass found a constraint that lint does not read.
                vcode, verdict, verr = run(src, "validate", "-", "--strict", "--json")
                records[-1]["validation"] = dict(exit=vcode, stderr=verr, output=verdict)
                assert vcode == 2 and not verdict["ok"], key
                diags = verdict["diagnostics"]
            assert (not diags) == (i == len(rounds)-1), key
            if diags:
                assert set(d["code"] for d in diags) == set(edits[key][i][0]), (key, i)
        if mode == "try":
            continue
        code, facts, err = run(src, "describe", "-", "--json")
        assert code == 0 and facts["ok"], key
        rooms = [r for level in facts.get("levels", [facts]) for r in level["rooms"]]
        check_final(key, src, facts, rooms)
        record = dict(category=kind, brief=brief, attempts=records,
                      rooms=[[r["id"], r["area_m2"]] for r in rooms])
        target = ROOT / "logs" / (key + ".json")
        if mode == "record":
            target.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n")
        else:
            assert mode == "verify" and json.loads(target.read_text()) == record, key
        print(key, len(rounds)-1, record["rooms"], flush=True)
    if not wanted and mode == "verify":
        assert len(keys) == len(AREAS) == 60
        assert len({p[2].split("\n", 1)[1] for p in plans.values()}) == 60
        print("Verified 60 plans.")


if __name__ == "__main__":
    main()
