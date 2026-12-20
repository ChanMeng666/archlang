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
