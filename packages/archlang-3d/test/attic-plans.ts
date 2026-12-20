/** An attic carried by a 9 × 7 m gable. Transform the source coordinates, including the ridge. */
export const orientations = [
  ["as drawn", (x, y) => [x, y]],
  ["mirrored", (x, y) => [-x, y]],
  ["turned", (x, y) => [-y, x]],
] as const satisfies ReadonlyArray<readonly [string, (x: number, y: number) => [number, number]]>;

export function attic(transform: (x: number, y: number) => [number, number], walls: string, eaves = 1250): string {
  return `plan "Attic" {
    units mm
    north up
    level 2 "House" height 2570 {
      wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
      room id=hall polygon (0,0) (9000,0) (9000,7000) (0,7000) label "Hall" uses living
      roof overhang 400 wall main ridge ${transform(1, 0)[0] ? "x" : "y"} pitch 45 eaves ${eaves}
    }
    level 3 "Attic" height 1500 {
      room id=loft polygon (0,1600) (9000,1600) (9000,5400) (0,5400) label "Loft" uses storage
      ${walls}
    }
  }`.replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${transform(Number(x), Number(y))})`);
}

export const wing = `
  wall id=gw exterior thickness 400 { (0,1552) (0,5448) }
  wall id=ge exterior thickness 400 { (9000,1552) (9000,5448) }
  wall id=wg exterior thickness 400 { (4000,0) (4000,-4000) (9000,-4000) (9000,0) }
  wall id=ch partition thickness 120 height 2100 { (2200,4300) (2800,4300) (2800,4800) (2200,4800) close }
  room id=extra polygon (4000,-4000) (9000,-4000) (9000,0) (4000,0) label "Wing" uses storage`;

export const house = (roofs: string) => `plan "Partial roof" {
  units mm
  height 2600
  wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,6000) (0,6000) close }
  room id=hall at (0,0) size 10000x6000 label "Hall" uses living
  ${roofs}
}`;
export const strip = "roof polygon (3000,-500) (5000,-500) (5000,6500) (3000,6500) ridge y pitch 30";
export const inset = "roof polygon (3000,1000) (5000,1000) (5000,5000) (3000,5000) ridge y pitch 30";
