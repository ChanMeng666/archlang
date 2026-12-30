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
            assert (code == 0) == obj["ok"] == (not diags) == (i == len(rounds)-1), key
            if diags:
                assert set(d["code"] for d in diags) == set(edits[key][i][0]), (key, i)
        if mode == "try":
            continue
        code, facts, err = run(src, "describe", "-", "--json")
        assert code == 0 and facts["ok"], key
        rooms = [r for level in facts.get("levels", [facts]) for r in level["rooms"]]
        record = dict(category=kind, brief=brief, attempts=records,
                      rooms=[[r["id"], r["area_m2"]] for r in rooms])
        target = ROOT / "logs" / (key + ".json")
        if mode == "record":
            target.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n")
        else:
            assert mode == "verify" and json.loads(target.read_text()) == record, key
        print(key, len(rounds)-1, record["rooms"], flush=True)
    if not wanted and mode == "verify":
        assert len(keys) == 60
        print("Verified 60 plans.")


if __name__ == "__main__":
    main()
