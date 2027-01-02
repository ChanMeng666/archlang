"""Check derive_status.py on every row of the design note's table, and on what the table leaves out.

Each expected list is written by hand from the two plans of its case: every part of the building, not a selection."""
import json
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.dont_write_bytecode = True
from reconcile import CLI, ROOT, require

SCRIPT = Path(__file__).with_name("derive_status.py")
CASES = []
# What the comparison says it does not read, of any storey it compared, and of roofs with one storey and with several.
WALL_WORDS = {"level.clear", "level.height", "level.slab", "wall.category", "wall.demolished", "wall.height",
              "wall.load_bearing", "wall.material", "wall.retaining", "wall.status", "wall.within_tolerance"}
ONE_STOREY = {"roof.demolished_one_side"}
STOREYS = {"roof.ceiling", "roof.demolished", "roof.edges", "roof.overhang", "roof.status", "roof.within_tolerance"}
ROOF_STATUS = "the written status of a roof"
STOREY = "every part of this storey"
SHELL = "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }"
P = "wall id=p partition thickness 100 { (4000,0) (4000,5000) }"
ROOMS = """room id=a at (0,0) size 4000x5000
  room id=b at (4000,0) size 4000x5000
  walls from rooms exterior 300 partition 100"""
ROOF = "roof polygon (-600,-1340) (8600,-1340) (8600,5600) (-600,5600) ridge x pitch 26"
WINDOW = "roof_window id=rw at (2000,1000) width 780 length 1180"
EXTERIOR = "the exterior wall derived from the rooms"
KEPT, NEW, GONE = "existing", "new", "demolish"


def wall(name, points, more=""):
    return f"wall id={name} partition thickness 100 {more} {{ {points} }}"


def moved(dx, dy=0):
    return KEPT, dict(dx=dx, dy=dy)


def adjusted(change, **more):
    return KEPT, dict(change=change, **more)


def plan(*body):
    return 'plan "Case" {\n  units mm\n  ' + "\n  ".join(body) + "\n}\n"


def storeys(first, *bodies):
    return plan(*(f'level {n} "L{n}" {{\n  {body}\n  }}' for n, body in enumerate(bodies, first)))


def case(title, before, after, elements, *, contradictions=(), undecided=(), says=(), tolerance="wall=60", code=0,
         fake=None):
    """`elements`: (level, name, status or (status, adjusted)). `undecided`: every entry of `not_compared` but the words
    above, as its `what` or (what, the names and lengths in `lies_on`). A storey's number stands first in a row of
    `undecided` or `contradictions` on a plan with levels. `says`: words of `not_compared`."""
    CASES.append((title, before, after, elements, contradictions, undecided, says, tolerance, code, fake))


# The table of docs/plans/product-roadmap/design/status-from-as-built.md, row by row.
case("1 a partition moves 24 mm", plan(SHELL, P), plan(SHELL, P.replace("4000,", "4024,")),
     [(None, "shell", KEPT), (None, "p", moved(24))])
case("2 a partition moves 8 mm", plan(SHELL, P), plan(SHELL, P.replace("4000,", "4008,")),
     [(None, "shell", KEPT), (None, "p", KEPT)])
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
     storeys(0, SHELL, ROOF.replace("-1340", "0")),
     [(0, "shell", KEPT), (1, "roof_1", adjusted("resized", ridge_mm=-326.78))],
     undecided=[ROOF_STATUS, (1, "roof roof_1")], tolerance="roof=50")

# Several storeys: the reporter's five, with 18 balconies cut from 2000 to 1200 mm.
BALCONIES = "\n".join(f"outdoor id=b{n} balcony at ({n * 3000},5000) size 2500x2000" for n in range(6))
case("11 eighteen balconies on three of five storeys", storeys(-1, SHELL, *[SHELL + "\n" + BALCONIES] * 3, SHELL),
     storeys(-1, SHELL, *[SHELL + "\n" + BALCONIES.replace("x2000", "x1200")] * 3, SHELL),
     [(n, "shell", KEPT) for n in (-1, 0, 1, 2, 3)]
     + [(n, f"b{k}", adjusted("resized")) for n in (0, 1, 2) for k in range(6)],
     undecided=[(n, f"outdoor b{k}") for n in (0, 1, 2) for k in range(6)], tolerance="outdoor=60")
