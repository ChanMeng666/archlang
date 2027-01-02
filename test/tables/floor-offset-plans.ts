/**
 * Inline rows of the `floor_offset` byte law (`test/floor-offset-byte-identity.test.ts`).
 * None writes the clause. Programs use `floor_offset` as a name of their own.
 */

const plan = (body: string): string =>
  `plan "F" {\n  units mm\n  room id=a at (0,0) size 4000x3000 label "A" uses living\n  walls from rooms exterior 200 partition 100\n${body}\n}\n`;

export const FLOOR_OFFSET_INLINE: Readonly<Record<string, string>> = {
  // `from walls at` cannot stand beside `walls from rooms`, so this plan writes its walls.
  "every room form": `plan "F" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=m from walls at (2000,1500) label "M" uses living
  room id=a at (6000,0) size 4000x3000 label "A" uses living
  room id=b right-of a size 2000x3000
  room id=p polygon (0,4000) (2000,4000) (2000,6000) (0,6000)
  room id=c circle at (5000,5000) radius 800
}
`,
  "a strip of rooms": `plan "F" {\n  units mm\n  strip right at (0,0) gap 0 height 3000 {\n    room id=a size 3000 label "A"\n    room id=b size 3000 label "B"\n  }\n}\n`,
  "id floor_offset": plan(`  room id=floor_offset at (0,4000) size 2000x2000`),
  "binding floor_offset": plan(`  let floor_offset = 1\n  column at (500,500) size 200 x 200`),
  "component floor_offset": plan(`  component floor_offset(w) { column at (0,0) size w x w }\n  floor_offset(200)`),
  "floor_offset on the next line": plan(`  floor_offset = 300`),
};
