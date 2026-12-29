// The only inputs are the resolved objects, including the authored ring.
// Boxes are [left, top, right, bottom]. A shared edge is not a penetration.
export const box = ({ at, size }) => [at.x, at.y, at.x + size.w, at.y + size.h];
const span = (a, b, c, d) => Math.min(b, d) - Math.max(a, c);
export const overlap = (a, b) => span(a[0], a[2], b[0], b[2]) > 0 && span(a[1], a[3], b[1], b[3]) > 0;
const mid = (a, axis) => (a[axis] + a[axis + 2]) / 2;

// The door host is orthogonal, the leaf swings a quarter circle. Project
// onto the closed and open directions, intersect with the first quadrant,
// then measure the closest point to the pivot. All corpus doors are hinged.
export function leaf(d) {
  const { a, b } = d.host;
  const dx = Math.sign(b.x - a.x),
    dy = Math.sign(b.y - a.y);
  const h = d.hinge === "left" ? 1 : -1,
    s = d.swing === "in" ? 1 : -1;
  return {
    x: d.at.x - (h * dx * d.width) / 2,
    y: d.at.y - (h * dy * d.width) / 2,
    sx: h * dx - s * dy,
    sy: h * dy + s * dx,
    radius: d.width,
  };
}
function swing(d, b) {
  const { x, y, sx, sy, radius } = leaf(d);
  const interval = (a, c, p, s) => (s > 0 ? [a - p, c - p] : [p - c, p - a]);
  const [x0, x1] = interval(b[0], b[2], x, sx),
    [y0, y1] = interval(b[1], b[3], y, sy);
  // For a sector separated on one axis the closest point is on a radial segment.
  const gap =
    x1 < 0
      ? Math.hypot(x1, Math.max(0, -y1, y0 - radius))
      : y1 < 0
        ? Math.hypot(y1, Math.max(0, x0 - radius))
        : Math.hypot(Math.max(x0, 0), Math.max(y0, 0)) - radius;
  return gap < 0 ? "sweep" : gap < 150 ? "swingBuffer" : null;
}
function perimeter(room) {
  const [x, y, X, Y] = box(room);
  const ring = room.poly ?? [
    { x, y },
    { x: X, y },
    { x: X, y: Y },
    { x, y: Y },
  ];
  const bands = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return [Math.min(a.x, b.x) - 100, Math.min(a.y, b.y) - 100, Math.max(a.x, b.x) + 100, Math.max(a.y, b.y) + 100];
  });
  // If a rectangle crosses no band, testing its centre suffices for containment.
  const inside = (r) =>
    bands.reduce(
      (n, [l, t, h, b]) =>
        n + Number(h - l === 200 && l + 100 > mid(r, 0) && t + 100 <= mid(r, 1) && mid(r, 1) < b - 100),
      0,
    ) %
      2 ===
    1;
  return { bands, inside };
}
const back = (r, turn) =>
  turn === 0
    ? [r[0], r[1] - 1, r[2], r[1]]
    : turn === 90
      ? [r[2], r[1], r[2] + 1, r[3]]
      : turn === 180
        ? [r[0], r[3], r[2], r[3] + 1]
        : [r[0] - 1, r[1], r[0], r[3]];
function frontRay(f, target) {
  const b = box(f),
    t = box(target),
    axis = (f.rotate ?? 0) % 180 ? 0 : 1;
  const c = mid(b, 1 - axis);
  return (
    t[1 - axis] <= c &&
    c <= t[3 - axis] &&
    ([0, 270].includes(f.rotate ?? 0) ? b[axis + 2] <= t[axis] : b[axis] >= t[axis + 2])
  );
}

export function geometry(ir) {
  const of = (kind) => ir.elements.filter((e) => e.kind === kind);
  const [room] = of("room"),
    { bands, inside } = perimeter(room);
  const pieces = of("furniture"),
    doors = of("door");
  const flags = new Set();
  for (const [i, f] of pieces.entries()) {
    const b = box(f);
    if (!inside(b) || bands.some((a) => overlap(a, b))) flags.add("wall");
    if (pieces.slice(0, i).some((g) => overlap(box(g), b))) flags.add("overlap");
    for (const k of ["column", "stair"]) if (of(k).some((e) => overlap(box(e), b))) flags.add(k);
    if (f.category === "office_chair") {
      if (!pieces.some((t) => t.category === "desk" && frontRay(f, t))) flags.add("chair");
    } else if (f.category === "coffee_table") {
      if (!pieces.some((t) => t.category === "sofa" && frontRay(t, f))) flags.add("coffee");
    } else if (f.category !== "dining_table") {
      const strip = back(b, f.rotate ?? 0);
      if (!bands.some((a) => a[0] <= strip[0] && a[1] <= strip[1] && a[2] >= strip[2] && a[3] >= strip[3]))
        flags.add("back");
    }
    for (const w of of("window")) {
      const horizontal = w.host.a.y === w.host.b.y;
      const i = horizontal ? 0 : 1,
        j = 1 - i;
      const along = horizontal ? w.at.x : w.at.y,
        line = horizontal ? w.at.y : w.at.x;
      const covered = span(b[i], b[i + 2], along - w.width / 2, along + w.width / 2);
      if (covered <= 1 || Math.min(Math.abs(b[j] - line), Math.abs(b[j + 2] - line)) !== 100) continue;
      if (w.sill === 0 || ["wardrobe", "fridge", "stove"].includes(f.category)) flags.add("glass");
    }
    for (const d of doors) {
      const hit = swing(d, b);
      if (hit) flags.add(hit);
      const [u, v] = d.host.a.y === d.host.b.y ? [d.width / 2, 550] : [550, d.width / 2];
      if (overlap(b, [d.at.x - u, d.at.y - v, d.at.x + u, d.at.y + v])) flags.add("landing");
    }
  }
  // A witness for disconnection even of a point. In a rectangle a full
  // cross-section of solids between two door centres admits no detour.
  if (!room.poly && doors.length >= 2) {
    const boundary = box(room);
    for (const i of [0, 1]) {
      const j = 1 - i,
        coords = doors.map((d) => (i ? d.at.y : d.at.x));
      const cuts = [
        ...new Set([Math.min(...coords), Math.max(...coords), ...pieces.flatMap((f) => [box(f)[i], box(f)[i + 2]])]),
      ].sort((a, b) => a - b);
      for (let k = 1; k < cuts.length; k++) {
        const c = (cuts[k - 1] + cuts[k]) / 2;
        if (!(Math.min(...coords) < c && c < Math.max(...coords))) continue;
        const hit = pieces
          .map(box)
          .filter((b) => b[i] < c && c < b[i + 2])
          .sort((a, b) => a[j] - b[j]);
        let end = boundary[j] + 100;
        let gap = 0;
        for (const b of hit) {
          gap = Math.max(gap, b[j] - end);
          end = Math.max(end, b[j + 2]);
        }
        gap = Math.max(gap, boundary[j + 2] - 100 - end);
        if (!gap) flags.add("cut");
        // The two opposite, outward-opening doors in the narrow family.
        if (
          doors.length === 2 &&
          Math.max(...coords) - Math.min(...coords) === boundary[i + 2] - boundary[i] &&
          gap < 600
        )
          flags.add("under600");
      }
    }
  }
  return [...flags];
}
