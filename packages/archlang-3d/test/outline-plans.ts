/** The outline follows the attic room exactly in the gable-attic fixture. */
export const outlinedAttic = (source: string): string =>
  source.replace(
    '    room id=attic at (0,1552) size 9000x3896 label "Attic" uses storage\n',
    '    room id=attic at (0,1552) size 9000x3896 label "Attic" uses storage\n    roof polygon (0,1552) (9000,1552) (9000,5448) (0,5448)\n',
  );

/** Two attic rooms with the ridge crossing both. A wall-width canopy settles neither. */
export const outlines = {
  one: "(0,500) (4000,500) (4000,5500) (0,5500)",
  wall: "(-100,400) (100,400) (100,5600) (-100,5600)",
  all: "(0,500) (8000,500) (8000,5500) (0,5500)",
  none: "(9000,500) (9400,500) (9400,5500) (9000,5500)",
};

export const wrapped = (transform: (x: number, y: number) => [number, number]) =>
  outlined(transform, outlines.one, false, true);

export function outlined(
  transform: (x: number, y: number) => [number, number],
  ring: string,
  middle = false,
  wrap = false,
): string {
  // The column is written by its least corner. Transform its centre with the ridge.
  const [x, y] = transform(2100, 3000);
  return `plan "Outline over attic" {
    units mm
    north up
    level 1 "Ground" height 2400 {
      wall id=g exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
      room id=hall polygon (0,0) (8000,0) (8000,6000) (0,6000) label "Hall" uses living
      roof overhang 300 wall g ridge ${transform(1, 0)[0] ? "x" : "y"} pitch ${middle ? 60 : 45} eaves 2400
    }
    ${
      middle
        ? `level 2 "First" height 2400 {
      wall id=fw exterior thickness 200 { (0,500) (0,5500) }
      wall id=fe exterior thickness 200 { (8000,500) (8000,5500) }
      room id=loft polygon (0,500) (8000,500) (8000,5500) (0,5500) label "Loft" uses storage
    }`
        : ""
    }
    level ${middle ? 3 : 2} "Top" height 2000 {
      ${
        wrap
          ? "wall id=tw exterior thickness 200 { (0,500) (0,5500) (8000,5500) (8000,500) close }"
          : `wall id=tw exterior thickness 200 { (0,500) (0,5500) }
      wall id=te exterior thickness 200 { (8000,500) (8000,5500) }`
      }
      window id=west on tw at 2500 width 600 sill 400 head 1400
      room id=a polygon (0,500) (4000,500) (4000,5500) (0,5500) label "A" uses storage
      room id=b polygon (4000,500) (8000,500) (8000,5500) (4000,5500) label "B" uses storage
      wall id=slit partition thickness 201 { (4100,1000) (4100,5000) }
      column id=post at POST size 200x200
      roof polygon ${ring}
    }
  }`
    .replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${transform(Number(x), Number(y))})`)
    .replace("POST", `(${x - 100},${y - 100})`);
}

export const boundaries = ["wide", "faces", "split", "pair", "change", "change at faces", "offset", "door"] as const;

/** Vary declaration order independently of the direction in which the wall is drawn. */
export function* boundaryPlans(
  transform: (x: number, y: number) => [number, number],
  kind: (typeof boundaries)[number],
) {
  const wide = kind === "wide";
  const faces = kind === "faces" || kind === "change at faces";
  const splitLeft = kind === "pair" || kind.startsWith("change");
  const divide = kind === "change at faces" ? 2600 : 3000;
  const x = kind === "offset" ? 4005 : 4000;
  const coords = (s: string) =>
    s.replace(/\((-?\d+),(-?\d+)\)/g, (_, u, v) => "(" + transform(Number(u), Number(v)) + ")");
  const room = (id: string, u: number, v: number, right: number, bottom: number) =>
    coords(
      `room id=${id} polygon (${u},${v}) (${right},${v}) (${right},${bottom}) (${u},${bottom}) label "${id}" uses storage`,
    );
  const rooms = [
    room("a", faces ? 100 : 0, 500, faces ? 3900 : 4000, splitLeft ? divide : 5500),
    room("b", faces ? 4100 : 4000, 500, faces ? 7900 : 8000, kind === "split" ? 3000 : 5500),
  ];
  if (wide) rooms.push(room("c", 8000, 500, 20000, 5500));
  if (kind === "split") rooms.push(room("c", 4000, 3000, 8000, 5500));
  if (splitLeft) rooms.push(room("c", faces ? 100 : 0, divide, faces ? 3900 : 4000, 5500));
  let src = outlined(
    transform,
    kind.startsWith("change") ? outlines.one.replaceAll("5500", String(divide)) : outlines.one,
    wide,
  );
  if (wide) {
    const line = coords("roof polygon " + outlines.one);
    src = src
      .replace(line, "")
      .replace("wall id=fw", line + "\n      wall id=fw")
      .replace(/wall id=tw .*\s+wall id=te .*\s+window id=west .*/, "");
  } else src = src.replace(/wall id=slit .*/, "");

  for (const reverse of [false, true]) {
    const path = wide ? ["(0,500)", "(20000,500)", "(20000,5500)", "(0,5500)"] : [`(${x},1000)`, `(${x},5000)`];
    if (reverse) path.reverse();
    const wall = coords(
      wide
        ? `wall id=tw exterior thickness 200 { ${path.join(" ")} close }\n      window id=west on tw at 2500 width 600 sill 400 head 1400`
        : `wall id=slit partition thickness 200 { ${path.join(" ")} }` +
            (kind === "door" ? `\n      door id=d on slit at ${reverse ? 3500 : 500} width 800 head 1900` : ""),
    );
    for (const order of [rooms, [...rooms].reverse()]) {
      for (const lines of [
        [wall, ...order],
        [...order, wall],
      ]) {
        yield src.replace(/room id=a .*\s+room id=b .*/, lines.join("\n      "));
      }
    }
  }
}
