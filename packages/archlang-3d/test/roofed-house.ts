/**
 * RM9.668: a made-up house of the kind issue #2545 is about. Two storeys, each under pitched roofs that meet in
 * valleys, about 40 walls, two flights and picket fences at a slant to every side of the sheet. No plan of the
 * reporter's is in it: the storeys, sizes and angles are this file's own.
 */

/** Inside walls of a storey, thin and none in line with another, so that each has its own ends in every view. */
const walls = (rows: ReadonlyArray<readonly [string, number, number, number, number]>): string =>
  rows
    .map(([id, x0, y0, x1, y1]) => `    wall id=${id} partition thickness 120 { (${x0},${y0}) (${x1},${y1}) }`)
    .join("\n");

const GROUND = walls([
  ["g1", 3100, 0, 3100, 3900],
  ["g2", 6050, 0, 6050, 3900],
  ["g3", 9000, 0, 9000, 3900],
  ["g4", 0, 3900, 12000, 3900],
  ["g5", 0, 5250, 7200, 5250],
  ["g6", 2450, 5250, 2450, 9000],
  ["g7", 4900, 5250, 4900, 9000],
  ["g8", 7200, 5250, 7200, 9000],
  ["g9", 9650, 3900, 9650, 9000],
  ["g10", 9650, 6500, 12000, 6500],
  ["g11", 0, 7350, 2450, 7350],
  ["g12", 12000, 3800, 17000, 3800],
  ["g13", 14300, 1500, 14300, 3800],
  ["g14", 14900, 3800, 14900, 7500],
  ["g15", 3100, 2050, 6050, 2050],
]);
const UPPER = walls([
  ["u1", 2900, 0, 2900, 3700],
  ["u2", 5800, 0, 5800, 3700],
  ["u3", 8750, 0, 8750, 3700],
  ["u4", 0, 3700, 12000, 3700],
  ["u5", 0, 5100, 7100, 5100],
  ["u6", 2300, 5100, 2300, 9000],
  ["u7", 4700, 5100, 4700, 9000],
  ["u8", 7100, 5100, 7100, 9000],
  ["u9", 9500, 3700, 9500, 9000],
  ["u10", 9500, 6350, 12000, 6350],
  ["u11", 0, 7150, 2300, 7150],
  ["u12", 4400, 9000, 4400, 11600],
  ["u13", 2900, 1900, 5800, 1900],
  ["u14", 5800, 2250, 8750, 2250],
]);

/** Windows, no two with one sill or one head: each has its own heights, as in a house that was altered over the years. */
const windows = (
  id: string,
  on: ReadonlyArray<readonly [string, number, number]>,
  sill: number,
  head: number,
): string =>
  on
    .map(
      ([wall, at, width], i) =>
        `    window id=${id}${i} on ${wall} at ${at} width ${width} sill ${sill + 23 * i} head ${head + 17 * i}`,
    )
    .join("\n");

const GROUND_OPENINGS = `    door id=front on main at 1500 width 1000 head 2070
    door id=back on side at 9300 width 900 head 2045
    door id=in1 on g4 at 1500 width 800 head 1985
    door id=in2 on g4 at 4500 width 800 head 2000
    door id=in3 on g5 at 1200 width 800 head 2015
    door id=in4 on g9 at 1300 width 800 head 2030
${windows(
  "gw",
  [
    ["main", 4550, 1200],
    ["main", 7550, 1400],
    ["main", 10500, 900],
    ["main", 26900, 1300],
    ["main", 31600, 800],
    ["main", 40200, 1100],
    ["side", 1800, 1000],
    ["side", 3700, 900],
    ["side", 6200, 1100],
    ["side", 12300, 1300],
    ["porch", 5500, 1200],
    ["porch", 8900, 1500],
  ],
  520,
  2150,
)}`;
const UPPER_OPENINGS = `    door id=up1 on u4 at 1400 width 800 head 1990
    door id=up2 on u4 at 4300 width 800 head 2005
    door id=up3 on u5 at 1100 width 800 head 2020
${windows(
  "uw",
  [
    ["top", 1400, 900],
    ["top", 4300, 1100],
    ["top", 7300, 1300],
    ["top", 10400, 1000],
    ["top", 14300, 1100],
    ["top", 17700, 900],
    ["top", 35000, 1000],
    ["top", 40100, 1200],
    ["bay", 5500, 900],
    ["bay", 8900, 1400],
    ["gable", 3700, 1300],
  ],
  480,
  1580,
)}`;

/** What each step of the measurement leaves out. */
export interface Parts {
  roofs?: boolean;
  fences?: boolean;
  stairs?: boolean;
}

export function roofedHouse({ roofs = true, fences = true, stairs = true }: Parts = {}): string {
  const when = (on: boolean, text: string): string => (on ? `${text}\n` : "");
  return `plan "Two storeys, valleys and a slanted fence" {
  units mm
  north up
  level 0 "Ground floor" height 2700 slab 250 {
    wall id=main exterior thickness 360 { (0,0) (12000,0) (12000,9000) (0,9000) close }
    wall id=side exterior thickness 360 { (12000,1500) (17000,1500) (17000,7500) (12000,7500) close }
    wall id=shed exterior thickness 300 { (13200,7500) (16200,7500) (16200,10400) (13200,10400) close }
    wall id=porch exterior thickness 360 { (2300,9000) (6500,9000) (6500,11600) (2300,11600) close }
${GROUND}
    room id=hall at (0,0) size 12000x9000 label "Hall" uses circulation
    room id=annex at (12000,1500) size 5000x6000 label "Annex" uses living
${GROUND_OPENINGS}
${when(
  stairs,
  `    stair id=sa at (7500,5600) size 950x3200 dir up
    stair id=sb at (300,4080) size 3000x1000 dir up`,
)}${when(
  roofs,
  `    roof overhang 350 wall side ridge x pitch 24 eaves 2050
    roof overhang 300 wall shed ridge y pitch 32 eaves 2150`,
)}${when(
  fences,
  `    fence id=fa picket { (-9000,16500) (16000,24500) }
    fence id=fb picket { (16000,24500) (34000,11500) }
    fence id=fc picket { (34000,11500) (27500,-14000) }
    fence id=fd picket { (-9000,16500) (-14500,-9500) }
    fence id=fe picket { (-14500,-9500) (5500,-15500) }`,
)}  }
  level 1 "Upper floor" height 2600 slab 220 {
    wall id=top exterior thickness 360 { (0,0) (12000,0) (12000,9000) (0,9000) close }
    wall id=bay exterior thickness 360 { (2300,9000) (6500,9000) (6500,11600) (2300,11600) close }
    wall id=gable exterior thickness 360 { (8000,0) (8000,-2100) (11300,-2100) (11300,0) close }
${UPPER}
    room id=landing at (0,0) size 12000x9000 label "Landing" uses circulation
    room id=nook at (2300,9000) size 4200x2600 label "Nook" uses bedroom
${UPPER_OPENINGS}
${when(
  stairs,
  `    void at (7500,5600) size 950x3200
    stair id=sa at (7500,5600) size 950x3200 dir down
    void at (300,4080) size 3000x1000
    stair id=sb at (300,4080) size 3000x1000 dir down`,
)}${when(
  roofs,
  `    roof overhang 450 wall top ridge x pitch 38 eaves 1900
    roof overhang 400 wall bay ridge y pitch 43 eaves 2050
    roof overhang 300 wall gable ridge y pitch 47 eaves 2120`,
)}  }
}`;
}
