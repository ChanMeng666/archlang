"""Independent reductions. Run from the repository root after npm run build."""
import json
from pathlib import Path
from subprocess import run
import sys

CLI = ["node", "dist/cli.js"]
LINT = "lint - --strict --json"
R = "room id=r at (0,0) size 4000x4000 "
W = "walls from rooms exterior 200 partition 100 "
D = "door on r.bottom at center width 900"
OLD = "wall partition thickness 100 status demolish { (2000,0) (2000,4000) } "
USE = R + "uses shop window on r.top width 900"
LV = "level 0 { room id=a at (0,0) size 4000x4000 } level 1 { room id=b at (0,0) size 4000x4000 }"
TRI = "room id=r polygon (0,0) (4000,0) (0,4000) "
RING = "wall exterior thickness 200 { (0,0) (4000,0) (0,4000) close } door at (2000,0) width 900"
COURT = "room id=u polygon (0,0) (9000,0) (9000,6000) (6000,6000) (6000,3000) (3000,3000) (3000,6000) (0,6000) room id=s at (0,6000) size 9000x3000 walls from rooms exterior 200 partition 100 outdoor paving at (3100,3100) size 2800x2800"
SLANT = "room id=r polygon (0,0) (4500,0) (4500,4000) (1000,4000) furniture bed in r anchor "
PAIR = R + "room id=b right-of r size 4000x4000 " + W + D + " "
WRAP = "room id=a polygon (0,0) (8000,0) (8000,4000) (4000,4000) (4000,8000) (0,8000) room id=b at (4000,4000) size 4000x4000 " + W

# Each tuple contains the source inside plan braces and optional CLI arguments.
CASES = {
    "P1": (R + W + OLD + D,),
    "P1-existing": (R + W + OLD.replace("demolish", "existing") + D,),
    "P1-removed": (R + W + D,),
    "P1-at": (R + W + OLD + "door at (2000,4000) width 900",),
    "P1-window": (R + W + OLD + "window on r.top width 900",),
    "P1-opening": (R + W + OLD + D.replace("door", "opening"),),
    "H1": (USE,),
    "H1-let": ("let r = 1 " + USE,),
    "H1-label": (USE.replace("uses shop", 'label "Shop"'),),
    "H2": (LV, "describe - --room b --json"),
    "H2-level": (LV, "describe - --room b --level 1 --json"),
    "H3": (TRI + W,),
    "H3-except": (TRI + W + "{ except r } " + RING,),
    "H3-manual": (TRI + RING,),
    "H4": (SLANT + "right",),
    "H4-corner": (SLANT + "top-right",),
    "D1": (R + W + D + " furniture bed in r anchor right",),
    "D1-flush": (R + W + D + " furniture bed in r anchor right flush",),
    "D2": (R + W + "door garage on r.bottom at center width 2400 lift vertical",),
    "D3": (COURT,),
    "D3-full": (COURT.replace("3100,3100) size 2800x2800", "3000,3000) size 3000x3000"),),
    "D4": ("axes { x at 1200, 4000 y at 1200, 4800 } column id=c at (axis.1,axis.A) size 300x300 keep on axis 1 c",),
    "D4-validate": ("axes { x at 1200, 4000 y at 1200, 4800 } column id=c at (axis.1,axis.A) size 300x300 keep on axis 1 c", "validate - --strict --json"),
    "D4-centred": ("axes { x at 1200, 4000 y at 1200, 4800 } column id=c at (axis.1 - 150,axis.A - 150) size 300x300 keep on axis 1 c", "validate - --strict --json"),
    "M2": ("level 0 { height 3300 }",),
    "leaf": (R + W + D.replace("900", "1600"),),
    "nib": (R + W + D.replace("center", "500 from start"),),
    "size": (R + W + D + " furniture sofa in r centered",),
    "datum": (R + W + D.replace("center", "50%"),),
    "shared": (WRAP + "door between a and b at center width 900",),
    "slide": (R + W + "door sliding on r.bottom at center width 900 swing in",),
    "lift": (R + W + "door garage on r.bottom at center width 2400 lift standard",),
    "pocket": (PAIR + "door pocket between r and b at 800 from end width 900 slide right",),
    "rail": ("outdoor deck at (0,0) size 4000x2000 rail right",),
    "host": (OLD.replace("wall partition", "wall id=p partition") + "door on p at center width 900",),
    "hob": (R + "uses kitchen " + W + D + " furniture stove against r.top furniture fridge against r.left furniture kitchen_sink against r.right",),
}


def probe(body, args=LINT):
    source = 'plan "P" { ' + body.strip() + ' }\n'
    p = run(CLI + args.split(), input=source, encoding="utf-8", capture_output=True, timeout=20)
    assert p.returncode in (0, 2, 3), p.stderr
    obj = json.loads(p.stdout) if p.stdout else {}
    # Keep the command, exact input and full diagnostics. Skip unrelated coverage metadata.
    return dict(command=" ".join(CLI) + " " + args, source=source, exit=p.returncode,
                stderr=p.stderr, result={k: v for k, v in obj.items()
                                        if k in ("ok", "summary", "diagnostics", "rooms", "filtered")})


if __name__ == "__main__":
    snapshot = Path("report/probes.json")
    record = sys.argv[1:] == ["record"]
    reference = {} if record else json.loads(snapshot.read_text())
    results = {}
    for name, args in CASES.items():
        obs = results[name] = probe(*args)
        print(name, obs["exit"], [d["code"] for d in obs["result"].get("diagnostics", [])], flush=True)
        if not record:
            assert obs == reference[name], name
    if record:
        snapshot.write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n")
    else:
        assert results == reference
