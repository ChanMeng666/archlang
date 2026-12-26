"""Check derive_status.py on every row of the design note's table, and on what the table leaves out.

Each expected list is written by hand from the two plans of its case: every part of the building, not a selection."""
import json
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.dont_write_bytecode = True
from reconcile import require

SCRIPT = Path(__file__).with_name("derive_status.py")
CASES = []
SHELL = "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }"
P = "wall id=p partition thickness 100 { (4000,0) (4000,5000) }"
ROOMS = """room id=a at (0,0) size 4000x5000
  room id=b at (4000,0) size 4000x5000
  walls from rooms exterior 300 partition 100"""
ROOF = "roof polygon (-600,-1340) (8600,-1340) (8600,5600) (-600,5600) ridge x pitch 26"
WINDOW = "roof_window id=rw at (2000,1000) width 780 length 1180"
EXTERIOR = "the exterior wall derived from the rooms"
KEPT, NEW, GONE = "existing", "new", "demolish"


def moved(dx, dy=0):
    return "existing adjusted", dict(dx=dx, dy=dy)


def adjusted(change):
    return "existing adjusted", dict(change=change)


def plan(*body):
    return 'plan "Case" {\n  units mm\n  ' + "\n  ".join(body) + "\n}\n"


def storeys(first, *bodies):
    return plan(*(f'level {n} "L{n}" {{\n  {body}\n  }}' for n, body in enumerate(bodies, first)))


def case(title, before, after, elements, *, contradictions=(), undecided=(), says=(), tolerance="wall=60", code=0):
    """`elements`: (level, name, status or (status, adjusted)). `undecided`: parts the record leaves open.
    `says`: words of `not_compared`."""
    CASES.append((title, before, after, elements, contradictions, undecided, says, tolerance, code))


# The table of docs/plans/product-roadmap/design/status-from-as-built.md, row by row.
case("1 a partition moves 24 mm", plan(SHELL, P), plan(SHELL, P.replace("4000,", "4024,")),
     [(None, "shell", KEPT), (None, "p", moved(24))])
case("2 a partition moves 8 mm", plan(SHELL, P), plan(SHELL, P.replace("4000,", "4008,")),
     [(None, "shell", KEPT), (None, "p", KEPT)], says=["wall.within_tolerance"])
case("3 a partition moves 3 m under its id", plan(SHELL, P), plan(SHELL, P.replace("4000,", "7000,")),
     [(None, "shell", KEPT), (None, "p", GONE), (None, "p", NEW)])
case("4 a partition is marked demolish", plan(SHELL, P), plan(SHELL, P.replace(" {", " status demolish {")),
     [(None, "shell", KEPT), (None, "p", GONE)])
case("5 a partition that stands is marked new", plan(SHELL, P), plan(SHELL, P.replace(" {", " status new {")),
     [(None, "shell", KEPT), (None, "p", KEPT)], contradictions=[("p", "new", KEPT)])
case("6 half of a partition comes out", plan(SHELL, P), plan(SHELL, P.replace("(4000,5000)", "(4000,2500)")),
     [(None, "shell", KEPT), (None, "p", adjusted("resized"))], undecided=["wall p"], says=["comes out or is added"])
case("7 a room of `walls from rooms` is renamed", plan(ROOMS), plan(ROOMS.replace("id=b", "id=c")),
     [(None, EXTERIOR, KEPT), (None, 'the partition between "a" and "c"', KEPT)])
case("8 a partition without an id is inserted ahead", plan(SHELL, P.replace("id=p ", "")),
     plan(SHELL, "wall partition thickness 100 { (2000,0) (2000,5000) }", P.replace("id=p ", "")),
     [(None, "shell", KEPT), (None, "partition_2", NEW), (None, "partition_3", KEPT)])
case("9 a partition is added on level 2", storeys(1, SHELL, SHELL), storeys(1, SHELL, SHELL + "\n" + P),
     [(1, "shell", KEPT), (2, "shell", KEPT), (2, "p", NEW)])