case("12 a storey only the planned drawing has", storeys(0, SHELL), storeys(0, SHELL, SHELL + "\n" + ROOF),
     [(0, "shell", KEPT)], undecided=[(1, STOREY), ROOF_STATUS], says=["no storey of this number in the other plan"])

# Roofs: raised a little, rebuilt steeper, taken down, and gone in both plans.
case("13 a roof is raised 24 mm", storeys(0, SHELL, ROOF + " eaves 3000\n" + WINDOW),
     storeys(0, SHELL, ROOF + " eaves 3024\n" + WINDOW),
     [(0, "shell", KEPT), (1, "roof_1", adjusted("changed", eaves_mm=24, ridge_mm=24)), (1, "rw", KEPT)],
     undecided=[ROOF_STATUS], tolerance="roof=50")
case("14 a roof is rebuilt at 35 degrees", storeys(0, SHELL, ROOF), storeys(0, SHELL, ROOF.replace("26", "35")),
     [(0, "shell", KEPT), (1, "roof_1", GONE), (1, "roof_1", NEW)], undecided=[ROOF_STATUS], tolerance="roof=50")
case("15 a roof is marked demolish", plan(SHELL, ROOF, P), plan(SHELL, ROOF + " status demolish", P),
     [(None, "shell", KEPT), (None, "p", KEPT), (None, "roof_1", GONE)], undecided=[ROOF_STATUS])
case("16 a roof marked demolish in both plans is never existing", storeys(0, SHELL, ROOF + " status demolish"),
     storeys(0, SHELL, ROOF + " status demolish"), [(0, "shell", KEPT)])
case("17 a roof window moves and another one is new", plan(SHELL, ROOF, WINDOW), plan(
    SHELL, ROOF, WINDOW.replace("2000", "2030"),
     "roof_window id=rw2 at (6000,1000) width 780 length 1180 status existing"),
     [(None, "shell", KEPT), (None, "roof_1", KEPT), (None, "rw", moved(30)), (None, "rw2", NEW)],
     undecided=[ROOF_STATUS],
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
     plan(SHELL, P.replace("id=p ", "")),
     plan(SHELL, "wall partition thickness 100 status new { (2000,0) (2000,5000) }",
                                              P.replace("id=p ", "").replace(" {", " status demolish {")),
     [(None, "shell", KEPT), (None, "partition_2", GONE), (None, "partition_2", NEW)])

# What cannot be decided is said, never read as existing.
case("22 the planned drawing does not parse",
     plan(SHELL), 'plan "Case" { wall', [], undecided=["the whole building"], says=["the after plan", "E_PARSE"],
     code=2)
case("23 the as-built plan does not parse", "room",
     plan(SHELL), [], undecided=["the whole building"], says=["the before plan", "E_PARSE"], code=2)
case("24 no tolerance for the kind", plan(SHELL, P), plan(SHELL, P.replace("4000,", "4024,")),
     [(None, "shell", KEPT)], undecided=["wall p"], says=["--tolerance wall=<mm>"], tolerance="door=60")
case("25 a wall is longer and stands on another line", plan(SHELL, P),
     plan(SHELL, "wall id=p partition thickness 100 { (6000,0) (6000,3000) }"), [(None, "shell", KEPT)],
     undecided=["wall p"], says=["more than 60 mm off where it stood"])

# At the tolerance and past it, drawn from the other end, thicker, and through a component placed twice.
case("26 a move of exactly the tolerance", plan(SHELL, P), plan(SHELL, P.replace("4000,", "4060,")),
     [(None, "shell", KEPT), (None, "p", moved(60))])
case("27 a move one millimetre past it", plan(SHELL, P), plan(SHELL, P.replace("4000,", "4061,")),
     [(None, "shell", KEPT), (None, "p", GONE), (None, "p", NEW)])
case("28 a wall gets thicker", plan(SHELL, P), plan(SHELL, P.replace("100", "150")),
     [(None, "shell", KEPT), (None, "p", adjusted("rethickened"))])
