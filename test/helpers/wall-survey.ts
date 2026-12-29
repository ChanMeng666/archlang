/** Independent tape and axis readings for the German survey, in the author's traversal order. */
export function survey(
  face: boolean,
  [width, height, top, right, bottom, left] = [7520, 8000, 720, 660, 720, 720],
): string {
  const x = left! / 2,
    y = top! / 2,
    far = width! - right! / 2,
    low = height! - bottom! / 2;
  return `wall id=w_aussenflur exterior thickness ${top} ${face ? `face left { (0,0) (${width},0) }` : `{ (${x},${y}) (${far},${y}) }`}
wall id=w_aussenkuecheflur exterior thickness ${right} ${face ? `face left { (${width},0) (${width},${height}) }` : `{ (${far},${y}) (${far},${low}) }`}
wall id=w_aussenkueche exterior thickness ${bottom} ${face ? `face right { (0,${height}) (${width},${height}) }` : `{ (${x},${low}) (${far},${low}) }`}
wall id=w_aussenterasse exterior thickness ${left} ${face ? `face right { (0,0) (0,${height}) }` : `{ (${x},${y}) (${x},${low}) }`}`;
}

export const inside = (face: boolean) =>
  (face
    ? `
wall id=w_kuecheflur partition thickness 200 face left { (720,2560) (4520,2560) }
wall id=w_flurbad partition thickness 210 face right { (4520,720) (4520,2900) }
wall id=w_kuechebad partition thickness 200 face left { (4620,1950) (6790,1950) }`
    : `
wall id=w_kuecheflur partition thickness 200 { (720,2660) (4520,2660) }
wall id=w_flurbad partition thickness 210 { (4625,720) (4625,2900) }
wall id=w_kuechebad partition thickness 200 { (4620,2050) (6790,2050) }`) +
  `
column id=saeule at (3280,4065) size 430x440
room id=flur at (360,360) size 4265x2300 label "Flur" uses hall
door on w_kuecheflur at 3220 width 840 swing out hinge near end
door id=haustuer on w_aussenflur at 3535 width 1010 hinge near end
room id=kueche polygon (4625,2050) (7190,2050) (7190,7640)
  (360,7640) (360,2660) (4625,2660) label "Küche" uses kitchen`;

export const haus = (body: string) => `plan "Haus" {
  units mm
  dims auto walls
  north 74
  accTitle "Haus: Erdgeschoß"
  ${body}
}`;

/** Old program, including a call and reassignment immediately after another statement. */
export const oldNames = (join: string) =>
  haus(`let face = 200
      component face() { column at (0,0) size 300x300 }
      room id=face at (0,0) size 3000x2000 label ""${join}face = 1
      wall face thickness (face * 200) { (0,0) (4000,0) }${join}face()`);