case("10 a roof edge moves 1.34 m on the upper storey", storeys(0, SHELL, ROOF),
     storeys(0, SHELL, ROOF.replace("-1340", "0")), [(0, "shell", KEPT), (1, "roof_1", adjusted("resized"))],
     undecided=["roof roof_1"], says=["the written status of a roof"], tolerance="roof=50")

# Several storeys: the reporter's five, with 18 balconies cut from 2000 to 1200 mm.
BALCONIES = "\n".join(f"outdoor id=b{n} balcony at ({n * 3000},5000) size 2500x2000" for n in range(6))
case("11 eighteen balconies on three of five storeys", storeys(-1, SHELL, *[SHELL + "\n" + BALCONIES] * 3, SHELL),
     storeys(-1, SHELL, *[SHELL + "\n" + BALCONIES.replace("x2000", "x1200")] * 3, SHELL),
     [(n, "shell", KEPT) for n in (-1, 0, 1, 2, 3)]
     + [(n, f"b{k}", adjusted("resized")) for n in (0, 1, 2) for k in range(6)],
     undecided=[f"outdoor b{k}" for k in range(6)] * 3, tolerance="outdoor=60")
case("12 a storey only the planned drawing has", storeys(0, SHELL), storeys(0, SHELL, SHELL + "\n" + ROOF),
     [(0, "shell", KEPT)], says=["no storey of this number in the other plan"])

# Roofs: raised a little, rebuilt steeper, taken down, and gone in both plans.
RAISED = "existing adjusted", dict(change="changed")
case("13 a roof is raised 24 mm", storeys(0, SHELL, ROOF + " eaves 3000\n" + WINDOW),
     storeys(0, SHELL, ROOF + " eaves 3024\n" + WINDOW),
     [(0, "shell", KEPT), (1, "roof_1", RAISED), (1, "rw", KEPT)], tolerance="roof=50")
case("14 a roof is rebuilt at 35 degrees", storeys(0, SHELL, ROOF), storeys(0, SHELL, ROOF.replace("26", "35")),
     [(0, "shell", KEPT), (1, "roof_1", GONE), (1, "roof_1", NEW)], tolerance="roof=50")
case("15 a roof is marked demolish", plan(SHELL, ROOF, P), plan(SHELL, ROOF + " status demolish", P),
     [(None, "shell", KEPT), (None, "p", KEPT), (None, "roof_1", GONE)])
case("16 a roof marked demolish in both plans is never existing", storeys(0, SHELL, ROOF + " status demolish"),
     storeys(0, SHELL, ROOF + " status demolish"), [(0, "shell", KEPT)], says=["roof.demolished"])
case("17 a roof window moves and another one is new", plan(SHELL, ROOF, WINDOW), plan(
    SHELL, ROOF, WINDOW.replace("2000", "2030"), "roof_window id=rw2 at (6000,1000) width 780 length 1180 status existing"),
     [(None, "shell", KEPT), (None, "roof_1", KEPT), (None, "rw", moved(30)), (None, "rw2", NEW)],
     contradictions=[("rw2", "existing", NEW)], tolerance="roof_window=50")

# Written statuses that contradict the comparison.
case("18 a new partition is marked existing", plan(SHELL), plan(SHELL, P.replace(" {", " status existing {")),
     [(None, "shell", KEPT), (None, "p", NEW)], contradictions=[("p", "existing", NEW)])
case("19 a partition marked demolish never stood", plan(SHELL), plan(SHELL, P.replace(" {", " status demolish {")),
     [(None, "shell", KEPT)], contradictions=[("p", "demolish", None)])
case("20 derived walls are marked new and stand", plan(ROOMS), plan(ROOMS + " status new"),
     [(None, EXTERIOR, KEPT), (None, 'the partition between "a" and "b"', KEPT)],
     contradictions=[(EXTERIOR, "new", KEPT), ('the partition between "a" and "b"', "new", KEPT)])
