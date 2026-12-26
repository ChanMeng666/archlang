"""Derive what a remodel keeps, builds and takes down from two plans, and write the evidence.

    python3 tools/remodel/derive_status.py as-built.arch planned.arch --tolerance wall=60 --tolerance roof=50

Reads public CLI output only and never writes a plan. ARCHLANG_CLI names another CLI entry, as for reconcile.py.
Exit 0 with a record, 2 with a record that compares nothing (a plan does not resolve), 1 on a usage error."""
import argparse
import hashlib
import json
import math
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CLI = str(ROOT / os.environ.get("ARCHLANG_CLI", "dist/cli.js"))
# What the comparison lets pass without a row. A smaller tolerance could not be kept.
UNREPORTED_MM = 10
PARTS = ("wall", "door", "window", "opening", "column", "stair", "elevator", "escalator", "furniture", "outdoor",
         "fence", "void", "roof", "roof_window")
# Spaces, drawing marks, and the `walls from rooms` statement, whose walls have rows of their own.
NOT_PARTS = ("room", "dim", "route", "section", "walls")
RESIZED = "the piece that comes out or is added has no row of its own"


def archlang(*args, stdin=""):
    done = subprocess.run(["node", CLI, *args], input=stdin.encode(), capture_output=True)
    try:
        return json.loads(done.stdout)
    except ValueError:
        raise RuntimeError(f"archlang {args[0]} wrote no JSON: {done.stderr.decode(errors='replace')}") from None


class Side:
    """One plan: its hash, the parts that stand in it, the statuses written in it and its geometry."""

    def __init__(self, path):
        self.path = str(Path(path).resolve())
        self.revision = self.hash()

    def hash(self):
        return "sha256:" + hashlib.sha256(Path(self.path).read_bytes()).hexdigest()

    def read(self, storeys):
        # Against a plan with the same storeys and nothing on them, every part that stands has a `removed` row,
        # under the name it has in any other report. What is marked `status demolish` does not stand.
        body = " ".join("" if s is None else f'level {s} "" {{ }}' for s in storeys)
        report = archlang("impact", "-", "--against", self.path, "--json", stdin=f'plan "" {{ units mm {body} }}')
        self.read_storeys, self.roofs_read = coverage(report)
        # Two placed components can each have an exterior wall of one name, so a name holds a list.
        self.parts = {}
        for level, kind, row in rows(report):
            self.parts.setdefault((level, kind, row.get("name", row.get("id"))), []).append(row)
        facts = archlang("describe", self.path, "--facts", "walls", "--json")
        self.walls, self.roof_windows = {}, {}
        for storey in facts.get("levels") or [facts]:
            level = storey.get("level")
            for found, key, name in ((self.walls, "walls", wall_name),
                                     (self.roof_windows, "roof_windows", lambda w: w["id"])):
                found[level] = {}
                for row in storey.get(key, []):
                    found[level].setdefault(name(row), []).append(row)

    def written(self, level, kind):
        """Name to written status, where the parts of one name agree. No output says which status a roof has."""
        listed = {"wall": self.walls, "roof_window": self.roof_windows}.get(kind, {}).get(level, {})
        said = {name: {row.get("status") for row in found} for name, found in listed.items()}
        return {name: next(iter(one)) for name, one in said.items() if len(one) == 1 and None not in one}

    @lru_cache(maxsize=None)
    def drawn(self, level):
        flags = [] if level is None else ["--level", str(level)]
        plan = archlang("compile", self.path, "-f", "json", "-o", "-", *flags)
        listed = {(row["kind"], row["id"]): row for key in ("openings", "verticals") for row in plan.get(key, [])}
        for kind, key in dict(column="columns", furniture="furniture", outdoor="outdoor", fence="fences",
                              void="voids").items():
            listed.update({(kind, row["id"]): row for row in plan.get(key, []) if "id" in row})
        return listed

    def geometry(self, level, kind, name):
        if kind != "wall":
            return self.drawn(level).get((kind, name))
        found = self.walls[level].get(name, [])
        return found[0] if len(found) == 1 else None


def wall_name(wall):
    """A wall as `impact` names it. A courtyard's keeps its internal name, which matches nothing there: a change of
    one stays undecided, and so does a status written on it."""
    if wall["source"] != "rooms":
        return wall["id"]
    run = f" (run {wall['id'].rsplit('~', 1)[1]})" if "~" in wall["id"] else ""
    if "between" in wall:
        return 'the partition between "{}" and "{}"'.format(*wall["between"]) + run
    if wall.get("ring") == "outer":
        return "the exterior wall derived from the rooms" + run
    return wall["id"]