BAY = "component bay() { wall id=w partition thickness 100 { (0,0) (0,2000) } }\n"
case("29 one of two placed components moves",
     plan(SHELL, BAY, "place bay() as l at (2000,0)", "place bay() as r at (6000,0)"),
     plan(SHELL, BAY, "place bay() as l at (2000,0)", "place bay() as r at (6000,40)"),
     [(None, "shell", KEPT), (None, "l.w", KEPT), (None, "r.w", moved(0, 40))])
FLAT = """component flat() {
    room id=a at (0,0) size 3000x3000
    room id=b at (3000,0) size 3000x3000
    walls from rooms exterior 200 partition 100
  }"""
X, Y = "place flat() as x at (0,0)", "place flat() as y at (9000,0)"
case("30 the exterior walls of two placed flats are told apart, and one flat moves", plan(FLAT, X, Y),
     plan(FLAT, X, Y.replace("9000", "9030")),
     [(None, f"{EXTERIOR} in x", KEPT), (None, f"{EXTERIOR} in y", moved(30)),
      (None, 'the partition between "x.a" and "x.b"', KEPT), (None, 'the partition between "y.a" and "y.b"', moved(30))])
case("31 a wall is drawn from its other end, and the shell with a point more", plan(SHELL, P),
     plan(SHELL.replace("(8000,0)", "(4000,0) (8000,0)"), P.replace("(4000,0) (4000,5000)", "(4024,5000) (4024,0)")),
     [(None, "shell", KEPT), (None, "p", moved(24))])
case("32 the lowest storeys have different numbers", storeys(0, SHELL, SHELL + "\n" + P), storeys(1, SHELL + "\n" + P),
     [(1, "shell", KEPT), (1, "p", KEPT)], undecided=[(0, STOREY)])
case("33 a roof is made longer and steeper",
     plan(SHELL, ROOF), plan(SHELL, ROOF.replace("5600", "6600").replace("26", "30")),
     [(None, "shell", KEPT), (None, "roof_1", GONE), (None, "roof_1", NEW)],
     undecided=[ROOF_STATUS], tolerance="roof=50")
COURT = """room id=n at (0,0) size 9000x3000
  room id=s at (0,6000) size 9000x3000
  room id=w at (0,3000) size 3000x3000
  room id=e at (6000,3000) size 3000x3000
  outdoor id=yard paving at (3000,3000) size 3000x3000
  walls from rooms exterior 300 partition 100"""
PARTITIONS = [f'the partition between "{a}" and "{b}"' for a, b in ("nw", "ne", "sw", "se")]
case("34 a courtyard's wall is marked new with the rest", plan(COURT), plan(COURT + " status new"),
     [(None, name, KEPT) for name in (EXTERIOR, "the courtyard wall derived from the rooms", "yard", *PARTITIONS)],
     contradictions=[(name, "new", KEPT) for name in (EXTERIOR, "the courtyard wall derived from the rooms", *PARTITIONS)])
DOOR = "door id=d on p at 50% width 900"
case("35 a door follows its wall, another part is widened, a column goes and one comes",
     plan(SHELL, P, DOOR, "column id=c1 at (1000,1000) size 200x200", "window id=w at (2000,0) width 1000 wall shell"),
     plan(SHELL, P.replace("4000,", "4024,"), DOOR, "column id=c2 at (6000,1000) size 200x200",
          "window id=w at (2000,0) width 1200 wall shell"),
     [(None, "shell", KEPT), (None, "p", moved(24)), (None, "d", moved(24)), (None, "w", adjusted("resized")),
      (None, "c1", GONE), (None, "c2", NEW)], undecided=["window w"],
     tolerance="wall=60 door=60 window=60 column=60")


# A line is its segments. The same vertices joined otherwise, a ring that is opened and an arc are other lines.
Q = P.replace("id=p", "id=q").replace("4000,", "6000,")


case("36 the same four points joined another way", plan(SHELL, wall("p", "(1000,0) (3000,0) (3000,2000) (1000,2000)")),
     plan(SHELL, wall("p", "(3000,0) (1000,0) (1000,2000) (3000,2000)")), [(None, "shell", KEPT)], undecided=["wall p"])
