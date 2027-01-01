/**
 * Programs without `clear corners`, for the byte-identity law in `test/furniture-clear-corners.test.ts`: each clear
 * zone as it was, warned of and hinted at, and programs that use the word for names of their own.
 */
const plan = (body: string): string => `plan "Corners" {
  units mm
  wall id=w exterior thickness 300 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=r at (0,0) size 6000x5000 label "Bedroom"
${body}
}
`;

export const CLEAR_CORNERS_PLANS: Readonly<Record<string, string>> = {
  "a chair in the square, which nothing asks for":
    plan(`  furniture double_bed id=bed at (2250,150) size 1500x2000 in r clear front 750 clear sides 750
  furniture chair at (3800,2200) size 450x450`),
  "each zone short, with what it allows":
    plan(`  furniture double_bed id=bed at (2250,1000) size 1500x2000 rotate 180 mirror in r clear front 750 allow bench clear left 750 allow nightstand within 600 clear right 600
  furniture bench at (2400,600) size 1200x400
  furniture wardrobe at (4100,1400) size 600x1200
  furniture nightstand at (1800,2500) size 450x450
  column at (2000,1500) size 200x200`),
  "a door hint that minds a zone": plan(`  door id=d on w at 3000 width 900 hinge left swing in
  furniture box at (2590,880) size 40x40
  furniture sofa at (3500,940) size 900x500 clear sides 600`),
  "a binding, an id and a parameter": plan(`  let corners = 900
  component seat(corners) { furniture chair at (corners,corners) size 400x400 }
  furniture id=corners bed at (corners,2000) size 900x1900 clear front corners
  place seat(corners) as s at (2500,0)
  corners = 1000`),
  "a component called on the next line": plan(`  component corners() { furniture chair at (300,300) size 400x400 }
  furniture bed at (2500,900) size 900x1900 clear front 700
  corners()`),
};
