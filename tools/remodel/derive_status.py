"""Derive what a remodel keeps, builds and takes down from two plans, and write the evidence.

    python3 tools/remodel/derive_status.py as-built.arch planned.arch --tolerance wall=60 --tolerance roof=50

Reads public CLI output only and never writes a plan. ARCHLANG_CLI names another CLI entry, as for reconcile.py.
Exit 0 with a record, 2 with a record that compares nothing (a plan does not resolve), 1 without one."""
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

from lines import Lines, contains, covered, indexed_wall, moved, segments, shared

ROOT = Path(__file__).resolve().parents[2]
CLI = str(ROOT / os.environ.get("ARCHLANG_CLI", "dist/cli.js"))
# The most parts one entry names in `lies_on`, the longest shared first. `more` counts the rest.
LISTED = 8
# One CLI call. The compiler counts its steps, so a plan it accepts ends well inside this.
TIMEOUT_S = 120
# What the comparison lets pass without a row, of these kinds. Any other kind has a row for every move.
UNREPORTED_MM = 10
UNREPORTED = ("wall", "roof", "roof_window")
PARTS = ("wall", "door", "window", "opening", "column", "stair", "elevator", "escalator", "furniture", "outdoor",
         "fence", "void", "roof", "roof_window")
# Spaces, zones, drawing marks, grid axes, and the `walls from rooms` statement, whose walls have rows of their own.
NOT_PARTS = ("room", "zone", "dim", "route", "section", "axis", "walls")
RESIZED = "the piece that comes out or is added has no row of its own"


def archlang(*args, stdin=""):
    try:
        done = subprocess.run(["node", CLI, *args], input=stdin.encode(), capture_output=True, timeout=TIMEOUT_S)
        return json.loads(done.stdout)
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"archlang {args[0]} gave no answer in {TIMEOUT_S} s") from None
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
        self.walls, self.roof_windows, self.openings = {}, {}, {}
        for storey in facts.get("levels") or [facts]:
            level = storey.get("level")
            self.openings[level] = {o["id"]: frozenset(o["between"]) for o in storey.get("openings", [])}
            for found, named in ((self.walls, wall_names(storey.get("walls", []))),
                                 (self.roof_windows, [(w["id"], w) for w in storey.get("roof_windows", [])])):
                found[level] = {}
                for name, row in named:
                    found[level].setdefault(name, []).append(row)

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

    @lru_cache(maxsize=None)
    def wall_lines(self, level, standing):
        """The walls of a storey by line: those that stand, or also those marked `status demolish`."""
        return Lines(piece for name, found in self.walls.get(level, {}).items() for wall in found
                     if not voided(wall) and not (standing and wall.get("status") == "demolish")
                     for piece in indexed_wall(name, wall))

    @lru_cache(maxsize=None)
    def places(self, level, kind):
        """The other parts of a kind by the exact place they are drawn in."""
        return {place(row): name for (k, name), row in self.drawn(level).items() if k == kind}


def voided(wall):
    """Whether `open between` opens a derived wall over its whole length: a boundary, along which nothing is built."""
    return wall is not None and wall.get("open", {}).get("whole", False)


def place(row):
    pieces = segments(row)
    if pieces is None:
        return row["x"], row["y"]
    return tuple(sorted(tuple(sorted((round(x, 3), round(y, 3)) for x, y in piece)) for piece in pieces))


def wall_names(walls):
    """The walls of one storey, each with the name `impact` gives it."""
    rings = list(dict.fromkeys(w["id"].split("~")[0] for w in walls if w.get("ring") == "inner"))
    # An exterior wall says which placed component it is of where the storey has more than one.
    several = len({w.get("instance") for w in walls if w.get("ring") == "outer"}) > 1
    for wall in walls:
        if wall["source"] != "rooms":
            yield wall["id"], wall
            continue
        ring, _, run = wall["id"].partition("~")
        if "between" in wall:
            name = 'the partition between "{}" and "{}"'.format(*wall["between"])
            edge = ring.rpartition("#")[2] if "#" in ring else ""
            name += f" (edge {edge})" if edge.isdigit() else ""
        elif wall.get("ring") == "inner":
            name = "the courtyard wall derived from the rooms"
            name += f" (courtyard {rings.index(ring) + 1})" if len(rings) > 1 else ""
        else:
            name = "the exterior wall derived from the rooms"
            name += f" in {wall['instance']}" if several and "instance" in wall else ""
        yield name + (f" (run {run})" if run else ""), wall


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