case("37 the last side of the shell comes out", plan(SHELL), plan(SHELL.replace(" close", "")),
     [(None, "shell", adjusted("resized"))], undecided=["wall shell"], says=["comes out or is added"])
ARC = "(0,0) arc (4000,0) radius 2500 cw"
case("38 a straight wall becomes an arc", plan(wall("p", "(0,0) (4000,0)")), plan(wall("p", ARC)), [],
     undecided=["wall p"])
case("39 an arc bends the other way, one moves, and one is drawn from its other end",
     plan(*(wall(n, ARC.replace(",0)", f",{y})")) for n, y in (("p", 0), ("q", 5000), ("r", 9000)))),
     plan(wall("p", ARC.replace(" cw", " ccw")), wall("q", ARC.replace(",0)", ",5024)")),
          wall("r", "(4000,9000) arc (0,9000) radius 2500 ccw")),
     [(None, "q", moved(0, 24)), (None, "r", KEPT)], undecided=["wall p"])

# A wall that stands is never said to be new or to come out because its name changed.
case("40 a wall gets another id on its line", plan(SHELL, P), plan(SHELL, P.replace("id=p", "id=z")),
     [(None, "shell", KEPT)], undecided=[("wall p", {"z": 5000}), ("wall z", {"p": 5000})])
case("41 two walls swap their ids", plan(SHELL, P, Q),
     plan(SHELL, P.replace("4000,", "6000,"), Q.replace("6000,", "4000,")), [(None, "shell", KEPT)],
     undecided=[("wall p", {"q": 5000}), ("wall p", {"q": 5000}), ("wall q", {"p": 5000}), ("wall q", {"p": 5000})])
case("42 a wall is split in two", plan(SHELL, P),
     plan(SHELL, wall("p1", "(4000,0) (4000,2000)"), wall("p2", "(4000,2000) (4000,5000)")), [(None, "shell", KEPT)],
     undecided=[("wall p", {"p2": 3000, "p1": 2000}), ("wall p1", {"p": 2000}), ("wall p2", {"p": 3000})])
A_B, A_C, B_C = (f'the partition between "{a}" and "{b}"' for a, b in ("ab", "ac", "bc"))
case("43 the room beside a derived wall is split", plan(ROOMS),
     plan(ROOMS.replace("(4000,0) size 4000x5000", "(4000,0) size 4000x2000"),
          "room id=c at (4000,2000) size 4000x3000"),
     [(None, EXTERIOR, KEPT), (None, A_B, adjusted("resized")), (None, B_C, NEW)],
     undecided=[f"wall {A_B}", (f"wall {A_C}", {A_B: 3000})])
case("44 a longer new wall runs partly along an old one", plan(SHELL, wall("p", "(4000,0) (4000,2000)")),
     plan(SHELL, wall("z", "(4000,1500) (4000,5000)")), [(None, "shell", KEPT)],
     undecided=[("wall p", {"z": 500}), ("wall z", {"p": 500})])
case("45 one new wall crosses an old one, and one goes on from its end", plan(SHELL, wall("p", "(4000,0) (4000,2000)")),
     plan(SHELL, wall("p", "(4000,0) (4000,2000)"), wall("y", "(0,1500) (8000,1500)"),
     wall("z", "(4000,2000) (4000,5000)")),
     [(None, "shell", KEPT), (None, "p", KEPT), (None, "y", NEW), (None, "z", NEW)])
case("46 a wall of two pieces, one marked demolish", plan(SHELL, P),
     plan(SHELL, wall("p", "(4000,0) (4000,2000)"), wall("x", "(4000,2000) (4000,5000)", "status demolish")),
     [(None, "shell", KEPT), (None, "p", adjusted("resized"))], undecided=["wall p", ("wall x", {"p": 3000})])
case("47 a wall is marked demolish and one is built on its line", plan(SHELL, P),
     plan(SHELL, P.replace(" {", " status demolish {"), Q.replace("6000,", "4000,").replace(" {", " status new {")),
     [(None, "shell", KEPT)], undecided=[("wall p", {"q": 5000}), ("wall q", {"p": 5000})])
