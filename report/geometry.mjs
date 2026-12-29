// All geometry here comes from generated dimensions, independently of ArchLang.
// Rectangles and wall bands use [left, top, right, bottom] in mm.
export const sorted = (a) => [...new Set(a)].sort((x, y) => x - y);
const intervals = (a) => {
  const s = sorted(a);
  return s.slice(1).map((v, i) => [s[i], v]);
};
export const point = (v, line, t) => (v ? [line, t] : [t, line]);
export const band = ({ v, line, lo, hi, t }, cap = 0) => [
  ...point(v, line - t / 2, lo - cap),
  ...point(v, line + t / 2, hi + cap),
];
const contains = ([l, t, r, b], x, y) => l < x && x < r && t < y && y < b;

// Split the four sides of each box at every endpoint on the same line.
// The number of owners distinguishes shell from shared spans.
export function walls(rooms, exterior, partition, overrides) {
  const groups = new Map();
  for (const [id, [x, y, X, Y]] of Object.entries(rooms)) {
    for (const [v, line, lo, hi] of [
      [1, x, y, Y],
      [1, X, y, Y],
      [0, y, x, X],
      [0, Y, x, X],
    ]) {
      const key = v + "/" + line;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ v, line, lo, hi, id });
    }
  }
  const out = [];
  for (const edges of groups.values()) {
    const { v, line } = edges[0];
    for (const [lo, hi] of intervals(edges.flatMap((e) => [e.lo, e.hi]))) {
      const owners = edges.filter((e) => e.lo <= lo && e.hi >= hi).map((e) => e.id);
      if (!owners.length) continue;
      const key = owners.length === 1 ? "" : owners.join("");
      const last = out.at(-1);
      if (last && last.v === v && last.line === line && last.key === key && last.hi === lo) last.hi = hi;
      else out.push({ v, line, lo, hi, key, t: key ? (overrides[key] ?? partition) : exterior });
    }
  }
  return out;
}

// For these tilings all ends meet a wall. Square caps and the rectangular
// corners of a closed orthogonal ring have the same union here (ADR 0027).
export function net(box, edges) {
  const bands = edges.map((e) => band(e, e.t / 2));
  let area = 0;
  const slices = (k) => intervals([box, ...bands].flatMap((b) => [b[k], b[k + 2]]));
  const ys = slices(1);
  for (const [x, X] of slices(0))
    for (const [y, Y] of ys) {
      const cx = (x + X) / 2,
        cy = (y + Y) / 2;
      if (contains(box, cx, cy) && !bands.some((b) => contains(b, cx, cy))) area += (X - x) * (Y - y);
    }
  return area;
}

export function aperture(edges, host, pos, width) {
  const { line, v, lo, hi } = host;
  const face = (k) =>
    Math.max(0, ...edges.filter((w) => w.v !== v && w.line === k && w.lo <= line && w.hi >= line).map((w) => w.t / 2));
  const start = pos === "open" ? lo + face(lo) : lo;
  const end = pos === "open" ? hi - face(hi) : hi;
  const mid = typeof pos === "number" ? end - pos : (start + end) / 2;
  const w = width ?? end - start;
  return { v, line, lo: mid - w / 2, hi: mid + w / 2, t: host.t, xy: point(v, line, mid), w, whole: w === end - start };
}

// Recover the actual nonzero fill, separately from the invisible cut polygons.
// The generated wall paths are orthogonal M/L/Z subpaths. Probe between vertices.
export function drawing(svg) {
  const layer = (id) => svg.split('id="A-' + id + '"')[1]?.split("</g>")[0] ?? "";
  const numbers = (s) => s.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const rings = [...layer("WALL").matchAll(/<path d="([^"]+)" fill="url\(#poche\)"/g)].flatMap((m) =>
    m[1]
      .split("M")
      .slice(1)
      .map((sub) => {
        const a = numbers(sub);
        return a.flatMap((x, i) => (i % 2 ? [] : [[x, a[i + 1]]]));
      }),
  );
  const solid = (x, y) => {
    let n = 0;
    for (const ring of rings)
      for (let i = 0; i < ring.length; i++) {
        const [u, a] = ring[i],
          [, b] = ring[(i + 1) % ring.length];
        if (u > x && a > y !== b > y) n += a < b ? 1 : -1;
      }
    return n !== 0;
  };
  const boxes = (name, fill) =>
    [...layer(name).matchAll(/<polygon points="([^"]+)" fill="([^"]+)"\/>/g)]
      .filter((m) => m[2] === fill)
      .map((m) => {
        const a = numbers(m[1]),
          x = a.filter((_, i) => i % 2 === 0),
          y = a.filter((_, i) => i % 2);
        return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
      });
  return {
    solid,
    floors: boxes("FLOR", "#fbfaf7"),
    cuts: boxes("DOOR", "none"),
    glass: boxes("GLAZ", "#ffffff"),
    stamps: [...layer("ANNO-TEXT").matchAll(/>(\d+ × \d+ mm)</g)].map((m) => m[1]),
    desk: layer("FURN"),
  };
}
