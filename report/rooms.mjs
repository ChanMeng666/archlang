// Synthetic one-room plans. Lengths are in mm. No repository examples are read.
export const seed = 0x1818c0de;
const uses = [
  "bedroom",
  "living",
  "office",
  "dining",
  "wc",
  "bath",
  "kitchen",
  "living dining",
  "kitchen dining",
  "bedroom office",
  "kitchen living dining",
  "bedroom living",
  "kitchen office",
  "wc office",
  "living office",
  "kitchen bedroom dining living office",
  "hall",
  "circulation",
  "garage",
  "entry",
  "utility",
  "storage",
  "",
  "office storage",
  "bedroom",
  "office",
  "dining",
  "living",
  "wc",
  "kitchen",
  "bath",
  "dining office",
];
const kinds = ["rect", "L", "column", "stair", "narrow", "doors", "low"];
const sides = ["top", "right", "bottom", "left"];

export function* rooms() {
  let state = seed;
  const int = (min, max) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return min + Math.floor((state / 2 ** 32) * (max - min + 1));
  };
  for (const kind of kinds) {
    for (const [i, use] of uses.entries()) {
      let w = int(16, 55) * 100,
        h = int(16, 56) * 100;
      let notch, obstacle;
      const doors = [],
        windows = [];
      const door = (side, swing = int(0, 1) ? "into r" : "outward") =>
        doors.push({ side, swing, hinge: int(0, 1) ? "left" : "right", width: int(8, 10) * 100 });
      if (kind === "L") {
        w += 1200;
        h += 1200;
        notch = [int(13, w / 100 - 8) * 100, int(13, h / 100 - 8) * 100];
        door(0);
      } else if (kind === "column") {
        const x = int(2, w / 100 - 6) * 100,
          y = int(2, h / 100 - 6) * 100;
        obstacle = [x, y, int(2, 5) * 100, int(2, 5) * 100];
      } else if (kind === "stair") {
        w += 1600;
        h += 2000;
        obstacle = [int(1, 5) * 100, int(2, 5) * 100, 900, int(22, 29) * 100];
        door(1);
      } else if (kind === "narrow") {
        w = int(15, 22) * 100;
        h = int(53, 74) * 100;
        door(0, "outward");
        door(2, "outward");
      } else if (kind === "doors") {
        w += 1200;
        h += 1200;
        for (let side = 0, n = int(3, 4); side < n; side++) door(side);
      } else if (kind === "low") {
        for (const side of [0, 2, 3]) {
          windows.push({ side, sill: [0, 100, 400][int(0, 2)], width: (side === 3 ? h : w) - 600 });
        }
        door(1);
      } else if (i % 2) door(int(0, 3));
      yield { id: kind + i, kind, w, h, use, notch, doors, windows, obstacle, crlf: i % 3 === 1 };
    }
  }
}

// R is clockwise, M reflects x. Host rings run clockwise. Reflection reverses
// the sense of a hinge. A portrait up flight becomes a landscape down flight.
export function plan(p, variant = "I") {
  const { w, h, notch, obstacle } = p;
  const R = variant === "R",
    M = variant === "M";
  const xy = ([x, y]) => (R ? [h - y, x] : M ? [w - x, y] : [x, y]);
  const side = (i) => sides[R ? (i + 1) % 4 : M ? (4 - i) % 4 : i];
  let ring = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  if (notch) {
    const [x, y] = notch;
    ring.splice(2, 1, [w, y], [x, y], [x, h]);
  }
  ring = ring.map(xy);
  if (M) ring.reverse();
  const shape = notch
    ? "polygon " + ring.map((a) => "(" + a + ")").join(" ")
    : "at (0,0) size " + (R ? h + "x" + w : w + "x" + h);
  const lines = [
    'plan "P" { # α',
    "  room id=r " + shape + (p.use ? " uses " + p.use : "") + " # 保留",
    "  walls from rooms exterior 200 partition 100",
  ];
  if (obstacle) {
    const [x, y, a, b] = obstacle;
    const [u, v] = xy([x, y]),
      [s, t] = xy([x + a, y + b]);
    const box = " at (" + Math.min(u, s) + "," + Math.min(v, t) + ") size " + Math.abs(u - s) + "x" + Math.abs(v - t);
    lines.push(p.kind === "column" ? "  column" + box : "  stair" + box + (R ? " dir down" : " dir up"));
  }
  for (const d of p.doors) {
    const hinge = M ? (d.hinge === "left" ? "right" : "left") : d.hinge;
    lines.push("  door on r." + side(d.side) + " at center width " + d.width + " hinge " + hinge + " swing " + d.swing);
  }
  for (const a of p.windows) lines.push("  window on r." + side(a.side) + " width " + a.width + " sill " + a.sill);
  return [...lines, "  # Ω", "}", ""].join(p.crlf ? "\r\n" : "\n");
}