case("21 a demolished wall without an id finds its own, not its number",
     plan(SHELL, P.replace("id=p ", "")), plan(SHELL, "wall partition thickness 100 status new { (2000,0) (2000,5000) }",
                                              P.replace("id=p ", "").replace(" {", " status demolish {")),
     [(None, "shell", KEPT), (None, "partition_2", GONE), (None, "partition_2", NEW)])

# What cannot be decided is said, never read as existing.
case("22 the planned drawing does not parse", plan(SHELL), 'plan "Case" { wall', [], says=["the after plan", "E_PARSE"],
     code=2)
case("23 the as-built plan does not parse", "room", plan(SHELL), [], says=["the before plan", "E_PARSE"], code=2)
case("24 no tolerance for the kind", plan(SHELL, P), plan(SHELL, P.replace("4000,", "4024,")),
     [(None, "shell", KEPT)], undecided=["wall p"], says=["--tolerance wall=<mm>"], tolerance="door=60")
case("25 a wall is longer and stands on another line", plan(SHELL, P),
     plan(SHELL, "wall id=p partition thickness 100 { (6000,0) (6000,3000) }"), [(None, "shell", KEPT)],
     undecided=["wall p"], says=["2000 mm off its old line"])

# At the tolerance and past it, drawn from the other end, thicker, and through a component placed twice.
case("26 a move of exactly the tolerance", plan(SHELL, P), plan(SHELL, P.replace("4000,", "4060,")),
     [(None, "shell", KEPT), (None, "p", moved(60))])
case("27 a move one millimetre past it", plan(SHELL, P), plan(SHELL, P.replace("4000,", "4061,")),
     [(None, "shell", KEPT), (None, "p", GONE), (None, "p", NEW)])
case("28 a wall gets thicker", plan(SHELL, P), plan(SHELL, P.replace("100", "150")),
     [(None, "shell", KEPT), (None, "p", adjusted("rethickened"))])
BAY = "component bay() { wall id=w partition thickness 100 { (0,0) (0,2000) } }\n"
case("29 one of two placed components moves", plan(SHELL, BAY, "place bay() as l at (2000,0)", "place bay() as r at (6000,0)"),
     plan(SHELL, BAY, "place bay() as l at (2000,0)", "place bay() as r at (6000,40)"),
     [(None, "shell", KEPT), (None, "l.w", KEPT), (None, "r.w", moved(0, 40))])
FLAT = """component flat() {
    room id=a at (0,0) size 3000x3000
    room id=b at (3000,0) size 3000x3000
    walls from rooms exterior 200 partition 100
  }"""
X, Y = "place flat() as x at (0,0)", "place flat() as y at (9000,0)"
case("31 the walls of two placed flats share a name, and one flat moves", plan(FLAT, X, Y),
     plan(FLAT, X, Y.replace("9000", "9030")),
     [(None, EXTERIOR, KEPT), (None, 'the partition between "x.a" and "x.b"', KEPT),
      (None, 'the partition between "y.a" and "y.b"', moved(30))], undecided=[f"wall {EXTERIOR}"])
case("32 a wall is drawn from its other end, and the shell with a point more", plan(SHELL, P),
     plan(SHELL.replace("(8000,0)", "(4000,0) (8000,0)"), P.replace("(4000,0) (4000,5000)", "(4024,5000) (4024,0)")),
     [(None, "shell", KEPT), (None, "p", moved(24))])
case("33 the lowest storeys have different numbers", storeys(0, SHELL, SHELL + "\n" + P), storeys(1, SHELL + "\n" + P),
     [(1, "shell", KEPT), (1, "p", KEPT)], says=['"level": 0'])
case("34 a roof is made longer and steeper", plan(SHELL, ROOF), plan(SHELL, ROOF.replace("5600", "6600").replace("26", "30")),
     [(None, "shell", KEPT), (None, "roof_1", GONE), (None, "roof_1", NEW)], tolerance="roof=50")
COURT = """room id=n at (0,0) size 9000x3000
  room id=s at (0,6000) size 9000x3000
  room id=w at (0,3000) size 3000x3000
  room id=e at (6000,3000) size 3000x3000
  outdoor id=yard paving at (3000,3000) size 3000x3000
  walls from rooms exterior 300 partition 100"""
