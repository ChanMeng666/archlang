/**
 * The plans of card RM9.189 (`test/clause-order-byte-identity.test.ts`): no plan of the corpus writes a
 * `wall <id>` clause on a line of its own, so no sweep over it reads that path. Kept here, not as `.arch`
 * files: `test/roof-storeys-byte-identity.test.ts` pins how many plans the repository holds.
 */

/** Every statement with an optional `wall <id>` clause, the clause on a line of its own. */
export const WRAPPED_WALL_CLAUSE = `plan "Wrapped wall clauses" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "Room" uses living
  door id=d at (1000,4000) width 900
    wall shell
  door id=e at (3000,4000) width 900
    wall shell hinge right swing in
  window id=w at (4000,0) width 1200
    wall shell
  opening id=o at (0,2000) width 900
    wall shell
  roof overhang 300
    wall shell
}
`;

/** The same place, but the line is a `wall` statement with a slip (`thicknes`), which RM9.167 stopped
 *  reading as the clause. */
export const WRAPPED_WALL_SLIP = `plan "Slipped wall after an opening" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "Room" uses living
  door id=d at (1000,4000) width 900
    wall partition thicknes 100 { (3000,0) (3000,3000) }
}
`;
