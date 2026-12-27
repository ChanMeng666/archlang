/** The two-storey control for RM9.202a. Like the other roof tables this is a
 * new-syntax fixture, separate from the pre-change .arch corpus. */
export const MEASURED_LIVING_ROOM_SPLIT = `# Split-wall variant of test/fixtures/roof-planes/measured-living-room.arch (#1370).
# The 400/415/420 mm assignments are illustrative. Both storeys keep the measured centreline.
plan "One room under the slope, existing state and renovation" {
  units mm
  north up
  level 1 "Existing" height 2750 clear 2240 {
    wall id=wn1 exterior thickness 400 { (0,0) (4485,0) }
    wall id=we1 exterior thickness 415 { (4485,0) (4485,7540) }
    wall id=ws1 exterior thickness 420 { (4485,7540) (0,7540) }
    wall id=ww1 exterior thickness 400 { (0,7540) (0,0) }
    room id=living_now at (0,0) size 4485x7540 label "Living room" uses living
    window id=w1 at (0,4800) width 1650 sill 600 head 2000
    door id=d1 at (4485,1200) width 900
    roof overhang 400 wall (wn1,we1,ws1,ww1) rise up pitch 37 eaves 1250 ceiling 1340 flat 2240
  }
  level 2 "Renovation" height 2750 clear 2240 {
    wall id=wn2 exterior thickness 400 { (0,0) (4485,0) }
    wall id=we2 exterior thickness 415 { (4485,0) (4485,7540) }
    wall id=ws2 exterior thickness 420 { (4485,7540) (0,7540) }
    wall id=ww2 exterior thickness 400 { (0,7540) (0,0) }
    wall id=new partition thickness 160 { (0,1980) (4485,1980) }
    room id=north at (0,0) size 4485x1980 label "New room" uses bedroom
    room id=living_new at (0,1980) size 4485x5560 label "Living room" uses living
    window id=w2 at (0,4800) width 1650 sill 600 head 2000
    door id=d2 at (4485,2900) width 900
    door id=d3 at (4485,900) width 900
    window id=w3 at (2000,0) width 1200
    roof overhang 400 wall (wn2,we2,ws2,ww2) rise up pitch 37 eaves 1250 ceiling 1340 flat 2240
  }
}
`;
