"""The geometry derive_status.py needs: is one outline drawn on another, segment by segment, never by its vertices."""
import math
from bisect import bisect_left, bisect_right

# Two lines this close to parallel, and near each other, are one line.
PARALLEL = math.sin(math.radians(2))
# A 10 mm survey difference over a 200 mm wall is 5% of its length. Keep this bound
# on direction even for the shortest pieces and the largest translation tolerance.
MAX_SURVEY_SINE = 1 / 20


def arc(a, b, how):
    """A curved edge as chords, 1 mm off the curve at most. Angles grow clockwise on the sheet, as y runs down."""
    turn = 1 if how.get("dir") == "cw" else -1
    chord = math.dist(a, b)
    r = max(how["radius"], chord / 2)
    sweep = 2 * math.asin(min(1, chord / 2 / r))
    if how.get("major"):
        sweep = 2 * math.pi - sweep
    # The centre is off the middle of the chord, on the side that this turn and this length leave.
    off = r * math.cos(sweep / 2) * turn / chord
    cx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * off
    cy = (a[1] + b[1]) / 2 + (b[0] - a[0]) * off
    start = math.atan2(a[1] - cy, a[0] - cx)
    step = min(math.radians(2), 2 * math.acos(max(-1, 1 - 1 / r)))
    n = math.ceil(sweep / step)
    points = [(cx + r * math.cos(start + turn * sweep * k / n), cy + r * math.sin(start + turn * sweep * k / n))
              for k in range(1, n)]
    return [a, *points, b]


def segments(shape):
    """The outline of a wall, a footprint or a box as straight pieces; None for a part drawn as a point."""
    if "points" in shape:
        found = []
        points = shape["points"]
        for p, q in zip(points, points[1:] + (points[:1] if shape.get("closed", True) else [])):
            a, b = (p["x"], p["y"]), (q["x"], q["y"])
            line = arc(a, b, q["arc"]) if "arc" in q and a != b else [a, b]
            found += zip(line, line[1:])
    elif "footprint" in shape:
        rings = [[(p["x"], p["y"]) for p in ring] for ring in shape["footprint"]]
        found = [pair for ring in rings for pair in zip(ring, ring[1:] + ring[:1])]
    elif "height" in shape and "width" in shape:
        x, y, w, h = (shape[k] for k in ("x", "y", "width", "height"))
        ring = [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
        found = list(zip(ring, ring[1:] + ring[:1]))
    else:
        return None
    return [(a, b) for a, b in found if a != b]


def moved(line, dx, dy):
    return [((a[0] + dx, a[1] + dy), (b[0] + dx, b[1] + dy)) for a, b in line]


class Lines:
    """Segments, each with the name of its part, found by where they lie across the page."""

    def __init__(self, named):
        named = list(named)
        lows = [[min(a[k], b[k]) for _, (a, b) in named] for k in (0, 1)]
        self.reach = [max((abs(a[k] - b[k]) for _, (a, b) in named), default=0) for k in (0, 1)]
        # Along the axis on which a segment is short beside the whole: the fewer candidates.
        self.k = min((0, 1), key=lambda k: self.reach[k] / ((max(lows[k]) - min(lows[k]) + 1) if named else 1))
        order = sorted(range(len(named)), key=lambda i: lows[self.k][i])
        self.named = [named[i] for i in order]
        self.lows = [lows[self.k][i] for i in order]

    def near(self, a, b, r):
        low, high = sorted((a[self.k], b[self.k]))
        first = bisect_left(self.lows, low - r - self.reach[self.k])
        j = 1 - self.k
        low, high, last = min(a[j], b[j]) - r, max(a[j], b[j]) + r, bisect_right(self.lows, high + r)
        for name, (c, d) in self.named[first:last]:
            if (c[j] >= low or d[j] >= low) and (c[j] <= high or d[j] <= high):
                yield name, c, d


def beside(a, b, c, d, r):
    """The part of a to b, as mm from a, that lies square to the segment c to d and within r of its line."""
    length, other = math.dist(a, b), math.dist(c, d)
    ux, uy, vx, vy = (b[0] - a[0]) / length, (b[1] - a[1]) / length, (d[0] - c[0]) / other, (d[1] - c[1]) / other
    along, across = ux * vx + uy * vy, ux * vy - uy * vx
    low, high = 0, length
    # At t the point stands `s + along * t` along c to d, and `h - across * t` off it.
    s, h = (a[0] - c[0]) * vx + (a[1] - c[1]) * vy, (a[1] - c[1]) * vx - (a[0] - c[0]) * vy
    for start, slope, least, most in ((s, along, 0, other), (h, -across, -r, r)):
        if abs(slope) < 1e-12:
            if not least <= start <= most:
                return None
            continue
        ends = sorted(((least - start) / slope, (most - start) / slope))
        low, high = max(low, ends[0]), min(high, ends[1])
    return (low, high, abs(across)) if low <= high else None


def within(a, b, c, d, r):
    """The part of a to b within r of the segment c to d: one stretch, since what is near a segment is convex."""
    length = math.dist(a, b)
    ux, uy = (b[0] - a[0]) / length, (b[1] - a[1]) / length
    found = [beside(a, b, c, d, r)]
    for x, y in (c, d):
        t, off = (x - a[0]) * ux + (y - a[1]) * uy, (x - a[0]) * uy - (y - a[1]) * ux
        if abs(off) <= r:
            half = math.sqrt(r * r - off * off)
            if t + half >= 0 and t - half <= length:
                found.append((max(0, t - half), min(length, t + half)))
    found = [f for f in found if f]
    return (min(f[0] for f in found), max(f[1] for f in found)) if found else None


def covered(line, lines, r):
    """Whether every point of `line` is within r of `lines`."""
    for a, b in line:
        done, length = 0, math.dist(a, b)
        for low, high in sorted(filter(None, (within(a, b, c, d, r) for _, c, d in lines.near(a, b, r)))):
            if low > done + 1e-6:
                break
            done = max(done, high)
        if done < length - 1e-6:
            return False
    return True


def inside(point, ring):
    """Whether the point is in the area the segments close, by the crossings to its right."""
    x, y = point
    crossings = sum(1 for (ax, ay), (bx, by) in ring
                    if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay))
    return crossings % 2 == 1