def coverage(report):
    """The storeys whose parts were compared level with level, and whether the roofs were."""
    cover = report["coverage"]
    lowest, others = cover["elements"], cover.get("other_storeys", {})
    storeys = set()
    if lowest["status"] == "compared" and lowest["before"] == lowest["after"]:
        storeys.update(lowest["before"])
    if others.get("status") == "compared":
        storeys.update(others["before"])
    return storeys, cover["roofs"]["status"] == "compared"


def rows(report):
    """Every changed row but the rooms and marks, as (level, kind, row). Roofs have lists of their own."""
    lowest = report["coverage"]["elements"]
    # `changed` compares the two lowest storeys, which are one storey only under one number.
    lists = [(lowest["after"][0], report["changed"])] if lowest["after"] and lowest["before"] == lowest["after"] else []
    lists += [(s["level"], s["changed"]) for s in report.get("other_storeys", [])]
    seen = set()
    for kind, key in (("roof", "roofs"), ("roof_window", "roof_windows")):
        for row in report.get(key, []):
            seen.add((row.get("level"), kind, row["id"]))
            yield row.get("level"), kind, row
    for level, changed in lists:
        for row in changed:
            # A roof is in both on the lowest storey; one that is only here changed in a field the list leaves out.
            if row["kind"] not in NOT_PARTS and (level, row["kind"], row["name"]) not in seen:
                yield level, row["kind"], row


def outline(shape):
    """(vertices, closed), or None where a curve or an unknown shape makes a distance to it unsafe."""
    if "points" in shape:
        if any("arc" in p for p in shape["points"]):
            return None
        return [(p["x"], p["y"]) for p in shape["points"]], shape.get("closed", True)
    if "footprint" in shape:
        return ([(p["x"], p["y"]) for p in shape["footprint"][0]], True) if len(shape["footprint"]) == 1 else None
    if "height" in shape and "width" in shape:
        x, y, w, h = (shape[k] for k in ("x", "y", "width", "height"))
        return [(x, y), (x + w, y), (x + w, y + h), (x, y + h)], True
    return None


def from_line(point, line):
    points, closed = line
    best = math.inf
    for (ax, ay), (bx, by) in zip(points, points[1:] + (points[:1] if closed else [])):
        dx, dy = bx - ax, by - ay
        t = ((point[0] - ax) * dx + (point[1] - ay) * dy) / ((dx * dx + dy * dy) or 1)
        t = min(1, max(0, t))
        best = min(best, math.dist(point, (ax + t * dx, ay + t * dy)))
    return best


def translation(old, new):
    """How far a part of one shape moved, off the vertices, whichever one it is written from; None if unknown."""
    def vertices(shape):
        if "points" in shape:
            return [(p["x"], p["y"]) for p in shape["points"]]
        if "footprint" in shape:
            return [(p["x"], p["y"]) for ring in shape["footprint"] for p in ring]
        return [(shape["x"], shape["y"])] if "x" in shape else []

    a, b = vertices(old), vertices(new)
    for p, q in ((a, b), (sorted(a), sorted(b))):
        if not p or len(p) != len(q):
            return None
        dx, dy = q[0][0] - p[0][0], q[0][1] - p[0][1]
        if all(abs(v[0] - u[0] - dx) <= UNREPORTED_MM and abs(v[1] - u[1] - dy) <= UNREPORTED_MM
               for u, v in zip(p, q)):
            return round(dx, 3), round(dy, 3)
    return None


def off_line(old, new, kind):
    """How far a part that changed stands off its old line: 0 where one line lies on the other, as it does when a
    wall is shortened. None where that cannot be read."""
    if kind in ("door", "window", "opening"):
        # The centre moves by half of what one jamb does.
        return max(0, math.dist((old["x"], old["y"]), (new["x"], new["y"])) - abs(new["width"] - old["width"]) / 2)
    same = translation(old, new)
    if same is not None and max(map(abs, same)) <= UNREPORTED_MM:
        return 0
    a, b = outline(old), outline(new)
    if not a or not b:
        return None
    return min(max(from_line(p, b) for p in a[0]), max(from_line(p, a) for p in b[0]))