case("48 an arc is marked demolish on another line", plan(SHELL, wall("p", ARC)),
     plan(SHELL, wall("p", ARC.replace(",0)", ",3000)"), "status demolish")),
     [(None, "shell", KEPT), (None, "p", GONE)], undecided=["wall p"], says=["on another line"])
COLUMN = "column id=c at (1000,1000) size 200x200"
case("49 a column gets another id in its place", plan(SHELL, COLUMN), plan(SHELL, COLUMN.replace("id=c", "id=k")),
     [(None, "shell", KEPT)], undecided=[("column c", {"k": None}), ("column k", {"c": None})])
case("50 a column moves 3 mm under a tolerance of 2 mm",
     plan(SHELL, COLUMN), plan(SHELL, COLUMN.replace("(1000", "(1003")),
     [(None, "shell", KEPT), (None, "c", GONE), (None, "c", NEW)], tolerance="column=2")

# A comparison that ran out of its budget. No small plan does that, so a stand-in CLI edits the real answer.
OUT = "{ status: 'not_compared', reason: 'budget', before: [], after: [] }"
case("51 the upper storeys ran out of the budget", storeys(0, SHELL, SHELL), storeys(0, SHELL, SHELL + "\n" + P),
     [(0, "shell", KEPT)], undecided=[(1, STOREY), (1, STOREY)], says=["ran out of its budget"],
     fake=f"if (d.coverage) {{ d.coverage.other_storeys = {OUT}; delete d.other_storeys; }}")
case("52 the roofs ran out of the budget", plan(SHELL, ROOF), plan(SHELL, ROOF), [(None, "shell", KEPT)],
     undecided=["roofs and roof windows", ROOF_STATUS], says=["ran out of its budget"],
     fake=f"if (d.coverage && !input) {{ d.coverage.roofs = {OUT}; d.roofs_omitted = 'budget'; }}")

# An area is a piece of another by what it covers, and a name on its own line at the margins.
DECK = "outdoor id=o deck at (0,6000) size 3000x2000"
case("53 a deck is cut on two sides, one grows, and one is laid across its old place",
     plan(SHELL, DECK, DECK.replace("id=o", "id=g").replace("(0,", "(9000,"),
     DECK.replace("id=o", "id=x").replace("6000", "9000")),
     plan(SHELL, DECK.replace("3000x2000", "2500x1500"),
     DECK.replace("id=o", "id=g").replace("(0,", "(9000,").replace("3000x2000", "3500x2500"),
          DECK.replace("id=o", "id=x").replace("6000", "9000").replace("3000x2000", "2000x3000")),
     [(None, "shell", KEPT), (None, "o", adjusted("resized")), (None, "g", adjusted("resized"))],
     undecided=["outdoor o", "outdoor g", "outdoor x"], tolerance="outdoor=60")
case("54 a wall gets another id and moves within the tolerance", plan(SHELL, P),
     plan(SHELL, wall("z", "(4024,0) (4024,5000)")), [(None, "shell", KEPT)],
     undecided=[("wall p", {"z": 5000}), ("wall z", {"p": 5000})])
case("55 the shell is drawn back to its first point and no longer closed", plan(SHELL),
     plan(SHELL.replace("(0,5000) close", "(0,5000) (0,0)")), [(None, "shell", adjusted("resized"))],
     undecided=["wall shell"])
STACK = [wall(f"s{n}", f"(4000,0) (4000,{n * 100})") for n in range(10, 22)]
case("56 an entry names eight of the walls on its line, the longest first", plan(SHELL, *STACK),
     plan(SHELL, *STACK, wall("z", "(4000,0) (4000,5000)")),
     [(None, "shell", KEPT), *((None, f"s{n}", KEPT) for n in range(10, 22))],
     undecided=[("wall z", {f"s{n}": n * 100 for n in range(21, 13, -1)})], says=['"more": 4'])
case("57 a wall is made longer", plan(SHELL, P.replace("5000)", "2500)")), plan(SHELL, P),
     [(None, "shell", KEPT), (None, "p", adjusted("resized"))], undecided=["wall p"], says=["comes out or is added"])