PARTITIONS = [f'the partition between "{a}" and "{b}"' for a, b in ("nw", "ne", "sw", "se")]
case("35 a courtyard's wall is marked new with the rest", plan(COURT), plan(COURT + " status new"),
     [(None, name, KEPT) for name in (EXTERIOR, "the courtyard wall derived from the rooms", "yard", *PARTITIONS)],
     contradictions=[(name, "new", KEPT) for name in (EXTERIOR, *PARTITIONS)],
     says=["its written `status new` was not checked"])
DOOR = "door id=d on p at 50% width 900"
case("30 a door follows its wall, another part is widened, a column goes and one comes",
     plan(SHELL, P, DOOR, "column id=c1 at (1000,1000) size 200x200", "window id=w at (2000,0) width 1000 wall shell"),
     plan(SHELL, P.replace("4000,", "4024,"), DOOR, "column id=c2 at (6000,1000) size 200x200",
          "window id=w at (2000,0) width 1200 wall shell"),
     [(None, "shell", KEPT), (None, "p", moved(24)), (None, "d", moved(24)), (None, "w", adjusted("resized")),
      (None, "c1", GONE), (None, "c2", NEW)], undecided=["window w"],
     tolerance="wall=60 door=60 window=60 column=60")


def run(folder, before, after, tolerance):
    paths = [folder / "before.arch", folder / "after.arch"]
    for path, text in zip(paths, (before, after)):
        path.write_bytes(text.encode())
    flags = [word for given in tolerance.split() for word in ("--tolerance", given)]
    done = subprocess.run([sys.executable, str(SCRIPT), *map(str, paths), *flags], capture_output=True)
    require([p.read_bytes() for p in paths] == [before.encode(), after.encode()], "a plan was written to")
    return done.returncode, done.stdout.decode(), done.stderr.decode()


def verify(entry, folder):
    title, before, after, elements, contradictions, undecided, says, tolerance, code = entry
    folder.mkdir()
    status, out, err = run(folder, before, after, tolerance)
    require(status == code, f"{title}: exit {status}\n{err}")
    record = json.loads(out)

    def same(what, got, wanted):
        got, wanted = (sorted(json.dumps(x) for x in side) for side in (got, wanted))
        require(got == wanted, f"{title}: {what}\n  got    {got}\n  wanted {wanted}")

    same("elements", [(e["level"], e["name"], e["status"], e.get("adjusted")) for e in record["elements"]],
         [(level, name, *(state if isinstance(state, tuple) else (state, None))) for level, name, state in elements])
    same("contradictions", [(c["name"], c["declared"], c["derived"]) for c in record["contradictions"]], contradictions)
    same("undecided parts", [n["what"] for n in record["not_compared"] if "detail" in n], undecided)
    require(record["not_compared"], f"{title}: a record that claims to have compared everything")
    text = json.dumps(record["not_compared"])
    for words in says:
        require(words in text, f"{title}: {words!r} is not in {text}")
    require("add up" not in text, f"{title}: parts lost between the plans")
    require(all(e["evidence"] for e in record["elements"]), f"{title}: a status without evidence")


def check():
    with tempfile.TemporaryDirectory() as name, ThreadPoolExecutor(4) as pool:
        folder = Path(name)
        jobs = [pool.submit(verify, entry, folder / str(n)) for n, entry in enumerate(CASES)]
        for job in jobs:
            job.result()
        for given, reason in [("wall=9", "10 or more"), ("walls=60", "is not one of"), ("wall=nan", "10 or more"),
                              ("wall=60 wall=70", "a kind twice")]:
            (folder / given).mkdir()
            status, out, err = run(folder / given, plan(SHELL), plan(SHELL), given)
            require(status == 1 and not out and reason in err, f"--tolerance {given}: exit {status} {err}")
    print(f"Derived {len(CASES)} pairs of plans as written by hand. Refused four bad tolerances.")


if __name__ == "__main__":
    check()
