/**
 * Plans that use `leaf`, `clear` and `opening` as names of their own, for the byte-identity law of a door's `leaf` and
 * `clear opening` (`test/door-sizes-byte-identity.test.ts`). None writes either clause. All compile at `main` without
 * them.
 */

const plan = (head: string, tail: string): string => `plan "Leaf" {
  units mm
${head}
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,8000) (0,8000) close }
  room id=g at (0,0) size 9000x8000 label "Hall"
${tail}
}`;

const part = (name: string): string => `  component ${name}(n) { column id=c at (n,4000) size 300x300 }`;

export const DOOR_LEAF_NAMES: Readonly<Record<string, string>> = {
  "component leaf called after a door": plan(part("leaf"), `  door id=d on w at 2500 width 900\n  leaf(2000)`),
  "component leaf called on the door's own line": plan(part("leaf"), `  door id=d on w at 2500 width 900 leaf(2000)`),
  "component clear called on the door's own line": plan(
    part("clear"),
    `  door id=d on w at 2500 width 900 clear(2000)`,
  ),
  "binding leaf set after a door": plan(
    `  let leaf = 2000`,
    `  door id=d on w at 2500 width 900\n  leaf = 5\n  column id=c at (4000,4000) size leaf x 300`,
  ),
  "bindings leaf and clear read by a door's clauses": plan(
    `  let leaf = 900\n  let clear = 2000`,
    `  door id=d on w at 2500 width leaf head clear`,
  ),
  "component leaf called after a door in a one-line loop": plan(
    part("leaf"),
    `  for i in 0..1 { door on w at 1500+i*3000 width 900 leaf(1500+i*3000) }`,
  ),
  "an opening after a door on one line": plan(
    "",
    `  if 1 < 2 { door id=d on w at 2500 width 900 opening id=o on w at 6000 width 900 }`,
  ),
  "ids leaf and clear": plan(
    "",
    `  door id=leaf on w at 2500 width 900\n  column id=clear at (4000,4000) size 300x300`,
  ),
};
