/**
 * The rows of the `flight … risers` byte-identity law (`stair-risers-byte-identity.test.ts`), importable
 * WITHOUT vitest, so the baseline is measured by handing these very sources to an older tree's compiler.
 * No row writes `risers` on a flight: each is a path the clause changes that no older law pins on a
 * turning stair (a door on its landing, winders at its end, a whole shaft, furniture and doors read
 * against its height, the steepness hints), or a use of the word as a name.
 */

const HALL = (up: string, extra = ""): string => `plan "R" {
  units mm
  level 1 "G" height 2750 {
    wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    room id=g at (0,0) size 8000x8000 label "Hall" uses hall
    door id=d at (6500,8000) width 900 wall w
${up}
${extra}
  }
  level 2 "U" height 2600 {
    wall id=w2 exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    room id=u at (0,0) size 8000x8000 label "Landing" uses hall
${up.replace("dir up", "dir down")}
  }
}
`;

const turning = (a: number, b: number, landing = ""): string => `    stair id=s dir up width 1000 {
      flight at (2000,3000) size 1000x${a}
      landing at (2000,2000) size 1000x1000${landing}
      flight at (3000,2000) size ${b}x1000
    }`;

export const STAIR_RISER_ROWS: Readonly<Record<string, string>> = {
  "a shaft": HALL(turning(1960, 1680)),
  "a shaft, too few risers: the hint": HALL(turning(1530, 1530)),
  "a shaft, too steep: the hint": HALL(turning(1000, 900)),
  "winders between the flights": HALL(turning(1400, 1120, " winders 4")),
  "winders at the end": HALL(`    stair id=s dir up width 1000 {
      flight at (2000,3000) size 1000x2800
      landing at (2000,2000) size 1000x1000 winders 4 turn right
    }`),
  "a door on the landing": HALL(
    turning(1960, 1680),
    "    door id=p at (2500,2000) width 800 wall q on s.landing swing in",
  ).replace("    room id=g", "    wall id=q partition thickness 100 { (1000,1950) (4000,1950) }\n    room id=g"),
  "furniture and a door under the flights": HALL(
    turning(1960, 1680),
    "    furniture bed at (2100,3200) size 900x1900\n    furniture wardrobe at (3900,2100) size 700x600\n    furniture desk at (2100,2100) size 700x600",
  ),
  "`risers` as a name": `plan "N" {
  let risers = 1960
  component flightc(risers) {
    stair id=s dir up width 1000 {
      flight at (0,1000) size 1000 x risers
      landing at (0,0) size 1000x1000
      flight at (1000,0) size 1680x1000
    }
  }
  room id=risers at (0,0) size 6000x6000 label "Hall"
  place flightc(risers) as p at (1000,1000) mirror x
}
`,
};
