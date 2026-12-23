/** A site of 200 × 120 m where surfaces overlap, and a house whose upper storey looks west over it (card RM9.437). */
export const LARGE_SITE = `plan "Large site" {
  units mm
  level 1 "Ground floor" height 3000 {
    wall id=shell exterior thickness 300 { (90000,50000) (106000,50000) (106000,62000) (90000,62000) close }
    room id=down at (90000,50000) size 16000x12000 label "House" uses living
    door id=front on shell at 2000 width 1000
    outdoor lawn id=lawn at (0,0) size 200000x120000 label "Lawn"
    outdoor driveway id=road polygon (0,98000) (200000,88000) (200000,96000) (0,106000) label "Road"
    outdoor water id=pond at (120000,20000) size 40000x24000 label "Pond"
    outdoor gravel id=yard at (30000,66000) size 50000x18000 label "Yard"
    outdoor paving id=cross at (50000,0) size 5000x120000 label "Path"
  }
  level 2 "First floor" height 3000 {
    wall id=upper exterior thickness 300 { (90000,50000) (106000,50000) (106000,62000) (90000,62000) close }
    room id=up at (90000,50000) size 16000x12000 label "Upstairs" uses living
    door id=west on upper at 50000 width 4000
  }
}`;
