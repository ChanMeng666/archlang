// All inputs are authored millimetres. No resolver, room rings or wall bands from ArchLang.
// Convex polygons are counterclockwise in Cartesian coordinates. Clip successively
// against the left half-plane of each directed edge (Sutherland-Hodgman).
const side = ([x, y], [u, v], [a, b]) => (u - x) * (b - y) - (v - y) * (a - x);

export function clip(subject, mask) {
  let p = subject;
  for (let i = 0; p.length && i < mask.length; i++) {
    const a = mask[i],
      b = mask[(i + 1) % mask.length];
    const out = [];
    let last = p.at(-1),
      h = side(a, b, last);
    for (const q of p) {
      const k = side(a, b, q);
      if (h < 0 !== k < 0) {
        const t = h / (h - k);
        out.push(last.map((x, j) => x + t * (q[j] - x)));
      }
      if (k >= 0) out.push(q);
      last = q;
      h = k;
    }
    p = out;
  }
  return p;
}

// Fan of triangles with a local origin. No products of world coordinates.
export function area(p) {
  let sum = 0;
  for (let i = 2; i < p.length; i++) sum += Math.abs(side(p[0], p[i - 1], p[i])) / 2;
  return sum;
}

export const rect = (x, y, w, h) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
export const vertices = (p) => p.map(([x, y]) => "(" + x + "," + y + ")").join(" ");

// Free-ended straight strip. Interior crossings don't extend the ends.
export function strip([x, y], [u, v], thickness) {
  const d = thickness / (2 * Math.hypot(u - x, v - y));
  const a = (y - v) * d,
    b = (u - x) * d;
  return [
    [x - a, y - b],
    [u - a, v - b],
    [u + a, v + b],
    [x + a, y + b],
  ];
}

// Inclusion-exclusion for up to two free strips and two convex rooms.
export function net(p, bands) {
  const cuts = bands.map((b) => clip(p, b));
  return area(p) - cuts.reduce((s, q) => s + area(q), 0) + (cuts.length === 2 ? area(clip(cuts[0], bands[1])) : 0);
}
export function pair(a, b, bands) {
  const shared = clip(a, b);
  return [area(a) + area(b) - area(shared), net(a, bands) + net(b, bands) - net(shared, bands)];
}

// Keep integer hundredths of m² until comparing. Positive exact ties go up.
// The mm² values in the random set fit comfortably in Number's integer range.
export const cents = (mm2) => Math.floor((mm2 + 5000) / 10000);
export const cell = (c) => (c / 100).toFixed(2);
