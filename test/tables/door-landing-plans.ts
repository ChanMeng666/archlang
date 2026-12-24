/** The inline rows of `test/door-landing-byte-identity.test.ts`: plans without the clause that hold its words. */

const inline = (body: string): string =>
  `plan "D" {\n  units mm\n  height 2600\n  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }\n  room id=a at (0,0) size 6000x5000 label "Hall" uses hall\n${body}\n}\n`;

export const DOOR_LANDING_INLINE: Record<string, string> = {
  "component on after a door": inline(
    "  component on(w) { column at (0,0) size w x w }\n  door id=d on s at 3000 width 900\n  on(200)",
  ),
  "bindings on and landing after a door": inline(
    "  let on = 3\n  let landing = 4\n  door id=d on s at 3000 width 900\n  on = 200\n  landing = 300\n  column at (500,500) size on x landing",
  ),
  "door beside a turning stair": inline(
    "  door id=d on s at 2950 width 900 swing inward head 2010\n  stair id=u dir up width 900 {\n    flight at (3000,1000) size 900x2000\n    landing at (2000,100) size 1900x900\n    flight at (2000,1000) size 900x2000\n  }",
  ),
};
