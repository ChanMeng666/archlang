const point = ([x, y]) => `(${x},${y})`;
export const ring = ([x, y, w, h]) => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
const shapeNames = ["rect", "L", "U", "step", "pentagon"];
function geometry(name, v) {
  const w = 2000 + v * 100,
    h = 1400 + v * 50,
    a = 400 + v * 20,
    b = 400;
  const top = [0, 0, w, b],
    left = [0, b, a, h - b];
  if (name === "rect") return { points: ring([0, 0, w, h]), tiles: [[0, 0, w, h]] };
  if (name === "L")
    return {
      points: [
        [0, 0],
        [w, 0],
        [w, b],
        [a, b],
        [a, h],
        [0, h],
      ],
      tiles: [top, left],
    };
  if (name === "U")
    return {
      points: [
        [0, 0],
        [w, 0],
        [w, h],
        [w - a, h],
        [w - a, b],
        [a, b],
        [a, h],
        [0, h],
      ],
      tiles: [top, left, [w - a, b, a, h - b]],
    };
  const cut = [0.5, 1, 2, 5][v];
  if (name === "step")
    return {
      points: [
        [0, 0],
        [w, 0],
        [w, h - cut],
        [w - a, h - cut],
        [w - a, h],
        [0, h],
      ],
      tiles: [
        [0, 0, w, h - cut],
        [0, h - cut, w - a, cut],
      ],
    };
  // Columns are rectangular. Bracket a bevel on both sides, and check its real edge separately.
  const c = [1, 100, 200, 400][v];
  return {
    points: [
      [0, 0],
      [w, 0],
      [w, h - c],
      [w - c, h],
      [0, h],
    ],
    tiles: [
      [0, 0, w, h - c],
      [0, h - c, w - c, c],
    ],
    outer: [[0, 0, w, h]],
  };
}
const wall = "wall id=w exterior thickness 200 { (0,0) (6000,0) }";
const door = wall + "\ndoor on w at 3000 width 900";
const kitchen = "room id=k at (0,0) size 6000x5000 uses kitchen";
const cases = [
  ["free", ""],
  ["flush", wall, 1000, 100],
  ["wall", wall, 1000, 20],
  ["door", door, 2350, 200],
  ["swing", door, 2700, 550],
  ["rooms", "room id=k at (0,0) size 3000x4000\nroom id=h at (3000,0) size 3000x4000", 2100, 500],
  ["void", "void id=v at (1650,1500) size 400x350"],
  ["stair", "stair id=s at (1650,1500) size 400x700 dir up"],
  ["column", "column id=c at (1650,1500) size 400x350"],
  ["clear", "furniture stool id=f at (1750,2850) size 300x300 rotate 180 clear front 1800"],
  ["pair", "furniture bin id=f at (1660,1500) size 250x250"],
  ["walk", kitchen + "\n" + door, 2100, 900],
  ["window", wall + "\nwindow on w at 3000 width 1200 sill 0", 2000, 100],
  ["opening", "wall id=w interior thickness 100 { (0,0) (6000,0) }\nopening on w at 3000 width 2600", 1800, 100],
  ["storeys", door, 1900, 320],
  ["hob", "furniture hob id=f at (400,1000) size 600x600"],
];

export function* generate() {
  let index = 0;
  for (const shape of shapeNames)
    for (const [scene, other, x = 1000, y = 800] of cases)
      for (let v = 0; v < 4; v++)
        for (let turn = 0; turn < 8; turn++) {
          const { points, tiles, outer } = geometry(shape, v);
          const apply = ([x, y]) => {
            if (turn >= 4) x = -x;
            for (let i = 0; i < turn % 4; i++) [x, y] = [-y, x];
            return [x, y];
          };
          const base = points.map(apply);
          const tx = x - Math.min(...base.map((p) => p[0])),
            ty = y - Math.min(...base.map((p) => p[1]));
          const world = (p) => {
            const [x, y] = apply(p);
            return [x + tx, y + ty];
          };
          const kind = scene === "hob" || scene === "window" ? "counter" : v % 2 ? "island" : "custom";
          const inRoom = scene === "rooms" && !turn ? " in k" : "";
          const form = (boxes) => {
            const oriented = v % 2 ? points.toReversed() : points;
            const local = turn ? (p) => p : world;
            const body = boxes
              ? boxes
                  .map(
                    ([x, y, w, h], i) =>
                      `furniture ${kind === "island" ? "custom" : kind} id=t${i} at ${point(local([x, y]))} size ${w}x${h}${inRoom}`,
                  )
                  .join("\n")
              : `furniture ${kind} id=t polygon ${oriented.map(local).map(point).join(" ")}${inRoom}`;
            const frame = turn ? `component kit() {\n${body}\n}\n` : "";
            const feature = turn
              ? `place kit() as unit at ${point([tx, ty])} rotate ${90 * (turn % 4)}${turn >= 4 ? " mirror x" : ""}`
              : body;
            const page = feature + "\n" + other;
            const floors = scene === "storeys" ? `level 0 { ${kitchen} }\nlevel 1 {\n${page}\n}` : page;
            return {
              src: `plan "Hunt" {\n${frame}${floors}\n}\n`,
              expected: (boxes ? boxes.map(ring) : [oriented]).map((ps) => ps.map(world)),
            };
          };
          yield { index: ++index, shape, scene, forms: [form(), form(tiles), ...(outer ? [form(outer)] : [])] };
        }
}
