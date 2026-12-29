/** RM9.688. Paper and scale keep the lettering at one size as the wall grows.
 *  Two metres square keeps the grid small and sits exactly on the area floor. */
export function sharedWall(n: number, width = 650, living = false, thickness = 200): string {
  const y = thickness === 200 ? 0 : thickness / 2;
  return `plan "Row" {
  units mm
  paper A0 landscape
  scale 1:20
  wall id=w exterior thickness ${thickness} { (0,0) (${2000 * n},0) }
  for i in 0..${n} {
    room at (2000*i,${y}) size 2000x2000${living ? " uses living" : ""}
    door at (2000*i+1000,0) width ${width} wall w
  }
}`;
}

/** The pre-index readings include the full hint text, order, spans and door assignments. */
export const wallCases = {
  rotated: `plan "Turn" {
  units mm
  component row() {
    wall id=w exterior thickness 200 { (0,0) (6000,0) }
    room at (0,0) size 3000x4000 label "茶室"
    room at (3000,0) size 3000x4000 label "茶室"
    door at (1500,0) width 650 wall w
    door at (4500,0) width 650 wall w
  }
  level 0 { place row() as a at (0,0) rotate 90 }
  level 1 { place row() as b at (0,0) rotate 90 mirror x }
}`,
  arc: `plan "Arc" {
  units mm
  wall id=w exterior thickness 200 { (3000,0) arc (-3000,0) radius 3000 arc (3000,0) radius 3000 }
  room id=r circle at (0,0) radius 3000 label "Drum"
  room at (9000,0) size 3000x4000
  door on w at 25% width 650
  door on w at 75% width 900
}`,
  polygon: `plan "Notch" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) }
  room id=b at (4000,0) size 4000x4000 label ""
  room id=a polygon (0,0) (2000,0) (4000,0) (4000,4000) (2500,4000) (2500,2400) (0,2400)
  door at (4000,0) width 900 wall w
  door at (3800,0) width 650 wall w
  door at (6000,0) width 650 wall w
}`,
};
