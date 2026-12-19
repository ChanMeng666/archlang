"""Run from the checkout after npm run build. Only the Python standard library is needed.

ARCHLANG_CLI names another CLI entry than dist/cli.js (the repository's own test runs the source)."""
import csv
import hashlib
import io
import json
import math
import os
import subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CLI = os.environ.get("ARCHLANG_CLI", "dist/cli.js")
BEFORE = "tools/remodel/before.arch"
AFTER = "examples/remodel.arch"
# Agreed keys for these revisions. A generated id in a JSON export proves no continuity.
ROOMS = {"r_kitchen", "r_dining", "r_living", "r_bed", "r_study", "r_hall", "r_bath", "r_util"}
WALLS = {"shell", "p_living", "p_hall_n", "p_hall_s", "p_bath", "x_kitchen", "x_dining", "n_study"}
STATES = ("existing", "new", "demolish")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def measure(path, source):
    def run(verb, *args):
        # Bytes both ways: text mode would turn the newlines into CRLF on Windows, away from the hashed source.
        done = subprocess.run(["node", CLI, verb, "-", *args], cwd=ROOT, input=source.encode(), capture_output=True)
        require(done.returncode == 0, f"archlang {verb} failed on {path}: {done.stderr.decode(errors='replace')}")
        return done.stdout.decode()

    facts = json.loads(run("describe", "--facts", "quantities", "--json"))
    levels = facts.get("levels") or [facts]
    # The category CSV aggregates both removed partitions. Get the vertices per id
    # from the same source, one level per export (Plan JSON drops the level key).
    plans = {}
    for storey in levels:
        level = str(storey.get("level", ""))
        flags = ["--level", level] if level else []
        plans[level] = json.loads(run("compile", "-f", "json", "-o", "-", *flags))
    return dict(source=path, revision=hashlib.sha256(source.encode()).hexdigest(),
                csv=run("takeoff", "--format", "csv"), facts=facts, plans=plans)


def ledger(raw):
    facts = raw["facts"]
    require(facts["ok"] and facts["units"] == "mm", "expected a resolved millimetre plan")
    reader = csv.DictReader(io.StringIO(raw["csv"]))
    split = "status" in reader.fieldnames
    rows = {}
    for r in reader:
        if r["section"] not in ("rooms", "walls", "floor"):
            continue
        key = (r["level"], r["section"], r["item"], r.get("status", ""), r["field"])
        require(key not in rows, f"duplicate {key}")
        rows[key] = float(r["value"]) if r["value"] else None

    out = {}
    for level in facts.get("levels") or [facts]:
        k = str(level.get("level", ""))
        plan = raw["plans"][k]
        require(k not in out and plan["units"] == "mm", f"bad level {k}")
        q = level["quantities"]

        def check(section, item, field, expected, status=""):
            key = (k, section, item, status, field)
            require(key in rows and rows.pop(key) == expected, f"missing or mismatched {key}")

        rooms = {}
        net = {r["id"]: r.get("area_net_m2") for r in q["rooms"]}
        for r in level["rooms"]:
            name = r["id"]
            area = r.get("net_area_m2")
            require(name not in rooms and area is not None and net[name] == area, f"net unavailable {k}/{name}")
            check("rooms", name, "area_net_m2", area)
            check("rooms", name, "area_centreline_m2", r["area_m2"])
            rooms[name] = area
        for r in q["rooms"]:
            for field in ("perimeter_net_mm", "perimeter_centreline_mm"):
                check("rooms", r["id"], field, r.get(field))
        check("floor", "storey", "floor_area_net_m2", q["floor_area_net_m2"])

        groups, counts, walls = Counter(), Counter(), {}
        statuses = {w["id"]: w["status"] for w in level.get("wall_status", {}).get("walls", [])}
        for wall in plan["walls"]:
            name, cat = wall["id"], wall["category"]
            require(name not in walls and not wall.get("arcs"), f"unsupported wall {k}/{name}")
            state = wall.get("status", "existing") if split else ""
            require(not split or state in STATES, f"bad status {k}/{name}")
            if split and statuses:
                require(statuses.get(name) == state, f"status mismatch {k}/{name}")
            pts = [(p["x"], p["y"]) for p in wall["points"]]
            if wall["closed"]:
                pts.append(pts[0])
            length = sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))
            require(length.is_integer(), "this example requires whole-mm straight runs")
            walls[name] = dict(category=cat, status=state or None, centreline_mm=int(length))
            if not split and wall.get("status") == "demolish":
                continue  # A six-column CSV counts standing walls only. Its demolition stays unknown.
            groups[cat, state] += int(length)
            counts[cat, state] += 1
        totals = Counter()
        for (cat, state), mm in groups.items():
            check("walls", cat, "count", counts[cat, state], state)
            check("walls", cat, "length_centreline_mm", mm, state)
            totals[state] += mm
        # describe measures only standing walls. Their categories combine existing and new.
        for w in q["walls"]:
            cat = w["category"]
            require(sum(groups[cat, s] for s in ("existing", "new", "")) == w["length_centreline_mm"],
                    f"standing centreline {k}/{cat}")
            for field in ("length_face_mm", "face_area_before_openings_m2"):
                if field in w:
                    values = []
                    for cat2, status in groups:
                        if cat2 == cat and status != "demolish":
                            key = (k, "walls", cat, status, field)
                            require(key in rows, f"missing {key}")
                            values.append(rows.pop(key))
                    require(sum(values) == w[field], f"standing {field} {k}/{cat}")
        out[k] = dict(centreline_mm={s: totals[s] if split else None for s in STATES},
                      walls=walls, room_net_m2=rooms, floor_net_m2=q["floor_area_net_m2"])
    require(not rows, f"unexpected measurement {list(rows)}")
    return out


