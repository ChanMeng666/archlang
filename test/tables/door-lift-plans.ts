/**
 * Plans that use `lift` as a name of their own, for the byte-identity law of `door garage … lift`
 * (`test/door-lift-byte-identity.test.ts`). None writes the clause. All compile at `main` without it.
 */

const plan = (head: string, tail: string): string => `plan "Lift" {
  units mm
  height 4000
${head}
  wall id=w exterior thickness 240 { (0,0) (9000,0) (9000,8000) (0,8000) close }
  room id=g at (0,0) size 9000x8000 label "Hall"
${tail}
}`;

const PART = `  component lift(n) { column id=c at (n,4000) size 300x300 }`;

export const DOOR_LIFT_NAMES: Readonly<Record<string, string>> = {
  "component lift called after a garage door": plan(
    PART,
    `  door garage id=d on w at 2500 width 3000 head 3000\n  lift(2000)`,
  ),
  "component lift called on the door's own line": plan(PART, `  door garage id=d on w at 2500 width 3000 lift(2000)`),
  "component lift called after a hinged door": plan(PART, `  door id=d on w at 2500 width 900\n  lift(2000)`),
  "component lift placed": plan(PART, `  door garage id=d on w at 2500 width 3000\n  place lift(500) as a at (2000,0)`),
  "binding lift set after a garage door": plan(
    `  let lift = 2000`,
    `  door garage id=d on w at 2500 width 3000\n  lift = 5\n  column id=c at (4000,4000) size lift x 300`,
  ),
  "binding lift read by a door's clauses": plan(
    `  let lift = 3000`,
    `  door garage id=d on w at 2500 width lift head lift`,
  ),
  "component lift called after a garage door in a one-line loop": plan(
    PART,
    `  for i in 0..1 { door garage on w at 1500+i*3000 width 2000 lift(1500+i*3000) }`,
  ),
  "component lift called after a hinged door in a one-line if": plan(
    PART,
    `  if 1 < 2 { door garage on w at 2500 width 3000 head 3000 door id=e on w at 6000 width 900 lift(2000) }`,
  ),
  "ids lift, standard, high and vertical": plan(
    `  let high = 900`,
    `  door garage id=lift on w at 2500 width 3000 head 3000\n  door id=standard on w at 6000 width high\n  column id=vertical at (4000,4000) size 300x300`,
  ),
};