# `open between` leaves a boundary along which nothing is built. Its wall is still in every list the comparison reads.
OPEN = ROOMS + " { open between a and b }"
MERGED = "room id=a at (0,0) size 8000x5000\n  walls from rooms exterior 300 partition 100"
HOLE = "opening between a and b"
case("58 a derived wall comes out by `open between`", plan(ROOMS), plan(OPEN),
     [(None, EXTERIOR, KEPT), (None, HOLE, NEW)], undecided=[f"wall {A_B}"], says=["in the planned drawing: no wall"])
case("59 a derived wall is built where the clause stood", plan(OPEN), plan(ROOMS),
     [(None, EXTERIOR, KEPT), (None, HOLE, GONE)], undecided=[f"wall {A_B}"], says=["in the as-built plan: no wall"])
case("60 the clause stands in both plans", plan(OPEN), plan(OPEN), [(None, EXTERIOR, KEPT), (None, HOLE, KEPT)])
case("61 two rooms that were open to each other become one", plan(OPEN), plan(MERGED), [(None, EXTERIOR, KEPT)],
     undecided=[f"wall {A_B}", f"opening {HOLE}"])
case("62 one room becomes two that are open to each other, the clause in the other order", plan(MERGED),
     plan(OPEN.replace("a and b", "b and a")), [(None, EXTERIOR, KEPT)],
     undecided=[f"wall {A_B}", f"opening {HOLE}"])
case("63 the same with an id on the clause", plan(MERGED), plan(OPEN.replace("open ", "open id=o ")),
     [(None, EXTERIOR, KEPT)], undecided=[f"wall {A_B}", "opening o"])
case("64 the clause leaves a piece of the wall on each side", plan(ROOMS),
     plan(OPEN.replace("and b", "and b width 1200")),
     [(None, EXTERIOR, KEPT), (None, A_B, KEPT), (None, HOLE, NEW)])
case("65 the wall is built on the upper storey, and its room renamed", storeys(0, SHELL, OPEN),
     storeys(0, SHELL, ROOMS.replace("id=b", "id=c")),
     [(0, "shell", KEPT), (1, EXTERIOR, KEPT), (1, HOLE, GONE)], undecided=[(1, f"wall {A_C}")])
case("66 the boundary moves with its rooms", plan(OPEN),
     plan(OPEN.replace("size 4000x5000", "size 4500x5000", 1).replace("(4000,0) size 4000", "(4500,0) size 3500")),
     [(None, EXTERIOR, KEPT)], undecided=[f"wall {A_B}", f"opening {HOLE}"])
case("67 an open boundary is marked new with the other walls", plan(OPEN),
     plan(OPEN.replace("partition 100", "partition 100 status new")), [(None, EXTERIOR, KEPT), (None, HOLE, KEPT)],
     contradictions=[(EXTERIOR, "new", KEPT)])
case("68 a wall is built along an open boundary's old line", plan(OPEN),
     plan(MERGED, wall("z", "(4000,0) (4000,5000)")),
     [(None, EXTERIOR, KEPT), (None, "z", NEW), (None, HOLE, GONE)], undecided=[f"wall {A_B}"])

case("69 a wall marked new stands on the upper storey", storeys(0, SHELL, SHELL + "\n" + P),
     storeys(0, SHELL, SHELL + "\n" + P.replace(" {", " status new {")),
     [(0, "shell", KEPT), (1, "shell", KEPT), (1, "p", KEPT)], contradictions=[(1, "p", "new", KEPT)])
LONG = wall("z", "(0,0) (12000,0)")
case("70 the exterior walls of two placed flats lie on one planned wall", plan(FLAT, X, Y), plan(LONG),
     [(None, 'the partition between "x.a" and "x.b"', GONE), (None, 'the partition between "y.a" and "y.b"', GONE)],
     undecided=[(f"wall {EXTERIOR} in x", {"z": 6000}), (f"wall {EXTERIOR} in y", {"z": 3000}),
                ("wall z", {f"{EXTERIOR} in x": 6000, f"{EXTERIOR} in y": 3000})])