def translation(old, new):
    """How far a part of one shape moved, however its line is written; None where it is another shape."""
    a, b = segments(old), segments(new)
    if not a or not b:
        return (new["x"] - old["x"], new["y"] - old["y"]) if "x" in old and "x" in new and a is b else None
    if old.get("closed") != new.get("closed"):
        return None
    ends = [[piece[0] for piece in line] + [piece[1] for piece in line] for line in (a, b)]
    tried = set()
    for pick in (lambda points: points[0], min, max):
        (px, py), (qx, qy) = map(pick, ends)
        shift = round(qx - px, 3), round(qy - py, 3)
        if shift in tried:
            continue
        tried.add(shift)
        there = moved(a, *shift)
        alike = len(a) == len(b) and all(math.dist(p, q) <= UNREPORTED_MM for x, y in zip(there, b) for p, q in zip(x, y))
        if alike or (along(there, b, UNREPORTED_MM) and along(b, there, UNREPORTED_MM)):
            return shift
    return None


def along(line, other, r):
    return covered(line, Lines((None, piece) for piece in other), r)


def keeps_line(old, new, kind, limit):
    """Whether one of the two is a piece of the other, within the limit: what a wall that was cut or made longer is."""
    if kind in ("door", "window", "opening"):
        # The centre moves by half of what one jamb does.
        far = math.dist((old["x"], old["y"]), (new["x"], new["y"])) - abs(new["width"] - old["width"]) / 2
        return far <= limit
    a, b = segments(old), segments(new)
    if not a or not b:
        return False
    limit = max(limit, 0.01)
    if kind not in ("wall", "fence"):  # A slab or a column is an area, and its new edge lies inside the old one.
        return contains(a, b, limit) or contains(b, a, limit)
    return along(b, a, limit) or along(a, b, limit)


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
    adjusted = dict(dx=dx, dy=dy) if row["change"] == "moved" else dict(change=row["change"])
    heights = dict(eaves_mm=("eavesBeforeMm", "eavesAfterMm"), ridge_mm=("ridgeBeforeMm", "ridgeAfterMm"))
    for name, (was, now) in heights.items():
        if row.get(was) is not None and row.get(now) is not None:
            change = round(row[now] - row[was], 2)
            adjusted[name] = int(change) if change == int(change) else change
    return adjusted, None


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

    plan_name = {before: "the as-built plan", after: "the planned drawing"}

    def opened(level, kind, name, change, detail, declared):
        """Whether `open between` leaves a wall, or the opening it makes, without a status. Says so, except of a
        boundary that is the same in both plans: nothing stands there, and nothing is to be done."""
        if kind == "opening":
            # The opening goes, or comes, with a boundary: that is no work where no wall stood or will stand.
            side, other = (before, after) if change == "removed" else (after, before)
            wall = boundaries(side, level).get(name)
            if change not in ("added", "removed") or wall is None or runs_along(wall, other, level):
                return False
            skip(f"opening {name}", f"`open between` makes it in {plan_name[side]}, and no wall stands there in "
                 f"{plan_name[other]}", level=level, detail=detail)
            return True
        if kind != "wall":
            return False
        old = before.geometry(level, kind, name) if change != "added" else None
        new = after.geometry(level, kind, name) if change != "removed" else None
        if change is None and old is None and new is not None:  # A renamed room renames its walls, without a row.
            old = in_place[level].get(place(new))
        void = [side for side, wall in ((before, old), (after, new)) if voided(wall)]
        if void and not (change is None and len(void) == 2):
            skip(f"wall {name}", f"`open between` opens it over its whole length in "
                 f"{' and in '.join(plan_name[side] for side in void)}: no wall stands there", level=level,
                 detail=detail, declared=declared)
        return bool(void)

    @lru_cache(maxsize=None)
    def boundaries(side, level):
        """The voided walls by the name of the opening the clause makes: its written id, or its rooms."""
        walls = {frozenset(wall["between"]): wall
                 for found in side.walls.get(level, {}).values() for wall in found if voided(wall)}
        found = {"opening between {} and {}".format(*wall["between"]): wall for wall in walls.values()}
        found.update({name: walls[rooms] for name, rooms in side.openings.get(level, {}).items() if rooms in walls})
        return found

    in_place = {level: {place(w): w for found in before.walls.get(level, {}).values() for w in found}
                for level in storeys}

    def add_or_ask(level, kind, row, status, evidence, declared):
        """`new` and `demolish` rest on a name. Where the other plan has something in the same place, the name may be
        all that changed, so the part gets no status: a standing wall must not be ordered down."""
        name = row.get("name", row.get("id"))
        side, other = (after, before) if status == "new" else (before, after)
        lies_on = []
        if kind == "wall":
            # The walls of two placed components can share the name, and lie on one wall.
            total = {}
            for wall in side.walls.get(level, {}).get(name, []):
                for on in runs_along(wall, other, level):
                    total[on["name"]] = total.get(on["name"], 0) + on["shared_mm"]
            lies_on = [dict(name=on, shared_mm=mm) for on, mm in total.items()]
        elif kind not in ("roof", "roof_window") and kind in PARTS:  # The comparison pairs these two by place itself.
            row_there = side.geometry(level, kind, name)
            twin = other.places(level, kind).get(place(row_there)) if row_there else None
            lies_on = [dict(name=twin)] if twin is not None else []
        if not lies_on:
            add(level, kind, row, status, evidence, declared)
            return
        where = plan_name[other]
        skip(f"{kind} {name}", f"its name reads as {status}, and it lies on a part of {where}: it may be the same one, "
             "in whole or in part", level=level, detail=evidence, declared=declared, **listed(lies_on))

    def runs_along(wall, other, level):
        # A planned wall marked `status demolish` keeps nothing standing; an as-built one was there all the same.
        found = shared(wall, other.wall_lines(level, other is after),
                       max(UNREPORTED_MM, tolerances.get("wall", 0)), max_drift=UNREPORTED_MM)
        return [dict(name=name, shared_mm=round(mm)) for name, mm in found.items() if mm > UNREPORTED_MM]

    def listed(lies_on):
        lies_on.sort(key=lambda on: (-on.get("shared_mm", 0), on["name"]))
        more = len(lies_on) - LISTED
        return dict(lies_on=lies_on[:LISTED], **(dict(more=more) if more > 0 else {}))

    def add(level, kind, row, status, evidence, declared, **more):
        name = row.get("name", row.get("id"))
        entry = dict(level=level, kind=kind, id=row.get("id"), name=name, status=status, evidence=evidence,
                     declared=declared, **more)
        if row.get("idBefore"):
            entry["id_before"] = row["idBefore"]
        elements.append(entry)
        if status != "demolish" and declared and declared != status:
            contradictions.append(dict(level=level, kind=kind, id=row.get("id"), name=name, declared=declared,
                                       derived=status, evidence=evidence, tolerance_mm=tolerances.get(kind)))

    # What the planned drawing marks `status demolish` has to stand in the as-built plan. An assigned id shifts, so
    # the wall on the very same line is looked for first.
    coming_out = {}

    for level in storeys:
        for kind, was, now in (("wall", before.walls, after.walls),
                               ("roof_window", before.roof_windows, after.roof_windows)):
            was, now = was.get(level, {}), now.get(level, {})
            same = {place(w): name for name, found in was.items() for w in found} if kind == "wall" else {}
            for name in (name for name, found in was.items() for row in found if row.get("status") == "demolish"):
                skip(f"{kind} {name}", "the as-built plan marks it `status demolish`: read as gone already",
                     level=level)
            for name, row in ((name, row) for name, found in now.items() for row in found):
                if (level, kind, name) not in after.parts and "status" in row and row["status"] != "demolish":
                    skip(f"{kind} {name}", f"the comparison names it otherwise, so its written `status {row['status']}`"
                         " was not checked", level=level)
                if row.get("status") != "demolish":
                    continue
                old = same.get(place(row)) if kind == "wall" else None
                if old is None and name in was:
                    old = name
                    if kind == "wall" and not any(along(segments(row), segments(w), UNREPORTED_MM) for w in was[old]):
                        skip(f"wall {name}", "it is marked `status demolish` on another line than it stands on",
                             level=level)
                if old is not None:
                    coming_out[level, kind, old] = "demolish"
                    if (level, kind, old) not in before.parts and was[old][0].get("status") != "demolish":
                        skip(f"{kind} {name}", "the comparison names it otherwise, so its written `status demolish` was"
                             " not checked", level=level)
                elif kind == "wall" and (lies_on := runs_along(row, before, level)):
                    skip(f"wall {name}", "it is marked `status demolish` and lies on a wall of the as-built plan: which "
                         "piece of that one comes out has no row", level=level, declared="demolish",
                         **listed(lies_on))
                elif not voided(row):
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
            declared = coming_out.get((level, kind, name))
        else:
            changed[level, kind, name] = changed.get((level, kind, name), 0) + 1
            balance[level] = balance.get(level, 0) + (change == "added")
        if opened(level, kind, name, change, detail, declared):
            continue
        if change == "removed":
            add_or_ask(level, kind, row, "demolish", "in the as-built plan only", declared)
            continue
        if change == "added":
            add_or_ask(level, kind, row, "new", "in the planned drawing only", declared)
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
            # Without an offset the row is one of `changed` alone: a field the roof lists leave out.
            shift = row.get("offset", dict(dx=0, dy=0))
            far = math.hypot(shift["dx"], shift["dy"])
            if far <= limit:
                adjusted = shift if change == "moved" and "offset" in row else dict(change=change)
            elif change == "moved":
                rebuilt = f"moved {far:g} mm, more than {limit:g} mm"
            else:
                undecided(f"{change}, and its centre stands {far:g} mm from where it was")
                continue
        else:
            old, new = before.geometry(level, kind, name), after.geometry(level, kind, name)
            if not old or not new:
                undecided("no public output gives where this one stood and stands")
                continue
            # A wall drawn from its other end, or with a point more, reads as resized.
            rewritten = change == "resized" and kind == "wall" and old["thickness"] == new["thickness"]
            shift = translation(old, new) if change == "moved" or rewritten else None
            if shift and rewritten and max(map(abs, shift)) <= UNREPORTED_MM:
                add(level, kind, row, "existing", f"{detail}: the same line, drawn with other points", declared)
                continue
            if shift and math.hypot(*shift) <= limit:
                change, adjusted = "moved", dict(dx=shift[0], dy=shift[1])
            elif shift:
                rebuilt = f"moved {math.hypot(*shift):g} mm, more than {limit:g} mm"
            elif keeps_line(old, new, kind, limit):
                adjusted = dict(change=change)
            else:
                undecided(f"{change}, and part of it stands more than {limit:g} mm off where it stood")
                continue
        if rebuilt:
            why = f"{rebuilt}: {detail}"
            add_or_ask(level, kind, row, "demolish", why, None)
            add_or_ask(level, kind, row, "new", why, declared)
            continue
        add(level, kind, row, "existing", detail, declared, adjusted=adjusted)
        if change == "resized":
            undecided(RESIZED)
        if row.get("dormersBefore") != row.get("dormersAfter"):
            undecided("its wall dormers differ")

    for (level, kind, name), found in after.parts.items():
        for row in found[changed.get((level, kind, name), 0):] if compared(level, kind) else []:
            declared = after.written(level, kind).get(name)
            why = "no row in the comparison"
            why += f", which leaves out a move of {UNREPORTED_MM} mm or less" if kind in UNREPORTED else ""
            if not opened(level, kind, name, None, why, declared):
                add(level, kind, {k: v for k, v in row.items() if k in ("id", "name")}, "existing", why, declared)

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
    if not 0 <= mm < math.inf:
        raise argparse.ArgumentTypeError(f"{text!r}: give millimetres")
    if kind in UNREPORTED and mm < UNREPORTED_MM:
        raise argparse.ArgumentTypeError(f"{text!r}: give {UNREPORTED_MM} or more, because the comparison reports no "
                                         f"smaller move of a {kind}")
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
    except (KeyError, IndexError, TypeError, AttributeError, ValueError) as error:
        parser.exit(1, f"the CLI's JSON is not of the shape this example reads ({type(error).__name__}: {error})\n")
    # ASCII only, as reconcile.py: the same valid JSON under every console code page.
    print(json.dumps(record, indent=2))
    return 2 if any(n["what"] == "the whole building" for n in record["not_compared"]) else 0


if __name__ == "__main__":
    sys.exit(main())