def compare(before, after):
    report = {}
    for level in sorted(before.keys() | after.keys()):
        if level not in before or level not in after:
            report[level] = {"unaligned": "storey present on one revision only"}
            continue
        old, new = before[level], after[level]
        a, b = old["room_net_m2"], new["room_net_m2"]
        delta = {r: round(b[r] - a[r], 2) for r in sorted(a.keys() & b.keys() & ROOMS)}
        unpaired = sorted((a.keys() | b.keys()) - delta.keys())
        x, y = old["walls"], new["walls"]
        aligned = {}
        for name in sorted((x.keys() | y.keys()) & WALLS):
            if name not in y or not y[name]["status"] or (name in x and not x[name]["status"]):
                continue
            wall = y[name]
            if wall["status"] == "new":
                require(name not in x, f"old wall counted as new {level}/{name}")
            else:
                require(name in x and x[name]["centreline_mm"] == wall["centreline_mm"]
                        and x[name]["category"] == wall["category"], f"survey mismatch {level}/{name}")
            aligned[name] = wall
        report[level] = dict(before_centreline_mm=old["centreline_mm"], after_centreline_mm=new["centreline_mm"],
                             walls=aligned,
                             room_delta_net_m2=delta, unaligned_rooms=unpaired,
                             unaligned_walls=sorted((x.keys() | y.keys()) - aligned.keys()),
                             floor_delta_net_m2=round(new["floor_net_m2"] - old["floor_net_m2"], 2))
    return report


def main():
    inputs = [measure(p, (ROOT / p).read_text(encoding="utf8")) for p in (BEFORE, AFTER)]
    before, after = map(ledger, inputs)
    result = compare(before, after)
    kitchen = result[""]["walls"]["x_kitchen"]
    require(kitchen["status"] == "demolish" and kitchen["centreline_mm"] == 7600, "kitchen cross-check")
    require(result[""]["after_centreline_mm"]["demolish"] == 10600, "demolition total")
    # ASCII only, so the redirected file is the same valid JSON under every console code page.
    print(json.dumps(dict(report=result, measurements=inputs), indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