# RM9.612: 10 mm over 200 mm is 2.86 degrees. The two directions both round to 200 mm.
# An extra vertex does not shorten either long wall. The last pair cross at right angles.
case("71 a small survey offset turns a short wall more than two degrees",
     plan(wall("p", "(0,0) (200,0)"), wall("u", "(0,1000) (0,1200)"),
          wall("a", "(0,2000) (200,2000)"), wall("c", "(0,3000) (200,3000) (2000,3000)"),
          wall("e", "(0,4000) (200,4000)")),
     plan(wall("q", "(200,10) (0,0)"), wall("v", "(0,1000) (-10,1200)"),
          wall("b", "(0,2000) (200,2011)"), wall("d", "(0,3000) (200,3010) (2000,3100)"),
          wall("f", "(100,3900) (100,4100)")),
     [(None, name, GONE) for name in ("a", "c", "e")] + [(None, name, NEW) for name in ("b", "d", "f")],
     undecided=[("wall p", {"q": 200}), ("wall q", {"p": 200}), ("wall u", {"v": 200}), ("wall v", {"u": 200})],
     tolerance="wall=10")

# At wall=60 the entire 94 mm stub is within the distance band, but it turns 32 degrees.
STUB = "(1000,0) (1080,50)"
case("72 the angled stub on a standing wall is new", plan(LONG), plan(LONG, wall("p", STUB)),
     [(None, "z", KEPT), (None, "p", NEW)], tolerance="wall=60")
case("73 a demolition mark on the angled stub has no as-built wall",
     plan(LONG), plan(LONG, wall("p", STUB, "status demolish")), [(None, "z", KEPT)],
     contradictions=[("p", GONE, None)], tolerance="wall=60")

# 4 mm over 80 fits the direction test, 5 does not. 11 over 240 fits the angle
# but exceeds the 10 mm drift limit. 60 mm of parallel translation still counts.
case("74 distance, direction and drift on short pieces along a long wall", plan(LONG),
     plan(LONG, wall("a", "(1000,0) (1080,4)"), wall("b", "(2000,0) (2080,5)"),
          wall("c", "(3000,0) (3240,11)"), wall("d", "(4000,60) (4200,60)"),
          wall("e", "(5000,61) (5200,61)"), wall("f", "(6000,0) (6200,10)", "status demolish")),
     [(None, "z", KEPT), (None, "b", NEW), (None, "c", NEW), (None, "e", NEW)],
     undecided=[("wall a", {"z": 80}), ("wall d", {"z": 200}), ("wall f", {"z": 200})],
     tolerance="wall=60")
case("75 a renamed short wall with survey drift keeps both possible matches at wall=60",
     plan(wall("p", "(0,0) (200,0)")), plan(wall("q", "(0,0) (200,10)")), [],
     undecided=[("wall p", {"q": 200}), ("wall q", {"p": 200})], tolerance="wall=60")

# A zone and a grid axis have rows in the comparison, and neither is a part of the building.
GRID = ["axes {{ x at 0, {} }}", "zone {} {{ room id=a at (0,0) size 4000x5000 }}"]
case("76 a zone is taken away and named anew, and an axis moves and another is added", plan(
     SHELL, GRID[0].format("4000"), GRID[1].format('west "West"'), 'zone east "East" { }'),
     plan(SHELL, GRID[0].format("3000, 4000"), GRID[1].format('west "North"')), [(None, "shell", KEPT)])


def stand_in(folder, edit):
    path = folder / "cli.mjs"
    path.write_text(f"""import {{ spawnSync }} from "node:child_process";
import {{ readFileSync }} from "node:fs";
const args = process.argv.slice(2);
const input = args.includes("-") && args[0] === "impact" ? readFileSync(0) : "";
const real = spawnSync(process.execPath, [{json.dumps(str(ROOT / CLI))}, ...args], {{ input, maxBuffer: 2 ** 26 }});
let d = JSON.parse(real.stdout);
{edit}
process.stdout.write(JSON.stringify(d));
""", encoding="utf8")
    return dict(os.environ, ARCHLANG_CLI=str(path))


def run(folder, before, after, tolerance, fake=None):
    paths = [folder / "before.arch", folder / "after.arch"]
    for path, text in zip(paths, (before, after)):
        path.write_bytes(text.encode())
    flags = [word for given in tolerance.split() for word in ("--tolerance", given)]
    done = subprocess.run([sys.executable, "-B", str(SCRIPT), *map(str, paths), *flags], capture_output=True,
                          env=stand_in(folder, fake) if fake else None)
    require([p.read_bytes() for p in paths] == [before.encode(), after.encode()], "a plan was written to")
    return done.returncode, done.stdout.decode(), done.stderr.decode()


