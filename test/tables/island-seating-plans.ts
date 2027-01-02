/** The plans the `seating` tests read: the design's own (`docs/plans/product-roadmap/design/island-edge-seating.md`), and
 *  programs that use the clause's words as names of their own. */

export const plan = (body: string): string => `plan "Breakfast" {\n  units mm\n  ${body}\n}\n`;

/** The island of the request: five corners, the last joined back to the first by a diagonal of about 1,329 mm. */
export const ISLAND = {
  ring: "(0,483) (0,0) (2007,0) (2007,1422) (940,1422)",
  seat: "seating edge from (940,1422) to (0,483) stools 2 overhang 300",
};

export const SEATED = {
  diagonal: plan(`furniture island id=kitchen_island polygon\n    ${ISLAND.ring}\n    ${ISLAND.seat}`),
  cut: plan(
    `furniture island id=kitchen_island polygon\n    (0,483) (0,0) (1907,0) (2007,100) (2007,1422) (940,1422)\n    ${ISLAND.seat}`,
  ),
  rectangle: plan(
    'furniture island at (1500,1700) size 2000x1400 label "Island"\n    seating bottom stools 3 overhang 300 clear behind 900',
  ),
  turned: plan("furniture island at (1500,1700) size 1400x2000 mirror rotate 270 seating right stools 2 overhang 30cm"),
  storeys: `plan "Two kitchens" {
  units mm
  component kitchen() {
    furniture island polygon ${ISLAND.ring}
      ${ISLAND.seat}
  }
  level 0 {
    room id=low at (0,0) size 9000x9000
    place kitchen() as a at (4000,4000) rotate 90
  }
  level 1 {
    room id=high at (0,0) size 9000x9000
    place kitchen() as b at (4000,4000) rotate 180 mirror x
  }
}
`,
} satisfies Readonly<Record<string, string>>;

/** Programs with no `seating` clause whose own names are its words. */
export const SEATING_NAMES: Readonly<Record<string, string>> = {
  "ids seating, stools, behind and edge": plan(
    "furniture island id=seating at (0,0) size 2000x1000\n  furniture stool id=stools at (0,1100) size 400x400\n  furniture bed id=behind at (3000,0) size 1500x2000\n  room id=edge at (6000,0) size 2000x2000",
  ),
  "component seating called after an island": plan(
    "component seating(n) { furniture stool at (n,1100) size 400x400 }\n  furniture island at (0,0) size 2000x1000\n  seating(300)",
  ),
  "binding seating set after an island": plan(
    "let seating = 1000\n  furniture island at (0,0) size 2000x1000\n  seating = 1200\n  furniture stool at (seating,1100) size 400x400",
  ),
  "bindings stools and behind in an island's clauses": plan(
    "let stools = 2000 let behind = 900\n  furniture island at (0,0) size stools x 1000 clear front behind",
  ),
  "two sideboards with no id, a narrow way between them": plan(
    `room id=hall at (0,0) size 6000x1500 uses hall
  room id=liv at (6000,0) size 4000x4000 uses living
  wall exterior thickness 200 { (0,0) (10000,0) (10000,4000) (6000,4000) (6000,1500) (0,1500) close }
  wall partition thickness 100 { (6000,0) (6000,1500) }
  door id=f on hall.left at center width 900 swing into hall
  door id=d between hall and liv at center width 900 swing into liv
  furniture sideboard at (3000,100) size 450x1100
  furniture sideboard at (3000,1300) size 450x100`,
  ),
  "the kind seating after `allow`": plan(
    'furniture table id=t at (1000,0) size 1000x1000 clear sides 600 allow seating\n  furniture seating at (500,200) size 400x400 label "Seating"',
  ),
  "the kinds top, bottom, edge, from, to, stools, overhang and behind after `allow`": plan(
    "furniture table id=t at (1000,0) size 1000x1000 clear sides 600 allow top allow bottom allow edge within 900 allow from allow to allow stools allow overhang allow behind\n  furniture top at (500,200) size 400x400\n  furniture behind at (2100,200) size 400x400",
  ),
};
