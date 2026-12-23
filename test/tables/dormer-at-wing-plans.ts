/**
 * The plan reported in #2067 (card RM9.461): a wall dormer on the main roof whose far end runs `to` under the roof of
 * the wing beside it. The wing's roof starts at x 4650, its outer wall face stands at x 4850.
 */
export const dormerAtWing = (to = 4850): string => `plan "Dormer that ends at a wing" {
  units mm
  level 1 "Upper floor" height 2600 clear 2400 {
    wall id=main exterior thickness 300 { (0,4000) (9000,4000) (9000,11000) (0,11000) close }
    wall id=wing exterior thickness 300 { (5000,0) (9000,0) (9000,4000) (5000,4000) close }
    wall id=mid partition thickness 100 { (0,7500) (9000,7500) }
    wall id=side partition thickness 100 { (5000,4000) (5000,7500) }
    room id=bed at (5000,0) size 4000x4000 label "Bedroom" uses bedroom
    room id=bath at (5000,4000) size 4000x3500 label "Bath" uses bath
    room id=study at (0,4000) size 5000x3500 label "Study" uses office
    room id=living at (0,7500) size 9000x3500 label "Living" uses living
    door id=front at (0,9500) width 900
    door id=d1 at (2500,7500) width 800
    door id=d2 at (7000,7500) width 800
    door id=d3 at (7000,4000) width 800
    window id=w1 at (2500,4000) width 1600 sill 900 head 2200
    window id=w2 at (7000,0) width 1600 sill 900 head 2200
    roof overhang 400 wall main ridge x pitch 40 eaves 1720 ceiling 1500 flat 2400 dormer up 1000 ${to} eaves 2800 pitch 5 ceiling 2400
    roof overhang 200 wall wing ridge y pitch 22 eaves 2800 ceiling 2399 flat 2400
  }
}
`;
