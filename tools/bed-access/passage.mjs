// The host caps every list before expanding it. One threshold, one zone and one inset floor
// give at most 2 * (MAX_ITEMS + 3) coordinates per axis, independent of room size.
export const MAX_ITEMS = 32;

// Closed rectangles in plan axes. Touching a boundary uses exactly the available clearance.
// A decimal grid step can leave two versions of the same edge (e.g. 3100.2).
// Canonicalise derived coordinates before comparing them or inserting them into a Set.
export const mm = (n) => Math.round(n * 1e6) / 1e6;
export const box = (left, top, right, bottom) => ({
  left: mm(left),
  top: mm(top),
  right: mm(right),
  bottom: mm(bottom),
});
const inset = (b, d) => box(b.left + d, b.top + d, b.right - d, b.bottom - d);
export const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
export const contains = (a, b) => a.left <= b.left && a.top <= b.top && a.right >= b.right && a.bottom >= b.bottom;

// Centre the reported span on the opening. The first square lies just inside the room.
// Back its centre up by one wall thickness to include the entire reveal when seeding the walk.
// The leaf's fully open position is an obstacle, not the whole sector it moved through.
export function threshold(door, floor, spare, width) {
  const { x, y } = door.at;
  const { thickness } = door.host;
  const half = thickness / 2;
  const inside = inset(floor, width / 2);
  if (door.host.a.x === door.host.b.x) {
    const face = mm(x + half) === floor.left ? inside.left : mm(x - half) === floor.right ? inside.right : null;
    return face === null
      ? null
      : { start: box(face, y - spare / 2, face, y + spare / 2), dx: x < face ? -thickness : thickness, dy: 0 };
  }
  const face = mm(y + half) === floor.top ? inside.top : mm(y - half) === floor.bottom ? inside.bottom : null;
  return face === null
    ? null
    : { start: box(x - spare / 2, face, x + spare / 2, face), dx: 0, dy: y < face ? -thickness : thickness };
}

// Along the bed, the allowable centres lie between the two edge alignments.
// If the strip is wider, the square fits inside. If narrower, the square covers
// the strip. In the other direction it sits flush with the selected bed face.
export function bedside(bed, edge, { widthMm, depthMm, clearWidthMm }) {
  const vertical = edge === "left" || edge === "right";
  const sign = edge === "left" || edge === "top" ? -1 : 1;
  const mid = vertical ? (bed.top + bed.bottom) / 2 : (bed.left + bed.right) / 2;
  const face = bed[edge];
  const outer = face + sign * depthMm;
  const centre = face + (sign * clearWidthMm) / 2;
  function strip(lo, hi, half) {
    return vertical ? box(lo, mid - half, hi, mid + half) : box(mid - half, lo, mid + half, hi);
  }
  return {
    zone: strip(Math.min(face, outer), Math.max(face, outer), widthMm / 2),
    destination: strip(centre, centre, Math.abs(widthMm - clearWidthMm) / 2),
  };
}

// Connectivity of clear strips in ONE rectangular room, for ONE fixed width. The centre of a
// clear square must stay inside the inset floor and out of the interiors of expanded footprints.
// Between consecutive rectangle edges the set of blocked intervals is constant. A clear path can
// slide to those edges, including a gap of exactly the requested width. Test whole segments:
// two clear endpoints can stand on opposite faces of a solid.
export function connected(floor, { start, dx, dy }, destination, obstacles, width) {
  if (obstacles.length > MAX_ITEMS) throw new RangeError("Too many footprints");
  const half = width / 2;
  const inside = inset(floor, half);
  const blocks = obstacles.map((b) => inset(b, -half));
  const regions = [inside, start, destination, ...blocks];
  function axis(lo, hi) {
    const values = new Set();
    for (const b of regions) {
      if (b[lo] >= inside[lo] && b[lo] <= inside[hi]) values.add(b[lo]);
      if (b[hi] >= inside[lo] && b[hi] <= inside[hi]) values.add(b[hi]);
    }
    return [...values].sort((a, b) => a - b);
  }
  const xs = axis("left", "right");
  const ys = axis("top", "bottom");
  const seen = new Uint8Array(xs.length * ys.length);
  const queue = [];
  function visit(i, j, x, y) {
    if (i < 0 || i >= xs.length || j < 0 || j >= ys.length) return;
    const index = j * xs.length + i;
    if (seen[index]) return;
    const segment = box(Math.min(x, xs[i]), Math.min(y, ys[j]), Math.max(x, xs[i]), Math.max(y, ys[j]));
    if (blocks.some((b) => overlaps(segment, b))) return;
    seen[index] = 1;
    queue.push(index);
  }
  for (const [i, x] of xs.entries()) {
    for (const [j, y] of ys.entries()) {
      if (contains(start, box(x, y, x, y))) visit(i, j, x + dx, y + dy);
    }
  }
  for (const index of queue) {
    const i = index % xs.length;
    const j = Math.floor(index / xs.length);
    const x = xs[i];
    const y = ys[j];
    if (contains(destination, box(x, y, x, y))) return { x, y };
    visit(i - 1, j, x, y);
    visit(i + 1, j, x, y);
    visit(i, j - 1, x, y);
    visit(i, j + 1, x, y);
  }
  return null;
}
