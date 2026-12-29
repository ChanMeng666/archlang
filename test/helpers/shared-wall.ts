/** RM9.688: one long wall, with a door into each room in the row below it. */
export function sharedWall(n: number): string {
  return `plan "Row" {
  units mm
  paper A0 landscape
  scale 1:50
  wall id=w exterior thickness 200 { (0,0) (${3000 * n},0) }
  for i in 0..${n} {
    room at (3000*i,0) size 3000x4000
    door at (3000*i+1500,0) width 900 wall w
  }
}`;
}