def same_line(old, new):
    a, b = outline(old), outline(new)
    return bool(a and b and a[1] == b[1] and max(from_line(p, b) for p in a[0]) <= UNREPORTED_MM
                and max(from_line(p, a) for p in b[0]) <= UNREPORTED_MM)


def judge_roof(row, tolerance):
    """`adjusted`, or a reason why the roof is another one. Its planes decide, and then its place."""
    if row["change"] == "moved":
        dx, dy = row["offset"]["dx"], row["offset"]["dy"]
        if math.hypot(dx, dy) > tolerance:
            return None, f"moved {math.hypot(dx, dy):g} mm, more than {tolerance:g} mm"
    else:
        dx = dy = None
    if row.get("fallsBeforeDeg") != row.get("fallsAfterDeg"):
        return None, "its planes fall in other directions"

    def eaves(when):
        sides = row.get(f"sides{when}")
        return {s["fallDeg"]: s["eavesMm"] for s in sides} if sides else {None: row.get(f"eaves{when}Mm")}

    was, now = eaves("Before"), eaves("After")
    if was.keys() != now.keys():
        return None, "its two sides are no longer alike, or were not"
    heights = [(was[k], now[k]) for k in was]
    if row["change"] == "resized":
        # A longer or shorter slope moves the ridge by itself, so the pitch speaks for the planes here.
        def pitches(when):
            return [s["pitchDeg"] for s in row.get(f"sides{when}", [])] or [row.get(f"pitch{when}Deg")]
        if any((a is None) != (b is None) or (a is not None and abs(a - b) > 0.05)
               for a, b in zip(pitches("Before"), pitches("After"))):
            return None, "it has another outline and another pitch"
    else:
        heights.append((row.get("ridgeBeforeMm"), row.get("ridgeAfterMm")))
    for a, b in heights:
        if (a is None) != (b is None):
            return None, "it has planes on one side only"
        if a is not None and abs(b - a) > tolerance:
            return None, f"its planes stand {abs(b - a):g} mm higher or lower, more than {tolerance:g} mm"
    adjusted = dict(change=row["change"])
    return (dict(dx=dx, dy=dy) if row["change"] == "moved" else adjusted), None


