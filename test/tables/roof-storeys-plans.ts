/**
 * The plans of the roof carried across storeys (card RM9.199), shared by `test/roof-storeys.test.ts` and
 * `test/roof-storeys-byte-identity.test.ts` (through `test/helpers/roof-storeys-law.ts`); the attic of three stairs
 * by `test/headroom-ridge-byte-identity.test.ts` too.
 */

/** A 37° gable over the lower storey's 9 m × 7 m ring, its lining's collar below the attic's floor. */
export const GABLE_ATTIC = `plan "Gable roof over two storeys" {
  units mm
  north up
  level 2 "Upper floor" height 2570 slab 250 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=living at (0,0) size 9000x7000 label "Living" uses living
    door id=d on main at 2000 width 900
    window id=w1 on main at 12500 width 1200 sill 800 head 2000
    wall id=ch2 partition thickness 120 material brick { (4200,4300) (4800,4300) (4800,4800) (4200,4800) close }
    roof overhang 400 wall main ridge x pitch 37 eaves 1250 ceiling 1150 flat 2240
  }
  level 3 "Attic" height 1500 slab 220 {
    wall id=gw exterior thickness 400 { (0,1552) (0,5448) }
    wall id=ge exterior thickness 400 { (9000,1552) (9000,5448) }
    room id=attic at (0,1552) size 9000x3896 label "Attic" uses storage
    window id=wa on gw at 1948 width 600 sill 300 head 900
    wall id=ch3 partition thickness 120 material brick height 2100 { (4200,4300) (4800,4300) (4800,4800) (4200,4800) close }
  }
}
`;

/** A 37° main gable with a 20° wing standing against part of its south eaves. */
export const WING_ATTIC = `plan "Main gable with a wing" {
  units mm
  north up
  level 2 "Upper floor" height 2570 slab 250 clear 2240 {
    wall id=main exterior thickness 420 { (0,4400) (11500,4400) (11500,11940) (0,11940) close }
    wall id=wing exterior thickness 420 { (5900,0) (11500,0) (11500,4400) (5900,4400) close }
    wall id=mid partition thickness 160 { (4400,4400) (4400,11940) }
    room id=living at (0,4400) size 4400x7540 label "Living" uses living
    room id=rest at (4400,4400) size 7100x7540 label "Hall" uses circulation
    room id=bed at (5900,0) size 5600x4400 label "Bedroom" uses bedroom
    door id=d1 on mid at 1500 width 900
    door id=d2 on wing at 13000 width 900
    window id=w1 at (2200,4400) width 1500 sill 700 head 2030
    window id=w2 at (8700,0) width 1500 sill 700 head 2030
    window id=w3 at (0,8000) width 1650 sill 600 head 2000
    roof overhang 400 wall main ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240
    roof overhang 350 wall wing ridge y pitch 20 eaves 2550 ceiling 2100 flat 2240
  }
  level 3 "Attic" height 2100 slab 220 {
    wall id=gw exterior thickness 420 { (0,6200) (0,10140) }
    wall id=ge exterior thickness 420 { (11500,6200) (11500,10140) }
    room id=attic at (0,6200) size 11500x3940 label "Attic" uses storage
    window id=wa on gw at 1970 width 600 sill 300 head 1100
  }
}
`;

/** A gable of 9 m by `depth` under an attic cut at the whole millimetres `y0` to `y1` inside its 0 m lines. */
const house = (
  thickness: number,
  depth: number,
  height: number,
  roof: string,
  y0: number,
  y1: number,
) => `plan "House" {
  units mm
  level 2 "Upper" height ${height} slab 250 {
    wall id=ring exterior thickness ${thickness} { (0,0) (9000,0) (9000,${depth}) (0,${depth}) close }
    room id=up at (0,0) size 9000x${depth}
    roof overhang 400 wall ring ridge x pitch 37 ${roof}
  }
  level 3 "Attic" height 2100 slab 220 {
    wall id=gw exterior thickness ${thickness} { (0,${y0}) (0,${y1}) }
    wall id=ge exterior thickness ${thickness} { (9000,${y0}) (9000,${y1}) }
    room id=attic at (0,${y0}) size 9000x${y1 - y0} uses storage
  }
}
`;

/** The house of a measured section (walls 0.42 m, 7.12 m between them, eaves 1250), with an attic. */
export const SECTION_ATTIC = house(420, 7540, 2570, "eaves 1250 ceiling 1340 flat 2240", 1542, 5998);
/** A lower kneewall under a higher attic floor: the ridge stands under a metre above it. */
export const LOW_ATTIC = house(400, 7000, 2750, "eaves 900 ceiling 308 flat 2400", 2256, 4744);

/** Two storeys that each write a roof of their own, over the same ring: no roof is carried. */
export const TWO_OWN_ROOFS = `plan "Two" {
  units mm
  level 1 "Ground" height 1900 {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=hall at (-150,-150) size 5300x4800
    roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300
  }
  level 2 "Attic" slab 200 {
    wall id=shell exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }
    room id=attic at (-150,-150) size 5300x4800
    roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800 slope 3/4 flat 2300
  }
}
`;

/** #1878's plan: a 50° gable over the 9 m × 7 m ring and three stairs up to the attic. */
export const STAIRS_ATTIC = `plan "Three stairs to the attic" {
  units mm
  north up
  level 2 "Upper floor" height 2570 slab 250 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=living at (0,0) size 9000x7000 label "Living" uses living
    door id=d on main at 30500 width 900
    window id=w1 on main at 12500 width 1200 sill 800 head 2000
    stair id=a at (2950,3050) size 3100x900 dir up
    stair id=b at (1200,5000) size 3100x900 dir up
    stair id=c at (4700,500) size 3100x900 dir up
    roof overhang 400 wall main ridge x pitch 50 eaves 1250
  }
  level 3 "Attic" height 2400 slab 220 {
    wall id=gw exterior thickness 400 { (0,908) (0,6092) }
    wall id=ge exterior thickness 400 { (9000,908) (9000,6092) }
    room id=attic at (0,908) size 9000x5184 label "Attic" uses storage
    stair id=a at (2950,3050) size 3100x900 dir down
    void id=va at (2950,3050) size 3100x900
    stair id=b at (1200,5000) size 3100x900 dir down
    void id=vb at (1200,5000) size 3100x900
    stair id=c at (4700,500) size 3100x900 dir down
    void id=vc at (4700,500) size 3100x900
  }
}
`;
