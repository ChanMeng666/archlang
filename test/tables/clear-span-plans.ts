/**
 * The plan of a brief's clear span (`test/intent-clear-span.test.ts`): the lounge is 3,600 mm wide on
 * centrelines and 3,450 mm between its wall faces (half of a 100 partition and half of a 200 exterior
 * wall off). Kept as text, because a `.arch` file under `test/` joins the byte-identity sweeps.
 */

export const SHARED_PARTITION = `plan "Shared partition" {
  units mm
  room id=study at (0,0) size 3400x4200 label "Study"
  room id=lounge right-of study size 3600x4200 label "Living"
  walls from rooms exterior 200 partition 100
}
`;