def derive(before_path, after_path, tolerances):
    before, after = Side(before_path), Side(after_path)
    elements, contradictions, not_compared = [], [], []
    record = dict(before=before.revision, after=after.revision, tolerance_mm=dict(tolerances), elements=elements,
                  contradictions=contradictions, not_compared=not_compared)

    def skip(what, reason, **more):
        not_compared.append(dict(what=what, reason=reason, **more))

    report = archlang("impact", after.path, "--against", before.path, "--json")
    if not report.get("ok"):
        for name, side in (("before", before), ("after", after)):
            own = archlang("describe", side.path, "--json")
            if not own["ok"]:
                codes = sorted({d["code"] for d in own["diagnostics"] if d["severity"] == "error"})
                skip("the whole building", f"the {name} plan does not resolve: {', '.join(codes)}")
        if not not_compared:
            skip("the whole building", "the comparison failed")
        return record

    cover = report["coverage"]
    storeys, roofs = coverage(report)
    with ThreadPoolExecutor() as pool:
        list(pool.map(lambda pair: pair[0].read(pair[1]),
                      ((before, cover["storeys"]["before"]), (after, cover["storeys"]["after"]))))
    if before.revision != before.hash() or after.revision != after.hash():
        raise RuntimeError("a plan was edited while it was read: run again")
    storeys &= before.read_storeys & after.read_storeys
    roofs = roofs and before.roofs_read and after.roofs_read

    for name in ("before", "after"):
        for level in cover["storeys"][name]:
            if level not in storeys:
                other = cover["storeys"]["after" if name == "before" else "before"]
                skip("every part of this storey", "the comparison ran out of its budget" if level in other
                     else "no storey of this number in the other plan", level=level, plan=name)
    if not roofs or "roofs_omitted" in report:
        roofs = False
        skip("roofs and roof windows", "the comparison ran out of its budget")
    unread = {}
    for part in ("elements", "other_storeys", "roofs"):
        for word in cover.get(part, {}).get("not_read", []):
            unread.setdefault(word, []).extend(s for s in cover[part]["after"] if s in storeys)
    for word, where in sorted(unread.items()):
        skip(word, "a change of only this has no row (docs/analysis.md, `not_read`)",
             levels=sorted(set(where), key=lambda s: s or 0))
    if any(kind == "roof" for side in (before, after) for _, kind, _ in side.parts):
        skip("the written status of a roof", "no public output gives it, so nothing is checked against it")

    def compared(level, kind):
        return level in storeys and (roofs or kind not in ("roof", "roof_window"))

    def add(level, kind, row, status, evidence, declared, **more):
        name = row.get("name", row.get("id"))
        entry = dict(level=level, kind=kind, id=row.get("id"), name=name, status=status, evidence=evidence,
                     declared=declared, **more)
        if row.get("idBefore"):
            entry["id_before"] = row["idBefore"]
        elements.append(entry)
        if status != "demolish" and declared and declared != status.split()[0]:
            contradictions.append(dict(level=level, kind=kind, id=row.get("id"), name=name, declared=declared,
                                       derived=status, evidence=evidence, tolerance_mm=tolerances.get(kind)))

    # What the planned drawing marks `status demolish` has to stand in the as-built plan. An assigned id shifts, so
    # the wall on the very same line is looked for first.
    coming_out = {}

    def line(wall):
        return tuple(sorted((p["x"], p["y"]) for p in wall["points"]))

    for level in storeys:
        for kind, was, now in (("wall", before.walls, after.walls),
                               ("roof_window", before.roof_windows, after.roof_windows)):
            was, now = was.get(level, {}), now.get(level, {})
            in_place = {line(w): name for name, found in was.items() for w in found} if kind == "wall" else {}
            for name in (name for name, found in was.items() for row in found if row.get("status") == "demolish"):
                skip(f"{kind} {name}", "the as-built plan marks it `status demolish`: read as gone already",
                     level=level)
            for name, row in ((name, row) for name, found in now.items() for row in found):
                if (level, kind, name) not in after.parts and "status" in row and row["status"] != "demolish":
                    skip(f"{kind} {name}", f"the comparison names it otherwise, so its written `status {row['status']}`"
                         " was not checked", level=level)
                if row.get("status") != "demolish":
                    continue
                old = in_place.get(line(row)) if kind == "wall" else None
                if old is None and name in was:
                    old = name
                    if kind == "wall" and not (off_line(was[old][0], row, kind) or 0) <= UNREPORTED_MM:
                        skip(f"wall {name}", "it is marked `status demolish` on another line than it stands on",
                             level=level)
                if old is not None:
                    coming_out[level, kind, old] = "demolish"
                    if (level, kind, old) not in before.parts and was[old][0].get("status") != "demolish":
                        skip(f"{kind} {name}", "the comparison names it otherwise, so its written `status demolish` was"
                             " not checked", level=level)
                else:
                    contradictions.append(dict(
                        level=level, kind=kind, id=row["id"] if row.get("source") != "rooms" else None, name=name,
                        declared="demolish", derived=None, evidence="nothing like it stands in the as-built plan",
                        tolerance_mm=tolerances.get(kind)))

    changed, balance = {}, {}
    for level, kind, row in rows(report):
        if not compared(level, kind):
            continue
        name, change = row.get("name", row.get("id")), row["change"]
        figures = {k: v for k, v in row.items() if k not in ("id", "idBefore", "level", "change")}
        detail = row.get("detail") or f"{change} {json.dumps(figures)}"
        declared = after.written(level, kind).get(name)
        if change == "removed":
            balance[level] = balance.get(level, 0) - 1
            add(level, kind, row, "demolish", "in the as-built plan only", coming_out.get((level, kind, name)))
            continue
        changed[level, kind, name] = changed.get((level, kind, name), 0) + 1
        if change == "added":
            balance[level] = balance.get(level, 0) + 1
            add(level, kind, row, "new", "in the planned drawing only", declared)
            continue

        def undecided(reason):
            skip(f"{kind} {name}", reason, level=level, detail=detail)

        if kind not in PARTS:
            undecided("a kind this example does not know")
            continue
        limit = tolerances.get(kind)
        if limit is None:
            undecided(f"it changed, and no tolerance was given: --tolerance {kind}=<mm>")
            continue
        adjusted, rebuilt = None, None
        if kind == "roof" and "detail" not in row:
            adjusted, rebuilt = judge_roof(row, limit)
        elif kind in ("roof", "roof_window"):
            shift = row.get("offset", dict(dx=0, dy=0))
            far = math.hypot(shift["dx"], shift["dy"])
            if far <= limit:
                adjusted = shift if change == "moved" else dict(change=change)
            elif change == "moved":
                rebuilt = f"moved {far:g} mm, more than {limit:g} mm"
            else:
                undecided(f"{change}, and its centre stands {far:g} mm from where it was")
                continue
        else:
            old, new = before.geometry(level, kind, name), after.geometry(level, kind, name)
            # A wall drawn from its other end, or with a point more, reads as resized.
            rewritten = change == "resized" and kind == "wall" and old and new and old["thickness"] == new["thickness"]
            if rewritten and same_line(old, new):
                add(level, kind, row, "existing", f"{detail}: the same line, drawn with other points", declared)
                continue
            if change == "moved" or (rewritten and translation(old, new)):
                change = "moved"
                shift = translation(old, new) if old and new else None
                far = math.hypot(*shift) if shift else None
                if shift and far <= limit:
                    adjusted = dict(dx=shift[0], dy=shift[1])
                elif shift:
                    rebuilt = f"moved {far:g} mm, more than {limit:g} mm"
            else:
                far = off_line(old, new, kind) if old and new else None
                if far is not None and far <= limit:
                    adjusted = dict(change=change)
                elif far is not None:
                    undecided(f"{change}, and part of it stands {far:.0f} mm off its old line")
                    continue
            if far is None:
                undecided("no public output gives where this one stood and stands")
                continue
        if rebuilt:
            why = f"{rebuilt}: {detail}"
            add(level, kind, row, "demolish", why, None)
            add(level, kind, row, "new", why, declared)
            continue
        add(level, kind, row, "existing adjusted", detail, declared, adjusted=adjusted)
        if change == "resized":
            undecided(RESIZED)
        if row.get("dormersBefore") != row.get("dormersAfter"):
            undecided("its wall dormers differ")

    for (level, kind, name), found in after.parts.items():
        for row in found[changed.get((level, kind, name), 0):] if compared(level, kind) else []:
            add(level, kind, {k: v for k, v in row.items() if k in ("id", "name")}, "existing",
                f"no row in the comparison, which leaves out a move of {UNREPORTED_MM} mm or less",
                after.written(level, kind).get(name))

    # Every part that stands in one plan is kept, taken down or built: a gap means a row was misread.
    for level in storeys:
        count = [sum(len(found) for (lv, kind, _), found in side.parts.items() if lv == level and compared(lv, kind))
                 for side in (before, after)]
        if count[0] + balance.get(level, 0) != count[1]:
            skip("some part of this storey", f"{count[0]} parts before and {count[1]} after do not add up with the "
                 "rows between them", level=level)
    order = {kind: i for i, kind in enumerate(PARTS)}
    elements.sort(key=lambda e: (e["level"] or 0, order.get(e["kind"], len(PARTS)), e["name"], e["status"]))
    return record