def contains(outer, inner, r):
    """Whether the area of `inner` lies in the area of `outer`, but for a strip r wide."""
    def near(point, ring):
        return any(within(point, (point[0] + 1e-6, point[1]), c, d, r) for c, d in ring)

    return (all(inside(p, outer) or near(p, outer) for p, _ in inner)
            and not any(inside(p, inner) and not near(p, inner) for p, _ in outer))


def wall_line(wall):
    """Each piece with the length of the whole wall. A vertex or a chord cannot make a long wall short."""
    line = segments(wall)
    length = math.fsum(math.dist(a, b) for a, b in line)
    return length, line


def indexed_wall(name, wall):
    length, line = wall_line(wall)
    for piece in line:
        yield (name, length), piece


def shared(wall, lines, r, *, max_drift):
    """Name to the length, in mm, over which `wall` runs along that part, within r of it."""
    length, line = wall_line(wall)
    total = {}
    for a, b in line:
        runs = {}
        for (name, other), c, d in lines.near(a, b, r):
            run = beside(a, b, c, d, r)
            if not run:
                continue
            # r clips the shared run. A larger r must never turn a crossing into a match.
            # Beyond two degrees, bound the sideways drift over the whole shorter wall.
            sine = run[2]
            if sine <= PARALLEL or (sine <= MAX_SURVEY_SINE and sine * min(length, other) <= max_drift):
                runs.setdefault(name, []).append(run)
        for name, found in runs.items():
            done = 0
            for low, high, _ in sorted(found):
                total[name] = total.get(name, 0) + max(0, high - max(low, done))
                done = max(done, high)
    return total