def entry_of(entry):
    entry = entry if isinstance(entry, tuple) else (entry,)
    level, what, *lies_on = entry if not isinstance(entry[0], str) else (None, *entry)
    return level, what, *(lies_on or [{}])


def verify(entry, folder):
    title, before, after, elements, contradictions, undecided, says, tolerance, code, fake = entry
    folder.mkdir()
    status, out, err = run(folder, before, after, tolerance, fake)
    require(status == code, f"{title}: exit {status}\n{err}")
    record = json.loads(out)

    def same(what, got, wanted):
        got, wanted = (sorted(json.dumps(x) for x in side) for side in (got, wanted))
        require(got == wanted, f"{title}: {what}\n  got    {got}\n  wanted {wanted}")

    same("elements", [(e["level"], e["name"], e["status"], e.get("adjusted")) for e in record["elements"]],
         [(level, name, *(state if isinstance(state, tuple) else (state, None))) for level, name, state in elements])
    same("contradictions", [(c["level"], c["name"], c["declared"], c["derived"]) for c in record["contradictions"]],
         [c if len(c) == 4 else (None, *c) for c in contradictions])
    unread = {n["what"] for n in record["not_compared"] if "not_read" in n["reason"]}
    several = "level 1" in before + after
    roofs = set() if "roofs and" in str(undecided) else STOREYS if several else ONE_STOREY
    same("words not read", [*unread], [] if code else [*(WALL_WORDS | roofs)])
    same("entries left open",
         [(n.get("level"), n["what"], {on["name"]: on.get("shared_mm") for on in n.get("lies_on", [])})
          for n in record["not_compared"] if n["what"] not in unread],
         [entry_of(entry) for entry in undecided])
    text = json.dumps(record["not_compared"])
    for words in says:
        require(words in text, f"{title}: {words!r} is not in {text}")
    require("add up" not in text, f"{title}: parts lost between the plans")
    require(all(e["evidence"] for e in record["elements"]), f"{title}: a status without evidence")


def part_of(args):
    """`--part 2/4`: the second of four shares of the cases, for a runner with a time limit per command."""
    if not args:
        return 1, 1
    given = args[1].split("/") if len(args) == 2 and args[0] == "--part" else []
    require(len(given) == 2 and all(n.isdecimal() for n in given) and 1 <= int(given[0]) <= int(given[1]) <= len(CASES),
            "usage: check_status.py [--part <n>/<parts>]")
    return int(given[0]), int(given[1])


def check(part=1, parts=1):
    share = [*enumerate(CASES, 1)][part - 1::parts]
    with tempfile.TemporaryDirectory() as name, ThreadPoolExecutor(4) as pool:
        folder = Path(name)
        jobs = [(n, entry[0], pool.submit(verify, entry, folder / str(n))) for n, entry in share]
        for n, title, job in jobs:
            job.result()
            if parts > 1:
                print(f"case {n}: {title}")
        for n, (given, edit, reason) in enumerate([] if part > 1 else [
            ("wall=9", None, "10 or more"), ("walls=60", None, "is not one of"), ("wall=nan", None, "millimetres"),
            ("wall=60 wall=70", None, "a kind twice"), ("wall=60", "d = [];", "not of the shape"),
            ("wall=60", "d = {}; process.exit(3);", "wrote no JSON")]):
            place = folder / f"refused{n}"
            place.mkdir()
            status, out, err = run(place, plan(SHELL), plan(SHELL), given, edit)
            require(status == 1 and not out and reason in err and "Traceback" not in err,
                    f"--tolerance {given} {edit}: exit {status} {err}")
    of = f" of {len(CASES)}" if parts > 1 else ""
    refused = " Refused four tolerances and two broken answers." if part == 1 else ""
    print(f"Derived {len(share)}{of} pairs of plans as written by hand.{refused}")


if __name__ == "__main__":
    check(*part_of(sys.argv[1:]))