def tolerance(text):
    kind, _, value = text.partition("=")
    if kind not in PARTS:
        raise argparse.ArgumentTypeError(f"{kind!r} is not one of {', '.join(PARTS)}")
    try:
        mm = float(value)
    except ValueError:
        mm = math.nan
    if not UNREPORTED_MM <= mm < math.inf:
        raise argparse.ArgumentTypeError(f"{text!r}: give millimetres, {UNREPORTED_MM} or more, because the "
                                         "comparison reports no smaller move")
    return kind, int(mm) if mm.is_integer() else mm


class Parser(argparse.ArgumentParser):
    def error(self, message):
        self.exit(1, f"{self.format_usage()}{message}\n")


def main():
    parser = Parser(description="Derive existing, new and demolish from an as-built and a planned .arch file.")
    parser.add_argument("before", help="the as-built plan")
    parser.add_argument("after", help="the planned drawing")
    parser.add_argument("--tolerance", type=tolerance, action="append", default=[], metavar="KIND=MM",
                        help="how far a part of this kind may move and still be the same one; once per kind")
    args = parser.parse_args()
    if len({kind for kind, _ in args.tolerance}) != len(args.tolerance):
        parser.error("--tolerance names a kind twice")
    try:
        record = derive(args.before, args.after, dict(args.tolerance))
    except (OSError, RuntimeError) as error:
        parser.exit(1, f"{error}\n")
    # ASCII only, as reconcile.py: the same valid JSON under every console code page.
    print(json.dumps(record, indent=2))
    return 2 if any(n["what"] == "the whole building" for n in record["not_compared"]) else 0


if __name__ == "__main__":
    sys.exit(main())
