import { readFileSync } from "node:fs";

const file = "test/defect-corpus/stair-safety/next-flight";
export const defect = readFileSync(file + ".arch", "utf8");
// Remove the adjoining store for the one-room probes.
export const split = defect.replaceAll(
  /5750x7800 label "([^"]+)" uses hall\s+room id=store[^\n]+\s+wall id=q[^\n]+\s+door [^\n]+/g,
  '7800x7800 label "$1"',
);
export const door = readFileSync(file + ".clean.arch", "utf8");
const wall = "wall id=p partition thickness 100 { (2250,100) (2250,7900) }";
export const middle = (extra: string) => split.replace(wall, extra);
export const add = (extra: string) => middle(wall + "\n    " + extra);
const landing = 'room id=h2 at (100,100) size 7800x7800 label "Landing"';
export const divided = split.replace(
  landing,
  `room id=h2 at (100,100) size 2100x7800 label "West"
    room id=h2b at (2300,100) size 5600x7800 label "East"`,
);
export const headWall = add("wall id=inner partition thickness 100 { (100,2950) (2200,2950) }");
export const footWall = add("wall id=inner partition thickness 100 { (2300,6050) (4900,6050) }");
const front = "door at (6000,8000) width 1000 wall w hinge left swing in";
const lower = "stair id=s1 at (1000,3000) size 1000x3000 dir down";
const upper = "stair id=s2 at (2500,3000) size 1000x3000 dir up";
const around = divided
  .replaceAll(/\(100,100\) size 2100x7800|\(2300,100\) size 5600x7800/g, (m) =>
    m.replace(",100)", ",1700)").replace("7800", "6200"),
  )
  .replace("(2250,100)", "(2250,1650)")
  .replace(
    "wall id=p partition thickness 100",
    `room id=link at (100,100) size 7800x1500 label "Link"
    wall id=inner partition thickness 100 { (100,1650) (7900,1650) }
    door at (1100,1650) width 900 wall inner swing out
    door at (5300,1650) width 900 wall inner swing out
    wall id=p partition thickness 100`,
  );

export const quietPlans: Array<[string, string]> = [
  ["walk round the landing", middle("")],
  ["one millimetre at the wall end", split.replace("(2250,7900)", "(2250,7899)")],
  ["a gap narrower than a body", split.replace("(2250,7900)", "(2250,7500)")],
  ["a cased opening", add("opening at (2250,1000) width 900 wall p")],
  ["a movable barrier", middle("furniture wardrobe at (2100,100) size 300x7800")],
  ["a basement", split.replace("level 1", "level -2").replace("level 2 {", "level -1 {").replace("level 3", "level 0")],
  [
    "descending from above",
    split
      .replace(front, "")
      .replace('label "Attic"', 'label "Attic"\n    ' + front + "\n    outdoor paving at (5000,8000) size 2000x1200"),
  ],
  [
    "one shaft over three floors",
    split
      .replace(lower, "")
      .replace(upper, "stair id=s1 at (1000,3000) size 1000x3000 dir up")
      .replaceAll("s2 at (2500,3000)", "s1 at (1000,3000)")
      .replace("well at (2500,3000)", "well at (1000,3000)"),
  ],
  [
    "no shared storey",
    split.replace(upper, "").replace(
      "level 3 {",
      `level 3 {
    ${landing}
    ${upper}
  }
  level 4 {`,
    ),
  ],
  [
    "a turn",
    split
      .replaceAll(
        /stair id=s2 at .* dir (up|down)/g,
        `stair id=s2 dir $1 width 1000 {
      flight at (2500,4000) size 1000x2000
      landing at (2500,3000) size 1000x1000
      flight at (3500,3000) size 2000x1000
    }`,
      )
      .replace(
        "void id=well at (2500,3000) size 1000x3000",
        "void id=well polygon (2500,3000) (5500,3000) (5500,4000) (3500,4000) (3500,6000) (2500,6000)",
      ),
  ],
  ["a lift", split.replaceAll(/stair id=s2 at .* dir (up|down)/g, "elevator id=s2 at (2500,3000) size 1000x3000")],
  ["an escalator", split.replaceAll("stair id=s2", "escalator id=s2")],
  [
    "room and wall ids repeated on other storeys",
    middle("")
      .replaceAll(/id=h[13]/g, "id=h2")
      .replaceAll("wall id=w", "wall id=p")
      .replaceAll("wall w", "wall p"),
  ],
  ["via two doors and a third room", around],
  [
    "via a balcony",
    divided.replace(
      wall,
      wall +
        `
    outdoor balcony at (0,-1500) size 8000x1500
    door at (1100,0) width 900 wall w
    door at (5300,0) width 900 wall w`,
    ),
  ],
  ["own ground door west", add("door at (1100,0) width 900 wall w\n    outdoor paving at (0,-1500) size 2200x1500")],
  ["own ground door east", add("door at (5300,0) width 900 wall w\n    outdoor paving at (4000,-1500) size 2200x1500")],
];
